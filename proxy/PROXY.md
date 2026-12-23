# SOLWATCH — Helius Key Proxy Design

## Why a proxy exists

The Helius API key must never ship in browser code: anyone could extract it and
burn Divine's 1M free credits/month (or worse, get the account banned). The PWA
therefore calls **our** endpoint, and the endpoint adds the key server-side.

```
Browser (PWA) ──POST /api/helius {jsonrpc, method, params}──▶ Cloudflare Worker
                                                                 │ allowlist check
                                                                 │ rate limit
                                                                 │ + HELIUS_API_KEY (secret)
                                                                 ▼
                                                    mainnet.helius-rpc.com
```

## Design rules

1. **Allowlist, not a tunnel.** Only the JSON-RPC methods SOLWATCH actually
   uses are forwarded (see `ALLOWED_METHODS` in worker.js). No generic URL
   forwarding, no other hosts, no GET. This stops the proxy becoming a free
   public Helius endpoint for strangers.
2. **Key as encrypted secret.** `HELIUS_API_KEY` is set via
   `wrangler secret put HELIUS_API_KEY` (or dashboard). It is never in this
   repo, never in wrangler.toml, never logged.
3. **Origin check.** Requests must come from the SOLWATCH origin(s)
   (`ALLOWED_ORIGINS` env, comma-separated). Note: Origin headers can be
   spoofed by non-browser clients — this is a speed bump, not auth. The real
   protections are the method allowlist + rate limit + Helius credit cap.
4. **Rate limiting.** Per-IP token bucket in the Worker (best-effort,
   per-isolate) plus Cloudflare dashboard rate-limiting rules when available.
   Default: 60 requests/min/IP, burst 20. Tune after real usage.
5. **Body discipline.** POST only, JSON only, max 64 KB body, single request
   (no JSON-RPC batch arrays — batching would bypass per-request limits).
6. **No caching of chain data.** Responses pass through with
   `Cache-Control: no-store`; stale chain data labelled fresh would break
   SOLWATCH's honesty rules. (Static app shell caching is the service
   worker's job, separate.)
7. **Errors stay honest.** Upstream errors pass through status + body so the
   app can label data unavailable and drop confidence, never invent numbers.
8. **Future auth.** If abuse appears: add a lightweight app token (rotated,
   low value — it only gates our proxy, not Helius) or Cloudflare Turnstile
   on first load. Not needed for v1 demo scale.

## Files

- `worker.js` — the Worker entry: RPC allowlist proxy, `/meko` route,
  Phase 9 `/enhanced-tx` indexed-decoding route, Phase 8 watch API +
  Telegram webhook routing, cron `scheduled()`.
  Deployed as `solwatch-proxy` (solwatch-proxy.divboy542.workers.dev)
  via Cloudflare Git builds from this repo folder.
- `alerts.mjs` — Phase 8/9 backend logic (pairing, registration, cron
  poll, inferred + indexed classification duplicates, Telegram
  sending), dependency-injected for tests (`scripts/test-phase8.mjs`,
  `scripts/test-phase9.mjs`, mocked KV/Helius/Telegram).
- `wrangler.toml` — committed Worker config: name, cron trigger, KV
  binding. **No secrets in this file** (secrets live in Cloudflare
  encrypted secrets); `.gitignore` has an explicit exception for it
  because Cloudflare Git deploys need it in the repo for cron + KV.
- `wrangler.toml.example` — same shape, for reference.

## Deploy

Pushing to `main` triggers Cloudflare Workers Builds for this Worker
(root directory `proxy/`). Secrets are set once in the dashboard
(Workers → solwatch-proxy → Settings → Variables and Secrets) or via
`wrangler secret put <NAME>` — pasted by Divine, never in chat/repo:
`HELIUS_API_KEY` (live), `MEKO_API_KEY` (set; upstream datapack stuck),
`TELEGRAM_BOT_TOKEN` + `TELEGRAM_WEBHOOK_SECRET` (Phase 8, pending).

## Credit budget sanity

Free plan: 1M credits/month. A token scan ≈ 6–10 RPC calls, a wallet
scan ≈ 8 RPC calls **plus one Enhanced Transactions batch at 100
credits/request** (official docs; batch up to 100 upstream, SOLWATCH
caps at 10) when signatures are not already cached on-device. Cached
signatures cost 0. Backend enhanced batches: max 4/cycle, only in
cycles with fresh signatures. Monitor actual burn on the dashboard;
Helius marks Enhanced legacy/maintenance with Parsed Events successor
at 10 credits/request — migrate the upstream URL + envelope handling
(classifier already normalises it) if burn demands. The rate limit
above protects against one abuser draining it.

## Meko shared-memory route (`POST /meko`)

Same Worker, second secret: `MEKO_API_KEY` (encrypted secret, pasted by
Divine in Cloudflare dashboard — never in chat/repo/browser code).
Browser sends MCP `tools/call` JSON-RPC to `/meko`; Worker enforces origin
allowlist (default `https://solwatch.pages.dev` + `ALLOWED_ORIGINS`), rate
limit, 64 KB cap, and a tool allowlist — only `memory_add`,
`memory_search`, `datapack_list`. Destructive tools (delete/promote/etc.)
are refused. Worker performs the MCP `initialize` handshake internally
(session id stays server-side) and forwards to
`https://mcp.mekodata.ai/mcp` with `Authorization: Bearer <secret>`.
Missing secret → `500 Meko proxy not configured`; app then labels memory
"local only" and keeps working from its on-device cache.


## DAS launch-history methods (Phase 7, v2.1)

The allowlist also forwards exactly two read-only Helius DAS methods —
`getAssetsByCreator` and `getAssetsByAuthority` — used by module #1
(dev launch history, latest 20 assets per lookup, fungible outcomes
checked on DexScreener). They inherit the same origin check, per-IP
rate limit, 64 KB body cap and no-batch rule as every other method.
No other DAS surface is exposed: no `getAssetsByOwner`, `searchAssets`,
group enumeration, or write methods, so the proxy cannot be used as a
general DAS/Helius tunnel. DAS calls cost Helius credits per request;
the app caches them 5 minutes and only runs them when module #1 is
opened/run. If the Worker is not yet redeployed with these methods,
the app labels DAS unavailable and runs its bounded
parsed-transaction mint-creation fallback instead.


## Phase 9 indexed swap decoding (`POST /enhanced-tx`, v2.3)

Browser sends `{transactions: [signature, ...]}`; Worker forwards to
Helius Enhanced Transactions `POST https://mainnet.helius-rpc.com/v0/transactions?api-key=…`
with `{transactions, commitment: "finalized"}` and the server-side
`HELIUS_API_KEY`. Protections mirror the RPC route: origin allowlist,
per-IP rate limit, POST only, **16 KB body cap**, **max 10 signatures**,
each validated as exactly 64 bytes base58 (junk never reaches the paid
indexer), duplicates removed. Missing key → `503 {ok:false,error:
{message:"Enhanced proxy not configured"}}` so the app falls back to
inferred labels. Upstream non-200 / non-array / unreachable →
sanitized `502` (or `429` passthrough status) with a generic message —
upstream bodies are never forwarded. Success returns the documented
flat array unchanged with `Cache-Control: no-store` (the app caches
trimmed parses per signature on-device; chain data itself is immutable
per signature).

Credit discipline is the design constraint: **100 credits per
request** regardless of batch size (official Enhanced Transactions
docs, checked 23 Dec 2026; free plan 2 req/s for this API). App:
wallet scan = 1 batch of ≤6, Live Watch = 1 batch of ≤10 across all
wallets per cycle, per-signature localStorage cache cap 200. Backend:
1 batch per wallet with fresh signatures, max 4 batches/cycle, counts
as one Worker subrequest; any enhanced failure falls back to inferred
classification without touching seen-state. Labels: indexer-typed
SWAP/liquidity with wallet legs = confirmed; everything else stays
swap-like/liquidity-ish (inferred); transfer ≠ sale in both grades.
Live-verify after deploy with one real public signature before
claiming confirmed labels in production copy.

## Phase 8 backend Telegram alerts (v2.2, live + configured 23 Dec 2026)

Polling backend, not Helius webhooks. A Cron Trigger
(`[triggers] crons = ["*/2 * * * *"]` in wrangler.toml) runs
`scheduled()` → `alerts.mjs runPollCycle()` about every 2 minutes.
Latency wording everywhere is **"checks about every 2 minutes"** —
never "instant", never "real-time".

### Routes

| Route | Auth | Purpose |
|---|---|---|
| `POST /telegram/webhook` | `X-Telegram-Bot-Api-Secret-Token` vs `TELEGRAM_WEBHOOK_SECRET` when set (set it) | Bot updates: `/start` + `/pair` issue pairing codes, `/status`, `/stop`. Private chats only for codes. |
| `GET /watch/health` | Origin allowlist + rate limit | `{configured, kv, telegram, helius, checkIntervalSeconds, maxWalletsPerChat}` — booleans only, no secret values. |
| `POST /watch/register` | Origin + rate limit + fresh pairing code | `{code, wallets:[{address,label}]}` max 10, addresses validated as 32-byte base58, latest signature baselined per wallet. Returns masked chat + count. |
| `POST /watch/status` | Origin + rate limit + fresh pairing code | Registration summary with truncated addresses. Chat id alone can never enumerate. |
| `POST /watch/unregister` | Origin + rate limit + fresh pairing code | Deletes the chat's registration. |

Watch API errors are `{ok:false,error}` JSON; missing token/KV/Helius
returns `503 {ok:false,error:"backend not configured"}` (health still
answers 200 with `configured:false` so the app panel can say so).
Bodies are capped (16 KB watch API, 64 KB webhook).

### KV layout (`SOLWATCH_KV` binding)

- `pair:<sha256(code)>` → `{chatId, createdAt, expiresAt}`, 15-min TTL.
  Codes are 6 digits, single-use (claimed = read + delete immediately).
  Hashing means a KV listing/backup does not directly reveal usable
  codes; with a 10^6 code space that is defence-in-depth, not secrecy —
  the real protections are expiry, single-use, and the per-IP rate
  limit on the watch API.
- `watch:<chatId>` → `{wallets:[{address,label}], labels, seen:
  {address:{sig,ts,lastActivityTs}}, seenEvents:[dedupe keys, capped
  300], createdAt, updatedAt, lastCheckedAt}`.
- `watch:index` → array of registered chat ids, so cron cycles need no
  KV list call in steady state (list quota is small); a missing index
  is rebuilt once from a `watch:` prefix list.

Caps: 10 wallets per chat, 100 registered chats (capacity guard for
Helius credits; existing chats can always re-register).

### Poll cycle

Sequential per chat/wallet. Same wallet watched by several chats is
polled once per cycle (signature + parsed-tx + enhanced caches). Per
wallet: `getSignaturesForAddress` limit 8 → new signatures vs stored
last-seen → one batched Enhanced Transactions call for the fresh
signatures (Phase 9, max 4 batches/cycle; failure/cap = inferred
fallback, seen-state untouched) → parsed `getTransaction` only where
the indexer could not prove the tx, max 4 classified per wallet
(extras marked seen and counted in a summary message), global caps of
20 classifications and 44 Helius subrequests per cycle (Workers Free
allows 50 subrequests/invocation; wallets beyond budget are deferred
untouched to the next cycle, never silently dropped). First sight of
a wallet baselines silently. Classification is a minimal, tested
duplicate of app.js `classifyTx` + `classifyEnhancedTx` (browser
bundle has no module system to share it) — keep the honesty rules in
sync: Confirmed swap only when the indexer types SWAP with wallet
legs, inferred token-out + asset-in is swap-like, transfer-out
explicitly "not a confirmed sale", liquidity removed (indexed) vs
liquidity-ish removal, revival after >30 days vs stored last-activity. Alerts dedupe by
`wallet|signature|kind` in `seenEvents`; if Telegram sending fails,
seen-state for alerting wallets is not advanced, so the next cycle
retries (at-least-once: a crash between send and KV write can repeat
one alert). Max 3 Telegram messages per chat per cycle (first two +
summary), paced ~1.1s apart (Telegram guidance is ~1 msg/s per chat).
KV writes happen only when seen-state changes. Logs are generic counts
only — never chat ids, labels, message text, or tokens.

Known poll-window limit: a wallet bursting more than 8 signatures
between checks can roll older unseen transactions out of the window;
the classify-cap extras inside the window are counted and summarised,
but transactions beyond the 8-signature window are not claimed checked.

### Free-tier budget (checked 23 Dec 2026, assumptions labelled)

- **Cloudflare Workers Free** (secondary sources checked against
  Cloudflare docs Dec 2026): 100k requests/day, 10 ms CPU/invocation
  (waiting on fetch/KV does not count), 50 subrequests/invocation,
  5 cron triggers/account. Cron at 2-min intervals = 720
  invocations/day — fine. CPU is the watch item: JSON parsing of
  parsed transactions is capped by the classify limits above.
- **Workers KV Free:** 100k reads/day, **1k writes/day**, 1k
  deletes/day, 1k lists/day, 1 GB. Design writes only on seen-state
  change; a wallet that transacts every cycle still writes ~720/day
  for its chat record, so a few hyperactive wallets could approach
  the write cap — monitor after go-live. Reads: ~720 × (1 index +
  1 per chat)/day, far under cap at this scale.
- **Helius credits — verify on the dashboard after go-live.** Helius
  docs conflict at time of writing: the credits page lists
  `getSignaturesForAddress`/`getTransaction` at 1 credit, an llms.txt
  table lists archival calls at 10. Math for 10 unique wallets polled
  every 2 minutes: 7,200 signature calls/day ≈ 216k/month at
  1 credit (fine on 1M free) but ≈ 2.16M/month at 10 credits (over
  free). Classify calls add only when wallets actually move.
  **Assumption to verify:** actual per-method credit weight on
  Divine's account; if it is 10, reduce registered wallets or slow
  the cron before claiming sustainable 24/7.
- **Telegram Bot API:** free; guidance ~1 msg/s per chat, ~30/s bulk.
  Our cap (3/chat/cycle, paced) is far inside it.

### Go-live checklist (in order — 24/7 is claimed only after step 8)

1. ✅ Done 23 Dec 2026: KV namespace `solwatch-kv` created (free).
2. ✅ Done 23 Dec 2026: real namespace id substituted in
   `proxy/wrangler.toml` (template with placeholder kept in
   `proxy/wrangler.toml.example`).
3. ✅ Done 23 Dec 2026: Divine created `@Solwatch_alert_bot` via
   BotFather. Token stays private, never pasted in chat.
4. ✅ Done 23 Dec 2026: Divine pasted both secrets into Cloudflare
   himself during browser takeover; values never read by Fren.
5. ✅ `TELEGRAM_BOT_USERNAME = 'Solwatch_alert_bot'` set in app.js.
6. ✅ Pushed; `GET /watch/health` verified `configured:true`
   (kv/telegram/helius true) 23 Dec 2026.
7. ✅ Webhook set via the Worker's self-setup route (origin-allowlisted,
   rate-limited, idempotent — target URL and secret come only from env,
   so the bot token never leaves Cloudflare):
   `POST https://solwatch-proxy.divboy542.workers.dev/watch/setup-webhook`
   with `Origin: https://solwatch.pages.dev`. Response is sanitized
   (`ok`, webhook URL, pending count, hasLastError — no secret values).
8. ✅ Pairing end-to-end verified 23 Dec 2026: `/start` code →
   register 1 wallet → `/status` confirmed watching it, old
   transactions baselined (no alert). ⏳ First movement alert pending
   that wallet transacting (or register a busy wallet to prove sooner);
   check Helius credit burn on the dashboard over the first day.
