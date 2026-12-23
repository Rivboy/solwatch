# SOLWATCH — Solana Developer & Insider Early-Warning Intelligence

> Know what the wallets behind a token are doing before you decide what to do with your position.

SOLWATCH is an on-chain intelligence platform for Solana traders. Paste a token mint
or a dev/insider wallet and it investigates authorities, holder concentration, liquidity,
recent activity and exit-preparation signals — with a Solscan evidence link for every claim.

**Product decisions (locked):** complete scope · web platform · alerts only (no auto-trading) ·
audience: traders. Built in honest phases: v1 is a real-data core on free public APIs,
with no fake data anywhere.

## Core honesty rules

1. **Transfer ≠ sale, and evidence is graded.** *Indexed-confirmed* means the Helius
   indexer typed the transaction (`SWAP` / liquidity / `TRANSFER`) with the wallet's legs —
   only then does SOLWATCH say **Confirmed swap** / **Liquidity removed (indexed)**.
   *Inferred* means parsed balance changes show tokens out **and** another asset in —
   labelled *swap-like*, never confirmed. Tokens out with nothing back = *transfer out /
   distribution* in either grade. Every classification shows grade, evidence and signature.
2. **Risk score ≠ rug probability.** The 0–100 score is observed risk with transparent
   per-factor weights and evidence. Unknown data scores neutral-mid and lowers confidence —
   it never silently scores zero.
3. **No fabricated numbers.** If a source is rate-limited, the UI says so and the confidence
   label drops. Cached market data is labelled with its age. There is no demo data presented
   as live.
4. **Read-only.** SOLWATCH never asks for a seed phrase, private key, or wallet connection.

## What v1 does (live, no keys, no signups)

### Token intelligence scanner (Modules A + G)
- Validates the address as a real 32-byte base58 public key before any request.
- Reads the mint account (`getAccountInfo`, jsonParsed): **mint authority, freeze authority,
  decimals, supply** — and rejects non-mint addresses with a clear message.
- `getTokenSupply` + `getTokenLargestAccounts`: top-1 / top-10 concentration % and an HHI
  lower bound. Largest accounts include DEX pool vaults, so concentration is labelled an
  **upper bound**.
- DexScreener public API: name/symbol, price, 24h change, deepest-pool liquidity, pair count,
  24h buys vs sells, pool creation time.
- Recent mint signatures with success/failure and Solscan links.
- **Evidence-based risk score (0–100):** authority 25 · holder concentration 30 ·
  liquidity depth 20 · sell pressure 15 · token age 10. Category (Low observed → Critical),
  confidence (High/Medium/Low from data completeness), factor bars with written evidence.
- One-tap investigation JSON export + copyable summary.

### Dev / wallet watch (Modules B + C + D, v1 slice)
- SOL balance, non-zero token holdings (SPL Token + Token-2022 programs), last 20 signatures.
- **Activity signal score** from recency, 24h/7d transaction counts and success rate,
  with a Hot/Active/Warming/Cold verdict.
- **Revival detection:** first transaction after >30 days of silence is flagged as a
  critical alert — the dormant-rich-dev signal.
- Last 6 transactions classified from `getTransaction` (jsonParsed) balance deltas:
  swap-like / transfer out / receive (possible buy) / SOL move / other, each with evidence.
- Optional label (e.g. "watched dev wallet") carried into alerts, notes and the watchlist.

### Alerts feed (Module H, in-app)
Generated only from real scan findings: authority not revoked, extreme concentration,
thin liquidity, dormant wallet waking up, swap-like sell evidence, repeated distributions,
risk-score jumps between scans. Severity levels: Critical / Warning / Info. Deduplicated,
persisted on-device, each with an evidence link.

### Shared-memory agents (ContextCon)
Watcher, Risk and Memory agents write notes into one shared store after every scan.
Memory recalls the previous scan of the same address and reports what changed
(risk delta, concentration move, balance/activity move). Traders can add their own notes.
Storage is localStorage behind a `MemoryStore` interface, with Meko write-through
wiring via the server proxy (`memory_add` / `memory_search`; API keys never in
browser code). **Meko status, honest:** as of 23 Dec 2026 12:23 WAT the Meko
datapack provisioning is stuck ("Setting up your default datapack…", manual
creation failing, feedback sent to Meko), so shared memory is **local-cache
only** until the datapack is ready and a fresh key verifies live. The app
labels its memory source accordingly and never claims Meko is live early.

### Market board — 30 tokens that matter
BTC, ETH, SOL, BNB, XRP, ADA, DOGE, TRX, LTC, AVAX, LINK, DOT, POL, NEAR, APT, SUI, ARB,
OP, INJ, PEPE, WIF, BONK, JUP, RENDER, FET, TAO, TON, SHIB, UNI, AAVE — live price, 24h %,
7-day sparkline and a Hot/Warming/Flat/Soft/Cooling tag from CoinGecko's public API.
Breadth (x/30 green) is written into shared memory so wallet signals read against context.
Fallback: last good board, labelled with its age; never silently faked.

### Watchlist
Every scanned token/wallet is pinned on-device for one-tap re-scan and change comparison.
No seeded dev wallet ships with the app — the watchlist starts empty and users add
their own addresses. The only sample offered is the public BONK token mint.

## v1.5 additions (23 Dec 2026 — all 12 roadmap modules approved)

Full phased plan for all 12 sophisticated modules (dev reputation, bundle/sniper
detection, fresh-wallet clusters, smart-money overlap, liquidity lock countdown,
holder churn, cross-chain watch, launchpad graduation, dump replay, AI Analyst
with receipts, exposure guard, alert lead-time scoreboard): **[ROADMAP.md](ROADMAP.md)**.
Shipped now, on real public data only:

- **Cross-chain watch (#7):** optional BSC address on wallet watch — live BNB balance
  (`eth_getBalance`) + outgoing tx count (`eth_getTransactionCount`) from public BSC RPC,
  BscScan evidence link, saved with the watchlist entry. Solana↔BSC identity is
  user-asserted, labelled as such. BSC token decoding is Phase 3.
- **Holder churn proxy (#6):** mint-signature activity pace (tx/h, failed share, last
  activity) on every token scan — labelled an activity proxy, **not** a holder-count
  change. True churn needs holder snapshots (Phase 2).
- **Exposure guard (#11):** watchlist tokens ranked by last risk score, riskiest first;
  unscanned tokens labelled unknown, never assumed safe.
- **Dev reputation heuristic (#1):** 0–100 caution score from this scan's observed
  behaviour (swap-like sells, distributions, revival/dormancy, burst, emptied wallet)
  with per-factor evidence — explicitly **not** launch history (Phase 2–3).

## Phase 2 additions (23 Dec 2026 — quality build continues)

- **Creator/dev discovery attempt (token scanner):** candidates surfaced from live
  mint/freeze authorities, DexScreener pool facts (venue + creation time; pool address
  explicitly *not* a person), and the earliest mint signature reachable by bounded
  backwards paging (up to 3×1000 signatures) with its parsed actors (fee payer,
  instruction authorities, mint-initialise/mint-to evidence). Each candidate carries a
  High/Medium/Low confidence label + evidence + one-tap Watch. **Never claimed as proven
  identity** — authorities can be multisigs/programs, fee payers can be launchpad/bundler
  wallets, and busy tokens' windows won't reach true creation (labelled window-limited;
  Helius indexed history is the full route). Live check 23 Dec: BONK authorities revoked,
  1,000-signature page reached only hours back, candidates correctly Low confidence.
- **Instruction-aware tx classification:** parsed top-level + inner instructions combined
  with token/SOL balance deltas (fee-adjusted). Kinds: swap sell / swap buy (DEX program
  evidence — Raydium, Pump.fun/PumpSwap, Jupiter, Orca, Meteora, Phoenix — raises
  confidence to High), transfer out (never a sale), burn (burn instruction), liquidity-ish
  add/remove (liquidity instruction evidence, labelled not-confirmed-withdrawal), receive /
  possible buy, SOL move, failed, other. Every classification shows confidence + evidence
  + instruction types. Buys no longer count as sell evidence in reputation/alerts.
  Live check 23 Dec on a watched dev wallet's recent txs: a transfer-out (not a
  sale), a small receive, and another interaction — no false sell.
- **Coordinated-activity check (Alerts tab):** same-hour sell/transfer overlap across
  watchlist wallets scanned in the last 7 days, from shared-memory classified-event
  timestamps saved on each wallet scan. Clusters show wallets, kinds, window and tx
  evidence links; alert + agent note fire on a cluster. Pattern only — market-wide moves
  can synchronise unrelated wallets; never presented as proof of collusion.
- Tests: `node scripts/test-phase2.mjs` (26 checks: classification incl. burn/liquidity/
  buy-vs-sell/fee-only, creator candidates, coordinated clusters) +
  `node scripts/test-v15.mjs` (23 checks).

## Phase 9 additions (23 Dec 2026 — indexed swap decoding, v2.3)

Still **3 live, 9 partial, 0 planned** — Phase 9 deepens evidence quality
inside existing modules (dev reputation, smart-money overlap, dump
replay, analyst) and both alert paths; it does not inflate statuses.

- **Indexer-confirmed vs inferred, everywhere:** wallet scans, module #1,
  Live Watch and the Telegram backend first ask Helius Enhanced
  Transactions (`POST /v0/transactions`, official docs: batch up to 100,
  **100 credits per request**) through the proxy route
  `POST /enhanced-tx`. Only when the indexer types a transaction `SWAP`
  (or `ADD_LIQUIDITY` / `REMOVE_LIQUIDITY` / `TRANSFER` / `BURN`) **and**
  the watched wallet's legs are visible does SOLWATCH say *Confirmed
  swap — sold X for Y via SOURCE*, *Confirmed swap — bought…*,
  *swapped X for Y* (token-to-token, legs named, not forced into
  buy/sell), or *Liquidity removed/added (indexed)*. Direction is
  relative to the watched wallet: non-quote out + SOL/USDC/USDT in =
  sell, reverse = buy. Legs come from `events.swap`
  (tokenInputs/tokenOutputs/nativeInput/nativeOutput), else net
  `accountData` balance changes, else transfer lists with amounts left
  unknown where units are undocumented — never invented.
- **Fallback honesty:** indexer unavailable / `UNKNOWN` / unrecognised
  type / no wallet legs → the previous balance-delta classifier runs
  and labels stay *swap-like / liquidity-ish (inferred)*. A transfer is
  not a sale in either grade. UI, alerts, coordinated check,
  smart-money counts, dump-replay timeline and analyst swap answers all
  split confirmed vs inferred counts instead of merging claims.
- **Credit discipline (100/request is the design constraint):** app
  batches max 10 signatures in one call (wallet scan 6, Live Watch one
  batch across all wallets per cycle), caches trimmed parses per
  signature in localStorage (cap 200; transactions are immutable), and
  the backend batches one wallet's fresh signatures per call with a
  4-batch/cycle cap, falling back to inference past the cap or on any
  enhanced failure without breaking polling or seen-state. Helius marks
  Enhanced Transactions legacy/maintenance (successor Parsed Events at
  10 credits/request); the classifier also normalises the Parsed Events
  envelope so a future proxy endpoint swap keeps labels identical.
  Live verification of `/enhanced-tx` happens after deploy with a real
  public signature; pre-deploy proof is docs-shaped fixtures in tests.
- Housekeeping: service-worker shell cache v15, version label v2.3.
  Tests: `node scripts/test-phase9.mjs` (44 checks: sell/buy/
  token-to-token/liquidity/transfer/unknown fixtures, Parsed Events
  envelope, cache trim/cap, Live Watch + backend titles, poll
  enhanced-success and enhanced-failure fallback, proxy route
  validation/caps/sanitized errors, UI labels). Full suite 331/331.

## Phase 8 additions (23 Dec 2026 — 24/7 backend alerts, v2.2, backend live)

Still **3 live, 9 partial, 0 planned** for the 12 modules. Phase 8's
closed-app alert backend is **live and configured** (health verified
23 Dec 2026: KV + Telegram + Helius green, webhook registered with no
pending updates or errors; Divine paired via [@Solwatch_alert_bot](https://t.me/Solwatch_alert_bot),
registered 1 wallet, and `/status` confirmed it). First movement alert
is pending that wallet actually moving — registration baselines old
transactions by design. The app panel shows configured /
not-configured honestly.

- **Polling backend, not webhooks:** the existing Cloudflare Worker gains
  a Cron Trigger (`*/2 * * * *`) that polls registered wallets via Helius
  `getSignaturesForAddress` (limit 8), compares against KV-stored
  last-seen signatures, fetches parsed `getTransaction` only for new
  signatures (max 4 classified per wallet per cycle, extras marked seen
  and summarised), and classifies with the same evidence rules as the
  app: swap-like sell only with token-out + asset-in evidence,
  transfer-out explicitly **not a confirmed sale**, liquidity-ish
  removal, dormant revival after >30 days. Latency is labelled
  everywhere as **checks about every 2 minutes**, never instant.
- **Telegram pairing, anti-abuse:** `/start` or `/pair` in a private chat
  with the bot returns a 6-digit single-use code (15-minute expiry,
  stored hashed in KV). The app registers up to 10 watchlist wallets
  against that code and baselines each wallet's latest signature so old
  transactions never alert. Status/unregister also require a fresh code
  (no enumeration by chat id); `/status` and `/stop` work in the bot.
  Webhook secret header is verified when `TELEGRAM_WEBHOOK_SECRET` is
  set. Max 3 Telegram messages per chat per cycle, extras summarised;
  every message carries the Solscan evidence link and a
  not-financial-advice line. Same wallet watched by several chats is
  polled once per cycle; KV is written only when seen-state changes.
- **App panel:** Watchlist → "24/7 Telegram alerts" with setup steps,
  labelled pairing-code input, register/status/unregister wired to
  `/watch/*` API routes, and a health check on panel open. Bot:
  `@Solwatch_alert_bot` (created by Divine via BotFather 23 Dec 2026;
  username constant in app.js). Until health reports configured the
  panel shows an honest not-configured state. Live Watch while-open
  mode is unchanged; the panel explains the difference in one line.
- **Go-live done 23 Dec 2026 (see `proxy/PROXY.md`):** KV namespace
  `solwatch-kv` created, bot `@Solwatch_alert_bot` created, Divine
  pasted both secrets into Cloudflare himself, `POST
  /watch/setup-webhook` self-registered the webhook from env secrets
  (token never left Cloudflare), health `configured:true`, pairing +
  register + `/status` verified with 1 wallet. Remaining proof: first
  movement alert when a registered wallet transacts; monitor Helius
  credit burn over the first day.
- Housekeeping: service-worker shell cache v14, version label v2.2.
  Tests: `node scripts/test-phase8.mjs` (47 checks: pairing
  issue/consume/expiry/single-use, register validation/caps/baseline,
  status/unregister auth, cron detection/dedupe/caps/revival, alert
  formatting incl. transfer-not-sale, health states, webhook secret,
  proxy allowlist unchanged — all with mocked KV/Helius/Telegram).
  Full suite 287/287.

## Phase 7 additions (23 Dec 2026 — dev history + launchpad truth, v2.1)

Still **3 live, 9 partial, 0 planned** — this phase deepens four partial
modules with bounded, labelled evidence rather than relabelling them:

- **#1 Dev launch history:** module #1 (and a button on every wallet scan)
  runs Helius DAS `getAssetsByCreator` + `getAssetsByAuthority` through
  the SOLWATCH proxy — the proxy allowlist gained exactly those two
  read-only DAS methods, same origin/rate-limit/body protections, no
  owner/search enumeration exposed (see `proxy/PROXY.md`). Latest 20
  assets per lookup, merged/deduped, fungible launches DexScreener-
  checked in one batch call and classified **still trading** (≥$10k
  deepest-pool liquidity) / **illiquid** / **no pair found** with
  liquidity, price, pair count, oldest-pool age and evidence links.
  "No pair found" is never called a rug. The history folds into the
  reputation caution score as a max-20 factor **only with ≥3 checked
  launches** (smaller samples score 0 and say why — one dead coin must
  not brand a wallet). Sample bounds are stated on screen: older
  launches and assets not listing the wallet as creator/authority may
  not appear. If DAS is unavailable (e.g. Worker not yet redeployed),
  a bounded fallback parses the latest 20 of 100 listed signatures for
  `initializeMint` instructions naming the wallet — and labels itself.
  Live check 23 Dec: the deployed proxy still returned 403
  "Method not allowed" for DAS before this allowlist change, so DAS
  goes live only when the Worker redeploys from the repo; the fallback
  covers the gap honestly.
- **#8 Launchpad graduation truth:** staging now combines RugCheck
  launchpad/deploy fields, DexScreener pool types, **GeckoTerminal
  token pools** (public API, verified live 23 Dec: 20 pools each for
  BONK/POPCAT with dex, reserve USD and pool creation time) and one
  Pump.fun API attempt for pump-evidenced tokens. Pump.fun refused
  (404 on v3, 530 on the old host — tested 23 Dec incl. a known pump
  mint), so **bonding-curve % shows only if Pump.fun itself returns a
  progress number**; otherwise it reads UNKNOWN, never estimated from
  reserves. PumpSwap pools count as graduated AMM. Cards show pool
  counts per source (pages overlap — not a union), deepest
  GeckoTerminal reserve, oldest pool age, multi-pool flag.
- **#2 Early-buyer sniper window (young tokens only):** the bundle
  module now analyses earliest buyers **only inside strict bounds** —
  first transaction reached by paging, ≤300 total mint signatures,
  first tx ≤14d old, earliest 20 transactions parsed. Buy evidence is
  signer-only (mint balance up while SOL/other token fell), which keeps
  pool vaults out of the buyer set. Output: buyer count, top-1/top-5
  share of early buy amount, max buys in one slot, 60s clustering,
  still-top-holder overlap, per-buyer evidence + Watch buttons.
  Old/busy tokens are refused with the bound stated — never
  extrapolated. Pattern only; no bundler named.
- **#12 Scoreboard auto-outcomes:** Live Watch token alerts now record
  price/risk/liquidity at alert time. The scoreboard judges each alert
  against later on-device scans: **caught** (later risk ≥60, price
  ≤−30%, or liquidity ≤−50%), **possible false alarm** (later risk <40
  without collapse — kept on the board), or **unresolved** (incl.
  still-elevated — never counted as a win), with lead times.
- Housekeeping: service-worker shell cache v11, version label v2.1.
  Tests: `node scripts/test-phase7.mjs` (50 checks: DAS parsing/merge,
  outcome classification, reputation factor, fallback extraction,
  GeckoTerminal pool parsing, launchpad staging incl. PumpSwap and
  curve-% honesty, early-buyer bounds/concentration/pool-vault
  exclusion, scoreboard judging, proxy allowlist). Full suite 240/240.

## Phase 6 additions (23 Dec 2026 — live watch, v2.0)

Still **3 live, 9 partial, 0 planned** — Live Watch is a core feature on top
of the 12 modules, not a relabel:

- **Live Watch (Watchlist + Alerts tabs):** a toggle (60s / **120s default** /
  5min) that, **while the app stays open**, sequentially re-checks watchlist
  wallets for new signatures — classified with the same evidence rules, so
  swap-like sells, transfers out (never called sales), liquidity-ish removals
  and dormant-wallet revivals alert with Solscan evidence — and re-scores
  watchlist tokens, alerting on crossing into High/Critical or a 15+ point
  jump. Events **dedupe by transaction signature** (persisted), the first
  check of each wallet only **baselines** existing activity so old
  transactions never alert, cycles are sequential with small gaps
  (rate-limit aware, max 4 new tx classified per wallet per cycle), scan
  errors are shown and retried next cycle, hidden tabs **pause** cycles, and
  browser Notifications fire only if permission was granted from the toggle
  tap (never prompted on load; max 3 notifications per cycle, all alerts in
  the feed). Countdown + last-check time are always shown. **Honest limit:
  this is not a 24/7 server** — closing the tab stops it; server webhooks /
  Telegram push remain future work (Telegram needs Divine's bot).
- **Analyst deepening (#10, still rule-based, not an LLM):** "compare
  <mintA> vs <mintB>" (or the compare box) scans both and shows side-by-side
  factor rows with UNKNOWN never filled; "what changed?" diffs holder
  snapshots plus risk/liquidity/holder/insider deltas vs your last full scan
  (honest baseline if none); "who are the insiders / biggest holders?"
  answers from RugCheck top holders + the insider graph. Quick-question chips
  included. Unknown questions get an honest list of what it can answer.
- **Shareable risk report card:** every token scan can download a 1080×1600
  PNG card (canvas-rendered: token, observed-risk score/category/confidence,
  liquidity, concentration, holders, insiders, lock status, authorities, top
  risk factors with evidence, date, disclaimer) plus a copy-text version.
  Real scan numbers only — missing fields read **UNKNOWN**. Evidence summary,
  not financial advice; a transfer is not a sale.
- **Common-funder check (#3):** for fresh top holders, a bounded
  earliest-transaction lookup (max 4 owners, 1 tx fetch each, sequential, 1h
  cache) finds a funder candidate — SOL transfer source (strongest), account
  creator, or fee payer (weakest, labelled) — and groups 2+ fresh holders
  sharing one, with combined %. Shared funding is a **pattern, not proof** of
  one operator (exchanges/launchpads/relayers fund many wallets); unreachable
  funders read UNKNOWN.
- Housekeeping: service-worker shell cache v9, version label v2.0. Tests:
  `node scripts/test-phase6.mjs` (46 checks: scheduler decisions, signature
  dedupe, live events, analyst intent/compare/changed/insiders, report-card
  UNKNOWN handling, funder grouping). Full suite 187/187 at v2.0.

## Phase 5 additions (23 Dec 2026 — evidence depth, v1.9)

Still **3 live, 9 partial, 0 planned** — this phase deepens evidence inside
three partial modules rather than relabelling them:

- **#2 Insider graph (visual, tappable):** token scans and the bundle module
  now draw a node/edge graph from data already fetched — RugCheck top-12
  holders (holds % edges, insider-flagged in red), the RugCheck creator field,
  and creator candidates — plus red co-membership edges where RugCheck
  `insiderNetworks` parse. That field's shape is undocumented and is `null`
  on many tokens (verified live on BONK); parsing is defensive and an
  unrecognised shape is labelled **UNKNOWN edges**, never guessed. Tap any
  wallet node to watch it in Wallet watch or open Solscan evidence. No
  bundler is named; a graph flag is a pattern, not proof of identity/collusion.
  Full same-funder bundle reconstruction still needs indexed funding tracing.
- **#6 True holder-churn snapshots:** every token scan and holder-churn run
  saves a per-mint top-20 holder snapshot on-device (owner, share %,
  insider flag, timestamp; last 5 per mint, max 30 mints). First scan
  honestly saves a **baseline**; later scans show entered/left top-list
  holders and share changes (pp) with snapshot times, watch buttons and
  Solscan links. Leaving the top list can mean still holding below the
  cutoff — never presented as a full exit or a sale. Snapshots are
  on-device only; server/Meko-shared snapshots wait on the datapack above.
- **#9 Dump replay price context:** the replay module fetches GeckoTerminal
  public hourly OHLCV (no key, last 48 candles) for the deepest DexScreener
  pool — verified live 23 Dec 2026 (HTTP 200, 48 real BONK candles) — and
  aligns each evidence event to the latest candle close **at-or-before** it
  (no look-ahead). Events outside the candle window show price **UNKNOWN**;
  if GeckoTerminal is unavailable/rate-limited, the timeline is kept with an
  honest fallback label and no invented prices. Still a reconstruction,
  not a point-in-time backtest.
- Housekeeping: service-worker shell cache v8, version label v1.9,
  `.gitignore` present (secrets/env/keystores/wrangler state excluded).
  Tests: `node scripts/test-phase5.mjs` (26 checks: graph building incl.
  null/unrecognised networks, snapshot diff, OHLCV parse/align). Full suite
  141/141 at v1.9.

## Phase 4 additions (23 Dec 2026 — all 12 modules run live, v1.8)

Every roadmap module detail screen now **runs live immediately** (editable
input, re-runnable), ported from the Muse Space build: **3 live, 9 partial,
0 planned**. New data source: RugCheck public API (lockers, insider graph,
holder count, creator, launchpad) alongside DexScreener, Solana RPC via the
Helius proxy, BSC RPC and on-device alerts/memory.

- **#4 Smart-money overlap (partial):** your watched wallets vs top
  holders/creator + classified recent buys/sells of the mint. User list is
  never labelled proven smart money.
- **#5 LP lock countdown (live):** RugCheck lockers — locked USD/share, next
  dated unlock + countdown, <7d alert. No-date records labelled, no invented dates.
- **#8 Launchpad graduation (partial):** evidence-based stage; no curve %
  invented (Pump.fun API refuses public requests).
- **#9 Dump replay (partial):** timestamped evidence reconstruction, explicitly
  not a point-in-time backtest.
- **#10 AI Analyst (partial, rule-based):** answers only from receipt-linked
  evidence lines; not an LLM, missing evidence said plainly.
- **#12 Lead-time scoreboard (partial):** on-device alerts judged vs later
  scans; false alarms kept, unresolved never counted as wins.
- Upgrades: #2 RugCheck insider graph, #6 true holder-count snapshot delta,
  #1/#3/#7/#11 runners on their detail screens. Token scans include lock,
  insider, launchpad and holder panels; alerts carry mint subject.

## Phase 3 additions (23 Dec 2026 — detection partials, real data only)

- **Fresh-wallet cluster check (#3, partial):** every token scan owner-resolves a
  bounded sample of the top-6 largest token accounts (`getMultipleAccounts`), then
  pages each distinct owner's signatures (max 2×1000, cached 1h) for its earliest
  reachable activity. Wallets ≤14 days old count as fresh; ages that paging could
  not reach are lower bounds (labelled ≥) and never count as fresh. Alarm:
  ≥3 fresh holding ≥10% of supply, or ≥2 fresh holding ≥20%. **Sample-limited**
  and labelled as such — pool vaults/program accounts can appear in the sample,
  and holders outside it are not checked. Full top-50–100 ages need Helius.
- **Bundle/sniper heuristic (#2, partial):** same-slot / near-slot burst analysis
  over the earliest reachable mint signatures, run **only** when the window covers
  the launch (first tx reached, or window starts at/before pool creation). Shows
  max tx in one slot, tx within 5 slots / 10s / 60s, failed share. Heuristic only:
  signatures do not identify wallets or funding sources, so no bundler is named and
  no bundle share is claimed. Busy/old tokens whose launch window cannot be paged
  to say so plainly instead of running mid-life activity as a launch signal.
- **Liquidity panel deepening (#5, partial):** deepest + total pool liquidity,
  liquidity/market-cap ratio, pool age, 24h buys-vs-sells imbalance, volume
  turnover, and a top-5 pairs table from DexScreener. **LP lock status is honestly
  UNKNOWN** — DexScreener does not prove locks and no unlock date is invented.
  The countdown still needs protocol-specific lock decoders.
- Roadmap modules #2, #3 and #5 are now **partial** (tappable detail screens jump
  to Scan); alerts fire on a flagged fresh cluster, a strong launch burst, and
  liquidity under 1% of market cap. Tests: `node scripts/test-phase3.mjs` (23 checks).

## Data sources (all free, no keys)

| Source | Used for |
|---|---|
| Solana mainnet-beta public RPC | mint account, supply, largest holders, balances, signatures, parsed transactions, token accounts |
| BSC public RPC (bsc-dataseed) | cross-chain BNB balance + outgoing tx count |
| DexScreener public API | token name/symbol, price, liquidity, pairs, 24h buys/sells, pool age |
| CoinGecko public API | 30-token market board + sparklines |
| RugCheck public API | LP lockers, top holders + insider flags/networks, holder count, creator, launchpad |
| GeckoTerminal public API | deepest-pool hourly OHLCV candles for dump-replay price context (no key) |

RPC requests are queued sequentially with exponential backoff on HTTP 429/5xx and cached
60s, because the public endpoint rate-limits heavy calls.

## Phase 2 Helius wiring status (23 Dec 2026)

- Helius free account created (1M credits/month, $0, no card) and the API key is connected
  server-side in Muse as the `custom.helius` credential. Verified live 23 Dec 2026:
  `getHealth` = ok, `getSlot` returned a live slot, and `getTokenLargestAccounts` for BONK
  returned 20 accounts — the call that was HTTP 429-blocked on the public RPC now works.
- The browser app must **never embed the Helius key** in client code. Wiring Helius into the
  deployed SOLWATCH requires a small server-side proxy that holds the key and forwards
  allowlisted RPC methods. Until that proxy exists, the static app keeps using the public
  RPC with labelled fallbacks, and Helius is used server-side through Muse's connector
  helper (`~/workspace/custom-connectors/custom.helius/bin/helius_rpc.py`).

## Known limitations (honest)

- `getTokenLargestAccounts` is aggressively rate-limited on the public RPC from shared IPs;
  when it fails, concentration shows as unavailable and risk confidence drops to Medium/Low.
  The connected Helius key removes this server-side; the browser app needs the proxy above
  before it can use Helius directly.
- Holder concentration uses token accounts and includes pool vaults — an upper bound,
  labelled as such. Phase 3 owner-resolves a top-6 sample for the fresh-cluster check;
  full owner resolution + vault exclusion still needs Helius.
- Swap classification is balance-delta + instruction/program evidence, not full protocol
  decoding; multi-hop routes can still misread and liquidity is labelled "liquidity-ish".
  Protocol-specific decoders (exact pool/LP attribution) are Phase 3.
- Creator discovery is a candidate attempt (authorities + bounded signature paging), not
  proven attribution; busy/old tokens need Helius indexed history to reach creation.
- Phase 6 Live Watch re-checks the watchlist only while the app stays open
  (hidden tab pauses cycles). Phase 8 backend Telegram alerts are built
  (Worker cron polling about every 2 minutes) but **not live** until KV +
  bot token + webhook setup verifies with a real test message; the app
  panel shows configured/not-configured honestly until then. Polling
  latency means alerts can lag a move by up to ~2 minutes plus RPC time,
  and a wallet bursting >8 signatures between checks can roll older
  unseen transactions out of the poll window (extras beyond the classify
  cap are counted in a summary message, never silently claimed checked).
- Holder-churn snapshots and the alert scoreboard are on-device only; Meko shared
  memory is wired via proxy but its datapack provisioning is stuck (see above), so
  nothing is claimed shared across devices yet.
- Insider-graph network edges depend on RugCheck's undocumented `insiderNetworks`
  shape; unrecognised shapes show UNKNOWN rather than guessed edges.
- Dump-replay price context covers the last 48 hourly candles of the deepest pool
  only; older events show price UNKNOWN. Historical point-in-time backtesting
  still needs indexed history (Helius).

## Phased roadmap to the full spec

1. **v1 (this build):** token scanner, wallet watch + classification, risk engine, alerts,
   shared-memory agents, 30-token board, watchlist, report export.
2. **Wallet intelligence (in progress):** creator/dev discovery attempt shipped (candidates +
   confidence); next Helius proxy + indexed creation history, owner-resolved holders with
   pool-vault exclusion, insider wallet relationship graph with supporting signatures.
3. **Detection engine:** protocol-specific decoders (Raydium, Pump.fun, Jupiter routes),
   confirmed-sell detection with % of holdings, coordinated-selling windows, liquidity
   withdrawal detection, calibrated risk weights.
4. **Live monitoring:** Phase 6 shipped while-open Live Watch (sequential
   re-checks, signature dedupe, browser notifications with permission).
   Phase 8 built the 24/7 backend (Worker cron polling about every
   2 minutes + Telegram evidence alerts, pairing-code registration);
   it goes live only after KV/bot/webhook setup verifies end to end.
   Later if scale demands: Helius webhooks/streaming instead of polling,
   user alert thresholds.
5. **Reports & backtesting:** shareable read-only report links, PDF export, historical
   investigation replay with no look-ahead bias, precision/recall/lead-time measurement.
6. **Production:** auth, rate limiting, audit logs, monitoring, deployment hardening.

## Run it

Static site — no build step.

```bash
cd solwatch
python3 -m http.server 8000
# open http://localhost:8000
```

## Verify live data paths

```bash
node --check app.js
node scripts/test-v15.mjs # 23 unit tests: BSC validation/wei, churn, reputation, exposure
node scripts/test-phase2.mjs # 26 unit tests: classification, creator candidates, coordination
node scripts/test-phase3.mjs # 23 unit tests: fresh cluster, bundle heuristic, liquidity panel
node scripts/test-roadmap.mjs # 17 checks: 12 tappable modules, honest statuses
node scripts/test-modules.mjs # 17 checks: Phase 4 module logic
node scripts/test-meko.mjs # 9 checks: Meko proxy tool-call/result parsing
node scripts/test-phase5.mjs # 26 checks: insider graph, holder snapshots, OHLCV align
node scripts/test-phase6.mjs # 49 checks: live watch, analyst compare/changed, report card, funder
node scripts/test-phase7.mjs # 50 checks: DAS launch history, launchpad truth, early buyers, scoreboard
node scripts/test-phase8.mjs # 45 checks: telegram pairing, cron poll, classification honesty (mocked KV/Helius/Telegram)
node scripts/verify.mjs   # BONK / POPCAT / WIF mints, wallet RPC shapes, CoinGecko 30
```

Verified 23 Dec 2026 from the build machine: BONK mint/freeze authority both `null`,
decimals 5, supply 87,994,247,218,797.63, DexScreener 30 pairs, deepest Orca pool
≈ $202K liquidity at $0.0000019. POPCAT authorities `null`, decimals 9,
supply 979,929,731.25, deepest Raydium pool ≈ $1.91M. WIF mint returned
`value: null` (not found) on mainnet-beta at verification time and is reported as such.
CoinGecko returned all 30 board tokens. `getTokenLargestAccounts` returned HTTP 429
from the build machine's shared IP — handled in-app as labelled unavailability.

## Structure

```
solwatch/
├── index.html          # dashboard: scanner, wallet watch, alerts, agents, watchlist, market
├── styles.css          # premium dark institutional theme, responsive
├── app.js              # RPC client, scanner, classifier, risk engine, agents, market
├── scripts/verify.mjs  # live data-path verification
├── scripts/test-v15.mjs # v1.5 pure-logic unit tests
├── scripts/test-phase2.mjs # Phase 2 pure-logic unit tests
├── scripts/test-phase3.mjs # Phase 3 pure-logic unit tests
├── scripts/test-roadmap.mjs # roadmap detail/status checks
├── scripts/test-modules.mjs # Phase 4 module logic tests
├── scripts/test-meko.mjs # Meko proxy parsing tests
├── scripts/test-phase5.mjs # Phase 5 graph/snapshot/OHLCV tests
├── scripts/test-phase6.mjs # Phase 6 live-watch/analyst/report-card/funder tests
├── ROADMAP.md          # all 12 approved modules, phased honestly
├── README.md
└── SUBMISSION.md
```

## App navigation (23 Dec 2026 redesign)

SOLWATCH is a differentiated app, not one long scroll: six hash-routed
sections — `#home` (overview, exposure guard, top alerts), `#market`
(30-token board), `#scan` (token scanner + report), `#wallet` (dev wallet
watch + BSC + reputation), `#watchlist`, `#alerts` (alerts feed,
shared-memory agents, 12-module roadmap). Desktop gets a sidebar, mobile a
bottom tab bar with an alerts badge; clicking a tab shows only that
interface. Cross-links (watchlist re-scan, exposure scan, top-holding
investigation) jump to the correct tab. PWA manifest/service worker/install
prompt unchanged (shell cache at v9 as of v2.0).
