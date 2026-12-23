// Phase 5 (v1.9) evidence-depth tests — insider graph, holder snapshots,
// GeckoTerminal OHLCV parsing/alignment. Pure logic only, sample data shaped
// like the real RugCheck / GeckoTerminal responses verified 23 Dec 2026.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const A = require('../app.js');
let pass = 0, fail = 0;
const check = (n, c) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n); } };

const MINT = 'M'.repeat(44);
const W1 = 'A'.repeat(44), W2 = 'B'.repeat(44), W3 = 'C'.repeat(44),
      CREATOR = 'D'.repeat(44), CAND = 'E'.repeat(44);

/* ---- insider graph ---- */
const rcGraph = { mint: MINT, creator: CREATOR, totalHolders: 9000,
  topHolders: [
    { owner: W1, address: 'T1', pct: 12.5, insider: true },
    { owner: W2, address: 'T2', pct: 8, insider: false },
    { owner: CREATOR, address: 'T3', pct: 3, insider: false },
  ],
  insiderNetworks: [[W1, W2, W3]] };
const g = A.buildInsiderGraph({ mint: MINT, symbol: 'TKN', rc: rcGraph,
  creatorCandidates: [{ address: CAND, confidence: 'Medium' }] });
check('graph: available with token+holders+creator+candidate+network nodes',
  g.available && g.nodes.length === 6);
check('graph: creator who also holds is one merged node',
  g.nodes.filter((n) => n.address === CREATOR).length === 1 &&
  g.nodes.find((n) => n.address === CREATOR).kinds.includes('holder') &&
  g.nodes.find((n) => n.address === CREATOR).kinds.includes('creator'));
check('graph: holds + creator + candidate edges present',
  g.edges.some((e) => e.kind === 'holds' && e.from === W1) &&
  g.edges.some((e) => e.kind === 'creator') &&
  g.edges.some((e) => e.kind === 'candidate' && e.from === CAND));
check('graph: insider network parsed into co-membership edges',
  g.networkState === 'parsed' && g.networkEdges === 3 &&
  g.edges.filter((e) => e.kind === 'network').length === 3);
check('graph: verdict names no bundler and denies proof',
  /no bundler is named/.test(g.verdict) && /not proven/.test(g.verdict));
check('graph: insider flag carried onto node',
  g.nodes.find((n) => n.address === W1).insider === true);

const gNull = A.buildInsiderGraph({ mint: MINT, symbol: 'TKN',
  rc: { ...rcGraph, insiderNetworks: null } });
check('graph: null insiderNetworks (real BONK shape) = none, still drawn',
  gNull.available && gNull.networkState === 'none' && gNull.networkEdges === 0 &&
  /no insider networks/.test(gNull.verdict));

const gWeird = A.buildInsiderGraph({ mint: MINT, symbol: 'TKN',
  rc: { ...rcGraph, insiderNetworks: [{ mystery: 123, score: 9 }] } });
check('graph: unrecognised network shape labelled UNKNOWN, not guessed',
  gWeird.networkState === 'unrecognised' && gWeird.networkEdges === 0 &&
  /UNKNOWN/.test(gWeird.verdict));

const gObjNet = A.buildInsiderGraph({ mint: MINT, symbol: 'TKN',
  rc: { ...rcGraph, insiderNetworks: [{ wallets: [W1, W2] }] } });
check('graph: object-shaped network {wallets:[...]} parsed',
  gObjNet.networkState === 'parsed' && gObjNet.networkEdges === 1);

const gNone = A.buildInsiderGraph({ mint: MINT, symbol: 'TKN', rc: null });
check('graph: no RugCheck data = unavailable UNKNOWN, no invented graph',
  !gNone.available && /UNKNOWN/.test(gNone.verdict));

const pos = A.graphLayout(g.nodes);
check('graph layout: token centred, ring nodes placed',
  pos.get(MINT).x === 50 && pos.get(MINT).y === 50 && pos.size === g.nodes.length);

/* ---- holder snapshots ---- */
const snapRc1 = { totalHolders: 5000, topHolders: [
  { owner: W1, pct: 10, insider: true },
  { owner: W1, pct: 2.5, insider: false },
  { owner: W2, pct: 8, insider: false },
  { owner: W3, pct: 1, insider: false },
  { owner: null, address: null, pct: 5 },
  { owner: CREATOR, pct: 'bad' },
] };
const snap1 = A.holderSnapshotFromRc(snapRc1, 1000000);
check('snapshot: duplicate owner merged, bad rows dropped, sorted',
  snap1.holders.length === 3 && snap1.holders[0].owner === W1 &&
  snap1.holders[0].pct === 12.5 && snap1.holders[0].insider === true &&
  snap1.totalHolders === 5000);
check('snapshot: no top holders = null, not fabricated',
  A.holderSnapshotFromRc({ topHolders: [] }) === null &&
  A.holderSnapshotFromRc(null) === null);

const base = A.diffHolderSnapshots(null, snap1);
check('snapshot diff: first scan is honest baseline',
  !base.available && base.baseline && /Baseline/.test(base.verdict) &&
  /later scan/.test(base.verdict));

const snap2 = A.holderSnapshotFromRc({ totalHolders: 5200, topHolders: [
  { owner: W1, pct: 9, insider: true },
  { owner: W2, pct: 8, insider: false },
  { owner: CAND, pct: 4, insider: false },
] }, 1000000 + 26 * 3600000);
const diff = A.diffHolderSnapshots(snap1, snap2);
check('snapshot diff: entered/exited/changed computed',
  diff.available && diff.entered.length === 1 && diff.entered[0].owner === CAND &&
  diff.exited.length === 1 && diff.exited[0].owner === W3 &&
  diff.changed.length === 1 && diff.changed[0].owner === W1 &&
  Math.abs(diff.changed[0].delta + 3.5) < 1e-9 && diff.unchangedCount === 1);
check('snapshot diff: leaving top list not claimed as sale/exit proof',
  /not proof of a full exit or a sale/.test(diff.verdict));
const diffNone = A.diffHolderSnapshots(null, null);
check('snapshot diff: missing data UNKNOWN',
  !diffNone.available && !diffNone.baseline && /UNKNOWN/.test(diffNone.verdict));

/* ---- GeckoTerminal OHLCV ---- */
const gtJson = { data: { attributes: { ohlcv_list: [
  [3000, 3, 3.5, 2.5, 3.2, 100],
  [1000, 1, 1.5, 0.5, 1.2, 50],
  [2000, 2, 2.5, 1.5, 2.2, 75],
  [2000, 2, 2.5, 1.5, 2.25, 80],
  ['bad', 1, 1, 1, 1, 1],
  [4000, 0, 0, 0, 0, 0],
  [5000, 5, 5, 5, -1, 5],
] } } };
const candles = A.parseGeckoOhlcv(gtJson);
check('ohlcv: parsed, sorted asc, deduped, bad rows filtered',
  candles.length === 3 && candles[0].at === 1000 && candles[2].at === 3000 &&
  candles[1].close === 2.25);
check('ohlcv: garbage payload = empty, not invented',
  A.parseGeckoOhlcv(null).length === 0 &&
  A.parseGeckoOhlcv({ data: {} }).length === 0);

const ctx = A.priceContextFromCandles(candles);
check('price context: change/range from real candles',
  ctx.available && ctx.count === 3 &&
  Math.abs(ctx.changePct - ((3.2 - 1.2) / 1.2) * 100) < 1e-9 &&
  ctx.high === 3.5 && ctx.low === 0.5 && /not a point-in-time backtest/.test(ctx.verdict));
check('price context: empty = UNKNOWN honest',
  !A.priceContextFromCandles([]).available &&
  /UNKNOWN/.test(A.priceContextFromCandles([]).verdict));

const aligned = A.alignEventsWithPrice(
  [{ at: 500, title: 'before window' },
   { at: 2500, title: 'between candles' },
   { at: 3000, title: 'on candle' },
   { at: 3000 + 100000, title: 'long after window' }],
  candles);
check('align: no look-ahead — before-window event price UNKNOWN',
  aligned[0].priceClose === null);
check('align: between candles uses at-or-before close',
  Math.abs(aligned[1].priceClose - 2.25) < 1e-9 && aligned[1].priceAt === 2000);
check('align: on-candle event uses that close',
  Math.abs(aligned[2].priceClose - 3.2) < 1e-9);
check('align: far-after-window event price UNKNOWN, not stale-filled',
  aligned[3].priceClose === null);
check('align: no candles = all UNKNOWN',
  A.alignEventsWithPrice([{ at: 2000 }], [])[0].priceClose === null);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
