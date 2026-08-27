const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3000;
let orders = []; // 주문 데이터 수집 배열

const server = http.createServer((req, res) => {
    if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
        fs.readFile(path.join(__dirname, 'landing.html'), 'utf8', (err, data) => {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(data);
        });
    } else if (req.method === 'POST' && req.url === '/api/order') {
        // 실시간 결제/주문 신청 데이터 수집 API
        let body = '';
        req.on('data', chunk => { body += chunk.toString(); });
        req.on('end', () => {
            const orderData = JSON.parse(body);
            orders.push(orderData);
            console.log(`\n💰 [신규 현금 입금/주문 접수] 구매자: ${orderData.name} | 이메일: ${orderData.email} | 금액: ${orderData.amount}원`);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ status: 'SUCCESS', message: '주문이 정상 접수되었습니다.' }));
        });
    } else if (req.method === 'GET' && req.url === '/api/sales') {
        // 총 매출 및 현금 입금 현황 조회 API
        const totalSales = orders.reduce((sum, o) => sum + o.amount, 0);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ totalOrders: orders.length, totalSales: totalSales, orders: orders }, null, 2));
    } else if (req.method === 'GET' && req.url === '/status') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ empireStatus: 'Operational', activeOrders: orders.length }, null, 2));
    } else {
        res.writeHead(404); res.end('Not Found');
    }
});

server.listen(PORT, () => {
    console.log(`\n==========================================================`);
    console.log(`  ADVC-Empire-ASI-Nexus: Real-Money Sales Engine Online`);
    console.log(`  결제 및 주문 랜딩페이지: http://localhost:${PORT}`);
    console.log(`  실시간 매출 및 현금 조회: http://localhost:${PORT}/api/sales`);
    console.log(`==========================================================`);
});