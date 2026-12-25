// v2.3.1 bugfix tests — GeckoTerminal wiring/reason honesty, imbalance
// wording, thin-liquidity thresholds, timeAgo rounding, scoreboard
// same-scan ordering, bundle verdict dedupe, Token-2022 holdings,
// mobile CSS (no hidden table column, wrapping badges/tags).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const A = require('../app.js');
let pass = 0, fail = 0;
const check = (n, c) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n); } };
const appJs = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

/* ---- timeAgo: no float seconds ---- */
const nowS = Date.now() / 1000;
check('timeAgo: fractional elapsed rounds to whole seconds',
  /^\d+s ago$/.test(A.timeAgo(nowS - 2.6)) &&
  A.timeAgo(nowS - 2.4) === '2s ago' &&
  !/\d\.\d+s ago/.test(A.timeAgo(nowS - 1.6019999980926514)));

/* ---- imbalance wording ---- */
check('imbalance: positive = more buys than sells',
  /^more buys than sells/.test(A.imbalanceLabel(0.25)) &&
  A.imbalanceLabel(0.25).includes('25.0%'));
check('imbalance: negative = more sells than buys',
  /^more sells than buys/.test(A.imbalanceLabel(-0.4)));
check('imbalance: near zero = balanced, null = no trade data',
  A.imbalanceLabel(0) === 'buys and sells balanced' &&
  A.imbalanceLabel(0.004) === 'buys and sells balanced' &&
  A.imbalanceLabel(null) === 'no trade data');
check('imbalance: buy-positive jargon gone from UI',
  !appJs.includes('(buy-positive)'));

/* ---- thin-liquidity sentence thresholds ---- */
check('liquidity note: under $10k = thin warning',
  A.liquidityDepthNote(5000).includes('Thin liquidity means exits move price hard') &&
  A.liquidityDepthNote(9999).includes('Thin liquidity'));
check('liquidity note: $10k-$50k = modest, not thin',
  A.liquidityDepthNote(10000).includes('modest') &&
  A.liquidityDepthNote(49999).includes('modest') &&
  !A.liquidityDepthNote(25000).includes('Thin liquidity'));
check('liquidity note: $50k+ and unknown = no sentence',
  A.liquidityDepthNote(50000) === '' &&
  A.liquidityDepthNote(1000000) === '' &&
  A.liquidityDepthNote(null) === '');

/* ---- GeckoTerminal: scan + analyst fetch it, reason surfaced ---- */
check('gecko: scan, analyst and module paths all fetch pools',
  (appJs.match(/fetchGeckoTokenPools\(mint\)/g) || []).length >= 3 &&
  appJs.includes('launchpadAnalysis(rc, dex, gecko)'));
const dexAmm = { pairCount: 1, pairs: [{ dexId: 'raydium',
  liquidity: { usd: 100000 }, pairCreatedAt: Date.now() - 86400000 * 90 }],
  deepest: null };
dexAmm.deepest = dexAmm.pairs[0];
const rateLimited = A.launchpadAnalysis({ launchpad: 'pump.fun' }, dexAmm,
  { available: false, pools: [], reason: 'GeckoTerminal HTTP 429 (rate-limited)' }, null);
check('gecko: rate-limit = pool count unknown with reason, never bare 0',
  rateLimited.verdict.includes('pool count unknown') &&
  rateLimited.verdict.includes('rate-limited') &&
  !rateLimited.verdict.includes('0 GeckoTerminal pool'));
const noPools = A.launchpadAnalysis(null, null,
  { available: false, pools: [], reason: 'GeckoTerminal returned no pools for this token' }, null);
check('gecko: real empty result = 0 pools with reason, stage Unknown',
  noPools.stage === 'Unknown' &&
  noPools.verdict.includes('0 GeckoTerminal pool(s)') &&
  noPools.verdict.includes('returned no pools'));
const failedNoDex = A.launchpadAnalysis(null, null,
  { available: false, pools: [], reason: 'GeckoTerminal unreachable (network error)' }, null);
check('gecko: failure with no DexScreener = unknown, not "no pools observed"',
  failedNoDex.verdict.includes('pool count unknown') &&
  failedNoDex.verdict.includes('unreachable') &&
  !failedNoDex.verdict.includes('No pools observed'));
const notQueried = A.launchpadAnalysis({ launchpad: 'pump.fun' }, dexAmm, null, null);
check('gecko: not queried is stated, not implied zero',
  notQueried.verdict.includes('not queried'));

/* ---- scoreboard: same scan never judges its own alerts ---- */
const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const alertAt = 1700000000000;
const alert = { subject: MINT, severity: 'warning', title: 't', at: alertAt, priceUsd: 1 };
const dangerScan = (at) => ({ at, risk: 80, priceUsd: 0.5, liquidityUsd: 10 });
check('scoreboard: scan saved before alert (new order) = unresolved',
  A.alertScoreboard([alert], { [MINT]: dangerScan(alertAt - 5) }).unresolved === 1);
check('scoreboard: scan at same instant as alert = unresolved',
  A.alertScoreboard([alert], { [MINT]: dangerScan(alertAt) }).unresolved === 1);
check('scoreboard: real later re-scan still judges the alert',
  A.alertScoreboard([alert], { [MINT]: dangerScan(alertAt + 3600000) }).caught === 1);
const scanFn = appJs.slice(appJs.indexOf('async function scanToken'),
  appJs.indexOf('async function scanWallet'));
check('scoreboard: scanToken reads prev + saves scan before pushing alerts',
  scanFn.indexOf('MemoryStore.previousScan(mint)') <
    scanFn.indexOf('MemoryStore.saveScan(mint') &&
  scanFn.indexOf('MemoryStore.saveScan(mint') <
    scanFn.indexOf('// Alerts from real findings') &&
  scanFn.indexOf('MemoryStore.saveScan(mint') <
    scanFn.indexOf('risk jumped since last scan'));

/* ---- bundle verdict printed once ---- */
const unavailable = A.bundleHtml({ available: false, verdict: 'Bundle check did not run: window not reached.' });
check('bundle: unavailable verdict appears exactly once',
  (unavailable.match(/Bundle check did not run/g) || []).length === 1);
const available = A.bundleHtml({ available: true, flagged: false, level: 'low',
  sampleSize: 10, reachedStart: true, maxSameSlot: 2, within5Slots: 3,
  within10s: 1, within60s: 2, failedShare: 0.1, firstSignature: null,
  verdict: 'No strong launch burst in the reached window.' });
check('bundle: available verdict still shown once as hint',
  (available.match(/No strong launch burst/g) || []).length === 1);

/* ---- holdings: Token-2022 counted in dev-reputation/cross-chain ---- */
check('holdings: Token-2022 program queried beyond wallet scan',
  (appJs.match(/TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb/g) || []).length >= 2 &&
  appJs.includes('SPL + Token-2022 positions > 0'));

/* ---- mobile CSS ---- */
check('css: no rule hides the 3rd table column',
  !/nth-child\(3\)[^}]*display:none/.test(css));
check('css: wide tables scroll sideways, compare stays fixed table',
  /table\{display:block;overflow-x:auto/.test(css) &&
  css.includes('.compare-table{display:table}'));
check('css: badges and tags wrap instead of stretching the view',
  /\.badge\{[^}]*white-space:normal/.test(css) &&
  /\.tag\{[^}]*white-space:normal/.test(css) &&
  /\.panel-head\{[^}]*flex-wrap:wrap/.test(css));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
