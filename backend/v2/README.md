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

## Bills (WiseSub): airtime, data, electricity, cable TV

Files: `wisesub.js` (API client), `bills.js` (order engine on the ledger), `billsRoutes.js` (the same URLs the app already calls).

How a purchase runs:
1. The wallet is charged first (ledger posting `purchase`: wallet → `sys:bills_clearing`), inside one locked transaction. A retry with the same Idempotency-Key never charges twice.
2. WiseSub is called with a dated reference (`YYYYMMDDHHII…`, Lagos time).
3. Delivered → order `successful`. Definite failure (validation, bad package, our float empty) → refunded at once.
   Gateway error → we ask `/status`: delivered stays charged, failed is refunded, anything else stays `pending`.
4. Every 60s the server rechecks pending orders: delivered → done; failed → refund; unknown to WiseSub after 15 min → refund;
   still unclear after 24h → `needs_review` (no automatic refund; settle it from the admin endpoints).

The app sends the face value plus the `total` it showed. If our price differs by more than ₦1 we refuse with `409 price_changed`.
Markup is added once, on the server.

Admin: `GET /api/v2/admin/bills?status=pending|needs_review|successful|refunded`,
`POST /api/v2/admin/bills/:reference {action: 'check'|'delivered'|'refund', note?}`.

Railway variables: `WISESUB_API_KEY`, `WISESUB_API_SECRET`, `WISESUB_ENV` (`test` until WiseSub activates live, then `live`).
In test mode WiseSub doesn't deliver anything real; use their test numbers (phone 08011111111, decoder 1212121212, meter 1111111111111).

Tests: `test/bills.test.mjs` runs the real server.js against `test/fakewise.mjs` and a throwaway Postgres (40 checks).

## Duplicate-request guard (idempotency.js)

Every endpoint that moves money is behind one guard (the list is in server.js, next to `app.use(idempotency(...))`):
airtime, data, electricity, cable, exam PINs, betting, KYC, transfers (old and v2), StudyHub, CBT, virtual numbers
(order and cancel), PAY ENGINE actions, and the admin/sub-admin balance and approval endpoints.

- With an `Idempotency-Key` header (or `idempotencyKey` in the body): the first request runs; repeats get the first
  answer back with `Idempotent-Replay: true`, or `409 in_progress` while it's still running. A key reused for a
  different request is refused (`422`).
- Without a key: the same request from the same person to the same endpoint within 10 seconds of a successful or
  still-running one is treated as a double tap and gets the first answer. Failed requests can be retried at once.
- Keys are scoped to the signed-in user (or the admin key), and kept for 48 hours in `request_keys`.
- The pay screen reuses one key for the same payment opened twice within 15 seconds, and waits out a `409 in_progress`.

Switched off (410 `discontinued`): gift card purchase, international top-up, and dollar card create/fund
(the dollar card was a stub that charged real money for made-up card numbers).
