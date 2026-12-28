// Statement of account for a OneTap wallet: any period up to 2 years, with a code anyone can check.
//
// Which rows count: everything except failed rows that never moved money. A failed purchase that was
// charged and then refunded (it has a "<ref>-RF" refund row) counts both ways, so the balance stays true.
// Balances are worked back from the wallet's current balance, so a statement ending today always closes
// on exactly what the app shows.
import crypto from 'node:crypto';
import { statementPdf, statementDocx } from './statementFiles.js';

const DAY = 86400000;
const round2 = (n) => Math.round(Number(n) * 100) / 100;
const lagosDate = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(d); // YYYY-MM-DD
const toStart = (s) => new Date(`${s}T00:00:00+01:00`);       // start of that day in Lagos
const toEnd = (s) => new Date(toStart(s).getTime() + DAY);    // start of the next day (exclusive)
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const COUNTED = `(t.status IS DISTINCT FROM 'failed' OR EXISTS (SELECT 1 FROM transactions r WHERE r.reference = t.reference || '-RF'))`;
const SIGNED = `CASE WHEN t.type = 'credit' THEN t.amount ELSE -t.amount END`;

const LABEL = { funding: 'Wallet funding', deposit: 'Wallet funding', bonus: 'Bonus', refund: 'Refund', transfer: 'Transfer', airtime: 'Airtime', data: 'Data',
  electricity: 'Electricity', cable: 'Cable TV', education: 'Exam PIN', betting: 'Betting top-up', kyc: 'Identity check', sms: 'Virtual number', numbers: 'Virtual number' };
const describe = (t) => (t.description && String(t.description).trim()) || LABEL[t.category] || (t.category ? t.category[0].toUpperCase() + t.category.slice(1) : 'Transaction');

export async function initStatements(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS account_statements (
      id BIGSERIAL PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL,
      period_from DATE NOT NULL,
      period_to DATE NOT NULL,
      opening NUMERIC(14,2) NOT NULL,
      closing NUMERIC(14,2) NOT NULL,
      money_in NUMERIC(14,2) NOT NULL,
      money_out NUMERIC(14,2) NOT NULL,
      row_count INTEGER NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS account_statements_user ON account_statements (user_id, created_at DESC);
    ALTER TABLE account_statements ADD COLUMN IF NOT EXISTS holder JSONB;
    ALTER TABLE account_statements ADD COLUMN IF NOT EXISTS lines JSONB;
  `);
}

export async function buildStatement(pool, user, { from, to }) {
  const today = lagosDate(new Date());
  if (!ISO.test(String(from)) || !ISO.test(String(to))) throw Object.assign(new Error('Pick a start and end date'), { status: 400 });
  if (to > today) to = today;
  if (from > to) throw Object.assign(new Error('The start date is after the end date'), { status: 400 });
  if ((toStart(to) - toStart(from)) / DAY > 731) throw Object.assign(new Error('A statement can cover up to 2 years'), { status: 400 });
  const start = toStart(from), end = toEnd(to);

  const [bal, after, rows] = await Promise.all([
    pool.query('SELECT balance FROM users WHERE id = $1', [user.id]),
    pool.query(`SELECT COALESCE(SUM(${SIGNED}), 0) AS net FROM transactions t WHERE t.user_id = $1 AND t.created_at >= $2 AND ${COUNTED}`, [user.id, start]),
    pool.query(`SELECT t.created_at, t.type, t.category, t.amount, t.status, t.reference, t.description FROM transactions t
                 WHERE t.user_id = $1 AND t.created_at >= $2 AND t.created_at < $3 AND ${COUNTED}
                 ORDER BY t.created_at ASC, t.id ASC LIMIT 5001`, [user.id, start, end]),
  ]);
  if (rows.rows.length > 5000) throw Object.assign(new Error('Too many transactions for one statement. Pick a shorter period.'), { status: 400 });

  const opening = round2(Number(bal.rows[0]?.balance || 0) - Number(after.rows[0].net));
  let running = opening, moneyIn = 0, moneyOut = 0;
  const lines = rows.rows.map((t) => {
    const amt = round2(t.amount);
    if (t.type === 'credit') { moneyIn += amt; running = round2(running + amt); } else { moneyOut += amt; running = round2(running - amt); }
    return { at: t.created_at, description: describe(t), reference: t.reference, in: t.type === 'credit' ? amt : null, out: t.type === 'credit' ? null : amt, balance: running,
      status: t.status === 'pending' ? 'pending' : t.status === 'failed' ? 'reversed' : 'ok' };
  });

  const code = `ST-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
  const holder = { name: [user.first_name, user.last_name].filter(Boolean).join(' '), email: user.email, phone: user.phone, accountNumber: user.virtual_account_number || null, walletId: `OT${String(user.id).padStart(7, '0')}` };
  const stmt = { code, from, to, opening, closing: round2(running), moneyIn: round2(moneyIn), moneyOut: round2(moneyOut), count: lines.length, issuedAt: new Date().toISOString() };
  // The statement is frozen as issued, so the PDF/Word download and the verify page always match what the customer saw.
  const ins = await pool.query(
    `INSERT INTO account_statements (code, user_id, period_from, period_to, opening, closing, money_in, money_out, row_count, holder, lines) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING created_at`,
    [code, user.id, from, to, stmt.opening, stmt.closing, stmt.moneyIn, stmt.moneyOut, stmt.count, JSON.stringify(holder), JSON.stringify(lines)]);
  return { ...stmt, issuedAt: new Date(ins.rows[0].created_at).toISOString(), holder, lines };
}

// Public check: confirms a statement is genuine without showing the transactions.
export async function verifyStatement(pool, code) {
  const r = await pool.query(
    `SELECT s.*, u.first_name, u.last_name FROM account_statements s JOIN users u ON u.id = s.user_id WHERE s.code = $1`, [String(code || '').toUpperCase()]);
  const s = r.rows[0];
  if (!s) return null;
  const last = String(s.last_name || '').trim();
  return {
    code: s.code, holder: `${s.first_name || ''} ${last ? `${last[0]}.` : ''}`.trim(), from: lagosDate(s.period_from), to: lagosDate(s.period_to),
    opening: Number(s.opening), closing: Number(s.closing), moneyIn: Number(s.money_in), moneyOut: Number(s.money_out), count: s.row_count, issuedAt: s.created_at,
  };
}

export function mountStatements(app, { pool, auth, limiter }) {
  const fail = (res, e) => { if (e.status) return res.status(e.status).json({ error: e.message }); console.error('[statement]', e); res.status(500).json({ error: 'Couldn’t make the statement. Try again.' }); };
  app.get('/api/v2/statement', auth, limiter, async (req, res) => {
    try { res.json(await buildStatement(pool, req.user, { from: req.query.from, to: req.query.to })); } catch (e) { fail(res, e); }
  });
  // Download a statement the customer made: ?format=pdf (default) or ?format=docx
  app.get('/api/v2/statement/:code/file', auth, limiter, async (req, res) => {
    try {
      const r = await pool.query('SELECT * FROM account_statements WHERE code = $1 AND user_id = $2', [String(req.params.code).toUpperCase(), req.user.id]);
      const s = r.rows[0];
      if (!s) return res.status(404).json({ error: 'Statement not found' });
      if (!s.lines) return res.status(410).json({ error: 'Please make this statement again to download it.' });
      const st = { code: s.code, from: lagosDate(s.period_from), to: lagosDate(s.period_to), opening: Number(s.opening), closing: Number(s.closing), moneyIn: Number(s.money_in), moneyOut: Number(s.money_out), count: s.row_count, issuedAt: s.created_at, holder: s.holder, lines: s.lines };
      const word = req.query.format === 'docx';
      const buf = word ? await statementDocx(st) : await statementPdf(st);
      const name = `OneTap statement ${st.from} to ${st.to}.${word ? 'docx' : 'pdf'}`;
      res.set({ 'Content-Type': word ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/pdf', 'Content-Disposition': `attachment; filename="${name}"`, 'Content-Length': buf.length, 'Cache-Control': 'private, no-store' });
      res.send(buf);
    } catch (e) { fail(res, e); }
  });
  app.get('/api/statement-verify/:code', limiter, async (req, res) => {
    try { const s = await verifyStatement(pool, req.params.code); if (!s) return res.status(404).json({ valid: false, error: 'No statement with this code' }); res.json({ valid: true, statement: s }); } catch (e) { fail(res, e); }
  });
}
