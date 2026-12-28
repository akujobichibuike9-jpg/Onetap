// End-to-end: real server.js + fake SMSPool + fake 5sim + throwaway Postgres.
import pg from 'pg';
import jwt from 'jsonwebtoken';
import { spawn } from 'node:child_process';
import { start, pool as SP, five as FV, calls } from './fakenumbers.mjs';

const B = 'http://127.0.0.1:5055', DB = 'postgres://test:test@localhost:54330/onetap';
await start();
const srv = spawn('node', ['server.js'], { cwd: '/tmp/smoke', env: { PATH: process.env.PATH, PORT: '5055', DATABASE_URL: DB, JWT_SECRET: 'smoke-jwt', ADMIN_PASSWORD: 'smoke-admin',
  SMSPOOL_API_KEY: 'sp_test', FIVESIM_API_KEY: 'fs_test', SMSPOOL_BASE_URL: 'http://127.0.0.1:5077', FIVESIM_BASE_URL: 'http://127.0.0.1:5078' } });
let log = ''; srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
for (let i = 0; i < 60 && !/Server: http/.test(log); i++) await new Promise((r) => setTimeout(r, 500));
if (!/Server: http/.test(log)) { console.log(log.slice(-2000)); process.exit(1); }

const db = new pg.Pool({ connectionString: DB });
let ip = 0;
const call = async (path, { method = 'GET', body, token, admin, headers = {} } = {}) => {
  const h = { 'x-forwarded-for': `10.7.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`, ...headers };
  if (body !== undefined) h['content-type'] = 'application/json';
  if (token) h.authorization = `Bearer ${token}`;
  if (admin) h['x-admin-key'] = 'smoke-admin';
  const r = await fetch(B + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch {}
  return { s: r.status, j };
};
const out = []; const check = (name, ok, extra = '') => out.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  (${extra})`}`);
const bal = async (id) => Number((await db.query('SELECT balance FROM users WHERE id=$1', [id])).rows[0].balance);
const ord = async (oid) => (await db.query('SELECT * FROM sms_orders WHERE order_id=$1', [oid])).rows[0];
const mk = async (balance) => { const s = `${Date.now()}${Math.random().toString(36).slice(2, 6)}`; const id = (await db.query(`INSERT INTO users (first_name,last_name,email,phone,balance,virtual_account_ref,status) VALUES ('Num','User',$1,$2,$3,$4,'active') RETURNING id`, [`n${s}@t.ng`, `07${s.slice(-9)}`, balance, `REF${s}`])).rows[0].id; return { id, t: jwt.sign({ userId: id }, 'smoke-jwt') }; };
let ok = 0;
const order = (u, service = 'whatsapp', pro = false, headers = { 'idempotency-key': `buy-${ok++}` }) => call(`/api/sms${pro ? '-pro' : ''}/order`, { method: 'POST', token: u.t, headers, body: { service, country: pro ? 'england' : '1', service_name: service, country_name: pro ? 'England' : 'UK' } });

const A = await mk(10000);
// ---- standard: buy, code, no refund ----
let r = await order(A);
const price = r.j.cost_ngn;
check('standard: number bought, wallet charged once', r.s === 200 && r.j.phone_number && (await bal(A.id)) === 10000 - price, JSON.stringify(r.j));
const o1 = r.j.order_id; if (!o1) { console.log(out.join('\n')); console.log('ORDER REPLY', r.s, JSON.stringify(r.j)); console.log(log.split('\n').filter((l) => /numbers|rror|⚠️/.test(l)).join('\n')); }
check('standard: order is live, History row completed', (await ord(o1)).status === 'pending' && (await db.query('SELECT status FROM transactions WHERE reference=$1', [(await ord(o1)).reference])).rows[0].status === 'completed');
r = await call(`/api/sms/check/${o1}`, { token: A.t }); check('standard: waiting shows time left', r.j.status === 'pending' && r.j.time_left > 1000 && !r.j.sms, JSON.stringify(r.j));
SP.get(o1).sms = '482913'; SP.get(o1).status = 3;
r = await call(`/api/sms/check/${o1}`, { token: A.t }); check('standard: code arrives and is shown', r.j.sms === '482913' && (await ord(o1)).status === 'completed', JSON.stringify(r.j));
r = await call(`/api/sms/cancel/${o1}`, { method: 'POST', token: A.t }); check('standard: cannot cancel after a code; no refund', r.s === 400 && (await bal(A.id)) === 10000 - price, JSON.stringify(r.j));

// ---- buy failures ----
let b0 = await bal(A.id);
r = await order(A, 'nostock'); check('supplier has no stock → not charged', r.s === 400 && /weren’t charged/.test(r.j.error) && (await bal(A.id)) === b0, JSON.stringify(r.j));
r = await order(A, 'boom'); check('supplier down while buying → not charged', r.s === 400 && (await bal(A.id)) === b0, JSON.stringify(r.j));
const failedRows = (await db.query(`SELECT status, reference FROM transactions WHERE user_id=$1 AND reference LIKE 'NUM%' AND status='failed'`, [A.id])).rows;
check('failed buys show as failed + refund in History', failedRows.length === 2 && (await db.query(`SELECT count(*)::int n FROM transactions WHERE reference = ANY($1)`, [failedRows.map((x) => `${x.reference}-RF`)])).rows[0].n === 2);

// ---- cancel: once only ----
r = await order(A); const o2 = r.j.order_id; b0 = await bal(A.id);
const [c1, c2, c3] = await Promise.all([1, 2, 3].map(() => call(`/api/sms/cancel/${o2}`, { method: 'POST', token: A.t })));
check('three cancel taps at once → refunded exactly once', (await bal(A.id)) === b0 + price && (await ord(o2)).status === 'cancelled', `bal ${await bal(A.id)} ${JSON.stringify([c1.j, c2.j, c3.j])}`);
check('the other taps get a safe answer', [c1, c2, c3].every((x) => x.s === 200 || x.s === 409), JSON.stringify([c1.s, c2.s, c3.s]));
await new Promise((res) => setTimeout(res, 11000));
r = await call(`/api/sms/cancel/${o2}`, { method: 'POST', token: A.t }); check('cancel again later → no second refund', r.j.already === true && (await bal(A.id)) === b0 + price, JSON.stringify(r.j));

// ---- cancel when the supplier can't be reached: keep the money held ----
r = await order(A); const o3 = r.j.order_id; b0 = await bal(A.id); SP.get(o3).cancel = 'boom';
r = await call(`/api/sms/cancel/${o3}`, { method: 'POST', token: A.t });
check('supplier unreachable on cancel → no refund yet, number stays live', r.s === 503 && (await bal(A.id)) === b0 && (await ord(o3)).status === 'pending', JSON.stringify(r.j));

// ---- code arrives at the moment of cancelling ----
r = await order(A); const o4 = r.j.order_id; b0 = await bal(A.id); SP.get(o4).sms = '771100'; SP.get(o4).status = 3;
r = await call(`/api/sms/cancel/${o4}`, { method: 'POST', token: A.t });
check('code arrived just before cancel → code shown, money kept', r.s === 400 && r.j.sms === '771100' && (await bal(A.id)) === b0 && (await ord(o4)).status === 'completed', JSON.stringify(r.j));

// ---- expired with no code: refunded automatically when the app checks ----
r = await order(A); const o5 = r.j.order_id; b0 = await bal(A.id); SP.get(o5).status = 2;
r = await call(`/api/sms/check/${o5}`, { token: A.t });
check('number expired with no code → refunded on the next check', r.j.status === 'expired' && r.j.refunded === price && (await bal(A.id)) === b0 + price, JSON.stringify(r.j));
SP.get(o5).sms = '999999'; SP.get(o5).status = 3;
r = await call(`/api/sms/check/${o5}`, { token: A.t }); check('a code turning up after the refund is not handed over', !r.j.sms && (await ord(o5)).status === 'expired', JSON.stringify(r.j));

// ---- the background job (app closed) ----
const { resolveNumbers, smsPoolAdapter, fiveSimAdapter } = await import('/tmp/smoke/v2/numbers.js');
const axios = (await import('/tmp/smoke/node_modules/axios/index.js')).default;
const spReq = async (endpoint, data) => (await axios.post(`http://127.0.0.1:5077${endpoint}`, new URLSearchParams({ key: 'x', ...data }), { timeout: 5000 })).data;
const fsReq = async (endpoint) => (await axios.get(`http://127.0.0.1:5078${endpoint}`, { timeout: 5000 })).data;
const adapters = { smspool: smsPoolAdapter(spReq), fivesim: fiveSimAdapter(fsReq) };
r = await order(A); const o6 = r.j.order_id; b0 = await bal(A.id);
await db.query(`UPDATE sms_orders SET expires_at = now() - interval '5 minutes' WHERE order_id=$1`, [o6]);
let done = await resolveNumbers(db, adapters);
check('app closed, number ran out, supplier still shows it open → job cancels it and refunds', (await ord(o6)).status === 'expired' && (await bal(A.id)) === b0 + price && SP.get(o6).status === 5, JSON.stringify(done));
r = await order(A); const o7 = r.j.order_id; b0 = await bal(A.id); SP.get(o7).sms = '123123'; SP.get(o7).status = 3;
await db.query(`UPDATE sms_orders SET expires_at = now() - interval '5 minutes' WHERE order_id=$1`, [o7]);
await resolveNumbers(db, adapters);
check('app closed but a code did arrive → job keeps the money and saves the code', (await ord(o7)).status === 'completed' && (await ord(o7)).sms_code === '123123' && (await bal(A.id)) === b0);
r = await order(A); const o8 = r.j.order_id; b0 = await bal(A.id); SP.get(o8).cancel = 'boom'; SP.delete(o8);
await db.query(`UPDATE sms_orders SET expires_at = now() - interval '5 minutes', created_at = now() - interval '25 hours' WHERE order_id=$1`, [o8]);
await resolveNumbers(db, adapters);
check('supplier never gives a clear answer for 24h → needs review, no automatic refund', (await ord(o8)).status === 'needs_review' && (await bal(A.id)) === b0, (await ord(o8)).status);

// ---- Pro (5sim) ----
r = await order(A, 'telegram', true); const p1 = r.j.order_id; const pprice = r.j.cost_ngn; b0 = await bal(A.id);
check('Pro: number bought', r.s === 200 && /^5sim_/.test(p1) && pprice > 0, JSON.stringify(r.j));
FV.get(p1.slice(5)).status = 'TIMEOUT';
r = await call(`/api/sms-pro/check/${p1}`, { token: A.t }); check('Pro: timed out with no code → refunded', r.j.status === 'expired' && (await bal(A.id)) === b0 + pprice, JSON.stringify(r.j));
r = await order(A, 'telegram', true); const p2 = r.j.order_id; b0 = await bal(A.id); FV.get(p2.slice(5)).sms = '55221';
r = await call(`/api/sms-pro/cancel/${p2}`, { method: 'POST', token: A.t });
check('Pro: "order has sms" on cancel → code shown, money kept', r.s === 400 && r.j.sms === '55221' && (await bal(A.id)) === b0, JSON.stringify(r.j));
check('Pro: finished at 5sim after the code', FV.get(p2.slice(5)).status === 'FINISHED');
r = await order(A, 'telegram', true); const p3 = r.j.order_id; b0 = await bal(A.id);
r = await call(`/api/sms-pro/cancel/${p3}`, { method: 'POST', token: A.t }); check('Pro: cancel refunds', r.j.success && (await bal(A.id)) === b0 + pprice, JSON.stringify(r.j));
r = await order(A, 'nostock', true); check('Pro: no stock → not charged', r.s === 400 && (await bal(A.id)) === b0 + pprice, JSON.stringify(r.j));

// ---- two orders at once with money for one ----
const C = await mk(price + 10);
const [x1, x2] = await Promise.all([order(C), order(C)]);
check('two orders at once, money for one → one number, wallet never negative', [x1, x2].filter((x) => x.s === 200).length === 1 && (await bal(C.id)) === 10, JSON.stringify([x1.s, x2.s, await bal(C.id)]));
const D = await mk(5000);
const same = { 'idempotency-key': 'tap-1' };
const [y1, y2] = await Promise.all([order(D, 'whatsapp', false, same), order(D, 'whatsapp', false, same)]);
check('double tap on "Get number" → one number, one charge', (await bal(D.id)) === 5000 - price && calls.filter((c) => c.path === '/purchase/sms').length > 0 && (await db.query('SELECT count(*)::int n FROM sms_orders WHERE user_id=$1', [D.id])).rows[0].n === 1, JSON.stringify([y1.j, y2.j]));

// ---- an order placed by the old code (before this update) ----
const E = await mk(3000);
await db.query(`INSERT INTO sms_orders (user_id, order_id, service_name, country_name, phone_number, cost_usd, cost_ngn, profit, status, provider) VALUES ($1,'SPOLD1','WhatsApp','UK','447700900999',0.5,1040,240,'pending','smspool')`, [E.id]);
await db.query(`UPDATE users SET balance = balance - 1040 WHERE id=$1`, [E.id]);
await db.query(`INSERT INTO transactions (user_id,type,category,amount,status,reference,description) VALUES ($1,'debit','sms',1040,'success','SMS-SPOLD1','Virtual number: WhatsApp - UK')`, [E.id]);
SP.set('SPOLD1', { status: 1, sms: null, cancel: 'ok' });
r = await call('/api/sms/cancel/SPOLD1', { method: 'POST', token: E.t });
check('old order from before the update can still be cancelled and refunded', r.j.success && (await bal(E.id)) === 3000, JSON.stringify(r.j));

r = await call('/api/v2/admin/ledger/reconcile', { admin: true });
check('books balance after everything', r.j.ok === true, JSON.stringify(r.j).slice(0, 400));

console.log(log.split('\n').filter((l) => /numbers\]|Error/.test(l)).slice(0, 8).join('\n')); console.log(out.join('\n')); console.log(`\n${out.filter((l) => l.startsWith('PASS')).length}/${out.length} passed`);
srv.kill(); await db.end(); process.exit(out.some((l) => l.startsWith('FAIL')) ? 1 : 0);
