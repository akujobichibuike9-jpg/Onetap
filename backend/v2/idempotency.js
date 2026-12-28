// One duplicate-request guard for every endpoint that moves money.
//
// With an Idempotency-Key (header or body.idempotencyKey): the first request runs; any repeat with the same key
//   gets the first answer back (header Idempotent-Replay: true), or 409 if the first is still running.
//   A key reused for a different request is refused (422).
// Without a key: the same request (same person, same endpoint, same body) within a few seconds of a successful or
//   still-running one is treated as a double tap and gets the first answer back. A request that failed can be retried.
//
// Who the request is for is read from the sign-in token (or the admin key), so one person's key never touches another's.
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const stable = (v) => (v && typeof v === 'object' ? (Array.isArray(v) ? `[${v.map(stable).join(',')}]` : `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`) : JSON.stringify(v));

export async function initIdempotency(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS request_keys (
      id BIGSERIAL PRIMARY KEY,
      scope TEXT NOT NULL,
      key TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      path TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'started',
      status INTEGER,
      body JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      finished_at TIMESTAMPTZ,
      UNIQUE (scope, key)
    );
    CREATE INDEX IF NOT EXISTS request_keys_fp ON request_keys (scope, fingerprint, created_at DESC);
  `);
}

export function idempotency({ pool, jwtSecret, paths, windowSeconds = 10, keepHours = 48 }) {
  const matches = (p) => paths.some((r) => r.test(p));
  setInterval(() => { pool.query(`DELETE FROM request_keys WHERE created_at < now() - ($1 || ' hours')::interval`, [String(keepHours)]).catch(() => {}); }, 3600e3).unref?.();

  return async function guard(req, res, next) {
    if (req.method !== 'POST' || !matches(req.path)) return next();
    let scope = null;
    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (token) { try { const d = jwt.verify(token, jwtSecret); if (d?.userId != null) scope = `u:${d.userId}`; } catch { /* the route's own sign-in check answers */ } }
    if (!scope && req.headers['x-admin-key']) scope = `a:${sha(String(req.headers['x-admin-key'])).slice(0, 16)}`;
    if (!scope && req.headers['x-subadmin-token']) scope = `s:${sha(String(req.headers['x-subadmin-token'])).slice(0, 16)}`;
    if (!scope) return next();

    const body = { ...(req.body || {}) }; delete body.idempotencyKey;
    const fp = sha(`${req.path}|${stable(body)}`);
    const given = req.get('idempotency-key') || req.body?.idempotencyKey;
    const key = given ? `k:${req.path}:${String(given).slice(0, 120)}` : null;

    let rowId, previous;
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${scope}|${key || fp}`]);
      if (key) {
        previous = (await c.query('SELECT * FROM request_keys WHERE scope = $1 AND key = $2', [scope, key])).rows[0];
      } else {
        previous = (await c.query(
          `SELECT * FROM request_keys WHERE scope = $1 AND fingerprint = $2 AND key LIKE 'auto:%' AND created_at > now() - ($3 || ' seconds')::interval
             AND (state = 'started' OR status < 400) ORDER BY id DESC LIMIT 1`, [scope, fp, String(windowSeconds)])).rows[0];
      }
      if (!previous) {
        rowId = (await c.query('INSERT INTO request_keys (scope, key, fingerprint, path) VALUES ($1, $2, $3, $4) RETURNING id',
          [scope, key || `auto:${crypto.randomUUID()}`, fp, req.path])).rows[0].id;
      }
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      console.error('[idempotency]', e.message);
      return next(); // never block a request because the guard itself failed
    } finally { c.release(); }

    if (previous) {
      if (key && previous.fingerprint !== fp) return res.status(422).json({ error: 'This request key was already used for a different request.', code: 'idempotency_key_reused' });
      if (previous.state !== 'done') return res.status(409).json({ error: 'This is already being processed. Please wait a moment.', code: 'in_progress' });
      res.set('Idempotent-Replay', 'true');
      if (previous.body == null) return res.status(409).json({ error: 'This was already done.', code: 'duplicate' });
      return res.status(previous.status || 200).json(previous.body);
    }

    let saved = false;
    const save = (status, payload) => {
      if (saved) return; saved = true;
      pool.query(`UPDATE request_keys SET state = 'done', status = $2, body = $3, finished_at = now() WHERE id = $1`, [rowId, status, payload === undefined ? null : JSON.stringify(payload)])
        .catch((e) => console.error('[idempotency] save', e.message));
    };
    const json = res.json.bind(res);
    res.json = (payload) => { save(res.statusCode, payload); return json(payload); };
    res.on('finish', () => save(res.statusCode, undefined));
    next();
  };
}
