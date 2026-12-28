// End-to-end: the real server.js + a fake WiseSub + a throwaway Postgres.
import pg from 'pg';
import jwt from 'jsonwebtoken';
import { spawn } from 'node:child_process';
import { start, calls, setStatus } from './fakewise.mjs';

const B = 'http://127.0.0.1:5055';
const DB = 'postgres://test:test@localhost:54330/onetap';
await start(5066);
const srv = spawn('node', ['server.js'], {
  cwd: '/tmp/smoke',
  env: { PATH: process.env.PATH, PORT: '5055', DATABASE_URL: DB, JWT_SECRET: 'smoke-jwt', ADMIN_PASSWORD: 'smoke-admin', MONNIFY_SECRET_KEY: 'smoke-monnify',
    WISESUB_API_KEY: 'WS_test', WISESUB_API_SECRET: 'sec_test', WISESUB_ENV: process.env.WS_ENV || 'live', WISESUB_BASE_URL: 'http://127.0.0.1:5066/api/partner/v1' },
});
let log = ''; srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
for (let i = 0; i < 60 && !/Server: http/.test(log); i++) await new Promise((r) => setTimeout(r, 500));
if (!/Server: http/.test(log)) { console.log(log.slice(-3000)); process.exit(1); }

const pool = new pg.Pool({ connectionString: DB });
let ipN = 0;
const call = async (path, { method = 'GET', body, token, admin, headers = {} } = {}) => {
  const h = { 'x-forwarded-for': `10.0.${Math.floor(ipN / 250)}.${(ipN++ % 250) + 1}`, ...headers };
  if (body !== undefined) h['content-type'] = 'application/json';
  if (token) h.authorization = `Bearer ${token}`;
  if (admin) h['x-admin-key'] = 'smoke-admin';
  const r = await fetch(B + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch {}
  return { s: r.status, j };
};
const out = []; const check = (name, ok, extra = '') => out.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra && !ok ? `  (${extra})` : ''}`);
const bal = async (id) => Number((await pool.query('SELECT balance FROM users WHERE id=$1', [id])).rows[0].balance);
const order = async (ref) => (await pool.query('SELECT * FROM bill_orders WHERE reference=$1', [ref])).rows[0];
const txRow = async (ref) => (await pool.query('SELECT * FROM transactions WHERE reference=$1', [ref])).rows[0];
let k = 0; const key = () => ({ 'idempotency-key': `t-${Date.now()}-${k++}` });

await pool.query(`INSERT INTO settings (key, value) VALUES ('pricing', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
  [JSON.stringify({ airtime_markup: 0, data_markup: 10, electricity_markup: 1, cable_markup: 2, education_markup: 0, betting_markup: 0, kyc_profit: 50 })]);
const uid = (await pool.query(`INSERT INTO users (first_name,last_name,email,phone,balance,virtual_account_ref,status) VALUES ('Bill','Payer',$1,$2,10000,$3,'active') RETURNING id`, [`b${Date.now()}@t.ng`, `070${String(Date.now()).slice(-8)}`, `ONETAP-B${Date.now()}`])).rows[0].id;
const T = jwt.sign({ userId: uid }, 'smoke-jwt');

if (process.env.WS_ENV === 'test') {
  let t = await call('/api/vtu/airtime', { method: 'POST', token: T, headers: key(), body: { network: 1, phone: '08022222222', amount: 100 } });
  check('test mode: a real number is refused, nothing charged, WiseSub not called', t.s === 503 && t.j.code === 'test_mode' && (await bal(uid)) === 10000 && !calls.some((c) => c.path === '/purchase'), JSON.stringify(t.j));
  t = await call('/api/bills/electricity/pay', { method: 'POST', token: T, headers: key(), body: { disco: 'ikeja', meterNumber: '45012345678', amount: 1000 } });
  check('test mode: real meter refused too', t.s === 503 && (await bal(uid)) === 10000, JSON.stringify(t.j));
  t = await call('/api/vtu/airtime', { method: 'POST', token: T, headers: key(), body: { network: 1, phone: '08011111111', amount: 100 } });
  check('test mode: WiseSub test number still works', t.s === 200 && t.j.success, JSON.stringify(t.j));
  console.log(out.join('\n')); srv.kill(); await pool.end(); process.exit(out.some((l) => l.startsWith('FAIL')) ? 1 : 0);
}

// ---- catalogue ----
let r = await call('/api/settings/pricing'); check('0% airtime markup stays 0 (was forced to 2)', r.j.airtime_markup === 0, JSON.stringify(r.j));
r = await call('/api/vtu/data-plans/1', { token: T });
const plans = r.j.plans || [];
check('data plans from WiseSub with markup, cheapest first; talk bundles and duplicate codes left out', plans.length === 4 && plans[0].price === 275 && plans.find((p) => p.id === 'mtn-cg-1gb').price === 495, JSON.stringify(plans));
check('plan cards have size, validity and type', plans.find((p) => p.id === 'mtn-awoof-2gb')?.size === '2GB' && plans.find((p) => p.id === 'mtn-awoof-2gb')?.type === 'Awoof' && plans[0].validity === '30 days', JSON.stringify(plans));
r = await call('/api/bills/electricity/discos'); check('discos from WiseSub', r.j.discos?.[0]?.id === 'ikeja', JSON.stringify(r.j));
r = await call('/api/bills/cable/plans/dstv'); check('cable plans (raw price; app adds markup)', r.j.plans?.[0]?.price === 4400, JSON.stringify(r.j));

// ---- airtime ----
r = await call('/api/vtu/airtime', { method: 'POST', token: T, headers: key(), body: { network: 1, phone: '08011111111', amount: 500, total: 500 } });
check('airtime delivered', r.s === 200 && r.j.success && !r.j.pending && r.j.newBalance === 9500, JSON.stringify(r.j));
const airRef = r.j.reference;
let last = calls.filter((c) => c.path === '/purchase').at(-1);
check('WiseSub got face value, right network and a dated reference', last.body.amount === 500 && last.body.provider_code === 'mtn' && /^\d{12}OT/.test(last.body.reference), JSON.stringify(last.body));
check('wallet charged once, History row completed', (await bal(uid)) === 9500 && (await txRow(airRef))?.status === 'completed', String(await bal(uid)));

r = await call('/api/vtu/airtime', { method: 'POST', token: T, headers: key(), body: { network: 1, phone: '08011111111', amount: 500, total: 600 } });
check('wrong total shown → price_changed, nothing charged', r.s === 409 && r.j.code === 'price_changed' && (await bal(uid)) === 9500, JSON.stringify(r.j));

// ---- definite failure → instant refund ----
r = await call('/api/vtu/airtime', { method: 'POST', token: T, headers: key(), body: { network: 1, phone: '08022222222', amount: 300 } });
check('definite failure is refunded at once', r.s === 400 && r.j.refunded && (await bal(uid)) === 9500, JSON.stringify(r.j));
const fRef = r.j.reference;
check('failed order marked refunded, History shows failed + refund', (await order(fRef)).status === 'refunded' && (await txRow(fRef)).status === 'failed' && !!(await txRow(`${fRef}-RF`)), (await order(fRef))?.status);

// ---- gateway error, provider says delivered ----
r = await call('/api/vtu/airtime', { method: 'POST', token: T, headers: key(), body: { network: 1, phone: '08033333333', amount: 200 } });
check('gateway error but status says delivered → success, no refund', r.s === 200 && r.j.success && !r.j.pending && (await bal(uid)) === 9300, JSON.stringify(r.j));

// ---- gateway error, provider says failed ----
r = await call('/api/vtu/airtime', { method: 'POST', token: T, headers: key(), body: { network: 1, phone: '08044444444', amount: 200 } });
check('gateway error and status says failed → refunded', r.s === 400 && r.j.refunded && (await bal(uid)) === 9300, JSON.stringify(r.j));

// ---- no answer → pending, money held ----
r = await call('/api/vtu/airtime', { method: 'POST', token: T, headers: key(), body: { network: 1, phone: '08055555555', amount: 100 } });
const pRef = r.j.reference;
check('no answer → pending, money held (not refunded early)', r.s === 200 && r.j.pending === true && (await bal(uid)) === 9200 && (await order(pRef)).status === 'pending' && (await txRow(pRef)).status === 'pending', JSON.stringify(r.j));

// ---- data ----
r = await call('/api/vtu/data', { method: 'POST', token: T, headers: key(), body: { network: 1, phone: '08011111111', planId: 'mtn-cg-1gb', total: 495 } });
check('data delivered at catalogue price + markup', r.s === 200 && r.j.success && (await bal(uid)) === 8705, JSON.stringify(r.j));
last = calls.filter((c) => c.path === '/purchase').at(-1);
check('WiseSub got the package code', last.body.package_code === 'mtn-cg-1gb' && last.body.service_type === 'data', JSON.stringify(last.body));
r = await call('/api/vtu/data', { method: 'POST', token: T, headers: key(), body: { network: 1, phone: '08011111111', planId: 'mtn-dup-1gb' } });
check('a package code WiseSub lists twice cannot be bought', r.s === 400 && (await bal(uid)) === 8705, JSON.stringify(r.j));
r = await call('/api/vtu/data', { method: 'POST', token: T, headers: key(), body: { network: 1, phone: '08011111111', planId: 'mtn-cg-1gb', total: 400 } });
check('data with a stale price shown → price_changed, nothing charged', r.s === 409 && (await bal(uid)) === 8705, JSON.stringify(r.j));
r = await call('/api/vtu/data', { method: 'POST', token: T, headers: key(), body: { network: 1, phone: '08011111111', planId: 'nope' } });
check('unknown plan refused before charging', r.s >= 400 && (await bal(uid)) === 8705, JSON.stringify(r.j));

// ---- retries and double taps ----
const same = { 'idempotency-key': 'double-tap-1', 'x-forwarded-for': '10.9.9.9' };
const [a1, a2] = await Promise.all([
  call('/api/vtu/airtime', { method: 'POST', token: T, headers: same, body: { network: 1, phone: '08066666666', amount: 100 } }),
  call('/api/vtu/airtime', { method: 'POST', token: T, headers: same, body: { network: 1, phone: '08066666666', amount: 100 } }),
]);
const bought = calls.filter((c) => c.path === '/purchase' && c.body.recipient === '08066666666').length;
check('double tap at the same moment: charged once, sent once', (await bal(uid)) === 8605 && bought === 1, `bal ${await bal(uid)} sent ${bought} ${JSON.stringify([a1.j, a2.j])}`);
r = await call('/api/vtu/airtime', { method: 'POST', token: T, headers: same, body: { network: 1, phone: '08066666666', amount: 100 } });
check('retry later reports the first result', r.s === 200 && (await bal(uid)) === 8605 && calls.filter((c) => c.path === '/purchase' && c.body.recipient === '08066666666').length === 1, JSON.stringify(r.j));

// ---- not enough money ----
r = await call('/api/vtu/airtime', { method: 'POST', token: T, headers: key(), body: { network: 1, phone: '08011111111', amount: 50000 } });
check('not enough money → refused, nothing sent', r.s === 400 && (await bal(uid)) === 8605 && calls.filter((c) => c.body?.amount === 50000).length === 0, JSON.stringify(r.j));

// ---- electricity ----
r = await call('/api/bills/electricity/verify', { method: 'POST', token: T, body: { disco: 'ikeja', meterNumber: '1111111111111', meterType: 'prepaid' } });
check('meter verify gives the customer name', r.j.customerName === 'ADA OBI', JSON.stringify(r.j));
r = await call('/api/bills/electricity/pay', { method: 'POST', token: T, headers: key(), body: { disco: 'ikeja', meterNumber: '1111111111111', amount: 1000, total: 1010, meterType: 'prepaid' } });
check('electricity paid; token returned; 1% markup charged once', r.s === 200 && r.j.token === '12345678901234567890' && (await bal(uid)) === 7595, JSON.stringify(r.j));
last = calls.filter((c) => c.path === '/purchase').at(-1);
check('WiseSub got ₦1,000 (face value), not 1,010', last.body.amount === 1000, JSON.stringify(last.body));

// ---- cable ----
r = await call('/api/bills/cable/verify', { method: 'POST', token: T, body: { provider: 'dstv', smartcardNumber: '1212121212' } });
check('decoder verify gives the name and bouquet', r.j.customerName === 'EMEKA ONU' && r.j.currentPlan === 'DStv Padi', JSON.stringify(r.j));
r = await call('/api/bills/cable/pay', { method: 'POST', token: T, headers: key(), body: { provider: 'dstv', smartcardNumber: '1212121212', planId: 'dstv-padi', total: 4488 } });
check('cable paid at plan + 2%', r.s === 200 && r.j.success && (await bal(uid)) === 3107, JSON.stringify(r.j));

// ---- PAY ENGINE ----
r = await call('/api/ai/execute', { method: 'POST', token: T, body: { action: { type: 'getPlans', network: 1 } } });
check('PAY ENGINE lists live plans', r.j.success && /500MB/.test(r.j.message) && r.j.plans?.length === 4, JSON.stringify(r.j).slice(0, 200));
r = await call('/api/ai/execute', { method: 'POST', token: T, body: { action: { type: 'data', network: 1, phone: '+2348011111111', planId: '1GB' } } });
check('PAY ENGINE: "1GB" picks the cheapest 1GB and buys it', r.j.success && (await bal(uid)) === 2612, `${JSON.stringify(r.j)} bal ${await bal(uid)}`);
r = await call('/api/ai/execute', { method: 'POST', token: T, body: { action: { type: 'data', network: 1, phone: '08011111111', planId: '1GB' } } });
check('PAY ENGINE: same request in the same minute is not bought twice', (await bal(uid)) === 2612, `bal ${await bal(uid)}`);
r = await call('/api/ai/execute', { method: 'POST', token: T, body: { action: { type: 'airtime', network: 1, phone: '08011111111', amount: 100 } } });
check('PAY ENGINE airtime goes through the same engine', r.j.success && (await bal(uid)) === 2512 && /✅/.test(r.j.message), JSON.stringify(r.j));

// ---- background settling of pending orders ----
const { resolvePending } = await import('/tmp/smoke/v2/bills.js');
await pool.query(`UPDATE bill_orders SET created_at = now() - interval '2 minutes' WHERE reference = $1`, [pRef]);
let done = await resolvePending(pool, { checkStatus: async () => 'not_found' });
check('pending + not found after 2 min → still pending (waits 15 min)', done.length === 0 && (await order(pRef)).status === 'pending', JSON.stringify(done));
setStatus(pRef, 'successful');
done = await resolvePending(pool, { checkStatus: async () => 'successful' });
check('provider later confirms → delivered, money kept', (await order(pRef)).status === 'successful' && (await txRow(pRef)).status === 'completed' && (await bal(uid)) === 2512, JSON.stringify(done));

r = await call('/api/vtu/airtime', { method: 'POST', token: T, headers: key(), body: { network: 1, phone: '08055555555', amount: 100 } });
const p2 = r.j.reference;
await pool.query(`UPDATE bill_orders SET created_at = now() - interval '20 minutes' WHERE reference = $1`, [p2]);
done = await resolvePending(pool, { checkStatus: async () => 'not_found' });
check('never reached the provider after 15 min → refunded', (await order(p2)).status === 'refunded' && (await bal(uid)) === 2512, JSON.stringify(done));

r = await call('/api/vtu/airtime', { method: 'POST', token: T, headers: key(), body: { network: 1, phone: '08055555555', amount: 100 } });
const p3 = r.j.reference; setStatus(p3, 'pending');
await pool.query(`UPDATE bill_orders SET created_at = now() - interval '25 hours' WHERE reference = $1`, [p3]);
done = await resolvePending(pool, { checkStatus: async () => 'pending' });
check('stuck 24h → needs review, no automatic refund', (await order(p3)).status === 'needs_review' && (await bal(uid)) === 2412, JSON.stringify(done));

// ---- admin ----
r = await call('/api/v2/admin/bills?status=needs_review'); check('admin bill orders need the admin key', r.s === 401, String(r.s));
r = await call('/api/v2/admin/bills?status=needs_review', { admin: true }); check('admin sees the order waiting for review', r.j.orders?.length === 1 && r.j.orders[0].reference === p3, JSON.stringify(r.j).slice(0, 200));
r = await call(`/api/v2/admin/bills/${p3}`, { method: 'POST', admin: true, body: { action: 'refund', note: 'customer says not received' } });
check('admin refund gives the money back', r.j.status === 'refunded' && (await bal(uid)) === 2512, JSON.stringify(r.j));
r = await call(`/api/v2/admin/bills/${p3}`, { method: 'POST', admin: true, body: { action: 'refund' } });
check('cannot refund twice', r.s === 409 && (await bal(uid)) === 2512, JSON.stringify(r.j));

// ---- books ----
r = await call('/api/v2/admin/ledger/reconcile', { admin: true });
check('books balance after everything', r.j.ok === true, JSON.stringify(r.j).slice(0, 300));
const prof = (await pool.query(`SELECT coalesce(sum(profit_kobo),0)::bigint AS p FROM bill_orders WHERE status='successful'`)).rows[0].p;
check('profit recorded only on delivered orders (₦45+₦10+₦88+₦45 = ₦188)', Number(prof) === 18800, String(prof));
r = await call('/api/wallet/transactions', { token: T });
check('History shows the purchases', (r.j.transactions || []).filter((t) => ['airtime', 'data', 'electricity', 'cable'].includes(t.category)).length >= 8, String((r.j.transactions || []).length));

console.log(out.join('\n'));
console.log(`\n${out.filter((l) => l.startsWith('PASS')).length}/${out.length} passed`);
srv.kill(); await pool.end();
process.exit(out.some((l) => l.startsWith('FAIL')) ? 1 : 0);
