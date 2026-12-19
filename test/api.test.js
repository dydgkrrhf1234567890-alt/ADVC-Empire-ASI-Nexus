'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const PORT = 3900 + Math.floor(Math.random() * 400);
const ADMIN_TOKEN = 'test-admin-token-' + Math.random().toString(36).slice(2);
const BASE = `http://127.0.0.1:${PORT}`;
const dataFile = path.join(os.tmpdir(), `advc-orders-test-${Date.now()}-${process.pid}.json`);
let child;

async function request(method, urlPath, options = {}) {
    const res = await fetch(BASE + urlPath, { method, headers: options.headers || {}, body: options.body });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (err) { /* not json */ }
    return { status: res.status, json, text };
}

before(async () => {
    child = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
        env: {
            ...process.env,
            PORT: String(PORT),
            ADMIN_TOKEN,
            ORDERS_FILE: dataFile,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    for (let i = 0; i < 100; i += 1) {
        try {
            const r = await request('GET', '/status');
            if (r.status === 200) return;
        } catch (err) { /* not ready yet */ }
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('server did not start in time');
});

after(() => {
    if (child) child.kill();
    for (const f of [dataFile, `${dataFile}.tmp`]) {
        try { fs.unlinkSync(f); } catch (err) { /* ignore */ }
    }
});

test('GET / serves the landing page with payment guidance', async () => {
    const r = await request('GET', '/');
    assert.equal(r.status, 200);
    assert.match(r.text, /하나은행 22791041546807/);
    assert.match(r.text, /차성준/);
    assert.match(r.text, /idcool601/);
});

test('GET /api/sales is locked without an admin token', async () => {
    const r = await request('GET', '/api/sales');
    assert.equal(r.status, 401);
    assert.equal(r.json.status, 'ERROR');
    assert.equal(r.json.orders, undefined);
});

test('GET /api/sales rejects a wrong token', async () => {
    const r = await request('GET', '/api/sales', { headers: { Authorization: 'Bearer wrong-token' } });
    assert.equal(r.status, 401);
});

test('POST /api/order rejects malformed JSON and the server stays up', async () => {
    const bad = await request('POST', '/api/order', {
        headers: { 'Content-Type': 'application/json' },
        body: '{not-json',
    });
    assert.equal(bad.status, 400);
    assert.equal(bad.json.status, 'ERROR');

    const stillAlive = await request('GET', '/status');
    assert.equal(stillAlive.status, 200);
});

test('POST /api/order rejects a non-object body', async () => {
    const r = await request('POST', '/api/order', {
        headers: { 'Content-Type': 'application/json' },
        body: '[]',
    });
    assert.equal(r.status, 400);
});

test('POST /api/order rejects a client amount that does not match the fixed price', async () => {
    const r = await request('POST', '/api/order', {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '테스트', email: 'tester@example.com', amount: 100 }),
    });
    assert.equal(r.status, 400);
    assert.match(r.json.message, /금액/);
});

test('POST /api/order rejects an invalid email', async () => {
    const r = await request('POST', '/api/order', {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '테스트', email: 'not-an-email' }),
    });
    assert.equal(r.status, 400);
    assert.match(r.json.message, /이메일/);
});

test('POST /api/order rejects an unknown product', async () => {
    const r = await request('POST', '/api/order', {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '테스트', email: 'tester@example.com', productId: 'nope' }),
    });
    assert.equal(r.status, 400);
});

test('POST /api/order rejects an oversized body', async () => {
    const big = JSON.stringify({ name: '테스트', email: 'tester@example.com', padding: 'x'.repeat(32 * 1024) });
    const r = await request('POST', '/api/order', {
        headers: { 'Content-Type': 'application/json' },
        body: big,
    });
    assert.equal(r.status, 413);
});

test('POST /api/order records a pending_deposit order with Hana Bank payment guidance', async () => {
    const r = await request('POST', '/api/order', {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '홍길동', email: 'Buyer@Example.com', productId: 'advc-ebook', amount: 39000 }),
    });
    assert.equal(r.status, 201);
    assert.equal(r.json.status, 'pending_deposit');
    assert.equal(r.json.order.status, 'pending_deposit');
    assert.equal(r.json.order.amount, 39000);
    assert.match(r.json.order.id, /^ADVC-\d{8}-[0-9A-F]{6}$/);
    assert.equal(r.json.payment.bank, '하나은행');
    assert.equal(r.json.payment.accountNumber, '22791041546807');
    assert.equal(r.json.payment.accountHolder, '차성준');
    assert.equal(r.json.payment.amount, 39000);
    assert.equal(r.json.payment.depositMemo, r.json.order.id);
    assert.equal(r.json.payment.contact.channel, '카카오톡');
    assert.equal(r.json.payment.contact.id, 'idcool601');

    const saved = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    const record = saved.find((o) => o.id === r.json.order.id);
    assert.ok(record, 'order should be persisted to disk');
    assert.equal(record.status, 'pending_deposit');
    assert.equal(record.email, 'buyer@example.com');
    assert.equal(record.amount, 39000);
});

test('POST /api/order without an amount uses the server-side price', async () => {
    const r = await request('POST', '/api/order', {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '김테스트', email: 'kim@example.com' }),
    });
    assert.equal(r.status, 201);
    assert.equal(r.json.order.amount, 39000);
    assert.equal(r.json.order.productId, 'advc-ebook');
});

test('GET /api/sales works with Bearer token and X-Admin-Token and includes orders', async () => {
    const bearer = await request('GET', '/api/sales', { headers: { Authorization: `Bearer ${ADMIN_TOKEN}` } });
    assert.equal(bearer.status, 200);
    assert.equal(bearer.json.totalOrders, 2);
    assert.equal(bearer.json.pendingDeposits, 2);
    assert.equal(bearer.json.totalSales, 78000);
    assert.equal(bearer.json.orders.length, 2);

    const header = await request('GET', '/api/sales', { headers: { 'X-Admin-Token': ADMIN_TOKEN } });
    assert.equal(header.status, 200);
    assert.equal(header.json.totalOrders, 2);
});

test('POST /api/order rejects a non-JSON content type', async () => {
    const r = await request('POST', '/api/order', {
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ name: '테스트', email: 'tester@example.com' }),
    });
    assert.equal(r.status, 415);
});
