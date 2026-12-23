# SOLWATCH — Submission Draft

## Title
SOLWATCH — Solana Developer & Insider Early-Warning Intelligence

## Tagline
Evidence before exits: shared-memory agents that remember every dev-wallet scan — and only call a swap confirmed when the indexer proves it.

## Current state (23 Dec 2026, v2.3)
Live at https://solwatch.pages.dev · repo https://github.com/Rivboy/solwatch ·
commit: parent fills after push (placeholder — do not submit with this line) ·
tests 331/331 · SonarCloud gate passed at v2.2 (re-verify after v2.3 push) ·
modules 3 live / 9 partial / 0 planned · Telegram backend live,
registration verified, first movement alert pending · Meko datapack
stuck provider-side, local-cache only, never claimed live.

## One-liner
Paste any Solana token mint or dev wallet: SOLWATCH investigates mint/freeze authority,
holder concentration, liquidity and wallet behaviour, classifies recent transactions from
parsed balance evidence (transfer ≠ sale), and scores observed risk transparently —
while Watcher, Risk and Memory agents share notes across scans.

## Description (paste-ready)
Most Solana dashboards show price, volume and liquidity. SOLWATCH watches the people and
wallets behind those numbers.

Memecoin traders lose money to developer exits they only learn about after the fact.
SOLWATCH is an early-warning intelligence platform built around one discipline: evidence.
Paste a token mint and it reads the mint account (mint/freeze authority), supply, largest
holders and concentration, deepest-pool liquidity and 24h buy/sell pressure, then produces
a transparent 0–100 observed-risk score where every factor shows its evidence and every
metric links to Solscan. Paste a dev or insider wallet and it tracks balance, holdings and
activity, flags a dormant wallet waking up after 30+ days of silence, and classifies recent
transactions with evidence grades: **Confirmed swap** only when the Helius indexer types a
transaction SWAP with the wallet's legs (sold/bought/swapped amounts + DEX source);
balance-delta evidence alone stays **swap-like (inferred)**. A transfer is never
mislabelled a sale in either grade.

Three agents — Watcher, Risk and Memory — write into one shared memory after every scan.
Memory recalls the previous scan of the same address and flags what changed: risk jumps,
concentration moves, a quiet dev suddenly active. A live 30-token market board (BTC, ETH,
SOL, DOGE, TRX and the rest) puts every wallet signal in market context, and its breadth
is written into shared memory too.

SOLWATCH v1 runs entirely on free public data — Solana mainnet-beta RPC, DexScreener and
CoinGecko — with no fake data: rate-limited sources are labelled unavailable and confidence
drops instead of numbers being invented. The roadmap adds Helius streaming, insider wallet
graph discovery, Telegram alerts and historical backtesting.

## What's built (v1, live)
- Token scanner: authority, supply, decimals, largest holders, concentration % + HHI,
  liquidity/price/sell pressure, recent mint activity, risk score with factor evidence
- Wallet watch: balance, holdings (SPL + Token-2022), activity score, revival detection,
  parsed-transaction classification with evidence
- Alerts feed from real findings (Critical/Warning/Info), deduplicated, evidence-linked
- Shared-memory agents (Watcher/Risk/Memory) with cross-scan change detection
- 30-token live market board with sparklines, breadth, labelled cache fallback
- Watchlist, investigation JSON export, copyable summaries
- Premium dark institutional UI, responsive, loading/error/empty states

## v1.5 (23 Dec 2026)
- Cross-chain dev watch: optional BSC address, live BNB balance + outgoing tx count
  from public BSC RPC, BscScan evidence (identity link user-asserted, labelled)
- Holder-churn activity proxy on token scans (mint-signature pace, labelled not holder change)
- Exposure guard: watchlist tokens ranked by last risk score, unscanned = unknown
- Dev-reputation heuristic panel (observed behaviour, explicitly not launch history)
- ROADMAP.md: all 12 approved sophisticated modules phased with data sources/feasibility

## v1.8–v1.9 (23 Dec 2026 — all 12 modules run live; evidence depth)
- All 12 roadmap modules run live on their detail screens: **3 live, 9 partial,
  0 planned** — partial limits stated in-app, no dead clicks
- LP lock countdown (RugCheck lockers, no invented unlock dates), smart-money
  overlap vs your own watchlist (never labelled proven), launchpad graduation
  stage (no invented curve %), rule-based receipts analyst (not an LLM),
  on-device alert lead-time scoreboard (false alarms kept)
- v1.9: tappable insider graph (holders/creator/candidates + parsed insider
  networks; unrecognised shape = UNKNOWN), true top-holder snapshot churn
  (baseline first, entered/left/share diffs), dump-replay price context from
  GeckoTerminal hourly candles aligned with no look-ahead

## v2.0 (23 Dec 2026 — Live Watch, analyst deepening, report card)
- **Live Watch:** toggle in Watchlist (60s/120s/5min) sequentially re-checks
  watchlist wallets + tokens **while the app stays open** — new swap-like
  sells, transfers out (never called sales), liquidity-ish removals and
  dormant-wallet revivals alert with Solscan evidence, deduped by transaction
  signature; token risk crossing into High/Critical or jumping 15+ also
  alerts. First check baselines old activity, hidden tabs pause, errors are
  shown and retried, browser notifications only with permission granted from
  the toggle tap. **Honest limit: not a 24/7 server** — closing the tab stops
  it; server webhooks/Telegram remain future work.
- Analyst (rule-based, not an LLM) now answers compare A vs B (side-by-side,
  UNKNOWN never filled), what changed (snapshot diff + deltas vs last scan),
  and insiders/biggest holders; unknown questions get a capability list.
- Shareable PNG risk report card + copy-text from every token scan (real
  numbers only, UNKNOWN for missing fields, not-financial-advice disclaimer).
- Bounded common-funder check for fresh top holders (max 4 owners, 1
  earliest-tx fetch each): shared funder candidate grouped with combined % —
  pattern, not proof of one operator.
- Module statuses unchanged: **3 live, 9 partial, 0 planned**. Tests 187/187.

## v2.1 (23 Dec 2026 — dev history + launchpad truth)
- **Dev launch history (#1):** Helius DAS creator/authority lookups through
  the SOLWATCH proxy (allowlist gained exactly those two read-only methods),
  latest 20 assets per lookup, fungible launches classified still trading /
  illiquid / no pair found from DexScreener batch data — "no pair found" is
  never called a rug. Folds into the caution score only with ≥3 checked
  launches; bounded parsed-transaction fallback labelled if DAS is down.
- **Launchpad truth (#8):** RugCheck + DexScreener + GeckoTerminal token
  pools + Pump.fun API attempt; bonding-curve % only if Pump.fun reports it
  (it refused 404/530 when tested), otherwise UNKNOWN. PumpSwap = graduated.
- **Early-buyer window (#2):** young tokens inside strict bounds only
  (first tx reached, ≤300 signatures, ≤14d old, earliest 20 txs parsed);
  signer buy evidence, concentration/clustering, old/busy refused honestly.
- **Scoreboard auto-outcomes (#12):** Live Watch alerts record price/risk/
  liquidity; judged caught / possible false alarm (kept) / unresolved
  (never a win) against later scans.
- Module statuses unchanged: **3 live, 9 partial, 0 planned**. Tests 240/240.

## v2.2 (23 Dec 2026 — 24/7 backend alerts, live + registration verified)
- **Backend polling alerts:** Cloudflare Worker cron checks registered
  wallets about every 2 minutes via Helius (signature compare against
  KV last-seen, parsed-tx classification with the same evidence rules:
  swap-like sell only with token-out + asset-in, transfer-out never a
  confirmed sale, liquidity-ish removal, dormant revival >30d) and
  sends Telegram evidence alerts with Solscan links, max 3 messages per
  chat per cycle with extras summarised. Latency is stated as about
  every 2 minutes everywhere — never instant, not webhooks.
- **Pairing:** bot `/start` issues a single-use 6-digit code (15-min
  expiry, stored hashed); the app registers up to 10 watchlist wallets
  and baselines old activity so history never alerts. Status/unregister
  require a fresh code; `/status` and `/stop` work in the bot.
- **Honest status:** live and configured 23 Dec 2026 (KV + bot +
  secrets pasted by Divine + webhook self-registered + health
  configured:true + pairing/register/`/status` verified with 1 quiet
  wallet). First movement alert pending that wallet transacting.
  Module statuses unchanged: **3 live, 9 partial, 0 planned**.
  Tests at v2.2: 287/287.

## v2.3 (23 Dec 2026 — Phase 9 indexed swap decoding + finish pack)
- **Evidence-graded classification:** Helius Enhanced Transactions via
  proxy `POST /enhanced-tx` (origin allowlist, rate limit, 16 KB body,
  max 10 validated 64-byte signatures/batch, server-side key only,
  sanitized upstream errors). Official cost 100 credits/request, so the
  app batches (wallet scan 6, Live Watch one batch/cycle) and caches
  trimmed parses per signature on-device (cap 200); backend batches per
  wallet with a 4-batch/cycle cap and inferred fallback on any failure.
- **Labels:** Confirmed swap — sold/bought/swapped X for Y via SOURCE and
  Liquidity removed/added (indexed) only with indexer type + wallet
  legs; otherwise swap-like / liquidity-ish (inferred). Transfer ≠ sale
  in both grades. Wallet UI, Live Watch, Telegram titles, coordinated
  check, smart-money counts, dump replay and analyst swap answers all
  split confirmed vs inferred.
- **Honest limits:** Enhanced Transactions is Helius legacy/maintenance
  (successor Parsed Events, 10 credits/request; classifier normalises
  that envelope too). `/enhanced-tx` live verification with a real
  public signature happens after deploy; pre-deploy proof is
  docs-shaped fixtures. First Telegram movement alert still pending a
  registered wallet transacting. Module statuses unchanged:
  **3 live, 9 partial, 0 planned**. Tests 331/331.

## Honest limitations
- Public RPC rate-limits largest-holder calls from some IPs → labelled unavailability,
  reduced confidence (Helius in Phase 2 fixes this)
- Concentration includes pool vaults (upper bound, labelled)
- Classification is evidence-graded: indexer-confirmed only where
  Helius types the tx with wallet legs; everything else is inferred
  balance-delta evidence and labelled swap-like/liquidity-ish
- Live Watch alerts only while the app stays open; Phase 8 backend
  Telegram alerts are live (cron polling about every 2 minutes,
  registration verified, first movement alert pending) — polling
  latency and the 8-signature poll window are stated limits
- Holder snapshots/scoreboard are on-device; Meko shared memory is wired via
  proxy but its datapack provisioning was stuck at 23 Dec 2026 12:23 WAT
  (feedback sent) — local-cache only until verified live, never claimed early
- Insider-network edges depend on RugCheck's undocumented shape (UNKNOWN if
  unrecognised); replay prices cover last 48 hourly candles, older = UNKNOWN
- Launch history is a bounded DAS sample (latest 20 assets per creator/
  authority lookup; older/other-wallet launches may not appear) and needs
  the proxy Worker redeployed with the DAS allowlist — until then the app
  labels DAS unavailable and runs the bounded parsed-tx fallback
- Early-buyer analysis refuses old/busy tokens by design; launchpad curve %
  stays UNKNOWN while Pump.fun's API refuses requests

## Demo script (<3 min — primary cut)
Record on phone, portrait, real live data. Voiceover throughout + music, verify audio before sending.
1. (0:00–0:15) Hook, Home tab: "Traders don't lose to price. They lose to the dev wallet
   they weren't watching. This is SOLWATCH."
2. (0:15–0:55) Scan tab: paste BONK mint live. Authorities revoked, supply, liquidity,
   risk score — tap a factor, show its evidence and Solscan link. "Every number traceable."
3. (0:55–1:35) Wallet tab: scan a watched dev wallet (generic example). Balance, activity, reputation panel,
   classified transactions — point at a transfer labelled NOT a sale. "We never fake a sell."
4. (1:35–2:10) Alerts tab: revival/coordinated alerts + Watcher/Risk/Memory agents.
   Re-scan same wallet; Memory reports what changed since last scan.
5. (2:10–2:40) Market tab breadth + Watchlist exposure guard, riskiest first.
6. (2:40–3:00) Close: installable PWA icon on home screen, roadmap (Helius proxy,
   insider graph, Telegram). "Evidence before exits."

## Demo script (<5 min — extended cut, only if the event allows)
1. (0:00) Hook: "Traders don't lose to price. They lose to the dev wallet they weren't watching."
2. (0:20) Scan BONK live: authorities revoked, supply, liquidity, risk factors with evidence.
3. (1:20) Scan a riskier/newer mint: authority warnings, concentration, alerts firing.
4. (2:20) Wallet watch: paste a dev wallet, show activity score, revival flag,
   and a classified transaction — transfer vs swap-like, with Solscan evidence.
5. (3:20) Shared memory: re-scan the same address; Memory agent reports what changed.
6. (4:00) Market board breadth + watchlist. Close: roadmap — Helius, insider graph,
   Telegram, backtesting. "Evidence before exits."

## Submission checklist
- [ ] Public GitHub repo (README included)
- [ ] Live demo URL (Cloudflare Pages — see HOSTING.md; repo on GitHub for judges)
- [ ] Helius proxy deployed (proxy/PROXY.md) or public-RPC fallback labelled in demo
- [ ] Demo video <3 min (script above), voiceover + music verified
- [x] ContextCon: HackerEarth registration done (solo); Meko account + proxy wiring done
- [ ] Meko datapack provisioning (stuck 23 Dec 2026, feedback sent) → fresh key into
  Cloudflare secret → verify datapack_list/memory_add/memory_search before claiming Meko live
- [x] Phase 8 backend live 23 Dec 2026: KV + @Solwatch_alert_bot +
  secrets pasted by Divine + webhook self-registered + health
  configured:true + pairing/register/`/status` verified (1 wallet).
  First movement alert pending a registered wallet transacting;
  checks about every 2 minutes, never claimed instant.
- [ ] Screenshots: token report, wallet classification, agents panel, market board
- [ ] Final go-ahead from Divine before submitting anywhere

## Target hackathons (verify live rules/eligibility before each)
- ContextCon: Remember Everything — shared-memory agents angle (Meko wiring required)
- Cloud9 x JetBrains — only if a fitting category/tool requirement is met honestly
- Crypto/Solana bounties on Superteam Earn — wallet-monitoring/signal direction
- (Add per-event tailoring; never submit the same text blindly.)
