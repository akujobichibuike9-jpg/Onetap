// Virtual numbers (SMSPool = standard, 5sim = Pro) on the ledger.
//
//   order:  lock wallet → hold the price (wallet → sys:numbers_clearing) → buy the number.
//           Provider says no / doesn't answer → the hold is refunded at once.
//   code:   once a code has been seen the money is kept, and the order can never be refunded.
//   refund: one place does it (refundNumber), with the order row locked and a fixed idempotency key,
//           so double taps, a cancel racing the expiry check, or a retry can only ever refund once.
//   cancel: we refund only if the provider confirms the cancel (or the order is already closed there
//           with no code). If the provider can't be reached we say "try again" and keep the money held.
//   expiry: every minute we look at numbers past their time. No code + provider closed it → refund.
//           Still unclear after 24h → needs_review (a person decides).
import crypto from 'node:crypto';
import { SYS, withTx, lockWallet, _postWithin as post, legacyRow, LedgerError, toKobo, toNaira } from './ledger.js';

const FINAL = ['completed', 'cancelled', 'expired', 'failed'];
const REFUNDED = ['cancelled', 'expired', 'failed'];
const genRef = () => `NUM${Date.now()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
const legacyRef = (o) => o.reference || (o.provider === 'fivesim' ? `SMSPRO-${o.order_id}` : `SMS-${o.order_id}`);
const errText = (e) => { const d = e?.response?.data; return typeof d === 'string' ? d : d?.message || d?.error || e?.message || ''; };
const isDefiniteHttp = (e) => { const s = e?.response?.status; return s >= 400 && s < 500 && s !== 408 && s !== 429; };

export async function initNumbers(pool) {
  await pool.query(`
    ALTER TABLE sms_orders ADD COLUMN IF NOT EXISTS provider VARCHAR(20) DEFAULT 'smspool';
    ALTER TABLE sms_orders ADD COLUMN IF NOT EXISTS reference VARCHAR(60);
    ALTER TABLE sms_orders ADD COLUMN IF NOT EXISTS ledger BOOLEAN DEFAULT false;
    ALTER TABLE sms_orders ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP;
    ALTER TABLE sms_orders ADD COLUMN IF NOT EXISTS checks INTEGER DEFAULT 0;
    ALTER TABLE sms_orders ADD COLUMN IF NOT EXISTS idem_key TEXT;
    ALTER TABLE sms_orders ADD COLUMN IF NOT EXISTS note TEXT;
    CREATE UNIQUE INDEX IF NOT EXISTS sms_orders_idem ON sms_orders (idem_key) WHERE idem_key IS NOT NULL;
    CREATE INDEX IF NOT EXISTS sms_orders_open ON sms_orders (status, created_at) WHERE status IN ('reserving', 'pending', 'cancelling');
  `);
}

// ---------- provider adapters (they reuse the server's existing HTTP helpers) ----------
// buy    → { ok, id, phone, expiresIn } | { fail, message } | { unknown, message }
// check  → { code, state: 'received' | 'waiting' | 'closed' | 'unknown' } | null (couldn't ask)
// cancel → 'cancelled' | 'has_sms' | 'closed' | 'error'
export function smsPoolAdapter(request) {
  return {
    name: 'smspool',
    async buy(service, country) {
      try {
        const d = await request('/purchase/sms', { service, country });
        if ((d.success === 1 || d.success === true || d.success === '1') && d.order_id) {
          return { ok: true, id: String(d.order_id), phone: d.phonenumber || d.number, expiresIn: Number(d.expires_in) > 0 ? Number(d.expires_in) : 1200 };
        }
        return { fail: true, message: d.message || d.error || 'No number' };
      } catch (e) { return isDefiniteHttp(e) ? { fail: true, message: errText(e) } : { unknown: true, message: errText(e) }; }
    },
    async check(id) {
      try {
        const d = await request('/sms/check', { orderid: id });
        const code = d.full_code || d.sms || d.code || null;
        if (code) return { code: String(code), state: 'received' };
        const s = Number(d.status);
        // 1 pending, 4 resend = still waiting; 2 expired, 5 cancelled, 6 refunded = closed with no code
        return { code: null, state: [1, 4].includes(s) ? 'waiting' : [2, 5, 6].includes(s) ? 'closed' : 'unknown' };
      } catch { return null; }
    },
    async cancel(id) {
      try {
        const d = await request('/sms/cancel', { orderid: id });
        if (d.success === 1 || d.success === true || d.success === '1') return 'cancelled';
        const m = String(d.message || d.error || '').toLowerCase();
        if (/received|has sms|already (been )?completed/.test(m)) return 'has_sms';
        if (/already|refund|expired|cancel/.test(m)) return 'closed';
        return 'error'; // includes 'order not found': unclear, so no refund
      } catch (e) {
        const m = errText(e).toLowerCase();
        if (/received|has sms/.test(m)) return 'has_sms';
        if (isDefiniteHttp(e) && /already|refund|expired|cancel/.test(m)) return 'closed';
        return 'error';
      }
    },
    finish: async () => {},
  };
}

export function fiveSimAdapter(request) {
  const raw = (id) => String(id).replace(/^5sim_/, '');
  return {
    name: 'fivesim',
    async buy(service, country) {
      try {
        const d = await request(`/v1/user/buy/activation/${encodeURIComponent(country)}/any/${encodeURIComponent(service)}`);
        if (d?.id) {
          const left = d.expires ? Math.floor((new Date(d.expires).getTime() - Date.now()) / 1000) : 900;
          return { ok: true, id: `5sim_${d.id}`, phone: d.phone, expiresIn: left > 0 && left < 7200 ? left : 900 };
        }
        return { fail: true, message: typeof d === 'string' ? d : 'No number' };
      } catch (e) { return isDefiniteHttp(e) ? { fail: true, message: errText(e) } : { unknown: true, message: errText(e) }; }
    },
    async check(id) {
      try {
        const d = await request(`/v1/user/check/${raw(id)}`);
        const last = Array.isArray(d.sms) && d.sms.length ? d.sms[d.sms.length - 1] : null;
        const code = last ? (last.code || last.text || null) : null;
        if (code) return { code: String(code), state: 'received' };
        if (['CANCELED', 'TIMEOUT', 'BANNED'].includes(d.status)) return { code: null, state: 'closed' };
        if (['PENDING', 'RECEIVED'].includes(d.status)) return { code: null, state: 'waiting' };
        return { code: null, state: 'unknown' };
      } catch { return null; }
    },
    async cancel(id) {
      try {
        const d = await request(`/v1/user/cancel/${raw(id)}`);
        return d?.status === 'CANCELED' ? 'cancelled' : 'error';
      } catch (e) {
        const m = errText(e).toLowerCase();
        if (m.includes('order has sms')) return 'has_sms';
        if (isDefiniteHttp(e) && /order expired|already/.test(m)) return 'closed';
        return 'error';
      }
    },
    async finish(id) { try { await request(`/v1/user/finish/${raw(id)}`); } catch { /* not important */ } },
  };
}

// ---------- money ----------
async function holdNumber(pool, { userId, priceNgn, profit, priceUsd, provider, serviceName, countryName, idemKey, category, description }) {
  const chargeKobo = toKobo(priceNgn);
  if (!Number.isSafeInteger(chargeKobo) || chargeKobo <= 0) throw new LedgerError('bad_amount', 'Price not available');
  return withTx(pool, async (c) => {
    if (idemKey) {
      const ex = (await c.query('SELECT * FROM sms_orders WHERE idem_key = $1', [idemKey])).rows[0];
      if (ex) return { order: ex, existing: true };
    }
    const w = await lockWallet(c, userId);
    if (w.balanceKobo < chargeKobo) throw new LedgerError('insufficient_funds', `Insufficient balance. You need ₦${toNaira(chargeKobo).toLocaleString('en-NG')}.`);
    const ref = genRef();
    const p = await post(c, {
      kind: 'purchase', userId, amountKobo: chargeKobo, reference: ref, description, metadata: { category, provider },
      entries: [{ accountId: w.accountId, amountKobo: -chargeKobo }, { account: SYS.NUMBERS, amountKobo: chargeKobo }],
    });
    await legacyRow(c, { userId, type: 'debit', category, amountKobo: chargeKobo, profitKobo: toKobo(profit), balanceBeforeKobo: w.balanceKobo, balanceAfterKobo: p.balances[userId], reference: ref, description, metadata: { provider }, status: 'pending' });
    const o = await c.query(
      `INSERT INTO sms_orders (user_id, order_id, service_name, country_name, cost_usd, cost_ngn, profit, status, provider, reference, ledger, idem_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'reserving', $8, $9, true, $10) RETURNING *`,
      [userId, `hold_${ref}`, serviceName, countryName, priceUsd, toNaira(chargeKobo), profit, provider, ref, idemKey]);
    return { order: o.rows[0], existing: false, balanceKobo: p.balances[userId] };
  });
}

// The only place a number is refunded. Safe to call any number of times.
export async function refundNumber(pool, rowId, status, reason) {
  return withTx(pool, async (c) => {
    const o = (await c.query('SELECT * FROM sms_orders WHERE id = $1 FOR UPDATE', [rowId])).rows[0];
    if (!o) return null;
    if (FINAL.includes(o.status)) return { order: o, refunded: false };
    if (o.sms_code) { // a code was seen: never refund
      await c.query(`UPDATE sms_orders SET status = 'completed', updated_at = now() WHERE id = $1`, [o.id]);
      return { order: { ...o, status: 'completed' }, refunded: false };
    }
    const amt = toKobo(o.cost_ngn);
    const ref = legacyRef(o);
    const w = await lockWallet(c, o.user_id);
    const p = await post(c, {
      kind: 'refund', userId: o.user_id, amountKobo: amt, idempotencyKey: `numref:${o.id}`, description: `Refund: virtual number ${o.service_name || ''}`.trim(),
      metadata: { orderId: o.order_id, reason },
      entries: [{ account: o.ledger ? SYS.NUMBERS : SYS.LEGACY, amountKobo: -amt }, { accountId: w.accountId, amountKobo: amt }],
    });
    await c.query(`UPDATE sms_orders SET status = $2, note = $3, updated_at = now() WHERE id = $1`, [o.id, status, String(reason || '').slice(0, 300)]);
    await c.query(`UPDATE transactions SET status = 'failed', profit = 0, metadata = metadata || $2 WHERE reference = $1`, [ref, JSON.stringify({ failReason: reason })]);
    await legacyRow(c, {
      userId: o.user_id, type: 'credit', category: 'refund', amountKobo: amt, balanceBeforeKobo: w.balanceKobo, balanceAfterKobo: p.balances[o.user_id],
      reference: `${ref}-RF`, description: `Refund: virtual number ${o.service_name || ''} (${status === 'expired' ? 'no code arrived' : status === 'failed' ? 'no number' : 'cancelled'})`, metadata: { orderId: o.order_id, reason },
    });
    return { order: { ...o, status }, refunded: true, amount: Number(o.cost_ngn), balanceKobo: p.balances[o.user_id] };
  });
}

async function completeNumber(pool, rowId, code) {
  return withTx(pool, async (c) => {
    const o = (await c.query('SELECT * FROM sms_orders WHERE id = $1 FOR UPDATE', [rowId])).rows[0];
    if (!o || REFUNDED.includes(o.status)) return { order: o, completed: false }; // already refunded: the code is not handed over
    await c.query(`UPDATE sms_orders SET sms_code = $2, status = 'completed', updated_at = now() WHERE id = $1`, [o.id, code]);
    await c.query(`UPDATE transactions SET status = 'completed' WHERE reference = $1 AND status = 'pending'`, [legacyRef(o)]);
    return { order: { ...o, sms_code: code, status: 'completed' }, completed: true };
  });
}

const expiresAt = (o) => (o.expires_at ? new Date(o.expires_at) : new Date(new Date(o.created_at).getTime() + (o.provider === 'fivesim' ? 15 : 20) * 60000));

// Settle one open order from the provider's answer. Returns the order's state afterwards.
async function settle(pool, o, adapter, { fromJob = false } = {}) {
  const r = await adapter.check(o.order_id);
  await pool.query('UPDATE sms_orders SET checks = checks + 1, updated_at = now() WHERE id = $1', [o.id]);
  if (r?.state === 'received' && r.code) {
    const done = await completeNumber(pool, o.id, r.code);
    if (done.completed) adapter.finish(o.order_id);
    return { status: done.completed ? 'completed' : done.order?.status, sms: done.completed ? r.code : null };
  }
  const late = Date.now() > expiresAt(o).getTime() + 2 * 60000;
  if (r?.state === 'closed') { const x = await refundNumber(pool, o.id, 'expired', 'Number closed with no code'); return { status: x?.order?.status, refunded: x?.refunded ? x.amount : undefined }; }
  if (fromJob && late && r && r.state !== 'received') {
    // Past its time but the provider still shows it open: cancel it there, then refund if that's confirmed.
    const cx = await adapter.cancel(o.order_id);
    if (cx === 'cancelled' || cx === 'closed') { const x = await refundNumber(pool, o.id, 'expired', `Expired, provider cancel: ${cx}`); return { status: x?.order?.status }; }
  }
  if (fromJob && Date.now() - new Date(o.created_at).getTime() > 24 * 3600e3) {
    await pool.query(`UPDATE sms_orders SET status = 'needs_review', updated_at = now() WHERE id = $1 AND status = 'pending'`, [o.id]);
    return { status: 'needs_review' };
  }
  return { status: 'pending' };
}

export async function resolveNumbers(pool, adapters, { limit = 30 } = {}) {
  const out = [];
  // Crashed between taking the money and getting a number: give it back.
  const stuck = await pool.query(`SELECT * FROM sms_orders WHERE status = 'reserving' AND created_at < now() - interval '5 minutes' LIMIT $1`, [limit]);
  for (const o of stuck.rows) { await refundNumber(pool, o.id, 'failed', 'Order did not complete'); out.push([o.order_id, 'failed']); }
  // Crashed in the middle of a cancel: put it back so it gets settled normally.
  await pool.query(`UPDATE sms_orders SET status = 'pending', updated_at = now() WHERE status = 'cancelling' AND updated_at < now() - interval '5 minutes'`);
  const due = await pool.query(
    `SELECT * FROM sms_orders WHERE status = 'pending'
       AND COALESCE(expires_at, created_at + CASE WHEN provider = 'fivesim' THEN interval '15 minutes' ELSE interval '20 minutes' END) < now() - interval '1 minute'
     ORDER BY updated_at ASC LIMIT $1`, [limit]);
  for (const o of due.rows) {
    const a = adapters[o.provider === 'fivesim' ? 'fivesim' : 'smspool'];
    try { const s = await settle(pool, o, a, { fromJob: true }); if (s.status !== 'pending') out.push([o.order_id, s.status]); }
    catch (e) { console.error('[numbers] settle', o.order_id, e.message); }
  }
  return out;
}

// ---------- routes (same URLs and replies the app already uses) ----------
export function mountNumbers(app, { pool, auth, limiter, getSystemStatus, adapters, prices, interval = 60000 }) {
  const routes = [
    { base: '/api/sms', key: 'smspool', enabled: 'sms_enabled', category: 'sms', label: 'Virtual number', off: 'Virtual numbers service is currently disabled' },
    { base: '/api/sms-pro', key: 'fivesim', enabled: 'sms_pro_enabled', category: 'sms-pro', label: 'Virtual Number Pro', off: 'Virtual Numbers Pro is currently disabled' },
  ];
  const fail = (res, e, where) => {
    if (e instanceof LedgerError) return res.status(e.status || 400).json({ error: e.message, code: e.code });
    console.error(`[numbers] ${where}:`, e.message);
    res.status(500).json({ error: 'Something went wrong. If you were charged, it comes back automatically.' });
  };

  for (const R of routes) {
    const adapter = adapters[R.key];
    const mine = async (req) => (await pool.query('SELECT * FROM sms_orders WHERE order_id = $1 AND user_id = $2', [req.params.orderId, req.user.id])).rows[0];

    app.post(`${R.base}/order`, auth, limiter, async (req, res) => {
      try {
        const { service, country, service_name, country_name } = req.body || {};
        if (!service || !country) return res.status(400).json({ error: 'Service and country are required' });
        const settings = await getSystemStatus();
        if (settings[R.enabled] === false) return res.status(503).json({ error: R.off });
        const pr = await prices[R.key](service, country, settings);
        if (pr.error) return res.status(pr.status || 400).json({ error: pr.error });
        const idem = req.get('idempotency-key') || req.body?.idempotencyKey;
        const h = await holdNumber(pool, {
          userId: req.user.id, priceNgn: pr.priceNgn, profit: pr.profit, priceUsd: pr.priceUsd, provider: R.key, category: R.category,
          serviceName: service_name || service, countryName: country_name || country, idemKey: idem ? `num:${req.user.id}:${idem}` : null,
          description: `${R.label}: ${service_name || service} - ${country_name || country}`,
        });
        if (h.existing) {
          const o = h.order;
          if (o.status === 'pending' || o.status === 'completed') return res.json({ success: true, duplicate: true, order_id: o.order_id, phone_number: o.phone_number, expires_in: Math.max(0, Math.floor((expiresAt(o) - Date.now()) / 1000)), cost_ngn: Number(o.cost_ngn) });
          return res.status(400).json({ error: 'Couldn’t get a number. You weren’t charged.' });
        }
        const b = await adapter.buy(service, country);
        if (!b.ok) {
          await refundNumber(pool, h.order.id, 'failed', b.message || 'No number');
          console.error(`[numbers] ${R.key} buy failed:`, b.message);
          return res.status(400).json({ error: `${pr.friendly ? pr.friendly(b.message) : 'No numbers available right now. Try another country.'} You weren’t charged.` });
        }
        await withTx(pool, async (c) => {
          await c.query(`UPDATE sms_orders SET order_id = $2, phone_number = $3, status = 'pending', expires_at = now() + ($4 || ' seconds')::interval, updated_at = now() WHERE id = $1`, [h.order.id, b.id, b.phone, String(b.expiresIn)]);
          await c.query(`UPDATE transactions SET status = 'completed', metadata = metadata || $2 WHERE reference = $1`, [h.order.reference, JSON.stringify({ orderId: b.id, phone: b.phone })]);
        });
        res.json({ success: true, order_id: b.id, ...(R.key === 'fivesim' ? { fivesim_id: b.id.replace(/^5sim_/, '') } : {}), phone_number: b.phone, expires_in: b.expiresIn, cost_ngn: Number(h.order.cost_ngn), newBalance: toNaira(h.balanceKobo) });
      } catch (e) { fail(res, e, 'order'); }
    });

    app.get(`${R.base}/check/:orderId`, auth, async (req, res) => {
      try {
        const o = await mine(req);
        if (!o) return res.status(404).json({ error: 'Order not found' });
        const timeLeft = Math.max(0, Math.floor((expiresAt(o) - Date.now()) / 1000));
        if (o.status !== 'pending') {
          return res.json({ status: o.status, sms: o.status === 'completed' ? o.sms_code : null, phone_number: o.phone_number, time_left: 0, refunded: REFUNDED.includes(o.status) ? Number(o.cost_ngn) : undefined });
        }
        const s = await settle(pool, o, adapter);
        res.json({ status: s.status, sms: s.sms || null, phone_number: o.phone_number, time_left: s.status === 'pending' ? timeLeft : 0, refunded: s.refunded });
      } catch (e) { fail(res, e, 'check'); }
    });

    app.post(`${R.base}/cancel/:orderId`, auth, async (req, res) => {
      try {
        const o = await mine(req);
        if (!o) return res.status(404).json({ error: 'Order not found' });
        // Claim the order for cancelling; a second tap (or the expiry job) can't also act on it.
        const claimed = (await pool.query(`UPDATE sms_orders SET status = 'cancelling', updated_at = now() WHERE id = $1 AND status = 'pending' RETURNING *`, [o.id])).rows[0];
        if (!claimed) {
          if (REFUNDED.includes(o.status)) return res.json({ success: true, refunded: Number(o.cost_ngn), already: true });
          if (o.status === 'completed') return res.status(400).json({ error: 'Cannot cancel - code was already received' });
          return res.status(409).json({ error: 'This number is being updated. Try again in a moment.' });
        }
        const cx = await adapter.cancel(o.order_id);
        const back = () => pool.query(`UPDATE sms_orders SET status = 'pending', updated_at = now() WHERE id = $1 AND status = 'cancelling'`, [o.id]);
        if (cx === 'cancelled') {
          const x = await refundNumber(pool, o.id, 'cancelled', 'Cancelled by customer');
          return res.json({ success: true, refunded: x?.amount ?? Number(o.cost_ngn), newBalance: x?.balanceKobo != null ? toNaira(x.balanceKobo) : undefined });
        }
        if (cx === 'has_sms' || cx === 'closed') {
          await back();
          const s = await settle(pool, { ...o, status: 'pending' }, adapter);
          if (s.status === 'completed') return res.status(400).json({ error: 'A code has just arrived, so this number can’t be cancelled.', sms: s.sms, code: 'has_sms' });
          if (REFUNDED.includes(s.status)) return res.json({ success: true, refunded: Number(o.cost_ngn) });
          return res.status(503).json({ error: 'Couldn’t cancel yet. Try again in a minute. If no code comes, you’ll be refunded automatically.' });
        }
        await back();
        res.status(503).json({ error: 'Couldn’t reach the number supplier. Try again in a minute. If no code comes, you’ll be refunded automatically.' });
      } catch (e) { fail(res, e, 'cancel'); }
    });
  }

  if (interval) {
    setInterval(() => {
      resolveNumbers(pool, adapters).then((d) => d.length && console.log('[numbers] settled:', d)).catch((e) => console.error('[numbers] resolver:', e.message));
    }, interval).unref?.();
  }
}
