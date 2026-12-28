// Provider health: one read-only call per provider (a balance, a profile or a list). Never buys anything.
// Each result: { id, name, uses, status, ms, http, balance, note }
//   ok            reachable and the key works
//   reachable     answered, but we couldn't confirm the key (no read-only endpoint)
//   auth_failed   answered, key rejected (wrong, expired or account suspended)
//   down          no answer: domain gone, refused, timed out or certificate failure
//   not_configured  no key set on the server
//   error         answered with something unexpected

const NET_DOWN = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ECONNABORTED', 'EHOSTUNREACH', 'CERT_HAS_EXPIRED', 'ERR_TLS_CERT_ALTNAME_INVALID', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE']);
const T = 12000;

const short = (v) => { try { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > 220 ? `${s.slice(0, 220)}…` : s; } catch { return String(v).slice(0, 220); } };
const money = (n, cur = 'NGN') => (n === undefined || n === null || n === '' || Number.isNaN(Number(n)) ? null : { amount: Number(n), currency: cur });

function classify(e) {
  const code = e?.code || e?.cause?.code;
  if (e?.response) {
    const s = e.response.status;
    return { status: s === 401 || s === 403 ? 'auth_failed' : 'error', http: s, note: short(e.response.data) };
  }
  if (NET_DOWN.has(code) || /timeout/i.test(e?.message || '')) return { status: 'down', note: code === 'ENOTFOUND' ? 'Domain not found (site may be gone)' : code || e.message };
  return { status: 'error', note: short(e?.message || e) };
}

async function timed(fn) {
  const t0 = Date.now();
  try { const r = await fn(); return { ...r, ms: Date.now() - t0 }; } catch (e) { return { ...classify(e), ms: Date.now() - t0 }; }
}

export function makeProviderCheck(d) {
  const { axios, env } = d;
  const probes = [
    {
      id: 'wisesub', name: 'WiseSub', uses: 'Airtime, data, electricity, cable', key: env.WISESUB_API_KEY && env.WISESUB_API_SECRET,
      run: async () => {
        const r = await axios.get('https://app.wisesub.com.ng/api/partner/v1/services', {
          headers: { Authorization: `Bearer ${env.WISESUB_API_KEY}`, 'X-API-Secret': env.WISESUB_API_SECRET, 'X-Environment': env.WISESUB_ENV === 'live' ? 'live' : 'test', Accept: 'application/json' }, timeout: T });
        if (r.data?.success === false) return { status: r.data.error?.code === 'UNAUTHORIZED' ? 'auth_failed' : 'error', http: r.status, note: short(r.data.error) };
        const d = r.data?.data || {};
        return { status: 'ok', http: r.status, note: `${env.WISESUB_ENV === 'live' ? 'LIVE' : 'TEST mode (no real purchases)'} · ${(d.data_bundles || []).length} data networks, ${(d.electricity || []).length} discos, ${(d.cable_tv || []).length} TV providers` };
      },
    },
    {
      id: 'vtuafrica', name: 'VTU Africa', uses: 'Exam PINs, betting', key: env.VTUAFRICA_API_KEY,
      run: async () => {
        const p = new URLSearchParams({ apikey: env.VTUAFRICA_API_KEY, serviceName: 'Betting', service: 'sportybet', userid: '0000000000' });
        const r = await axios.get(`${env.VTUAFRICA_BASE_URL}/merchant-verify/?${p}`, { timeout: T, responseType: 'text', transformResponse: (x) => x });
        const text = String(r.data || '');
        if (/invalid\s*api|api\s*key|unauthori[sz]ed|not\s*allowed|suspend/i.test(text)) return { status: 'auth_failed', http: r.status, note: short(text) };
        return { status: 'ok', http: r.status, note: 'Answered a test lookup' };
      },
    },
    {
      id: 'reloadly_gift', name: 'Reloadly gift cards', uses: 'Gift cards', key: env.RELOADLY_CLIENT_ID && env.RELOADLY_CLIENT_SECRET,
      run: async () => { const b = await d.reloadlyGiftBalance(); return { status: 'ok', balance: money(b?.balance, b?.currencyCode || 'USD'), note: env.RELOADLY_SANDBOX ? 'Sandbox mode' : undefined }; },
    },
    {
      id: 'reloadly_topup', name: 'Reloadly top-ups', uses: 'International airtime', key: env.RELOADLY_CLIENT_ID && env.RELOADLY_CLIENT_SECRET,
      run: async () => { const b = await d.reloadlyTopupBalance(); return { status: 'ok', balance: money(b?.balance, b?.currencyCode || 'USD'), note: env.RELOADLY_SANDBOX ? 'Sandbox mode' : undefined }; },
    },
    {
      id: 'fivesim', name: '5sim', uses: 'Virtual numbers', key: env.FIVESIM_API_KEY,
      run: async () => {
        const r = await axios.get('https://5sim.net/v1/user/profile', { headers: { Authorization: `Bearer ${env.FIVESIM_API_KEY}`, Accept: 'application/json' }, timeout: T });
        return { status: 'ok', http: r.status, balance: money(r.data?.balance, 'RUB') };
      },
    },
    {
      id: 'smspool', name: 'SMSPool', uses: 'Numbers Pro', key: env.SMSPOOL_API_KEY,
      run: async () => {
        const f = new URLSearchParams({ key: env.SMSPOOL_API_KEY });
        const r = await axios.post('https://api.smspool.net/request/balance', f, { timeout: T });
        if (r.data?.success === 0 || /invalid|key/i.test(r.data?.message || '')) return { status: 'auth_failed', http: r.status, note: short(r.data) };
        return { status: 'ok', http: r.status, balance: money(r.data?.balance, 'USD') };
      },
    },
    {
      id: 'monnify', name: 'Monnify', uses: 'Virtual accounts, deposits', key: env.MONNIFY_API_KEY && env.MONNIFY_SECRET_KEY,
      run: async () => {
        const cred = Buffer.from(`${env.MONNIFY_API_KEY}:${env.MONNIFY_SECRET_KEY}`).toString('base64');
        const r = await axios.post(`${env.MONNIFY_BASE_URL}/api/v1/auth/login`, {}, { headers: { Authorization: `Basic ${cred}` }, timeout: T });
        if (!r.data?.requestSuccessful) return { status: 'auth_failed', http: r.status, note: short(r.data?.responseMessage || r.data) };
        return { status: 'ok', http: r.status, note: `Login works (${/sandbox/.test(env.MONNIFY_BASE_URL) ? 'sandbox' : 'live'}). A suspension may still block new accounts or payouts.` };
      },
    },
    {
      id: 'kyc', name: 'KYC (checkmyninbvn)', uses: 'NIN and BVN checks', key: env.KYC_API_KEY,
      run: async () => { const r = await axios.get(env.KYC_BASE_URL || 'https://checkmyninbvn.com.ng', { timeout: T, maxRedirects: 3 }); return { status: 'reachable', http: r.status, note: 'Website answers; no read-only API to test the key' }; },
    },
    {
      id: 'openai', name: 'OpenAI', uses: 'PAY ENGINE chat', key: env.OPENAI_API_KEY,
      run: async () => { const r = await axios.get('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` }, timeout: T }); return { status: 'ok', http: r.status, note: `${r.data?.data?.length || 0} models available` }; },
    },
    {
      id: 'resend', name: 'Resend', uses: 'Emails (codes, resets)', key: env.RESEND_API_KEY,
      run: async () => {
        const r = await axios.get('https://api.resend.com/domains', { headers: { Authorization: `Bearer ${env.RESEND_API_KEY}` }, timeout: T });
        const doms = (r.data?.data || []).map((x) => `${x.name} (${x.status})`).join(', ');
        return { status: 'ok', http: r.status, note: doms ? `Domains: ${doms}` : 'No sending domain set up' };
      },
    },
    {
      id: 'fx', name: 'Exchange rates', uses: 'Dollar rate shown in the app', key: true,
      run: async () => { const r = await axios.get('https://api.exchangerate-api.com/v4/latest/USD', { timeout: T }); return { status: 'ok', http: r.status, note: `$1 = ₦${Math.round(r.data?.rates?.NGN || 0).toLocaleString('en-NG')}` }; },
    },
    {
      id: 'database', name: 'Database', uses: 'Everything', key: true,
      run: async () => { await d.pool.query('SELECT 1'); return { status: 'ok' }; },
    },
  ];

  return async function checkProviders() {
    const results = await Promise.all(probes.map(async (p) => {
      if (!p.key) return { id: p.id, name: p.name, uses: p.uses, status: 'not_configured', note: 'No key set on the server' };
      return { id: p.id, name: p.name, uses: p.uses, ...(await timed(p.run)) };
    }));
    const bad = results.filter((r) => ['down', 'auth_failed', 'error', 'not_configured'].includes(r.status)).length;
    return { checkedAt: new Date().toISOString(), summary: { total: results.length, problems: bad }, results };
  };
}
