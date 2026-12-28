// OneTap ledger: double-entry bookkeeping in kobo (integers), one Postgres transaction per posting.
//
// - Every money movement is a ledger transaction whose entries sum to zero.
// - User wallets can never go below zero (checked in code and by a table constraint).
// - Idempotency keys make retries safe: the same key always returns the first result.
// - Side by side with the old code: users.balance stays the mirror the old app reads, and
//   changes the old code makes to users.balance are pulled in as "legacy_sync" entries
//   (against the legacy bridge account) before every new posting for that user.

export const SYS = {
  MONNIFY: 'sys:monnify_clearing',    // money received from bank transfers (Monnify)
  BONUS: 'sys:bonus_expense',         // funding and first-deposit bonuses we pay out
  ADMIN: 'sys:admin_adjustments',     // manual credits and debits by the admin
  LEGACY: 'sys:legacy_bridge',        // balances and changes coming from the old code
  BILLS: 'sys:bills_clearing',        // money taken for bills (airtime, data, power, TV) until the provider delivers or we refund
  NUMBERS: 'sys:numbers_clearing',  // money held for virtual numbers until a code arrives or we refund
  SALES: 'sys:sales',                // one-off purchases we fulfil ourselves (StudyHub, CBT access)
};

export const toKobo = (naira) => {
  const n = typeof naira === 'string' ? Number(naira.trim()) : Number(naira);
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n * 100);
};
export const toNaira = (kobo) => Number(kobo) / 100;

export class LedgerError extends Error {
  constructor(code, message, status = 400) { super(message); this.code = code; this.status = status; }
}

export async function initLedger(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ledger_accounts (
      id BIGSERIAL PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('wallet', 'system')),
      user_id INTEGER UNIQUE,
      currency TEXT NOT NULL DEFAULT 'NGN',
      balance_kobo BIGINT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      CONSTRAINT ledger_wallet_not_negative CHECK (kind <> 'wallet' OR balance_kobo >= 0)
    );
    CREATE TABLE IF NOT EXISTS ledger_transactions (
      id BIGSERIAL PRIMARY KEY,
      reference TEXT UNIQUE NOT NULL,
      idempotency_key TEXT UNIQUE,
      kind TEXT NOT NULL,
      user_id INTEGER,
      amount_kobo BIGINT NOT NULL,
      description TEXT,
      metadata JSONB NOT NULL DEFAULT '{}',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS ledger_entries (
      id BIGSERIAL PRIMARY KEY,
      transaction_id BIGINT NOT NULL REFERENCES ledger_transactions(id),
      account_id BIGINT NOT NULL REFERENCES ledger_accounts(id),
      amount_kobo BIGINT NOT NULL CHECK (amount_kobo <> 0),
      balance_after_kobo BIGINT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS ledger_entries_account_idx ON ledger_entries (account_id, id DESC);
    CREATE INDEX IF NOT EXISTS ledger_entries_tx_idx ON ledger_entries (transaction_id);
    CREATE INDEX IF NOT EXISTS ledger_transactions_user_idx ON ledger_transactions (user_id, id DESC);
    CREATE TABLE IF NOT EXISTS webhook_events (
      id BIGSERIAL PRIMARY KEY,
      provider TEXT NOT NULL,
      event_key TEXT NOT NULL,
      event_type TEXT,
      payload JSONB NOT NULL,
      status TEXT NOT NULL DEFAULT 'received',
      error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      processed_at TIMESTAMPTZ,
      UNIQUE (provider, event_key)
    );
    CREATE TABLE IF NOT EXISTS bill_orders (
      id BIGSERIAL PRIMARY KEY,
      reference TEXT UNIQUE NOT NULL,
      idempotency_key TEXT UNIQUE,
      user_id INTEGER NOT NULL,
      provider TEXT NOT NULL,
      kind TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      charge_kobo BIGINT NOT NULL,
      profit_kobo BIGINT NOT NULL DEFAULT 0,
      description TEXT,
      request JSONB NOT NULL DEFAULT '{}',
      response JSONB,
      error TEXT,
      checks INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS bill_orders_status_idx ON bill_orders (status, created_at);
    CREATE INDEX IF NOT EXISTS bill_orders_user_idx ON bill_orders (user_id, id DESC);
  `);
  for (const code of Object.values(SYS)) {
    await pool.query(`INSERT INTO ledger_accounts (code, kind) VALUES ($1, 'system') ON CONFLICT (code) DO NOTHING`, [code]);
  }
}

const genRef = (prefix) => `${prefix}${Date.now()}${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

async function systemAccount(c, code) {
  const r = await c.query('SELECT id FROM ledger_accounts WHERE code = $1', [code]);
  if (!r.rows[0]) throw new LedgerError('no_account', `Missing system account ${code}`, 500);
  return r.rows[0].id;
}

// Locks the user's row (same lock the old code takes), makes sure they have a wallet account,
// and pulls in any balance change the old code made since we last looked.
export async function lockWallet(c, userId) {
  const u = await c.query('SELECT id, balance, status, first_name, last_name FROM users WHERE id = $1 FOR UPDATE', [userId]);
  if (!u.rows[0]) throw new LedgerError('no_user', 'User not found', 404);
  const legacyKobo = toKobo(u.rows[0].balance);
  if (!Number.isSafeInteger(legacyKobo) || legacyKobo < 0) throw new LedgerError('corrupt_balance', 'This wallet needs a check by support before it can be used', 409);
  await c.query(`INSERT INTO ledger_accounts (code, kind, user_id) VALUES ($1, 'wallet', $2) ON CONFLICT (code) DO NOTHING`, [`wallet:${userId}`, userId]);
  const a = await c.query('SELECT id, balance_kobo, created_at FROM ledger_accounts WHERE code = $1 FOR UPDATE', [`wallet:${userId}`]);
  const acct = a.rows[0];
  const diff = legacyKobo - Number(acct.balance_kobo);
  if (diff !== 0) {
    const fresh = Number(acct.balance_kobo) === 0 && !(await c.query('SELECT 1 FROM ledger_entries WHERE account_id = $1 LIMIT 1', [acct.id])).rows[0];
    await postWithin(c, {
      kind: fresh ? 'opening_balance' : 'legacy_sync',
      userId,
      amountKobo: Math.abs(diff),
      description: fresh ? 'Opening balance from the old wallet' : 'Balance change made by the old system',
      entries: [{ account: SYS.LEGACY, amountKobo: -diff }, { accountId: acct.id, amountKobo: diff }],
      mirror: false,
    });
  }
  return { user: u.rows[0], accountId: acct.id, balanceKobo: legacyKobo };
}

// Posts one balanced ledger transaction inside an open DB transaction.
// entries: [{ account: 'sys:...' } | { accountId }, amountKobo (+ into the account, - out of it) ]
async function postWithin(c, { kind, userId = null, amountKobo, description, entries, metadata = {}, idempotencyKey = null, reference = null, mirror = true }) {
  const sum = entries.reduce((s, e) => s + e.amountKobo, 0);
  if (sum !== 0) throw new LedgerError('unbalanced', `Ledger entries must sum to zero (got ${sum})`, 500);
  if (entries.some((e) => !Number.isSafeInteger(e.amountKobo) || e.amountKobo === 0)) throw new LedgerError('bad_amount', 'Entry amounts must be non-zero whole kobo', 500);
  const ref = reference || genRef(kind === 'deposit' ? 'DEP' : kind === 'transfer' ? 'TRF' : kind === 'bonus' ? 'BON' : kind === 'adjustment' ? 'ADJ' : 'LDG');
  const t = await c.query(
    `INSERT INTO ledger_transactions (reference, idempotency_key, kind, user_id, amount_kobo, description, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, reference, created_at`,
    [ref, idempotencyKey, kind, userId, amountKobo, description, JSON.stringify(metadata)],
  );
  const txId = t.rows[0].id;
  const after = {};
  for (const e of entries) {
    const accountId = e.accountId || (await systemAccount(c, e.account));
    const r = await c.query('UPDATE ledger_accounts SET balance_kobo = balance_kobo + $1 WHERE id = $2 RETURNING balance_kobo, kind, user_id', [e.amountKobo, accountId]);
    const row = r.rows[0];
    if (row.kind === 'wallet' && Number(row.balance_kobo) < 0) throw new LedgerError('insufficient_funds', 'Insufficient balance');
    await c.query('INSERT INTO ledger_entries (transaction_id, account_id, amount_kobo, balance_after_kobo) VALUES ($1, $2, $3, $4)', [txId, accountId, e.amountKobo, row.balance_kobo]);
    if (row.kind === 'wallet') after[row.user_id] = Number(row.balance_kobo);
  }
  // Keep the old balance column (read by the old app and admin) equal to the ledger.
  if (mirror) for (const [uid, kobo] of Object.entries(after)) await c.query('UPDATE users SET balance = $1 WHERE id = $2', [toNaira(kobo), uid]);
  return { id: txId, reference: t.rows[0].reference, createdAt: t.rows[0].created_at, balances: after };
}
export { postWithin as _postWithin };

// Runs fn inside BEGIN/COMMIT. If idempotencyKey was already used, returns the stored first result instead.
export async function withTx(pool, fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    if (e.constraint === 'ledger_wallet_not_negative') throw new LedgerError('insufficient_funds', 'Insufficient balance');
    throw e;
  } finally {
    c.release();
  }
}

export async function findByKey(q, idempotencyKey) {
  if (!idempotencyKey) return null;
  const r = await q.query('SELECT id, reference, kind, user_id, amount_kobo, metadata, created_at FROM ledger_transactions WHERE idempotency_key = $1', [idempotencyKey]);
  return r.rows[0] || null;
}
const isUniqueViolation = (e) => e && e.code === '23505';

// Old History/admin read the transactions table, so every new posting also writes the row they expect.
export async function legacyRow(c, { userId, type, category, amountKobo, balanceBeforeKobo, balanceAfterKobo, reference, description, metadata = {}, profitKobo = 0, status = 'completed' }) {
  await c.query(
    `INSERT INTO transactions (user_id, type, category, amount, profit, balance_before, balance_after, status, reference, description, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $11, $8, $9, $10)`,
    [userId, type, category, toNaira(amountKobo), toNaira(profitKobo), toNaira(balanceBeforeKobo), toNaira(balanceAfterKobo), reference, description, JSON.stringify({ ...metadata, ledger: true }), status],
  );
}

// ---------- operations ----------

// Bank transfer received (Monnify). Credits the deposit and any bonuses in one DB transaction.
export async function recordDeposit(pool, { userId, amountKobo, providerRef, payerBank = 'Bank Transfer', settings = {}, metadata = {} }) {
  const key = `monnify:${providerRef}`;
  try {
    return await withTx(pool, async (c) => {
      const done = await findByKey(c, key);
      if (done) return { duplicate: true, reference: done.reference };
      const legacyDup = await c.query(`SELECT reference FROM transactions WHERE metadata->>'monnifyRef' = $1 LIMIT 1`, [providerRef]);
      if (legacyDup.rows[0]) return { duplicate: true, reference: legacyDup.rows[0].reference, legacy: true };

      const w = await lockWallet(c, userId);
      const flags = await c.query('SELECT first_deposit_bonus_received FROM users WHERE id = $1', [userId]);
      let bonusKobo = 0; let bonusPercent = 0; let firstKobo = 0;
      if (settings.funding_bonus_enabled && Number(settings.funding_bonus_percent) > 0) {
        bonusPercent = Number(settings.funding_bonus_percent);
        bonusKobo = Math.round((amountKobo * bonusPercent) / 100);
      }
      if (settings.first_deposit_bonus_enabled && !flags.rows[0]?.first_deposit_bonus_received) {
        const minKobo = toKobo(settings.first_deposit_minimum || 300);
        if (amountKobo >= minKobo) firstKobo = toKobo(settings.first_deposit_bonus_amount || 100);
      }
      const dep = await postWithin(c, {
        kind: 'deposit', userId, amountKobo, idempotencyKey: key,
        description: `Bank Transfer - ${payerBank}`, metadata: { provider: 'monnify', providerRef, payerBank, ...metadata },
        entries: [{ account: SYS.MONNIFY, amountKobo: -amountKobo }, { accountId: w.accountId, amountKobo }],
      });
      let after = dep.balances[userId];
      const totalBonus = bonusKobo + firstKobo;
      if (totalBonus > 0) {
        const b = await postWithin(c, {
          kind: 'bonus', userId, amountKobo: totalBonus, idempotencyKey: `${key}:bonus`,
          description: 'Deposit bonus', metadata: { providerRef, bonusKobo, bonusPercent, firstDepositBonusKobo: firstKobo },
          entries: [{ account: SYS.BONUS, amountKobo: -totalBonus }, { accountId: w.accountId, amountKobo: totalBonus }],
        });
        after = b.balances[userId];
        if (firstKobo > 0) await c.query('UPDATE users SET first_deposit_bonus_received = TRUE WHERE id = $1', [userId]);
      }
      const parts = [];
      if (bonusKobo > 0) parts.push(`${bonusPercent}% bonus: +₦${Math.round(toNaira(bonusKobo))}`);
      if (firstKobo > 0) parts.push(`First deposit bonus: +₦${Math.round(toNaira(firstKobo))}`);
      const total = amountKobo + totalBonus;
      await legacyRow(c, {
        userId, type: 'credit', category: 'funding', amountKobo: total, balanceBeforeKobo: w.balanceKobo, balanceAfterKobo: after, reference: dep.reference,
        description: `Bank Transfer - ${payerBank}${parts.length ? ` (${parts.join(', ')})` : ''}`,
        metadata: { monnifyRef: providerRef, paymentMethod: 'bank_transfer', payerBank, originalAmount: toNaira(amountKobo), bonusAmount: toNaira(bonusKobo), bonusPercent, firstDepositBonus: toNaira(firstKobo) },
      });
      return { duplicate: false, reference: dep.reference, creditedKobo: total, bonusKobo: totalBonus, balanceKobo: after };
    });
  } catch (e) {
    if (isUniqueViolation(e)) { const d = await findByKey(pool, key); if (d) return { duplicate: true, reference: d.reference }; }
    throw e;
  }
}

// Wallet to wallet. Locks both users in id order so two opposite transfers can't deadlock.
export async function transfer(pool, { senderId, recipientId, amountKobo, note = '', idempotencyKey }) {
  if (!Number.isSafeInteger(amountKobo)) throw new LedgerError('bad_amount', 'Enter a valid amount');
  if (amountKobo < 10000) throw new LedgerError('min_amount', 'Minimum transfer is ₦100');
  if (amountKobo > 100000000) throw new LedgerError('max_amount', 'Maximum transfer is ₦1,000,000');
  if (Number(senderId) === Number(recipientId)) throw new LedgerError('self', 'You can’t send money to yourself');
  const key = idempotencyKey ? `transfer:${senderId}:${idempotencyKey}` : null;
  try {
    return await withTx(pool, async (c) => {
      const done = await findByKey(c, key);
      if (done) return { duplicate: true, reference: done.reference, ...(done.metadata.result || {}) };
      const [first, second] = [Number(senderId), Number(recipientId)].sort((a, b) => a - b);
      const locked = { [first]: await lockWallet(c, first), [second]: await lockWallet(c, second) };
      const s = locked[senderId]; const r = locked[recipientId];
      if (r.user.status !== 'active') throw new LedgerError('recipient_blocked', 'That account can’t receive money right now');
      if (s.balanceKobo < amountKobo) throw new LedgerError('insufficient_funds', 'Insufficient balance');
      const sName = `${s.user.first_name} ${s.user.last_name}`.trim(); const rName = `${r.user.first_name} ${r.user.last_name}`.trim();
      const cleanNote = String(note || '').slice(0, 140);
      const p = await postWithin(c, {
        kind: 'transfer', userId: senderId, amountKobo, idempotencyKey: key,
        description: `Transfer to ${rName}`, metadata: { senderId, recipientId, note: cleanNote },
        entries: [{ accountId: s.accountId, amountKobo: -amountKobo }, { accountId: r.accountId, amountKobo }],
      });
      const sAfter = p.balances[senderId]; const rAfter = p.balances[recipientId];
      await legacyRow(c, { userId: senderId, type: 'debit', category: 'transfer', amountKobo, balanceBeforeKobo: s.balanceKobo, balanceAfterKobo: sAfter, reference: p.reference, description: `Transfer to ${rName}${cleanNote ? `: ${cleanNote}` : ''}` });
      await legacyRow(c, { userId: recipientId, type: 'credit', category: 'transfer', amountKobo, balanceBeforeKobo: r.balanceKobo, balanceAfterKobo: rAfter, reference: `${p.reference}-R`, description: `Transfer from ${sName}${cleanNote ? `: ${cleanNote}` : ''}` });
      const result = { recipientName: rName, balanceKobo: sAfter };
      await c.query(`UPDATE ledger_transactions SET metadata = metadata || $1 WHERE id = $2`, [JSON.stringify({ result }), p.id]);
      return { duplicate: false, reference: p.reference, ...result };
    });
  } catch (e) {
    if (isUniqueViolation(e) && key) { const d = await findByKey(pool, key); if (d) return { duplicate: true, reference: d.reference, ...(d.metadata.result || {}) }; }
    if (e.constraint === 'ledger_wallet_not_negative') throw new LedgerError('insufficient_funds', 'Insufficient balance');
    throw e;
  }
}

// Admin credit or debit, recorded against the admin adjustments account with a reason.
export async function adjust(pool, { userId, direction, amountKobo, reason, idempotencyKey, actor = 'admin' }) {
  if (!['credit', 'debit'].includes(direction)) throw new LedgerError('bad_direction', 'Choose credit or debit');
  if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) throw new LedgerError('bad_amount', 'Enter an amount');
  if (!String(reason || '').trim()) throw new LedgerError('no_reason', 'Add a reason');
  const key = idempotencyKey ? `adjust:${idempotencyKey}` : null;
  try {
    return await withTx(pool, async (c) => {
      const done = await findByKey(c, key);
      if (done) return { duplicate: true, reference: done.reference };
      const w = await lockWallet(c, userId);
      const signed = direction === 'credit' ? amountKobo : -amountKobo;
      if (w.balanceKobo + signed < 0) throw new LedgerError('insufficient_funds', `They only have ₦${toNaira(w.balanceKobo).toLocaleString('en-NG')}`);
      const p = await postWithin(c, {
        kind: 'adjustment', userId, amountKobo, idempotencyKey: key,
        description: `Admin ${direction}: ${reason}`, metadata: { direction, reason, actor },
        entries: [{ account: SYS.ADMIN, amountKobo: -signed }, { accountId: w.accountId, amountKobo: signed }],
      });
      await legacyRow(c, { userId, type: direction, category: 'admin', amountKobo, balanceBeforeKobo: w.balanceKobo, balanceAfterKobo: p.balances[userId], reference: p.reference, description: `Admin ${direction}: ${reason}`, metadata: { reason, actor } });
      return { duplicate: false, reference: p.reference, balanceKobo: p.balances[userId] };
    });
  } catch (e) {
    if (isUniqueViolation(e) && key) { const d = await findByKey(pool, key); if (d) return { duplicate: true, reference: d.reference }; }
    throw e;
  }
}

export async function walletOf(pool, userId) {
  return withTx(pool, async (c) => { const w = await lockWallet(c, userId); return { balanceKobo: w.balanceKobo, accountId: w.accountId }; });
}

export async function history(pool, userId, { before = null, limit = 30 } = {}) {
  const lim = Math.min(Math.max(Number(limit) || 30, 1), 100);
  const r = await pool.query(
    `SELECT e.id, e.amount_kobo, e.balance_after_kobo, e.created_at, t.reference, t.kind, t.description, t.metadata
     FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.transaction_id JOIN ledger_accounts a ON a.id = e.account_id
     WHERE a.code = $1 ${before ? 'AND e.id < $3' : ''} ORDER BY e.id DESC LIMIT $2`,
    before ? [`wallet:${userId}`, lim, before] : [`wallet:${userId}`, lim],
  );
  return r.rows.map((x) => ({ id: Number(x.id), amount: toNaira(x.amount_kobo), balanceAfter: toNaira(x.balance_after_kobo), at: x.created_at, reference: x.reference, kind: x.kind, description: x.description, note: x.metadata?.note || undefined }));
}

// Health check for the books: every transaction balances, every account matches its entries,
// and every wallet matches the old balance column.
export async function reconcile(pool) {
  const [unbalanced, drift, mirror, system, totals] = await Promise.all([
    pool.query(`SELECT t.reference, SUM(e.amount_kobo) AS off FROM ledger_transactions t JOIN ledger_entries e ON e.transaction_id = t.id GROUP BY t.id HAVING SUM(e.amount_kobo) <> 0 LIMIT 50`),
    pool.query(`SELECT a.code, a.balance_kobo, COALESCE(SUM(e.amount_kobo), 0) AS entries FROM ledger_accounts a LEFT JOIN ledger_entries e ON e.account_id = a.id GROUP BY a.id HAVING a.balance_kobo <> COALESCE(SUM(e.amount_kobo), 0) LIMIT 50`),
    pool.query(`SELECT a.user_id, a.balance_kobo, ROUND(u.balance * 100)::bigint AS legacy_kobo FROM ledger_accounts a JOIN users u ON u.id = a.user_id WHERE a.kind = 'wallet' AND a.balance_kobo <> ROUND(u.balance * 100)::bigint ORDER BY ABS(a.balance_kobo - ROUND(u.balance * 100)::bigint) DESC LIMIT 50`),
    pool.query(`SELECT code, balance_kobo FROM ledger_accounts WHERE kind = 'system' ORDER BY code`),
    pool.query(`SELECT COUNT(*)::int AS wallets, COALESCE(SUM(balance_kobo), 0) AS wallet_kobo FROM ledger_accounts WHERE kind = 'wallet'`),
  ]);
  return {
    ok: !unbalanced.rows.length && !drift.rows.length,
    unbalancedTransactions: unbalanced.rows.map((r) => ({ reference: r.reference, offBy: toNaira(r.off) })),
    accountDrift: drift.rows.map((r) => ({ code: r.code, balance: toNaira(r.balance_kobo), entries: toNaira(r.entries) })),
    // Expected while the old code still moves money; each gets pulled in the next time that user transacts.
    walletsAwaitingSync: mirror.rows.map((r) => ({ userId: r.user_id, ledger: toNaira(r.balance_kobo), oldBalance: toNaira(r.legacy_kobo) })),
    systemAccounts: Object.fromEntries(system.rows.map((r) => [r.code, toNaira(r.balance_kobo)])),
    wallets: { count: totals.rows[0].wallets, total: toNaira(totals.rows[0].wallet_kobo) },
  };
}
