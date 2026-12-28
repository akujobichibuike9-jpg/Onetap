// End-to-end check of the real server.js (old /api and new /api/v2 together) on a throwaway DB.
import pg from 'pg';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
const B = 'http://127.0.0.1:5055';
const pool = new pg.Pool({ connectionString: 'postgres://test:test@localhost:54330/onetap' });
const call = async (path, { method = 'GET', body, token, admin, headers = {}, raw } = {}) => {
  const h = { ...headers };
  if (body !== undefined) h['content-type'] = 'application/json';
  if (token) h.authorization = `Bearer ${token}`;
  if (admin) h['x-admin-key'] = 'smoke-admin';
  const r = await fetch(B + path, { method, headers: h, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  let j = {}; try { j = await r.json(); } catch {}
  return { s: r.status, j };
};
const out = []; const check = (name, ok, extra = '') => out.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  (${extra})` : ''}`);
const u1 = (await pool.query(`INSERT INTO users (first_name,last_name,email,phone,balance,virtual_account_ref,status) VALUES ('Smoke','One','s1x@t.ng','08011111112',1000,'ONETAP-S1','active') RETURNING id`)).rows[0].id;
const u2 = (await pool.query(`INSERT INTO users (first_name,last_name,email,phone,balance,virtual_account_ref,status) VALUES ('Smoke','Two','s2x@t.ng','08022222223',0,'ONETAP-S2','active') RETURNING id`)).rows[0].id;
const t1 = jwt.sign({ userId: u1 }, 'smoke-jwt');

let r = await call('/api/wallet/balance', { token: t1 }); check('old balance endpoint still works', r.j.balance === 1000, JSON.stringify(r.j));
r = await call('/api/v2/wallet', { token: t1 }); check('v2 wallet shows the same balance', r.j.balance === 1000, JSON.stringify(r.j));

r = await call('/api/wallet/fund/test', { method: 'POST', token: t1, body: { amount: 50000 } }); check('free-money test endpoint is off', r.s === 410, String(r.s));
r = await call('/api/webhook/monnify/test', { method: 'POST', token: t1, body: { amount: 50000 } }); check('free-money test webhook is off', r.s === 410, String(r.s));
const fake = JSON.stringify({ eventType: 'SUCCESSFUL_TRANSACTION', eventData: { transactionReference: 'FAKE-1', amountPaid: 99999, product: { reference: 'ONETAP-S1' } } });
r = await call('/api/webhook/monnify', { method: 'POST', raw: fake, headers: { 'content-type': 'application/json' } }); check('old webhook rejects an unsigned deposit', r.s === 401, String(r.s));
r = await call('/api/v2/webhooks/monnify', { method: 'POST', raw: fake, headers: { 'content-type': 'application/json' } }); check('v2 webhook rejects an unsigned deposit', r.s === 401, String(r.s));

const dep = JSON.stringify({ eventType: 'SUCCESSFUL_TRANSACTION', eventData: { transactionReference: 'MNFY-SMOKE-1', amountPaid: 2000, paymentStatus: 'PAID', product: { reference: 'ONETAP-S1' }, paymentSourceInformation: [{ bankName: 'Opay' }] } });
const sig = crypto.createHmac('sha512', 'smoke-monnify').update(dep).digest('hex');
r = await call('/api/v2/webhooks/monnify', { method: 'POST', raw: dep, headers: { 'content-type': 'application/json', 'monnify-signature': sig } }); check('v2 webhook credits a signed deposit', r.s === 200 && r.j.duplicate === false, JSON.stringify(r.j));
r = await call('/api/v2/webhooks/monnify', { method: 'POST', raw: dep, headers: { 'content-type': 'application/json', 'monnify-signature': sig } }); check('repeat notification is not credited twice', r.j.duplicate === true, JSON.stringify(r.j));
r = await call('/api/webhook/monnify', { method: 'POST', raw: dep, headers: { 'content-type': 'application/json', 'monnify-signature': sig } }); check('old webhook also sees it as already processed', /Already processed/.test(JSON.stringify(r.j)), JSON.stringify(r.j));
r = await call('/api/wallet/balance', { token: t1 }); check('balance after deposit is 3000 everywhere', r.j.balance === 3000, JSON.stringify(r.j));
r = await call('/api/wallet/transactions', { token: t1 }); check('deposit shows in the old History', (r.j.transactions || []).some((t) => t.category === 'funding' && Number(t.amount) === 2000), (r.j.transactions || []).map((t) => `${t.category}:${t.amount}`).join(','));

r = await call(`/api/admin/users/${u1}/balance`, { method: 'POST', admin: true, body: { type: 'debit', amount: 500, reason: 'old admin debit' } }); check('old admin debit still works', r.s === 200, JSON.stringify(r.j).slice(0, 120));
r = await call('/api/v2/wallet', { token: t1 }); check('v2 picks up the old admin debit', r.j.balance === 2500, JSON.stringify(r.j));

r = await call('/api/v2/wallet/transfer', { method: 'POST', token: t1, body: { recipientId: u2, amount: 1200, note: 'smoke' }, headers: { 'idempotency-key': 'smoke-1' } }); check('v2 transfer', r.s === 200 && r.j.newBalance === 1300, JSON.stringify(r.j));
r = await call('/api/v2/wallet/transfer', { method: 'POST', token: t1, body: { recipientId: u2, amount: 1200, note: 'smoke' }, headers: { 'idempotency-key': 'smoke-1' } }); check('same transfer retried is sent once', (r.j.duplicate === true || r.j.newBalance === 1300) && Number((await pool.query('SELECT balance FROM users WHERE id=$1', [u1])).rows[0].balance) === 1300, JSON.stringify(r.j));
r = await call('/api/v2/wallet/transfer', { method: 'POST', token: t1, body: { recipientId: u2, amount: 'abc' } }); check('nonsense amount is refused', r.s === 400, JSON.stringify(r.j));
const t2 = jwt.sign({ userId: u2 }, 'smoke-jwt');
r = await call('/api/wallet/balance', { token: t2 }); check('recipient has 1200', r.j.balance === 1200, JSON.stringify(r.j));

r = await call('/api/v2/admin/ledger/reconcile'); check('reconcile needs the admin key', r.s === 401, String(r.s));
r = await call('/api/v2/admin/ledger/reconcile', { admin: true }); check('books balance', r.j.ok === true && r.j.walletsAwaitingSync.length === 0, JSON.stringify(r.j));
r = await call('/api/v2/admin/webhooks', { admin: true }); check('webhook log lists events', (r.j.events || []).length >= 1, String((r.j.events || []).length));
r = await call('/api/admin/stats', { admin: true }); check('old admin stats still work', r.s === 200, String(r.s));

console.log(out.join('\n'));
await pool.end();
process.exit(out.some((l) => l.startsWith('FAIL')) ? 1 : 0);
