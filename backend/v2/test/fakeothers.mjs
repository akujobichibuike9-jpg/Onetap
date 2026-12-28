// Stand-ins for VTU Africa (exam PINs, betting, requery) and checkmyninbvn (ID checks).
import http from 'node:http';
export const calls = [];
export const requery = new Map(); // ref -> reply object for POST /requery

const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };

const vtua = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  let body = ''; for await (const c of req) body += c;
  calls.push({ p: 'vtua', path: u.pathname, q: Object.fromEntries(u.searchParams), body });
  const q = u.searchParams;
  if (u.pathname === '/requery') { const b = JSON.parse(body || '{}'); return json(res, 200, requery.get(b.request_id) || { status: 'unknown' }); }
  if (u.pathname === '/exam-pin/') {
    const who = q.get('phone');
    if (who === '08022222222') return json(res, 200, { code: 105, description: { message: 'Product out of stock' } });
    if (who === '08033333333') return json(res, 502, 'bad gateway');
    if (who === '08044444444') return json(res, 200, { code: 102, description: { Status: 'Pending', message: 'Transaction processing' } });
    return json(res, 200, { code: 101, description: { Status: 'Completed', ProductName: 'WAEC Result Checker', pins: 'WR123456<=>SN987654', ReferenceID: q.get('ref') } });
  }
  if (u.pathname === '/betpay') {
    const acct = q.get('userid');
    if (acct === 'BADUSER') return json(res, 200, { code: 104, description: { message: 'Invalid customer ID' } });
    if (acct === 'SLOWUSER') return json(res, 504, 'gateway timeout');
    // VTU Africa sometimes sends two JSON objects back to back
    return json(res, 200, `{"code":100,"description":{"message":"received"}}{"code":101,"description":{"Status":"Completed","ReferenceID":"${q.get('ref')}"}}`);
  }
  json(res, 404, { error: 'no route' });
});

const kyc = http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  const b = JSON.parse(body || '{}');
  calls.push({ p: 'kyc', path: req.url, b });
  if (req.headers['x-api-key'] !== 'kyc_test') return json(res, 401, { status: 'error', message: 'bad key' });
  if (b.nin === '22222222222') return json(res, 200, { status: 'error', message: 'NIN not found' });
  if (b.nin === '33333333333') return json(res, 500, { message: 'upstream down' });
  return json(res, 200, { status: 'success', data: { firstname: 'ADA', lastname: 'OBI', nin: b.nin } });
});

export const start = async () => { await new Promise((r) => vtua.listen(5088, '127.0.0.1', r)); await new Promise((r) => kyc.listen(5089, '127.0.0.1', r)); };
