// Stand-ins for SMSPool (form POSTs) and 5sim (GETs). Each order's fate is set by the test.
import http from 'node:http';
export const pool = new Map();  // smspool order id -> { status: 1|2|3|5|6, sms, cancel: 'ok'|'fail'|'boom' }
export const five = new Map();  // 5sim id -> { status: 'PENDING'|'TIMEOUT'|..., sms, cancel: 'ok'|'hassms'|'boom' }
export const calls = [];
let n = Number(String(Date.now()).slice(-8)) * 10;
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
const text = (res, code, body) => { res.writeHead(code, { 'content-type': 'text/plain' }); res.end(body); };

const smspool = http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  const f = Object.fromEntries(new URLSearchParams(body));
  const path = new URL(req.url, 'http://x').pathname;
  calls.push({ p: 'smspool', path, f });
  if (path === '/request/price') return json(res, 200, { price: f.service === 'free' ? '0' : '0.50' });
  if (path === '/purchase/sms') {
    if (f.service === 'nostock') return json(res, 200, { success: 0, message: 'No stock for this country' });
    if (f.service === 'boom') return json(res, 502, { message: 'bad gateway' });
    const id = `SP${n++}`; pool.set(id, { status: 1, sms: null, cancel: 'ok' });
    return json(res, 200, { success: 1, order_id: id, phonenumber: '447700900123', expires_in: 1200 });
  }
  const o = pool.get(f.orderid);
  if (path === '/sms/check') { if (!o) return json(res, 200, { status: 0 }); return json(res, 200, { status: o.status, sms: o.sms || undefined, full_code: o.sms || undefined }); }
  if (path === '/sms/cancel') {
    if (!o) return json(res, 200, { success: 0, message: 'Order not found' });
    if (o.cancel === 'boom') return json(res, 503, { message: 'down' });
    if (o.sms) return json(res, 200, { success: 0, message: 'This order has already received an SMS' });
    if (o.status !== 1) return json(res, 200, { success: 0, message: 'Order has already been refunded' });
    o.status = 5; return json(res, 200, { success: 1 });
  }
  json(res, 404, {});
});

const fivesim = http.createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  calls.push({ p: 'fivesim', path });
  let m;
  if (path === '/v1/guest/prices') { const q = new URL(req.url, 'http://x').searchParams; return json(res, 200, { [q.get('country')]: { [q.get('product')]: { virtual21: { cost: 0.4, count: 10 } } } }); }
  if ((m = path.match(/^\/v1\/user\/buy\/activation\/([^/]+)\/any\/([^/]+)$/))) {
    if (m[2] === 'nostock') return text(res, 400, 'no free phones');
    const id = n++; five.set(String(id), { status: 'PENDING', sms: null, cancel: 'ok' });
    return json(res, 200, { id, phone: '+12025550123', status: 'PENDING', expires: new Date(Date.now() + 900e3).toISOString() });
  }
  if ((m = path.match(/^\/v1\/user\/check\/(\d+)$/))) { const o = five.get(m[1]); if (!o) return text(res, 400, 'order not found'); return json(res, 200, { id: Number(m[1]), status: o.status, phone: '+12025550123', sms: o.sms ? [{ code: o.sms, text: `Your code is ${o.sms}` }] : [] }); }
  if ((m = path.match(/^\/v1\/user\/cancel\/(\d+)$/))) {
    const o = five.get(m[1]); if (!o) return text(res, 400, 'order not found');
    if (o.cancel === 'boom') return text(res, 503, 'server offline');
    if (o.sms) return text(res, 400, 'order has sms');
    if (o.status === 'TIMEOUT') return text(res, 400, 'order expired');
    o.status = 'CANCELED'; return json(res, 200, { id: Number(m[1]), status: 'CANCELED' });
  }
  if ((m = path.match(/^\/v1\/user\/finish\/(\d+)$/))) { const o = five.get(m[1]); if (o) o.status = 'FINISHED'; return json(res, 200, { status: 'FINISHED' }); }
  json(res, 404, {});
});

export const start = async () => { await new Promise((r) => smspool.listen(5077, '127.0.0.1', r)); await new Promise((r) => fivesim.listen(5078, '127.0.0.1', r)); };
