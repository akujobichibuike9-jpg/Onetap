// Bill orders on the ledger: take the money first, then ask the provider, then settle.
//
//   1. startOrder: lock the wallet, check the balance, move the charge to sys:bills_clearing,
//      write a 'pending' History row and a bill_orders row. All in one DB transaction.
//   2. the provider call happens outside any DB transaction.
//   3. success  -> markDelivered (History row becomes 'completed')
//      definite failure -> refundOrder (money back, History shows the failure and the refund)
//      unclear  -> stays 'pending'; resolvePending() asks the provider's status endpoint later.
// A retry with the same idempotency key returns the same order instead of charging again.

import { SYS, withTx, lockWallet, _postWithin as post, legacyRow, LedgerError, toNaira } from './ledger.js';

// Each provider registers how to ask it about an order, so admin checks go to the right place.
export const statusCheckers = {};

const genRefDefault = () => `BIL${Date.now()}${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

export async function startOrder(pool, { userId, kind, category, chargeKobo, profitKobo = 0, description, request = {}, idempotencyKey, provider, reference }) {
  if (!Number.isSafeInteger(chargeKobo) || chargeKobo <= 0) throw new LedgerError('bad_amount', 'Enter a valid amount');
  const key = idempotencyKey ? `bill:${userId}:${idempotencyKey}` : null;
  return withTx(pool, async (c) => {
    if (key) {
      const ex = await c.query('SELECT * FROM bill_orders WHERE idempotency_key = $1', [key]);
      if (ex.rows[0]) return { order: ex.rows[0], existing: true };
    }
    const w = await lockWallet(c, userId);
    if (w.balanceKobo < chargeKobo) throw new LedgerError('insufficient_funds', `Insufficient balance. You need ₦${toNaira(chargeKobo).toLocaleString('en-NG')}.`);
    const ref = reference || genRefDefault();
    const p = await post(c, {
      kind: 'purchase', userId, amountKobo: chargeKobo, reference: ref, idempotencyKey: key ? `${key}:debit` : null,
      description, metadata: { category, provider, request },
      entries: [{ accountId: w.accountId, amountKobo: -chargeKobo }, { account: SYS.BILLS, amountKobo: chargeKobo }],
    });
    await legacyRow(c, {
      userId, type: 'debit', category, amountKobo: chargeKobo, profitKobo, balanceBeforeKobo: w.balanceKobo, balanceAfterKobo: p.balances[userId],
      reference: ref, description, metadata: { provider, ...request }, status: 'pending',
    });
    const o = await c.query(
      `INSERT INTO bill_orders (reference, idempotency_key, user_id, provider, kind, charge_kobo, profit_kobo, description, request)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [ref, key, userId, provider, kind, chargeKobo, profitKobo, description, JSON.stringify(request)]);
    return { order: o.rows[0], existing: false, balanceKobo: p.balances[userId] };
  });
}

export async function markDelivered(pool, orderId, response = {}) {
  return withTx(pool, async (c) => {
    const o = (await c.query('SELECT * FROM bill_orders WHERE id = $1 FOR UPDATE', [orderId])).rows[0];
    if (!o || !['pending', 'needs_review'].includes(o.status)) return o;
    const merged = { ...(o.response || {}), ...response }; // keep details a status check saved earlier (e.g. exam PINs)
    await c.query(`UPDATE bill_orders SET status = 'successful', response = $2, error = NULL, updated_at = now() WHERE id = $1`, [orderId, JSON.stringify(merged)]);
    await c.query(`UPDATE transactions SET status = 'completed', metadata = metadata || $2 WHERE reference = $1`, [o.reference, JSON.stringify({ delivery: pick(merged) })]);
    return { ...o, status: 'successful', response: merged };
  });
}

export async function refundOrder(pool, orderId, reason) {
  return withTx(pool, async (c) => {
    const o = (await c.query('SELECT * FROM bill_orders WHERE id = $1 FOR UPDATE', [orderId])).rows[0];
    if (!o || !['pending', 'needs_review'].includes(o.status)) return o;
    const w = await lockWallet(c, o.user_id);
    const amt = Number(o.charge_kobo);
    const p = await post(c, {
      kind: 'refund', userId: o.user_id, amountKobo: amt, idempotencyKey: `refund:${o.reference}`,
      description: `Refund: ${o.description}`, metadata: { orderReference: o.reference, reason },
      entries: [{ account: SYS.BILLS, amountKobo: -amt }, { accountId: w.accountId, amountKobo: amt }],
    });
    await c.query(`UPDATE bill_orders SET status = 'refunded', error = $2, updated_at = now() WHERE id = $1`, [orderId, String(reason || '').slice(0, 500)]);
    await c.query(`UPDATE transactions SET status = 'failed', profit = 0, metadata = metadata || $2 WHERE reference = $1`, [o.reference, JSON.stringify({ failReason: reason })]);
    await legacyRow(c, {
      userId: o.user_id, type: 'credit', category: 'refund', amountKobo: amt, balanceBeforeKobo: w.balanceKobo, balanceAfterKobo: p.balances[o.user_id],
      reference: `${o.reference}-RF`, description: `Refund: ${o.description}`, metadata: { orderReference: o.reference, reason },
    });
    return { ...o, status: 'refunded', balanceKobo: p.balances[o.user_id] };
  });
}

// What's worth keeping from a provider reply (tokens, PINs), without bulky fields.
function pick(r = {}) {
  const out = {};
  for (const k of ['reference', 'token', 'units', 'cards', 'tokens', 'purchased_code', 'amount', 'recipient', 'package', 'commission', 'pins', 'pin', 'serial']) if (r[k] !== undefined) out[k] = r[k];
  return out;
}

// Runs the provider call for a fresh order and settles it as far as the answer allows.
// Returns { status: 'successful' | 'refunded' | 'pending', order, data, message }
export async function runOrder(pool, order, { call, checkStatus }) {
  const r = await call(order.reference).catch((e) => ({ outcome: 'unknown', message: e.message }));
  if (r.outcome === 'success') { const o = await markDelivered(pool, order.id, r.data); return { status: 'successful', order: o, data: r.data }; }
  if (r.outcome === 'failed') { const o = await refundOrder(pool, order.id, `${r.code || 'failed'}: ${r.message}`); return { status: 'refunded', order: o, message: r.message, code: r.code }; }
  if (r.outcome === 'check') {
    const s = await checkStatus(order.reference);
    if (s === 'successful') { const o = await markDelivered(pool, order.id, { checked: true }); return { status: 'successful', order: o, data: {} }; }
    // Only a clear 'failed' refunds now. 'not_found' straight after a gateway error may just be slow to register,
    // so it stays pending and the background check refunds it if it's still unknown after 15 minutes.
    if (s === 'failed') { const o = await refundOrder(pool, order.id, `${r.code}: ${r.message}`); return { status: 'refunded', order: o, message: r.message, code: r.code }; }
  }
  await pool.query(`UPDATE bill_orders SET error = $2, updated_at = now() WHERE id = $1`, [order.id, String(r.message || '').slice(0, 500)]);
  return { status: 'pending', order, message: r.message };
}

// Background job: settle orders the provider didn't clearly answer.
// - successful at the provider -> delivered
// - failed, or still unknown to the provider after 15 minutes -> refunded
// - still pending after 24 hours -> needs_review (a person decides; no automatic refund)
export async function resolvePending(pool, { checkStatus, provider = null, notFoundRefund = true, limit = 25 }) {
  const r = await pool.query(
    `SELECT * FROM bill_orders WHERE status = 'pending' AND created_at < now() - interval '45 seconds' AND ($2::text IS NULL OR provider = $2)
      ORDER BY updated_at ASC LIMIT $1`, [limit, provider]);
  const done = [];
  for (const o of r.rows) {
    const s = await checkStatus(o.reference);
    const ageMin = (Date.now() - new Date(o.created_at).getTime()) / 60000;
    await pool.query('UPDATE bill_orders SET checks = checks + 1, updated_at = now() WHERE id = $1', [o.id]);
    if (s === 'successful') { await markDelivered(pool, o.id, { checked: true }); done.push([o.reference, 'successful']); }
    else if (s === 'failed') { await refundOrder(pool, o.id, 'Provider reported failure'); done.push([o.reference, 'refunded']); }
    else if (notFoundRefund && s === 'not_found' && ageMin > 15) { await refundOrder(pool, o.id, 'Provider never received the order'); done.push([o.reference, 'refunded']); }
    else if (ageMin > 1440) { await pool.query(`UPDATE bill_orders SET status = 'needs_review', updated_at = now() WHERE id = $1`, [o.id]); done.push([o.reference, 'needs_review']); }
  }
  return done;
}
