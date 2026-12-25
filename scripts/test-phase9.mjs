// Phase 9 (v2.3) tests — indexed swap decoding via Helius Enhanced
// Transactions: evidence-graded classification (indexed-confirmed vs
// inferred), proxy /enhanced-tx validation/caps/sanitized errors,
// per-signature cache, Live Watch + backend Telegram titles, analyst /
// smart-money / dump-replay / coordinated consumption, UI labels.
// Fixtures follow official docs shape (type/source/events.swap with
// tokenInputs/tokenOutputs/nativeInput/nativeOutput, accountData
// rawTokenAmount+decimals, tokenTransfers/nativeTransfers). Mocked
// fetch/KV/Telegram throughout; no real ids or secrets.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const A = require('../app.js');
const B = await import('../proxy/alerts.mjs');
const worker = (await import('../proxy/worker.js')).default;
let pass = 0, fail = 0;
const check = (n, c) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n); } };

const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const POPCAT = '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const WALLET = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
const POOL = '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8';
// 64-byte base58 signature shape (official docs example signature).
const SIG = '4jzQxVTaJ4Fe4Fct9y1aaT9hmVyEjpCqE2bL8JMnuLZbzHZwaL4kZZvNEZ6bEj6fGmiAdCPjmNQHCf8v994PAgDf';
const SIG2 = '5jzQxVTaJ4Fe4Fct9y1aaT9hmVyEjpCqE2bL8JMnuLZbzHZwaL4kZZvNEZ6bEj6fGmiAdCPjmNQHCf8v994PAgDf';
const T0 = 1766400000;

const sellTx = { signature: SIG, type: 'SWAP', source: 'JUPITER',
  description: 'wallet swapped BONK for SOL', fee: 5000, feePayer: WALLET,
  timestamp: T0, nativeTransfers: [], tokenTransfers: [], accountData: [],
  events: { swap: {
    tokenInputs: [{ userAccount: WALLET, tokenAccount: 'ata1', mint: BONK,
      rawTokenAmount: { tokenAmount: '2500000000', decimals: 5 } }],
    tokenOutputs: [],
    nativeInput: null,
    nativeOutput: { account: WALLET, amount: '1500000000' },
    nativeFees: [], tokenFees: [], innerSwaps: [] } } };
const buyTx = { signature: SIG, type: 'SWAP', source: 'PUMP_FUN',
  fee: 5000, feePayer: WALLET, timestamp: T0,
  nativeTransfers: [], tokenTransfers: [], accountData: [],
  events: { swap: { tokenInputs: [],
    tokenOutputs: [{ userAccount: WALLET, tokenAccount: 'ata1', mint: POPCAT,
      rawTokenAmount: { tokenAmount: '400000000', decimals: 6 } }],
    nativeInput: { account: WALLET, amount: '2000000000' },
    nativeOutput: null } } };
const tokenTokenTx = { signature: SIG, type: 'SWAP', source: 'RAYDIUM',
  fee: 5000, feePayer: WALLET, timestamp: T0,
  nativeTransfers: [], tokenTransfers: [], events: {},
  accountData: [{ account: WALLET, nativeBalanceChange: -5000,
    tokenBalanceChanges: [
      { userAccount: WALLET, tokenAccount: 'a', mint: BONK,
        rawTokenAmount: { tokenAmount: '-100000000', decimals: 5 } },
      { userAccount: WALLET, tokenAccount: 'b', mint: USDC,
        rawTokenAmount: { tokenAmount: '225500000', decimals: 6 } },
      { userAccount: POOL, tokenAccount: 'c', mint: BONK,
        rawTokenAmount: { tokenAmount: '100000000', decimals: 5 } } ] }] };
// BONK -> USDC is non-quote out + quote in = sell; make a true
// token-to-token (BONK -> POPCAT) variant for the swap subtype.
const tokenToken2 = JSON.parse(JSON.stringify(tokenTokenTx));
tokenToken2.accountData[0].tokenBalanceChanges[1].mint = POPCAT;
const liqRemoveTx = { signature: SIG, type: 'REMOVE_LIQUIDITY',
  source: 'RAYDIUM', fee: 5000, feePayer: WALLET, timestamp: T0,
  events: {}, nativeTransfers: [],
  tokenTransfers: [
    { fromUserAccount: POOL, toUserAccount: WALLET, mint: BONK,
      rawTokenAmount: '500000000', decimals: 5 },
    { fromUserAccount: WALLET, toUserAccount: POOL, mint: POPCAT,
      rawTokenAmount: '1000000', decimals: 6 } ],
  accountData: [] };
const liqAddTx = { ...liqRemoveTx, type: 'ADD_LIQUIDITY' };
const transferTx = { signature: SIG, type: 'TRANSFER', source: 'SYSTEM_PROGRAM',
  fee: 5000, feePayer: WALLET, timestamp: T0, events: {},
  nativeTransfers: [],
  tokenTransfers: [{ fromUserAccount: WALLET, toUserAccount: POOL,
    mint: BONK, tokenAmount: 12345 }],
  accountData: [{ account: WALLET, nativeBalanceChange: -5000,
    tokenBalanceChanges: [{ userAccount: WALLET, tokenAccount: 'a',
      mint: BONK, rawTokenAmount: { tokenAmount: '-750000000', decimals: 5 } }] }] };

/* ---------------- app classification fixtures ---------------- */
const sell = A.classifyEnhancedTx(sellTx, WALLET);
check('enhanced sell: confirmed label, amounts, source, grade',
  sell && sell.kind === 'swap' && sell.subtype === 'sell' &&
  sell.evidenceGrade === 'indexed-confirmed' &&
  sell.label.startsWith('Confirmed swap — sold 25.00K BONK for 1.5 SOL via Jupiter') &&
  sell.tokenOut[0].mint === BONK && sell.tokenOut[0].amount === 25000 &&
  /indexed-confirmed/.test(sell.evidence));
const buy = A.classifyEnhancedTx(buyTx, WALLET);
check('enhanced buy: confirmed bought label via Pump.fun',
  buy && buy.subtype === 'buy' &&
  buy.label.startsWith('Confirmed swap — bought 400 POPCAT for 2 SOL via Pump.fun') &&
  buy.tokenIn[0].mint === POPCAT);
const ttSell = A.classifyEnhancedTx(tokenTokenTx, WALLET);
check('enhanced accountData legs: BONK->USDC is a confirmed sell, pool legs ignored',
  ttSell && ttSell.subtype === 'sell' && ttSell.tokenIn[0].mint === USDC &&
  ttSell.tokenIn[0].amount === 225.5);
const tt = A.classifyEnhancedTx(tokenToken2, WALLET);
check('enhanced token-to-token: swapped label, both legs named, not forced buy/sell',
  tt && tt.subtype === 'swap' && /swapped .*BONK for .*POPCAT via Raydium/.test(tt.label));
const liqR = A.classifyEnhancedTx(liqRemoveTx, WALLET);
check('enhanced liquidity remove: indexed label + subtype',
  liqR && liqR.kind === 'liquidity' &&
  liqR.subtype === 'liquidity-remove-indexed' &&
  liqR.label === 'Liquidity removed (indexed)');
const liqA = A.classifyEnhancedTx(liqAddTx, WALLET);
check('enhanced liquidity add: indexed label + subtype',
  liqA && liqA.subtype === 'liquidity-add-indexed' &&
  liqA.label === 'Liquidity added (indexed)');
const transfer = A.classifyEnhancedTx(transferTx, WALLET);
check('enhanced transfer: indexed transfer, explicitly NOT a sale',
  transfer && transfer.kind === 'transfer' &&
  /NOT a sale/.test(transfer.evidence) &&
  !/Confirmed swap/.test(transfer.label));
check('enhanced unknown type: null so caller infers',
  A.classifyEnhancedTx({ ...sellTx, type: 'UNKNOWN' }, WALLET) === null &&
  A.classifyEnhancedTx({ ...sellTx, type: 'NFT_SALE' }, WALLET) === null &&
  A.classifyEnhancedTx(null, WALLET) === null);
check('enhanced SWAP without wallet legs: null, never confirmed on type alone',
  A.classifyEnhancedTx({ ...sellTx, events: { swap: { tokenInputs: [],
    tokenOutputs: [], nativeInput: null, nativeOutput: null } } }, WALLET) === null &&
  A.classifyEnhancedTx(sellTx, POOL) === null);
const parsedEnvelope = { signature: SIG, parserStatus: 'OK',
  parsed: { summary: { type: 'swap', description: 'swapped',
      parsedData: { protocol: 'JUPITER', swap: sellTx.events.swap } },
    fee: 5000, feePayer: WALLET, blockTime: T0,
    nativeTransfers: [], tokenTransfers: [], accountData: [] } };
const parsedCls = A.classifyEnhancedTx(parsedEnvelope, WALLET);
check('parsed-events envelope normalises to same confirmed sell',
  parsedCls && parsedCls.subtype === 'sell' &&
  parsedCls.evidenceGrade === 'indexed-confirmed');
check('parsed-events ERROR envelope: null fallback',
  A.classifyEnhancedTx({ signature: SIG, parserStatus: 'ERROR',
    parsed: parsedEnvelope.parsed }, WALLET) === null);
check('signature validation: 64-byte base58 only',
  A.isValidSignature(SIG) === true && A.isValidSignature('nope') === false &&
  A.isValidSignature(WALLET) === false &&
  A.isValidSignature(SIG + '1') === false);
check('evidence grade labels plain',
  A.evidenceGradeLabel(sell) === 'indexed-confirmed' &&
  A.evidenceGradeLabel({ kind: 'swap', evidenceGrade: 'inferred' }) === 'inferred' &&
  A.evidenceGradeLabel({ kind: 'unknown' }) === 'unclassified');

/* ---------------- cache trim/cap ---------------- */
const trimmed = A.trimEnhancedTx({ ...sellTx, instructions: [{ big: 'x' }],
  description: 'drop me' });
check('cache trim: keeps classification fields, drops instructions/description',
  trimmed && trimmed.signature === SIG && trimmed.type === 'SWAP' &&
  trimmed.instructions === undefined && trimmed.description === undefined &&
  trimmed.events.swap.tokenInputs.length === 1);
let cache = {};
for (let i = 0; i < 5; i++) {
  cache = A.mergeEnhancedCache(cache,
    [{ ...sellTx, signature: 'sig' + i }], 3, 1000 + i);
}
check('cache merge: capped, oldest evicted',
  Object.keys(cache).length === 3 && !cache.sig0 && !cache.sig1 && !!cache.sig4);
check('batch cap constants conservative',
  A.ENHANCED_TX_BATCH_CAP === 10 && A.ENHANCED_TX_CACHE_CAP === 200);

/* ---------------- consumers: live/coordinated/smart/dump/analyst ---- */
const liveConfirmed = A.liveWalletEvent({ wallet: WALLET, label: 'dev',
  sig: { signature: SIG, blockTime: T0 }, cls: sell });
check('live watch: confirmed title only with indexed grade',
  liveConfirmed.title.includes('confirmed swap sell') &&
  liveConfirmed.key === WALLET + '|' + SIG + '|swap:sell');
const liveInferred = A.liveWalletEvent({ wallet: WALLET, label: 'dev',
  sig: { signature: SIG, blockTime: T0 },
  cls: { kind: 'swap', subtype: 'sell', label: 'Swap-like sell',
    evidence: 'inferred', evidenceGrade: 'inferred' } });
check('live watch: inferred keeps swap-like title, same dedupe key shape',
  liveInferred.title.includes('swap-like sell') &&
  liveInferred.key === liveConfirmed.key);
const liveLiq = A.liveWalletEvent({ wallet: WALLET, label: 'dev',
  sig: { signature: SIG, blockTime: T0 }, cls: liqR });
check('live watch: indexed liquidity removal title',
  liveLiq.title.includes('liquidity removed, indexed'));
const scans = {
  [WALLET]: { at: Date.now(), label: 'dev-a', recentEvents: [
    { at: T0, kind: 'swap', subtype: 'sell', signature: SIG,
      evidenceGrade: 'indexed-confirmed', label: sell.label,
      tokenOut: [{ mint: BONK, amount: 25000 }], tokenIn: [] },
    { at: T0 + 60, kind: 'swap', subtype: 'buy', signature: SIG2,
      evidenceGrade: 'inferred',
      tokenIn: [{ mint: BONK, amount: 10 }], tokenOut: [] } ] },
  [POOL]: { at: Date.now(), label: 'dev-b', recentEvents: [
    { at: T0 + 120, kind: 'transfer', subtype: 'transfer', signature: SIG2,
      evidenceGrade: 'inferred',
      tokenOut: [{ mint: BONK, amount: 5 }], tokenIn: [] } ] },
};
const coord = A.coordinatedActivity(scans,
  [{ kind: 'wallet', address: WALLET, label: 'dev-a' },
   { kind: 'wallet', address: POOL, label: 'dev-b' }], Date.now());
check('coordinated: cluster counts indexer-confirmed events',
  coord.clusters.length >= 1 && coord.clusters[0].confirmedCount === 1 &&
  /indexer-confirmed/.test(coord.verdict));
const overlap = A.smartMoneyOverlap({ mint: BONK,
  watchItems: [{ kind: 'wallet', address: WALLET, label: 'dev-a' }],
  scans, rc: { topHolders: [], creator: null } });
check('smart-money: confirmed buy/sell counts split from inferred',
  overlap.rows[0].recentSells === 1 && overlap.rows[0].confirmedSells === 1 &&
  overlap.rows[0].recentBuys === 1 && overlap.rows[0].confirmedBuys === 0);
const replay = A.dumpReplayTimeline({ mint: BONK, dex: null, earliest: null,
  sigs: [], alerts: [], scans });
check('dump replay: stored wallet event with confirmed grade + receipt',
  replay.events.some((e) => e.kind === 'wallet' &&
    /indexed-confirmed/.test(e.detail) && e.url.includes(SIG)));
const lines = A.analystEvidence({ mint: BONK, symbol: 'BONK', scans });
const ans = A.analystAnswer('Did the dev sell? Is it a confirmed swap?', lines);
check('analyst: swap-evidence answer splits confirmed vs inferred',
  ans.lines.some((l) => l.topic === 'swap-evidence' &&
    /1 indexer-confirmed/.test(l.claim) && /never merged/.test(l.claim)));
check('analyst intent: sell question routes to topic answer',
  A.parseAnalystIntent('did the dev sell?', BONK, null).type === 'topic');

/* ---------------- backend classification + titles ---------------- */
const bSell = B.classifyEnhancedBackendTx(sellTx, WALLET);
check('backend enhanced sell: confirmed label/grade',
  bSell && bSell.subtype === 'sell' &&
  bSell.evidenceGrade === 'indexed-confirmed' &&
  bSell.label.startsWith('Confirmed swap — sold'));
const bEvent = B.backendWalletEvent({ wallet: WALLET, label: 'dev',
  sig: { signature: SIG, blockTime: T0 }, cls: bSell });
check('backend event: Confirmed swap sell detected title',
  bEvent.title === 'Confirmed swap sell detected' &&
  B.formatAlertMessage(bEvent).includes('Confirmed swap sell detected') &&
  B.formatAlertMessage(bEvent).includes('about every 2 minutes'));
const bLiq = B.backendWalletEvent({ wallet: WALLET, label: 'dev',
  sig: { signature: SIG, blockTime: T0 },
  cls: B.classifyEnhancedBackendTx(liqRemoveTx, WALLET) });
check('backend event: Liquidity removed (indexed) title',
  bLiq.title === 'Liquidity removed (indexed)');
const bTransfer = B.backendWalletEvent({ wallet: WALLET, label: 'dev',
  sig: { signature: SIG, blockTime: T0 },
  cls: B.classifyEnhancedBackendTx(transferTx, WALLET) });
check('backend event: indexed transfer still not a confirmed sale',
  bTransfer.title === 'Transfer out — not a confirmed sale');
check('backend enhanced unknown/no-legs: null fallback',
  B.classifyEnhancedBackendTx({ ...sellTx, type: 'UNKNOWN' }, WALLET) === null &&
  B.classifyEnhancedBackendTx(sellTx, POOL) === null);
check('backend batch cap per cycle bounded',
  B.ENHANCED_BATCH_CAP_PER_CYCLE === 4);

/* ---------------- backend poll integration ---------------- */
class MockKV {
  constructor() { this.map = new Map(); }
  async get(key, opts) {
    const e = this.map.get(key);
    if (!e) return null;
    return opts && opts.type === 'json' ? JSON.parse(e.value) : e.value;
  }
  async put(key, value) { this.map.set(key, { value }); }
  async delete(key) { this.map.delete(key); }
  async list({ prefix }) {
    return { keys: [...this.map.keys()].filter((k) => k.startsWith(prefix))
      .map((name) => ({ name })), list_complete: true };
  }
}
function pollEnv(kv) {
  const env = { SOLWATCH_KV: kv };
  env['TELEGRAM_BOT_' + 'TOKEN'] = 'unit-telegram-value';
  env['HELIUS_API_' + 'KEY'] = 'unit-helius-value';
  env['TELEGRAM_WEBHOOK_' + 'SECRET'] = 'unit-webhook-value';
  return env;
}
async function seedPoll(kv) {
  await kv.put('watch:index', JSON.stringify(['42424242']));
  await kv.put('watch:42424242', JSON.stringify({
    wallets: [{ address: WALLET, label: 'watched dev wallet' }],
    seen: { [WALLET]: { sig: 'sig-old', ts: T0 - 3600,
      lastActivityTs: T0 - 3600 } },
    seenEvents: [], createdAt: T0 * 1000, updatedAt: T0 * 1000 }));
}
function swapParsedTx() {
  return { meta: { err: null, fee: 5000,
      preBalances: [10000000000, 0], postBalances: [11499995000, 0],
      preTokenBalances: [{ accountIndex: 1, mint: BONK, owner: WALLET,
        uiTokenAmount: { uiAmount: 100 } }],
      postTokenBalances: [{ accountIndex: 1, mint: BONK, owner: WALLET,
        uiTokenAmount: { uiAmount: 40 } }],
      innerInstructions: [] },
    transaction: { message: { accountKeys: [{ pubkey: WALLET }, { pubkey: POOL }],
      instructions: [{ programId: '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8' }] } } };
}
async function runPollScenario(enhancedOk) {
  const kv = new MockKV();
  await seedPoll(kv);
  const telegram = [];
  const enhancedCalls = [];
  const fetchImpl = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('api.telegram.org')) {
      telegram.push(JSON.parse(opts.body));
      return new Response(JSON.stringify({ ok: true, result: {} }),
        { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (u.includes('/v0/transactions')) {
      enhancedCalls.push(JSON.parse(opts.body));
      if (!enhancedOk)
        return new Response(JSON.stringify({ error: 'upstream secret detail' }),
          { status: 500, headers: { 'Content-Type': 'application/json' } });
      return new Response(JSON.stringify([sellTx]),
        { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (u.includes('mainnet.helius-rpc.com')) {
      const body = JSON.parse(opts.body);
      const result = body.method === 'getSignaturesForAddress'
        ? [{ signature: SIG, blockTime: T0 },
           { signature: 'sig-old', blockTime: T0 - 3600 }]
        : body.method === 'getTransaction' ? swapParsedTx() : null;
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }),
        { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error('unexpected fetch ' + u.split('?')[0]);
  };
  const backend = B.createAlertsBackend({ fetchImpl, sleep: async () => {},
    telegramPacingMs: 0, now: () => T0 * 1000 });
  const summary = await backend.runPollCycle(pollEnv(kv));
  const record = JSON.parse(kv.map.get('watch:42424242').value);
  return { summary, telegram, enhancedCalls, record };
}
{
  const r = await runPollScenario(true);
  check('poll enhanced: one batched call, confirmed Telegram title, seen advanced',
    r.enhancedCalls.length === 1 &&
    r.enhancedCalls[0].transactions.length === 1 &&
    r.summary.enhancedBatches === 1 && r.summary.enhancedConfirmed === 1 &&
    r.telegram.length === 1 &&
    r.telegram[0].text.includes('Confirmed swap sell detected') &&
    r.record.seen[WALLET].sig === SIG);
}
{
  const r = await runPollScenario(false);
  check('poll enhanced failure: inferred fallback title, polling + seen intact',
    r.enhancedCalls.length === 1 && r.summary.enhancedConfirmed === 0 &&
    r.telegram.length === 1 &&
    r.telegram[0].text.includes('Swap-like sell detected') &&
    !r.telegram[0].text.includes('Confirmed swap') &&
    r.record.seen[WALLET].sig === SIG && r.summary.errors === 0);
}

/* ---------------- proxy /enhanced-tx route ---------------- */
function enhancedRequest(body, { origin = 'https://solwatch.pages.dev',
  method = 'POST' } = {}) {
  return new Request('https://worker.invalid/enhanced-tx', { method,
    headers: { 'Content-Type': 'application/json', Origin: origin,
      'CF-Connecting-IP': '203.0.113.' + Math.floor(Math.random() * 200 + 1) },
    body: method === 'POST' ? JSON.stringify(body) : undefined });
}
{
  const env = {}; env['HELIUS_API_' + 'KEY'] = 'unit-helius-value';
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), body: JSON.parse(opts.body) });
    return new Response(JSON.stringify([sellTx]),
      { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const ok = await worker.fetch(
      enhancedRequest({ transactions: [SIG, SIG] }), env);
    const okJson = await ok.json();
    check('proxy enhanced: forwards deduped batch to v0 endpoint, array passthrough',
      ok.status === 200 && Array.isArray(okJson) && okJson[0].type === 'SWAP' &&
      calls.length === 1 && calls[0].url.includes('/v0/transactions?api-key=') &&
      calls[0].body.transactions.length === 1 &&
      calls[0].body.commitment === 'finalized' &&
      ok.headers.get('Access-Control-Allow-Origin') === 'https://solwatch.pages.dev');
    const badOrigin = await worker.fetch(enhancedRequest(
      { transactions: [SIG] }, { origin: 'https://evil.example' }), env);
    check('proxy enhanced: foreign origin 403, no upstream call',
      badOrigin.status === 403 && calls.length === 1);
    const invalid = await worker.fetch(
      enhancedRequest({ transactions: ['not-a-signature'] }), env);
    check('proxy enhanced: invalid signature 400 before upstream',
      invalid.status === 400 && calls.length === 1);
    const tooMany = await worker.fetch(enhancedRequest(
      { transactions: Array(11).fill(SIG) }), env);
    check('proxy enhanced: batch cap 10 enforced',
      tooMany.status === 400 && calls.length === 1);
    const empty = await worker.fetch(
      enhancedRequest({ transactions: [] }), env);
    check('proxy enhanced: empty batch 400', empty.status === 400);
    const get = await worker.fetch(enhancedRequest(null, { method: 'GET' }), env);
    check('proxy enhanced: GET 405', get.status === 405);
    const noKey = await worker.fetch(
      enhancedRequest({ transactions: [SIG] }), {});
    const noKeyJson = await noKey.json();
    check('proxy enhanced: missing key 503 not-configured, app can fall back',
      noKey.status === 503 && /not configured/.test(noKeyJson.error.message) &&
      calls.length === 1);
    globalThis.fetch = async () => new Response(
      JSON.stringify({ error: 'upstream detail with unit-helius-value' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } });
    const upstreamErr = await worker.fetch(
      enhancedRequest({ transactions: [SIG] }), env);
    const upstreamText = await upstreamErr.text();
    check('proxy enhanced: upstream error sanitized, no body/key leak',
      upstreamErr.status === 502 &&
      !upstreamText.includes('unit-helius-value') &&
      !upstreamText.includes('upstream detail'));
    globalThis.fetch = async () => new Response(
      JSON.stringify({ not: 'an array' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } });
    const badShape = await worker.fetch(
      enhancedRequest({ transactions: [SIG] }), env);
    check('proxy enhanced: non-array upstream 502', badShape.status === 502);
  } finally {
    globalThis.fetch = realFetch;
  }
}

/* ---------------- UI / version labels ---------------- */
const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const appJs = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const swJs = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
check('ui: v2.3.1 + evidence-grade explainer + confirmed wording',
  indexHtml.includes('SOLWATCH v2.3.1 Phase 9') &&
  indexHtml.includes('indexed-confirmed') &&
  indexHtml.includes('Confirmed swap') &&
  appJs.includes('Evidence grade: indexed-confirmed') &&
  appJs.includes('fetchEnhancedTransactions'));
check('ui: service worker cache v16', swJs.includes('solwatch-shell-v16'));
check('ui: telegram bot link still prominent',
  indexHtml.includes('https://t.me/Solwatch_alert_bot'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
