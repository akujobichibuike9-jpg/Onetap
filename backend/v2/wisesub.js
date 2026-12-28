// WiseSub partner API (https://www.wisesub.com.ng/docs): data, airtime, cable TV, electricity, WAEC PINs.
// Every call returns a normalised outcome so the order engine never has to guess:
//   { outcome: 'success', data }   delivered
//   { outcome: 'failed', code, message }   definitely not delivered (safe to refund)
//   { outcome: 'check', code, message }    unclear (ask /status before refunding)
//   { outcome: 'unknown', message }        no clear answer (timeout, network, 5xx): keep pending

const BASE = 'https://app.wisesub.com.ng/api/partner/v1';
const DEFINITE_FAIL = new Set(['VALIDATION_ERROR', 'UNAUTHORIZED', 'INVALID_ENVIRONMENT', 'MISSING_PACKAGE', 'MISSING_AMOUNT', 'INVALID_PACKAGE', 'INSUFFICIENT_FUNDS']);
const CHECK_FIRST = new Set(['GATEWAY_ERROR', 'DUPLICATE_REFERENCE']);

// WiseSub wants references whose first 12 characters are YYYYMMDDHHII in Lagos time.
export function wiseRef() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}${p.month}${p.day}${p.hour}${p.minute}OT${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
}

export function makeWiseSub({ axios, apiKey, apiSecret, env = 'test', base = BASE, timeout = 45000 }) {
  const configured = Boolean(apiKey && apiSecret);
  const headers = () => ({ Authorization: `Bearer ${apiKey}`, 'X-API-Secret': apiSecret, 'X-Environment': env === 'live' ? 'live' : 'test', Accept: 'application/json' });

  async function get(path, params) {
    const r = await axios.get(`${base}${path}`, { headers: headers(), params, timeout: 20000 });
    if (r.data?.success === false) { const e = new Error(r.data.error?.message || 'WiseSub error'); e.code = r.data.error?.code; throw e; }
    return r.data?.data;
  }

  // Purchases and verifications go through here so their failures are classified the same way.
  async function post(path, body) {
    try {
      const r = await axios.post(`${base}${path}`, body, { headers: { ...headers(), 'Content-Type': 'application/json' }, timeout });
      if (r.data?.success === true) return { outcome: 'success', data: r.data.data || {}, message: r.data.message };
      const code = r.data?.error?.code;
      return { outcome: DEFINITE_FAIL.has(code) ? 'failed' : CHECK_FIRST.has(code) ? 'check' : 'unknown', code, message: r.data?.error?.message || r.data?.message || 'Provider error' };
    } catch (e) {
      const d = e.response?.data;
      const code = d?.error?.code;
      if (code && DEFINITE_FAIL.has(code)) return { outcome: 'failed', code, message: d.error.message };
      if (code && CHECK_FIRST.has(code)) return { outcome: 'check', code, message: d.error.message };
      // 5xx, timeouts, dropped connections: we don't know whether it went through.
      return { outcome: 'unknown', code: code || e.code, message: d?.error?.message || e.message };
    }
  }

  const cache = new Map();
  async function cached(key, ttlMs, fn) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < ttlMs) return hit.value;
    try { const value = await fn(); cache.set(key, { at: Date.now(), value }); return value; }
    catch (e) { if (hit) return hit.value; throw e; } // serve stale rather than nothing
  }

  return {
    configured,
    env: env === 'live' ? 'live' : 'test',
    services: () => cached('services', 3600e3, () => get('/services')),
    packages: (serviceType, providerCode) => cached(`pk:${serviceType}:${providerCode}`, 600e3, async () => (await get('/packages', { service_type: serviceType, provider_code: providerCode }))?.packages || []),
    verify: (body) => post('/verify', body),
    purchase: (body) => post('/purchase', body),
    // Returns 'successful' | 'failed' | 'pending' | 'not_found' | null (couldn't ask)
    async status(reference) {
      try {
        const d = await get('/status', { reference });
        const s = String(d?.status || '').toLowerCase();
        if (['successful', 'success', 'completed', 'delivered'].includes(s)) return 'successful';
        if (['failed', 'reversed', 'refunded', 'cancelled', 'canceled', 'declined'].includes(s)) return 'failed';
        return 'pending';
      } catch (e) {
        if (e.response?.status === 404 || /not\s*found/i.test(e.message || '') || /not\s*found/i.test(e.response?.data?.error?.message || '')) return 'not_found';
        return null;
      }
    },
    clearCache: () => cache.clear(),
  };
}

// ---- turning WiseSub package names into the plan cards the app shows ----
export function parsePlan(p) {
  const name = String(p.package_name || p.package_code || '');
  const size = (name.match(/(\d+(?:\.\d+)?)\s?(MB|GB|TB)/i) || [])[0]?.replace(/\s/g, '').toUpperCase() || name;
  const v = name.match(/(\d+)\s*(?:-|\s)?\s*(day|days|week|weeks|month|months|hr|hrs|hour|hours)\b/i);
  const validity = v ? `${v[1]} ${/^d/i.test(v[2]) ? (v[1] === '1' ? 'day' : 'days') : /^w/i.test(v[2]) ? (v[1] === '1' ? 'week' : 'weeks') : /^m/i.test(v[2]) ? (v[1] === '1' ? 'month' : 'months') : 'hours'}`
    : /daily/i.test(name) ? '1 day' : /weekly/i.test(name) ? '7 days' : /monthly/i.test(name) ? '30 days' : '';
  const type = /awoof|awuf/i.test(name) ? 'Awoof' : /\bsme\b/i.test(name) ? 'SME' : /corporate|\bcg\b/i.test(name) ? 'Corporate' : /gift/i.test(name) ? 'Gifting' : /share|transfer/i.test(name) ? 'Share' : 'Data';
  return { id: p.package_code, name, size, validity, type, cost: Number(p.price), commission: Number(p.commission || 0) };
}
