// The duplicate-request guard, end to end: real server.js + fake WiseSub + throwaway Postgres.
import pg from 'pg';
import jwt from 'jsonwebtoken';
import { spawn } from 'node:child_process';
import { start, calls } from './fakewise.mjs';

const B = 'http://127.0.0.1:5055', DB = 'postgres://test:test@localhost:54330/onetap';
await start(5066);
const srv = spawn('node', ['server.js'], { cwd: '/tmp/smoke', env: { PATH: process.env.PATH, PORT: '5055', DATABASE_URL: DB, JWT_SECRET: 'smoke-jwt', ADMIN_PASSWORD: 'smoke-admin',
  WISESUB_API_KEY: 'WS_test', WISESUB_API_SECRET: 'sec_test', WISESUB_ENV: 'live', WISESUB_BASE_URL: 'http://127.0.0.1:5066/api/partner/v1' } });
let log = ''; srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
for (let i = 0; i < 60 && !/Server: http/.test(log); i++) await new Promise((r) => setTimeout(r, 500));
const db = new pg.Pool({ connectionString: DB });
let ip = 0;
const call = async (path, { method = 'POST', body, token, admin, headers = {}, sameIp } = {}) => {
  const h = { 'x-forwarded-for': sameIp || `10.8.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`, ...headers };
  if (body !== undefined) h['content-type'] = 'application/json';
  if (token) h.authorization = `Bearer ${token}`;
  if (admin) h['x-admin-key'] = admin;
  const r = await fetch(B + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch {}
  return { s: r.status, j, replay: r.headers.get('idempotent-replay') === 'true' };
};
const out = []; const check = (n, ok, x = '') => out.push(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : `  (${x})`}`);
const bal = async (id) => Number((await db.query('SELECT balance FROM users WHERE id=$1', [id])).rows[0].balance);
const mk = async (b) => { const s = `${Date.now()}${Math.random().toString(36).slice(2, 6)}`; const id = (await db.query(`INSERT INTO users (first_name,last_name,email,phone,balance,virtual_account_ref,status) VALUES ('G','U',$1,$2,$3,$4,'active') RETURNING id`, [`g${s}@t.ng`, `07${s.slice(-9)}`, b, `R${s}`])).rows[0].id; return { id, t: jwt.sign({ userId: id }, 'smoke-jwt') }; };
const air = (u, phone, headers, amount = 100) => call('/api/vtu/airtime', { token: u.t, headers, body: { network: 1, phone, amount } });
const sent = (phone) => calls.filter((c) => c.path === '/purchase' && c.body.recipient === phone).length;

await db.query(`INSERT INTO settings (key, value) VALUES ('pricing', '{"airtime_markup":0}') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`);
const A = await mk(10000);
// keyed
let r1 = await air(A, '08011111111', { 'idempotency-key': 'k1' });
let r2 = await air(A, '08011111111', { 'idempotency-key': 'k1' });
check('same key twice → second gets the first answer, charged once', r1.s === 200 && r2.replay && r2.j.reference === r1.j.reference && (await bal(A.id)) === 9900, JSON.stringify([r1.j, r2.j]));
const [c1, c2, c3] = await Promise.all([1, 2, 3].map(() => air(A, '08066666666', { 'idempotency-key': 'k2' })));
check('same key three times at once → bought once, charged once', sent('08066666666') === 1 && (await bal(A.id)) === 9800, `${sent('08066666666')} ${await bal(A.id)} ${[c1.s, c2.s, c3.s]}`);
check('…and the others are told it is in progress or get the answer', [c1, c2, c3].every((x) => x.s === 200 || (x.s === 409 && x.j.code === 'in_progress')), JSON.stringify([c1.s, c2.s, c3.s]));
r1 = await air(A, '08011111111', { 'idempotency-key': 'k1' }, 500);
check('same key for a different purchase → refused', r1.s === 422 && (await bal(A.id)) === 9800, JSON.stringify(r1.j));
// keyless double taps
const n0 = sent('08033333333');
const [d1, d2] = await Promise.all([air(A, '08033333333'), air(A, '08033333333')]);
check('no key, same purchase twice at once → bought once', sent('08033333333') - n0 === 1 && (await bal(A.id)) === 9700, `${sent('08033333333') - n0} ${await bal(A.id)} ${[d1.s, d2.s]}`);
await new Promise((r) => setTimeout(r, 300));
const d3 = await air(A, '08033333333');
check('no key, same purchase again right after → treated as a double tap', d3.replay && (await bal(A.id)) === 9700, JSON.stringify(d3));
const d4 = await air(A, '08033333333', {}, 200);
check('no key, a different amount → goes through', d4.s === 200 && !d4.replay && (await bal(A.id)) === 9500, JSON.stringify(d4.j));
// failures can be retried
const P = await mk(50);
const f1 = await air(P, '08011111111');
await db.query('UPDATE users SET balance = 5000 WHERE id=$1', [P.id]);
const f2 = await air(P, '08011111111');
check('a failed attempt (not enough money) can be retried straight away', f1.s === 400 && f2.s === 200 && !f2.replay, JSON.stringify([f1.j, f2.j]));
// people don't share keys
const Bu = await mk(1000);
const b1 = await air(Bu, '08011111111', { 'idempotency-key': 'k1' });
check('another person using the same key is not affected', b1.s === 200 && !b1.replay && (await bal(Bu.id)) === 900, JSON.stringify(b1.j));
// old transfer endpoint
const T1 = await mk(5000), T2 = await mk(0);
const [t1, t2] = await Promise.all([1, 2].map(() => call('/api/wallet/transfer', { token: T1.t, body: { recipientId: T2.id, amount: 1000 } })));
check('old transfer double tap → money sent once', (await bal(T1.id)) === 4000 && (await bal(T2.id)) === 1000, `${await bal(T1.id)} ${await bal(T2.id)} ${JSON.stringify([t1.s, t2.s, t1.j, t2.j]).slice(0, 300)}`);
// admin
const [a1, a2] = await Promise.all([1, 2].map(() => call(`/api/admin/users/${T2.id}/balance`, { admin: 'smoke-admin', body: { type: 'credit', amount: 700, reason: 'goodwill' }, sameIp: '10.99.0.1' })));
check('admin credit double click → credited once', (await bal(T2.id)) === 1700, `${await bal(T2.id)} ${[a1.s, a2.s]}`);
const a3 = await call(`/api/admin/users/${T2.id}/balance`, { admin: 'wrong-key', body: { type: 'credit', amount: 700, reason: 'goodwill2' }, sameIp: '10.99.0.2' });
const a4 = await call(`/api/admin/users/${T2.id}/balance`, { admin: 'smoke-admin', body: { type: 'credit', amount: 700, reason: 'goodwill2' }, sameIp: '10.99.0.3' });
check('a wrong admin key does not block the right one', a3.s === 401 && a4.s === 200 && (await bal(T2.id)) === 2400, JSON.stringify([a3.s, a4.s]));
// switched off
for (const p of ['/api/giftcards/purchase', '/api/international/topup', '/api/cards/create', '/api/cards/abc/fund']) {
  const x = await call(p, { token: A.t, body: { amount: 10 } });
  check(`${p} is switched off`, x.s === 410 && x.j.code === 'discontinued', `${x.s} ${JSON.stringify(x.j)}`);
}
// reads untouched
const g = await call('/api/wallet/balance', { method: 'GET', token: A.t });
check('reading the balance is not affected', g.s === 200 && g.j.balance === 9500, JSON.stringify(g.j));
const rec = await call('/api/v2/admin/ledger/reconcile', { method: 'GET', admin: 'smoke-admin', sameIp: '10.99.0.9' });
check('books balance', rec.j.ok === true, JSON.stringify(rec.j).slice(0, 300));

console.log(out.join('\n')); console.log(`\n${out.filter((l) => l.startsWith('PASS')).length}/${out.length} passed`);
srv.kill(); await db.end(); process.exit(out.some((l) => l.startsWith('FAIL')) ? 1 : 0);
