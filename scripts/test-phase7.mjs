// Phase 7 (v2.1) tests — dev launch history (DAS parsing, outcome
// classification, reputation factor, parsed-tx fallback), launchpad
// staging (GeckoTerminal pools + Pump.fun honesty), early-buyer bounds/
// concentration, scoreboard auto-outcomes, proxy DAS allowlist.
// Pure logic + allowlist text check; fixtures shaped like real API data.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const A = require('../app.js');
let pass = 0, fail = 0;
const check = (n, c) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n); } };

const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const POPCAT = '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr';
const WALLET = 'W'.repeat(44);
const OTHER = 'X'.repeat(44);

/* ---- DAS parsing ---- */
const dasResult = { total: 3, items: [
  { id: BONK, interface: 'FungibleToken',
    content: { metadata: { name: 'Bonk', symbol: 'BONK' } },
    token_info: { symbol: 'BONK', decimals: 5 },
    creators: [{ address: WALLET, verified: true, share: 100 }],
    authorities: [{ address: WALLET, scopes: ['full'] }] },
  { id: POPCAT, interface: 'FungibleAsset',
    content: { metadata: { name: 'Popcat', symbol: 'POPCAT' } },
    creators: [{ address: OTHER, verified: false }],
    authorities: [{ address: WALLET, scopes: ['full'] }] },
  { id: 'not-an-address', interface: 'V1_NFT',
    content: { metadata: { name: 'Bad', symbol: 'BAD' } }, creators: [] },
  { id: 'So11111111111111111111111111111111111111112', interface: 'V1_NFT',
    content: { metadata: { name: 'NFT thing', symbol: 'NFT' } },
    creators: [{ address: WALLET, verified: false }] },
] };
const dasRows = A.parseDasAssets(dasResult, WALLET, 'DAS creator');
check('das: invalid ids dropped, valid kept', dasRows.length === 3);
check('das: fungible interfaces detected',
  dasRows[0].fungible === true && dasRows[1].fungible === true &&
  dasRows[2].fungible === false);
check('das: verified creator + authority flags',
  dasRows[0].verifiedCreator === true && dasRows[0].listedAuthority === true &&
  dasRows[1].verifiedCreator === false && dasRows[1].listedAuthority === true);
check('das: empty/garbage result parses to no rows',
  A.parseDasAssets(null, WALLET).length === 0 &&
  A.parseDasAssets({ items: 'nope' }, WALLET).length === 0);
const merged = A.mergeLaunchRows([dasRows,
  A.parseDasAssets(dasResult, WALLET, 'DAS authority')]);
check('das: creator+authority merge dedupes by mint with both sources',
  merged.length === 3 && merged[0].sources.length === 2);

/* ---- Launch outcome classification ---- */
const dexOf = (liq, ageDays) => ({ pairCount: 2, pairs: [
  { dexId: 'raydium', liquidity: { usd: liq }, priceUsd: '0.5',
    pairCreatedAt: Date.now() - ageDays * 86400000, url: 'https://example.invalid/p' },
  { dexId: 'orca', liquidity: { usd: liq / 2 }, priceUsd: '0.5',
    pairCreatedAt: Date.now() - (ageDays + 5) * 86400000 }],
  deepest: null });
const mkDex = (liq, ageDays) => { const d = dexOf(liq, ageDays); d.deepest = d.pairs[0]; return d; };
check('outcome: >=$10k liquidity = still trading',
  A.classifyLaunchOutcome(mkDex(50000, 30)).outcome === 'still trading');
check('outcome: pair under $10k = illiquid, never rugged wording',
  A.classifyLaunchOutcome(mkDex(500, 30)).outcome === 'illiquid');
check('outcome: no dex = no pair found',
  A.classifyLaunchOutcome(null).outcome === 'no pair found');
const noLiq = mkDex(0, 3); noLiq.deepest.liquidity = null;
check('outcome: pair without liquidity figure = UNKNOWN, not illiquid',
  A.classifyLaunchOutcome(noLiq).outcome === 'pair found, liquidity UNKNOWN');
check('outcome: oldest pool age used',
  Math.abs(A.classifyLaunchOutcome(mkDex(50000, 30)).poolAgeDays - 35) < 0.1);

const enriched = [
  { mint: BONK, symbol: 'BONK', fungible: true, outcome: 'still trading' },
  { mint: POPCAT, symbol: 'POPCAT', fungible: true, outcome: 'illiquid' },
  { mint: OTHER, symbol: 'X', fungible: true, outcome: 'no pair found' },
  { mint: 'So11111111111111111111111111111111111111112', symbol: 'NFT', fungible: false },
];
const summary = A.summarizeLaunchHistory({ rows: enriched, source: 'test',
  bounds: 'bounded', totalReturned: 4 });
check('summary: counts trading/illiquid/no-pair, NFT excluded',
  summary.checked === 3 && summary.stillTrading === 1 &&
  summary.illiquid === 1 && summary.noPair === 1 &&
  summary.nonFungibleCount === 1);
check('summary: verdict never claims rug from no-pair',
  /not proof of a rug/.test(summary.verdict) && !/\brugged\b/.test(summary.verdict));
const emptySummary = A.summarizeLaunchHistory({ rows: [], source: 'test' });
check('summary: empty sample is not proof of no launches',
  /not proof/.test(emptySummary.verdict));
const factor = A.launchHistoryFactor(summary);
check('factor: 2/3 dead of >=3 checked scores ~13/20 with evidence',
  factor.points === 13 && /not proof of a rug/.test(factor.evidence));
check('factor: tiny sample scores 0 and says why',
  A.launchHistoryFactor({ available: true, checked: 1, verdict: 'x' }).points === 0);
check('factor: unavailable scores 0, not assumed clean',
  A.launchHistoryFactor(null).points === 0 &&
  /not assumed clean/.test(A.launchHistoryFactor(null).evidence));
const repWith = A.devReputation({ activity: { score: 10, in24h: 0, last: null },
  classified: [], holdingsCount: 1, sol: 1, launchHistory: summary });
check('reputation: launch factor folded in + disclaimer updated',
  repWith.factors.some((f) => /Launch history/.test(f.name)) &&
  repWith.score >= 13 && /bounded launch-history/.test(repWith.disclaimer));

/* ---- Parsed-tx fallback extraction ---- */
const creationTx = {
  slot: 100, blockTime: 1700000000,
  transaction: { signatures: ['sigcreate'],
    message: { accountKeys: [{ pubkey: WALLET, signer: true }],
      instructions: [{ programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
        parsed: { type: 'initializeMint',
          info: { mint: BONK, mintAuthority: WALLET, decimals: 5 } } }] } },
  meta: { err: null, innerInstructions: [] } };
const creations = A.mintCreationsFromTx(creationTx, WALLET);
check('fallback: initializeMint naming wallet = creation row',
  creations.length === 1 && creations[0].mint === BONK &&
  /mint authority/.test(creations[0].matchedBy));
const mintToTx = JSON.parse(JSON.stringify(creationTx));
mintToTx.transaction.message.instructions[0].parsed.type = 'mintTo';
check('fallback: mintTo alone is not creation evidence',
  A.mintCreationsFromTx(mintToTx, WALLET).length === 0);
check('fallback: unrelated wallet matches nothing',
  A.mintCreationsFromTx(creationTx, OTHER).length === 0);

/* ---- GeckoTerminal token pools + launchpad staging ---- */
const geckoJson = { data: [
  { id: 'solana_PoolA1111111111111111111111111111111111111',
    attributes: { name: 'BONK / SOL', pool_created_at: '2023-01-01T00:00:00Z',
      reserve_in_usd: '200000', base_token_price_usd: '0.00002' },
    relationships: { dex: { data: { id: 'orca', type: 'dex' } } } },
  { id: 'solana_PoolB1111111111111111111111111111111111111',
    attributes: { name: 'BONK / USDC', pool_created_at: '2023-06-01T00:00:00Z',
      reserve_in_usd: '50000', base_token_price_usd: '0.00002' },
    relationships: { dex: { data: { id: 'raydium', type: 'dex' } } } },
] };
const pools = A.parseGeckoTokenPools(geckoJson);
check('gecko pools: parsed dex/reserve/created, prefix stripped',
  pools.length === 2 && pools[0].dexId === 'orca' &&
  pools[0].reserveUsd === 200000 && !pools[0].poolAddress.startsWith('solana_'));
check('gecko pools: garbage parses empty',
  A.parseGeckoTokenPools(null).length === 0 &&
  A.parseGeckoTokenPools({ data: [{}] }).length === 0);

const dexAmm = { pairCount: 1, pairs: [{ dexId: 'raydium',
  liquidity: { usd: 100000 }, pairCreatedAt: Date.now() - 86400000 * 90 }],
  deepest: null };
dexAmm.deepest = dexAmm.pairs[0];
const graduated = A.launchpadAnalysis(
  { launchpad: 'pump.fun', deployPlatform: 'pump.fun' }, dexAmm,
  { available: true, pools }, { available: false, reason: 'Pump.fun API HTTP 404 — no coin data returned, curve % not invented' });
check('launchpad: launchpad evidence + AMM = graduated, multi-pool noted',
  /Graduated/.test(graduated.stage) && graduated.multiPool === true &&
  graduated.poolCount === 2 && /multi-pool/.test(graduated.verdict));
check('launchpad: no curve % when Pump.fun refuses',
  graduated.curveProgressPct === null && /not invented/.test(graduated.verdict));
const preGrad = A.launchpadAnalysis({ launchpad: 'pump.fun' },
  { pairCount: 1, pairs: [{ dexId: 'pumpfun', liquidity: { usd: 5000 } }],
    deepest: { dexId: 'pumpfun', liquidity: { usd: 5000 } } },
  { available: false, pools: [], reason: 'GeckoTerminal HTTP 429 (rate-limited)' },
  { available: false, reason: 'Pump.fun API HTTP 404 — no coin data returned, curve % not invented' });
check('launchpad: curve pool only = pre-graduation, % UNKNOWN',
  /Pre-graduation/.test(preGrad.stage) && preGrad.curveProgressPct === null);
const pumpSwap = A.launchpadAnalysis({ launchpad: 'pump.fun' },
  { pairCount: 1, pairs: [{ dexId: 'pumpswap', liquidity: { usd: 80000 } }],
    deepest: { dexId: 'pumpswap', liquidity: { usd: 80000 } } }, null, null);
check('launchpad: PumpSwap pool counts as graduated AMM, not curve',
  /Graduated/.test(pumpSwap.stage) && pumpSwap.pumpSwapPool === true);
const ammOnly = A.launchpadAnalysis({ deployPlatform: 'unknown' }, dexAmm,
  { available: true, pools }, null);
check('launchpad: AMM without origin evidence stays honest',
  /No launchpad evidence/.test(ammOnly.stage));
const unknownStage = A.launchpadAnalysis(null, null,
  { available: false, pools: [], reason: 'x' }, null);
check('launchpad: no evidence = Unknown stage',
  unknownStage.stage === 'Unknown');
const pumpParsed = A.parsePumpCoin({ mint: BONK, complete: false, progress: 42.5,
  creator: WALLET, created_timestamp: 1700000000000 });
check('pump: explicit progress accepted, complete parsed',
  pumpParsed.progressPct === 42.5 && pumpParsed.complete === false);
check('pump: reserves without progress never become a %',
  A.parsePumpCoin({ mint: BONK, complete: false,
    virtual_sol_reserves: 30000000000 }).progressPct === null);
check('pump: garbage payload rejected', A.parsePumpCoin({ nope: 1 }) === null);
const withProgress = A.launchpadAnalysis({ launchpad: 'pump.fun' }, null, null,
  { available: true, complete: false, progressPct: 42.5 });
check('launchpad: API-reported progress shown verbatim',
  withProgress.curveProgressPct === 42.5 && /42\.5%/.test(withProgress.verdict));

/* ---- Early-buyer bounds + analysis ---- */
const nowSec = Math.floor(Date.now() / 1000);
check('early bounds: young + reached start + small = within',
  A.earlyBuyerBounds({ reachedStart: true, totalSignatures: 120,
    firstBlockTime: nowSec - 86400, nowSec }).withinBounds === true);
check('early bounds: busy token refused with bound stated',
  A.earlyBuyerBounds({ reachedStart: true, totalSignatures: 5000,
    firstBlockTime: nowSec - 86400, nowSec }).withinBounds === false);
check('early bounds: old token refused',
  A.earlyBuyerBounds({ reachedStart: true, totalSignatures: 50,
    firstBlockTime: nowSec - 90 * 86400, nowSec }).withinBounds === false);
check('early bounds: unreached start refused',
  A.earlyBuyerBounds({ reachedStart: false, totalSignatures: 50,
    firstBlockTime: nowSec - 86400, nowSec }).withinBounds === false);

const buyTx = (buyer, amount, solSpent, slot, at, sig) => ({
  slot, blockTime: at,
  transaction: { signatures: [sig], message: { accountKeys: [
    { pubkey: buyer, signer: true }, { pubkey: 'PoolVault111111111111111111111111111111111', signer: false }],
    instructions: [] } },
  meta: { err: null, fee: 5000,
    preBalances: [2000000000, 5000000000],
    postBalances: [2000000000 - Math.round(solSpent * 1e9) - 5000, 5000000000],
    preTokenBalances: [
      { owner: buyer, mint: BONK, uiTokenAmount: { uiAmount: 0 } },
      { owner: 'PoolVault111111111111111111111111111111111', mint: BONK, uiTokenAmount: { uiAmount: 1000000 } }],
    postTokenBalances: [
      { owner: buyer, mint: BONK, uiTokenAmount: { uiAmount: amount } },
      { owner: 'PoolVault111111111111111111111111111111111', mint: BONK, uiTokenAmount: { uiAmount: 1000000 - amount } }],
    innerInstructions: [] } });
const B1 = 'B'.repeat(44), B2 = 'C'.repeat(44), B3 = 'D'.repeat(44);
const buys = [
  ...A.extractEarlyBuys(buyTx(B1, 600, 1.0, 100, nowSec - 3600, 's1'), BONK,
    { signature: 's1', slot: 100, blockTime: nowSec - 3600 }),
  ...A.extractEarlyBuys(buyTx(B2, 300, 0.5, 100, nowSec - 3590, 's2'), BONK,
    { signature: 's2', slot: 100, blockTime: nowSec - 3590 }),
  ...A.extractEarlyBuys(buyTx(B3, 100, 0.2, 105, nowSec - 3500, 's3'), BONK,
    { signature: 's3', slot: 105, blockTime: nowSec - 3500 }),
];
check('early buys: signer buyers extracted, pool vault excluded',
  buys.length === 3 && buys.every((b) => b.buyer !== 'PoolVault111111111111111111111111111111111'));
const early = A.earlyBuyerAnalysis(buys, { topHolderOwners: [B1, OTHER] });
check('early analysis: concentration top1 60% top5 100%',
  early.available && Math.abs(early.top1Share - 60) < 0.01 &&
  Math.abs(early.top5Share - 100) < 0.01 && early.buyerCount === 3);
check('early analysis: same-slot + still-top-holder overlap counted',
  early.maxSameSlot === 2 && early.stillTopCount === 1 &&
  /no bundler is named/.test(early.verdict));
check('early analysis: no buys = honest unavailable',
  A.earlyBuyerAnalysis([], {}).available === false);

/* ---- Scoreboard auto-outcomes ---- */
const alertAt = Date.now() - 86400000;
const later = (risk, priceUsd, liquidityUsd) =>
  ({ at: Date.now(), risk, priceUsd, liquidityUsd });
check('judge: later high risk = caught',
  A.judgeAlertOutcome({ at: alertAt, priceUsd: 1 }, later(75, 0.9, 100)).kind === 'caught');
check('judge: price collapse -40% = caught even if risk cooled',
  A.judgeAlertOutcome({ at: alertAt, priceUsd: 1 }, later(30, 0.6, 100)).kind === 'caught');
check('judge: liquidity collapse -60% = caught',
  A.judgeAlertOutcome({ at: alertAt, liquidityUsd: 100000 },
    later(30, null, 40000)).kind === 'caught');
check('judge: risk fell, no collapse = possible false alarm kept',
  A.judgeAlertOutcome({ at: alertAt, priceUsd: 1 }, later(25, 0.95, 100)).kind === 'false-alarm');
check('judge: still elevated = unresolved, never a win',
  A.judgeAlertOutcome({ at: alertAt, priceUsd: 1 }, later(50, 0.9, 100)).kind === 'unresolved');
check('judge: no later scan = unresolved',
  A.judgeAlertOutcome({ at: alertAt }, null).kind === 'unresolved');
const board = A.alertScoreboard([
  { subject: BONK, severity: 'warning', title: 'a', at: alertAt, priceUsd: 1 },
  { subject: POPCAT, severity: 'warning', title: 'b', at: alertAt, priceUsd: 2 },
  { subject: OTHER, severity: 'info', title: 'c', at: alertAt },
], { [BONK]: later(80, 0.5, 10), [POPCAT]: later(20, 2.1, 100) });
check('scoreboard: caught/false/unresolved counts',
  board.caught === 1 && board.falseAlarms === 1 && board.unresolved === 1 &&
  /never counted as wins/.test(board.verdict));

/* ---- Proxy allowlist ---- */
const worker = readFileSync(new URL('../proxy/worker.js', import.meta.url), 'utf8');
check('proxy: DAS creator+authority allowlisted',
  worker.includes('"getAssetsByCreator"') &&
  worker.includes('"getAssetsByAuthority"'));
check('proxy: no broader DAS enumeration exposed',
  !worker.includes('"getAssetsByOwner"') && !worker.includes('"searchAssets"') &&
  !worker.includes('"getAssetsByGroup"') && !worker.includes('"getAsset"'));
check('proxy: origin + rate limit protections still present',
  /Origin not allowed/.test(worker) && /rateLimited/.test(worker));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
