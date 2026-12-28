// Airtime, data, electricity and cable TV on WiseSub + the ledger order engine.
// Same URLs and request shapes the app already uses, so the screens don't change.
import { startOrder, runOrder, resolvePending, markDelivered, refundOrder, statusCheckers } from './bills.js';
import { parsePlan, wiseRef } from './wisesub.js';
import { toKobo, toNaira, LedgerError } from './ledger.js';

const NETS = { 1: { name: 'MTN', code: 'mtn' }, 2: { name: 'GLO', code: 'glo' }, 3: { name: '9mobile', code: '9mobile' }, 4: { name: 'Airtel', code: 'airtel' } };
const PHONE = /^0[789][01]\d{8}$/;
const pct = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : d; };
const charge = (costNaira, markupPct) => { const base = Math.ceil(Number(costNaira)); const fee = Math.ceil(base * (markupPct / 100)); return { base, fee, total: base + fee }; };

export function mountBills(app, { pool, auth, limiter, checkMaintenance, checkPayments, checkService, getPricing, ws, adminAuth, logActivity = async () => {} }) {
  const notReady = (res) => res.status(503).json({ error: 'This service is being upgraded. Please try again shortly.' });
  const fail = (res, e) => {
    if (e instanceof LedgerError) return res.status(e.status).json({ error: e.message, code: e.code });
    console.error('[bills] error:', e);
    return res.status(500).json({ error: 'Something went wrong. If you were charged, it will be refunded automatically.' });
  };
  const idem = (req) => String(req.headers['idempotency-key'] || req.body?.idempotencyKey || '').slice(0, 100) || null;
  const markups = async () => { const p = await getPricing(); return { airtime: pct(p.airtime_markup), data: pct(p.data_markup), electricity: pct(p.electricity_markup), cable: pct(p.cable_markup) }; };

  // Turn the order engine's result into the reply the app's paying screen expects.
  const reply = (res, out, extra, okMessage) => {
    const balance = out.balanceKobo != null ? toNaira(out.balanceKobo) : undefined;
    if (out.status === 'successful') return res.json({ success: true, message: okMessage, reference: out.order.reference, newBalance: balance, ...extra(out.data || {}) });
    if (out.status === 'refunded') return res.status(400).json({ error: friendly(out), refunded: true, reference: out.order.reference });
    return res.json({ success: true, pending: true, status: 'pending', reference: out.order.reference, newBalance: balance,
      message: 'It’s processing. We’ll update your history as soon as it’s confirmed. If it fails, your money comes back automatically.' });
  };
  const friendly = (out) => {
    if (out.code === 'INSUFFICIENT_FUNDS') return 'This service is temporarily unavailable. You have been refunded.';
    if (out.code === 'INVALID_PACKAGE') return 'That plan is no longer available. You have been refunded. Please pick another.';
    if (out.code === 'VALIDATION_ERROR') return `${out.message || 'Some details were not accepted'}. You have been refunded.`;
    return `${out.message || 'It didn’t go through'}. You have been refunded.`;
  };
  // Same order already placed (a retry): report its current state instead of charging again.
  const existing = (res, o) => {
    if (o.status === 'successful') return res.json({ success: true, duplicate: true, reference: o.reference, message: 'Already done.', ...(o.response || {}) });
    if (o.status === 'refunded') return res.status(400).json({ error: 'That order failed and was refunded.', refunded: true, reference: o.reference });
    return res.json({ success: true, pending: true, status: 'pending', duplicate: true, reference: o.reference, message: 'It’s still processing.' });
  };
  const checkStatus = (ref) => ws.status(ref);
  statusCheckers.wisesub = checkStatus;

  // Only real data bundles, and never a package code WiseSub lists twice (we couldn't tell which one the customer meant).
  const onlyOnce = (list, idOf) => { const n = new Map(); for (const p of list) n.set(idOf(p), (n.get(idOf(p)) || 0) + 1); return list.filter((p) => n.get(idOf(p)) === 1); };
  const dataPackages = async (code) => onlyOnce((await ws.packages('data', code)).map(parsePlan)
    .filter((p) => p.id && p.cost > 0 && /^\d+(\.\d+)?(MB|GB|TB)$/.test(p.size) && !/xtra\s?talk|xtra\s?data|minutes|mins\b/i.test(p.name)), (p) => p.id);
  const cablePackages = async (code) => onlyOnce((await ws.packages('cabletv', code)).filter((p) => p.package_code && Number(p.price) > 0), (p) => p.package_code);

  // In WiseSub test mode nothing is really delivered, so only their test numbers may buy (no real wallet gets charged for nothing).
  const TEST_NUMBERS = new Set(['08011111111', '1212121212', '1111111111111', '1010101010101']);
  const testMode = (res, target) => {
    if (ws.env === 'live' || TEST_NUMBERS.has(String(target))) return false;
    res.status(503).json({ error: 'This service is being set up and will be back shortly. You have not been charged.', code: 'test_mode' });
    return true;
  };

  // ---------- catalogue ----------
  app.get('/api/vtu/data-plans/:networkId', async (req, res) => {
    const net = NETS[Number(req.params.networkId)];
    if (!net) return res.json({ plans: [] });
    if (!ws.configured) return res.json({ plans: [], error: 'Data is being upgraded. Back shortly.' });
    try {
      const m = await markups();
      const plans = (await dataPackages(net.code))
        .map((p) => ({ id: p.id, name: p.name, size: p.size, validity: p.validity, type: p.type, price: charge(p.cost, m.data).total }))
        .sort((a, b) => a.price - b.price);
      res.json({ plans, markup: m.data });
    } catch (e) { console.error('[bills] data plans:', e.message); res.json({ plans: [], error: 'Couldn’t load plans. Try again.' }); }
  });

  app.get('/api/bills/electricity/discos', async (_, res) => {
    if (!ws.configured) return res.json({ discos: [] });
    try { const s = await ws.services(); res.json({ discos: (s?.electricity || []).map((d) => ({ id: d.provider_code, name: d.name })) }); }
    catch (e) { console.error('[bills] discos:', e.message); res.json({ discos: [], error: 'Couldn’t load electricity companies.' }); }
  });

  app.get('/api/bills/cable/providers', async (_, res) => {
    if (!ws.configured) return res.json({ providers: [] });
    try { const s = await ws.services(); res.json({ providers: (s?.cable_tv || []).map((d) => ({ id: d.provider_code, name: d.name })) }); }
    catch (e) { console.error('[bills] cable providers:', e.message); res.json({ providers: [] }); }
  });

  // Plain cost; the cable screen adds the markup it shows (and we charge the same).
  app.get('/api/bills/cable/plans/:providerId', async (req, res) => {
    if (!ws.configured) return res.json({ plans: [] });
    try { res.json({ plans: (await cablePackages(String(req.params.providerId))).map((p) => ({ id: p.package_code, name: p.package_name, price: Math.ceil(Number(p.price)) })).filter((p) => p.price > 0) }); }
    catch (e) { console.error('[bills] cable plans:', e.message); res.json({ plans: [] }); }
  });

  // ---------- verification ----------
  app.post('/api/bills/electricity/verify', auth, async (req, res) => {
    const { disco, meterNumber, meterType = 'prepaid' } = req.body || {};
    if (!disco || !/^\d{6,15}$/.test(String(meterNumber || ''))) return res.status(400).json({ error: 'Enter a valid meter number' });
    if (!ws.configured) return notReady(res);
    const r = await ws.verify({ service_type: 'electricity', provider_code: String(disco), meter_number: String(meterNumber), meter_type: meterType === 'postpaid' ? 'postpaid' : 'prepaid' });
    if (r.outcome !== 'success' || !r.data?.customer_name) return res.status(400).json({ error: r.message && r.outcome === 'failed' ? r.message : 'We couldn’t find that meter. Check the number and the company.' });
    res.json({ verified: true, customerName: r.data.customer_name, address: r.data.address || '', disco: r.data.provider, meterNumber });
  });

  app.post('/api/bills/cable/verify', auth, async (req, res) => {
    const { provider, smartcardNumber } = req.body || {};
    if (!provider || !/^\d{6,15}$/.test(String(smartcardNumber || ''))) return res.status(400).json({ error: 'Enter a valid smartcard number' });
    if (!ws.configured) return notReady(res);
    const r = await ws.verify({ service_type: 'cabletv', provider_code: String(provider), decoder_number: String(smartcardNumber) });
    if (r.outcome !== 'success' || !r.data?.customer_name) return res.status(400).json({ error: r.message && r.outcome === 'failed' ? r.message : 'We couldn’t find that smartcard. Check the number and the provider.' });
    res.json({ verified: true, customerName: r.data.customer_name, currentPlan: r.data.current_bouquet || '', dueDate: r.data.due_date || null, provider: r.data.provider });
  });

  // ---------- purchases ----------
  // `total` (what the screen showed) is checked against what we'd charge; old screens that don't send it still work.
  const priceCheck = (sent, total) => sent != null && Math.abs(Number(sent) - total) > 1;

  app.post('/api/vtu/airtime', auth, limiter, checkMaintenance, checkPayments, checkService('airtime'), async (req, res) => {
    try {
      const { network, phone, amount, total: shown } = req.body || {};
      const net = NETS[Number(network)];
      const face = Math.floor(Number(amount));
      if (!net) return res.status(400).json({ error: 'Pick a network' });
      if (!PHONE.test(String(phone || ''))) return res.status(400).json({ error: 'Enter a valid 11-digit phone number' });
      if (!Number.isFinite(face) || face < 50) return res.status(400).json({ error: 'Minimum airtime is ₦50' });
      if (face > 50000) return res.status(400).json({ error: 'Maximum airtime is ₦50,000' });
      if (!ws.configured) return notReady(res);
      if (testMode(res, phone)) return;
      const c = charge(face, (await markups()).airtime);
      if (priceCheck(shown, c.total)) return res.status(409).json({ error: `The price changed to ₦${c.total.toLocaleString('en-NG')}. Please confirm again.`, code: 'price_changed', total: c.total });
      const desc = `${net.name} ₦${face.toLocaleString('en-NG')} airtime to ${phone}`;
      const s = await startOrder(pool, { userId: req.user.id, kind: 'airtime', category: 'airtime', chargeKobo: toKobo(c.total), profitKobo: toKobo(c.fee), description: desc, request: { network: net.name, phone, amount: face }, idempotencyKey: idem(req), provider: 'wisesub', reference: wiseRef() });
      if (s.existing) return existing(res, s.order);
      const out = await runOrder(pool, s.order, { checkStatus, call: (ref) => ws.purchase({ service_type: 'airtime', provider_code: net.code, recipient: phone, amount: face, reference: ref }) });
      if (out.status !== 'refunded') logActivity(req.user.id, 'buy_airtime', req, { network: net.name, phone, amount: c.total, profit: c.fee }).catch(() => {});
      reply(res, { ...out, balanceKobo: out.order?.balanceKobo ?? s.balanceKobo }, () => ({ phone, amount: c.total }), `₦${face.toLocaleString('en-NG')} ${net.name} airtime sent to ${phone}`);
    } catch (e) { fail(res, e); }
  });

  app.post('/api/vtu/data', auth, limiter, checkMaintenance, checkPayments, checkService('data'), async (req, res) => {
    try {
      const { network, phone, planId, total: shown } = req.body || {};
      const net = NETS[Number(network)];
      if (!net) return res.status(400).json({ error: 'Pick a network' });
      if (!PHONE.test(String(phone || ''))) return res.status(400).json({ error: 'Enter a valid 11-digit phone number' });
      if (!planId) return res.status(400).json({ error: 'Pick a data plan' });
      if (!ws.configured) return notReady(res);
      if (testMode(res, phone)) return;
      const pk = (await dataPackages(net.code)).find((p) => p.id === planId);
      if (!pk) return res.status(400).json({ error: 'That plan is no longer available. Please pick another.' });
      const c = charge(pk.cost, (await markups()).data);
      if (priceCheck(shown, c.total)) return res.status(409).json({ error: `That plan now costs ₦${c.total.toLocaleString('en-NG')}. Please confirm again.`, code: 'price_changed', total: c.total });
      const desc = `${net.name} ${pk.size} data to ${phone}`;
      const s = await startOrder(pool, { userId: req.user.id, kind: 'data', category: 'data', chargeKobo: toKobo(c.total), profitKobo: toKobo(c.fee), description: desc, request: { network: net.name, phone, plan: pk.name, package: pk.id }, idempotencyKey: idem(req), provider: 'wisesub', reference: wiseRef() });
      if (s.existing) return existing(res, s.order);
      const out = await runOrder(pool, s.order, { checkStatus, call: (ref) => ws.purchase({ service_type: 'data', provider_code: net.code, package_code: pk.id, recipient: phone, reference: ref }) });
      if (out.status !== 'refunded') logActivity(req.user.id, 'buy_data', req, { network: net.name, phone, plan: pk.name, amount: c.total, profit: c.fee }).catch(() => {});
      reply(res, { ...out, balanceKobo: out.order?.balanceKobo ?? s.balanceKobo }, () => ({ phone, plan: pk.name, amount: c.total }), `${net.name} ${pk.size} data sent to ${phone}`);
    } catch (e) { fail(res, e); }
  });

  app.post('/api/bills/electricity/pay', auth, limiter, checkMaintenance, checkPayments, checkService('electricity'), async (req, res) => {
    try {
      const { disco, meterNumber, amount, meterType = 'prepaid', total: shown } = req.body || {};
      const face = Math.floor(Number(amount));
      if (!disco || !/^\d{6,15}$/.test(String(meterNumber || ''))) return res.status(400).json({ error: 'Enter a valid meter number' });
      if (!Number.isFinite(face) || face < 500) return res.status(400).json({ error: 'Minimum is ₦500' });
      if (face > 500000) return res.status(400).json({ error: 'Maximum is ₦500,000' });
      if (!ws.configured) return notReady(res);
      if (testMode(res, meterNumber)) return;
      const c = charge(face, (await markups()).electricity);
      if (priceCheck(shown, c.total)) return res.status(409).json({ error: `The total changed to ₦${c.total.toLocaleString('en-NG')}. Please confirm again.`, code: 'price_changed', total: c.total });
      const type = meterType === 'postpaid' ? 'postpaid' : 'prepaid';
      const desc = `Electricity ₦${face.toLocaleString('en-NG')} · ${disco} ${type} ${meterNumber}`;
      const s = await startOrder(pool, { userId: req.user.id, kind: 'electricity', category: 'electricity', chargeKobo: toKobo(c.total), profitKobo: toKobo(c.fee), description: desc, request: { disco, meterNumber, meterType: type, amount: face }, idempotencyKey: idem(req), provider: 'wisesub', reference: wiseRef() });
      if (s.existing) return existing(res, s.order);
      const out = await runOrder(pool, s.order, { checkStatus, call: (ref) => ws.purchase({ service_type: 'electricity', provider_code: String(disco), meter_number: String(meterNumber), meter_type: type, amount: face, phone: req.user.phone || '', reference: ref }) });
      if (out.status !== 'refunded') logActivity(req.user.id, 'pay_electricity', req, { disco, meterNumber, amount: c.total, profit: c.fee }).catch(() => {});
      reply(res, { ...out, balanceKobo: out.order?.balanceKobo ?? s.balanceKobo }, (d) => ({ token: d.token, units: d.units, amount: c.total }), `₦${face.toLocaleString('en-NG')} electricity paid`);
    } catch (e) { fail(res, e); }
  });

  app.post('/api/bills/cable/pay', auth, limiter, checkMaintenance, checkPayments, checkService('cable'), async (req, res) => {
    try {
      const { provider, smartcardNumber, planId, total: shown } = req.body || {};
      if (!provider || !/^\d{6,15}$/.test(String(smartcardNumber || ''))) return res.status(400).json({ error: 'Enter a valid smartcard number' });
      if (!planId) return res.status(400).json({ error: 'Pick a package' });
      if (!ws.configured) return notReady(res);
      if (testMode(res, smartcardNumber)) return;
      const pk = (await cablePackages(String(provider))).find((p) => p.package_code === planId);
      if (!pk) return res.status(400).json({ error: 'That package is no longer available. Please pick another.' });
      const c = charge(pk.price, (await markups()).cable);
      if (priceCheck(shown, c.total)) return res.status(409).json({ error: `The price changed to ₦${c.total.toLocaleString('en-NG')}. Please confirm again.`, code: 'price_changed', total: c.total });
      const desc = `${pk.package_name} · ${provider} ${smartcardNumber}`;
      const s = await startOrder(pool, { userId: req.user.id, kind: 'cable', category: 'cable', chargeKobo: toKobo(c.total), profitKobo: toKobo(c.fee), description: desc, request: { provider, smartcardNumber, package: pk.package_code }, idempotencyKey: idem(req), provider: 'wisesub', reference: wiseRef() });
      if (s.existing) return existing(res, s.order);
      const out = await runOrder(pool, s.order, { checkStatus, call: (ref) => ws.purchase({ service_type: 'cabletv', provider_code: String(provider), package_code: pk.package_code, decoder_number: String(smartcardNumber), phone: req.user.phone || '', subscription_type: 'renewal', reference: ref }) });
      if (out.status !== 'refunded') logActivity(req.user.id, 'pay_cable', req, { provider, smartcardNumber, amount: c.total, profit: c.fee }).catch(() => {});
      reply(res, { ...out, balanceKobo: out.order?.balanceKobo ?? s.balanceKobo }, () => ({ amount: c.total }), `${pk.package_name} subscription paid`);
    } catch (e) { fail(res, e); }
  });

  // ---------- helpers for PAY ENGINE ----------
  const plansFor = async (network) => {
    const net = NETS[Number(network)];
    if (!net || !ws.configured) return [];
    const m = await markups();
    return (await dataPackages(net.code))
      .map((p) => ({ ...p, price: charge(p.cost, m.data).total })).sort((a, b) => a.price - b.price);
  };
  // Accepts an exact plan code, or a size like "1GB" (then the cheapest plan of that size).
  const findPlan = async (network, wanted) => {
    const plans = await plansFor(network);
    const w = String(wanted || '').trim().toLowerCase();
    const exact = plans.find((p) => p.id.toLowerCase() === w);
    if (exact) return exact;
    const size = (w.match(/(\d+(?:\.\d+)?)\s?(mb|gb|tb)/) || [])[0]?.replace(/\s/g, '');
    return size ? plans.find((p) => p.size.toLowerCase() === size) || null : null;
  };
  const planGuide = async () => {
    if (!ws.configured) return 'DATA PLANS: data purchases are temporarily unavailable. Tell the user to try again shortly.';
    const lines = ['AVAILABLE DATA PLANS (live prices). Use the EXACT planId from this list:'];
    for (const [id, n] of Object.entries(NETS)) {
      try {
        const plans = await plansFor(id);
        const bySize = new Map();
        for (const p of plans) if (!bySize.has(p.size)) bySize.set(p.size, p); // cheapest per size
        lines.push('', `${n.name} (network=${id}):`);
        for (const p of [...bySize.values()].slice(0, 14)) lines.push(`- planId: "${p.id}" → ${p.size} ₦${p.price}${p.validity ? ` (${p.validity})` : ''}${p.type !== 'Data' ? ` [${p.type}]` : ''}`);
      } catch { lines.push('', `${n.name}: plans unavailable right now`); }
    }
    lines.push('', 'RULES: pick the cheapest plan of the size asked for. If that size is missing, offer the closest larger size and say its price. Never invent a planId.');
    return lines.join('\n');
  };

  // ---------- admin: see orders, settle the ones a person has to decide ----------
  if (adminAuth) {
    app.get('/api/v2/admin/bills', adminAuth, async (req, res) => {
      const st = ['pending', 'needs_review', 'successful', 'refunded'].includes(req.query.status) ? req.query.status : null;
      const r = await pool.query(
        `SELECT o.reference, o.kind, o.status, o.charge_kobo, o.profit_kobo, o.description, o.error, o.checks, o.created_at, o.updated_at,
                u.id AS user_id, u.first_name, u.last_name, u.phone
           FROM bill_orders o LEFT JOIN users u ON u.id = o.user_id
          WHERE ($1::text IS NULL OR o.status = $1) ORDER BY o.created_at DESC LIMIT 200`, [st]);
      const counts = (await pool.query(`SELECT status, count(*)::int AS n FROM bill_orders GROUP BY status`)).rows;
      res.json({ orders: r.rows.map((o) => ({ ...o, amount: Number(o.charge_kobo) / 100, profit: Number(o.profit_kobo) / 100 })), counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) });
    });
    // action: 'check' (ask WiseSub again), 'delivered' (mark as delivered) or 'refund' (give the money back)
    app.post('/api/v2/admin/bills/:reference', adminAuth, async (req, res) => {
      const o = (await pool.query('SELECT * FROM bill_orders WHERE reference = $1', [req.params.reference])).rows[0];
      if (!o) return res.status(404).json({ error: 'Order not found' });
      if (!['pending', 'needs_review'].includes(o.status)) return res.status(409).json({ error: `Order is already ${o.status}` });
      const action = req.body?.action;
      if (action === 'check') {
        const s = await (statusCheckers[o.provider] || checkStatus)(o.reference);
        if (s === 'successful') await markDelivered(pool, o.id, { checked: true, by: 'admin' });
        else if (s === 'failed') await refundOrder(pool, o.id, 'Provider reported failure (admin check)');
        return res.json({ provider: s, status: (await pool.query('SELECT status FROM bill_orders WHERE id = $1', [o.id])).rows[0].status });
      }
      if (action === 'delivered') { await markDelivered(pool, o.id, { by: 'admin' }); return res.json({ status: 'successful' }); }
      if (action === 'refund') { await refundOrder(pool, o.id, `Refunded by admin${req.body?.note ? `: ${String(req.body.note).slice(0, 200)}` : ''}`); return res.json({ status: 'refunded' }); }
      res.status(400).json({ error: "action must be 'check', 'delivered' or 'refund'" });
    });
  }

  setInterval(() => { resolvePending(pool, { checkStatus, provider: 'wisesub' }).then((d) => d.length && console.log('[bills] settled pending:', d)).catch((e) => console.error('[bills] resolve:', e.message)); }, 60000).unref?.();

  return { plansFor, findPlan, planGuide, resolvePending: () => resolvePending(pool, { checkStatus, provider: 'wisesub' }) };
}

export { NETS };
