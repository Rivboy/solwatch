// SOLWATCH Phase 8/9 (v2.3) — 24/7 backend alerts + indexed decoding.
//
// Polling backend, not webhooks: a Worker Cron Trigger (every 2 minutes,
// see wrangler.toml) polls registered wallets through Helius RPC, compares
// against KV-stored last-seen signatures, classifies new transactions with
// the same evidence rules as app.js, and sends Telegram evidence alerts.
// Honest latency: checks run about every 2 minutes, never "instant".
//
// This module is deliberately dependency-injected (fetch / sleep / clock /
// pairing-code randomness) so scripts/test-phase8.mjs can drive it with
// mocked KV, Helius and Telegram. worker.js wires the real globals in.
//
// Classification below is a minimal, tested duplicate of app.js classifyTx
// + classifyEnhancedTx (no shared module system with the browser bundle).
// Keep the honesty rules in sync: "Confirmed swap" only when the Helius
// indexer types SWAP with wallet legs; inferred token-out + asset-in is
// swap-like; transfer-out is explicitly NOT a sale; inferred liquidity
// is "liquidity-ish", indexed liquidity removal is confirmed as typed.

export const PAIR_CODE_TTL_SECONDS = 900; // 15 minutes
export const MAX_WALLETS_PER_CHAT = 10;
export const MAX_REGISTERED_CHATS = 100;
export const SIGNATURES_PER_POLL = 8;
export const CLASSIFY_CAP_PER_WALLET = 4;
export const CLASSIFY_CAP_PER_CYCLE = 20;
export const RPC_BUDGET_PER_CYCLE = 44; // Workers Free: 50 subrequests/invocation
export const MAX_TELEGRAM_MESSAGES_PER_CYCLE = 3;
export const CHECK_INTERVAL_SECONDS = 120;
export const REVIVAL_GAP_SECONDS = 30 * 86400;
const SEEN_EVENTS_CAP = 300;
const WATCH_BODY_MAX_BYTES = 16 * 1024;
const WEBHOOK_BODY_MAX_BYTES = 64 * 1024;
const INDEX_KEY = 'watch:index';
const PAIR_PREFIX = 'pair:';
const WATCH_PREFIX = 'watch:';

/* ---------------- address / label validation (mirrors app.js) -------- */
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function isValidSolanaAddress(addr) {
  if (typeof addr !== 'string') return false;
  const a = addr.trim();
  if (a.length < 32 || a.length > 44) return false;
  let bytes = [0];
  for (const ch of a) {
    const v = B58.indexOf(ch);
    if (v === -1) return false;
    let carry = v;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) { bytes.push(carry & 0xff); carry >>= 8; }
  }
  let leadingZeros = 0;
  while (leadingZeros < a.length && a[leadingZeros] === '1') leadingZeros++;
  const magnitude = (bytes.length === 1 && bytes[0] === 0) ? 0 : bytes.length;
  return leadingZeros + magnitude === 32;
}
export function truncateAddress(addr) {
  const a = String(addr || '');
  return a.length > 14 ? a.slice(0, 6) + '…' + a.slice(-6) : a;
}
/* Labels are user text that ends up in Telegram messages and KV: strip
   control characters/newlines (message-structure injection), cap length. */
export function sanitizeLabel(label) {
  const clean = String(label ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
  return clean || 'Watched wallet';
}
/* Validate a register wallet list: array of {address,label}, 1..10,
   every address a real 32-byte base58 key, duplicates removed. */
export function validateWalletList(input) {
  if (!Array.isArray(input) || input.length === 0) {
    return { ok: false, error: 'wallets must be a non-empty array' };
  }
  if (input.length > MAX_WALLETS_PER_CHAT) {
    return { ok: false, error: `max ${MAX_WALLETS_PER_CHAT} wallets per chat` };
  }
  const seen = new Set();
  const wallets = [];
  for (const item of input) {
    const address = item && typeof item.address === 'string'
      ? item.address.trim() : '';
    if (!isValidSolanaAddress(address)) {
      return { ok: false, error: 'invalid Solana wallet address in list' };
    }
    if (seen.has(address)) continue;
    seen.add(address);
    wallets.push({ address, label: sanitizeLabel(item && item.label) });
  }
  if (!wallets.length) return { ok: false, error: 'no valid wallets supplied' };
  return { ok: true, wallets };
}
export function isValidPairCode(code) {
  return typeof code === 'string' && /^\d{6}$/.test(code.trim());
}
function isValidChatId(chatId) {
  return typeof chatId === 'string' && /^[1-9]\d{0,19}$/.test(chatId);
}
export function maskChatId(chatId) {
  const s = String(chatId || '');
  return '••' + s.slice(-2);
}

/* ---------------- classification (minimal app.js duplicate) ---------- */
const DEX_PROGRAMS = {
  '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8': 'Raydium AMM v4',
  'CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK': 'Raydium CLMM',
  'CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C': 'Raydium CPMM',
  '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P': 'Pump.fun',
  'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA': 'PumpSwap',
  'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4': 'Jupiter v6',
  'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc': 'Orca Whirlpool',
  'LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo': 'Meteora DLMM',
  'Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB': 'Meteora Pools',
  'PSwapMdSai8tjrEXcxFeQth87xC4rRsa4VA5mhGhXkP': 'Phoenix',
};
function parsedInstructions(tx) {
  const out = [];
  const top = (tx && tx.transaction && tx.transaction.message &&
    tx.transaction.message.instructions) || [];
  top.forEach((ix) => out.push(ix));
  ((tx && tx.meta && tx.meta.innerInstructions) || []).forEach((g) =>
    (g.instructions || []).forEach((ix) => out.push(ix)));
  return out;
}
function instructionEvidence(tx) {
  const dexNames = new Set();
  let burn = false;
  let liquidity = false;
  for (const ix of parsedInstructions(tx)) {
    const pid = ix.programId || '';
    if (DEX_PROGRAMS[pid]) dexNames.add(DEX_PROGRAMS[pid]);
    const type = ix.parsed && ix.parsed.type;
    if (type) {
      const t = String(type).toLowerCase();
      if (t === 'burn' || t === 'burnchecked') burn = true;
      if (/liquid|deposit|withdraw|addliquidity|removeliquidity|increase_liquidity|decrease_liquidity/.test(t)) {
        liquidity = true;
      }
    }
    if (/liquid/i.test(String(ix.program || ''))) liquidity = true;
  }
  return { dexNames: [...dexNames], burn, liquidity };
}
function fmtAmount(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return 'an unknown amount';
  if (Math.abs(num) >= 1e6) return (num / 1e6).toFixed(2) + 'M';
  if (Math.abs(num) >= 1e3) return (num / 1e3).toFixed(2) + 'K';
  if (Math.abs(num) >= 1) {
    return num.toLocaleString('en-US', { maximumFractionDigits: 4 });
  }
  return num.toPrecision(3);
}
function fmtSide(arr) {
  return arr.map(([mint, v]) =>
    fmtAmount(Math.abs(v)) + ' of ' + truncateAddress(mint)).join(', ');
}
/* Same evidence rules as app.js classifyTx, trimmed to alert-relevant
   outcomes. Returns kind/subtype/label/evidence + raw deltas. */
export function classifyBackendTx(tx, wallet) {
  if (!tx || !tx.meta) {
    return { kind: 'unknown', subtype: 'unavailable', label: 'Unknown',
      evidence: 'Transaction data unavailable.', tokenOut: [], tokenIn: [],
      solDelta: 0, dexNames: [] };
  }
  if (tx.meta.err) {
    return { kind: 'unknown', subtype: 'failed', label: 'Failed tx',
      evidence: 'Transaction failed on-chain; no balances moved.',
      tokenOut: [], tokenIn: [], solDelta: 0, dexNames: [] };
  }
  const keys = ((tx.transaction && tx.transaction.message &&
    tx.transaction.message.accountKeys) || [])
    .map((k) => (typeof k === 'string' ? k : k.pubkey));
  const idx = keys.indexOf(wallet);
  let solDelta = 0;
  if (idx >= 0 && tx.meta.preBalances && tx.meta.postBalances) {
    solDelta = (tx.meta.postBalances[idx] - tx.meta.preBalances[idx]) / 1e9;
    if (idx === 0 && tx.meta.fee) solDelta += tx.meta.fee / 1e9;
  }
  const deltas = new Map();
  const add = (list, sign) => (list || []).forEach((b) => {
    if (b.owner !== wallet) return;
    const amt = (b.uiTokenAmount && b.uiTokenAmount.uiAmount) || 0;
    deltas.set(b.mint, (deltas.get(b.mint) || 0) + sign * amt);
  });
  add(tx.meta.postTokenBalances, +1);
  add(tx.meta.preTokenBalances, -1);
  const out = [...deltas.entries()].filter(([, v]) => v < -1e-9);
  const inn = [...deltas.entries()].filter(([, v]) => v > 1e-9);
  const ix = instructionEvidence(tx);
  const dexNote = ix.dexNames.length
    ? ' DEX route: ' + ix.dexNames.join(', ') + '.' : '';
  const base = { evidenceGrade: 'inferred', solDelta, dexNames: ix.dexNames,
    tokenOut: out.map(([mint, v]) => ({ mint, amount: Math.abs(v) })),
    tokenIn: inn.map(([mint, v]) => ({ mint, amount: v })) };

  if (ix.burn && out.length && !inn.length && solDelta <= 0.00001) {
    return { ...base, kind: 'burn', subtype: 'burn', label: 'Burn',
      evidence: 'Burn instruction destroyed ' + fmtSide(out) +
        '; nothing received back. Supply-reducing, not a sale.' };
  }
  if (ix.liquidity && (out.length || inn.length)) {
    const removing = Boolean(inn.length && out.length);
    return { ...base, kind: 'liquidity',
      subtype: removing ? 'liquidity-ish (remove/rebalance)' : 'liquidity-ish (add)',
      label: removing ? 'Liquidity-ish (remove/rebalance)' : 'Liquidity-ish (add)',
      evidence: 'Liquidity instruction evidence with token movement (out: ' +
        (out.length ? fmtSide(out) : 'none') + '; in: ' +
        (inn.length ? fmtSide(inn) : 'none') +
        '). Labelled liquidity-ish, not a confirmed pool withdrawal.' + dexNote };
  }
  if (out.length && (inn.length || solDelta > 0.00001)) {
    const received = [];
    if (inn.length) received.push(fmtSide(inn));
    if (solDelta > 0.00001) received.push(fmtAmount(solDelta) + ' SOL');
    return { ...base, kind: 'swap', subtype: 'sell',
      label: ix.dexNames.length ? 'Swap sell (DEX evidence)' : 'Swap-like sell',
      evidence: 'Sent ' + fmtSide(out) + '; received ' + received.join(' + ') +
        '. Token out + asset in = sell evidence.' + dexNote };
  }
  if (inn.length && solDelta < -0.00001) {
    return { ...base, kind: 'swap', subtype: 'buy',
      label: ix.dexNames.length ? 'Swap buy (DEX evidence)' : 'Receive (possible buy)',
      evidence: 'Received ' + fmtSide(inn) + '; SOL balance fell ' +
        fmtAmount(Math.abs(solDelta)) + ' (fee-adjusted).' + dexNote };
  }
  if (out.length) {
    return { ...base, kind: 'transfer', subtype: 'transfer',
      label: 'Transfer out / distribution',
      evidence: 'Sent ' + fmtSide(out) +
        ' with no asset received back in this tx. This is NOT counted as ' +
        'a sale — could be treasury, another wallet, liquidity or burn.' + dexNote };
  }
  if (inn.length) {
    return { ...base, kind: 'receive', subtype: 'receive', label: 'Receive',
      evidence: 'Received ' + fmtSide(inn) +
        ' with no matching payment detected in this tx.' };
  }
  if (Math.abs(solDelta) > 0.00001) {
    return { ...base,
      kind: solDelta < 0 ? 'transfer' : 'receive', subtype: 'sol',
      label: solDelta < 0 ? 'SOL out' : 'SOL in',
      evidence: 'SOL balance ' + (solDelta > 0 ? 'rose' : 'fell') + ' ' +
        fmtAmount(Math.abs(solDelta)) +
        ' SOL (fee-adjusted); no token balance change for this wallet.' };
  }
  return { ...base, kind: 'unknown', subtype: 'other',
    label: 'Other interaction',
    evidence: 'No SOL/token balance change detected for this wallet.' + dexNote };
}
/* ---- Phase 9 indexed decoding (minimal duplicate of app.js) --------
   Helius Enhanced Transactions types a tx (SWAP / ADD_LIQUIDITY /
   REMOVE_LIQUIDITY / TRANSFER / BURN). Only indexer-typed evidence may
   say "Confirmed swap" / "Liquidity removed (indexed)" in Telegram;
   everything else falls back to classifyBackendTx inference above.
   Official cost: 100 credits per REQUEST (batch up to 100 upstream);
   the poller batches one wallet's fresh signatures per call, caps
   batches per cycle, and never lets an enhanced failure break polling
   or advance seen-state. */
export const ENHANCED_BATCH_CAP_PER_CYCLE = 4;
const KNOWN_MINT_SYMBOLS = {
  'So11111111111111111111111111111111111111112': 'SOL',
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v': 'USDC',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB': 'USDT',
  'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263': 'BONK',
  '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr': 'POPCAT',
};
const QUOTE_SYMBOLS = new Set(['SOL', 'USDC', 'USDT']);
function enhancedSourceLabel(source) {
  const map = { JUPITER: 'Jupiter', RAYDIUM: 'Raydium', PUMP_FUN: 'Pump.fun',
    PUMP_AMM: 'PumpSwap', ORCA: 'Orca', METEORA: 'Meteora',
    PHOENIX: 'Phoenix' };
  const raw = String(source || '').trim();
  if (!raw) return 'an indexed DEX route';
  return map[raw] || raw.toLowerCase().replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
function rawToUi(raw, decimals) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const d = Number.isFinite(Number(decimals)) ? Number(decimals) : 0;
  return n / Math.pow(10, d);
}
function assetLabel(asset) {
  const name = asset.symbol || (asset.mint ? truncateAddress(asset.mint) : 'SOL');
  return (Number.isFinite(asset.amount) ? fmtAmount(asset.amount) + ' ' : '') + name;
}
function normalizeEnhancedTx(item) {
  if (!item || typeof item !== 'object') return null;
  if (item.parsed && typeof item.parsed === 'object') {
    if (item.parserStatus && item.parserStatus !== 'OK') return null;
    const p = item.parsed;
    const summary = p.summary || {};
    const parsedData = summary.parsedData || {};
    return { signature: item.signature || null,
      type: summary.type ? String(summary.type).toUpperCase() : 'UNKNOWN',
      source: parsedData.protocol || null, fee: p.fee, feePayer: p.feePayer,
      nativeTransfers: p.nativeTransfers || [],
      tokenTransfers: (p.tokenTransfers || []).map((t) => ({ ...t,
        tokenAmount: t.rawTokenAmount !== undefined
          ? rawToUi(t.rawTokenAmount, t.decimals) : t.tokenAmount })),
      accountData: p.accountData || [],
      events: parsedData.swap || parsedData.tokenInputs || parsedData.tokenOutputs
        ? { swap: parsedData.swap || parsedData } : (p.events || {}) };
  }
  if (!item.signature && !item.type) return null;
  return { signature: item.signature || null,
    type: String(item.type || 'UNKNOWN').toUpperCase(),
    source: item.source || null, fee: item.fee, feePayer: item.feePayer,
    nativeTransfers: item.nativeTransfers || [],
    tokenTransfers: item.tokenTransfers || [],
    accountData: item.accountData || [], events: item.events || {} };
}
function enhancedWalletLegs(tx, wallet) {
  const out = [], inn = [];
  const push = (list, mint, amount) => {
    if (!mint && amount === null) return;
    const symbol = mint ? (KNOWN_MINT_SYMBOLS[mint] || null) : 'SOL';
    const existing = list.find((a) => a.mint === mint);
    if (existing) {
      if (Number.isFinite(existing.amount) && Number.isFinite(amount))
        existing.amount += amount;
      else if (!Number.isFinite(existing.amount)) existing.amount = amount;
    } else list.push({ mint: mint || null, symbol, amount });
  };
  const swap = tx.events && tx.events.swap;
  if (swap && (swap.tokenInputs || swap.tokenOutputs ||
      swap.nativeInput || swap.nativeOutput)) {
    const amt = (t) => t.rawTokenAmount
      ? rawToUi(t.rawTokenAmount.tokenAmount, t.rawTokenAmount.decimals)
      : (Number.isFinite(Number(t.tokenAmount)) ? Number(t.tokenAmount) : null);
    (swap.tokenInputs || []).forEach((t) => {
      if (t.userAccount === wallet) push(out, t.mint, amt(t));
    });
    (swap.tokenOutputs || []).forEach((t) => {
      if (t.userAccount === wallet) push(inn, t.mint, amt(t));
    });
    if (swap.nativeInput && swap.nativeInput.account === wallet) {
      const v = rawToUi(swap.nativeInput.amount, 9);
      if (v > 0.00001) push(out, null, v);
    }
    if (swap.nativeOutput && swap.nativeOutput.account === wallet) {
      const v = rawToUi(swap.nativeOutput.amount, 9);
      if (v > 0.00001) push(inn, null, v);
    }
    if (out.length || inn.length) return { out, inn };
  }
  const net = new Map();
  let nativeChange = null;
  (tx.accountData || []).forEach((a) => {
    (a.tokenBalanceChanges || []).forEach((c) => {
      if (c.userAccount !== wallet || !c.mint || !c.rawTokenAmount) return;
      const ui = rawToUi(c.rawTokenAmount.tokenAmount,
        c.rawTokenAmount.decimals);
      if (ui !== null) net.set(c.mint, (net.get(c.mint) || 0) + ui);
    });
    if (a.account === wallet && Number.isFinite(Number(a.nativeBalanceChange)))
      nativeChange = Number(a.nativeBalanceChange);
  });
  net.forEach((v, mint) => {
    if (v < -1e-9) push(out, mint, Math.abs(v));
    else if (v > 1e-9) push(inn, mint, v);
  });
  if (nativeChange !== null) {
    let sol = nativeChange / 1e9;
    if (tx.feePayer === wallet && Number.isFinite(Number(tx.fee)))
      sol += Number(tx.fee) / 1e9;
    if (sol < -0.00001) push(out, null, Math.abs(sol));
    else if (sol > 0.00001) push(inn, null, sol);
  }
  if (out.length || inn.length) return { out, inn };
  (tx.tokenTransfers || []).forEach((t) => {
    const v = t.rawTokenAmount !== undefined
      ? rawToUi(t.rawTokenAmount, t.decimals)
      : (Number.isFinite(Number(t.decimals)) &&
          Number.isFinite(Number(t.tokenAmount))
        ? rawToUi(t.tokenAmount, t.decimals) : null);
    if (t.fromUserAccount === wallet) push(out, t.mint, v);
    if (t.toUserAccount === wallet) push(inn, t.mint, v);
  });
  (tx.nativeTransfers || []).forEach((t) => {
    const v = rawToUi(t.amount, 9);
    if (t.fromUserAccount === wallet && v > 0.00001) push(out, null, v);
    if (t.toUserAccount === wallet && v > 0.00001) push(inn, null, v);
  });
  return { out, inn };
}
export function classifyEnhancedBackendTx(item, wallet) {
  const tx = normalizeEnhancedTx(item);
  if (!tx || !wallet) return null;
  const type = tx.type;
  const source = enhancedSourceLabel(tx.source);
  const legs = enhancedWalletLegs(tx, wallet);
  const base = { evidenceGrade: 'indexed-confirmed', enhancedType: type,
    source: tx.source || null, dexNames: tx.source ? [source] : [],
    tokenOut: legs.out.filter((a) => a.mint)
      .map((a) => ({ mint: a.mint, amount: a.amount })),
    tokenIn: legs.inn.filter((a) => a.mint)
      .map((a) => ({ mint: a.mint, amount: a.amount })),
    solDelta: 0 };
  const gradeNote = ' Evidence grade: indexed-confirmed (Helius typed ' +
    type + ' via ' + source + ').';
  if (type === 'SWAP') {
    if (!legs.out.length || !legs.inn.length) return null;
    const isQuote = (a) => !a.mint || QUOTE_SYMBOLS.has(a.symbol);
    const nonQuoteOut = legs.out.filter((a) => !isQuote(a));
    const nonQuoteIn = legs.inn.filter((a) => !isQuote(a));
    const quoteOut = legs.out.filter(isQuote);
    const quoteIn = legs.inn.filter(isQuote);
    const outText = legs.out.map(assetLabel).join(' + ');
    const inText = legs.inn.map(assetLabel).join(' + ');
    if (nonQuoteOut.length && quoteIn.length && !nonQuoteIn.length)
      return { ...base, kind: 'swap', subtype: 'sell',
        label: `Confirmed swap — sold ${outText} for ${inText} via ${source}`,
        evidence: `Indexer-confirmed sale: ${outText} out, ${inText} in, via ${source}.` + gradeNote };
    if (nonQuoteIn.length && quoteOut.length && !nonQuoteOut.length)
      return { ...base, kind: 'swap', subtype: 'buy',
        label: `Confirmed swap — bought ${inText} for ${outText} via ${source}`,
        evidence: `Indexer-confirmed buy: ${outText} out, ${inText} in, via ${source}.` + gradeNote };
    return { ...base, kind: 'swap', subtype: 'swap',
      label: `Confirmed swap — swapped ${outText} for ${inText} via ${source}`,
      evidence: `Indexer-confirmed token-to-token swap: ${outText} out, ${inText} in, via ${source}.` + gradeNote };
  }
  if (/LIQUIDITY/.test(type)) {
    const removing = /REMOVE|DECREASE|WITHDRAW|EXIT|BURN_LIQUIDITY/.test(type);
    const adding = /ADD|INCREASE|DEPOSIT|CREATE/.test(type);
    if ((!removing && !adding) || (!legs.out.length && !legs.inn.length))
      return null;
    const outText = legs.out.length ? legs.out.map(assetLabel).join(' + ') : 'none';
    const inText = legs.inn.length ? legs.inn.map(assetLabel).join(' + ') : 'none';
    return { ...base, kind: 'liquidity',
      subtype: removing ? 'liquidity-remove-indexed' : 'liquidity-add-indexed',
      label: removing ? 'Liquidity removed (indexed)' : 'Liquidity added (indexed)',
      evidence: `Indexer typed this ${type} via ${source}: out ${outText}; in ${inText}.` + gradeNote };
  }
  if (type === 'TRANSFER') {
    if (legs.out.length && !legs.inn.length)
      return { ...base, kind: 'transfer', subtype: 'transfer',
        label: 'Transfer out / distribution (indexed)',
        evidence: 'Indexer typed this TRANSFER: sent ' +
          legs.out.map(assetLabel).join(' + ') +
          ' with no asset received back. This is NOT counted as a sale.' + gradeNote };
    if (legs.inn.length && !legs.out.length)
      return { ...base, kind: 'receive', subtype: 'receive',
        label: 'Receive (indexed)',
        evidence: 'Indexer typed this TRANSFER: received ' +
          legs.inn.map(assetLabel).join(' + ') + '.' + gradeNote };
    return null;
  }
  if (type === 'BURN' && legs.out.length && !legs.inn.length)
    return { ...base, kind: 'burn', subtype: 'burn', label: 'Burn (indexed)',
      evidence: 'Indexer typed this BURN: destroyed ' +
        legs.out.map(assetLabel).join(' + ') +
        '; not a sale.' + gradeNote };
  return null;
}

/* Classified tx -> backend alert event, or null. Mirrors app.js
   liveWalletEvent: swap-like sell, transfer out, liquidity-ish removal. */
export function backendWalletEvent({ wallet, label, sig, cls } = {}) {
  if (!wallet || !sig || !sig.signature || !cls) return null;
  const base = { wallet, label: sanitizeLabel(label), signature: sig.signature,
    blockTime: Number.isFinite(sig.blockTime) ? sig.blockTime : null,
    evidence: cls.evidence || '',
    key: wallet + '|' + sig.signature + '|' + cls.kind + ':' + (cls.subtype || '') };
  if (cls.kind === 'swap' && cls.subtype !== 'buy') {
    return { ...base, type: 'swap-sell',
      title: cls.evidenceGrade === 'indexed-confirmed'
        ? 'Confirmed swap sell detected' : 'Swap-like sell detected' };
  }
  if (cls.kind === 'transfer') {
    return { ...base, type: 'transfer-out',
      title: 'Transfer out — not a confirmed sale' };
  }
  if (cls.kind === 'liquidity' && /remove/.test(cls.subtype || '')) {
    return { ...base, type: 'liquidity-removal',
      title: cls.evidenceGrade === 'indexed-confirmed'
        ? 'Liquidity removed (indexed)' : 'Liquidity-ish removal' };
  }
  return null;
}
export function revivalEvent({ wallet, label, sig, gapDays } = {}) {
  if (!wallet || !sig || !sig.signature || !Number.isFinite(gapDays)) return null;
  return { wallet, label: sanitizeLabel(label), signature: sig.signature,
    blockTime: Number.isFinite(sig.blockTime) ? sig.blockTime : null,
    type: 'revival', gapDays,
    title: `Dormant wallet revived after ${gapDays}d`,
    evidence: `First activity after about ${gapDays} days of silence. ` +
      'A quiet dev moving again can precede a relaunch or an exit — ' +
      'check the transaction evidence.',
    key: wallet + '|' + sig.signature + '|revival' };
}
/* Plain-text Telegram message (no parse_mode, so user labels can never
   break formatting or inject markup). Amounts appear only inside the
   evidence string, which is built from parsed balance deltas. */
export function formatAlertMessage(event) {
  const lines = [
    '🚨 SOLWATCH evidence alert',
    `Wallet: ${sanitizeLabel(event.label)} (${truncateAddress(event.wallet)})`,
    event.title,
  ];
  if (event.evidence) lines.push('Evidence: ' + event.evidence);
  lines.push('Tx: https://solscan.io/tx/' + encodeURIComponent(event.signature));
  lines.push('Checks run about every 2 minutes. ' +
    'SOLWATCH evidence alert — not financial advice.');
  return lines.join('\n');
}
export function formatSummaryMessage({ extraAlerts, skippedClassified } = {}) {
  const parts = [];
  if (extraAlerts > 0) {
    parts.push(`${extraAlerts} more alert(s) this cycle were summarised ` +
      'to avoid spamming this chat');
  }
  if (skippedClassified > 0) {
    parts.push(`${skippedClassified} extra new transaction(s) were marked ` +
      'seen beyond the per-wallet classify cap');
  }
  return '🚨 SOLWATCH evidence alert summary\n' +
    (parts.length ? parts.join('; ') + '.\n' : '') +
    'Open SOLWATCH and scan the wallet for full evidence.\n' +
    'Checks run about every 2 minutes. ' +
    'SOLWATCH evidence alert — not financial advice.';
}
/* Cap Telegram messages per chat per cycle: all alerts if they fit,
   otherwise first two + one summary. */
export function planAlertMessages(events, skippedClassified) {
  const list = Array.isArray(events) ? events : [];
  const skipped = Number.isFinite(skippedClassified) ? skippedClassified : 0;
  if (list.length <= MAX_TELEGRAM_MESSAGES_PER_CYCLE && skipped === 0) {
    return list.map((e) => formatAlertMessage(e));
  }
  const shown = list.slice(0, MAX_TELEGRAM_MESSAGES_PER_CYCLE - 1);
  const messages = shown.map((e) => formatAlertMessage(e));
  messages.push(formatSummaryMessage({
    extraAlerts: list.length - shown.length, skippedClassified: skipped }));
  return messages;
}

/* ---------------- backend factory ------------------------------------ */
export function backendConfigured(env) {
  return Boolean(env && env.SOLWATCH_KV && env.TELEGRAM_BOT_TOKEN);
}
function jsonResponse(status, obj, cors) {
  return new Response(JSON.stringify(obj), { status,
    headers: { 'Content-Type': 'application/json',
      'Cache-Control': 'no-store', ...(cors || {}) } });
}
function defaultRandomCode() {
  // Rejection sampling avoids modulo bias on the 900k code space.
  const buf = new Uint32Array(1);
  let value = 0;
  do {
    crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= 4294800000);
  return String(100000 + (value % 900000));
}
async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256',
    new TextEncoder().encode(text));
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0')).join('');
}
function timingSafeEqual(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

export function createAlertsBackend(deps = {}) {
  const fetchImpl = deps.fetchImpl || ((...args) => fetch(...args));
  const sleep = deps.sleep ||
    ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const now = deps.now || (() => Date.now());
  const randomCode = deps.randomCode || defaultRandomCode;
  const telegramPacingMs = Number.isFinite(deps.telegramPacingMs)
    ? deps.telegramPacingMs : 1100;

  async function kvGetJson(env, key) {
    const value = await env.SOLWATCH_KV.get(key, { type: 'json' });
    return value === undefined ? null : value;
  }
  async function kvPutJson(env, key, value, options) {
    await env.SOLWATCH_KV.put(key, JSON.stringify(value), options);
  }
  async function readIndex(env) {
    const index = await kvGetJson(env, INDEX_KEY);
    if (Array.isArray(index)) {
      return index.filter((id) => isValidChatId(String(id))).map(String);
    }
    return null;
  }
  async function writeIndex(env, chatIds) {
    await kvPutJson(env, INDEX_KEY, [...new Set(chatIds.map(String))]);
  }
  async function listWatchChatIds(env) {
    const indexed = await readIndex(env);
    if (indexed) return indexed;
    // Index missing (first deploy / manual KV edit): rebuild from a
    // prefix list. This is the only list call in the design; the index
    // keeps steady-state cron cycles list-free (KV list quota is small).
    const chatIds = [];
    let cursor;
    do {
      const page = await env.SOLWATCH_KV.list(
        { prefix: WATCH_PREFIX, cursor });
      for (const key of page.keys || []) {
        const id = String(key.name || '').slice(WATCH_PREFIX.length);
        if (isValidChatId(id)) chatIds.push(id);
      }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    if (chatIds.length) {
      await writeIndex(env, chatIds).catch(() => null);
    }
    return chatIds;
  }
  async function addToIndex(env, chatId) {
    const index = await readIndex(env);
    if (index && index.includes(chatId)) return;
    await writeIndex(env, [...(index || []), chatId]);
  }
  async function removeFromIndex(env, chatId) {
    const index = await readIndex(env);
    if (!index || !index.includes(chatId)) return;
    await writeIndex(env, index.filter((id) => id !== chatId));
  }

  /* Pairing codes are stored under pair:<sha256(code)> with a 15-minute
     KV TTL. Hashing means a KV listing/backup does not directly reveal
     usable codes; with only 10^6 codes that is defence-in-depth, not
     secrecy — the real protections are expiry, single-use consumption,
     and the app-facing rate limit. */
  async function issuePairCode(env, chatId) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = randomCode();
      if (!isValidPairCode(code)) continue;
      const key = PAIR_PREFIX + await sha256Hex(code);
      const existing = await kvGetJson(env, key);
      if (existing) continue;
      const issuedAt = now();
      await kvPutJson(env, key,
        { chatId, createdAt: issuedAt,
          expiresAt: issuedAt + PAIR_CODE_TTL_SECONDS * 1000 },
        { expirationTtl: PAIR_CODE_TTL_SECONDS });
      return code;
    }
    throw new Error('pairing code unavailable');
  }
  /* Claim = look up + delete immediately, so a code can never be used
     twice even under concurrent requests. Returns chatId or null. */
  async function claimPairCode(env, code) {
    if (!isValidPairCode(code)) return null;
    const key = PAIR_PREFIX + await sha256Hex(code.trim());
    const record = await kvGetJson(env, key);
    if (!record || !isValidChatId(String(record.chatId || ''))) return null;
    await env.SOLWATCH_KV.delete(key);
    if (Number.isFinite(record.expiresAt) && record.expiresAt < now()) {
      return null;
    }
    return String(record.chatId);
  }

  async function sendTelegram(env, chatId, text) {
    // Token goes in the URL path per Bot API design; never log the URL.
    const res = await fetchImpl(
      'https://api.telegram.org/bot' + env.TELEGRAM_BOT_TOKEN + '/sendMessage',
      { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text,
          disable_web_page_preview: true }) });
    if (!res.ok) throw new Error('telegram send failed: HTTP ' + res.status);
    const body = await res.json().catch(() => null);
    if (body && body.ok === false) {
      throw new Error('telegram send rejected');
    }
  }
  async function sendTelegramPaced(env, chatId, messages) {
    for (let i = 0; i < messages.length; i++) {
      if (i > 0 && telegramPacingMs > 0) await sleep(telegramPacingMs);
      await sendTelegram(env, chatId, messages[i]);
    }
  }

  /* Helius RPC with a per-cycle subrequest budget counter. The counter
     object is shared across the whole cron cycle. */
  async function heliusRpc(env, budget, method, params) {
    if (budget && budget.used >= RPC_BUDGET_PER_CYCLE) {
      const err = new Error('rpc budget exhausted');
      err.code = 'RPC_BUDGET';
      throw err;
    }
    if (budget) budget.used += 1;
    const res = await fetchImpl(
      'https://mainnet.helius-rpc.com/?api-key=' + env.HELIUS_API_KEY,
      { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
    if (!res.ok) throw new Error('helius http ' + res.status);
    const body = await res.json();
    if (body && body.error) {
      throw new Error('helius rpc error: ' +
        String(body.error.message || 'unknown').slice(0, 120));
    }
    return body ? body.result : null;
  }

  /* Phase 9: one batched Enhanced Transactions call for a wallet's
     fresh signatures. Counts as one Worker subrequest in the cycle
     budget; Helius credit cost is 100/request (official docs), which
     is why callers batch and cap batches per cycle. ANY failure
     returns an empty map — polling falls back to inferred labels and
     seen-state handling is untouched. */
  async function enhancedBatch(env, budget, signatures) {
    const wanted = [...new Set(signatures || [])].slice(0, 10);
    if (!wanted.length || !env.HELIUS_API_KEY) return new Map();
    if (budget && budget.used >= RPC_BUDGET_PER_CYCLE) return new Map();
    if (budget) budget.used += 1;
    try {
      const res = await fetchImpl(
        'https://mainnet.helius-rpc.com/v0/transactions?api-key=' +
          env.HELIUS_API_KEY,
        { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ transactions: wanted,
            commitment: 'finalized' }) });
      if (!res.ok) return new Map();
      const json = await res.json().catch(() => null);
      if (!Array.isArray(json)) return new Map();
      const bySig = new Map();
      json.forEach((item) => {
        const norm = normalizeEnhancedTx(item);
        if (norm && norm.signature) bySig.set(norm.signature, item);
      });
      return bySig;
    } catch {
      return new Map();
    }
  }

  /* Self-register the Telegram webhook using only env secrets, so the
     bot token never has to leave Cloudflare (no token-in-URL setup call
     from a browser or chat). The target URL is fixed to this Worker's
     own /telegram/webhook route and the secret comes from env, so
     triggering this is idempotent and cannot point the bot elsewhere. */
  async function setupWebhook(env, webhookUrl) {
    if (!env || !env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_WEBHOOK_SECRET) {
      return { ok: false, status: 503, error: 'backend not configured' };
    }
    const api = 'https://api.telegram.org/bot' + env.TELEGRAM_BOT_TOKEN;
    const setRes = await fetchImpl(api + '/setWebhook', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: webhookUrl,
        secret_token: env.TELEGRAM_WEBHOOK_SECRET,
        allowed_updates: ['message'] }) });
    const setBody = await setRes.json().catch(() => null);
    if (!setRes.ok || !setBody || setBody.ok !== true) {
      return { ok: false, status: 502,
        error: 'telegram setWebhook rejected (HTTP ' + setRes.status + ')' };
    }
    const infoRes = await fetchImpl(api + '/getWebhookInfo');
    const infoBody = await infoRes.json().catch(() => null);
    const info = infoBody && infoBody.ok === true ? infoBody.result : null;
    return { ok: true, status: 200, webhookUrl,
      pendingUpdateCount: info && Number.isFinite(info.pending_update_count)
        ? info.pending_update_count : null,
      hasLastError: Boolean(info && info.last_error_date) };
  }

  function health(env) {
    return { ok: true, configured: backendConfigured(env),
      kv: Boolean(env && env.SOLWATCH_KV),
      telegram: Boolean(env && env.TELEGRAM_BOT_TOKEN),
      helius: Boolean(env && env.HELIUS_API_KEY),
      checkIntervalSeconds: CHECK_INTERVAL_SECONDS,
      maxWalletsPerChat: MAX_WALLETS_PER_CHAT };
  }

  async function handleWebhook(request, env) {
    if (!backendConfigured(env)) {
      return jsonResponse(503, { ok: false, error: 'backend not configured' });
    }
    if (env.TELEGRAM_WEBHOOK_SECRET) {
      const presented = request.headers.get('X-Telegram-Bot-Api-Secret-Token');
      if (!timingSafeEqual(presented, env.TELEGRAM_WEBHOOK_SECRET)) {
        return jsonResponse(401, { ok: false, error: 'unauthorized' });
      }
    }
    const bodyText = await request.text();
    if (bodyText.length > WEBHOOK_BODY_MAX_BYTES) {
      return jsonResponse(413, { ok: false, error: 'body too large' });
    }
    let update;
    try {
      update = JSON.parse(bodyText);
    } catch {
      return jsonResponse(400, { ok: false, error: 'invalid json' });
    }
    const message = update && update.message;
    const chat = message && message.chat;
    const chatId = chat && chat.id !== undefined ? String(chat.id) : '';
    const text = message && typeof message.text === 'string'
      ? message.text.trim() : '';
    if (!isValidChatId(chatId) || !text.startsWith('/')) {
      return jsonResponse(200, { ok: true, ignored: true });
    }
    const command = text.split(/\s+/)[0].toLowerCase().split('@')[0];
    try {
      if (chat.type && chat.type !== 'private') {
        await sendTelegram(env, chatId,
          'SOLWATCH pairing codes are private — message this bot directly ' +
          '(not in a group) and send /start there.');
        return jsonResponse(200, { ok: true });
      }
      if (command === '/start' || command === '/pair') {
        const code = await issuePairCode(env, chatId);
        await sendTelegram(env, chatId,
          'SOLWATCH 24/7 Telegram alerts\n' +
          'Your pairing code: ' + code + '\n' +
          'Enter it in SOLWATCH (Watchlist → 24/7 Telegram alerts) within ' +
          '15 minutes to register your watched wallets. The code works ' +
          'once — never share it. Checks run about every 2 minutes.\n' +
          'Commands: /status shows your registration, /stop removes it.');
      } else if (command === '/status') {
        const record = await kvGetJson(env, WATCH_PREFIX + chatId);
        if (!record || !Array.isArray(record.wallets) || !record.wallets.length) {
          await sendTelegram(env, chatId,
            'No wallets registered for this chat yet. Send /start to get a ' +
            'pairing code, then register from SOLWATCH.');
        } else {
          const lines = record.wallets.map((w) =>
            '- ' + sanitizeLabel(w.label) + ' (' +
            truncateAddress(w.address) + ')');
          await sendTelegram(env, chatId,
            'SOLWATCH is watching ' + record.wallets.length +
            ' wallet(s) for this chat:\n' + lines.join('\n') +
            '\nChecks run about every 2 minutes. Send /stop to unregister.');
        }
      } else if (command === '/stop') {
        await env.SOLWATCH_KV.delete(WATCH_PREFIX + chatId);
        await removeFromIndex(env, chatId);
        await sendTelegram(env, chatId,
          'Unregistered. SOLWATCH will no longer send backend alerts to ' +
          'this chat. Send /start any time to pair again.');
      } else {
        await sendTelegram(env, chatId,
          'SOLWATCH alerts bot. Commands: /start (pairing code), ' +
          '/status, /stop. Checks run about every 2 minutes; alerts are ' +
          'evidence summaries, not financial advice.');
      }
    } catch {
      // Generic operational failure only — never log chat ids or text.
      console.error('SOLWATCH telegram webhook handling failed');
      return jsonResponse(200, { ok: true, handled: false });
    }
    return jsonResponse(200, { ok: true });
  }

  async function readWatchBody(request) {
    const bodyText = await request.text();
    if (bodyText.length > WATCH_BODY_MAX_BYTES) return { error: 'body too large', status: 413 };
    try {
      return { body: JSON.parse(bodyText) };
    } catch {
      return { error: 'invalid json', status: 400 };
    }
  }

  async function handleRegister(env, body, cors) {
    const validated = validateWalletList(body && body.wallets);
    if (!validated.ok) {
      return jsonResponse(400, { ok: false, error: validated.error }, cors);
    }
    const chatId = await claimPairCode(env, body && body.code);
    if (!chatId) {
      return jsonResponse(401,
        { ok: false, error: 'pairing code invalid, expired, or already used' },
        cors);
    }
    const existing = await kvGetJson(env, WATCH_PREFIX + chatId);
    if (!existing) {
      const chatIds = await listWatchChatIds(env);
      if (chatIds.length >= MAX_REGISTERED_CHATS) {
        return jsonResponse(503,
          { ok: false, error: 'backend at capacity — try again later' }, cors);
      }
    }
    const previousSeen = (existing && existing.seen) || {};
    const seen = {};
    let baselinePending = 0;
    const budget = { used: 0 };
    for (const wallet of validated.wallets) {
      const prior = previousSeen[wallet.address];
      if (prior && prior.sig) {
        seen[wallet.address] = prior;
        continue;
      }
      // Baseline: latest signature now, so old transactions never alert.
      // A failed baseline leaves sig null; the first poll cycle then
      // baselines silently instead of alerting history.
      try {
        const sigs = await heliusRpc(env, budget,
          'getSignaturesForAddress',
          [wallet.address, { limit: 1 }]);
        const latest = Array.isArray(sigs) && sigs.length ? sigs[0] : null;
        seen[wallet.address] = {
          sig: latest ? latest.signature : null,
          ts: latest && Number.isFinite(latest.blockTime)
            ? latest.blockTime : null,
          lastActivityTs: latest && Number.isFinite(latest.blockTime)
            ? latest.blockTime : null,
        };
        if (!latest) baselinePending += 1;
      } catch {
        seen[wallet.address] = { sig: null, ts: null, lastActivityTs: null };
        baselinePending += 1;
      }
    }
    const timestamp = now();
    const record = {
      wallets: validated.wallets,
      labels: Object.fromEntries(
        validated.wallets.map((w) => [w.address, w.label])),
      seen,
      seenEvents: Array.isArray(existing && existing.seenEvents)
        ? existing.seenEvents.slice(-SEEN_EVENTS_CAP) : [],
      createdAt: existing && Number.isFinite(existing.createdAt)
        ? existing.createdAt : timestamp,
      updatedAt: timestamp,
      lastCheckedAt: existing && Number.isFinite(existing.lastCheckedAt)
        ? existing.lastCheckedAt : null,
    };
    await kvPutJson(env, WATCH_PREFIX + chatId, record);
    await addToIndex(env, chatId);
    return jsonResponse(200, { ok: true, registered: true,
      chat: maskChatId(chatId), walletCount: validated.wallets.length,
      baselinePending, checkIntervalSeconds: CHECK_INTERVAL_SECONDS }, cors);
  }

  async function handleStatus(env, body, cors) {
    const chatId = await claimPairCode(env, body && body.code);
    if (!chatId) {
      return jsonResponse(401,
        { ok: false, error: 'pairing code invalid, expired, or already used' },
        cors);
    }
    const record = await kvGetJson(env, WATCH_PREFIX + chatId);
    if (!record || !Array.isArray(record.wallets)) {
      return jsonResponse(200, { ok: true, registered: false,
        chat: maskChatId(chatId), walletCount: 0, wallets: [],
        checkIntervalSeconds: CHECK_INTERVAL_SECONDS }, cors);
    }
    return jsonResponse(200, { ok: true, registered: true,
      chat: maskChatId(chatId), walletCount: record.wallets.length,
      wallets: record.wallets.map((w) => ({
        address: truncateAddress(w.address), label: sanitizeLabel(w.label) })),
      createdAt: record.createdAt || null,
      updatedAt: record.updatedAt || null,
      lastCheckedAt: record.lastCheckedAt || null,
      checkIntervalSeconds: CHECK_INTERVAL_SECONDS }, cors);
  }

  async function handleUnregister(env, body, cors) {
    const chatId = await claimPairCode(env, body && body.code);
    if (!chatId) {
      return jsonResponse(401,
        { ok: false, error: 'pairing code invalid, expired, or already used' },
        cors);
    }
    await env.SOLWATCH_KV.delete(WATCH_PREFIX + chatId);
    await removeFromIndex(env, chatId);
    return jsonResponse(200, { ok: true, registered: false,
      chat: maskChatId(chatId), walletCount: 0 }, cors);
  }

  async function handleWatchApi(request, env, pathname, cors) {
    if (!backendConfigured(env) || !env.HELIUS_API_KEY) {
      return jsonResponse(503,
        { ok: false, error: 'backend not configured' }, cors);
    }
    const parsed = await readWatchBody(request);
    if (parsed.error) {
      return jsonResponse(parsed.status,
        { ok: false, error: parsed.error }, cors);
    }
    try {
      if (pathname === '/watch/register') {
        return await handleRegister(env, parsed.body, cors);
      }
      if (pathname === '/watch/status') {
        return await handleStatus(env, parsed.body, cors);
      }
      if (pathname === '/watch/unregister') {
        return await handleUnregister(env, parsed.body, cors);
      }
    } catch {
      console.error('SOLWATCH watch api failed');
      return jsonResponse(500,
        { ok: false, error: 'backend error — try again' }, cors);
    }
    return jsonResponse(404, { ok: false, error: 'not found' }, cors);
  }

  /* One cron poll cycle. Sequential by design (Helius rate limits,
     Workers subrequest budget, Telegram pacing). KV writes happen only
     when seen-state actually changed, because free-tier KV writes are
     the tightest quota in this design. */
  async function runPollCycle(env) {
    if (!backendConfigured(env) || !env.HELIUS_API_KEY) {
      return { skipped: true, reason: 'backend not configured',
        chats: 0, wallets: 0, alerts: 0, errors: 0, deferred: 0 };
    }
    const budget = { used: 0 };
    let classifyUsed = 0;
    const summary = { skipped: false, chats: 0, wallets: 0, alerts: 0,
      messages: 0, errors: 0, deferred: 0, skippedClassified: 0,
      rpcUsed: 0, enhancedBatches: 0, enhancedConfirmed: 0 };
    // Signature lists and parsed txs are cached per cycle so the same
    // wallet watched by several chats costs one RPC poll, not one each.
    const sigCache = new Map();
    const txCache = new Map();
    const enhancedCache = new Map(); // signature -> item | null (attempted)
    let enhancedBatchesUsed = 0;
    async function signaturesFor(address) {
      if (!sigCache.has(address)) {
        sigCache.set(address, await heliusRpc(env, budget,
          'getSignaturesForAddress',
          [address, { limit: SIGNATURES_PER_POLL }]));
      }
      return sigCache.get(address);
    }
    async function classifiedTx(address, signature) {
      const cacheKey = address + '|' + signature;
      if (!txCache.has(cacheKey)) {
        const enhancedItem = enhancedCache.get(signature);
        const indexed = enhancedItem
          ? classifyEnhancedBackendTx(enhancedItem, address) : null;
        if (indexed) {
          summary.enhancedConfirmed += 1;
          txCache.set(cacheKey, indexed);
        } else {
          const tx = await heliusRpc(env, budget, 'getTransaction',
            [signature,
              { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }]);
          txCache.set(cacheKey, classifyBackendTx(tx, address));
        }
      }
      return txCache.get(cacheKey);
    }
    /* Prefetch enhanced parses for one wallet's fresh signatures in a
       single batched call, bounded per cycle. Failure/cap leaves the
       cache empty for those signatures and classification infers. */
    async function prefetchEnhanced(signatures) {
      const missing = [...new Set(signatures || [])]
        .filter((sig) => !enhancedCache.has(sig));
      if (!missing.length) return;
      if (enhancedBatchesUsed >= ENHANCED_BATCH_CAP_PER_CYCLE ||
          budget.used + 1 > RPC_BUDGET_PER_CYCLE) {
        missing.forEach((sig) => enhancedCache.set(sig, null));
        return;
      }
      enhancedBatchesUsed += 1;
      summary.enhancedBatches += 1;
      const bySig = await enhancedBatch(env, budget, missing);
      missing.forEach((sig) =>
        enhancedCache.set(sig, bySig.get(sig) || null));
    }

    const chatIds = await listWatchChatIds(env);
    for (const chatId of chatIds) {
      const record = await kvGetJson(env, WATCH_PREFIX + chatId)
        .catch(() => null);
      if (!record || !Array.isArray(record.wallets) || !record.wallets.length) {
        continue;
      }
      summary.chats += 1;
      const events = [];
      let skippedClassified = 0;
      let recordChanged = false;
      const nextSeen = { ...(record.seen || {}) };
      const seenEvents = new Set(
        Array.isArray(record.seenEvents) ? record.seenEvents : []);
      const eventWalletAddresses = new Set();

      for (const wallet of record.wallets) {
        summary.wallets += 1;
        const address = wallet.address;
        if (!isValidSolanaAddress(address)) { summary.errors += 1; continue; }
        let list;
        try {
          const sigs = await signaturesFor(address);
          list = (Array.isArray(sigs) ? sigs : [])
            .filter((s) => s && typeof s.signature === 'string');
        } catch (e) {
          if (e && e.code === 'RPC_BUDGET') summary.deferred += 1;
          else summary.errors += 1;
          continue;
        }
        const prior = nextSeen[address] || null;
        const latest = list.length ? list[0] : null;
        if (!prior || !prior.sig) {
          // Baseline silently: existing history must never alert.
          nextSeen[address] = {
            sig: latest ? latest.signature : null,
            ts: latest && Number.isFinite(latest.blockTime)
              ? latest.blockTime : null,
            lastActivityTs: latest && Number.isFinite(latest.blockTime)
              ? latest.blockTime : null,
          };
          recordChanged = true;
          continue;
        }
        const seenIndex = list.findIndex((s) => s.signature === prior.sig);
        const fresh = seenIndex === -1 ? list : list.slice(0, seenIndex);
        if (!fresh.length) continue;
        const toClassify = fresh.slice(0, CLASSIFY_CAP_PER_WALLET);
        if (classifyUsed + toClassify.length > CLASSIFY_CAP_PER_CYCLE ||
            budget.used + toClassify.length + 1 > RPC_BUDGET_PER_CYCLE) {
          // Defer the whole wallet: seen-state stays put so the next
          // cycle retries instead of silently dropping these moves.
          summary.deferred += 1;
          continue;
        }
        skippedClassified += Math.max(0, fresh.length - toClassify.length);
        const walletEvents = [];
        const oldestFresh = fresh[fresh.length - 1];
        const prevActivity = Number.isFinite(prior.lastActivityTs)
          ? prior.lastActivityTs : prior.ts;
        if (Number.isFinite(prevActivity) &&
            Number.isFinite(oldestFresh.blockTime) &&
            oldestFresh.blockTime - prevActivity > REVIVAL_GAP_SECONDS) {
          const revival = revivalEvent({ wallet: address,
            label: wallet.label, sig: oldestFresh,
            gapDays: Math.floor(
              (oldestFresh.blockTime - prevActivity) / 86400) });
          if (revival && !seenEvents.has(revival.key)) {
            walletEvents.push(revival);
          }
        }
        await prefetchEnhanced(toClassify.map((sig) => sig.signature));
        let classifyFailed = false;
        for (const sig of toClassify.slice().reverse()) {
          let cls;
          try {
            classifyUsed += 1;
            cls = await classifiedTx(address, sig.signature);
          } catch (e) {
            if (e && e.code === 'RPC_BUDGET') summary.deferred += 1;
            else summary.errors += 1;
            classifyFailed = true;
            break;
          }
          const event = backendWalletEvent(
            { wallet: address, label: wallet.label, sig, cls });
          if (event && !seenEvents.has(event.key)) walletEvents.push(event);
        }
        if (classifyFailed) continue; // retry next cycle, seen untouched
        walletEvents.forEach((event) => {
          events.push(event);
          seenEvents.add(event.key);
          eventWalletAddresses.add(address);
        });
        nextSeen[address] = {
          sig: latest.signature,
          ts: Number.isFinite(latest.blockTime) ? latest.blockTime : prior.ts,
          lastActivityTs: Number.isFinite(latest.blockTime)
            ? latest.blockTime : prevActivity,
        };
        recordChanged = true;
      }

      summary.skippedClassified += skippedClassified;
      let sendFailed = false;
      if (events.length || skippedClassified > 0) {
        const messages = planAlertMessages(events, skippedClassified);
        try {
          await sendTelegramPaced(env, chatId, messages);
          summary.alerts += events.length;
          summary.messages += messages.length;
        } catch {
          sendFailed = true;
          summary.errors += 1;
        }
      }
      if (sendFailed) {
        // Keep seen-state for wallets whose alerts did not deliver, so
        // the next cycle retries them; non-alert wallets may advance.
        for (const address of eventWalletAddresses) {
          if (record.seen && record.seen[address]) {
            nextSeen[address] = record.seen[address];
          } else {
            delete nextSeen[address];
          }
        }
        events.forEach((event) => seenEvents.delete(event.key));
      }
      if (recordChanged) {
        const nextRecord = { ...record, seen: nextSeen,
          seenEvents: [...seenEvents].slice(-SEEN_EVENTS_CAP),
          lastCheckedAt: now(), updatedAt: record.updatedAt || now() };
        await kvPutJson(env, WATCH_PREFIX + chatId, nextRecord)
          .catch(() => { summary.errors += 1; });
      }
    }
    summary.rpcUsed = budget.used;
    return summary;
  }

  return { health, handleWebhook, handleWatchApi, runPollCycle,
    issuePairCode, claimPairCode, setupWebhook };
}
