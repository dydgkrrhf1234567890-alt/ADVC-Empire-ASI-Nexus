'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const MAX_BODY_BYTES = 16 * 1024; // 주문 본문 최대 16KB

// ===== 상품 카탈로그 (서버가 신뢰하는 유일한 가격 원천) =====
// 클라이언트가 보낸 금액은 절대 유효 금액으로 쓰지 않는다.
const PRODUCTS = Object.freeze({
    'advc-ebook': Object.freeze({
        id: 'advc-ebook',
        name: 'ADVC-Empire-ASI-Nexus 전자책 PDF + 실전 체크리스트 + 142857 프레임워크',
        amount: 39000,
    }),
});
const DEFAULT_PRODUCT_ID = 'advc-ebook';

// ===== 수금 안내 (입금자에게 보여 줄 공개 결제 정보, 비밀값 아님) =====
const PAYMENT_INFO = Object.freeze({
    bank: process.env.PAYOUT_BANK || '하나은행',
    accountNumber: process.env.PAYOUT_ACCOUNT || '22791041546807',
    accountHolder: process.env.PAYOUT_HOLDER || '차성준',
    contactChannel: '카카오톡',
    contactId: process.env.CONTACT_KAKAO || 'idcool601',
});

// ===== 관리자 인증 =====
// ADMIN_TOKEN 환경변수가 없으면 /api/sales 는 항상 잠긴다(503).
const ADMIN_TOKEN = (process.env.ADMIN_TOKEN || '').trim();

// ===== 주문 저장 =====
// 메모리뿐 아니라 JSON 파일(기본 orders.json, gitignore 대상)에도 기록해 재시작 후에도 유지한다.
const DATA_FILE = process.env.ORDERS_FILE || path.join(__dirname, 'orders.json');
let orders = [];

function loadOrders() {
    try {
        const raw = fs.readFileSync(DATA_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) orders = parsed;
    } catch (err) {
        if (err.code !== 'ENOENT') {
            console.error('[warn] 주문 저장 파일을 읽지 못했습니다:', err.message);
        }
    }
}

function persistOrders() {
    try {
        const tmp = `${DATA_FILE}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(orders, null, 2), { mode: 0o600 });
        fs.renameSync(tmp, DATA_FILE);
    } catch (err) {
        console.error('[warn] 주문 저장 파일을 쓰지 못했습니다:', err.message);
    }
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
    const body = JSON.stringify(payload, null, 2);
    res.writeHead(statusCode, Object.assign({
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Length': Buffer.byteLength(body),
    }, extraHeaders));
    res.end(body);
}

function sendText(res, statusCode, text) {
    res.writeHead(statusCode, {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
    });
    res.end(text);
}

function isAdmin(req) {
    if (!ADMIN_TOKEN) return false;
    const headerToken = req.headers['x-admin-token'];
    const authHeader = req.headers['authorization'];
    let provided = '';
    if (typeof headerToken === 'string' && headerToken.trim()) {
        provided = headerToken.trim();
    } else if (typeof authHeader === 'string' && /^Bearer\s+/i.test(authHeader)) {
        provided = authHeader.replace(/^Bearer\s+/i, '').trim();
    }
    if (!provided) return false;
    // 길이 차이로 인한 타이밍 정보 노출을 막기 위해 양쪽을 해시한 뒤 상수 시간 비교한다.
    const a = crypto.createHash('sha256').update(provided).digest();
    const b = crypto.createHash('sha256').update(ADMIN_TOKEN).digest();
    return crypto.timingSafeEqual(a, b);
}

function isValidEmail(value) {
    if (typeof value !== 'string') return false;
    if (value.length < 6 || value.length > 254) return false;
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

function hasControlChars(value) {
    return /[\u0000-\u001f\u007f]/.test(value);
}

function newOrderId(now) {
    const date = now.toISOString().slice(0, 10).replace(/-/g, '');
    const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `ADVC-${date}-${rand}`;
}

function buildPaymentInstruction(order) {
    return {
        bank: PAYMENT_INFO.bank,
        accountNumber: PAYMENT_INFO.accountNumber,
        accountHolder: PAYMENT_INFO.accountHolder,
        amount: order.amount,
        currency: order.currency,
        depositMemo: order.id,
        contact: {
            channel: PAYMENT_INFO.contactChannel,
            id: PAYMENT_INFO.contactId,
        },
        instructions:
            `아래 계좌로 ${order.amount.toLocaleString('ko-KR')}원을 입금해 주세요. ` +
            `입금자명 또는 메모에 주문번호(${order.id})를 남겨 주시고, ` +
            `입금 확인은 ${PAYMENT_INFO.contactChannel} ${PAYMENT_INFO.contactId}로 주문번호와 함께 연락해 주세요. ` +
            `입금 확인 후 등록하신 이메일로 전자책이 발송됩니다.`,
    };
}

// 주문 본문 검증 + 주문 레코드 생성. 문제가 있으면 { error } 를 반환한다.
function parseOrderRequest(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: '요청 본문은 JSON 객체여야 합니다.' };
    }

    const rawName = typeof body.name === 'string' ? body.name : '';
    const name = rawName.trim();
    if (name.length < 1 || name.length > 50) {
        return { error: '구매자 성함은 1~50자로 입력해 주세요.' };
    }
    if (hasControlChars(name)) {
        return { error: '성함에 허용되지 않는 문자가 포함되어 있습니다.' };
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!isValidEmail(email)) {
        return { error: '올바른 이메일 주소를 입력해 주세요.' };
    }

    const productId = body.productId === undefined || body.productId === null
        ? DEFAULT_PRODUCT_ID
        : String(body.productId);
    const product = Object.prototype.hasOwnProperty.call(PRODUCTS, productId) ? PRODUCTS[productId] : null;
    if (!product) {
        return { error: '존재하지 않는 상품입니다.' };
    }

    // 클라이언트가 금액을 보냈다면 서버 고정가와 일치하는지 확인만 한다. 저장·응답에는 항상 서버 가격을 쓴다.
    if (body.amount !== undefined && body.amount !== null) {
        const clientAmount = Number(body.amount);
        if (!Number.isFinite(clientAmount) || clientAmount !== product.amount) {
            return { error: `금액이 상품 가격과 일치하지 않습니다. (고정 가격: ${product.amount}원)` };
        }
    }

    const now = new Date();
    return {
        order: {
            id: newOrderId(now),
            createdAt: now.toISOString(),
            productId: product.id,
            productName: product.name,
            amount: product.amount,
            currency: 'KRW',
            status: 'pending_deposit',
            name,
            email,
        },
    };
}

function handleCreateOrder(req, res) {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (!contentType.includes('application/json')) {
        sendJson(res, 415, { status: 'ERROR', message: 'Content-Type: application/json 이어야 합니다.' });
        return;
    }

    let size = 0;
    let overLimit = false;
    let chunks = [];

    req.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
            overLimit = true;
            chunks = null;
            return; // 이후 데이터는 메모리에 쌓지 않는다.
        }
        if (!overLimit) chunks.push(chunk);
    });

    req.on('error', () => {
        if (!res.headersSent) sendJson(res, 400, { status: 'ERROR', message: '요청을 읽지 못했습니다.' });
    });

    req.on('end', () => {
        if (overLimit) {
            sendJson(res, 413, { status: 'ERROR', message: `요청 본문이 너무 큽니다. (최대 ${MAX_BODY_BYTES}바이트)` });
            return;
        }

        let body;
        try {
            const raw = Buffer.concat(chunks).toString('utf8').trim();
            body = JSON.parse(raw);
        } catch (err) {
            sendJson(res, 400, { status: 'ERROR', message: '잘못된 JSON 형식입니다.' });
            return;
        }

        const parsed = parseOrderRequest(body);
        if (parsed.error) {
            sendJson(res, 400, { status: 'ERROR', message: parsed.error });
            return;
        }

        const order = parsed.order;
        orders.push(order);
        persistOrders();

        // 서버 로그에는 개인정보(이름·이메일)를 남기지 않는다.
        console.log(`[주문 접수] ${order.id} | 상품: ${order.productId} | 금액: ${order.amount}원 | 상태: ${order.status}`);

        sendJson(res, 201, {
            status: 'pending_deposit',
            message: '주문이 접수되었습니다. 아래 안내에 따라 입금해 주세요.',
            order: {
                id: order.id,
                productId: order.productId,
                productName: order.productName,
                amount: order.amount,
                currency: order.currency,
                status: order.status,
                createdAt: order.createdAt,
            },
            payment: buildPaymentInstruction(order),
        });
    });
}

function handleSales(req, res) {
    if (!ADMIN_TOKEN) {
        sendJson(res, 503, {
            status: 'ERROR',
            message: '관리자 인증이 설정되지 않았습니다. 서버 환경변수 ADMIN_TOKEN을 설정해 주세요.',
        });
        return;
    }
    if (!isAdmin(req)) {
        sendJson(res, 401, { status: 'ERROR', message: '관리자 인증이 필요합니다.' }, {
            'WWW-Authenticate': 'Bearer realm="admins"',
        });
        return;
    }
    const totalSales = orders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
    const pendingDeposits = orders.filter((o) => o.status === 'pending_deposit').length;
    sendJson(res, 200, {
        totalOrders: orders.length,
        pendingDeposits,
        totalSales,
        orders,
    });
}

const server = http.createServer((req, res) => {
    let pathname;
    try {
        pathname = new URL(req.url, 'http://localhost').pathname;
    } catch (err) {
        sendText(res, 400, 'Bad Request');
        return;
    }

    try {
        if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html' || pathname === '/landing.html')) {
            fs.readFile(path.join(__dirname, 'landing.html'), 'utf8', (err, data) => {
                if (err) {
                    sendText(res, 500, 'landing page not found');
                    return;
                }
                res.writeHead(200, {
                    'Content-Type': 'text/html; charset=utf-8',
                    'X-Content-Type-Options': 'nosniff',
                    'Referrer-Policy': 'no-referrer',
                });
                res.end(data);
            });
        } else if (pathname === '/api/order') {
            if (req.method !== 'POST') {
                sendJson(res, 405, { status: 'ERROR', message: 'POST만 허용됩니다.' }, { Allow: 'POST' });
                return;
            }
            handleCreateOrder(req, res);
        } else if (req.method === 'GET' && pathname === '/api/sales') {
            handleSales(req, res);
        } else if (req.method === 'GET' && pathname === '/status') {
            sendJson(res, 200, { empireStatus: 'Operational', activeOrders: orders.length });
        } else {
            if (pathname.startsWith('/api/')) {
                sendJson(res, 404, { status: 'ERROR', message: 'Not Found' });
            } else {
                sendText(res, 404, 'Not Found');
            }
        }
    } catch (err) {
        console.error('[error] 요청 처리 중 예외:', err && err.message);
        if (!res.headersSent) sendJson(res, 500, { status: 'ERROR', message: '서버 내부 오류입니다.' });
        else res.end();
    }
});

server.on('clientError', (err, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
});

loadOrders();

server.listen(PORT, () => {
    console.log(`\n==========================================================`);
    console.log(`  ADVC-Empire-ASI-Nexus: Order & Deposit Engine Online`);
    console.log(`  랜딩/주문 페이지: http://localhost:${PORT}`);
    console.log(`  관리자 매출 조회: GET /api/sales (ADMIN_TOKEN 인증 필요)`);
    console.log(`  주문 상태: pending_deposit / 입금 안내: ${PAYMENT_INFO.bank} ${PAYMENT_INFO.accountNumber} (${PAYMENT_INFO.accountHolder})`);
    console.log(`==========================================================`);
});
