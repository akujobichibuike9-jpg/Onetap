// Exam PINs and betting top-ups (VTU Africa) on the ledger order engine (bills.js):
// the wallet is charged first, a clear failure is refunded at once, an unclear answer stays pending
// and is checked in the background. VTU Africa's "requery" is the status check.
import { startOrder, runOrder, markDelivered, resolvePending, statusCheckers } from './bills.js';
import { LedgerError, toKobo, toNaira } from './ledger.js';

// VTU Africa sometimes sends two JSON objects back to back ("}{"); prefer the one with code 101.
export function parseVtuAfrica(raw) {
  if (raw && typeof raw === 'object') return raw;
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const parts = text.includes('}{') ? text.split('}{').map((p, i, a) => `${i ? '{' : ''}${p}${i < a.length - 1 ? '}' : ''}`) : [text];
  let first = null;
  for (const p of parts) {
    try { const j = JSON.parse(p); if (!first) first = j; if (String(j.code) === '101') return j; } catch { /* next */ }
  }
  return first;
}

// One answer → one outcome. Only a clear error refunds; anything we can't read stays pending.
export function outcomeOf(resp) {
  if (!resp) return { outcome: 'unknown', message: 'Unreadable reply' };
  const d = resp.description || {};
  const st = String(d.Status || resp.status || '').toLowerCase();
  if (String(resp.code) === '101' || st === 'completed' || st === 'successful' || st === 'success') return { outcome: 'success', data: d };
  if (/pending|processing|initiated|queued/.test(st)) return { outcome: 'check', message: d.message || resp.message || 'Processing' };
  const msg = d.message || resp.message || d.Status || 'Failed';
  if (resp.code != null || resp.status === 'error' || d.message) return { outcome: 'failed', message: String(msg), code: `VTUA_${resp.code ?? 'ERR'}` };
  return { outcome: 'unknown', message: String(msg) };
}

const splitPin = (pins) => {
  const s = Array.isArray(pins) ? pins.join(', ') : String(pins || '');
  if (!s.includes('<=>')) return { pin: s, serial: '' };
  const [pin, serial = ''] = s.split('<=>');
  return { pin, serial };
};

export function mountVtuAfrica(app, { pool, auth, limiter, checkMaintenance, checkPayments, checkService, getPricing, axios, apiKey, baseUrl, providers, pins, betting, genRef, logActivity }) {
  const configured = () => Boolean(apiKey());
  const idem = (req) => req.get('idempotency-key') || req.body?.idempotencyKey || null;

  const checkStatus = async (ref) => {
    if (!configured()) return null;
    try {
      const r = await axios.post(`${baseUrl}/requery`, { api_key: apiKey(), request_id: ref }, { headers: { 'Content-Type': 'application/json' }, timeout: 30000 });
      const s = String(r.data?.status || r.data?.description?.Status || '').toLowerCase();
      if (['success', 'successful', 'completed'].includes(s) || String(r.data?.code) === '101') {
        // Keep whatever it delivered (exam PINs) so the customer can see it on the receipt.
        const d = r.data?.description || r.data?.data || r.data || {};
        const got = { pins: d.pins || d.pin || r.data?.pin, serial: d.serial || r.data?.serial };
        if (got.pins) await pool.query(`UPDATE bill_orders SET response = COALESCE(response, '{}'::jsonb) || $2::jsonb WHERE reference = $1 AND status IN ('pending', 'needs_review')`, [ref, JSON.stringify(got)]).catch(() => {});
        return 'successful';
      }
      if (['failed', 'reversed', 'refunded', 'cancelled'].includes(s)) return 'failed';
      return null; // unclear: never refund on a guess
    } catch { return null; }
  };
  statusCheckers.vtuafrica = checkStatus;

  const call = (path, params, text = false) => async () => {
    try {
      const r = await axios.get(`${baseUrl}${path}?${new URLSearchParams({ apikey: apiKey(), ...params })}`, {
        timeout: 60000, validateStatus: () => true, ...(text ? { responseType: 'text', transformResponse: [(x) => x] } : {}) });
      if (r.status >= 500 || r.status === 429) return { outcome: 'unknown', message: `HTTP ${r.status}` };
      return outcomeOf(parseVtuAfrica(r.data));
    } catch (e) { return { outcome: 'unknown', message: e.message }; }
  };

  const reply = (res, r, ok) => {
    if (r.status === 'successful') return res.json(ok(r));
    if (r.status === 'pending') return res.json({ success: true, pending: true, reference: r.order.reference, message: 'It’s on its way. We’re confirming with the provider. If it fails, your money comes straight back.' });
    return res.status(400).json({ error: `${r.message || 'That didn’t go through.'} Your money has been refunded.`, refunded: true, reference: r.order.reference });
  };
  const fail = (res, e, where) => {
    if (e instanceof LedgerError) return res.status(e.status || 400).json({ error: e.message, code: e.code });
    console.error(`[vtuafrica] ${where}:`, e.message);
    res.status(500).json({ error: 'Something went wrong. If you were charged, it comes back automatically.' });
  };

  // ---------- exam PINs ----------
  app.post('/api/education/purchase', auth, limiter, checkMaintenance, checkPayments, checkService('education'), async (req, res) => {
    try {
      const { providerId, pinId, phone, quantity = 1, profileCode, email } = req.body || {};
      if (!providerId || !pinId) return res.status(400).json({ error: 'Provider and pin type required' });
      const provider = providers.find((p) => p.id === parseInt(providerId, 10));
      if (!provider) return res.status(400).json({ error: 'Invalid provider' });
      const pin = (pins[parseInt(providerId, 10)] || []).find((p) => p.id === pinId);
      if (!pin) return res.status(400).json({ error: 'Invalid pin type' });
      if (pin.requiresProfile && !profileCode) return res.status(400).json({ error: 'JAMB Profile Code is required' });
      if (!configured()) return res.status(503).json({ error: 'Exam PINs are not available right now. You have not been charged.' });
      const qty = Math.min(Math.max(parseInt(quantity, 10) || 1, 1), 5);
      const pricing = await getPricing();
      const markup = Number(pricing.education_markup ?? 0);
      const base = pin.price * qty, fee = Math.ceil(base * (markup / 100)), total = base + fee;
      const toPhone = phone || req.user.phone, toEmail = email || req.user.email;
      const desc = `${provider.name} - ${pin.name}${qty > 1 ? ` x${qty}` : ''}`;

      const s = await startOrder(pool, { userId: req.user.id, kind: 'education', category: 'education', chargeKobo: toKobo(total), profitKobo: toKobo(fee), description: desc,
        request: { provider: provider.name, product: pin.name, quantity: qty, phone: toPhone }, idempotencyKey: idem(req), provider: 'vtuafrica', reference: genRef() });
      const done = (r) => {
        const { pin: p, serial } = splitPin(r.data?.pins || r.data?.pin || r.order?.response?.pins);
        return { success: true, message: `${provider.name} ${pin.name} purchased successfully!`, reference: s.order.reference, pin: p, serial, product: r.data?.ProductName || pin.name, quantity: qty, amount: total, phone: toPhone, newBalance: toNaira(s.balanceKobo) };
      };
      if (s.existing) return reply(res, { status: s.order.status === 'refunded' ? 'refunded' : s.order.status, order: s.order, data: s.order.response }, done);
      const params = { service: pin.serviceID, product_code: pin.productCode, quantity: String(qty), ref: s.order.reference };
      if (pin.requiresProfile && profileCode) params.profilecode = profileCode;
      if (toEmail) params.sender = toEmail;
      if (toPhone) params.phone = toPhone;
      const r = await runOrder(pool, s.order, { call: call('/exam-pin/', params), checkStatus });
      if (r.status === 'successful') logActivity(req.user.id, 'buy_education_pin', req, { provider: provider.name, product: pin.name, amount: total, profit: fee }).catch(() => {});
      reply(res, r, done);
    } catch (e) { fail(res, e, 'education'); }
  });

  // ---------- betting top-ups ----------
  app.post('/api/betting/fund', auth, limiter, checkMaintenance, checkPayments, checkService('betting'), async (req, res) => {
    try {
      const { service, userid, amount, phone } = req.body || {};
      if (!service || !userid || !amount) return res.status(400).json({ error: 'Service, User ID and amount required' });
      const provider = betting.find((p) => p.id === String(service).toLowerCase());
      if (!provider) return res.status(400).json({ error: 'Invalid betting platform' });
      const face = Number(amount);
      if (!Number.isFinite(face) || face < 100) return res.status(400).json({ error: 'Minimum funding amount is ₦100' });
      if (face > 500000) return res.status(400).json({ error: 'Maximum funding amount is ₦500,000' });
      if (!configured()) return res.status(503).json({ error: 'Betting top-ups are not available right now. You have not been charged.' });
      const pricing = await getPricing();
      const markup = Number(pricing.betting_markup ?? 0);
      const fee = Math.ceil(face * (markup / 100)), total = face + fee;
      const account = String(userid).trim().slice(0, 40);

      const s = await startOrder(pool, { userId: req.user.id, kind: 'betting', category: 'betting', chargeKobo: toKobo(total), profitKobo: toKobo(fee), description: `${provider.name} Funding - ${account}`,
        request: { provider: provider.name, account, amount: face }, idempotencyKey: idem(req), provider: 'vtuafrica', reference: genRef() });
      const done = () => ({ success: true, message: `Successfully funded ₦${face.toLocaleString('en-NG')} to your ${provider.name} account!`, reference: s.order.reference, provider: provider.name, userid: account, amount: face, totalCharged: total, newBalance: toNaira(s.balanceKobo) });
      if (s.existing) return reply(res, { status: s.order.status, order: s.order }, done);
      const params = { service: provider.id, userid: account, amount: String(face), ref: s.order.reference };
      if (phone) params.phone = phone;
      const r = await runOrder(pool, s.order, { call: call('/betpay', params, true), checkStatus });
      if (r.status === 'successful') logActivity(req.user.id, 'fund_betting_account', req, { provider: provider.name, userid: account, amount: face, profit: fee }).catch(() => {});
      reply(res, r, done);
    } catch (e) { fail(res, e, 'betting'); }
  });

  // VTU Africa's requery isn't documented to say "never received", so unclear orders are never refunded on a guess:
  // they stay pending and go to needs_review after 24h.
  setInterval(() => {
    resolvePending(pool, { checkStatus, provider: 'vtuafrica', notFoundRefund: false })
      .then((d) => d.length && console.log('[vtuafrica] settled pending:', d)).catch((e) => console.error('[vtuafrica] resolve:', e.message));
  }, 60000).unref?.();
  return { checkStatus, markDelivered };
}
