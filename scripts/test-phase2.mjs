// SOLWATCH Phase 2 unit tests — pure logic, synthetic parsed txs, no network.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { classifyTx, instructionEvidence, extractTxActors, creatorCandidates,
  coordinatedActivity, devReputation } = require('../app.js');

let pass = 0, fail = 0;
const check = (name, cond) => {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};

const W = 'Wa11et1111111111111111111111111111111111111';
const MINT = 'Mint111111111111111111111111111111111111111';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const RAYDIUM = '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8';
// Public on-chain SPL Token program address (well-known, not a secret).
const SPL_PROGRAM_ADDRESS = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';

function tx({ preSol = 2, postSol = 2, fee = 5000, preTok = [], postTok = [],
  instructions = [], inner = [], err = null }) {
  return {
    transaction: { message: {
      accountKeys: [{ pubkey: W, signer: true }, { pubkey: 'Other111111111111111111111111111111111111' }],
      instructions } },
    meta: { err, fee,
      preBalances: [preSol * 1e9, 0], postBalances: [postSol * 1e9, 0],
      preTokenBalances: preTok, postTokenBalances: postTok,
      innerInstructions: inner.length ? [{ index: 0, instructions: inner }] : [] },
  };
}
const bal = (mint, amt, owner = W) => ({ owner, mint, uiTokenAmount: { uiAmount: amt } });
const ix = (programId, type, info = {}) => ({ programId, parsed: type ? { type, info } : undefined });

// --- classification ---
const sellDex = classifyTx(tx({
  preSol: 1, postSol: 1.5,
  preTok: [bal(MINT, 1000)], postTok: [bal(MINT, 0)],
  instructions: [ix(RAYDIUM, null)],
  inner: [ix(SPL_PROGRAM_ADDRESS, 'transferChecked', { mint: MINT })],
}), W);
check('dex sell kind/subtype', sellDex.kind === 'swap' && sellDex.subtype === 'sell');
check('dex sell high confidence + route', sellDex.confidence === 'High' && sellDex.dexNames.includes('Raydium AMM v4'));

const sellPlain = classifyTx(tx({
  preSol: 1, postSol: 1.5, preTok: [bal(MINT, 1000)], postTok: [bal(MINT, 200)],
}), W);
check('plain swap-like sell medium', sellPlain.kind === 'swap' && sellPlain.confidence === 'Medium');

const buyDex = classifyTx(tx({
  preSol: 2, postSol: 1.5, preTok: [], postTok: [bal(MINT, 500)],
  instructions: [ix(RAYDIUM, null)],
}), W);
check('dex buy not sell', buyDex.kind === 'swap' && buyDex.subtype === 'buy');

const possibleBuy = classifyTx(tx({
  preSol: 2, postSol: 1.5, postTok: [bal(MINT, 500)],
}), W);
check('possible buy labelled receive', possibleBuy.kind === 'receive' && possibleBuy.subtype === 'buy');

const transfer = classifyTx(tx({ postSol: 2 - 5000 / 1e9,
  preTok: [bal(MINT, 1000)], postTok: [bal(MINT, 0)],
  instructions: [ix(SPL_PROGRAM_ADDRESS, 'transferChecked', { mint: MINT })],
}), W);
check('transfer never sale', transfer.kind === 'transfer' && /NOT counted as a sale/.test(transfer.evidence));

const burn = classifyTx(tx({ postSol: 2 - 5000 / 1e9,
  preTok: [bal(MINT, 1000)], postTok: [bal(MINT, 0)],
  instructions: [ix(SPL_PROGRAM_ADDRESS, 'burnChecked', { mint: MINT })],
}), W);
check('burn classified', burn.kind === 'burn' && burn.confidence === 'High');

const liq = classifyTx(tx({
  preTok: [bal(MINT, 1000), bal(USDC, 100)],
  postTok: [bal(MINT, 0), bal(USDC, 0), bal('LPmint11111111111111111111111111111111111', 50)],
  instructions: [ix(RAYDIUM, 'deposit')],
}), W);
check('liquidity-ish classified', liq.kind === 'liquidity');

const failed = classifyTx(tx({ err: { InstructionError: [0, 'Custom'] },
  preTok: [bal(MINT, 1000)], postTok: [bal(MINT, 0)] }), W);
check('failed tx no sale', failed.kind === 'unknown' && /failed/i.test(failed.label));

const feeOnly = classifyTx(tx({ preSol: 1, postSol: 1 - 5000 / 1e9,
  postTok: [bal(MINT, 10)] }), W);
check('fee-only dip not a buy', feeOnly.kind === 'receive' && feeOnly.subtype === 'receive');

const receive = classifyTx(tx({ postTok: [bal(MINT, 10)] }), W);
check('airdrop receive', receive.kind === 'receive' && receive.subtype === 'receive');

// reputation excludes buys
const rep = devReputation({ activity: { score: 10, in24h: 0, last: Date.now() / 1000, revivalGapDays: null },
  classified: [{ cls: buyDex }, { cls: buyDex }], holdingsCount: 1, sol: 1 });
check('reputation ignores buys as sells', rep.swaps === 0);

// --- instruction evidence / actors ---
const ev = instructionEvidence(tx({ instructions: [ix(SPL_PROGRAM_ADDRESS, 'initializeMint', { mint: MINT })],
  inner: [ix(SPL_PROGRAM_ADDRESS, 'mintToChecked', { mint: MINT })] }));
check('mint init/mintTo detected', ev.mintInit && ev.mintTo);
const actors = extractTxActors(tx({
  instructions: [ix(SPL_PROGRAM_ADDRESS, 'mintToChecked', { mint: MINT, authority: 'Auth1111111111111111111111111111111111111' })],
}), MINT);
check('fee payer + authority extracted', actors.feePayer === W && actors.authorities.length === 1);

// --- creator candidates ---
const now = 1_800_000_000;
const dex = { deepest: { dexId: 'raydium', pairAddress: 'Pair1111111111111111111111111111111111111',
  pairCreatedAt: now * 1000 } };
const creationTx = tx({ instructions: [ix(SPL_PROGRAM_ADDRESS, 'initializeMint', { mint: MINT })],
  inner: [ix(SPL_PROGRAM_ADDRESS, 'mintToChecked', { mint: MINT, authority: W })] });
const cc = creatorCandidates({ mintInfo: { mintAuthority: null, freezeAuthority: null },
  dex, mint: MINT, earliestSig: { blockTime: now + 3600, signature: 'sig1' },
  earliestTx: creationTx, sigWindow: '12 signatures paged' });
check('creation-like candidate high', cc.candidates.length === 1 && cc.candidates[0].confidence === 'High');
check('creator disclaimer present', /does not claim/.test(cc.disclaimer));
check('revoked authority note', cc.notes.some((n) => /revoked/.test(n)));

const cc2 = creatorCandidates({
  mintInfo: { mintAuthority: 'Auth1111111111111111111111111111111111111',
    freezeAuthority: 'Freez111111111111111111111111111111111111' },
  dex: null, mint: MINT, earliestSig: null, earliestTx: null, sigWindow: '' });
check('authority candidates medium/low', cc2.candidates.length === 2 &&
  cc2.candidates[0].confidence === 'Medium');
check('no sigs honest note', cc2.notes.some((n) => /No mint signatures/.test(n)));

const cc3 = creatorCandidates({ mintInfo: { mintAuthority: null, freezeAuthority: null },
  dex, mint: MINT, earliestSig: { blockTime: now + 200 * 86400, signature: 'sig2' },
  earliestTx: tx({}), sigWindow: '3000 signatures paged, window-limited' });
check('far-from-pool fee payer low', cc3.candidates[0].confidence === 'Low' &&
  cc3.notes.some((n) => /may NOT be the creation/.test(n)));

// --- coordinated activity ---
const t0 = now;
const scans = {
  A: { at: t0 * 1000, label: 'Dev A', recentEvents: [
    { at: t0, kind: 'swap', subtype: 'sell', signature: 's1' },
    { at: t0 + 7200, kind: 'receive', subtype: 'receive', signature: 's2' }] },
  B: { at: t0 * 1000, label: 'Dev B', recentEvents: [
    { at: t0 + 1800, kind: 'transfer', subtype: 'transfer', signature: 's3' }] },
  C: { at: t0 * 1000, label: 'Dev C', recentEvents: [
    { at: t0 + 86400, kind: 'swap', subtype: 'sell', signature: 's4' }] },
};
const watch = [{ kind: 'wallet', address: 'A', label: 'Dev A' },
  { kind: 'wallet', address: 'B', label: 'Dev B' },
  { kind: 'wallet', address: 'C', label: 'Dev C' },
  { kind: 'token', address: 'T', label: 'TOK' }];
const coord = coordinatedActivity(scans, watch, t0 * 1000 + 1000);
check('cluster detected A+B', coord.available && coord.clusters.length >= 1 &&
  coord.clusters[0].labels.includes('Dev A') && coord.clusters[0].labels.includes('Dev B'));
check('cluster kinds sell/transfer', coord.clusters[0].kinds.includes('sell') &&
  coord.clusters[0].kinds.includes('transfer'));
check('cluster not proof wording', /not proof|Pattern only/.test(coord.verdict));

const coordNone = coordinatedActivity(
  { A: scans.A }, watch, t0 * 1000 + 1000);
check('needs 2 scanned wallets', coordNone.available === false && coordNone.clusters.length === 0);

const coordStale = coordinatedActivity(
  { A: { ...scans.A, at: (t0 - 30 * 86400) * 1000 }, B: scans.B },
  watch, t0 * 1000 + 1000);
check('stale scan excluded', coordStale.scannedWallets === 1 && coordStale.available === false);

const coordBuy = coordinatedActivity({
  A: { at: t0 * 1000, recentEvents: [{ at: t0, kind: 'swap', subtype: 'buy', signature: 'b1' }] },
  B: { at: t0 * 1000, recentEvents: [{ at: t0 + 60, kind: 'swap', subtype: 'buy', signature: 'b2' }] },
}, watch, t0 * 1000 + 1000);
check('buys do not form sell cluster', coordBuy.clusters.length === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
