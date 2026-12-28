// A stand-in for WiseSub's partner API. Behaviour is chosen by the phone/meter/decoder number:
//   08011111111  delivered            08022222222  definite failure (INVALID_PACKAGE)
//   08033333333  gateway error, then /status says successful
//   08044444444  gateway error, then /status says failed
//   08055555555  500 (no answer), /status says not found  -> stays pending
//   08066666666  slow (2s) then delivered: used for the double-tap race
import http from 'node:http';
const status = new Map(); // reference -> 'successful' | 'failed' | 'missing'
export const calls = [];
const PKG = {
  'data:mtn': [
    { package_code: 'mtn-sme-1gb', package_name: 'MTN SME 1GB 30 Days', price: '480' },
    { package_code: 'mtn-cg-1gb', package_name: 'MTN Corporate 1GB 30 days', price: '450' },
    { package_code: 'mtn-awoof-2gb', package_name: 'MTN Awoof 2GB 2 days', price: '700' },
    { package_code: 'mtn-sme-500mb', package_name: 'MTN SME 500MB 30 Days', price: '250' },
    { package_code: 'mtn-xtratalk-300', package_name: 'MTN N200 Xtratalk - 3 days', price: '200' },
    { package_code: 'mtn-xtratalk-300', package_name: 'MTN N300 Xtratalk Weekly Bundle', price: '300' },
    { package_code: 'mtn-dup-1gb', package_name: 'MTN 1GB 1 day', price: '300' },
    { package_code: 'mtn-dup-1gb', package_name: 'MTN 1GB 2 days', price: '350' },
  ],
  'cabletv:dstv': [{ package_code: 'dstv-padi', package_name: 'DStv Padi', price: '4400' }],
};
const send = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
const fail = (res, code, http = 422) => send(res, http, { success: false, error: { code, message: `${code} from fake` } });

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const path = u.pathname.replace('/api/partner/v1', '');
  let body = ''; for await (const c of req) body += c;
  const b = body ? JSON.parse(body) : {};
  calls.push({ method: req.method, path, body: b, headers: req.headers });
  if (req.headers.authorization !== 'Bearer WS_test' || req.headers['x-api-secret'] !== 'sec_test') return fail(res, 'UNAUTHORIZED', 401);
  if (path === '/services') return send(res, 200, { success: true, data: { data_bundles: [{ name: 'MTN', provider_code: 'mtn' }], airtime: [{ name: 'MTN', provider_code: 'mtn' }], electricity: [{ name: 'Ikeja Electric', provider_code: 'ikeja' }], cable_tv: [{ name: 'DStv', provider_code: 'dstv' }] } });
  if (path === '/packages') return send(res, 200, { success: true, data: { packages: PKG[`${u.searchParams.get('service_type')}:${u.searchParams.get('provider_code')}`] || [] } });
  if (path === '/status') {
    const s = status.get(u.searchParams.get('reference'));
    if (!s || s === 'missing') return fail(res, 'NOT_FOUND', 404);
    return send(res, 200, { success: true, data: { status: s } });
  }
  if (path === '/verify') {
    if (b.service_type === 'electricity') return b.meter_number === '1111111111111' ? send(res, 200, { success: true, data: { customer_name: 'ADA OBI', address: '12 Allen Ave' } }) : fail(res, 'VALIDATION_ERROR');
    if (b.service_type === 'cabletv') return b.decoder_number === '1212121212' ? send(res, 200, { success: true, data: { customer_name: 'EMEKA ONU', current_bouquet: 'DStv Padi' } }) : fail(res, 'VALIDATION_ERROR');
  }
  if (path === '/purchase') {
    if (!/^\d{12}/.test(b.reference || '')) return fail(res, 'VALIDATION_ERROR');
    const who = b.recipient || b.meter_number || b.decoder_number;
    if (who === '08022222222') return fail(res, 'INVALID_PACKAGE');
    if (who === '08033333333') { status.set(b.reference, 'successful'); return fail(res, 'GATEWAY_ERROR', 502); }
    if (who === '08044444444') { status.set(b.reference, 'failed'); return fail(res, 'GATEWAY_ERROR', 502); }
    if (who === '08055555555') { status.set(b.reference, 'missing'); return send(res, 500, { oops: true }); }
    if (who === '08066666666') await new Promise((r) => setTimeout(r, 2000));
    status.set(b.reference, 'successful');
    if (b.service_type === 'electricity') return send(res, 200, { success: true, data: { token: '12345678901234567890', units: '45.2 kWh' } });
    return send(res, 200, { success: true, data: { reference: b.reference } });
  }
  send(res, 404, { success: false, error: { code: 'NOT_FOUND', message: 'no route' } });
});
export const setStatus = (ref, s) => status.set(ref, s);
export const start = (port) => new Promise((r) => server.listen(port, '127.0.0.1', r));
