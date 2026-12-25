// Phase 6 (v2.0) live-watch tests — scheduler decisions, signature
// dedupe, live event shaping, analyst compare/changed/insiders,
// report-card model (incl. UNKNOWN fields), common-funder grouping.
// Pure logic only; fixtures shaped like real scan/RPC data.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const A = require('../app.js');
let pass = 0, fail = 0;
const check = (n, c) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n); } };

const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const POPCAT = '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr';
const WALLET = 'W'.repeat(44);
const FUNDER = 'F'.repeat(44);

/* ---- Live Watch scheduler decisions ---- */
check('live: default interval is 120s', A.LIVE_WATCH_DEFAULT_INTERVAL_MS === 120000);
check('live decision: off stays off',
  A.liveWatchDecision({ enabled: false, running: false, hidden: false, nowMs: 1000, nextRunAtMs: 0 }).action === 'off');
check('live decision: running blocks overlap',
  A.liveWatchDecision({ enabled: true, running: true, hidden: false, nowMs: 1000, nextRunAtMs: 0 }).action === 'running');
const wait = A.liveWatchDecision({ enabled: true, running: false, hidden: false, nowMs: 1000, nextRunAtMs: 61000 });
check('live decision: wait with countdown ms', wait.action === 'wait' && wait.msUntil === 60000);
check('live decision: due + hidden skips cycle',
  A.liveWatchDecision({ enabled: true, running: false, hidden: true, nowMs: 1000, nextRunAtMs: 500 }).action === 'skip-hidden');
check('live decision: due + visible runs',
  A.liveWatchDecision({ enabled: true, running: false, hidden: false, nowMs: 1000, nextRunAtMs: 500 }).action === 'run');

/* ---- Event dedupe by signature ---- */
const ev = (sig) => ({ key: A.liveEventKey(WALLET, sig, 'swap:sell'), title: sig });
const dedup1 = A.dedupeLiveEvents([ev('s1'), ev('s2'), ev('s1')], []);
check('dedupe: same signature+kind never alerts twice in one batch',
  dedup1.fresh.length === 2 && dedup1.seen.length === 2);
const dedup2 = A.dedupeLiveEvents([ev('s1'), ev('s3')], dedup1.seen);
check('dedupe: seen signatures filtered on later cycles',
  dedup2.fresh.length === 1 && dedup2.fresh[0].title === 's3');
const dedupCap = A.dedupeLiveEvents([ev('a'), ev('b'), ev('c'), ev('d')], [], 3);
check('dedupe: seen list capped, oldest dropped',
  dedupCap.seen.length === 3 && !dedupCap.seen.includes(ev('a').key));

/* ---- Live wallet events ---- */
const sig = { signature: 'sig123', blockTime: Math.floor(Date.now() / 1000) - 60 };
const sell = A.liveWalletEvent({ wallet: WALLET, label: 'watched dev', sig,
  cls: { kind: 'swap', subtype: 'sell', label: 'Swap sell (DEX evidence)',
    evidence: 'Sent 100 of X; received 1 SOL. Token out + asset in = sell evidence.' } });
check('live event: swap sell alerts with tx evidence link',
  sell && sell.severity === 'warning' && sell.evidenceUrl.includes('sig123') &&
  /swap-like sell/.test(sell.title));
const transfer = A.liveWalletEvent({ wallet: WALLET, label: 'watched dev', sig,
  cls: { kind: 'transfer', subtype: 'transfer', label: 'Transfer out / distribution',
    evidence: 'Sent 100 of X with no asset received back.' } });
check('live event: transfer alerts but is never called a sale',
  transfer && /not a confirmed sale/.test(transfer.detail) &&
  !/confirmed sale evidence/.test(transfer.title));
check('live event: buy/receive/burn do not alert',
  A.liveWalletEvent({ wallet: WALLET, sig, cls: { kind: 'swap', subtype: 'buy', label: 'Swap buy', evidence: '' } }) === null &&
  A.liveWalletEvent({ wallet: WALLET, sig, cls: { kind: 'receive', subtype: 'receive', label: 'Receive', evidence: '' } }) === null &&
  A.liveWalletEvent({ wallet: WALLET, sig, cls: { kind: 'burn', subtype: 'burn', label: 'Burn', evidence: '' } }) === null);
const liqOut = A.liveWalletEvent({ wallet: WALLET, label: 'dev', sig,
  cls: { kind: 'liquidity', subtype: 'liquidity-ish (remove/rebalance)',
    label: 'Liquidity-ish (remove/rebalance)', evidence: 'Liquidity instruction evidence.' } });
check('live event: liquidity-ish removal alerts, not confirmed withdrawal',
  liqOut && /not a confirmed pool withdrawal/.test(liqOut.detail));
const revival = A.liveRevivalEvent({ wallet: WALLET, label: 'quiet dev', sig, gapDays: 45 });
check('live event: revival is critical with gap stated',
  revival && revival.severity === 'critical' && /45 days/.test(revival.detail));

/* ---- Live token risk events ---- */
check('token risk: baseline score does not alert',
  A.liveTokenRiskEvent({ mint: BONK, symbol: 'BONK', prevScore: null, currScore: 90, category: 'Critical' }) === null);
check('token risk: small move does not alert',
  A.liveTokenRiskEvent({ mint: BONK, symbol: 'BONK', prevScore: 40, currScore: 48, category: 'Elevated' }) === null);
const crossed = A.liveTokenRiskEvent({ mint: BONK, symbol: 'BONK', prevScore: 55, currScore: 63, category: 'High' });
check('token risk: crossing into High alerts with delta',
  crossed && crossed.severity === 'warning' && /55 → 63/.test(crossed.title) &&
  /not a rug probability/.test(crossed.detail));
const jumped = A.liveTokenRiskEvent({ mint: BONK, symbol: 'BONK', prevScore: 20, currScore: 82, category: 'Critical' });
check('token risk: jump into Critical is critical severity',
  jumped && jumped.severity === 'critical');

/* ---- Analyst intent parsing ---- */
const cmp = A.parseAnalystIntent(`compare ${BONK} vs ${POPCAT}`, null, null);
check('analyst intent: typed compare parses both mints',
  cmp.type === 'compare' && cmp.mintA === BONK && cmp.mintB === POPCAT);
const cmpBox = A.parseAnalystIntent('Compare this token vs the compare mint', BONK, POPCAT);
check('analyst intent: compare box fills second mint',
  cmpBox.type === 'compare' && cmpBox.mintA === BONK && cmpBox.mintB === POPCAT);
check('analyst intent: compare without second mint is incomplete, not guessed',
  A.parseAnalystIntent('compare this token', BONK, null).type === 'compare-incomplete');
check('analyst intent: what changed routed',
  A.parseAnalystIntent('What changed since my last scan?', BONK, null).type === 'changed');
check('analyst intent: insiders routed',
  A.parseAnalystIntent('Who are the insiders and biggest holders?', BONK, null).type === 'insiders');
check('analyst intent: unknown question stays unknown',
  A.parseAnalystIntent('Will this moon tomorrow?', BONK, null).type === 'unknown');
const unknownAns = A.analystAnswer('Will this moon tomorrow?', [
  { topic: 'risk', claim: 'x', url: 'https://example.invalid' }]);
check('analyst: unknown question gets capability list, no evidence dump',
  unknownAns.unknown === true && unknownAns.lines.length === 0 &&
  /compare/i.test(unknownAns.verdict) && /not an LLM/.test(unknownAns.verdict));
const lockAns = A.analystAnswer('when does liquidity unlock?', [
  { topic: 'lock', claim: 'lock line', url: 'https://example.invalid' },
  { topic: 'risk', claim: 'risk line', url: 'https://example.invalid' }]);
check('analyst: known topic still routed to its evidence',
  lockAns.lines.length === 1 && lockAns.lines[0].topic === 'lock');

/* ---- Compare summary ---- */
const riskOf = (total, conc) => ({ total, category: total >= 60 ? 'High' : 'Elevated',
  confidence: 'High', factors: [
    { name: 'Authority risk', score: 0, max: 25, evidence: 'revoked' },
    { name: 'Holder concentration', score: conc, max: 30, evidence: 'top10 evidence' },
    { name: 'Liquidity depth', score: 5, max: 20, evidence: 'pool evidence' },
    { name: 'Sell pressure (24h)', score: 3, max: 15, evidence: 'buys vs sells' },
    { name: 'Token age', score: 1, max: 10, evidence: 'old pool' }] });
const summary = A.buildCompareSummary(
  { mint: BONK, symbol: 'BONK', risk: riskOf(35, 11), liquidityUsd: 200000,
    top10: 30.5, insiderPct: 0, lockStatus: 'NO LOCKERS FOUND', totalHolders: 800000 },
  { mint: POPCAT, symbol: 'POPCAT', risk: riskOf(62, 24), liquidityUsd: null,
    top10: null, insiderPct: 12.25, lockStatus: 'UNKNOWN', totalHolders: null });
check('compare: lower observed risk named with both scores',
  /BONK shows lower observed risk \(35 vs 62/.test(summary.verdict) &&
  /not "safe"/.test(summary.verdict));
check('compare: missing values render UNKNOWN, never filled',
  summary.rows.some((r) => r.label === 'Deepest-pool liquidity' && r.b === 'UNKNOWN') &&
  summary.rows.some((r) => r.label === 'Total holders' && r.b === 'UNKNOWN'));
check('compare: factor rows carry per-factor evidence',
  summary.rows.some((r) => r.label === 'Holder concentration' &&
    r.a === '11/30' && r.b === '24/30' && /top10 evidence/.test(r.evidence)));
const summaryUnknown = A.buildCompareSummary(
  { symbol: 'AAA', risk: null }, { symbol: 'BBB', risk: riskOf(50, 10) });
check('compare: UNKNOWN risk makes no lower-risk call',
  /no lower-risk call/.test(summaryUnknown.verdict));

/* ---- What changed ---- */
const snapDiff = { available: true, baseline: false,
  entered: [{ owner: 'E'.repeat(44), pct: 2.5, insider: true }],
  exited: [{ owner: 'X'.repeat(44), pct: 3.1, insider: false }],
  changed: [{ owner: 'C'.repeat(44), from: 5, to: 6.25, delta: 1.25, insider: false }],
  verdict: 'Top-holder list vs snapshot 2.0h earlier: 1 entered, 1 left.' };
const changed = A.buildWhatChanged({ symbol: 'BONK', mint: BONK,
  prevScan: { risk: 35, top10: 30, liquidityUsd: 200000, totalHolders: 800000,
    insiderPct: 0, at: Date.now() - 7200000 },
  curr: { risk: 52, top10: 38.5, liquidityUsd: 120000, totalHolders: 805000,
    insiderPct: 4.5 },
  snapshotDiff: snapDiff });
check('what changed: score/liquidity/holder deltas with receipts',
  changed.baseline === false &&
  changed.lines.some((l) => /35 → 52\/100 \(\+17\)/.test(l.claim)) &&
  changed.lines.some((l) => /entered top holders/i.test(l.claim)) &&
  changed.lines.some((l) => /not proof of a sale/.test(l.claim)) &&
  changed.lines.every((l) => l.url));
const changedBase = A.buildWhatChanged({ symbol: 'BONK', mint: BONK,
  prevScan: null, curr: { risk: 35 },
  snapshotDiff: { available: false, baseline: true, entered: [], exited: [],
    changed: [], verdict: 'Baseline saved.' } });
check('what changed: no previous scan = honest baseline, nothing invented',
  changedBase.baseline === true &&
  changedBase.lines.some((l) => /baseline/i.test(l.claim)) &&
  /no previous full scan/i.test(changedBase.verdict));

/* ---- Insiders answer ---- */
const rcInsiders = { creator: FUNDER, totalHolders: 5000, topHolders: [
  { owner: 'A'.repeat(44), pct: 12.5, insider: true },
  { owner: 'B'.repeat(44), pct: 8, insider: false },
  { owner: 'C'.repeat(44), pct: 3, insider: true }] };
const insiders = A.buildInsiderAnswer({ mint: BONK, symbol: 'BONK', rc: rcInsiders,
  graph: { verdict: 'Graph pattern only.' } });
check('insiders: flagged count/share + biggest holders with receipts',
  insiders.available && insiders.insiderCount === 2 &&
  Math.abs(insiders.insiderPct - 15.5) < 1e-9 &&
  insiders.lines.some((l) => /#1 holder/.test(l.claim) && /12\.500%/.test(l.claim)) &&
  insiders.lines.every((l) => l.url));
const insidersUnknown = A.buildInsiderAnswer({ mint: BONK, symbol: 'BONK', rc: null });
check('insiders: missing RugCheck data = UNKNOWN, not invented',
  !insidersUnknown.available && /UNKNOWN/.test(insidersUnknown.verdict));

/* ---- Report card model ---- */
const model = A.reportCardModel({ mint: BONK, name: 'Bonk', symbol: 'BONK',
  scannedAt: '2026-12-23T12:00:00.000Z',
  mintInfo: { mintAuthority: null, freezeAuthority: 'SomeAuthority' },
  risk: { total: 47, category: 'Elevated', confidence: 'Medium', factors: [
    { name: 'Authority risk', score: 10, max: 25, evidence: 'freeze present' },
    { name: 'Holder concentration', score: 17, max: 30, evidence: 'top10 45%',
      top1: 20.5, top10: 45.25 },
    { name: 'Liquidity depth', score: 18, max: 20, evidence: 'thin pool' },
    { name: 'Sell pressure (24h)', score: 2, max: 15, evidence: 'calm' }] },
  dex: { deepest: { liquidity: { usd: 12345 }, priceUsd: '0.0000021' } },
  rugcheck: { totalHolders: 812345 },
  lock: { lockStatus: 'NO LOCKERS FOUND' },
  insider: { available: true, insiderPct: 3.75 } });
check('report card: real scan numbers carried through',
  model.scoreLabel === '47/100' && model.top10Label === '45.25%' &&
  model.liquidityLabel === '$12.35K' && model.mintAuthorityLabel === 'Revoked' &&
  model.freezeAuthorityLabel === 'Present' && model.totalHoldersLabel === '812,345');
check('report card: top factors ranked by severity ratio',
  model.factors[0].name === 'Liquidity depth' && model.factors.length === 3);
const emptyModel = A.reportCardModel(null);
check('report card: incomplete scan shows UNKNOWN fields',
  emptyModel.score === null && emptyModel.scoreLabel === 'UNKNOWN' &&
  emptyModel.liquidityLabel === 'UNKNOWN' && emptyModel.top10Label === 'UNKNOWN' &&
  emptyModel.lockStatus === 'UNKNOWN' && emptyModel.factors.length === 0);
const cardText = A.reportCardText(model);
check('report text: disclaimer + transfer rule + evidence link present',
  /not financial advice/.test(cardText) && /transfer is not a sale/.test(cardText) &&
  cardText.includes(BONK) && /47\/100/.test(cardText));
check('report text: UNKNOWN model stays honest in text form',
  /UNKNOWN/.test(A.reportCardText(emptyModel)));

/* ---- Common-funder check ---- */
const transferTx = { transaction: { message: {
  accountKeys: [{ pubkey: FUNDER, signer: true }, { pubkey: WALLET, signer: false }],
  instructions: [{ programId: '11111111111111111111111111111111',
    parsed: { type: 'transfer',
      info: { source: FUNDER, destination: WALLET, lamports: 500000000 } } }] } },
  meta: { innerInstructions: [] } };
const funder1 = A.funderCandidateFromTx(transferTx, WALLET);
check('funder: SOL transfer source is the candidate with amount evidence',
  funder1.funder === FUNDER && funder1.kind === 'sol-transfer' &&
  /0\.5 SOL/.test(funder1.evidence));
const feeTx = { transaction: { message: {
  accountKeys: [{ pubkey: FUNDER, signer: true }, { pubkey: WALLET, signer: false }],
  instructions: [{ programId: 'SomeProgram',
    parsed: { type: 'initializeAccount', info: { account: WALLET } } }] } },
  meta: { innerInstructions: [] } };
const funder2 = A.funderCandidateFromTx(feeTx, WALLET);
check('funder: fee payer is weakest candidate, labelled as such',
  funder2.funder === FUNDER && funder2.kind === 'fee-payer' &&
  /weakest/.test(funder2.evidence));
const selfTx = { transaction: { message: {
  accountKeys: [{ pubkey: WALLET, signer: true }], instructions: [] } },
  meta: { innerInstructions: [] } };
check('funder: self-funded earliest tx = UNKNOWN, not guessed',
  A.funderCandidateFromTx(selfTx, WALLET).funder === null &&
  A.funderCandidateFromTx(null, WALLET).funder === null);
const grouped = A.groupCommonFunders([
  { owner: 'A'.repeat(44), pct: 6, funder: FUNDER, kind: 'sol-transfer' },
  { owner: 'B'.repeat(44), pct: 4.5, funder: FUNDER, kind: 'fee-payer' },
  { owner: 'C'.repeat(44), pct: 2, funder: 'G'.repeat(44), kind: 'sol-transfer' },
  { owner: 'D'.repeat(44), pct: 1, funder: null, kind: null }]);
check('funder grouping: 2+ sharing a funder grouped with combined %',
  grouped.groups.length === 1 && grouped.groups[0].members.length === 2 &&
  Math.abs(grouped.groups[0].combinedPct - 10.5) < 1e-9 &&
  grouped.unknown === 1);
check('funder grouping: verdict is pattern-not-proof with bounds stated',
  /not proof of one operator/.test(grouped.verdict) &&
  /max 4 owners/.test(grouped.bounds));
const ungrouped = A.groupCommonFunders([
  { owner: 'A'.repeat(44), pct: 6, funder: FUNDER, kind: 'sol-transfer' }]);
check('funder grouping: single holder never forms a group',
  ungrouped.groups.length === 0 && /No shared funder/.test(ungrouped.verdict));
check('funder grouping: nothing checked = not run, honest',
  A.groupCommonFunders([]).available === false);

/* Compare table must fit phone width: auto table layout let the
   evidence column push token B off-screen (found in demo capture). */
import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
check('compare table: fixed layout so both token columns fit on phones',
  /\.compare-table\{table-layout:fixed\}/.test(css) &&
  /\.compare-table th,\.compare-table td\{[^}]*overflow-wrap:anywhere/.test(css));
check('compare table: no global mobile 3rd-column hide; wide tables scroll, compare stays table',
  !/nth-child\(3\)[^}]*display:none/.test(css) &&
  /table\{display:block;overflow-x:auto/.test(css) &&
  css.includes('.compare-table{display:table}'));
check('module runner: grid track cannot blow out past phone width',
  /\.module-runner\{[^}]*grid-template-columns:minmax\(0,1fr\)/.test(css) &&
  /\.module-runner>\*\{min-width:0\}/.test(css));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
