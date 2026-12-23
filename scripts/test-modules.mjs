// Phase 4 module tests — pure logic for the 12-module live port.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const A = require('../app.js');
let pass = 0, fail = 0;
const check = (n, c) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n); } };
const now = 1800000000;
const rc = { mint: 'M', creator: 'CreatorWallet', totalHolders: 5000,
  totalMarketLiquidity: 100000,
  lockers: { a: { type: 'jupiter_locker', unlockDate: now + 86400 * 10, usdcLocked: 30000, uri: 'https://x' },
             b: { type: 'raydium_locker', unlockDate: 0, usdcLocked: 20000 } },
  topHolders: [{ owner: 'W1', pct: 12, insider: true }, { owner: 'W2', pct: 8, insider: false }],
  graphInsidersDetected: 1, insiderNetworks: [{}], launchpad: 'pumpfun', risks: [] };
const lock = A.lpLockAnalysis(rc, now);
check('lock: pct + next unlock + no-date labelled', lock.lockedPct === 50 &&
  Math.round(lock.daysToUnlock) === 10 && lock.noDateCount === 1);
check('lock: unavailable honest', A.lpLockAnalysis(null).lockStatus === 'UNKNOWN');
check('lock: no lockers honest', /no LP locker/.test(A.lpLockAnalysis({ lockers: {} }, now).verdict));
const ins = A.insiderAnalysis(rc);
check('insider: pct counted', ins.insiderCount === 1 && ins.insiderPct === 12 && ins.top10Pct === 20);
const dexAmm = { pairs: [{ dexId: 'raydium', pairAddress: 'P', url: 'u', pairCreatedAt: (now - 86400) * 1000, liquidity: { usd: 5000 }, priceChange: { h24: -50 } }],
  deepest: null }; dexAmm.deepest = dexAmm.pairs[0];
check('launchpad graduated observed', /Graduated/.test(A.launchpadAnalysis(rc, dexAmm).stage));
check('launchpad pre-grad no invented %', /NOT invented/.test(
  A.launchpadAnalysis(rc, { pairs: [{ dexId: 'pumpfun' }] }).verdict));
check('launchpad unknown honest', A.launchpadAnalysis(null, null).stage === 'Unknown');
const overlap = A.smartMoneyOverlap({ mint: 'M', rc,
  watchItems: [{ kind: 'wallet', address: 'W1', label: 'Trader' }, { kind: 'wallet', address: 'W9' }],
  scans: { W9: { at: 1, recentEvents: [{ subtype: 'buy', kind: 'swap', signature: 'sig1', tokenIn: [{ mint: 'M' }] }] } } });
check('overlap: holder + buyer hits', overlap.hits.length === 2 && overlap.hits[1].recentBuys === 1);
check('overlap: empty list honest', !A.smartMoneyOverlap({ mint: 'M', watchItems: [], scans: {}, rc }).available);
const replay = A.dumpReplayTimeline({ mint: 'M', dex: dexAmm, earliest: null, sigs: [],
  alerts: [{ subject: 'M', at: now * 1000, severity: 'warning', title: 't', detail: 'd' }], scans: {} });
check('replay: sorted + not backtest claim', replay.events.length >= 2 && /NOT a point-in-time/.test(replay.verdict));
const lines = A.analystEvidence({ mint: 'M', symbol: 'T', risk: { total: 70, category: 'High', confidence: 'High' },
  mintInfo: { mintAuthority: 'X', freezeAuthority: null }, dex: dexAmm, rc, lock, insider: ins,
  launchpad: A.launchpadAnalysis(rc, dexAmm) });
check('analyst: receipt lines', lines.length >= 5 && lines.every((l) => l.url));
check('analyst: lock question routed', A.analystAnswer('when unlock?', lines).lines.every((l) => ['lock', 'liquidity'].includes(l.topic)));
const board = A.alertScoreboard(
  [{ severity: 'warning', title: 'a', subject: 'M', at: 1000 },
   { severity: 'info', title: 'b', subject: 'Z', at: 1000 }],
  { M: { at: 1000 + 3600000, risk: 30 } });
check('scoreboard: resolved + unresolved kept', board.resolvedCount === 1 &&
  /false alarm/.test(board.rows[0].outcome) && /unresolved/.test(board.rows[1].outcome));
check('scoreboard empty honest', /honestly empty/.test(A.alertScoreboard([], {}).verdict));
const delta = A.holderChurnDelta({ totalHolders: 1000, at: 0 }, { totalHolders: 1100, at: 3600000 });
check('holder delta real', delta.available && delta.delta === 100 && delta.perHour === 100);
check('holder delta baseline honest', !A.holderChurnDelta(null, { totalHolders: 5, at: 1 }).available);
check('all 12 run live: 3 live 9 partial 0 planned',
  A.ROADMAP_MODULES.filter((m) => m.status === 'live').length === 3 &&
  A.ROADMAP_MODULES.filter((m) => m.status === 'partial').length === 9 &&
  A.ROADMAP_MODULES.filter((m) => m.status === 'planned').length === 0);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
