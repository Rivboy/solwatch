// SOLWATCH Phase 3 unit tests — pure logic, synthetic data, no network.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { freshWalletCluster, bundleHeuristic, liquidityAnalysis,
  ROADMAP_MODULES } = require('../app.js');

let pass = 0, fail = 0;
const check = (name, cond) => {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};

const NOW = 1_800_000_000;
const DAY = 86400;
const entry = (owner, pctOfSupply, ageDays, lower = false) => ({
  tokenAccount: 'TA-' + owner, owner,
  uiAmount: pctOfSupply * 10, // supply 1000 -> pct = uiAmount/10
  earliestBlockTime: ageDays === null ? null : NOW - ageDays * DAY,
  ageIsLowerBound: lower,
});

// --- fresh-wallet cluster ---
const flagged = freshWalletCluster([
  entry('A', 5, 2), entry('B', 4, 5), entry('C', 3, 10),
  entry('D', 20, 400), entry('E', 8, 90), entry('F', 6, 60),
], 1000, NOW);
check('cluster flagged 3 fresh >=10%', flagged.flagged && flagged.freshCount === 3 &&
  Math.abs(flagged.freshPct - 12) < 0.001 && flagged.severity === 'warning');
check('cluster verdict sample-limited not proof',
  /Sample-limited/.test(flagged.verdict) && /not proof/.test(flagged.verdict));

const twoBig = freshWalletCluster([
  entry('A', 12, 1), entry('B', 11, 3), entry('C', 30, 500),
], 1000, NOW);
check('cluster flagged 2 fresh >=20%',
  twoBig.flagged && twoBig.freshCount === 2 && twoBig.severity === 'warning');

const calm = freshWalletCluster([
  entry('A', 30, 400), entry('B', 10, 200), entry('C', 5, 30),
], 1000, NOW);
check('old holders not flagged', !calm.flagged && calm.freshCount === 0);

const lowerBound = freshWalletCluster([
  entry('A', 15, 2, true), entry('B', 15, 2, true), entry('C', 15, 2, true),
], 1000, NOW);
check('lower-bound ages never counted fresh',
  lowerBound.freshCount === 0 && !lowerBound.flagged && lowerBound.lowerBound === 3);
check('lower-bound age label has ≥', lowerBound.rows[0].ageLabel.startsWith('≥'));

const unknown = freshWalletCluster([
  entry('A', 15, null), { tokenAccount: 'TA-X', owner: null, uiAmount: 100,
    earliestBlockTime: null, ageIsLowerBound: false },
], 1000, NOW);
check('unknown ages counted, unresolved owner kept',
  unknown.unknownAge === 1 && unknown.ownerResolved === 1 && !unknown.flagged);

const empty = freshWalletCluster([], 1000, NOW);
check('empty sample unavailable, not estimated',
  !empty.available && /unavailable/.test(empty.verdict));

// --- bundle / sniper heuristic ---
const sig = (slot, t, err = null) => ({ slot, blockTime: t, err, signature: 'sig' + slot + '-' + t });
const burst = bundleHeuristic({
  sigs: [sig(100, NOW), sig(100, NOW), sig(100, NOW), sig(100, NOW),
    sig(100, NOW), sig(101, NOW + 1), sig(103, NOW + 2), sig(120, NOW + 30)],
  pairCreatedAt: NOW, reachedStart: true });
check('strong same-slot burst flagged', burst.available && burst.flagged &&
  burst.maxSameSlot === 5 && burst.level === 'strong burst');
check('burst verdict heuristic only, no bundler named',
  /Heuristic only/.test(burst.verdict) && /not identified/.test(burst.verdict));

const quiet = bundleHeuristic({
  sigs: [sig(100, NOW), sig(140, NOW + 60), sig(200, NOW + 180)],
  pairCreatedAt: NOW, reachedStart: true });
check('quiet launch no strong burst', quiet.available && !quiet.flagged &&
  quiet.level === 'no strong burst');

const midLife = bundleHeuristic({
  sigs: [sig(100, NOW), sig(100, NOW), sig(100, NOW), sig(100, NOW), sig(100, NOW)],
  pairCreatedAt: NOW - 90 * DAY, reachedStart: false });
check('mid-life window not run as launch', !midLife.available &&
  /Launch window not reached/.test(midLife.verdict));

const nearPool = bundleHeuristic({
  sigs: [sig(100, NOW - 600), sig(101, NOW - 500), sig(150, NOW + 600)],
  pairCreatedAt: NOW, reachedStart: false });
check('window covering pool creation runs', nearPool.available && nearPool.nearPool);

const noSigs = bundleHeuristic({ sigs: [], pairCreatedAt: NOW, reachedStart: false });
check('no sigs unavailable', !noSigs.available);

// --- liquidity analysis ---
const pair = (dexId, liq, extra = {}) => ({ dexId, pairAddress: 'Pair' + dexId,
  url: 'https://dexscreener.com/solana/x', liquidity: { usd: liq },
  marketCap: 1_000_000, pairCreatedAt: (NOW - 10 * DAY) * 1000,
  txns: { h24: { buys: 300, sells: 100 } }, volume: { h24: 50_000 }, ...extra });
const la = liquidityAnalysis({ deepest: pair('raydium', 100_000),
  pairCount: 2, pairs: [pair('orca', 20_000), pair('raydium', 100_000)] }, NOW);
check('deepest pool + total liquidity', la.available && la.deepest.dexId === 'raydium' &&
  la.totalLiquidityUsd === 120_000);
check('liq/mcap ratio', Math.abs(la.liqMcapRatio - 0.1) < 1e-9);
check('pool age + imbalance + turnover', Math.abs(la.pairAgeDays - 10) < 0.01 &&
  Math.abs(la.imbalance - 0.5) < 1e-9 && Math.abs(la.turnover - 0.5) < 1e-9);
check('lock status UNKNOWN, no unlock date invented',
  la.lockStatus === 'UNKNOWN' && la.unlockDate === null &&
  /UNKNOWN/.test(la.verdict) && /no unlock date is claimed/.test(la.verdict));

const thin = liquidityAnalysis({ deepest: pair('raydium', 5_000,
  { txns: { h24: { buys: 10, sells: 90 } } }), pairCount: 1,
  pairs: [pair('raydium', 5_000, { txns: { h24: { buys: 10, sells: 90 } } })] }, NOW);
check('thin liq + sell imbalance flags',
  thin.flags.some((f) => /thin/.test(f)) &&
  thin.flags.some((f) => /under 2%/.test(f)) &&
  thin.flags.some((f) => /sells heavily/.test(f)));

const noDex = liquidityAnalysis(null, NOW);
check('no pool -> all unknown', !noDex.available && noDex.lockStatus === 'UNKNOWN');

// --- roadmap statuses updated ---
const byId = Object.fromEntries(ROADMAP_MODULES.map((m) => [m.id, m]));
check('bundle partial -> Scan', byId['bundle-sniper'].status === 'partial' &&
  byId['bundle-sniper'].action.view === 'scan');
check('fresh cluster partial -> Scan', byId['fresh-wallet-cluster'].status === 'partial' &&
  byId['fresh-wallet-cluster'].action.view === 'scan');
check('liquidity partial -> Scan, lock UNKNOWN in label',
  byId['liquidity-lock-countdown'].status === 'partial' &&
  byId['liquidity-lock-countdown'].action.view === 'scan' &&
  /UNKNOWN/.test(byId['liquidity-lock-countdown'].statusLabel));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
