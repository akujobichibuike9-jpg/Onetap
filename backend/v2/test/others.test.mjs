// Exam PINs, betting, ID checks, StudyHub, CBT, transfers and admin changes on the ledger:
// real server.js + fake VTU Africa + fake ID service + throwaway Postgres.
import pg from 'pg';
import jwt from 'jsonwebtoken';
import { spawn } from 'node:child_process';
import { start, calls, requery } from './fakeothers.mjs';

const B = 'http://127.0.0.1:5055', DB = 'postgres://test:test@localhost:54330/onetap';
await start();
const srv = spawn('node', ['server.js'], { cwd: '/tmp/smoke', env: { PATH: process.env.PATH, PORT: '5055', DATABASE_URL: DB, JWT_SECRET: 'smoke-jwt', ADMIN_PASSWORD: 'smoke-admin',
  VTUAFRICA_API_KEY: 'vtua_test', VTUAFRICA_BASE_URL: 'http://127.0.0.1:5088', KYC_API_KEY: 'kyc_test', KYC_BASE_URL: 'http://127.0.0.1:5089' } });
let log = ''; srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
for (let i = 0; i < 60 && !/Server: http/.test(log); i++) await new Promise((r) => setTimeout(r, 500));
if (!/Server: http/.test(log)) { console.log(log.slice(-2000)); process.exit(1); }
const db = new pg.Pool({ connectionString: DB });
let ip = 0, kn = 0;
const call = async (path, { method = 'POST', body, token, admin, key = `t${kn++}` } = {}) => {
  const h = { 'x-forwarded-for': `10.6.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}` };
  if (body !== undefined) h['content-type'] = 'application/json';
  if (token) h.authorization = `Bearer ${token}`;
  if (admin) h['x-admin-key'] = admin;
  if (key && method === 'POST') h['idempotency-key'] = key;
  const r = await fetch(B + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch {}
  return { s: r.status, j };
};
const out = []; const check = (n, ok, x = '') => out.push(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : `  (${x})`}`);
const bal = async (id) => Number((await db.query('SELECT balance FROM users WHERE id=$1', [id])).rows[0].balance);
const mk = async (b, name = 'O') => { const s = `${Date.now()}${Math.random().toString(36).slice(2, 6)}`; const id = (await db.query(`INSERT INTO users (first_name,last_name,email,phone,balance,virtual_account_ref,status) VALUES ($5,'User',$1,$2,$3,$4,'active') RETURNING id`, [`o${s}@t.ng`, `07${s.slice(-9)}`, b, `R${s}`, name])).rows[0].id; return { id, t: jwt.sign({ userId: id }, 'smoke-jwt') }; };
const order = async (ref) => (await db.query('SELECT * FROM bill_orders WHERE reference=$1', [ref])).rows[0];
await db.query(`INSERT INTO settings (key, value) VALUES ('pricing', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify({ education_markup: 0, betting_markup: 10, kyc_profit: 100 })]);

// ---------- exam PINs ----------
const A = await mk(20000);
const exam = (phone) => call('/api/education/purchase', { token: A.t, body: { providerId: 1, pinId: 'waec-result', phone, quantity: 1 } });
let r = await exam('08011111111');
check('exam PIN: bought, PIN and serial shown, charged once', r.s === 200 && r.j.pin === 'WR123456' && r.j.serial === 'SN987654' && (await bal(A.id)) === 16500, JSON.stringify(r.j));
const firstCall = calls.filter((c) => c.path === '/exam-pin/').at(-1);
check('exam PIN: our reference was sent to VTU Africa', firstCall.q.ref === r.j.reference && firstCall.q.apikey === 'vtua_test', JSON.stringify(firstCall.q));
r = await exam('08022222222');
check('exam PIN: out of stock → refunded at once', r.s === 400 && r.j.refunded && (await bal(A.id)) === 16500, JSON.stringify(r.j));
r = await exam('08033333333');
const pRef = r.j.reference;
check('exam PIN: supplier error → pending, money held (not refunded on a guess)', r.j.pending && (await bal(A.id)) === 13000 && (await order(pRef)).status === 'pending', JSON.stringify(r.j));
r = await exam('08044444444');
const p2 = r.j.reference;
check('exam PIN: "processing" → pending', r.j.pending && (await order(p2)).status === 'pending', JSON.stringify(r.j));

// background settling
const { resolvePending } = await import('/tmp/smoke/v2/bills.js');
const axios = (await import('/tmp/smoke/node_modules/axios/index.js')).default;
const { statusCheckers } = await import('/tmp/smoke/v2/bills.js');
const check2 = async (ref) => { // same logic as the server's checker, pointed at the fake
  const x = (await axios.post('http://127.0.0.1:5088/requery', { api_key: 'vtua_test', request_id: ref })).data;
  const s = String(x.status || '').toLowerCase();
  if (s === 'success') { if (x.pin) await db.query(`UPDATE bill_orders SET response = COALESCE(response, '{}'::jsonb) || $2::jsonb WHERE reference = $1`, [ref, JSON.stringify({ pins: x.pin })]); return 'successful'; }
  if (s === 'failed') return 'failed';
  return null;
};
void statusCheckers;
await db.query(`UPDATE bill_orders SET created_at = now() - interval '20 minutes' WHERE reference = ANY($1)`, [[pRef, p2]]);
requery.set(pRef, { status: 'success', pin: 'WR777777<=>SN111' });
requery.set(p2, { status: 'failed' });
let d = await resolvePending(db, { checkStatus: check2, provider: 'vtuafrica', notFoundRefund: false });
check('pending exam PIN later confirmed → delivered, PIN kept for the receipt', (await order(pRef)).status === 'successful' && (await order(pRef)).response.pins === 'WR777777<=>SN111' && (await bal(A.id)) === 13000, JSON.stringify(d));
check('pending exam PIN later reported failed → refunded', (await order(p2)).status === 'refunded' && (await bal(A.id)) === 13000, JSON.stringify(d));
r = await exam('08033333333'); const p3 = r.j.reference;
await db.query(`UPDATE bill_orders SET created_at = now() - interval '25 hours' WHERE reference = $1`, [p3]);
await resolvePending(db, { checkStatus: check2, provider: 'vtuafrica', notFoundRefund: false });
check('still unclear after 24h → needs review, money held', (await order(p3)).status === 'needs_review' && (await bal(A.id)) === 9500);
requery.set(p3, { status: 'success', pin: 'WR555555<=>SN222' });
let ad = await call(`/api/v2/admin/bills/${p3}`, { admin: 'smoke-admin', body: { action: 'check' } });
check('admin "check" on a stuck exam PIN asks VTU Africa (not WiseSub) and saves the PIN', ad.j.provider === 'successful' && (await order(p3)).status === 'successful' && (await order(p3)).response.pins === 'WR555555<=>SN222', JSON.stringify(ad.j));
const wiseRan = await resolvePending(db, { checkStatus: async () => 'failed', provider: 'wisesub' });
check('the WiseSub checker never touches VTU Africa orders', wiseRan.length === 0 && (await order(pRef)).status === 'successful');

// ---------- betting ----------
const bet = (userid, amount = 1000) => call('/api/betting/fund', { token: A.t, body: { service: 'bet9ja', userid, amount } });
r = await bet('12345678');
check('betting: funded (two replies glued together are read right), 10% fee charged once', r.s === 200 && r.j.totalCharged === 1100 && (await bal(A.id)) === 8400, JSON.stringify(r.j));
r = await bet('BADUSER');
check('betting: wrong customer ID → refunded', r.s === 400 && r.j.refunded && (await bal(A.id)) === 8400, JSON.stringify(r.j));
r = await bet('SLOWUSER');
check('betting: supplier timeout → pending, money held', r.j.pending && (await bal(A.id)) === 7300, JSON.stringify(r.j));
r = await bet('12345678', 50);
check('betting: under ₦100 refused before charging', r.s === 400 && (await bal(A.id)) === 7300, JSON.stringify(r.j));

// ---------- ID checks ----------
const K = await mk(1000);
const nin = (n) => call('/api/kyc/verify/nin', { token: K.t, body: { nin: n } });
r = await nin('11111111111');
check('ID check: found → result shown, charged ₦250', r.s === 200 && r.j.data?.firstname === 'ADA' && (await bal(K.id)) === 750, JSON.stringify(r.j));
check('ID check: saved to past checks', (await db.query('SELECT count(*)::int n FROM kyc_records WHERE user_id=$1', [K.id])).rows[0].n === 1);
r = await nin('22222222222');
check('ID check: not found → refunded, says so', r.s === 400 && r.j.refunded && /not found/i.test(r.j.error) && (await bal(K.id)) === 750, JSON.stringify(r.j));
r = await nin('33333333333');
check('ID check: service down → refunded', r.s === 400 && r.j.refunded && (await bal(K.id)) === 750, JSON.stringify(r.j));
const ninCalls = calls.filter((c) => c.p === 'kyc').length;
const K2 = await mk(100);
r = await call('/api/kyc/verify/nin', { token: K2.t, body: { nin: '11111111111' } });
check('ID check: not enough money → refused and the ID service is never called', r.s === 400 && /Insufficient/.test(r.j.error) && calls.filter((c) => c.p === 'kyc').length === ninCalls, JSON.stringify(r.j));
check('ID check: History shows the failed checks as refunded', (await db.query(`SELECT count(*)::int n FROM transactions WHERE user_id=$1 AND category='refund'`, [K.id])).rows[0].n === 2);

// ---------- StudyHub & CBT (two separate taps at the same moment, different keys) ----------
const S = await mk(5000);
const [s1, s2] = await Promise.all([1, 2].map(() => call('/api/services/studyhub/purchase', { token: S.t, body: {} })));
check('StudyHub: two purchases at once → charged once, the other says already bought', (await bal(S.id)) === 4000 && [s1, s2].some((x) => x.j.alreadyPurchased), JSON.stringify([s1.j, s2.j]));
const [c1, c2] = await Promise.all([1, 2].map(() => call('/api/cbt/purchase', { token: S.t, body: {} })));
check('CBT: two purchases at once → charged once, access granted once', (await bal(S.id)) === 2000 && (await db.query('SELECT count(*)::int n FROM cbt_access WHERE user_id=$1', [S.id])).rows[0].n === 1, JSON.stringify([c1.j, c2.j, await bal(S.id)]));
const S2 = await mk(500);
r = await call('/api/cbt/purchase', { token: S2.t, body: {} });
check('CBT: not enough money → no charge, no access', r.s === 400 && (await bal(S2.id)) === 500 && (await db.query('SELECT count(*)::int n FROM cbt_access WHERE user_id=$1', [S2.id])).rows[0].n === 0, JSON.stringify(r.j));

// ---------- transfers ----------
const X = await mk(1000, 'Xena'), Y = await mk(1000, 'Yusuf');
const [t1, t2] = await Promise.all([
  call('/api/wallet/transfer', { token: X.t, body: { recipientId: Y.id, amount: 700 } }),
  call('/api/wallet/transfer', { token: X.t, body: { recipientId: Y.id, amount: 600 } }),
]);
check('old transfer: two sends that together exceed the balance → only one goes', [t1, t2].filter((x) => x.s === 200).length === 1 && (await bal(X.id)) >= 0 && (await bal(X.id)) + (await bal(Y.id)) === 2000, JSON.stringify([t1.j, t2.j]));
const [u1, u2] = await Promise.all([
  call('/api/wallet/transfer', { token: X.t, body: { recipientId: Y.id, amount: 100 } }),
  call('/api/wallet/transfer', { token: Y.t, body: { recipientId: X.id, amount: 100 } }),
]);
check('old transfer: A→B and B→A at once → both go, no deadlock', u1.s === 200 && u2.s === 200 && (await bal(X.id)) + (await bal(Y.id)) === 2000, JSON.stringify([u1.s, u2.s, u1.j, u2.j]));
const P = await mk(1000, 'Pat'), Q = await mk(0, 'Quinn');
await db.query('UPDATE users SET email=$1 WHERE id=$2', [`quinn${Q.id}@t.ng`, Q.id]);
const [a1, a2] = await Promise.all([
  call('/api/ai/execute', { token: P.t, body: { action: { type: 'transfer', recipientQuery: `quinn${Q.id}@t.ng`, amount: 700 } } }),
  call('/api/ai/execute', { token: P.t, body: { action: { type: 'transfer', recipientQuery: `quinn${Q.id}@t.ng`, amount: 600 } } }),
]);
check('PAY ENGINE transfer: two sends that exceed the balance → only one goes, never negative', [a1, a2].filter((x) => x.j.success).length === 1 && (await bal(P.id)) >= 0 && (await bal(P.id)) + (await bal(Q.id)) === 1000, JSON.stringify([a1.j, a2.j, await bal(P.id)]));

// ---------- admin ----------
const M = await mk(1000);
const [m1, m2] = await Promise.all([
  call(`/api/admin/users/${M.id}/balance`, { admin: 'smoke-admin', body: { type: 'credit', amount: 500, reason: 'goodwill' } }),
  call('/api/services/studyhub/purchase', { token: M.t, body: {} }),
]);
check('admin credit while the customer buys something → neither is lost', (await bal(M.id)) === 500 && m1.s === 200 && m2.s === 200, JSON.stringify([m1.j, m2.j, await bal(M.id)]));
r = await call(`/api/admin/users/${M.id}/balance`, { admin: 'smoke-admin', body: { type: 'debit', amount: 9999, reason: 'mistake' } });
check('admin debit beyond the balance → refused', r.s === 400 && (await bal(M.id)) === 500, JSON.stringify(r.j));
const req1 = (await db.query(`INSERT INTO subadmin_action_requests (action_type, target_user_id, amount, reason, status) VALUES ('credit', $1, 300, 'refund for failed order', 'pending') RETURNING id`, [M.id])).rows[0].id;
const [ap1, ap2] = await Promise.all([1, 2].map((n) => call(`/api/admin/action-requests/${req1}/approve`, { admin: 'smoke-admin', body: {}, key: `ap${n}` })));
check('support request approved twice at once → credited once', (await bal(M.id)) === 800 && [ap1, ap2].filter((x) => x.s === 200).length === 1, JSON.stringify([ap1.s, ap2.s, ap1.j, ap2.j, await bal(M.id)]));
const req2 = (await db.query(`INSERT INTO subadmin_action_requests (action_type, target_user_id, amount, reason, status) VALUES ('debit', $1, 5000, 'chargeback', 'pending') RETURNING id`, [M.id])).rows[0].id;
r = await call(`/api/admin/action-requests/${req2}/approve`, { admin: 'smoke-admin', body: {} });
check('support debit bigger than the balance → refused and the request stays open', r.s === 400 && (await bal(M.id)) === 800 && (await db.query('SELECT status FROM subadmin_action_requests WHERE id=$1', [req2])).rows[0].status === 'pending', JSON.stringify(r.j));

// ---------- books ----------
r = await call('/api/v2/admin/ledger/reconcile', { method: 'GET', admin: 'smoke-admin' });
check('books balance after everything', r.j.ok === true, JSON.stringify(r.j).slice(0, 400));
const neg = (await db.query('SELECT count(*)::int n FROM users WHERE balance < 0')).rows[0].n;
check('no wallet anywhere went negative', neg === 0, String(neg));

console.log(out.join('\n')); console.log(`\n${out.filter((l) => l.startsWith('PASS')).length}/${out.length} passed`);
srv.kill(); await db.end(); process.exit(out.some((l) => l.startsWith('FAIL')) ? 1 : 0);
