// Ledger + /api/v2 tests against a real, disposable Postgres.
// Run: TEST_DATABASE_URL=postgres://... node --test backend/v2/test/ledger.test.mjs
// NEVER point this at the live database: it creates and drops tables.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import pg from 'pg';
import { initV2, mountV2, mountV2Webhooks } from '../routes.js';
import { lockWallet, withTx, reconcile } from '../ledger.js';

const url = process.env.TEST_DATABASE_URL;
if (!url || /supabase|railway|amazonaws/.test(url)) throw new Error('Set TEST_DATABASE_URL to a disposable local database');
const pool = new pg.Pool({ connectionString: url, max: 20 });
const SECRET = 'test-monnify-secret';
let base; let server;

const sign = (body) => crypto.createHmac('sha512', SECRET).update(body).digest('hex');
const api = async (path, { method = 'GET', body, user, admin, headers = {}, raw } = {}) => {
  const h = { ...headers };
  if (body !== undefined && !raw) h['content-type'] = 'application/json';
  if (user) h['x-test-user'] = String(user);
  if (admin) h['x-test-admin'] = '1';
  const r = await fetch(base + path, { method, headers: h, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const webhook = (payload, { signature, omitSig } = {}) => {
  const raw = JSON.stringify(payload);
  const headers = { 'content-type': 'application/json' };
  if (!omitSig) headers['monnify-signature'] = signature ?? sign(raw);
  return api('/api/v2/webhooks/monnify', { method: 'POST', raw, headers });
};
const event = (ref, amount, accountRef, extra = {}) => ({ eventType: 'SUCCESSFUL_TRANSACTION', eventData: { transactionReference: ref, amountPaid: amount, paymentStatus: 'PAID', product: { reference: accountRef }, paymentSourceInformation: [{ bankName: 'GTBank' }], ...extra } });
const bal = async (id) => Number((await pool.query('SELECT balance FROM users WHERE id = $1', [id])).rows[0].balance);
const mkUser = async (name, balance, extra = {}) => {
  const r = await pool.query(`INSERT INTO users (first_name, last_name, email, phone, balance, virtual_account_ref, status) VALUES ($1, 'Test', $2, $3, $4, $5, $6) RETURNING id`,
    [name, `${name.toLowerCase()}@t.ng`, `080${Math.floor(Math.random() * 1e8)}`, balance, `ONETAP-${name}`, extra.status || 'active']);
  return r.rows[0].id;
};
const setSettings = (v) => pool.query(`INSERT INTO settings (key, value) VALUES ('system', $1) ON CONFLICT (key) DO UPDATE SET value = $1`, [JSON.stringify(v)]);

test.before(async () => {
  await pool.query(`
    DROP TABLE IF EXISTS ledger_entries, ledger_transactions, ledger_accounts, webhook_events, transactions, settings, users CASCADE;
    CREATE TABLE users (id SERIAL PRIMARY KEY, first_name VARCHAR(100), last_name VARCHAR(100), email VARCHAR(255) UNIQUE, phone VARCHAR(20) UNIQUE,
      password_hash VARCHAR(255), balance DECIMAL(12,2) DEFAULT 0, status VARCHAR(20) DEFAULT 'active', virtual_account_ref VARCHAR(100),
      first_deposit_bonus_received BOOLEAN DEFAULT FALSE, created_at TIMESTAMP DEFAULT NOW());
    CREATE TABLE transactions (id SERIAL PRIMARY KEY, user_id INTEGER REFERENCES users(id), type VARCHAR(20), category VARCHAR(50), amount DECIMAL(12,2),
      profit DECIMAL(12,2) DEFAULT 0, balance_before DECIMAL(12,2), balance_after DECIMAL(12,2), status VARCHAR(20) DEFAULT 'pending',
      reference VARCHAR(100) UNIQUE, description TEXT, metadata JSONB DEFAULT '{}', created_at TIMESTAMP DEFAULT NOW());
    CREATE TABLE settings (key VARCHAR(100) PRIMARY KEY, value JSONB, updated_at TIMESTAMP DEFAULT NOW());
  `);
  await initV2(pool);
  await initV2(pool); // safe to run twice (server restarts)
  const app = express();
  mountV2Webhooks(app, { pool, monnifySecret: SECRET });
  app.use(express.json());
  const auth = async (req, res, next) => { const id = Number(req.headers['x-test-user']); if (!id) return res.status(401).json({}); req.user = (await pool.query('SELECT * FROM users WHERE id = $1', [id])).rows[0]; next(); };
  const adminAuth = (req, res, next) => (req.headers['x-test-admin'] ? next() : res.status(401).json({}));
  mountV2(app, { pool, auth, adminAuth });
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { server?.close(); await pool.end(); });

test('opening balance comes over from the old wallet', async () => {
  const id = await mkUser('Ada', 5000);
  const r = await api('/api/v2/wallet', { user: id });
  assert.equal(r.status, 200); assert.equal(r.body.balance, 5000);
  const h = await api('/api/v2/wallet/history', { user: id });
  assert.equal(h.body.entries.length, 1); assert.equal(h.body.entries[0].kind, 'opening_balance');
  assert.equal((await api('/api/v2/wallet', { user: id })).body.balance, 5000, 'no second opening entry');
});

test('deposit: signature required, bonuses applied once, old History row written', async () => {
  await setSettings({ funding_bonus_enabled: true, funding_bonus_percent: 2, first_deposit_bonus_enabled: true, first_deposit_minimum: 300, first_deposit_bonus_amount: 100 });
  const id = await mkUser('Bola', 0);
  assert.equal((await webhook(event('MNFY-1', 1000, 'ONETAP-Bola'), { omitSig: true })).status, 401, 'no signature');
  assert.equal((await webhook(event('MNFY-1', 1000, 'ONETAP-Bola'), { signature: 'f'.repeat(128) })).status, 401, 'wrong signature');
  assert.equal(await bal(id), 0);
  const ok = await webhook(event('MNFY-1', 1000, 'ONETAP-Bola'));
  assert.equal(ok.status, 200);
  assert.equal(await bal(id), 1120); // 1000 + 2% (20) + first deposit 100
  const row = (await pool.query(`SELECT * FROM transactions WHERE user_id = $1`, [id])).rows;
  assert.equal(row.length, 1); assert.equal(Number(row[0].amount), 1120); assert.equal(row[0].category, 'funding'); assert.equal(row[0].metadata.monnifyRef, 'MNFY-1');
  assert.equal((await pool.query('SELECT first_deposit_bonus_received f FROM users WHERE id = $1', [id])).rows[0].f, true);
  await webhook(event('MNFY-2', 1000, 'ONETAP-Bola'));
  assert.equal(await bal(id), 2140, 'second deposit: 2% only, no second first-deposit bonus');
});

test('deposit: the same notification sent 8 times at once credits once', async () => {
  await setSettings({});
  const id = await mkUser('Chidi', 0);
  const rs = await Promise.all(Array.from({ length: 8 }, () => webhook(event('MNFY-RACE', 2500, 'ONETAP-Chidi'))));
  assert.ok(rs.every((r) => r.status === 200), JSON.stringify(rs.map((r) => r.status)));
  assert.equal(await bal(id), 2500);
  assert.equal((await pool.query(`SELECT COUNT(*)::int n FROM transactions WHERE user_id = $1`, [id])).rows[0].n, 1);
});

test('deposit: already credited by the old webhook is not credited again', async () => {
  const id = await mkUser('Dayo', 1000);
  await pool.query(`INSERT INTO transactions (user_id, type, category, amount, status, reference, metadata) VALUES ($1, 'credit', 'funding', 1000, 'completed', 'CR-OLD', '{"monnifyRef":"MNFY-OLD"}')`, [id]);
  const r = await webhook(event('MNFY-OLD', 1000, 'ONETAP-Dayo'));
  assert.equal(r.status, 200); assert.equal(r.body.duplicate, true); assert.equal(await bal(id), 1000);
});

test('deposit: unknown account, unpaid and bad amounts are recorded, not credited', async () => {
  assert.equal((await webhook(event('MNFY-X', 500, 'ONETAP-NOBODY'))).body.unmatched, true);
  assert.equal((await webhook(event('MNFY-Y', 500, 'ONETAP-Ada', { paymentStatus: 'PENDING' }))).body.ignored, true);
  assert.equal((await webhook(event('MNFY-Z', 'abc', 'ONETAP-Ada'))).body.rejected, true);
  const ev = await api('/api/v2/admin/webhooks?status=unmatched', { admin: true });
  assert.ok(ev.body.events.some((e) => e.event_key === 'MNFY-X'));
});

test('transfer: validation', async () => {
  const a = await mkUser('Emeka', 5000); const b = await mkUser('Funmi', 0);
  for (const [amount, code] of [['abc', 'bad_amount'], [50, 'min_amount'], [2000000, 'max_amount'], [-500, 'min_amount']]) {
    const r = await api('/api/v2/wallet/transfer', { method: 'POST', user: a, body: { recipientId: b, amount } });
    assert.equal(r.status, 400, String(amount)); assert.equal(r.body.code, code);
  }
  assert.equal((await api('/api/v2/wallet/transfer', { method: 'POST', user: a, body: { recipientId: a, amount: 500 } })).body.code, 'self');
  assert.equal((await api('/api/v2/wallet/transfer', { method: 'POST', user: a, body: { recipientId: b, amount: 6000 } })).body.code, 'insufficient_funds');
  const blocked = await mkUser('Gbenga', 0, { status: 'blocked' });
  assert.equal((await api('/api/v2/wallet/transfer', { method: 'POST', user: a, body: { recipientId: blocked, amount: 500 } })).body.code, 'recipient_blocked');
  assert.equal(await bal(a), 5000); assert.equal(await bal(b), 0);
});

test('transfer: works, writes both History rows, and a retry with the same key sends once', async () => {
  const a = await mkUser('Halima', 5000); const b = await mkUser('Ifeanyi', 100);
  const send = () => api('/api/v2/wallet/transfer', { method: 'POST', user: a, body: { recipientId: b, amount: 1500, note: 'lunch' }, headers: { 'idempotency-key': 'k1' } });
  const r1 = await send(); const r2 = await send();
  assert.equal(r1.status, 200); assert.equal(r1.body.duplicate, false); assert.equal(r2.body.duplicate, true); assert.equal(r2.body.reference, r1.body.reference);
  assert.equal(await bal(a), 3500); assert.equal(await bal(b), 1600);
  const rows = (await pool.query(`SELECT user_id, type, amount, description FROM transactions WHERE category = 'transfer' AND user_id IN ($1, $2) ORDER BY id`, [a, b])).rows;
  assert.equal(rows.length, 2); assert.match(rows[0].description, /Transfer to Ifeanyi Test: lunch/); assert.match(rows[1].description, /Transfer from Halima Test/);
});

test('transfer: 12 parallel sends can never overdraw', async () => {
  const a = await mkUser('Kelechi', 5000); const b = await mkUser('Lola', 0);
  const rs = await Promise.all(Array.from({ length: 12 }, (_, i) => api('/api/v2/wallet/transfer', { method: 'POST', user: a, body: { recipientId: b, amount: 1000 }, headers: { 'idempotency-key': `p${i}` } })));
  assert.equal(rs.filter((r) => r.status === 200).length, 5);
  assert.ok(rs.filter((r) => r.status !== 200).every((r) => r.body.code === 'insufficient_funds'), JSON.stringify(rs.map((r) => r.body)));
  assert.equal(await bal(a), 0); assert.equal(await bal(b), 5000);
});

test('transfer: opposite transfers at the same time do not deadlock', async () => {
  const a = await mkUser('Musa', 10000); const b = await mkUser('Ngozi', 10000);
  const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => api('/api/v2/wallet/transfer', { method: 'POST', user: i % 2 ? a : b, body: { recipientId: i % 2 ? b : a, amount: 500 }, headers: { 'idempotency-key': `d${i}` } })));
  assert.ok(rs.every((r) => r.status === 200), JSON.stringify(rs.map((r) => r.body)));
  assert.equal(await bal(a) + await bal(b), 20000);
});

test('old code changes are pulled in before the next posting', async () => {
  const a = await mkUser('Obi', 3000); const b = await mkUser('Pat', 0);
  await api('/api/v2/wallet', { user: a });
  await pool.query('UPDATE users SET balance = balance - 700 WHERE id = $1', [a]); // e.g. an airtime purchase by the old code
  const r = await api('/api/v2/wallet/transfer', { method: 'POST', user: a, body: { recipientId: b, amount: 2300 } });
  assert.equal(r.status, 200); assert.equal(await bal(a), 0);
  const kinds = (await api('/api/v2/wallet/history', { user: a })).body.entries.map((e) => e.kind);
  assert.deepEqual(kinds, ['transfer', 'legacy_sync', 'opening_balance']);
  assert.equal((await api('/api/v2/wallet/transfer', { method: 'POST', user: a, body: { recipientId: b, amount: 100 } })).body.code, 'insufficient_funds');
});

test('admin adjustments', async () => {
  const a = await mkUser('Quadri', 1000);
  assert.equal((await api(`/api/v2/admin/wallet/${a}/adjust`, { method: 'POST', body: { type: 'credit', amount: 500, reason: 'Refund OT-1' } })).status, 401, 'admin only');
  assert.equal((await api(`/api/v2/admin/wallet/${a}/adjust`, { method: 'POST', admin: true, body: { type: 'credit', amount: 500, reason: 'Refund OT-1' }, headers: { 'idempotency-key': 'a1' } })).status, 200);
  assert.equal((await api(`/api/v2/admin/wallet/${a}/adjust`, { method: 'POST', admin: true, body: { type: 'credit', amount: 500, reason: 'Refund OT-1' }, headers: { 'idempotency-key': 'a1' } })).body.duplicate, true);
  assert.equal(await bal(a), 1500);
  assert.equal((await api(`/api/v2/admin/wallet/${a}/adjust`, { method: 'POST', admin: true, body: { type: 'debit', amount: 9999, reason: 'x' } })).status, 400);
  assert.equal((await api(`/api/v2/admin/wallet/${a}/adjust`, { method: 'POST', admin: true, body: { type: 'debit', amount: 200, reason: '' } })).body.code, 'no_reason');
  assert.equal((await api(`/api/v2/admin/wallet/${a}/adjust`, { method: 'POST', admin: true, body: { type: 'debit', amount: 1500, reason: 'Clawback of test credit' } })).status, 200);
  assert.equal(await bal(a), 0);
});

test('a corrupted old balance is refused, not spread', async () => {
  const a = await mkUser('Ruth', 0);
  await pool.query(`UPDATE users SET balance = 'NaN' WHERE id = $1`, [a]);
  const r = await api('/api/v2/wallet', { user: a });
  assert.equal(r.status, 409); assert.equal(r.body.code, 'corrupt_balance');
});

test('the books balance', async () => {
  const r = await api('/api/v2/admin/ledger/reconcile', { admin: true });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true, JSON.stringify(r.body));
  assert.deepEqual(r.body.unbalancedTransactions, []); assert.deepEqual(r.body.accountDrift, []);
  const sum = (await pool.query('SELECT SUM(balance_kobo)::bigint s FROM ledger_accounts')).rows[0].s;
  assert.equal(Number(sum), 0, 'all accounts together sum to zero');
  assert.equal(r.body.walletsAwaitingSync.length, 0);
  // lockWallet inside our own transaction, for completeness
  const id = (await pool.query(`SELECT id FROM users WHERE first_name = 'Ada'`)).rows[0].id;
  const w = await withTx(pool, (c) => lockWallet(c, id));
  assert.equal(w.balanceKobo, 500000);
  assert.ok((await reconcile(pool)).ok);
});
