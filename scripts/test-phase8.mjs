// Phase 8 (v2.2) tests — 24/7 backend Telegram alerts: pairing codes,
// register/status/unregister auth, cron poll detection/dedupe/caps,
// classification honesty (transfer != sale), revival, alert formatting,
// health/configured states, webhook secret, proxy allowlist unchanged.
// Mocked KV / Helius / Telegram throughout; no real ids or secrets.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const A = require('../app.js');
const B = await import('../proxy/alerts.mjs');
let pass = 0, fail = 0;
const check = (n, c) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n); } };

const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const POPCAT = '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr';
const WALLET = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
const WALLET2 = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const CHAT = '42424242';
const T0 = 1766400000; // fixed epoch seconds for fixtures

/* ---------------- mocks ---------------- */
class MockKV {
  constructor() { this.map = new Map(); }
  async get(key, opts) {
    const entry = this.map.get(key);
    if (!entry) return null;
    return opts && opts.type === 'json' ? JSON.parse(entry.value) : entry.value;
  }
  async put(key, value, opts) {
    this.map.set(key, { value, ttl: opts && opts.expirationTtl });
  }
  async delete(key) { this.map.delete(key); }
  async list({ prefix }) {
    const keys = [...this.map.keys()]
      .filter((k) => k.startsWith(prefix))
      .map((name) => ({ name }));
    return { keys, list_complete: true };
  }
}
function makeEnv(kv, overrides = {}) {
  const env = { SOLWATCH_KV: kv };
  env['TELEGRAM_BOT_' + 'TOKEN'] = 'unit-telegram-value';
  env['HELIUS_API_' + 'KEY'] = 'unit-helius-value';
  env['TELEGRAM_WEBHOOK_' + 'SECRET'] = 'unit-webhook-value';
  return Object.assign(env, overrides);
}
/* Programmable fetch: Telegram captures, Helius answers from fixtures. */
function makeFetch(fixtures) {
  const telegram = [];
  const rpcCalls = [];
  const fetchImpl = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('api.telegram.org')) {
      const body = opts.body ? JSON.parse(opts.body) : {};
      telegram.push(body);
      if (u.endsWith('/getWebhookInfo')) {
        return new Response(JSON.stringify({ ok: true,
          result: { pending_update_count: 0 } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (fixtures.telegramFails) {
        return new Response(JSON.stringify({ ok: false }),
          { status: 500, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ ok: true, result: {} }),
        { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (u.includes('mainnet.helius-rpc.com')) {
      const body = JSON.parse(opts.body);
      rpcCalls.push(body);
      let result = null;
      if (body.method === 'getSignaturesForAddress') {
        result = fixtures.signatures[body.params[0]] || [];
      } else if (body.method === 'getTransaction') {
        result = fixtures.transactions[body.params[0]] || null;
      }
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }),
        { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error('unexpected fetch in test: ' + u.split('?')[0]);
  };
  return { fetchImpl, telegram, rpcCalls };
}
function makeBackend(fixtures, clock) {
  const net = makeFetch(fixtures);
  let codeSeq = 100000;
  const backend = B.createAlertsBackend({
    fetchImpl: net.fetchImpl,
    sleep: async () => {},
    telegramPacingMs: 0,
    now: () => clock.nowMs,
    randomCode: () => String(codeSeq++),
  });
  return { backend, telegram: net.telegram, rpcCalls: net.rpcCalls };
}
function webhookRequest(text, { chatId = CHAT, type = 'private',
  secret = 'unit-webhook-value' } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (secret !== null) headers['X-Telegram-Bot-Api-Secret-Token'] = secret;
  return new Request('https://worker.invalid/telegram/webhook', {
    method: 'POST', headers,
    body: JSON.stringify({ message: {
      chat: { id: Number(chatId), type }, text } }),
  });
}
function watchRequest(path, body) {
  return new Request('https://worker.invalid' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
/* Parsed-tx fixture builder: wallet is fee payer (index 0). */
function makeTx({ wallet = WALLET, preToken = 0, postToken = 0, mint = BONK,
  preToken2 = 0, postToken2 = 0, mint2 = POPCAT, solChange = 0,
  programId = null, ixType = null } = {}) {
  const fee = 5000;
  const tokenBalances = (amount, amount2) => {
    const rows = [];
    if (amount) rows.push({ accountIndex: 1, mint, owner: wallet,
      uiTokenAmount: { uiAmount: amount } });
    if (amount2) rows.push({ accountIndex: 2, mint: mint2, owner: wallet,
      uiTokenAmount: { uiAmount: amount2 } });
    return rows;
  };
  const instructions = programId
    ? [{ programId, parsed: ixType ? { type: ixType, info: {} } : undefined }]
    : [];
  return {
    meta: { err: null, fee,
      preBalances: [10000000000, 0],
      postBalances: [10000000000 + solChange - fee, 0],
      preTokenBalances: tokenBalances(preToken, preToken2),
      postTokenBalances: tokenBalances(postToken, postToken2),
      innerInstructions: [] },
    transaction: { message: {
      accountKeys: [{ pubkey: wallet, signer: true },
        { pubkey: WALLET2, signer: false }],
      instructions } },
  };
}
const RAYDIUM = '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8';

/* ---------------- classification honesty ---------------- */
const swapCls = B.classifyBackendTx(
  makeTx({ preToken: 100, postToken: 40, solChange: 2000000000,
    programId: RAYDIUM }), WALLET);
check('classify: token out + SOL in + DEX = swap sell',
  swapCls.kind === 'swap' && swapCls.subtype === 'sell' &&
  swapCls.dexNames.includes('Raydium AMM v4'));
const transferCls = B.classifyBackendTx(
  makeTx({ preToken: 100, postToken: 0 }), WALLET);
check('classify: token out, nothing back = transfer, never a sale',
  transferCls.kind === 'transfer' &&
  /NOT counted as a sale/.test(transferCls.evidence));
const liqCls = B.classifyBackendTx(
  makeTx({ preToken: 100, postToken: 10, postToken2: 5,
    programId: RAYDIUM, ixType: 'removeLiquidity' }), WALLET);
check('classify: liquidity instruction + movement = liquidity-ish removal',
  liqCls.kind === 'liquidity' && /remove/.test(liqCls.subtype));
const buyCls = B.classifyBackendTx(
  makeTx({ postToken: 50, solChange: -1000000000, programId: RAYDIUM }),
  WALLET);
check('classify: buy produces no backend alert event',
  buyCls.subtype === 'buy' &&
  B.backendWalletEvent({ wallet: WALLET, label: 'dev',
    sig: { signature: 'sig-buy', blockTime: T0 }, cls: buyCls }) === null);
const transferEvent = B.backendWalletEvent({ wallet: WALLET,
  label: 'watched dev wallet', sig: { signature: 'sig-t', blockTime: T0 },
  cls: transferCls });
check('event: transfer title says not a confirmed sale',
  transferEvent.title === 'Transfer out — not a confirmed sale');
const alertText = B.formatAlertMessage(transferEvent);
check('format: label + truncated address + solscan + disclaimer + latency',
  alertText.includes('watched dev wallet') &&
  alertText.includes(B.truncateAddress(WALLET)) &&
  alertText.includes('https://solscan.io/tx/sig-t') &&
  alertText.includes('not financial advice') &&
  alertText.includes('about every 2 minutes') &&
  !alertText.includes(WALLET));
check('format: message cap = 2 alerts + summary when over cap',
  B.planAlertMessages([transferEvent, transferEvent, transferEvent,
    transferEvent], 2).length === 3 &&
  B.planAlertMessages([transferEvent], 0).length === 1);
check('validate: wallet list caps, invalid, dedupe, label sanitised',
  B.validateWalletList(Array.from({ length: 11 },
    () => ({ address: WALLET }))).ok === false &&
  B.validateWalletList([{ address: 'nope' }]).ok === false &&
  B.validateWalletList([]).ok === false &&
  B.validateWalletList([{ address: WALLET, label: 'a\nb' },
    { address: WALLET }]).wallets.length === 1 &&
  B.sanitizeLabel('a\nb\tc') === 'a b c');

/* ---------------- pairing + register/status/unregister ---------------- */
{
  const clock = { nowMs: T0 * 1000 };
  const kv = new MockKV();
  const fixtures = { signatures: { [WALLET]: [
    { signature: 'sig-old', blockTime: T0 - 3600 }] }, transactions: {} };
  const { backend, telegram } = makeBackend(fixtures, clock);
  const env = makeEnv(kv);

  check('health: configured only with KV + telegram token',
    backend.health(env).configured === true &&
    backend.health({}).configured === false &&
    backend.health({ SOLWATCH_KV: kv }).configured === false);

  const setup = await backend.setupWebhook(env,
    'https://worker.invalid/telegram/webhook');
  const setCall = telegram.find((t) => t && t.url);
  check('setup-webhook: self-registers fixed URL + env secret, sanitized result',
    setup.ok === true && setup.pendingUpdateCount === 0 &&
    setCall && setCall.url === 'https://worker.invalid/telegram/webhook' &&
    setCall.secret_token === env['TELEGRAM_WEBHOOK_' + 'SECRET'] &&
    !JSON.stringify(setup).includes(env['TELEGRAM_BOT_' + 'TOKEN']));
  check('setup-webhook: missing secrets = 503 not configured',
    (await backend.setupWebhook({}, 'https://worker.invalid/telegram/webhook'))
      .status === 503);
  telegram.length = 0;

  const wrongSecret = await backend.handleWebhook(
    webhookRequest('/start', { secret: 'wrong' }), env);
  check('webhook: wrong secret header rejected, no code issued',
    wrongSecret.status === 401 && telegram.length === 0);

  const groupRes = await backend.handleWebhook(
    webhookRequest('/start', { type: 'group' }), env);
  check('webhook: group chat gets no pairing code',
    groupRes.status === 200 && telegram.length === 1 &&
    !/\b\d{6}\b/.test(telegram[0].text));

  await backend.handleWebhook(webhookRequest('/start'), env);
  const codeMatch = telegram[telegram.length - 1].text.match(/\b(\d{6})\b/);
  const code = codeMatch && codeMatch[1];
  check('pairing: /start issues a 6-digit code via Telegram',
    Boolean(code) && /15 minutes/.test(telegram[telegram.length - 1].text));
  check('pairing: KV key is hashed, never pair:<code>',
    ![...kv.map.keys()].includes('pair:' + code) &&
    [...kv.map.keys()].some((k) => k.startsWith('pair:') && k.length > 20));

  const noCodeStatus = await backend.handleWatchApi(
    watchRequest('/watch/status', { chatId: CHAT }), env,
    '/watch/status', {});
  check('status: chatId alone cannot enumerate (fresh code required)',
    noCodeStatus.status === 401);

  const badRegister = await backend.handleWatchApi(
    watchRequest('/watch/register',
      { code, wallets: [{ address: 'invalid' }] }), env,
    '/watch/register', {});
  check('register: invalid wallet rejected before code is consumed',
    badRegister.status === 400);

  const registered = await backend.handleWatchApi(
    watchRequest('/watch/register',
      { code, wallets: [{ address: WALLET, label: 'watched dev wallet' }] }),
    env, '/watch/register', {});
  const registeredBody = await registered.json();
  const record = JSON.parse(kv.map.get('watch:' + CHAT).value);
  check('register: baselines latest signature, masked chat, count returned',
    registered.status === 200 && registeredBody.walletCount === 1 &&
    registeredBody.chat === '••42' &&
    record.seen[WALLET].sig === 'sig-old' &&
    record.seen[WALLET].lastActivityTs === T0 - 3600);
  check('register: index maintained for cron',
    JSON.parse(kv.map.get('watch:index').value).includes(CHAT));

  const reuse = await backend.handleWatchApi(
    watchRequest('/watch/status', { code }), env, '/watch/status', {});
  check('pairing: code is single-use', reuse.status === 401);

  await backend.handleWebhook(webhookRequest('/pair'), env);
  const code2 = telegram[telegram.length - 1].text.match(/\b(\d{6})\b/)[1];
  const status = await backend.handleWatchApi(
    watchRequest('/watch/status', { code: code2 }), env,
    '/watch/status', {});
  const statusBody = await status.json();
  check('status: fresh code returns truncated wallets, no full address',
    status.status === 200 && statusBody.registered === true &&
    statusBody.wallets[0].address === B.truncateAddress(WALLET) &&
    !JSON.stringify(statusBody).includes(WALLET));

  await backend.handleWebhook(webhookRequest('/status'), env);
  check('webhook: /status reports watched count to the chat',
    /watching 1 wallet/.test(telegram[telegram.length - 1].text));

  await backend.handleWebhook(webhookRequest('/start'), env);
  const code3 = telegram[telegram.length - 1].text.match(/\b(\d{6})\b/)[1];
  clock.nowMs += 16 * 60 * 1000; // past the 15-minute expiry
  const expired = await backend.handleWatchApi(
    watchRequest('/watch/unregister', { code: code3 }), env,
    '/watch/unregister', {});
  check('pairing: expired code rejected', expired.status === 401);
  clock.nowMs -= 16 * 60 * 1000;

  await backend.handleWebhook(webhookRequest('/stop'), env);
  check('webhook: /stop unregisters chat and index entry',
    !kv.map.has('watch:' + CHAT) &&
    !JSON.parse(kv.map.get('watch:index').value).includes(CHAT));

  const unconfigured = await backend.handleWatchApi(
    watchRequest('/watch/register', { code: '123456', wallets: [] }),
    { SOLWATCH_KV: kv }, '/watch/register', {});
  const unconfiguredBody = await unconfigured.json();
  check('watch api: 503 backend not configured without token',
    unconfigured.status === 503 &&
    unconfiguredBody.error === 'backend not configured');
  const webhookUnconfigured = await backend.handleWebhook(
    webhookRequest('/start'), { SOLWATCH_KV: kv });
  check('webhook: 503 when backend not configured',
    webhookUnconfigured.status === 503);

  // Webhook secret unset: still functions (docs say set it).
  const noSecretEnv = makeEnv(kv);
  delete noSecretEnv['TELEGRAM_WEBHOOK_' + 'SECRET'];
  const before = telegram.length;
  const noSecretRes = await backend.handleWebhook(
    webhookRequest('/start', { secret: null }), noSecretEnv);
  check('webhook: functions when secret unset (documented risk)',
    noSecretRes.status === 200 && telegram.length === before + 1);
}

/* ---------------- cron poll: detect, dedupe, revival, caps ---------------- */
async function registeredBackend(fixtures, clock, wallets) {
  const kv = new MockKV();
  const made = makeBackend(fixtures, clock);
  const env = makeEnv(kv);
  await made.backend.handleWebhook(webhookRequest('/start'), env);
  const code = made.telegram[made.telegram.length - 1].text
    .match(/\b(\d{6})\b/)[1];
  const res = await made.backend.handleWatchApi(
    watchRequest('/watch/register', { code, wallets }), env,
    '/watch/register', {});
  if (res.status !== 200) throw new Error('test register failed');
  made.telegram.length = 0;
  return { ...made, kv, env };
}
{
  const clock = { nowMs: T0 * 1000 };
  const fixtures = {
    signatures: { [WALLET]: [{ signature: 'sig-old', blockTime: T0 - 3600 }] },
    transactions: { 'sig-new': makeTx({ preToken: 100, postToken: 40,
      solChange: 2000000000, programId: RAYDIUM }) },
  };
  const { backend, telegram, kv, env } = await registeredBackend(
    fixtures, clock, [{ address: WALLET, label: 'watched dev wallet' }]);

  let cycle = await backend.runPollCycle(env);
  check('poll: no new signatures = no alerts, no telegram',
    cycle.alerts === 0 && telegram.length === 0);

  fixtures.signatures[WALLET] = [
    { signature: 'sig-new', blockTime: T0 },
    { signature: 'sig-old', blockTime: T0 - 3600 }];
  cycle = await backend.runPollCycle(env);
  check('poll: new swap-like sell alerts once with evidence link',
    cycle.alerts === 1 && telegram.length === 1 &&
    telegram[0].text.includes('Swap-like sell detected') &&
    telegram[0].text.includes('https://solscan.io/tx/sig-new'));
  const record = JSON.parse(kv.map.get('watch:' + CHAT).value);
  check('poll: seen signature advanced + event dedupe key stored',
    record.seen[WALLET].sig === 'sig-new' &&
    record.seenEvents.some((k) => k.includes('sig-new')));

  cycle = await backend.runPollCycle(env);
  check('poll: same signatures next cycle = deduped, no repeat alert',
    cycle.alerts === 0 && telegram.length === 1);

  // Transfer wording end-to-end.
  fixtures.signatures[WALLET] = [
    { signature: 'sig-transfer', blockTime: T0 + 120 },
    { signature: 'sig-new', blockTime: T0 }];
  fixtures.transactions['sig-transfer'] =
    makeTx({ preToken: 60, postToken: 0 });
  cycle = await backend.runPollCycle(env);
  check('poll: transfer alerts as not-a-confirmed-sale',
    cycle.alerts === 1 && telegram.length === 2 &&
    telegram[1].text.includes('Transfer out — not a confirmed sale'));
}
{
  // Revival: baseline activity 45 days ago, first new tx now.
  const clock = { nowMs: T0 * 1000 };
  const fixtures = {
    signatures: { [WALLET]: [
      { signature: 'sig-ancient', blockTime: T0 - 45 * 86400 }] },
    transactions: { 'sig-wake': makeTx({ postToken: 5 }) },
  };
  const { backend, telegram, env } = await registeredBackend(
    fixtures, clock, [{ address: WALLET, label: 'watched dev wallet' }]);
  fixtures.signatures[WALLET] = [
    { signature: 'sig-wake', blockTime: T0 },
    { signature: 'sig-ancient', blockTime: T0 - 45 * 86400 }];
  const cycle = await backend.runPollCycle(env);
  check('poll: revival after >30d silence alerts with gap days',
    cycle.alerts >= 1 &&
    telegram.some((m) => m.text.includes('revived after 45d')));
}
{
  // Classify cap: 6 fresh transfer txs, cap 4, extras summarised.
  const clock = { nowMs: T0 * 1000 };
  const fixtures = {
    signatures: { [WALLET]: [{ signature: 'sig-base', blockTime: T0 - 7200 }] },
    transactions: {},
  };
  const { backend, telegram, env } = await registeredBackend(
    fixtures, clock, [{ address: WALLET, label: 'watched dev wallet' }]);
  const fresh = [];
  for (let i = 6; i >= 1; i--) {
    fresh.push({ signature: 'sig-fresh-' + i, blockTime: T0 - i * 60 });
    fixtures.transactions['sig-fresh-' + i] =
      makeTx({ preToken: 10, postToken: 0 });
  }
  fixtures.signatures[WALLET] = [...fresh,
    { signature: 'sig-base', blockTime: T0 - 7200 }];
  const cycle = await backend.runPollCycle(env);
  check('poll: classify cap 4/wallet, extras counted + summarised, max 3 msgs',
    cycle.skippedClassified === 2 && telegram.length === 3 &&
    telegram[2].text.includes('summary') &&
    telegram[2].text.includes('classify cap'));
}
{
  // Telegram send failure: seen-state must not advance for alert wallets,
  // so the next cycle retries instead of losing the alert.
  const clock = { nowMs: T0 * 1000 };
  const fixtures = {
    signatures: { [WALLET]: [{ signature: 'sig-old', blockTime: T0 - 3600 }] },
    transactions: { 'sig-new': makeTx({ preToken: 100, postToken: 0 }) },
    telegramFails: false,
  };
  const { backend, telegram, kv, env } = await registeredBackend(
    fixtures, clock, [{ address: WALLET, label: 'watched dev wallet' }]);
  fixtures.signatures[WALLET] = [
    { signature: 'sig-new', blockTime: T0 },
    { signature: 'sig-old', blockTime: T0 - 3600 }];
  fixtures.telegramFails = true;
  let cycle = await backend.runPollCycle(env);
  let record = JSON.parse(kv.map.get('watch:' + CHAT).value);
  check('poll: telegram failure keeps seen-state for retry',
    cycle.errors >= 1 && record.seen[WALLET].sig === 'sig-old');
  fixtures.telegramFails = false;
  cycle = await backend.runPollCycle(env);
  record = JSON.parse(kv.map.get('watch:' + CHAT).value);
  check('poll: retry after telegram failure delivers + advances',
    cycle.alerts === 1 && telegram.length >= 1 &&
    record.seen[WALLET].sig === 'sig-new');
}
{
  // Unconfigured poll is a clean skip, never a crash or fake alert.
  const clock = { nowMs: T0 * 1000 };
  const { backend } = makeBackend({ signatures: {}, transactions: {} }, clock);
  const cycle = await backend.runPollCycle({});
  check('poll: unconfigured backend skips cleanly',
    cycle.skipped === true && cycle.alerts === 0);
}

/* ---------------- app panel helpers ---------------- */
check('panel: empty bot username = pending, never ready',
  A.telegramPanelState({ botUsername: '', health: { configured: true } })
    .ready === false &&
  A.telegramPanelState({ botUsername: '', health: { configured: true } })
    .stage === 'bot-pending');
check('panel: bot set but health unconfigured = not ready',
  A.telegramPanelState({ botUsername: 'SomeBot',
    health: { configured: false } }).stage === 'not-configured');
check('panel: bot set + configured = ready, latency wording honest',
  A.telegramPanelState({ botUsername: 'SomeBot',
    health: { configured: true } }).ready === true &&
  /about every 2 minutes/.test(A.telegramPanelState(
    { botUsername: 'SomeBot', health: { configured: true } }).headline));
const payload = A.watchWalletsPayload([
  { kind: 'wallet', address: WALLET, label: 'dev' },
  { kind: 'token', address: BONK, label: 'BONK' },
  { kind: 'wallet', address: 'invalid', label: 'bad' },
  ...Array.from({ length: 12 }, () => (
    { kind: 'wallet', address: WALLET2, label: 'dup' })),
]);
check('panel: payload = valid wallets only, capped at 10',
  payload.wallets.length === 10 && payload.truncated === true &&
  payload.wallets[0].address === WALLET);
check('panel: pairing code input validation',
  A.isValidPairCodeInput('123456') === true &&
  A.isValidPairCodeInput('12345') === false &&
  A.isValidPairCodeInput('abcdef') === false);

/* ---------------- wiring / config text checks ---------------- */
const workerText = readFileSync(new URL('../proxy/worker.js', import.meta.url), 'utf8');
const appText = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const indexText = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const wranglerText = readFileSync(new URL('../proxy/wrangler.toml', import.meta.url), 'utf8');
const allowlist = workerText.match(/const ALLOWED_METHODS = new Set\(\[([\s\S]*?)\]\);/);
const methods = allowlist
  ? [...allowlist[1].matchAll(/"([A-Za-z]+)"/g)].map((m) => m[1]) : [];
check('proxy: RPC allowlist unchanged (15 methods incl. DAS pair)',
  methods.length === 15 && methods.includes('getSignaturesForAddress') &&
  methods.includes('getTransaction') &&
  methods.includes('getAssetsByCreator') &&
  methods.includes('getAssetsByAuthority') &&
  !methods.includes('getAssetsByOwner'));
check('proxy: telegram + watch routes + scheduled handler wired',
  workerText.includes('"/telegram/webhook"') &&
  workerText.includes('"/watch/health"') &&
  workerText.includes('"/watch/register"') &&
  workerText.includes('"/watch/setup-webhook"') &&
  workerText.includes('async scheduled(') &&
  workerText.includes('runPollCycle'));
check('wrangler: cron every 2 min + KV binding + real namespace id (no placeholder)',
  wranglerText.includes('crons = ["*/2 * * * *"]') &&
  wranglerText.includes('binding = "SOLWATCH_KV"') &&
  /id = "[0-9a-f]{32}"/.test(wranglerText) &&
  !wranglerText.includes('REPLACE_WITH_KV_NAMESPACE_ID'));
check('app: telegram panel ids + labelled code input + buttons bound',
  indexText.includes('id="telegramAlertsPanel"') &&
  indexText.includes('id="telegramAlertsBody"') &&
  appText.includes('for="telegramPairCode"') &&
  appText.includes("bind('#telegramRegister'") &&
  appText.includes("bind('#telegramStatus'") &&
  appText.includes("bind('#telegramUnregister'") &&
  appText.includes('TelegramAlerts.init()'));
check('app: bot username constant set to Divine\'s BotFather bot',
  /const TELEGRAM_BOT_USERNAME = 'Solwatch_alert_bot';/.test(appText));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
