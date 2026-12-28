// /api/v2: wallet, funding and transfers on the ledger. Runs inside the existing server, side by side with /api.
import express from 'express';
import crypto from 'crypto';
import { initLedger, recordDeposit, transfer, adjust, walletOf, history, reconcile, toKobo, toNaira, LedgerError } from './ledger.js';

const fail = (res, e) => {
  if (e instanceof LedgerError) return res.status(e.status).json({ error: e.message, code: e.code });
  console.error('[v2] error:', e);
  return res.status(500).json({ error: 'Something went wrong. Nothing was charged.' });
};

export const verifyMonnify = (secret, raw, signature) => {
  if (!secret) return false;
  const want = Buffer.from(crypto.createHmac('sha512', secret).update(raw).digest('hex'), 'utf8');
  const got = Buffer.from(String(signature || ''), 'utf8');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
};

async function systemSettings(pool) {
  const r = await pool.query("SELECT value FROM settings WHERE key = 'system'");
  return r.rows[0]?.value || {};
}

// Must be mounted BEFORE express.json(): the signature is over the raw body.
export function mountV2Webhooks(app, { pool, monnifySecret }) {
  app.post('/api/v2/webhooks/monnify', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    if (!monnifySecret) return res.status(503).json({ error: 'Webhook not configured' });
    if (!verifyMonnify(monnifySecret, raw, req.headers['monnify-signature'])) return res.status(401).json({ error: 'Invalid signature' });
    let payload;
    try { payload = JSON.parse(raw); } catch { return res.status(400).json({ error: 'Bad JSON' }); }
    const d = payload.eventData || {};
    const eventKey = d.transactionReference || d.paymentReference || crypto.createHash('sha256').update(raw).digest('hex');
    const mark = (status, error = null) => pool.query(
      `UPDATE webhook_events SET status = $1, error = $2, processed_at = now() WHERE provider = 'monnify' AND event_key = $3`, [status, error, eventKey]);
    try {
      const ev = await pool.query(
        `INSERT INTO webhook_events (provider, event_key, event_type, payload) VALUES ('monnify', $1, $2, $3)
         ON CONFLICT (provider, event_key) DO UPDATE SET payload = EXCLUDED.payload RETURNING status`,
        [eventKey, payload.eventType || null, JSON.stringify(payload)]);
      if (ev.rows[0].status === 'processed') return res.json({ ok: true, duplicate: true });
      if (payload.eventType !== 'SUCCESSFUL_TRANSACTION') { await mark('ignored'); return res.json({ ok: true, ignored: true }); }
      if (d.paymentStatus && d.paymentStatus !== 'PAID') { await mark('ignored', `paymentStatus ${d.paymentStatus}`); return res.json({ ok: true, ignored: true }); }
      const amountKobo = toKobo(d.amountPaid ?? d.amount);
      if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) { await mark('rejected', 'Bad amount'); return res.json({ ok: true, rejected: true }); }
      const accountRef = d.product?.reference;
      const u = accountRef ? await pool.query('SELECT id FROM users WHERE virtual_account_ref = $1', [accountRef]) : { rows: [] };
      if (!u.rows[0]) { await mark('unmatched', `No user for account reference ${accountRef || '(none)'}`); return res.json({ ok: true, unmatched: true }); }
      const out = await recordDeposit(pool, {
        userId: u.rows[0].id, amountKobo, providerRef: d.transactionReference,
        payerBank: d.paymentSourceInformation?.[0]?.bankName || 'Bank Transfer', settings: await systemSettings(pool),
        metadata: { settlementAmount: d.settlementAmount, paidOn: d.paidOn, paymentMethod: d.paymentMethod },
      });
      await mark('processed');
      return res.json({ ok: true, duplicate: out.duplicate, reference: out.reference });
    } catch (e) {
      console.error('[v2] monnify webhook failed:', e.message);
      await mark('failed', e.message).catch(() => {});
      return res.status(500).json({ error: 'Will retry' }); // Monnify retries; deposits are idempotent.
    }
  });
}

export function mountV2(app, { pool, auth, adminAuth, limiter = (q, s, n) => n(), checkPayments = (q, s, n) => n() }) {
  const idem = (req) => String(req.headers['idempotency-key'] || req.body?.idempotencyKey || '').slice(0, 100) || null;

  app.get('/api/v2/wallet', auth, async (req, res) => {
    try { const w = await walletOf(pool, req.user.id); res.json({ balance: toNaira(w.balanceKobo), currency: 'NGN' }); } catch (e) { fail(res, e); }
  });

  app.get('/api/v2/wallet/history', auth, async (req, res) => {
    try { res.json({ entries: await history(pool, req.user.id, { before: req.query.before ? Number(req.query.before) : null, limit: req.query.limit }) }); } catch (e) { fail(res, e); }
  });

  app.post('/api/v2/wallet/transfer', auth, limiter, checkPayments, async (req, res) => {
    try {
      const { recipientId, amount, note } = req.body || {};
      if (!recipientId) return res.status(400).json({ error: 'Choose who to send to' });
      const out = await transfer(pool, { senderId: req.user.id, recipientId: Number(recipientId), amountKobo: toKobo(amount), note, idempotencyKey: idem(req) });
      res.json({ success: true, duplicate: out.duplicate, reference: out.reference, message: `₦${Number(amount).toLocaleString('en-NG')} sent to ${out.recipientName}`, newBalance: out.balanceKobo != null ? toNaira(out.balanceKobo) : undefined });
    } catch (e) { fail(res, e); }
  });

  app.post('/api/v2/admin/wallet/:userId/adjust', adminAuth, async (req, res) => {
    try {
      const { type, amount, reason } = req.body || {};
      const out = await adjust(pool, { userId: Number(req.params.userId), direction: type, amountKobo: toKobo(amount), reason, idempotencyKey: idem(req) });
      res.json({ success: true, duplicate: out.duplicate, reference: out.reference, newBalance: out.balanceKobo != null ? toNaira(out.balanceKobo) : undefined });
    } catch (e) { fail(res, e); }
  });

  app.get('/api/v2/admin/ledger/reconcile', adminAuth, async (req, res) => {
    try { res.json(await reconcile(pool)); } catch (e) { fail(res, e); }
  });

  app.get('/api/v2/admin/webhooks', adminAuth, async (req, res) => {
    try {
      const status = ['received', 'processed', 'ignored', 'rejected', 'unmatched', 'failed'].includes(req.query.status) ? req.query.status : null;
      const r = await pool.query(
        `SELECT id, provider, event_key, event_type, status, error, created_at, processed_at, payload->'eventData'->>'amountPaid' AS amount
         FROM webhook_events ${status ? 'WHERE status = $1' : ''} ORDER BY id DESC LIMIT 100`, status ? [status] : []);
      res.json({ events: r.rows });
    } catch (e) { fail(res, e); }
  });
}

export async function initV2(pool) {
  await initLedger(pool);
  console.log('✅ v2 ledger tables ready');
}
