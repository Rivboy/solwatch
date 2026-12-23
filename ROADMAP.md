# SOLWATCH Roadmap — 12 sophisticated modules

Approved by Divine, 23 Dec 2026: **add all 12**, phased honestly, quality over speed.
Rule for every module: real data only, evidence linked, inference labelled as inference.
A score is never a probability, a transfer is never a sale, and unavailable data is
shown as unavailable — never filled with invented numbers.

Phases: **v1.5** = shipped on free public data · **Phase 2** = Helius proxy +
indexed history · **Phase 3** = detection partials · **Phase 4 (23 Dec, v1.8)** =
all 12 modules run live on their detail screens (RugCheck + DexScreener + RPC +
on-device memory): 3 live, 9 partial, 0 planned · **Phase 5 (23 Dec, v1.9)** =
evidence depth shipped (visual insider graph, true holder snapshots, replay
price context; statuses unchanged 3/9/0) · **Phase 6 (23 Dec, v2.0)** =
Live Watch while the app stays open (sequential watchlist re-checks,
signature dedupe, browser notifications with permission — explicitly not a
24/7 server), Analyst compare/what-changed/insiders, shareable PNG risk
report card, bounded common-funder check; statuses unchanged 3/9/0 ·
**Phase 7 (23 Dec, v2.1)** = dev launch history (DAS creator/authority
via proxy + DexScreener outcomes, bounded fallback), launchpad truth
(GeckoTerminal token pools + Pump.fun attempt, curve % only if the pad
reports it), early-buyer sniper window for young tokens inside strict
bounds, scoreboard auto-outcomes from Live Watch alert-time price/risk;
statuses unchanged 3/9/0 · **Phase 8 (23 Dec, v2.2)** = 24/7 backend
alerts **live + registration verified**: Worker cron polling about
every 2 minutes (not webhooks, never "instant"), KV last-seen dedupe,
Telegram pairing-code registration (single-use 6-digit codes, max 10
wallets/chat), first movement alert pending a registered wallet
transacting · **Phase 9 (23 Dec, v2.3)** = indexed swap decoding:
Helius Enhanced Transactions via proxy `/enhanced-tx`, evidence-graded
labels (indexer-confirmed Confirmed swap / Liquidity removed (indexed)
vs inferred swap-like / liquidity-ish) across wallet scans, Live
Watch, Telegram backend, coordinated/smart-money/dump-replay/analyst;
batched + per-signature cached because Enhanced costs 100
credits/request; statuses unchanged 3/9/0.
Remaining: Parsed Events migration (10 credits/request successor) when
credit burn demands, server streaming/webhooks if polling scale
demands, public track record, point-in-time backtesting,
sell-speed/holder outcomes per launch, Play Store package (deferred
by Divine 23 Dec).

---

## 1. Dev Reputation Score
- **Idea:** A dev wallet's track record across launches — past tokens, how many collapsed,
  how fast the dev sold, holder outcomes — so a new coin from a serial rugger is flagged at paste-time.
- **Data source:** Helius indexed history (creation transactions, deployer linkage, swap
  classification) + DexScreener price/liquidity history per past launch.
- **Feasibility:** Hard part is attribution: proving the same operator controls launch wallets
  (funding graph, shared funders) without false accusations. Needs indexed history + confidence labels.
- **Phase:** **v1.5 heuristic panel shipped** (behaviour in the latest classified transactions:
  swap-like sells, distributions, revival after silence, dormancy — explicitly *not* launch history).
  **Phase 7 bounded launch history shipped (still partial):** DAS
  `getAssetsByCreator`/`getAssetsByAuthority` via proxy (latest 20 per
  lookup), fungible outcomes DexScreener-checked (still trading ≥$10k
  liquidity / illiquid / no pair found — never "rugged"), max-20 caution
  factor only with ≥3 checked launches, parsed-tx `initializeMint`
  fallback labelled when DAS is unavailable. Sell-speed and holder
  outcomes per launch remain future indexed-history work.

## 2. Bundle & sniper detection
- **Idea:** Wallets that bought in the launch block / first seconds, funded from one source —
  the hidden insider supply, exposed with its % of supply.
- **Data source:** Helius parsed transactions around pool creation (slot-level), funding-source
  tracing, holder balances.
- **Feasibility:** Feasible with indexed history; public RPC signature paging is too slow/rate-limited
  for launch-block reconstruction on busy tokens. Bundle ≠ proof of insider — label as pattern + evidence.
- **Phase:** **Phase 3 heuristic + Phase 5 visual insider graph shipped (partial)** —
  launch-burst analysis over the earliest reachable mint signatures when the window
  covers launch (same-slot / 5-slot / 10s / 60s bursts, failed share), plus a
  tappable node/edge graph (RugCheck top holders/creator + creator candidates,
  co-membership edges where `insiderNetworks` parse defensively; null/unrecognised
  shape = UNKNOWN edges, verified null on BONK). Labelled pattern only, no bundler
  named, no bundle share or collusion claimed. Full same-funder bundle
  reconstruction: after indexed funding tracing + launch-tx decoding.
  **Phase 7 early-buyer window shipped (still partial):** young tokens
  only inside strict bounds (first tx reached, ≤300 total mint
  signatures, first tx ≤14d old, earliest 20 txs parsed), signer-only
  buy evidence (pool vaults excluded), top-1/top-5 early-buy share,
  same-slot/60s clustering, still-top-holder overlap; old/busy tokens
  refused with the bound stated.

## 3. Fresh-wallet cluster alarm
- **Idea:** Many brand-new wallets suddenly holding a large combined % of supply =
  coordinated setup, flagged before they sell.
- **Data source:** Largest holders (owner-resolved) + first-activity lookup per owner wallet
  (Helius), wallet-age distribution vs supply share.
- **Feasibility:** Moderate. Owner resolution and wallet-age checks for top 50–100 holders need
  Helius; public RPC largest-accounts alone gives token accounts, not owners or ages.
- **Phase:** **Phase 3 sample check + Phase 6 common-funder check shipped
  (partial)** — top-6 largest accounts owner-resolved via public RPC, bounded
  earliest-signature paging per owner, fresh = ≤14d (lower-bound ages never
  counted fresh), alarm ≥3 fresh & ≥10% or ≥2 fresh & ≥20%, sample-limited and
  labelled. Phase 6 adds a bounded funder lookup for fresh holders (max 4
  owners, 1 earliest-tx fetch each, sequential, 1h cache): SOL-transfer source /
  account creator / fee payer (labelled by strength), grouped at 2+ sharing a
  candidate with combined % — pattern, not proof (exchanges/launchpads fund
  many wallets), UNKNOWN when unreachable. Full top-50–100 ages: Helius.

## 4. Smart-money overlap
- **Idea:** When wallets with proven win records buy a coin while its dev distributes,
  that signal clash is itself an alert.
- **Data source:** Curated/derived smart-wallet set (historical PnL from Helius swap history),
  live overlap check against scanned token's recent buyers.
- **Feasibility:** PnL derivation is the hard, error-prone part (multi-hop swaps, partial exits).
  Start with a transparent, user-editable watchlist of trader wallets; derive win records later.
- **Phase:** **Phase 4 basic shipped (partial)** — watched wallets vs RugCheck top holders/creator + classified recent buys/sells of the mint, tx receipts. User list is NOT labelled proven smart money; derived PnL set still Phase 5.

## 5. Liquidity lock countdown
- **Idea:** When LP unlocks — date, amount, % of liquidity — with alerts 7d / 24h / 1h before.
  Unlock day is dump day.
- **Data source:** LP token holder/lock-program accounts per pool (Raydium/PumpSwap/Orca),
  lock contract state via RPC/Helius; protocol-specific decoders.
- **Feasibility:** Protocol-by-protocol work; some locks are just LP tokens in a wallet (no unlock
  date exists — must say so). Never invent an unlock date.
- **Phase:** **Phase 4 lock countdown shipped (live)** — RugCheck locker records:
  locked USD/share, next dated unlock with day countdown, per-locker receipts,
  <7d unlock alert. No-date records labelled, never assigned a date.
  Scheduled push warnings + protocol-native decoding: Phase 5.

## 6. Holder churn velocity
- **Idea:** Not just who holds, but how fast holders rotate. Fast churn + dev selling = exit in progress.
- **Data source:** True churn needs holder snapshots over time (Helius + stored snapshots, Phase 2/5).
  Proxy available today: mint-account signature activity rate + DexScreener 24h buys/sells.
- **Feasibility:** **v1.5 proxy + Phase 5 true snapshots shipped** — activity proxy
  (labelled, not a holder-count change) plus on-device per-mint top-20 holder
  snapshots (owner/share/insider/time, last 5) with entered/left/share-change
  diffs; first scan is an honest baseline, leaving the top list ≠ proven exit/sale.
- **Phase:** v1.5 proxy → **Phase 5 on-device snapshots (partial)** → server/Meko-shared
  snapshots once the Meko datapack provisions (stuck 23 Dec 2026, feedback sent).

## 7. Cross-chain dev watch (Solana + BSC)
- **Idea:** The same dev on Solana and BNB Smart Chain in one profile (some devs are
  active on both). They move on either chain, you know.
- **Data source:** Public BSC RPC (`eth_getBalance`, `eth_getTransactionCount`) today;
  BscScan links for evidence. Token holdings/transfers on BSC need an indexer (BscScan API key
  or similar) — later.
- **Feasibility:** **v1.5 shipped**: optional BSC address on wallet watch, live BNB balance +
  outgoing tx count (nonce) from public BSC RPC, BscScan evidence link, saved with the watchlist entry.
  Identity link between the two addresses is user-asserted, labelled as such — chains don't prove it.
- **Phase:** v1.5 basic → Phase 3 BSC token/transfer decoding.

## 8. Launchpad graduation watch
- **Idea:** Pump.fun-style coins near bonding-curve completion, dev behaviour scored before migration.
- **Data source:** Launchpad program accounts / public APIs (bonding curve reserves, progress %),
  dev wallet watch, post-migration pool data (DexScreener).
- **Feasibility:** Feasible per-launchpad; each pad has its own account layout/API stability.
  Start with the largest pad only, labelled coverage.
- **Phase:** **Phase 4 stage detection + Phase 7 launchpad truth shipped
  (partial)** — RugCheck launchpad/deploy fields + DexScreener pool types +
  GeckoTerminal token pools (verified live) + one Pump.fun API attempt give
  pre-graduation / graduated (incl. PumpSwap) / no-evidence / unknown stage,
  pool counts per source, deepest reserve, oldest pool age. Curve % only if
  Pump.fun itself returns a progress number (refused 404/530 on 23 Dec) —
  otherwise UNKNOWN, never estimated.

## 9. Dump replay
- **Idea:** Pick a past rug; watch the warning signs fire minute-by-minute in the order
  SOLWATCH would have seen them — proof, not promises.
- **Data source:** Helius historical transactions with point-in-time reconstruction
  (no look-ahead bias), stored alert rules replayed over the timeline.
- **Feasibility:** Needs indexed history + the detection engine first; replaying with
  today's knowledge would be dishonest, so evaluation must use only data available at each timestamp.
- **Phase:** **Phase 4 evidence replay + Phase 5 price context shipped (partial)** —
  timestamped timeline (pool creation, earliest tx, price windows, stored
  alerts/scans) aligned to real GeckoTerminal hourly OHLCV for the deepest pool
  (last 48 candles, verified live 23 Dec; at-or-before alignment, no look-ahead,
  out-of-window price UNKNOWN, honest fallback if unavailable). Labelled
  reconstruction, NOT point-in-time backtest. True replay: Phase 6.

## 10. AI Analyst with receipts
- **Idea:** Ask "why is this coin risky?" — answer only from SOLWATCH's verified evidence,
  every claim linked to a transaction signature.
- **Data source:** SOLWATCH's own scan/alert/memory store + an LLM constrained to cite
  evidence IDs; no free-form blockchain "facts".
- **Feasibility:** Feasible once evidence is stored server-side (Phase 2 proxy/store).
  Guardrail: if evidence is missing, the analyst says so instead of guessing.
- **Phase:** **Phase 4 receipts analyst + Phase 6 deepening shipped (partial,
  rule-based)** — answers only from live evidence lines, each receipt-linked;
  explicitly not an LLM. Phase 6 adds compare <mintA> vs <mintB> (side-by-side
  factor rows, UNKNOWN never filled), what-changed (holder-snapshot diff +
  score/liquidity/holder deltas vs last full scan, honest baseline), and
  insiders/biggest-holders answers; unknown questions get an honest capability
  list. LLM over server evidence store: later.

## 11. Exposure guard
- **Idea:** Rank the coins you hold/watch by current danger, so the riskiest position is always on top.
- **Data source:** Watchlist tokens + their last SOLWATCH risk scores (on-device today);
  later, live re-scans + optional position sizes entered by the user (never wallet connection).
- **Feasibility:** **v1.5 shipped**: watchlist tokens ranked by last scanned risk score,
  unscanned tokens labelled "not scanned — unknown", one-tap re-scan. No position sizing yet.
- **Phase:** v1.5 ranking → Phase 4 live re-scan/alerts on rank changes.

## 12. Alert lead-time scoreboard
- **Idea:** Public track record: how early warnings fired vs the actual dump, including misses
  and false alarms. No cherry-picking.
- **Data source:** Stored alerts with timestamps + outcome labelling (price/liquidity collapse
  from DexScreener/Helius history), precision/recall/lead-time computation.
- **Feasibility:** Needs persistent server-side alert storage + an outcome definition fixed
  in advance. Publishing only wins would break the honesty rules — misses stay on the board.
- **Phase:** **Phase 4 on-device scoreboard + Phase 7 auto-outcomes shipped
  (partial)** — Live Watch token alerts record price/risk/liquidity at alert
  time; judged vs later scans as caught (risk ≥60 / price ≤−30% / liquidity
  ≤−50%), possible false alarm (kept), or unresolved (never a win).
  Public track record needs server-side alert storage.

---

## Build order (dependency-honest)

1. **v1.5 (this build):** #7 cross-chain basic, #6 churn proxy, #11 exposure ranking,
   #1 reputation heuristic panel — all real public data, labelled.
2. **Phase 2 (in progress 23 Dec):** creator/dev discovery attempt shipped (authority +
   earliest-signature candidates, confidence-labelled, never proven identity);
   instruction-aware classification (swap sell/buy, burn, liquidity-ish) and
   coordinated-activity check across scanned watchlist wallets shipped.
   Remaining: Helius server proxy, owner-resolved holders, holder snapshots
   → unlocks #3, true #6, #1 history.
3. **Phase 3 (in progress 23 Dec):** fresh-wallet cluster sample check (#3 partial),
   bundle/sniper launch-burst heuristic (#2 partial) and deepened liquidity panel
   with lock status UNKNOWN (#5 partial) shipped on public data. Remaining:
   protocol decoders, confirmed-sell %, full bundle/funding tracing, liquidity
   lock countdown, launchpad watch (#8), BSC decoding (#7 full).
4. **Phase 4 (v1.8, 23 Dec):** all 12 modules run live on detail screens —
   #4 overlap, #5 lock countdown, #8 graduation stage, #9 evidence replay,
   #10 receipts analyst, #12 on-device scoreboard shipped; #2 insider graph,
   #6 holder snapshots upgraded. Token scans now include RugCheck panels.
5. **Phase 5 (v1.9, 23 Dec):** evidence depth — #2 visual tappable insider graph
   (defensive network parsing, UNKNOWN where shape unrecognised), #6 true
   on-device top-holder snapshots with entered/left/share diffs, #9 GeckoTerminal
   OHLCV price alignment (no look-ahead). Statuses unchanged: 3 live, 9 partial.
6. **Phase 6 (v2.0, 23 Dec):** Live Watch shipped — while-open sequential
   watchlist re-checks (default 120s, countdown/last-check shown, hidden tab
   pauses, errors shown and retried), signature-deduped sell-like/transfer/
   liquidity-ish/revival alerts with evidence, token risk-jump alerts,
   browser notifications only with permission granted from the toggle tap,
   first-check baselining so old activity never alerts. Plus Analyst
   compare/what-changed/insiders, PNG + text risk report card (UNKNOWN for
   missing fields), and the bounded common-funder check (#3). Statuses
   unchanged: 3 live, 9 partial. Still ahead at that point: server
   streaming/webhooks for true 24/7, Telegram/push alerts (needs
   Divine's bot), derived smart-money PnL, point-in-time
   replay/backtesting, LLM analyst, public scoreboard, Meko-shared
   snapshots once its datapack provisions.
7. **Phase 7 (v2.1, 23 Dec):** dev launch history (DAS creator/authority
   + DexScreener outcomes, bounded fallback), launchpad truth
   (GeckoTerminal pools, curve % only if Pump.fun reports it),
   early-buyer sniper window inside strict bounds, scoreboard
   auto-outcomes. Statuses unchanged: 3 live, 9 partial.
8. **Phase 8 (v2.2, 23 Dec):** 24/7 backend alerts **live** — Worker
   cron polling about every 2 minutes (honest latency, not instant,
   not webhooks), KV pairing codes + last-seen dedupe, Telegram
   evidence alerts with transfer≠sale wording, app registration panel
   with health state. Verified 23 Dec: KV + @Solwatch_alert_bot +
   secrets pasted by Divine + webhook self-registered + health
   configured:true + pairing/register/`/status` with 1 wallet. First
   movement alert pending a registered wallet transacting.
   Statuses unchanged: 3 live, 9 partial.
9. **Phase 9 (v2.3, 23 Dec):** indexed swap decoding — Helius Enhanced
   Transactions (`POST /v0/transactions`) behind proxy
   `POST /enhanced-tx` (origin/rate/body caps, max 10 validated
   signatures, sanitized errors, key server-side only).
   Indexer-typed SWAP/liquidity/transfer with wallet legs earns
   confirmed labels with amounts + DEX source; UNKNOWN/unavailable/
   no-legs falls back to inferred swap-like/liquidity-ish. App batches
   + caches per signature (100 credits/request discipline); backend
   batches per wallet, 4 batches/cycle cap, failure never breaks
   polling/seen-state. Deepens #1/#4/#9/#10 + both alert paths.
   Statuses unchanged: 3 live, 9 partial — evidence quality up,
   module scope not inflated. Tests 331/331.
