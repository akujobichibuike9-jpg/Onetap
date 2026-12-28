# OneTap v2: wallet ledger

Runs inside the existing `server.js`, under `/api/v2`, next to the old `/api` routes. Same database, new tables.

## What it does

- **Double-entry ledger in kobo.** Every money movement is a `ledger_transactions` row whose `ledger_entries` add up to zero. Wallets can't go below zero (checked in code and by a table constraint).
- **Safe retries.** Deposits are keyed by the Monnify transaction reference; transfers and admin adjustments take an `Idempotency-Key` header. The same key always returns the first result.
- **Side by side with the old code.** `users.balance` is kept equal to the ledger, so the old app and admin keep working. If the old code changes a balance (an airtime purchase, an old admin credit), the next v2 posting for that user first records the difference as a `legacy_sync` entry against `sys:legacy_bridge`. The first time a user touches v2, their old balance comes over as an `opening_balance` entry.
- **Old History stays complete.** Every v2 posting also writes the row the old `transactions` table expects.
- **Webhook log.** Every Monnify notification is stored in `webhook_events` with its outcome (`processed`, `duplicate`, `unmatched`, `ignored`, `rejected`, `failed`).

## Endpoints

| | |
|---|---|
| `POST /api/v2/webhooks/monnify` | Monnify notifications. Signature always required. Returns 500 on a temporary failure so Monnify retries. |
| `GET /api/v2/wallet` | Balance |
| `GET /api/v2/wallet/history?before=&limit=` | Ledger entries for the signed-in user |
| `POST /api/v2/wallet/transfer` | `{ recipientId, amount, note }` + `Idempotency-Key` |
| `POST /api/v2/admin/wallet/:userId/adjust` | `{ type: credit\|debit, amount, reason }` + `Idempotency-Key` (admin key) |
| `GET /api/v2/admin/ledger/reconcile` | Checks the books: every transaction balances, every account matches its entries, wallets vs `users.balance` |
| `GET /api/v2/admin/webhooks?status=` | Recent Monnify notifications, e.g. `status=unmatched` for money that arrived for an unknown account |

## Switching deposits to v2

1. Make sure Railway has deployed this code (the log shows `✅ v2 ledger tables ready`).
2. In the Monnify dashboard → Settings → Webhook URL, change `…/api/webhook/monnify` to `…/api/v2/webhooks/monnify`.
3. Make a small real transfer into a OneTap account and check it in `GET /api/v2/admin/webhooks`.
4. To roll back, put the old URL back. Both webhooks recognise deposits the other already credited.

Send money already uses `/api/v2/wallet/transfer`, and falls back to the old route if the server doesn't have v2 yet.

## Tests

Against a disposable local Postgres only (they drop tables):

```
TEST_DATABASE_URL=postgres://user:pass@localhost:5432/scratch node --test backend/v2/test/ledger.test.mjs
```
