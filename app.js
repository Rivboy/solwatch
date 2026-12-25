'use strict';
/* SOLWATCH v2.3.1 (Phase 9 indexed swap decoding via Helius Enhanced
   Transactions through the proxy, evidence-graded confirmed vs inferred;
   Phase 8 backend Telegram alerts live; Phase 7 dev history + launchpad truth;
   Phase 6 live watch; Phase 5 evidence depth; Phase 4 made
   all 12 modules run live) — Solana developer & insider early-warning
   intelligence. Phase 6 adds Live Watch (sequential re-checks while the
   app stays open — explicitly not a 24/7 server), deeper rule-based
   Analyst answers (compare / what-changed / insiders), a shareable PNG
   risk report card, and a bounded common-funder check for fresh holders.
   Live data only: Solana mainnet-beta public RPC, BSC public RPC,
   DexScreener, CoinGecko. Phase 2 adds: creator/dev discovery attempt
   (candidate evidence, never proven identity), instruction-aware tx
   classification (swap sell/buy, transfer, burn, liquidity-ish), and a
   coordinated-activity check across recently scanned watchlist wallets.
   Phase 3 adds: fresh-wallet cluster check (bounded top-holder sample),
   bundle/sniper launch-burst heuristic (labelled heuristic, not proof),
   and a deeper DexScreener liquidity panel (lock status UNKNOWN).
   See ROADMAP.md for all 12 approved modules and their phases.
   Core honesty rules:
   - A transfer is NEVER labelled a sale. "Confirmed swap" requires the
     Helius indexer to type the tx SWAP with wallet legs; parsed balance
     evidence alone (token out + asset in) earns only "swap-like".
   - Risk score is observed-risk, not a rug probability.
   - Fallback/demo data is always labelled as such. */

/* ============================== utilities ============================== */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = (a) => (a && a.length > 14 ? a.slice(0, 6) + '…' + a.slice(-6) : a || '—');
const solscanAccount = (a) => 'https://solscan.io/account/' + encodeURIComponent(a);
const solscanTx = (s) => 'https://solscan.io/tx/' + encodeURIComponent(s);
const solscanToken = (a) => 'https://solscan.io/token/' + encodeURIComponent(a);
const bscscanAccount = (a) => 'https://bscscan.com/address/' + encodeURIComponent(a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Floating async UI actions: scan/module functions already show their own
// errors in-page; this catches anything escaping them so it is logged
// honestly instead of becoming an unhandled rejection.
function logAsyncError(context) {
  return (e) => console.error('SOLWATCH ' + context + ' failed:', e);
}

function fmtNum(n, digits = 2) {
  if (n === null || n === undefined) return '—';
  const num = Number(n);
  if (!Number.isFinite(num)) return '—';
  if (Math.abs(num) >= 1e12) return (num / 1e12).toFixed(digits) + 'T';
  if (Math.abs(num) >= 1e9) return (num / 1e9).toFixed(digits) + 'B';
  if (Math.abs(num) >= 1e6) return (num / 1e6).toFixed(digits) + 'M';
  if (Math.abs(num) >= 1e3) return (num / 1e3).toFixed(digits) + 'K';
  if (Math.abs(num) >= 1) return num.toLocaleString('en-US', { maximumFractionDigits: digits });
  if (num === 0) return '0';
  return num.toPrecision(3);
}
function fmtUsd(n) {
  if (n === null || n === undefined) return '—';
  const num = Number(n);
  if (!Number.isFinite(num)) return '—';
  if (Math.abs(num) < 0.01 && num !== 0) return '$' + num.toPrecision(3);
  return '$' + fmtNum(num, 2);
}
function fmtPct(n, digits = 2) {
  if (n === null || n === undefined) return '—';
  const num = Number(n);
  if (!Number.isFinite(num)) return '—';
  return (num > 0 ? '+' : '') + num.toFixed(digits) + '%';
}
function timeAgo(unixSec) {
  if (!unixSec) return 'time unknown';
  const s = Math.max(0, Math.round(Date.now() / 1000 - unixSec));
  if (s < 60) return s + 's ago';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  if (s < 86400 * 30) return Math.floor(s / 86400) + 'd ago';
  if (s < 86400 * 365) return Math.floor(s / (86400 * 30)) + 'mo ago';
  return (s / (86400 * 365)).toFixed(1) + 'y ago';
}
/* Plain wording for 24h buy/sell imbalance ((buys-sells)/(buys+sells)). */
function imbalanceLabel(imbalance) {
  if (imbalance === null || imbalance === undefined ||
      !Number.isFinite(imbalance)) return 'no trade data';
  if (Math.abs(imbalance) < 0.01) return 'buys and sells balanced';
  const pct = Math.abs(imbalance * 100).toFixed(1) + '% imbalance';
  return (imbalance > 0 ? 'more buys than sells' : 'more sells than buys') +
    ' · ' + pct;
}
/* Liquidity-depth sentence, only as strong as the number allows. */
function liquidityDepthNote(liqUsd) {
  if (liqUsd === null || liqUsd === undefined || !Number.isFinite(liqUsd))
    return '';
  if (liqUsd < 10000) return ' Thin liquidity means exits move price hard.';
  if (liqUsd < 50000)
    return ' Liquidity is modest — larger exits will still move price.';
  return '';
}
function fmtDate(unixSec) {
  if (!unixSec) return '—';
  return new Date(unixSec * 1000).toLocaleString('en-GB',
    { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/* Base58 validation: must decode to exactly 32 bytes (a Solana public key). */
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function isValidSolanaAddress(addr) {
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
  // bytes[] is little-endian magnitude; a lone [0] means the value is zero
  // (e.g. System Program 111...1), whose length is exactly the leading 1s.
  const magnitude = (bytes.length === 1 && bytes[0] === 0) ? 0 : bytes.length;
  return leadingZeros + magnitude === 32;
}

/* ===================== v1.5 pure helpers (unit-tested) ===================== */
/* BSC address: 0x + 40 hex chars. Checksum case is accepted as-is; the link
   between a Solana wallet and a BSC address is user-asserted, never proven. */
function isValidBscAddress(addr) {
  return typeof addr === 'string' && /^0x[0-9a-fA-F]{40}$/.test(addr.trim());
}
/* Wei (hex string from eth_getBalance) -> BNB number via BigInt, exact to
   6 decimal places without float overflow on large balances. */
function weiHexToBnb(hex) {
  if (typeof hex !== 'string' || !/^0x[0-9a-fA-F]+$/.test(hex)) return null;
  const wei = BigInt(hex);
  const whole = wei / 1000000000000000000n;
  const frac = (wei % 1000000000000000000n) / 1000000000000n; // 6 dp
  return Number(whole) + Number(frac) / 1e6;
}
/* Holder-churn ACTIVITY PROXY from recent mint signatures. This measures how
   fast transactions touching the mint arrive — it is NOT a holder-count
   change (that needs holder snapshots, Phase 2). Labelled as a proxy in UI. */
function churnProxy(sigs, nowSec) {
  const now = nowSec || Date.now() / 1000;
  const times = (sigs || []).filter((s) => s.blockTime).map((s) => s.blockTime)
    .sort((a, b) => b - a);
  if (times.length < 2) {
    return { available: false, txCount: times.length,
      verdict: 'Not enough recent mint activity to estimate churn pace.' };
  }
  const spanHours = Math.max((times[0] - times[times.length - 1]) / 3600, 1 / 60);
  const ratePerHour = times.length / spanHours;
  const failed = (sigs || []).filter((s) => s.err).length;
  const failedShare = sigs.length ? failed / sigs.length : 0;
  const lastAgeHours = Math.max(0, (now - times[0]) / 3600);
  const verdict = lastAgeHours > 72 ? 'Quiet — no mint activity for days; churn pace stale.'
    : ratePerHour >= 20 ? 'Frenetic activity pace — fast rotation, check who is exiting.'
    : ratePerHour >= 4 ? 'Busy activity pace.'
    : ratePerHour >= 0.5 ? 'Steady activity pace.'
    : 'Slow activity pace.';
  return { available: true, txCount: times.length, spanHours,
    ratePerHour, failedShare, lastAgeHours, verdict };
}
/* Dev-reputation HEURISTIC from one wallet scan's observed behaviour.
   Explicitly NOT launch history (that needs indexed deployer linkage,
   Phase 2-3). Caution score 0-100 with every factor's evidence shown. */
function devReputation({ activity, classified, holdingsCount, sol, launchHistory }) {
  const cls = classified || [];
  const sellCls = cls.filter((c) => c.cls && c.cls.kind === 'swap' && c.cls.subtype !== 'buy');
  const swaps = sellCls.length;
  const confirmedSwaps = sellCls.filter((c) => c.cls.evidenceGrade === 'indexed-confirmed').length;
  const transfers = cls.filter((c) => c.cls && c.cls.kind === 'transfer').length;
  const receives = cls.filter((c) => c.cls && c.cls.kind === 'receive').length;
  const factors = [];
  let score = 0;
  const swapPts = Math.min(36, swaps * 12);
  score += swapPts;
  factors.push({ name: 'Sell evidence (confirmed + swap-like)', points: swapPts,
    evidence: `${swaps} of last ${cls.length} classified txs are sells (${confirmedSwaps} indexer-confirmed, ${swaps - confirmedSwaps} inferred swap-like; buys excluded).` });
  const distPts = Math.min(24, transfers * 8);
  score += distPts;
  factors.push({ name: 'Distributions out', points: distPts,
    evidence: `${transfers} transfer(s) out with nothing back — distribution, not confirmed sales.` });
  let revivalPts = 0;
  if (activity && activity.revivalGapDays) revivalPts = 20;
  else if (activity && activity.last && Date.now() / 1000 - activity.last > 30 * 86400) revivalPts = 8;
  score += revivalPts;
  factors.push({ name: 'Dormancy / revival pattern', points: revivalPts,
    evidence: activity && activity.revivalGapDays
      ? `Woke after ~${activity.revivalGapDays} days silent — revival can precede relaunch or exit.`
      : revivalPts ? 'Dormant 30+ days — first move will be the signal.'
      : 'No long silence or sudden revival in the observed window.' });
  const burstPts = activity && activity.in24h >= 5 ? 10 : activity && activity.in24h >= 2 ? 5 : 0;
  score += burstPts;
  factors.push({ name: 'Activity burst (24h)', points: burstPts,
    evidence: `${activity ? activity.in24h : 0} tx(s) in 24h, activity score ${activity ? activity.score : '—'}/100.` });
  const thinPts = (sol !== undefined && sol < 0.05 && holdingsCount === 0) ? 10 : 0;
  score += thinPts;
  factors.push({ name: 'Wallet emptied out', points: thinPts,
    evidence: thinPts ? 'Near-zero SOL and no token holdings — wallet looks abandoned/emptied.'
      : `Holds ${fmtNum(sol, 4)} SOL and ${holdingsCount} token position(s).` });
  if (launchHistory) {
    const historyFactor = launchHistoryFactor(launchHistory);
    score += historyFactor.points;
    factors.push(historyFactor);
  }
  score = Math.min(100, score);
  const grade = score >= 60 ? 'High caution' : score >= 35 ? 'Elevated caution'
    : score >= 15 ? 'Some caution' : 'No strong caution signals observed';
  return { score, grade, factors, swaps, transfers, receives,
    disclaimer: launchHistory
      ? 'Heuristic from this scan plus a bounded launch-history sample — not proof of intent, and no-pair-found is not proof of a rug.'
      : 'Heuristic from this scan only — not launch history, not proof of intent. Run module #1 for the bounded launch-history check.' };
}
/* Exposure guard: rank watchlist tokens by last risk score, riskiest first.
   Unscanned tokens sort last and stay labelled unknown. Pure + tested. */
function rankExposure(watchItems, scans) {
  return (watchItems || []).filter((x) => x.kind === 'token').map((x) => {
    const s = (scans || {})[x.address];
    return { address: x.address, label: x.label || '',
      risk: s && s.risk !== undefined ? s.risk : null,
      symbol: s && s.symbol ? s.symbol : null,
      scannedAt: s && s.at ? s.at : null };
  }).sort((a, b) => {
    if (a.risk === null && b.risk === null) return 0;
    if (a.risk === null) return 1;
    if (b.risk === null) return -1;
    return b.risk - a.risk;
  });
}


/* ================= Phase 2 pure helpers (unit-tested) =================== */
/* Known Solana DEX / launchpad programs. Presence in a tx is evidence a
   swap/liquidity route was used — combined with balance deltas, never alone. */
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
/* Flatten top-level + inner parsed instructions from a jsonParsed tx. */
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
  const ixs = parsedInstructions(tx);
  const programs = new Set(), types = new Set(), dexNames = new Set();
  let burn = false, liquidity = false, mintInit = false, mintTo = false;
  for (const ix of ixs) {
    const pid = ix.programId || '';
    if (pid) programs.add(pid);
    if (DEX_PROGRAMS[pid]) dexNames.add(DEX_PROGRAMS[pid]);
    const type = ix.parsed && ix.parsed.type;
    if (type) {
      types.add(type);
      const t = String(type).toLowerCase();
      if (t === 'burn' || t === 'burnchecked') burn = true;
      if (/liquid|deposit|withdraw|addliquidity|removeliquidity|increase_liquidity|decrease_liquidity/.test(t)) liquidity = true;
      if (/initializemint/.test(t)) mintInit = true;
      if (t === 'mintto' || t === 'minttochecked') mintTo = true;
    }
    // Unparsed DEX instructions still count as route evidence via program id.
    if (/liquid/i.test(String(ix.program || ''))) liquidity = true;
  }
  return { programs: [...programs], types: [...types], dexNames: [...dexNames],
    burn, liquidity, mintInit, mintTo };
}
/* Actors in a parsed tx: fee payer, signers, and instruction authorities
   touching a given mint. Used for creator-discovery candidates. */
function extractTxActors(tx, mint) {
  const keys = ((tx && tx.transaction && tx.transaction.message &&
    tx.transaction.message.accountKeys) || [])
    .map((k) => (typeof k === 'string' ? { pubkey: k } : k));
  const signers = keys.filter((k) => k.signer).map((k) => k.pubkey);
  const feePayer = keys.length ? keys[0].pubkey : null;
  const authorities = new Set();
  for (const ix of parsedInstructions(tx)) {
    const info = ix.parsed && ix.parsed.info;
    if (!info) continue;
    const touchesMint = !mint || info.mint === mint || info.mintAccount === mint;
    if (!touchesMint) continue;
    for (const field of ['authority', 'mintAuthority', 'freezeAuthority', 'owner', 'source']) {
      if (typeof info[field] === 'string' && info[field].length >= 32) authorities.add(info[field]);
    }
  }
  return { feePayer, signers, authorities: [...authorities] };
}
/* Creator/dev discovery ATTEMPT. Surfaces candidates with confidence labels
   from: live mint/freeze authorities, DexScreener pool facts, and the
   earliest signature we could reach + its parsed actors. This NEVER proves
   identity: authorities can be multisigs/programs, fee payers can be
   launchpad/bundler wallets, and paging may not reach true creation. */
function creatorCandidates({ mintInfo, dex, earliestSig, earliestTx, sigWindow, mint }) {
  const byAddr = new Map();
  const add = (address, role, confidence, evidence) => {
    if (!address || typeof address !== 'string') return;
    const prev = byAddr.get(address);
    const rank = { High: 3, Medium: 2, Low: 1 };
    if (prev) {
      prev.roles.push(role);
      prev.evidence.push(evidence);
      if (rank[confidence] > rank[prev.confidence]) prev.confidence = confidence;
    } else {
      byAddr.set(address, { address, roles: [role], confidence, evidence: [evidence] });
    }
  };
  const notes = [];
  if (mintInfo && mintInfo.mintAuthority) {
    add(mintInfo.mintAuthority, 'Mint authority (still active)', 'Medium',
      'Controls minting today. Often the dev or a program/multisig — not proven to be the human creator.');
  }
  if (mintInfo && mintInfo.freezeAuthority) {
    add(mintInfo.freezeAuthority, 'Freeze authority (still active)', 'Low',
      'Can freeze holder accounts today. Related to control, weaker creator evidence than mint authority.');
  }
  if (mintInfo && !mintInfo.mintAuthority && !mintInfo.freezeAuthority) {
    notes.push('Mint and freeze authorities are both revoked, so no live authority candidate exists — creator must come from history.');
  }
  const pairCreated = dex && dex.deepest && dex.deepest.pairCreatedAt
    ? dex.deepest.pairCreatedAt / 1000 : null;
  if (dex && dex.deepest) {
    notes.push(`Deepest pool on ${dex.deepest.dexId} created ${pairCreated ? fmtDate(pairCreated) : 'at unknown time'} ` +
      `(pair ${short(dex.deepest.pairAddress)}). Pool address is a market account, not a person — not listed as a creator candidate.`);
  }
  if (earliestSig) {
    const nearPool = pairCreated && earliestSig.blockTime &&
      Math.abs(earliestSig.blockTime - pairCreated) < 7 * 86400;
    notes.push(`Earliest signature reached in this scan: ${fmtDate(earliestSig.blockTime)} ` +
      `(${sigWindow || 'window unknown'}). ` +
      (nearPool ? 'It sits near pool creation, so its actors are worth investigating.'
        : 'It is far from pool creation / window is limited, so it may NOT be the creation transaction.'));
    if (earliestTx) {
      const actors = extractTxActors(earliestTx, mint);
      const ixEv = instructionEvidence(earliestTx);
      const creationLike = ixEv.mintInit || ixEv.mintTo;
      const conf = creationLike ? 'High' : nearPool ? 'Medium' : 'Low';
      if (actors.feePayer) add(actors.feePayer, 'Fee payer of earliest reached tx', conf,
        creationLike
          ? 'Paid for a tx containing mint-initialise/mint-to instructions for this mint — strong deployer evidence, still not proven human identity.'
          : 'Paid for the earliest tx we could reach. Could be creator, launchpad, bundler or an early trader.');
      actors.authorities.forEach((a) => {
        if (a !== actors.feePayer) add(a, 'Instruction authority in earliest reached tx', creationLike ? 'Medium' : 'Low',
          'Named as an authority/owner in instructions touching this mint in that transaction.');
      });
      if (creationLike) notes.push('Earliest reached tx contains mint-initialise/mint-to instructions — creation-like evidence.');
    }
  } else {
    notes.push('No mint signatures could be fetched, so no historical creator candidate could be attempted.');
  }
  const candidates = [...byAddr.values()].sort((a, b) =>
    ({ High: 3, Medium: 2, Low: 1 }[b.confidence] - { High: 3, Medium: 2, Low: 1 }[a.confidence]));
  return { candidates, notes,
    disclaimer: 'Candidate evidence only — SOLWATCH does not claim any address is the proven human creator. Investigate before accusing or trusting.' };
}
/* Coordinated-activity check across watchlist wallets scanned recently.
   Uses shared-memory scan summaries: each wallet scan stores classified
   event timestamps. A cluster = >=2 distinct wallets with sell/transfer
   events inside a sliding 60-minute window. Pattern, not proof of collusion:
   market-wide moves make unrelated wallets act together too. */
function coordinatedActivity(scans, watchItems, nowMs, windowMs) {
  const now = nowMs || Date.now();
  const win = windowMs || 60 * 60 * 1000;
  const wallets = (watchItems || []).filter((x) => x.kind === 'wallet');
  const events = [];
  let scannedWallets = 0;
  for (const w of wallets) {
    const s = (scans || {})[w.address];
    if (!s || !Array.isArray(s.recentEvents)) continue;
    if (now - (s.at || 0) > 7 * 86400 * 1000) continue; // stale scan
    scannedWallets++;
    for (const e of s.recentEvents) {
      if (!e || !e.at) continue;
      const kind = e.kind === 'swap' && e.subtype !== 'buy' ? 'sell'
        : e.kind === 'transfer' ? 'transfer' : null;
      if (!kind) continue;
      events.push({ wallet: w.address, label: w.label || s.label || short(w.address),
        kind, at: e.at * 1000, signature: e.signature || null,
        evidenceGrade: e.evidenceGrade || 'inferred' });
    }
  }
  events.sort((a, b) => a.at - b.at);
  const clusters = [];
  for (let i = 0; i < events.length; i++) {
    const group = events.filter((e) => e.at >= events[i].at && e.at - events[i].at <= win);
    const distinct = [...new Set(group.map((e) => e.wallet))];
    if (distinct.length >= 2) {
      const key = distinct.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).join('|') + '|' + Math.floor(events[i].at / win);
      if (!clusters.some((c) => c.key === key)) {
        clusters.push({ key, wallets: distinct,
          labels: [...new Set(group.map((e) => e.label))],
          kinds: [...new Set(group.map((e) => e.kind))],
          eventCount: group.length,
          start: group[0].at, end: group[group.length - 1].at,
          signatures: group.map((e) => e.signature).filter(Boolean).slice(0, 4),
        confirmedCount: group.filter((e) => e.evidenceGrade === 'indexed-confirmed').length });
      }
    }
  }
  // Keep the strongest few, newest first
  clusters.sort((a, b) => b.eventCount - a.eventCount || b.start - a.start);
  const top = clusters.slice(0, 3);
  return { available: scannedWallets >= 2, scannedWallets, eventCount: events.length,
    clusters: top,
    verdict: scannedWallets < 2
      ? 'Scan at least 2 watchlist wallets to check for coordinated activity.'
      : top.length
        ? `${top.length} cluster(s): multiple watched wallets sold/transferred within the same hour (${top.reduce((n, c) => n + (c.confirmedCount || 0), 0)} indexer-confirmed event(s), rest inferred). Pattern only — market-wide moves can look coordinated.`
        : 'No same-hour sell/transfer overlap across recently scanned watchlist wallets.' };
}


/* ================= Phase 3 pure helpers (unit-tested) =================== */
/* Fresh-wallet cluster check (roadmap #3, Phase 3 partial). Input entries
   are a BOUNDED sample of the largest token accounts, owner-resolved where
   possible, each with the owner wallet's earliest reachable signature.
   ageIsLowerBound=true means signature paging did not reach the wallet's
   first tx, so true age is OLDER than shown — such wallets are never
   counted as fresh. A cluster is a pattern to investigate, not proof of
   coordination: pool vaults and program accounts can appear in the sample. */
const FRESH_WALLET_DAYS = 14;
function freshWalletCluster(entries, supplyUi, nowSec) {
  const now = nowSec || Date.now() / 1000;
  const rows = (entries || []).map((e) => {
    const pct = supplyUi > 0 && e.uiAmount != null ? (e.uiAmount / supplyUi) * 100 : null;
    const ageDays = e.earliestBlockTime ? Math.max(0, (now - e.earliestBlockTime) / 86400) : null;
    const fresh = ageDays !== null && !e.ageIsLowerBound && ageDays <= FRESH_WALLET_DAYS;
    return { ...e, pct, ageDays, fresh,
      ageLabel: ageDays === null ? 'unknown'
        : (e.ageIsLowerBound ? '≥' : '') + (ageDays < 1 ? Math.round(ageDays * 24) + 'h' : ageDays.toFixed(1) + 'd') };
  });
  const sampled = rows.filter((r) => r.owner);
  const freshRows = rows.filter((r) => r.fresh);
  const sumPct = (list) => list.reduce((a, r) => a + (r.pct || 0), 0);
  const sampledPct = sumPct(rows);
  const freshPct = sumPct(freshRows);
  const unknownAge = rows.filter((r) => r.owner && r.ageDays === null).length;
  const lowerBound = rows.filter((r) => r.ageIsLowerBound).length;
  const flagged = (freshRows.length >= 3 && freshPct >= 10) ||
    (freshRows.length >= 2 && freshPct >= 20);
  const available = rows.length > 0 && sampled.length > 0;
  return { available, rows, sampleSize: rows.length, ownerResolved: sampled.length,
    sampledPct, freshCount: freshRows.length, freshPct, unknownAge, lowerBound,
    freshThresholdDays: FRESH_WALLET_DAYS, flagged,
    severity: flagged ? (freshPct >= 25 ? 'critical' : 'warning') : null,
    verdict: !available
      ? 'Fresh-wallet check unavailable — largest-holder data or owner resolution failed. Not estimated.'
      : flagged
        ? `${freshRows.length} fresh wallet(s) (≤${FRESH_WALLET_DAYS}d old) in the top-${rows.length} sample hold ${freshPct.toFixed(2)}% of supply combined — possible coordinated setup. Sample-limited pattern, not proof: pool vaults/program accounts can appear here.`
        : freshRows.length
          ? `${freshRows.length} fresh wallet(s) (≤${FRESH_WALLET_DAYS}d) in the sample hold ${freshPct.toFixed(2)}% combined — below the cluster alarm threshold. Sample-limited.`
          : `No fresh wallets (≤${FRESH_WALLET_DAYS}d) among the ${sampled.length} owner-resolved top holder(s) sampled. Sample-limited — holders outside the sample were not checked.` };
}

/* Bundle/sniper HEURISTIC (roadmap #2, Phase 3 partial). Analyses the
   earliest reachable mint signatures ONLY when they plausibly cover the
   launch window (paging reached the first tx, or the window sits near pool
   creation). Same-slot / near-slot bursts are consistent with bundled or
   sniped launches — and also with a popular fair launch. Signatures alone
   do not identify wallets or funding sources, so this never names a
   bundler and never claims a bundle share of supply. */
function bundleHeuristic({ sigs, pairCreatedAt, reachedStart } = {}) {
  const rows = (sigs || []).filter((x) => x && x.slot != null)
    .slice().sort((a, b) => a.slot - b.slot || (a.blockTime || 0) - (b.blockTime || 0));
  const first = rows[0] || null;
  // Window counts as launch-covering only if it starts at/before pool
  // creation (+1h grace). A window starting later is mid-life activity.
  const nearPool = !!(pairCreatedAt && first && first.blockTime &&
    first.blockTime <= pairCreatedAt + 3600);
  const launchWindow = !!(reachedStart || nearPool);
  if (!rows.length || !launchWindow) {
    return { available: false, launchWindow, sampleSize: rows.length,
      verdict: rows.length
        ? 'Launch window not reached — earliest signatures we can page to are far from pool creation, so no bundle/sniper heuristic is run. Indexed history (Helius) is needed for busy/old tokens.'
        : 'No earliest signatures available — bundle/sniper heuristic not run.' };
  }
  const firstSlot = first.slot;
  const firstTime = first.blockTime || null;
  const inSlots = (n) => rows.filter((r) => r.slot - firstSlot <= n).length;
  const inSecs = (n) => firstTime
    ? rows.filter((r) => r.blockTime && r.blockTime - firstTime <= n).length : null;
  const slotCounts = new Map();
  rows.forEach((r) => slotCounts.set(r.slot, (slotCounts.get(r.slot) || 0) + 1));
  const maxSameSlot = Math.max(...slotCounts.values());
  const failed = rows.filter((r) => r.err).length;
  const within5Slots = inSlots(5), within10s = inSecs(10), within60s = inSecs(60);
  const strong = maxSameSlot >= 5 || within5Slots >= 10 ||
    (within10s !== null && within10s >= 10);
  const notable = !strong && (maxSameSlot >= 3 || within5Slots >= 5 ||
    (within60s !== null && within60s >= 10));
  return { available: true, launchWindow, reachedStart: !!reachedStart, nearPool,
    sampleSize: rows.length, firstSlot, firstBlockTime: firstTime,
    firstSignature: first.signature || null,
    maxSameSlot, within5Slots, within10s, within60s,
    failedShare: rows.length ? failed / rows.length : 0,
    level: strong ? 'strong burst' : notable ? 'notable burst' : 'no strong burst',
    flagged: strong,
    verdict: (strong
      ? `Strong launch burst: ${maxSameSlot} tx in one slot, ${within5Slots} within 5 slots of the first reached tx. Consistent with bundled/sniped buying — also possible in a hot fair launch. Heuristic only: wallets and funding sources are not identified here.`
      : notable
        ? `Notable launch activity: ${maxSameSlot} tx in the busiest slot, ${within5Slots} within 5 slots. Worth a look, not a bundle claim. Heuristic only.`
        : `No strong same-slot burst in the earliest ${rows.length} signature(s) reached (${maxSameSlot} max in one slot). That does not rule out bundles spread over more slots. Heuristic only.`) };
}

/* Liquidity panel deepening (roadmap #5, Phase 3 partial) from DexScreener
   pairs. Lock status is honestly UNKNOWN: DexScreener does not prove LP
   locks, and no unlock date is ever invented here. */
function liquidityAnalysis(dex, nowSec) {
  const now = nowSec || Date.now() / 1000;
  if (!dex || !dex.deepest) {
    return { available: false, lockStatus: 'UNKNOWN',
      verdict: 'No DexScreener pool found — liquidity, lock status and unlock date are all unknown. Not estimated.' };
  }
  const pairs = (dex.pairs && dex.pairs.length ? dex.pairs : [dex.deepest]).slice()
    .sort((a, b) => ((b.liquidity && b.liquidity.usd) || 0) - ((a.liquidity && a.liquidity.usd) || 0));
  const d = pairs[0];
  const liq = d.liquidity && d.liquidity.usd != null ? d.liquidity.usd : null;
  const totalLiquidity = pairs.reduce((a, p) =>
    a + ((p.liquidity && p.liquidity.usd) || 0), 0) || null;
  const mcap = d.marketCap != null ? d.marketCap : (d.fdv != null ? d.fdv : null);
  const liqMcapRatio = liq !== null && mcap > 0 ? liq / mcap : null;
  const pairAgeDays = d.pairCreatedAt
    ? Math.max(0, (now - d.pairCreatedAt / 1000) / 86400) : null;
  const tx = d.txns && d.txns.h24 ? d.txns.h24 : null;
  const buys = tx ? tx.buys : null, sells = tx ? tx.sells : null;
  const imbalance = buys !== null && sells !== null && (buys + sells) > 0
    ? (buys - sells) / (buys + sells) : null;
  const volume24h = d.volume && d.volume.h24 != null ? d.volume.h24 : null;
  const turnover = volume24h !== null && liq > 0 ? volume24h / liq : null;
  const flags = [];
  if (liq !== null && liq < 10000) flags.push('thin absolute liquidity');
  if (liqMcapRatio !== null && liqMcapRatio < 0.02) flags.push('liquidity under 2% of market cap — exits will move price hard');
  if (imbalance !== null && imbalance <= -0.3) flags.push('24h sells heavily outweigh buys');
  if (pairAgeDays !== null && pairAgeDays < 1) flags.push('pool under a day old');
  return { available: true, pairs, pairCount: dex.pairCount || pairs.length,
    deepest: d, liquidityUsd: liq, totalLiquidityUsd: totalLiquidity,
    marketCapUsd: mcap, liqMcapRatio, pairAgeDays, buys24h: buys, sells24h: sells,
    imbalance, volume24hUsd: volume24h, turnover,
    lockStatus: 'UNKNOWN', unlockDate: null, flags,
    verdict: `Deepest pool ${d.dexId} holds ${liq !== null ? fmtUsd(liq) : 'unknown liquidity'}` +
      (liqMcapRatio !== null ? ` (${(liqMcapRatio * 100).toFixed(2)}% of market cap)` : '') +
      `. LP lock status UNKNOWN — DexScreener does not prove locks and no unlock date is claimed.` +
      (flags.length ? ' Flags: ' + flags.join('; ') + '.' : '') };
}

/* ============================== RPC client ==============================
   Primary: SOLWATCH Helius proxy (key stays server-side). Fallback: public
   RPCs when proxy is not configured / errors. Source labelled honestly in
   the header pill. Requests queued sequentially; results cached 60s. */
const RPC_ENDPOINTS = [
  { url: 'https://solwatch-proxy.divboy542.workers.dev', label: 'Helius proxy' },
  { url: 'https://api.mainnet-beta.solana.com', label: 'public RPC' },
  { url: 'https://solana-rpc.publicnode.com', label: 'public RPC (publicnode)' },
];
let rpcSourceLabel = 'Helius proxy · public fallback';
function setRpcSource(label){
  rpcSourceLabel = label;
  const el = document.getElementById('rpcSource');
  if (el) el.innerHTML = '<span class="dot"></span> Mainnet-beta · ' + label;
}
const rpcCache = new Map();
let rpcQueue = Promise.resolve();

function rpc(method, params, { cacheMs = 60000 } = {}) {
  const key = method + JSON.stringify(params);
  const hit = rpcCache.get(key);
  if (hit && Date.now() - hit.at < cacheMs) return Promise.resolve(hit.value);
  const run = async () => {
    let lastErr;
    for (const ep of RPC_ENDPOINTS) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await fetch(ep.url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
          });
          if (res.status === 429 || res.status >= 500) {
            lastErr = new Error('RPC rate-limited (HTTP ' + res.status + ') via ' + ep.label);
            await sleep(700 * Math.pow(2, attempt));
            continue;
          }
          const json = await res.json();
          if (json.error) {
            const msg = json.error.message || 'error';
            lastErr = new Error('RPC ' + method + ': ' + msg);
            // Proxy not configured / method blocked / forbidden -> try next endpoint
            if (/not configured|not allowed|forbidden|access/i.test(msg) || res.status === 403) break;
            throw lastErr;
          }
          setRpcSource(ep.label);
          rpcCache.set(key, { at: Date.now(), value: json.result });
          return json.result;
        } catch (e) {
          lastErr = e;
          if (attempt < 1) await sleep(600);
        }
      }
    }
    throw lastErr || new Error('RPC request failed: ' + method);
  };
  rpcQueue = rpcQueue.then(run, run);
  return rpcQueue;
}

/* Cross-chain watch (roadmap #7, v1.5): BNB balance + outgoing tx count
   (nonce) from public BSC RPC. No key. Failure returns a labelled error,
   never a fabricated balance. */
const BSC_RPC_URLS = ['https://bsc-dataseed.binance.org/', 'https://bsc-dataseed1.defibit.io/'];
async function bscRpc(method, params) {
  let lastErr;
  for (const url of BSC_RPC_URLS) {
    try {
      const res = await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      });
      if (!res.ok) { lastErr = new Error('BSC RPC HTTP ' + res.status); continue; }
      const json = await res.json();
      if (json.error) { lastErr = new Error('BSC RPC: ' + (json.error.message || 'error')); continue; }
      return { result: json.result, source: new URL(url).hostname };
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('BSC RPC unreachable');
}
async function fetchBscWatch(address) {
  const bal = await bscRpc('eth_getBalance', [address, 'latest']);
  let txCount = null;
  try {
    const nonce = await bscRpc('eth_getTransactionCount', [address, 'latest']);
    txCount = Number.parseInt(nonce.result, 16);
    if (!Number.isFinite(txCount)) txCount = null;
  } catch { txCount = null; }
  return { address, balanceBnb: weiHexToBnb(bal.result), txCount, source: bal.source };
}

/* ========================= shared memory (agents) =========================
   MemoryStore tries Meko shared memory through the proxy (/meko route,
   MEKO_API_KEY stays server-side) and always keeps a local cache.
   Source label is honest: Meko only claimed after a successful call. */
const MEKO_PROXY_URL = 'https://solwatch-proxy.divboy542.workers.dev/meko';
function mekoToolCall(name, args, id) {
  return { jsonrpc: '2.0', id: id ?? 1, method: 'tools/call',
    params: { name, arguments: args || {} } };
}
function parseMekoResult(json) {
  if (!json || json.error) return { ok: false,
    error: (json && json.error && json.error.message) || 'Meko unavailable' };
  const r = json.result || {};
  if (r.isError) return { ok: false, error: 'Meko tool error' };
  const text = (r.content || []).filter((c) => c.type === 'text')
    .map((c) => c.text).join('\n');
  return { ok: true, text, structured: r.structuredContent || null };
}
const MemoryStore = {
  KEY: 'solwatch.memory.v1',
  source: 'local cache (checking Meko…)',
  setSource(label) {
    this.source = label;
    const el = typeof document !== 'undefined' && document.getElementById('memorySource');
    if (el) el.textContent = 'Memory: ' + label;
  },
  async meko(name, args) {
    const res = await fetch(MEKO_PROXY_URL, { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(mekoToolCall(name, args)) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {
      const line = text.split('\n').find((l) => l.startsWith('data:'));
      if (line) { try { json = JSON.parse(line.slice(5)); } catch { /* keep null */ } }
    }
    const parsed = parseMekoResult(json);
    if (!res.ok || !parsed.ok) throw new Error(parsed.error || ('HTTP ' + res.status));
    return parsed;
  },
  async probeMeko() {
    try {
      await this.meko('datapack_list', {});
      this.setSource('Meko shared memory via proxy + local cache');
    } catch (e) {
      this.setSource(/not configured/i.test(e.message)
        ? 'local only — Meko key not configured on proxy yet'
        : 'local only — Meko unreachable, using on-device cache');
    }
  },
  syncToMeko(text) {
    this.meko('memory_add', { text, agent_id: 'solwatch' })
      .then(() => this.setSource('Meko shared memory via proxy + local cache'))
      .catch(() => { /* local cache already saved; label stays honest */ });
  },
  async searchMeko(query) {
    return this.meko('memory_search', { query, agent_id: 'solwatch', limit: 5 });
  },
  read() {
    try { return JSON.parse(localStorage.getItem(this.KEY)) || { notes: [], scans: {} }; }
    catch { return { notes: [], scans: {} }; }
  },
  write(data) { try { localStorage.setItem(this.KEY, JSON.stringify(data)); } catch { /* full/blocked */ } },
  addNote(agent, text, subject) {
    const d = this.read();
    d.notes.unshift({ agent, text, subject: subject || null, at: Date.now() });
    d.notes = d.notes.slice(0, 80);
    this.write(d);
    renderNotes();
    this.syncToMeko(`SOLWATCH ${agent} agent note${subject ? ' about ' + subject : ''}: ${text}`);
  },
  previousScan(address) { return this.read().scans[address] || null; },
  saveScan(address, summary) {
    const d = this.read();
    d.scans[address] = { ...summary, at: Date.now() };
    this.write(d);
  },
  scanCount() { return Object.keys(this.read().scans).length; },
};

/* ================================ alerts ================================ */
const Alerts = {
  KEY: 'solwatch.alerts.v1',
  read() { try { return JSON.parse(localStorage.getItem(this.KEY)) || []; } catch { return []; } },
  write(a) { try { localStorage.setItem(this.KEY, JSON.stringify(a.slice(0, 60))); } catch { /* ignore */ } },
  push(severity, title, detail, evidenceUrl, meta) {
    const alerts = this.read();
    const dedupeKey = (meta && meta.dedupeKey) || (severity + '|' + title);
    if (alerts.some((a) => a.key === dedupeKey && Date.now() - a.at < 6 * 3600 * 1000)) return;
    alerts.unshift({ key: dedupeKey, severity, title, detail, evidenceUrl: evidenceUrl || null, subject: (meta && meta.subject) || null,
      priceUsd: meta && Number.isFinite(meta.priceUsd) ? meta.priceUsd : null,
      riskScore: meta && Number.isFinite(meta.riskScore) ? meta.riskScore : null,
      liquidityUsd: meta && Number.isFinite(meta.liquidityUsd) ? meta.liquidityUsd : null,
      at: Date.now() });
    this.write(alerts);
    renderAlerts();
  },
};
function alertHtml(a) {
  return `<div class="alert ${esc(a.severity)}">
        <span class="badge ${esc(a.severity)}">${esc(a.severity.toUpperCase())}</span>
        <strong>${esc(a.title)}</strong>
        <span>${esc(a.detail)}</span><br>
        <small>${new Date(a.at).toLocaleString('en-GB')}${a.evidenceUrl ?
          ` · <a href="${esc(a.evidenceUrl)}" target="_blank" rel="noopener">evidence ↗</a>` : ''}</small>
      </div>`;
}
function renderAlerts() {
  const alerts = Alerts.read();
  $('#statAlerts').textContent = alerts.length;
  const badge = document.querySelector('#alertsBadge');
  if (badge) { badge.textContent = alerts.length; badge.hidden = alerts.length === 0; }
  const home = document.querySelector('#homeAlerts');
  if (home) home.innerHTML = alerts.length
    ? alerts.slice(0, 3).map(alertHtml).join('')
    : '<div class="empty">No alerts yet — run a scan.</div>';
  $('#alertsFeed').innerHTML = alerts.length
    ? alerts.map(alertHtml).join('')
    : '<div class="empty">No alerts yet — run a scan.</div>';
}
function renderNotes() {
  const { notes } = MemoryStore.read();
  $('#agentNotes').innerHTML = notes.length
    ? notes.slice(0, 14).map((n) => `<div class="note">
        <strong>${esc(n.agent)} agent</strong>
        <span>${esc(n.text)}</span><br>
        <small>${new Date(n.at).toLocaleString('en-GB')}${n.subject ? ' · ' + esc(short(n.subject)) : ''}</small>
      </div>`).join('')
    : '<div class="empty">Agent notes will appear after your first scan.</div>';
}

/* =============================== watchlist ============================== */
/* Generic empty watchlist for the public site: no personal wallet.
   The only sample offered is the public BONK token mint. */
const SAMPLE_BONK_MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const Watchlist = {
  KEY: 'solwatch.watchlist.v1',
  stored() { try { return JSON.parse(localStorage.getItem(this.KEY)) || []; } catch { return []; } },
  read() { return this.stored(); },
  write(w) { try { localStorage.setItem(this.KEY, JSON.stringify(w)); } catch { /* ignore */ } },
  add(kind, address, label, bscAddress) {
    const prev = this.stored().find((x) => x.address === address);
    const w = this.stored().filter((x) => x.address !== address);
    w.unshift({ kind, address, label: label || '',
      bscAddress: bscAddress || (prev && prev.bscAddress) || '', at: Date.now() });
    this.write(w.slice(0, 30));
    renderWatchlist();
  },
  remove(address) {
    this.write(this.stored().filter((x) => x.address !== address));
    renderWatchlist();
  },
};
function renderWatchlist() {
  const w = Watchlist.read();
  $('#statWatch').textContent = w.length;
  $('#watchlist').innerHTML = w.length
    ? w.map((x) => `<div class="watch-item">
        <div><span class="badge ${x.kind === 'token' ? 'info' : 'ok'}">${esc(x.kind.toUpperCase())}</span>
        <strong>${esc(x.label || short(x.address))}</strong><br>
        <span class="addr">${esc(x.address)}</span>
        ${x.bscAddress ? `<br><span class="addr">BSC: ${esc(x.bscAddress)}</span>` : ''}</div>
        <div class="actions" style="margin:0">
          <button class="btn ghost" data-rescan="${esc(x.kind)}" data-addr="${esc(x.address)}" data-label="${esc(x.label)}" data-bsc="${esc(x.bscAddress || '')}">↻ Re-scan</button>
          <a class="btn ghost" href="${esc(solscanAccount(x.address))}" target="_blank" rel="noopener">Solscan ↗</a>
          <button class="btn ghost" data-unwatch="${esc(x.address)}">Remove</button>
        </div></div>`).join('')
    : `<div class="empty">Your watchlist is empty. Tokens and wallets you scan are pinned here for one-tap re-scan.<br>
        <button class="btn ghost" data-sample-bonk="${SAMPLE_BONK_MINT}">Try sample: BONK token</button></div>`;
  document.querySelectorAll('[data-unwatch]').forEach((b) =>
    b.addEventListener('click', () => Watchlist.remove(b.dataset.unwatch)));
  document.querySelectorAll('[data-sample-bonk]').forEach((b) =>
    b.addEventListener('click', () => {
      $('#mintInput').value = b.dataset.sampleBonk;
      showView('scan');
      scanToken(b.dataset.sampleBonk).catch(logAsyncError('token scan'));
    }));
  document.querySelectorAll('[data-rescan]').forEach((b) =>
    b.addEventListener('click', () => {
      if (b.dataset.rescan === 'token') { $('#mintInput').value = b.dataset.addr; showView('scan'); scanToken(b.dataset.addr).catch(logAsyncError('token scan')); }
      else { $('#walletInput').value = b.dataset.addr; $('#walletLabel').value = b.dataset.label || '';
        $('#bscInput').value = b.dataset.bsc || ''; showView('wallet'); scanWallet(b.dataset.addr, b.dataset.label, b.dataset.bsc).catch(logAsyncError('wallet scan')); }
    }));
  renderExposure();
}
/* Exposure guard (roadmap #11, v1.5): watchlist tokens by last risk score. */
function renderExposure() {
  const box = document.querySelector('#exposureGuard');
  if (!box) return;
  const ranked = rankExposure(Watchlist.read(), MemoryStore.read().scans);
  box.innerHTML = ranked.length ? ranked.map((r, i) => `<div class="watch-item">
      <div><strong>#${i + 1} ${esc(r.symbol || r.label || short(r.address))}</strong><br>
      <span class="addr">${esc(r.address)}</span><br>
      <small>${r.risk === null ? 'Not scanned yet — risk unknown, not assumed safe.'
        : 'Last scanned ' + esc(timeAgo(r.scannedAt / 1000)) + ' · re-scan for a fresh score.'}</small></div>
      <div class="actions" style="margin:0">
        <span class="badge ${r.risk === null ? 'unknown' : r.risk >= 60 ? 'critical' : r.risk >= 40 ? 'warning' : 'ok'}">${r.risk === null ? 'UNKNOWN' : 'RISK ' + r.risk + '/100'}</span>
        <button class="btn ghost" data-exposure-scan="${esc(r.address)}">↻ Scan</button>
      </div></div>`).join('')
    : '<div class="empty">Scan a token and it will be ranked here by risk.</div>';
  box.querySelectorAll('[data-exposure-scan]').forEach((b) =>
    b.addEventListener('click', () => {
      $('#mintInput').value = b.dataset.exposureScan;
      showView('scan');
      scanToken(b.dataset.exposureScan).catch(logAsyncError('token scan'));
    }));
}


/* Coordinated activity (Phase 2): same-hour sell/transfer overlap across
   recently scanned watchlist wallets, from shared-memory event timestamps. */
function renderCoordinated() {
  const box = document.querySelector('#coordinatedActivity');
  if (!box) return null;
  const result = coordinatedActivity(MemoryStore.read().scans, Watchlist.read());
  box.innerHTML = `<p class="hint">${esc(result.verdict)}</p>` +
    (result.clusters.length ? result.clusters.map((c) => `<div class="alert warning">
      <span class="badge warning">CLUSTER</span>
      <strong>${c.labels.map(esc).join(' + ')}</strong>
      <span>${c.eventCount} ${c.kinds.map(esc).join('/')} event(s) within one hour,
      ${esc(fmtDate(c.start / 1000))} – ${esc(fmtDate(c.end / 1000))}.</span><br>
      <small>Pattern, not proof of collusion — market-wide moves can synchronise unrelated wallets.
      ${c.signatures.length ? c.signatures.map((sig) =>
        `<a href="${esc(solscanTx(sig))}" target="_blank" rel="noopener">tx ↗</a>`).join(' · ') : ''}</small>
    </div>`).join('')
    : `<div class="empty">${result.available
        ? 'No coordinated cluster in the stored event windows.'
        : 'Scan at least 2 watchlist wallets (e.g. a watched dev + a creator candidate) and this check runs automatically.'}</div>`);
  return result;
}

/* ============================ token scanner ============================= */
async function fetchDexScreener(mint) {
  try {
    const res = await fetch('https://api.dexscreener.com/latest/dex/tokens/' + encodeURIComponent(mint));
    if (!res.ok) return null;
    const json = await res.json();
    const pairs = (json.pairs || []).filter((p) =>
      p.chainId === 'solana' && p.baseToken && p.baseToken.address === mint);
    if (!pairs.length) return null;
    pairs.sort((a, b) => ((b.liquidity && b.liquidity.usd) || 0) - ((a.liquidity && a.liquidity.usd) || 0));
    return { deepest: pairs[0], pairCount: pairs.length, pairs };
  } catch { return null; }
}

/* Transparent 0-100 observed-risk score. Every factor shows its evidence.
   Weights: authority 25, concentration 30, liquidity 20, sell pressure 15,
   token age 10. Unknown data scores neutral-mid and lowers confidence —
   it never silently scores zero risk. */
function computeTokenRisk({ mintInfo, holders, supplyUi, dex }) {
  const factors = [];
  let dataPoints = 0, possible = 0;

  // Authority (25)
  possible += 25;
  if (mintInfo) {
    dataPoints += 25;
    let score = 0; const ev = [];
    if (mintInfo.mintAuthority) { score += 15; ev.push('mint authority NOT revoked (' + short(mintInfo.mintAuthority) + ') — new supply can be minted'); }
    else ev.push('mint authority revoked — supply cannot be inflated');
    if (mintInfo.freezeAuthority) { score += 10; ev.push('freeze authority present (' + short(mintInfo.freezeAuthority) + ') — holder accounts can be frozen'); }
    else ev.push('freeze authority revoked');
    factors.push({ name: 'Authority risk', score, max: 25, evidence: ev.join('; ') + '.' });
  } else {
    factors.push({ name: 'Authority risk', score: 12, max: 25, evidence: 'Mint account could not be parsed — authority status unknown, scored neutral.' });
  }

  // Holder concentration (30) — largest token accounts, includes pool vaults
  possible += 30;
  if (holders && holders.length && supplyUi > 0) {
    dataPoints += 30;
    const pcts = holders.map((h) => (h.uiAmount / supplyUi) * 100);
    const top1 = pcts[0] || 0;
    const top10 = pcts.slice(0, 10).reduce((a, b) => a + b, 0);
    const hhi = pcts.reduce((a, p) => a + Math.pow(p / 100, 2), 0);
    let score;
    if (top10 >= 80) score = 30; else if (top10 >= 60) score = 24;
    else if (top10 >= 40) score = 17; else if (top10 >= 25) score = 11;
    else if (top10 >= 12) score = 6; else score = 3;
    factors.push({
      name: 'Holder concentration', score, max: 30,
      evidence: `Top account holds ${top1.toFixed(2)}% of supply; top 10 accounts hold ${top10.toFixed(2)}% ` +
        `(HHI lower bound ${hhi.toFixed(4)} from top ${holders.length}). Largest accounts include DEX pool vaults, so this is an upper bound.`,
      top1, top10, hhi,
    });
  } else {
    factors.push({ name: 'Holder concentration', score: 15, max: 30, evidence: 'Largest-holder data unavailable (RPC limit) — scored neutral, confidence reduced.' });
  }

  // Liquidity (20) via DexScreener deepest pair
  possible += 20;
  const liq = dex && dex.deepest.liquidity ? dex.deepest.liquidity.usd : null;
  if (liq !== null && liq !== undefined) {
    dataPoints += 20;
    let score;
    if (liq >= 1000000) score = 2; else if (liq >= 250000) score = 5;
    else if (liq >= 50000) score = 10; else if (liq >= 10000) score = 15;
    else if (liq >= 1000) score = 18; else score = 20;
    factors.push({ name: 'Liquidity depth', score, max: 20,
      evidence: `Deepest pool (${dex.deepest.dexId}) holds ${fmtUsd(liq)} across ${dex.pairCount} Solana pair(s) (DexScreener)` +
        (() => { const la = liquidityAnalysis(dex);
          return la.liqMcapRatio !== null
            ? `, ${(la.liqMcapRatio * 100).toFixed(2)}% of market cap. LP lock status UNKNOWN.`
            : '. LP lock status UNKNOWN.'; })() +
        liquidityDepthNote(liq) });
  } else {
    factors.push({ name: 'Liquidity depth', score: 10, max: 20, evidence: 'No DexScreener pool found — liquidity unknown (may be unlisted or brand new), scored neutral.' });
  }

  // Sell pressure (15) from 24h DEX buys/sells
  possible += 15;
  const tx = dex && dex.deepest.txns ? dex.deepest.txns.h24 : null;
  if (tx && (tx.buys + tx.sells) > 0) {
    dataPoints += 15;
    const sellShare = tx.sells / (tx.buys + tx.sells);
    const score = Math.round(Math.max(0, Math.min(15, (sellShare - 0.35) * 30)));
    factors.push({ name: 'Sell pressure (24h)', score, max: 15,
      evidence: `${tx.sells.toLocaleString()} sells vs ${tx.buys.toLocaleString()} buys in 24h on deepest pool (${(sellShare * 100).toFixed(1)}% sells).` });
  } else {
    factors.push({ name: 'Sell pressure (24h)', score: 7, max: 15, evidence: 'No 24h trade data — scored neutral.' });
  }

  // Age (10)
  possible += 10;
  const created = dex && dex.deepest.pairCreatedAt ? dex.deepest.pairCreatedAt / 1000 : null;
  if (created) {
    dataPoints += 10;
    const days = (Date.now() / 1000 - created) / 86400;
    const score = days < 1 ? 10 : days < 7 ? 8 : days < 30 ? 5 : days < 180 ? 3 : 1;
    factors.push({ name: 'Token age', score, max: 10,
      evidence: `Deepest pool created ${fmtDate(created)} (${timeAgo(created)}). Newer tokens carry more unknowns.` });
  } else {
    factors.push({ name: 'Token age', score: 5, max: 10, evidence: 'Pool creation time unknown — scored neutral.' });
  }

  const total = factors.reduce((a, f) => a + f.score, 0);
  const category = total >= 80 ? 'Critical' : total >= 60 ? 'High' : total >= 40 ? 'Elevated'
    : total >= 20 ? 'Moderate' : 'Low observed';
  const confidence = dataPoints / possible >= 0.9 ? 'High' : dataPoints / possible >= 0.6 ? 'Medium' : 'Low';
  return { total, category, confidence, factors };
}

function riskHtml(risk) {
  const color = risk.total >= 60 ? 'var(--red)' : risk.total >= 40 ? 'var(--amber)' : 'var(--green)';
  return `<div class="risk-wrap">
    <div class="risk-score">
      <div class="num" style="color:${color}">${risk.total}<span style="font-size:20px;color:var(--faint)">/100</span></div>
      <div class="cat" style="color:${color}">${esc(risk.category)} risk</div>
      <small>Confidence: ${esc(risk.confidence)} · updated ${new Date().toLocaleTimeString('en-GB')}</small>
      <small>Observed-risk score — not a rug probability.</small>
    </div>
    <div>${risk.factors.map((f) => `
      <div class="factor">
        <div class="row"><strong>${esc(f.name)}</strong><span>${f.score}/${f.max}</span></div>
        <div class="bar"><div class="fill ${f.score / f.max < 0.35 ? 'low' : ''}" style="width:${(f.score / f.max) * 100}%"></div></div>
        <p>${esc(f.evidence)}</p>
      </div>`).join('')}
    </div></div>`;
}


/* Earliest-signature attempt for creator discovery: page backwards through
   mint signatures (bounded — public RPC is rate-limited) and fetch the
   oldest reached tx parsed. Honest about the window: busy tokens will not
   reach true creation this way; Helius indexed history is the full route. */
async function fetchEarliestMintEvidence(mint, dex) {
  const pairCreated = dex && dex.deepest && dex.deepest.pairCreatedAt
    ? dex.deepest.pairCreatedAt / 1000 : null;
  let before = null, oldest = null, fetched = 0, pages = 0;
  let lastPage = [], reachedStartExact = false;
  try {
    while (pages < 3) {
      const params = { limit: 1000 };
      if (before) params.before = before;
      const page = await rpc('getSignaturesForAddress', [mint, params],
        { cacheMs: 3600000 });
      pages++;
      if (!page || !page.length) break;
      fetched += page.length;
      lastPage = page;
      oldest = page[page.length - 1];
      if (page.length < 1000) { reachedStartExact = true; break; } // reached the beginning
      if (pairCreated && oldest.blockTime && oldest.blockTime <= pairCreated + 86400) break;
      before = oldest.signature;
    }
  } catch { /* keep whatever we reached */ }
  if (!oldest) return { earliestSig: null, earliestTx: null, earliestWindow: [],
    reachedStart: false, fetched: 0, pages, sigWindow: 'no signatures fetched' };
  let earliestTx = null;
  try {
    earliestTx = await rpc('getTransaction', [oldest.signature,
      { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }], { cacheMs: 3600000 });
  } catch { earliestTx = null; }
  const reachedStart = fetched > 0 && pages >= 1 && oldest &&
    (!pairCreated || (oldest.blockTime && oldest.blockTime <= pairCreated + 7 * 86400));
  const earliestWindow = lastPage.slice()
    .sort((a, b) => (a.slot || 0) - (b.slot || 0)).slice(0, 100);
  return { earliestSig: oldest, earliestTx, earliestWindow,
    reachedStart: reachedStartExact, fetched, pages,
    sigWindow: `${fetched.toLocaleString()} signature(s) paged over ${pages} page(s)` +
      (reachedStart ? ', reaching near pool creation' : ', window-limited — true creation may be older') };
}
function creatorHtml(creator) {
  if (!creator) return '';
  return `<h3>Creator / dev discovery attempt <span class="muted">(Phase 2 — candidates, not proof)</span></h3>
  ${creator.candidates.length ? `<table><thead><tr><th>Candidate</th><th>Role</th><th>Confidence</th><th>Evidence</th><th></th></tr></thead>
    <tbody>${creator.candidates.map((c) => `<tr>
      <td class="mono"><a href="${esc(solscanAccount(c.address))}" target="_blank" rel="noopener">${esc(short(c.address))} ↗</a></td>
      <td>${c.roles.map(esc).join('<br>')}</td>
      <td><span class="badge ${c.confidence === 'High' ? 'warning' : c.confidence === 'Medium' ? 'info' : 'unknown'}">${esc(c.confidence)}</span></td>
      <td>${c.evidence.map(esc).join('<br>')}</td>
      <td><button class="btn ghost" data-creator-watch="${esc(c.address)}">👁 Watch</button></td></tr>`).join('')}</tbody></table>`
    : '<div class="empty">No creator candidate could be surfaced from authorities or reachable history.</div>'}
  ${creator.notes.map((n) => `<p class="hint">${esc(n)}</p>`).join('')}
  <p class="hint"><strong>${esc(creator.disclaimer)}</strong></p>`;
}


/* Fresh-wallet cluster fetch (Phase 3): bounded sample of the largest
   token accounts (top 6), owner-resolved via getMultipleAccounts, then
   each distinct owner's earliest reachable signature (bounded paging,
   max 2x1000). Sequential public RPC — cached 1h. Any failure leaves that
   row unknown, never estimated. */
async function fetchFreshWalletCluster(holders, supplyUi) {
  const sample = (holders || []).slice(0, 6);
  if (!sample.length) return freshWalletCluster([], supplyUi);
  let owners = sample.map(() => null);
  try {
    const res = await rpc('getMultipleAccounts',
      [sample.map((h) => h.address), { encoding: 'jsonParsed' }], { cacheMs: 3600000 });
    owners = sample.map((h, i) => {
      const v = res && res.value && res.value[i];
      const info = v && v.data && v.data.parsed && v.data.parsed.info;
      return info && info.owner ? info.owner : null;
    });
  } catch { owners = sample.map(() => null); }
  const ageByOwner = new Map();
  for (const owner of [...new Set(owners.filter(Boolean))]) {
    let earliest = null, reached = false, before = null;
    try {
      for (let page = 0; page < 2; page++) {
        const params = { limit: 1000 };
        if (before) params.before = before;
        const sigs = await rpc('getSignaturesForAddress', [owner, params],
          { cacheMs: 3600000 });
        if (!sigs || !sigs.length) { reached = page === 0 ? false : reached; break; }
        earliest = sigs[sigs.length - 1];
        if (sigs.length < 1000) { reached = true; break; }
        before = earliest.signature;
      }
    } catch { earliest = null; }
    ageByOwner.set(owner, { earliestBlockTime: earliest ? earliest.blockTime : null,
      earliestSignature: earliest ? earliest.signature : null,
      ageIsLowerBound: !!(earliest && !reached) });
  }
  const entries = sample.map((h, i) => ({ tokenAccount: h.address,
    uiAmount: h.uiAmount, owner: owners[i],
    ...(owners[i] ? ageByOwner.get(owners[i])
      : { earliestBlockTime: null, earliestSignature: null, ageIsLowerBound: false }) }));
  const fresh = freshWalletCluster(entries, supplyUi);
  // Phase 6: bounded common-funder check (fresh holders only, max 4
  // earliest-tx fetches). Pattern only — see groupCommonFunders verdict.
  fresh.funder = await fetchCommonFunders(fresh);
  return fresh;
}
function freshClusterHtml(fresh) {
  if (!fresh) return '';
  return `<h3>Fresh-wallet cluster check <span class="muted">(roadmap #3, Phase 3 partial — sample-limited)</span></h3>
  ${fresh.available ? `<div class="cards">
      <div class="card"><label>Sample</label><div class="big">top ${fresh.sampleSize}</div>
        <small>${fresh.ownerResolved} owner-resolved · ${fresh.sampledPct.toFixed(2)}% of supply sampled</small></div>
      <div class="card"><label>Fresh wallets (≤${fresh.freshThresholdDays}d)</label><div class="big ${fresh.flagged ? 'bad' : ''}">${fresh.freshCount}</div>
        <small>holding ${fresh.freshPct.toFixed(2)}% combined</small></div>
      <div class="card"><label>Cluster alarm</label><div class="big ${fresh.flagged ? 'bad' : 'good'}">${fresh.flagged ? 'FLAGGED' : 'Not flagged'}</div>
        <small>≥3 fresh &amp; ≥10%, or ≥2 fresh &amp; ≥20%</small></div>
    </div>
    <table><thead><tr><th>Token account</th><th>Owner wallet</th><th>% supply</th><th>Wallet age*</th><th></th></tr></thead>
    <tbody>${fresh.rows.map((r) => `<tr>
      <td class="mono"><a href="${esc(solscanAccount(r.tokenAccount))}" target="_blank" rel="noopener">${esc(short(r.tokenAccount))} ↗</a></td>
      <td class="mono">${r.owner ? `<a href="${esc(solscanAccount(r.owner))}" target="_blank" rel="noopener">${esc(short(r.owner))} ↗</a>` : 'unresolved'}</td>
      <td>${r.pct !== null ? r.pct.toFixed(3) + '%' : '—'}</td>
      <td>${esc(r.ageLabel)}${r.fresh ? ' <span class="badge warning">FRESH</span>' : ''}</td>
      <td>${r.owner ? `<button class="btn ghost" data-watch-wallet="${esc(r.owner)}" data-watch-label="Top holder">👁 Watch</button>` : ''}</td></tr>`).join('')}</tbody></table>
    <p class="hint">*Age = time since the owner wallet's earliest reachable signature.
    “≥” means paging did not reach its first transaction, so it is older than shown and never counted fresh.
    ${fresh.unknownAge ? fresh.unknownAge + ' owner age(s) unknown. ' : ''}Sample-limited to the top ${fresh.sampleSize}
    token accounts — pool vaults/program accounts can appear; a cluster is a pattern, not proof of coordination.</p>`
    : `<div class="empty">${esc(fresh.verdict)}</div>`}
  ${commonFunderHtml(fresh.funder)}
  <p class="hint">${esc(fresh.verdict)}</p>`;
}
function bundleHtml(bundle) {
  if (!bundle) return '';
  return `<h3>Bundle / sniper heuristic <span class="muted">(roadmap #2, Phase 3 partial — heuristic only)</span></h3>
  ${bundle.available ? `<div class="cards">
      <div class="card"><label>Launch burst</label><div class="big ${bundle.flagged ? 'bad' : ''}">${esc(bundle.level)}</div>
        <small>earliest ${bundle.sampleSize} signature(s) reached${bundle.reachedStart ? ' · first tx reached' : ' · window covers pool creation'}</small></div>
      <div class="card"><label>Max tx in one slot</label><div class="big">${bundle.maxSameSlot}</div>
        <small>same-slot activity burst</small></div>
      <div class="card"><label>Within 5 slots</label><div class="big">${bundle.within5Slots} tx</div>
        <small>${bundle.within10s !== null ? bundle.within10s + ' within 10s · ' : ''}${bundle.within60s !== null ? bundle.within60s + ' within 60s' : ''}</small></div>
      <div class="card"><label>Failed share</label><div class="big">${Math.round(bundle.failedShare * 100)}%</div>
        <small>of the launch window sample</small></div>
    </div>
    ${bundle.firstSignature ? `<p class="hint">First reached tx: <a href="${esc(solscanTx(bundle.firstSignature))}" target="_blank" rel="noopener">${esc(short(bundle.firstSignature))} ↗</a> · slot ${bundle.firstSlot.toLocaleString()} · ${esc(fmtDate(bundle.firstBlockTime))}</p>` : ''}`
    : `<div class="empty">${esc(bundle.verdict)}</div>`}
  ${bundle.available ? `<p class="hint">${esc(bundle.verdict)}</p>` : ''}`;
}
function liquidityHtml(liqA) {
  if (!liqA) return '';
  return `<h3>Liquidity panel <span class="muted">(roadmap #5, Phase 3 partial — DexScreener)</span></h3>
  ${liqA.available ? `<div class="cards">
      <div class="card"><label>Deepest pool</label><div class="big">${liqA.liquidityUsd !== null ? fmtUsd(liqA.liquidityUsd) : '—'}</div>
        <small>${esc(liqA.deepest.dexId)} · ${liqA.pairCount} Solana pair(s) · total ${liqA.totalLiquidityUsd !== null ? fmtUsd(liqA.totalLiquidityUsd) : '—'}</small></div>
      <div class="card"><label>Liquidity / market cap</label><div class="big ${liqA.liqMcapRatio !== null && liqA.liqMcapRatio < 0.02 ? 'bad' : ''}">${liqA.liqMcapRatio !== null ? (liqA.liqMcapRatio * 100).toFixed(2) + '%' : '—'}</div>
        <small>market cap ${liqA.marketCapUsd !== null ? fmtUsd(liqA.marketCapUsd) : 'unknown'}</small></div>
      <div class="card"><label>Pool age</label><div class="big">${liqA.pairAgeDays !== null ? (liqA.pairAgeDays < 1 ? Math.round(liqA.pairAgeDays * 24) + 'h' : liqA.pairAgeDays.toFixed(1) + 'd') : '—'}</div>
        <small>deepest pair created ${liqA.deepest.pairCreatedAt ? esc(fmtDate(liqA.deepest.pairCreatedAt / 1000)) : 'unknown'}</small></div>
      <div class="card"><label>24h buys vs sells</label><div class="big">${liqA.buys24h !== null ? liqA.buys24h.toLocaleString() + ' / ' + liqA.sells24h.toLocaleString() : '—'}</div>
        <small>${esc(imbalanceLabel(liqA.imbalance))}</small></div>
      <div class="card"><label>24h volume / turnover</label><div class="big">${liqA.volume24hUsd !== null ? fmtUsd(liqA.volume24hUsd) : '—'}</div>
        <small>${liqA.turnover !== null ? liqA.turnover.toFixed(2) + '× deepest liquidity' : 'turnover unknown'}</small></div>
      <div class="card"><label>LP lock status</label><div class="big warn">UNKNOWN</div>
        <small>no lock evidence in DexScreener · no unlock date claimed</small></div>
    </div>
    <table><thead><tr><th>DEX</th><th>Pair</th><th>Liquidity</th><th>24h volume</th><th>Buys/Sells 24h</th></tr></thead>
    <tbody>${liqA.pairs.slice(0, 5).map((pair) => `<tr>
      <td>${esc(pair.dexId)}</td>
      <td class="mono"><a href="${esc(pair.url)}" target="_blank" rel="noopener">${esc(short(pair.pairAddress))} ↗</a></td>
      <td>${pair.liquidity && pair.liquidity.usd != null ? fmtUsd(pair.liquidity.usd) : '—'}</td>
      <td>${pair.volume && pair.volume.h24 != null ? fmtUsd(pair.volume.h24) : '—'}</td>
      <td>${pair.txns && pair.txns.h24 ? pair.txns.h24.buys.toLocaleString() + ' / ' + pair.txns.h24.sells.toLocaleString() : '—'}</td></tr>`).join('')}</tbody></table>`
    : `<div class="empty">${esc(liqA.verdict)}</div>`}
  <p class="hint">${esc(liqA.verdict)}</p>`;
}

let lastTokenReport = null;
async function scanToken(rawMint) {
  const mint = (rawMint || '').trim();
  const errBox = $('#tokenError'), box = $('#tokenResult'), btn = $('#tokenBtn');
  errBox.hidden = true;
  if (!isValidSolanaAddress(mint)) {
    errBox.textContent = 'That is not a valid Solana address (base58, 32 bytes). Check for missing characters and paste the full mint.';
    errBox.hidden = false; return;
  }
  btn.disabled = true; btn.textContent = 'Investigating…';
  box.innerHTML = '<div class="loading"><span class="spinner"></span> Reading mint account, supply, largest holders and liquidity from live sources… public RPC is sequential, this can take a few seconds.</div>';
  try {
    const [account, supply, dex, rc, gecko] = await Promise.all([
      rpc('getAccountInfo', [mint, { encoding: 'jsonParsed' }]).catch(() => null),
      rpc('getTokenSupply', [mint]).catch(() => null),
      fetchDexScreener(mint),
      fetchRugCheck(mint),
      fetchGeckoTokenPools(mint),
    ]);
    const lock = lpLockAnalysis(rc);
    const insider = insiderAnalysis(rc);
    const launchpad = launchpadAnalysis(rc, dex, gecko);
    if (!account || !account.value) throw new Error('No account found at that address on mainnet-beta. Is it a token mint?');
    const parsed = account.value.data && account.value.data.parsed;
    const mintInfo = parsed && parsed.type === 'mint' ? parsed.info : null;
    if (!mintInfo) throw new Error('That address exists but is not a token mint account. Paste the token mint, not a wallet or pool.');
    const supplyUi = supply ? supply.value.uiAmount : Number(mintInfo.supply) / Math.pow(10, mintInfo.decimals);
    const decimals = mintInfo.decimals;

    let holders = null, sigs = null;
    try {
      const largest = await rpc('getTokenLargestAccounts', [mint]);
      holders = largest.value;
    } catch { holders = null; }
    try { sigs = await rpc('getSignaturesForAddress', [mint, { limit: 20 }]); } catch { sigs = null; }
    const churn = churnProxy(sigs || []);
    const earliest = await fetchEarliestMintEvidence(mint, dex);
    const creator = creatorCandidates({ mintInfo, dex, mint,
      earliestSig: earliest.earliestSig, earliestTx: earliest.earliestTx,
      sigWindow: earliest.sigWindow });

    const liquidity = liquidityAnalysis(dex);
    const bundle = bundleHeuristic({ sigs: earliest.earliestWindow,
      pairCreatedAt: dex && dex.deepest.pairCreatedAt ? dex.deepest.pairCreatedAt / 1000 : null,
      reachedStart: earliest.reachedStart });
    const freshCluster = await fetchFreshWalletCluster(holders, supplyUi);
    const risk = computeTokenRisk({ mintInfo, holders, supplyUi, dex });
    const name = dex ? dex.deepest.baseToken.name : 'Unknown token';
    const symbol = dex ? dex.deepest.baseToken.symbol : short(mint);
    const price = dex && dex.deepest.priceUsd ? Number(dex.deepest.priceUsd) : null;
    const liq = dex && dex.deepest.liquidity ? dex.deepest.liquidity.usd : null;
    const conc = risk.factors.find((f) => f.name === 'Holder concentration');
    const insiderGraph = buildInsiderGraph({ mint, symbol, rc,
      creatorCandidates: creator.candidates });
    const holderSnapshot = HolderSnapshots.record(mint, rc);

    /* Read the previous scan BEFORE overwriting it, then save THIS
       scan before storing its alerts: the scoreboard judges an
       alert only against a scan strictly later than the alert,
       so alerts stored after saveScan can never be judged by
       this same scan — only a real later re-scan counts. */
    const prev = MemoryStore.previousScan(mint);
    MemoryStore.saveScan(mint, { kind: 'token', symbol, risk: risk.total, top10: conc ? conc.top10 : undefined, supplyUi,
      freshCluster: { flagged: freshCluster.flagged, freshCount: freshCluster.freshCount, freshPct: freshCluster.freshPct,
        commonFunderGroups: freshCluster.funder ? freshCluster.funder.groups.length : 0 },
      bundleLevel: bundle.available ? bundle.level : null,
      liqMcapRatio: liquidity.liqMcapRatio,
      totalHolders: rc && rc.totalHolders ? rc.totalHolders : undefined,
      priceUsd: price, liquidityUsd: liq,
      lockStatus: lock.lockStatus, nextUnlock: lock.nextUnlock ? lock.nextUnlock.unlockDate : null,
      insiderPct: insider.available ? insider.insiderPct : undefined,
      launchpadStage: launchpad.stage,
      creatorCandidates: creator.candidates.map((c) => ({ address: c.address, confidence: c.confidence, roles: c.roles })),
      holderSnapshotAt: holderSnapshot.curr ? holderSnapshot.curr.at : null,
      holderChurn: { entered: holderSnapshot.diff.entered.length,
        exited: holderSnapshot.diff.exited.length,
        changed: holderSnapshot.diff.changed.length,
        baseline: holderSnapshot.diff.baseline } });
    // Alerts from real findings
    if (mintInfo.mintAuthority) Alerts.push('warning', `${symbol}: mint authority not revoked`,
      'Dev can mint new supply at any time. Mint authority ' + short(mintInfo.mintAuthority) + '.', solscanToken(mint), { subject: mint });
    if (mintInfo.freezeAuthority) Alerts.push('warning', `${symbol}: freeze authority present`,
      'Holder token accounts can be frozen by ' + short(mintInfo.freezeAuthority) + '.', solscanToken(mint), { subject: mint });
    if (conc && conc.top10 >= 60) Alerts.push('critical', `${symbol}: extreme holder concentration`,
      `Top 10 accounts hold ${conc.top10.toFixed(1)}% of supply (includes pool vaults). Coordinated exit risk is high.`, solscanToken(mint), { subject: mint });
    else if (conc && conc.top10 >= 40) Alerts.push('warning', `${symbol}: high holder concentration`,
      `Top 10 accounts hold ${conc.top10.toFixed(1)}% of supply (includes pool vaults).`, solscanToken(mint), { subject: mint });
    if (liq !== null && liq < 10000) Alerts.push('warning', `${symbol}: thin liquidity`,
      `Deepest pool holds only ${fmtUsd(liq)}. A modest sell can crash price.`, dex.deepest.url, { subject: mint });
    if (freshCluster.flagged) Alerts.push(freshCluster.severity, `${symbol}: fresh-wallet cluster`,
      freshCluster.verdict, solscanToken(mint), { subject: mint });
    if (freshCluster.funder && freshCluster.funder.groups.length)
      Alerts.push('warning', `${symbol}: fresh holders share a funder candidate`,
        freshCluster.funder.verdict,
        solscanAccount(freshCluster.funder.groups[0].funder), { subject: mint });
    if (bundle.flagged) Alerts.push('warning', `${symbol}: strong launch burst (bundle heuristic)`,
      bundle.verdict, bundle.firstSignature ? solscanTx(bundle.firstSignature) : solscanToken(mint), { subject: mint });
    if (liquidity.available && liquidity.liqMcapRatio !== null && liquidity.liqMcapRatio < 0.01)
      Alerts.push('warning', `${symbol}: liquidity under 1% of market cap`,
        `Deepest pool ${fmtUsd(liquidity.liquidityUsd)} vs market cap ${fmtUsd(liquidity.marketCapUsd)}. LP lock status UNKNOWN.`,
        dex.deepest.url, { subject: mint });
    if (lock.nextUnlock && lock.daysToUnlock < 7) Alerts.push('warning', `${symbol}: LP unlock within 7 days`,
      lock.verdict, rugcheckUrl(mint), { subject: mint });
    if (insider.available && insider.insiderPct >= 10) Alerts.push('warning', `${symbol}: insider-flagged holders ${insider.insiderPct.toFixed(1)}%`,
      insider.verdict, rugcheckUrl(mint), { subject: mint });
    if (!mintInfo.mintAuthority && !mintInfo.freezeAuthority) Alerts.push('info', `${symbol}: authorities revoked`,
      'Mint and freeze authority are both revoked — a positive safety signal.', solscanToken(mint), { subject: mint });

    // Agent notes + memory comparison
    /* prev was read before saveScan overwrote it (above). */
    MemoryStore.addNote('Watcher',
      `${symbol} scanned: supply ${fmtNum(supplyUi)}, price ${price !== null ? fmtUsd(price) : 'unknown'}, liquidity ${liq !== null ? fmtUsd(liq) : 'unknown'}, risk ${risk.total}/100 (${risk.category}).`, mint);
    MemoryStore.addNote('Risk',
      risk.factors.filter((f) => f.score / f.max >= 0.6).map((f) => f.name).join(', ') ||
      'No single factor is in the danger zone for ' + symbol + '.', mint);
    if (prev && prev.risk !== undefined) {
      const delta = risk.total - prev.risk;
      MemoryStore.addNote('Memory',
        `Previous scan of ${symbol} (${timeAgo(prev.at / 1000)}) scored ${prev.risk}/100; now ${risk.total}/100 (${delta > 0 ? '+' : ''}${delta}). ` +
        (prev.top10 !== undefined && conc && conc.top10 !== undefined
          ? `Top-10 concentration moved ${prev.top10.toFixed(1)}% → ${conc.top10.toFixed(1)}%.` : ''), mint);
      if (delta >= 15) Alerts.push('warning', `${symbol}: risk jumped since last scan`,
        `Risk score rose from ${prev.risk} to ${risk.total} since ${timeAgo(prev.at / 1000)}.`, solscanToken(mint), { subject: mint });
    }
    MemoryStore.addNote('Watcher',
      creator.candidates.length
        ? `${symbol} creator discovery: ${creator.candidates.length} candidate(s), top ${short(creator.candidates[0].address)} ` +
          `(${creator.candidates[0].confidence} confidence, ${creator.candidates[0].roles.join('; ')}). Candidates only — not proven identity.`
        : `${symbol} creator discovery: no candidate surfaced from authorities/reachable history.`, mint);
    MemoryStore.addNote('Risk',
      `${symbol} Phase 3: fresh-cluster ${freshCluster.available ? freshCluster.freshCount + ' fresh in top-' + freshCluster.sampleSize + ' sample (' + freshCluster.freshPct.toFixed(2) + '%)' + (freshCluster.flagged ? ' FLAGGED' : '') : 'unavailable'}; ` +
      `bundle heuristic ${bundle.available ? bundle.level : 'not run (launch window not reached)'}; ` +
      `liquidity ${liquidity.available ? fmtUsd(liquidity.liquidityUsd) + (liquidity.liqMcapRatio !== null ? ' (' + (liquidity.liqMcapRatio * 100).toFixed(2) + '% of mcap)' : '') : 'unknown'}, LP lock UNKNOWN.`, mint);
    Watchlist.add('token', mint, symbol);
    $('#statScans').textContent = MemoryStore.scanCount();

    lastTokenReport = { mint, name, symbol, supplyUi, decimals, mintInfo, risk, dex, holders, churn, creator, liquidity, bundle, freshCluster, rugcheck: rc, lock, insider, insiderGraph, holderSnapshot, launchpad, scannedAt: new Date().toISOString() };

    box.innerHTML = `
      <div class="report-head">
        <div><h3>${esc(name)} <span class="muted">(${esc(symbol)})</span></h3>
        <span class="addr">${esc(mint)}</span><br>
        <a href="${esc(solscanToken(mint))}" target="_blank" rel="noopener">Solscan token ↗</a>
        ${dex ? ` · <a href="${esc(dex.deepest.url)}" target="_blank" rel="noopener">DexScreener pair ↗</a>` : ''}</div>
        <span class="badge ${risk.total >= 60 ? 'critical' : risk.total >= 40 ? 'warning' : 'ok'}">${esc(risk.category.toUpperCase())} RISK ${risk.total}/100</span>
      </div>
      <div class="cards">
        <div class="card"><label>Total supply</label><div class="big">${fmtNum(supplyUi)}</div><small>${decimals} decimals · on-chain</small></div>
        <div class="card"><label>Price</label><div class="big">${price !== null ? fmtUsd(price) : '—'}</div>
          <small>${dex && dex.deepest.priceChange ? '24h ' + fmtPct(dex.deepest.priceChange.h24) + ' · DexScreener' : 'no market data'}</small></div>
        <div class="card"><label>Liquidity (deepest pool)</label><div class="big">${liq !== null ? fmtUsd(liq) : 'Unknown'}</div>
          <small>${dex ? esc(dex.deepest.dexId) + ' · ' + dex.pairCount + ' pair(s)' : 'no pool found'}</small></div>
        <div class="card"><label>Mint authority</label><div class="big ${mintInfo.mintAuthority ? 'bad' : 'good'}">${mintInfo.mintAuthority ? 'NOT revoked' : 'Revoked ✓'}</div>
          <small>${mintInfo.mintAuthority ? esc(short(mintInfo.mintAuthority)) : 'supply fixed'}</small></div>
        <div class="card"><label>Freeze authority</label><div class="big ${mintInfo.freezeAuthority ? 'warn' : 'good'}">${mintInfo.freezeAuthority ? 'Present' : 'Revoked ✓'}</div>
          <small>${mintInfo.freezeAuthority ? esc(short(mintInfo.freezeAuthority)) : 'cannot freeze holders'}</small></div>
        <div class="card"><label>Top-10 concentration</label><div class="big">${conc && conc.top10 !== undefined ? conc.top10.toFixed(2) + '%' : '—'}</div>
          <small>incl. pool vaults (upper bound)</small></div>
      </div>
      ${riskHtml(risk)}
      ${liquidityHtml(liquidity)}
      <h3>LP lock countdown <span class="muted">(roadmap #5 — RugCheck lockers)</span></h3>
      <p class="hint">${esc(lock.verdict)} <a href="${esc(rugcheckUrl(mint))}" target="_blank" rel="noopener">RugCheck receipt ↗</a></p>
      <h3>Insider graph <span class="muted">(roadmap #2, Phase 5 — RugCheck holders/creator/candidates, tap a node)</span></h3>
      <p class="hint">${esc(insider.verdict)}</p>
      ${insiderGraphHtml(insiderGraph, 'scan')}
      <h3>Launchpad graduation <span class="muted">(roadmap #8)</span></h3>
      <p class="hint"><strong>${esc(launchpad.stage)}.</strong> ${esc(launchpad.verdict)}</p>
      <h3>Holders <span class="muted">(roadmap #6 snapshot)</span></h3>
      <p class="hint">${rc && rc.totalHolders ? rc.totalHolders.toLocaleString() + ' holders (RugCheck). ' : 'Holder count unavailable. '}${esc(holderChurnDelta(prev && prev.totalHolders !== undefined ? { totalHolders: prev.totalHolders, at: prev.at } : null, rc && rc.totalHolders ? { totalHolders: rc.totalHolders, at: Date.now() } : null).verdict)}</p>
      ${holderSnapshotHtml(holderSnapshot)}
      ${freshClusterHtml(freshCluster)}
      ${bundleHtml(bundle)}
      ${creatorHtml(creator)}
      <h3>Holder churn — activity proxy <span class="muted">(roadmap #6, v1.5)</span></h3>
      ${churn.available ? `<div class="cards">
        <div class="card"><label>Mint activity pace</label><div class="big">${churn.ratePerHour >= 10 ? Math.round(churn.ratePerHour) : churn.ratePerHour.toFixed(1)} tx/h</div>
          <small>last ${churn.txCount} mint signatures over ${churn.spanHours < 1 ? Math.round(churn.spanHours * 60) + ' min' : churn.spanHours.toFixed(1) + ' h'}</small></div>
        <div class="card"><label>Failed share</label><div class="big">${Math.round(churn.failedShare * 100)}%</div><small>of those signatures</small></div>
        <div class="card"><label>Last mint activity</label><div class="big">${esc(timeAgo(Date.now() / 1000 - churn.lastAgeHours * 3600))}</div><small>most recent signature</small></div>
      </div><p class="hint">${esc(churn.verdict)} This is an activity-pace proxy from mint signatures,
      <strong>not</strong> a holder-count change — true churn needs holder snapshots over time (Phase 2).</p>`
        : `<div class="empty">${esc(churn.verdict)} Churn proxy unavailable — not estimated.</div>`}
      <h3>Largest holder accounts</h3>
      ${holders && holders.length ? `<table><thead><tr><th>#</th><th>Token account</th><th>% of supply</th><th>Amount</th></tr></thead>
        <tbody>${holders.slice(0, 10).map((h, i) => `<tr><td>${i + 1}</td>
          <td class="mono"><a href="${esc(solscanAccount(h.address))}" target="_blank" rel="noopener">${esc(short(h.address))} ↗</a></td>
          <td>${supplyUi > 0 ? ((h.uiAmount / supplyUi) * 100).toFixed(3) + '%' : '—'}</td>
          <td>${fmtNum(h.uiAmount)}</td></tr>`).join('')}</tbody></table>
        <p class="hint">These are token accounts, not necessarily people — the largest is often the DEX liquidity vault.</p>`
        : '<div class="empty">Largest-holder list unavailable right now (public RPC limit). Re-scan in a minute; risk confidence already reflects this.</div>'}
      <h3>Recent mint activity</h3>
      ${sigs && sigs.length ? `<table><thead><tr><th>When</th><th>Signature</th><th>Status</th></tr></thead>
        <tbody>${sigs.slice(0, 10).map((s) => `<tr><td>${esc(fmtDate(s.blockTime))}<br><small class="muted">${esc(timeAgo(s.blockTime))}</small></td>
          <td class="mono"><a href="${esc(solscanTx(s.signature))}" target="_blank" rel="noopener">${esc(short(s.signature))} ↗</a></td>
          <td>${s.err ? '<span class="bad">failed</span>' : '<span class="good">success</span>'}</td></tr>`).join('')}</tbody></table>`
        : '<div class="empty">No recent signatures returned for this mint.</div>'}
      <div class="actions">
        <button class="btn primary" id="downloadReportCard">🖼 Download report card (PNG)</button>
        <button class="btn ghost" id="copyReportText">Copy report text</button>
        <button class="btn ghost" id="exportToken">⬇ Download investigation JSON</button>
        <button class="btn ghost" id="copyToken">Copy summary</button>
      </div>
      <p class="hint">Report card uses only this scan's real numbers — missing fields read UNKNOWN.
      Evidence summary, not financial advice; a transfer is not a sale.</p>`;
    $('#exportToken').addEventListener('click', () => downloadJson('solwatch-' + symbol + '-report.json', lastTokenReport));
    const cardBtn = $('#downloadReportCard');
    if (cardBtn) cardBtn.addEventListener('click', () => {
      try { downloadReportCard(lastTokenReport, cardBtn); }
      catch (e) { console.error('SOLWATCH report card failed:', e); cardBtn.textContent = 'Report card failed — try copy text'; }
    });
    const reportTextBtn = $('#copyReportText');
    if (reportTextBtn) reportTextBtn.addEventListener('click', () => {
      const text = reportCardText(reportCardModel(lastTokenReport));
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)
          .then(() => { reportTextBtn.textContent = 'Report text copied ✓'; })
          .catch((e) => { console.error('SOLWATCH report text copy failed:', e); reportTextBtn.textContent = 'Copy failed'; });
      } else {
        reportTextBtn.textContent = 'Copy unavailable';
      }
    });
    bindInsiderGraph(box, 'scan', symbol);
    box.querySelectorAll('[data-creator-watch]').forEach((b) =>
      b.addEventListener('click', () => {
        $('#walletInput').value = b.dataset.creatorWatch;
        $('#walletLabel').value = symbol + ' creator candidate';
        showView('wallet');
        scanWallet(b.dataset.creatorWatch, symbol + ' creator candidate', '').catch(logAsyncError('wallet scan'));
      }));
    box.querySelectorAll('[data-watch-wallet]').forEach((b) =>
      b.addEventListener('click', () => {
        $('#walletInput').value = b.dataset.watchWallet;
        $('#walletLabel').value = symbol + ' ' + (b.dataset.watchLabel || 'holder');
        showView('wallet');
        scanWallet(b.dataset.watchWallet, symbol + ' ' + (b.dataset.watchLabel || 'holder'), '').catch(logAsyncError('wallet scan'));
      }));
    $('#copyToken').addEventListener('click', () => {
      const text = `SOLWATCH: ${name} (${symbol}) risk ${risk.total}/100 ${risk.category}. ` +
        `Mint authority ${mintInfo.mintAuthority ? 'NOT revoked' : 'revoked'}, freeze ${mintInfo.freezeAuthority ? 'present' : 'revoked'}, ` +
        `top10 ${conc && conc.top10 !== undefined ? conc.top10.toFixed(1) + '%' : 'unknown'}, liquidity ${liq !== null ? fmtUsd(liq) : 'unknown'} (LP lock ${lock.lockStatus}), ` +
        `fresh-cluster ${freshCluster.flagged ? 'FLAGGED' : 'not flagged'}, bundle heuristic ${bundle.available ? bundle.level : 'not run'}. ${solscanToken(mint)}`;
      const copyBtn = $('#copyToken');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)
          .then(() => { copyBtn.textContent = 'Copied ✓'; })
          .catch((e) => { console.error('SOLWATCH clipboard copy failed:', e); copyBtn.textContent = 'Copy failed'; });
      } else {
        copyBtn.textContent = 'Copy unavailable';
      }
    });
  } catch (e) {
    errBox.textContent = e.message;
    errBox.hidden = false;
    box.innerHTML = '<div class="empty">Scan failed — see the message above. Nothing was faked to fill the gap.</div>';
  } finally {
    btn.disabled = false; btn.textContent = 'Investigate token';
  }
}
function downloadJson(filename, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ============================ wallet watch ============================== */
/* Classify one parsed transaction for a wallet from balance deltas PLUS
   instruction evidence (Phase 2):
   swap (sell) = token out + asset in; DEX program in tx raises confidence
   swap (buy)  = token in + SOL/token out with DEX evidence
   burn        = burn instruction + token out, nothing back
   liquidity   = liquidity instruction evidence with token/LP movement
   transfer    = token out, nothing back (distribution/treasury — NOT a sale)
   receive     = token in without clear buy evidence
   unknown     = failed / no balance change / unclassifiable            */
function classifyTx(tx, wallet) {
  if (!tx || !tx.meta) return { kind: 'unknown', label: 'Unknown', confidence: 'Low', evidence: 'Transaction data unavailable.' };
  if (tx.meta.err) return { kind: 'unknown', label: 'Failed tx', confidence: 'High', evidence: 'Transaction failed on-chain; no balances moved.' };
  const keys = (tx.transaction.message.accountKeys || []).map((k) => (typeof k === 'string' ? k : k.pubkey));
  const idx = keys.indexOf(wallet);
  let solDelta = 0;
  if (idx >= 0 && tx.meta.preBalances && tx.meta.postBalances) {
    solDelta = (tx.meta.postBalances[idx] - tx.meta.preBalances[idx]) / 1e9;
    // Fee payer's SOL delta includes the network fee; don't read a tiny
    // fee-only dip as "paid for a buy".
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
  const fmtSide = (arr) => arr.map(([m, v]) => fmtNum(Math.abs(v)) + ' of ' + short(m)).join(', ');
  const ix = instructionEvidence(tx);
  const dexNote = ix.dexNames.length ? ` DEX route: ${ix.dexNames.join(', ')}.` : '';
  const typeNote = ix.types.length ? ` Instructions: ${ix.types.slice(0, 5).join(', ')}.` : '';
  const base = { evidenceGrade: 'inferred', programs: ix.programs, instructionTypes: ix.types, dexNames: ix.dexNames,
    solDelta, tokenOut: out.map(([mint, v]) => ({ mint, amount: Math.abs(v) })),
    tokenIn: inn.map(([mint, v]) => ({ mint, amount: v })) };

  if (ix.burn && out.length && !inn.length && solDelta <= 0.00001) {
    return { ...base, kind: 'burn', subtype: 'burn', label: 'Burn', confidence: 'High',
      evidence: `Burn instruction destroyed ${fmtSide(out)}; nothing received back. Supply-reducing, not a sale.${typeNote}` };
  }
  if (ix.liquidity && (out.length || inn.length)) {
    const removing = inn.length && out.length;
    return { ...base, kind: 'liquidity', subtype: removing ? 'liquidity-ish (remove/rebalance)' : 'liquidity-ish (add)',
      label: removing ? 'Liquidity-ish (remove/rebalance)' : 'Liquidity-ish (add)', confidence: 'Medium',
      evidence: `Liquidity instruction evidence with token movement (out: ${out.length ? fmtSide(out) : 'none'}; in: ${inn.length ? fmtSide(inn) : 'none'}). ` +
        'Labelled liquidity-ish (inferred grade), not a confirmed pool withdrawal — indexed decoding could not prove this tx.' + dexNote + typeNote };
  }
  if (out.length && (inn.length || solDelta > 0.00001)) {
    return { ...base, kind: 'swap', subtype: 'sell',
      label: ix.dexNames.length ? 'Swap sell (DEX evidence)' : 'Swap-like sell',
      confidence: ix.dexNames.length ? 'High' : 'Medium',
      evidence: `Sent ${fmtSide(out)}; received ${inn.length ? fmtSide(inn) : ''}${inn.length && solDelta > 0.00001 ? ' + ' : ''}${solDelta > 0.00001 ? fmtNum(solDelta, 4) + ' SOL' : ''}. ` +
        'Token out + asset in = sell evidence.' + dexNote + typeNote };
  }
  if (inn.length && (solDelta < -0.00001 || out.length)) {
    // out.length here is empty by the branch above unless solDelta covers it;
    // token-in + SOL-out is buy-shaped.
    return { ...base, kind: ix.dexNames.length ? 'swap' : 'receive',
      subtype: 'buy', label: ix.dexNames.length ? 'Swap buy (DEX evidence)' : 'Receive (possible buy)',
      confidence: ix.dexNames.length ? 'High' : 'Medium',
      evidence: `Received ${fmtSide(inn)}; SOL balance fell ${fmtNum(Math.abs(solDelta), 4)} (fee-adjusted). ` +
        (ix.dexNames.length ? 'DEX route present = buy evidence.' : 'Consistent with a buy, no DEX program identified.') + dexNote + typeNote };
  }
  if (out.length) {
    return { ...base, kind: 'transfer', subtype: 'transfer', label: 'Transfer out / distribution',
      confidence: 'High',
      evidence: `Sent ${fmtSide(out)} with no asset received back in this tx. This is NOT counted as a sale — could be treasury, another wallet, liquidity or burn.` + dexNote + typeNote };
  }
  if (inn.length) {
    return { ...base, kind: 'receive', subtype: 'receive', label: 'Receive', confidence: 'High',
      evidence: `Received ${fmtSide(inn)} with no matching payment detected in this tx (airdrop, transfer in, or claim).` + typeNote };
  }
  if (Math.abs(solDelta) > 0.00001) {
    return { ...base, kind: solDelta < 0 ? 'transfer' : 'receive', subtype: 'sol',
      label: solDelta < 0 ? 'SOL out' : 'SOL in', confidence: 'High',
      evidence: `SOL balance ${solDelta > 0 ? 'rose' : 'fell'} ${fmtNum(Math.abs(solDelta), 4)} SOL (fee-adjusted); no token balance change for this wallet.` };
  }
  return { ...base, kind: 'unknown', subtype: 'other', label: 'Other interaction', confidence: 'Low',
    evidence: 'No SOL/token balance change detected for this wallet (approval, account creation, or interaction only).' + dexNote + typeNote };
}

/* ================= Phase 9 (v2.3): indexed swap decoding ==============
   Helius Enhanced Transactions (POST /v0/transactions, official docs:
   batch up to 100, 100 credits PER REQUEST) is reached only through the
   SOLWATCH proxy /enhanced-tx route — the API key never reaches the
   browser. Because one request costs 100 credits regardless of batch
   size, callers batch up to ENHANCED_TX_BATCH_CAP signatures in ONE
   call and results are cached per signature on-device (transactions are
   immutable, so a cached parse never goes stale).
   Evidence grades, plain words:
   - "indexed-confirmed": the Helius indexer typed the transaction
     (SWAP / ADD_LIQUIDITY / REMOVE_LIQUIDITY / TRANSFER / BURN) and the
     watched wallet's legs are visible. Only this grade may say
     "Confirmed swap" or "Liquidity removed (indexed)".
   - "inferred": balance-delta classification from parsed RPC data
     (classifyTx). Sell-shaped, labelled swap-like — never confirmed.
   Enhanced unavailable/UNKNOWN/unrecognised -> null here, and every
   caller falls back to classifyTx. A transfer stays not-a-sale in both
   grades. Note: Helius marks Enhanced Transactions legacy/maintenance
   (successor Parsed Events, 10 credits/request); the classifier also
   normalises the Parsed Events envelope defensively so a future proxy
   endpoint swap does not change labels. */
const ENHANCED_TX_PROXY_URL = 'https://solwatch-proxy.divboy542.workers.dev/enhanced-tx';
const ENHANCED_TX_BATCH_CAP = 10;
const ENHANCED_TX_CACHE_KEY = 'solwatch.enhancedTx.v1';
const ENHANCED_TX_CACHE_CAP = 200;
const KNOWN_MINT_SYMBOLS = {
  'So11111111111111111111111111111111111111112': 'SOL',
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v': 'USDC',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB': 'USDT',
  'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263': 'BONK',
  '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr': 'POPCAT',
};
const QUOTE_SYMBOLS = new Set(['SOL', 'USDC', 'USDT']);
function isValidSignature(sig) {
  return typeof sig === 'string' && /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(sig.trim());
}
function enhancedSourceLabel(source) {
  const map = { JUPITER: 'Jupiter', RAYDIUM: 'Raydium', PUMP_FUN: 'Pump.fun',
    PUMP_AMM: 'PumpSwap', ORCA: 'Orca', METEORA: 'Meteora',
    PHOENIX: 'Phoenix', SYSTEM_PROGRAM: 'System Program' };
  const raw = String(source || '').trim();
  if (!raw) return 'an indexed DEX route';
  return map[raw] || raw.toLowerCase().replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
function assetLabel(asset) {
  if (!asset) return 'an unknown asset';
  const name = asset.symbol || (asset.mint ? short(asset.mint) : 'SOL');
  return (Number.isFinite(asset.amount) ? fmtNum(asset.amount, 2) + ' ' : '') + name;
}
function rawToUi(raw, decimals) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const d = Number.isFinite(Number(decimals)) ? Number(decimals) : 0;
  return n / Math.pow(10, d);
}
/* Normalise Enhanced (flat) and Parsed Events ({signature,parsed})
   envelopes into one shape. Returns null for unusable items. */
function normalizeEnhancedTx(item) {
  if (!item || typeof item !== 'object') return null;
  if (item.parsed && typeof item.parsed === 'object') {
    if (item.parserStatus && item.parserStatus !== 'OK') return null;
    const p = item.parsed;
    const summary = p.summary || {};
    const parsedData = summary.parsedData || {};
    return { signature: item.signature || p.signature || null,
      type: summary.type ? String(summary.type).toUpperCase() : 'UNKNOWN',
      source: parsedData.protocol || summary.source || null,
      description: summary.description || null,
      fee: p.fee, feePayer: p.feePayer, timestamp: p.blockTime,
      nativeTransfers: p.nativeTransfers || [],
      tokenTransfers: (p.tokenTransfers || []).map((t) => ({
        ...t,
        tokenAmount: t.rawTokenAmount !== undefined
          ? rawToUi(t.rawTokenAmount, t.decimals) : t.tokenAmount,
      })),
      accountData: p.accountData || [],
      events: parsedData.swap || parsedData.tokenInputs || parsedData.tokenOutputs
        ? { swap: parsedData.swap || parsedData } : (p.events || {}) };
  }
  if (!item.signature && !item.type) return null;
  return { signature: item.signature || null,
    type: String(item.type || 'UNKNOWN').toUpperCase(),
    source: item.source || null, description: item.description || null,
    fee: item.fee, feePayer: item.feePayer, timestamp: item.timestamp,
    nativeTransfers: item.nativeTransfers || [],
    tokenTransfers: item.tokenTransfers || [],
    accountData: item.accountData || [], events: item.events || {} };
}
/* Wallet legs from events.swap when present (authoritative direction),
   else net accountData balance changes, else transfer lists. Amounts
   are UI amounts; unknown amounts stay null and are never invented. */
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
    (swap.tokenInputs || []).forEach((t) => {
      if (t.userAccount === wallet)
        push(out, t.mint, t.rawTokenAmount
          ? rawToUi(t.rawTokenAmount.tokenAmount, t.rawTokenAmount.decimals)
          : (Number.isFinite(Number(t.tokenAmount)) ? Number(t.tokenAmount) : null));
    });
    (swap.tokenOutputs || []).forEach((t) => {
      if (t.userAccount === wallet)
        push(inn, t.mint, t.rawTokenAmount
          ? rawToUi(t.rawTokenAmount.tokenAmount, t.rawTokenAmount.decimals)
          : (Number.isFinite(Number(t.tokenAmount)) ? Number(t.tokenAmount) : null));
    });
    if (swap.nativeInput && swap.nativeInput.account === wallet) {
      const amt = rawToUi(swap.nativeInput.amount, 9);
      if (amt > 0.00001) push(out, null, amt);
    }
    if (swap.nativeOutput && swap.nativeOutput.account === wallet) {
      const amt = rawToUi(swap.nativeOutput.amount, 9);
      if (amt > 0.00001) push(inn, null, amt);
    }
    if (out.length || inn.length) return { out, inn, via: 'events.swap' };
  }
  // Net balance changes (accountData): signed raw amounts with decimals.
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
      sol += Number(tx.fee) / 1e9; // fee dip is not a buy payment
    if (sol < -0.00001) push(out, null, Math.abs(sol));
    else if (sol > 0.00001) push(inn, null, sol);
  }
  if (out.length || inn.length) return { out, inn, via: 'accountData' };
  // Last resort: transfer lists. Enhanced tokenAmount units are not
  // documented as UI-scaled, so amounts stay null unless decimals ride
  // along — direction and mint are still indexer evidence.
  (tx.tokenTransfers || []).forEach((t) => {
    const amt = t.rawTokenAmount !== undefined
      ? rawToUi(t.rawTokenAmount, t.decimals)
      : (Number.isFinite(Number(t.decimals)) &&
          Number.isFinite(Number(t.tokenAmount))
        ? rawToUi(t.tokenAmount, t.decimals) : null);
    if (t.fromUserAccount === wallet) push(out, t.mint, amt);
    if (t.toUserAccount === wallet) push(inn, t.mint, amt);
  });
  (tx.nativeTransfers || []).forEach((t) => {
    const amt = rawToUi(t.amount, 9);
    if (t.fromUserAccount === wallet && amt > 0.00001) push(out, null, amt);
    if (t.toUserAccount === wallet && amt > 0.00001) push(inn, null, amt);
  });
  return { out, inn, via: 'transfers' };
}
function classifyEnhancedTx(item, wallet) {
  const tx = normalizeEnhancedTx(item);
  if (!tx || !wallet) return null;
  const type = tx.type;
  const source = enhancedSourceLabel(tx.source);
  const legs = enhancedWalletLegs(tx, wallet);
  const tokenOut = legs.out.filter((a) => a.mint)
    .map((a) => ({ mint: a.mint, amount: a.amount }));
  const tokenIn = legs.inn.filter((a) => a.mint)
    .map((a) => ({ mint: a.mint, amount: a.amount }));
  const solOut = legs.out.find((a) => !a.mint);
  const solIn = legs.inn.find((a) => !a.mint);
  const base = { confidence: 'High', evidenceGrade: 'indexed-confirmed',
    enhancedType: type, source: tx.source || null, sourceLabel: source,
    tokenOut, tokenIn,
    solDelta: (solIn && Number.isFinite(solIn.amount) ? solIn.amount : 0) -
      (solOut && Number.isFinite(solOut.amount) ? solOut.amount : 0),
    dexNames: tx.source ? [source] : [], programs: [], instructionTypes: [] };
  const gradeNote = ' Evidence grade: indexed-confirmed (Helius typed this ' +
    type + ' via ' + source + '), not inferred from balance deltas.';
  if (type === 'SWAP') {
    if (!legs.out.length || !legs.inn.length) return null; // legs unproven
    const isQuote = (a) => !a.mint || QUOTE_SYMBOLS.has(a.symbol);
    const nonQuoteOut = legs.out.filter((a) => !isQuote(a));
    const nonQuoteIn = legs.inn.filter((a) => !isQuote(a));
    const quoteOut = legs.out.filter(isQuote);
    const quoteIn = legs.inn.filter(isQuote);
    const outText = legs.out.map(assetLabel).join(' + ');
    const inText = legs.inn.map(assetLabel).join(' + ');
    if (nonQuoteOut.length && quoteIn.length && !nonQuoteIn.length) {
      return { ...base, kind: 'swap', subtype: 'sell',
        label: `Confirmed swap — sold ${outText} for ${inText} via ${source}`,
        evidence: `Indexer-confirmed sale: ${outText} out, ${inText} in, routed via ${source}.` + gradeNote };
    }
    if (nonQuoteIn.length && quoteOut.length && !nonQuoteOut.length) {
      return { ...base, kind: 'swap', subtype: 'buy',
        label: `Confirmed swap — bought ${inText} for ${outText} via ${source}`,
        evidence: `Indexer-confirmed buy: ${outText} out, ${inText} in, routed via ${source}.` + gradeNote };
    }
    return { ...base, kind: 'swap', subtype: 'swap',
      label: `Confirmed swap — swapped ${outText} for ${inText} via ${source}`,
      evidence: `Indexer-confirmed token-to-token swap: ${outText} out, ${inText} in, routed via ${source}. Direction is named by legs, not forced into buy/sell.` + gradeNote };
  }
  if (/LIQUIDITY/.test(type)) {
    const removing = /REMOVE|DECREASE|WITHDRAW|EXIT|BURN_LIQUIDITY/.test(type);
    const adding = /ADD|INCREASE|DEPOSIT|CREATE/.test(type);
    if (!removing && !adding) return null;
    if (!legs.out.length && !legs.inn.length) return null;
    const outText = legs.out.length ? legs.out.map(assetLabel).join(' + ') : 'none';
    const inText = legs.inn.length ? legs.inn.map(assetLabel).join(' + ') : 'none';
    return { ...base, kind: 'liquidity',
      subtype: removing ? 'liquidity-remove-indexed' : 'liquidity-add-indexed',
      label: removing ? 'Liquidity removed (indexed)' : 'Liquidity added (indexed)',
      evidence: `Indexer typed this ${type} via ${source}: out ${outText}; in ${inText}. ` +
        (removing ? 'Confirmed pool-liquidity removal, not liquidity-ish inference.'
          : 'Confirmed pool-liquidity addition.') + gradeNote };
  }
  if (type === 'TRANSFER') {
    if (legs.out.length && !legs.inn.length) {
      return { ...base, kind: 'transfer', subtype: 'transfer',
        label: 'Transfer out / distribution (indexed)',
        evidence: `Indexer typed this TRANSFER: sent ${legs.out.map(assetLabel).join(' + ')} with no asset received back. This is NOT a sale — could be treasury, another wallet, liquidity or burn.` + gradeNote };
    }
    if (legs.inn.length && !legs.out.length) {
      return { ...base, kind: 'receive', subtype: 'receive',
        label: 'Receive (indexed)',
        evidence: `Indexer typed this TRANSFER: received ${legs.inn.map(assetLabel).join(' + ')} with no matching payment in this tx.` + gradeNote };
    }
    return null;
  }
  if (type === 'BURN' && legs.out.length && !legs.inn.length) {
    return { ...base, kind: 'burn', subtype: 'burn', label: 'Burn (indexed)',
      evidence: `Indexer typed this BURN: destroyed ${legs.out.map(assetLabel).join(' + ')}; nothing received back. Supply-reducing, not a sale.` + gradeNote };
  }
  return null; // UNKNOWN / unrecognised: caller infers from parsed RPC
}
function evidenceGradeLabel(cls) {
  if (!cls) return 'unknown grade';
  if (cls.evidenceGrade === 'indexed-confirmed') return 'indexed-confirmed';
  if (cls.kind === 'unknown') return 'unclassified';
  return 'inferred';
}
/* Trim an enhanced tx before caching: keep only classification fields,
   drop instructions/account noise so localStorage stays small. */
function trimEnhancedTx(item) {
  const tx = normalizeEnhancedTx(item);
  if (!tx || !tx.signature) return null;
  return { signature: tx.signature, type: tx.type, source: tx.source,
    fee: tx.fee, feePayer: tx.feePayer, timestamp: tx.timestamp,
    nativeTransfers: tx.nativeTransfers, tokenTransfers: tx.tokenTransfers,
    accountData: tx.accountData, events: tx.events };
}
function mergeEnhancedCache(cache, items, cap, nowMs) {
  const limit = Number.isFinite(cap) && cap > 0 ? cap : ENHANCED_TX_CACHE_CAP;
  const next = { ...(cache && typeof cache === 'object' ? cache : {}) };
  (items || []).forEach((item) => {
    const trimmed = trimEnhancedTx(item);
    if (trimmed) next[trimmed.signature] = { at: nowMs || Date.now(), tx: trimmed };
  });
  const keys = Object.keys(next).sort((a, b) =>
    ((next[a] && next[a].at) || 0) - ((next[b] && next[b].at) || 0));
  while (keys.length > limit) delete next[keys.shift()];
  return next;
}
function readEnhancedCache() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const parsed = JSON.parse(localStorage.getItem(ENHANCED_TX_CACHE_KEY));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}
function writeEnhancedCache(cache) {
  try {
    if (typeof localStorage !== 'undefined')
      localStorage.setItem(ENHANCED_TX_CACHE_KEY, JSON.stringify(cache));
  } catch { /* full/blocked: classification still works this session */ }
}
/* Batch-fetch enhanced parses for up to ENHANCED_TX_BATCH_CAP signatures
   in ONE proxy call (100 Helius credits/request — batching is the whole
   point). Cached signatures never re-fetch. Any failure returns what the
   cache had with available=false; callers fall back to inferred labels
   and must not claim confirmed anything. */
async function fetchEnhancedTransactions(signatures) {
  const wanted = [...new Set((signatures || []).filter(isValidSignature))]
    .slice(0, ENHANCED_TX_BATCH_CAP);
  const cache = readEnhancedCache();
  const bySignature = new Map();
  wanted.forEach((sig) => {
    if (cache[sig] && cache[sig].tx) bySignature.set(sig, cache[sig].tx);
  });
  const missing = wanted.filter((sig) => !bySignature.has(sig));
  if (!missing.length)
    return { bySignature, available: true, fetched: 0, cached: wanted.length };
  try {
    const res = await fetch(ENHANCED_TX_PROXY_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transactions: missing }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(json))
      return { bySignature, available: false, fetched: 0,
        cached: bySignature.size,
        error: (json && json.error && json.error.message) ||
          ('enhanced-tx HTTP ' + res.status) };
    const nextCache = mergeEnhancedCache(cache, json);
    writeEnhancedCache(nextCache);
    json.forEach((item) => {
      const trimmed = trimEnhancedTx(item);
      if (trimmed) bySignature.set(trimmed.signature, trimmed);
    });
    return { bySignature, available: true, fetched: missing.length,
      cached: wanted.length - missing.length };
  } catch (e) {
    return { bySignature, available: false, fetched: 0,
      cached: bySignature.size, error: e && e.message ? e.message : 'unreachable' };
  }
}
/* Classify a signature list for one wallet: enhanced batch first, then
   parsed-RPC inference per signature the indexer could not prove.
   Returns [{...sig, cls}] in input order. */
async function classifyWalletSignatures(wallet, sigs) {
  const list = (sigs || []).slice(0, ENHANCED_TX_BATCH_CAP);
  const enhanced = await fetchEnhancedTransactions(list.map((s) => s.signature));
  const classified = [];
  for (const s of list) {
    let cls = enhanced.bySignature.has(s.signature)
      ? classifyEnhancedTx(enhanced.bySignature.get(s.signature), wallet) : null;
    if (!cls) {
      cls = { kind: 'unknown', label: 'Not classified',
        evidenceGrade: 'unknown',
        evidence: 'Parsed transaction unavailable (RPC limit).' };
      try {
        const tx = await rpc('getTransaction', [s.signature,
          { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }],
          { cacheMs: 3600000 });
        cls = classifyTx(tx, wallet);
      } catch { /* keep honest unknown */ }
    }
    classified.push({ ...s, cls });
  }
  return { classified, enhancedAvailable: enhanced.available,
    enhancedFetched: enhanced.fetched, enhancedCached: enhanced.cached };
}

function activityScore(sigs) {
  const now = Date.now() / 1000;
  const times = sigs.filter((s) => s.blockTime).map((s) => s.blockTime);
  const last = times[0] || null;
  const in24h = times.filter((t) => now - t < 86400).length;
  const in7d = times.filter((t) => now - t < 7 * 86400).length;
  const success = sigs.length ? sigs.filter((s) => !s.err).length / sigs.length : 0;
  let score = 0;
  if (last) {
    const ageH = (now - last) / 3600;
    score += ageH < 1 ? 40 : ageH < 6 ? 34 : ageH < 24 ? 27 : ageH < 72 ? 18 : ageH < 24 * 7 ? 11 : ageH < 24 * 30 ? 5 : 1;
  }
  score += Math.min(30, in24h * 6);
  score += Math.min(20, in7d * 2);
  score += Math.round(success * 10);
  score = Math.min(100, score);
  const verdict = score >= 70 ? '🔥 Hot — moving now' : score >= 45 ? 'Active' : score >= 20 ? 'Warming / occasional' : '❄ Cold / dormant';
  // Revival: latest tx recent, but the one before it was >30 days earlier
  let revivalGapDays = null;
  if (times.length >= 2 && now - times[0] < 7 * 86400 && times[0] - times[1] > 30 * 86400) {
    revivalGapDays = Math.round((times[0] - times[1]) / 86400);
  }
  return { score, verdict, last, in24h, in7d, success, revivalGapDays };
}

let lastWalletReport = null;
async function scanWallet(rawAddr, rawLabel, rawBsc) {
  const wallet = (rawAddr || '').trim();
  const label = (rawLabel || '').trim();
  const bscAddress = (rawBsc || '').trim();
  const errBox = $('#walletError'), box = $('#walletResult'), btn = $('#walletBtn');
  errBox.hidden = true;
  if (!isValidSolanaAddress(wallet)) {
    errBox.textContent = 'That is not a valid Solana wallet address (base58, 32 bytes). Paste the full address.';
    errBox.hidden = false; return;
  }
  if (bscAddress && !isValidBscAddress(bscAddress)) {
    errBox.textContent = 'That BSC address is not valid (needs 0x + 40 hex characters). Fix it or clear the BSC field.';
    errBox.hidden = false; return;
  }
  btn.disabled = true; btn.textContent = 'Watching…';
  box.innerHTML = '<div class="loading"><span class="spinner"></span> Reading balance, token holdings and recent transactions, then classifying them from parsed balance changes…</div>';
  try {
    const balanceRes = await rpc('getBalance', [wallet]);
    const sol = balanceRes.value / 1e9;
    const sigs = await rpc('getSignaturesForAddress', [wallet, { limit: 20 }]).catch(() => []);
    let holdings = [];
    for (const programId of ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']) {
      try {
        const res = await rpc('getTokenAccountsByOwner', [wallet, { programId }, { encoding: 'jsonParsed' }]);
        holdings = holdings.concat((res.value || []).map((a) => {
          const info = a.account.data.parsed.info;
          return { mint: info.mint, amount: info.tokenAmount.uiAmount, decimals: info.tokenAmount.decimals, account: a.pubkey };
        }).filter((h) => h.amount > 0));
      } catch { /* program may have no accounts / RPC limit — continue */ }
    }
    holdings.sort((a, b) => b.amount - a.amount);

    // Classify up to 6 most recent transactions: ONE batched Helius
    // Enhanced call (Phase 9) for indexer-confirmed labels, parsed-RPC
    // inference only where the indexer cannot prove the tx.
    const { classified, enhancedAvailable } =
      await classifyWalletSignatures(wallet, sigs.slice(0, 6));
    const act = activityScore(sigs);
    const reputation = devReputation({ activity: act, classified, holdingsCount: holdings.length, sol });
    // Cross-chain (roadmap #7): live BSC balance/nonce, labelled failure.
    let bsc = null, bscError = null;
    if (bscAddress) {
      try { bsc = await fetchBscWatch(bscAddress); }
      catch (e) { bscError = e.message; }
    }
    const displayName = label || short(wallet);
    const swaps = classified.filter((c) => c.cls.kind === 'swap' && c.cls.subtype !== 'buy');
    const confirmedSwaps = swaps.filter((c) => c.cls.evidenceGrade === 'indexed-confirmed');
    const buys = classified.filter((c) => c.cls.kind === 'swap' && c.cls.subtype === 'buy');
    const transfers = classified.filter((c) => c.cls.kind === 'transfer');

    if (act.revivalGapDays) Alerts.push('critical', `${displayName}: dormant wallet just woke up`,
      `First activity after ~${act.revivalGapDays} days of silence, ${timeAgo(act.last)}. A rich dev moving again can precede a relaunch or an exit.`,
      solscanAccount(wallet));
    if (swaps.length) Alerts.push('warning',
      confirmedSwaps.length
        ? `${displayName}: confirmed swap sell evidence`
        : `${displayName}: swap-like sell evidence`,
      `${swaps.length} of the last ${classified.length} transactions are sells (${confirmedSwaps.length} indexer-confirmed, ${swaps.length - confirmedSwaps.length} inferred swap-like). Check evidence before acting.`,
      solscanTx(swaps[0].signature));
    if (transfers.length >= 2) Alerts.push('warning', `${displayName}: repeated distributions`,
      `${transfers.length} recent transfers out with nothing received back — possible exit preparation, not confirmed sales.`,
      solscanAccount(wallet));
    if (act.last && Date.now() / 1000 - act.last > 30 * 86400) Alerts.push('info', `${displayName}: dormant`,
      `No transactions for ${timeAgo(act.last).replace(' ago', '')}. First move after silence will be the signal.`, solscanAccount(wallet));

    const prev = MemoryStore.previousScan(wallet);
    MemoryStore.addNote('Watcher',
      `${displayName}: ${fmtNum(sol, 4)} SOL, ${holdings.length} token holding(s), activity ${act.score}/100 (${act.verdict}), last tx ${act.last ? timeAgo(act.last) : 'none found'}.`, wallet);
    MemoryStore.addNote('Risk',
      swaps.length ? `${displayName} shows ${swaps.length} sell transaction(s) in the last ${classified.length} (${confirmedSwaps.length} indexer-confirmed, ${swaps.length - confirmedSwaps.length} inferred) — sell evidence present.`
        : transfers.length ? `${displayName} shows ${transfers.length} transfer(s) out, no confirmed swap in the last ${classified.length}. Distribution ≠ sale.`
        : `${displayName}: no sell or distribution evidence in the last ${classified.length} transactions.`, wallet);
    if (prev && prev.sol !== undefined) {
      MemoryStore.addNote('Memory',
        `Previous watch of ${displayName} (${timeAgo(prev.at / 1000)}): ${fmtNum(prev.sol, 4)} SOL, activity ${prev.activity}/100. Now ${fmtNum(sol, 4)} SOL, activity ${act.score}/100.`, wallet);
    }
    if (bsc) MemoryStore.addNote('Watcher',
      `${displayName} cross-chain: BSC ${short(bscAddress)} holds ${bsc.balanceBnb !== null ? fmtNum(bsc.balanceBnb, 4) : 'unknown'} BNB, ` +
      `${bsc.txCount !== null ? bsc.txCount + ' outgoing tx(s)' : 'tx count unavailable'} (public BSC RPC). ` +
      'Solana↔BSC identity link is user-asserted, not proven on-chain.', wallet);
    MemoryStore.addNote('Risk',
      `${displayName} reputation heuristic: ${reputation.score}/100 caution (${reputation.grade}). ${reputation.disclaimer}`, wallet);
    MemoryStore.saveScan(wallet, { kind: 'wallet', label: displayName, sol, activity: act.score,
      reputation: reputation.score, bscAddress: bscAddress || undefined,
      bscBalanceBnb: bsc ? bsc.balanceBnb : undefined,
      lastTxAt: act.last,
      recentEvents: classified.filter((c) => c.blockTime).map((c) => ({
        at: c.blockTime, kind: c.cls.kind, subtype: c.cls.subtype || null, signature: c.signature,
        label: c.cls.label || null, evidenceGrade: evidenceGradeLabel(c.cls),
        source: c.cls.source || null,
        tokenIn: c.cls.tokenIn || [], tokenOut: c.cls.tokenOut || [] })) });
    const coord = renderCoordinated();
    if (coord && coord.clusters.length) {
      const c = coord.clusters[0];
      Alerts.push('warning', 'Coordinated activity pattern across watched wallets',
        `${c.labels.join(' + ')}: ${c.eventCount} ${c.kinds.join('/')} event(s) within one hour. Pattern only — check evidence.`,
        c.signatures.length ? solscanTx(c.signatures[0]) : null);
      MemoryStore.addNote('Risk',
        `Coordinated-activity check: ${coord.verdict}`, wallet);
    }
    Watchlist.add('wallet', wallet, label, bscAddress);
    $('#statScans').textContent = MemoryStore.scanCount();
    lastWalletReport = { wallet, label: displayName, sol, holdings, activity: act, classified,
      enhancedAvailable,
      reputation, bsc, bscError, scannedAt: new Date().toISOString() };

    box.innerHTML = `
      <div class="report-head">
        <div><h3>${esc(displayName)}</h3><span class="addr">${esc(wallet)}</span><br>
        <a href="${esc(solscanAccount(wallet))}" target="_blank" rel="noopener">Solscan account ↗</a></div>
        <span class="badge ${act.score >= 70 ? 'critical' : act.score >= 45 ? 'warning' : 'info'}">ACTIVITY ${act.score}/100 · ${esc(act.verdict)}</span>
      </div>
      ${act.revivalGapDays ? `<div class="error" style="background:rgba(255,180,84,.1);border-color:rgba(255,180,84,.5);color:#ffd9a3">
        ⚠ Revival signal: this wallet was silent ~${act.revivalGapDays} days, then moved ${esc(timeAgo(act.last))}.</div>` : ''}
      <div class="cards">
        <div class="card"><label>SOL balance</label><div class="big">${fmtNum(sol, 4)} SOL</div><small>live from RPC</small></div>
        <div class="card"><label>Last transaction</label><div class="big">${act.last ? esc(timeAgo(act.last)) : 'None found'}</div>
          <small>${act.last ? esc(fmtDate(act.last)) : 'no signatures returned'}</small></div>
        <div class="card"><label>Transactions 24h / 7d</label><div class="big">${act.in24h} / ${act.in7d}</div>
          <small>of last ${sigs.length} signatures</small></div>
        <div class="card"><label>Success rate</label><div class="big">${Math.round(act.success * 100)}%</div><small>last ${sigs.length} txs</small></div>
        <div class="card"><label>Token holdings</label><div class="big">${holdings.length}</div><small>non-zero token accounts</small></div>
        <div class="card"><label>Sell evidence (last ${classified.length})</label>
          <div class="big ${swaps.length ? 'bad' : 'good'}">${confirmedSwaps.length} confirmed · ${swaps.length - confirmedSwaps.length} swap-like</div>
          <small>${transfers.length} transfer-out · ${buys.length} buy · ${classified.filter((c) => c.cls.kind === 'burn').length} burn · ${classified.filter((c) => c.cls.kind === 'liquidity').length} liquidity</small></div>
      </div>
      <h3>Dev reputation heuristic <span class="muted">(roadmap #1 · launch history in module #1)</span></h3>
      <div class="risk-wrap">
        <div class="risk-score">
          <div class="num" style="color:${reputation.score >= 60 ? 'var(--red)' : reputation.score >= 35 ? 'var(--amber)' : 'var(--green)'}">${reputation.score}<span style="font-size:20px;color:var(--faint)">/100</span></div>
          <div class="cat">${esc(reputation.grade)}</div>
          <small>${esc(reputation.disclaimer)}</small>
        </div>
        <div>${reputation.factors.map((f) => `
          <div class="factor">
            <div class="row"><strong>${esc(f.name)}</strong><span>+${f.points}</span></div>
            <p>${esc(f.evidence)}</p>
          </div>`).join('')}
        </div></div>
      ${bscAddress ? `<h3>Cross-chain watch — BSC <span class="muted">(roadmap #7, v1.5)</span></h3>
      ${bsc ? `<div class="cards">
        <div class="card"><label>BSC address</label><div class="big" style="font-size:16px">${esc(short(bscAddress))}</div>
          <small><a href="${esc(bscscanAccount(bscAddress))}" target="_blank" rel="noopener">BscScan ↗</a></small></div>
        <div class="card"><label>BNB balance</label><div class="big">${bsc.balanceBnb !== null ? fmtNum(bsc.balanceBnb, 4) + ' BNB' : '—'}</div>
          <small>live · public BSC RPC (${esc(bsc.source)})</small></div>
        <div class="card"><label>Outgoing transactions</label><div class="big">${bsc.txCount !== null ? bsc.txCount.toLocaleString() : '—'}</div>
          <small>account nonce via eth_getTransactionCount</small></div>
      </div><p class="hint">Solana ↔ BSC identity link is asserted by you, not proven on-chain.
      BSC token holdings/transfers need an indexer — Phase 3.</p>`
        : `<div class="empty">BSC lookup failed (${esc(bscError || 'unreachable')}). Balance not estimated.
          <a href="${esc(bscscanAccount(bscAddress))}" target="_blank" rel="noopener">Check on BscScan ↗</a></div>`}` : ''}
      <h3>Classified recent transactions <span class="muted">(Phase 9 evidence grades)</span></h3>
      <p class="hint"><strong>Indexed-confirmed</strong> = Helius indexer typed the transaction (SWAP / liquidity / transfer) with this wallet's legs — only these may say "Confirmed swap".
      <strong>Inferred</strong> = balance-delta evidence from parsed RPC data — sell-shaped is labelled swap-like, never confirmed.
      ${enhancedAvailable ? 'Enhanced batch answered this scan (cached per signature on this device).' : 'Enhanced indexer unavailable this scan, so every label below is inferred — nothing is claimed confirmed.'}
      A transfer is not a sale in either grade.</p>
      ${classified.length ? `<table><thead><tr><th>When</th><th>Classification</th><th>Evidence</th></tr></thead>
        <tbody>${classified.map((c) => `<tr>
          <td>${esc(timeAgo(c.blockTime))}<br><small class="muted">${esc(fmtDate(c.blockTime))}</small></td>
          <td><span class="badge ${esc(c.cls.kind)}">${esc(c.cls.label)}</span><br><small class="muted">${esc(evidenceGradeLabel(c.cls))} · confidence ${esc(c.cls.confidence || '—')}</small><br>
            <a class="mono" href="${esc(solscanTx(c.signature))}" target="_blank" rel="noopener">${esc(short(c.signature))} ↗</a></td>
          <td>${esc(c.cls.evidence)}</td></tr>`).join('')}</tbody></table>`
        : '<div class="empty">No transactions found for this wallet.</div>'}
      <h3>Top token holdings <span class="muted">(amounts, not USD value)</span></h3>
      ${holdings.length ? `<table><thead><tr><th>Token mint</th><th>Amount</th></tr></thead>
        <tbody>${holdings.slice(0, 12).map((h) => `<tr>
          <td class="mono"><a href="${esc(solscanToken(h.mint))}" target="_blank" rel="noopener">${esc(short(h.mint))} ↗</a></td>
          <td>${fmtNum(h.amount)}</td></tr>`).join('')}</tbody></table>`
        : '<div class="empty">No non-zero token holdings found.</div>'}
      <div class="actions">
        <button class="btn ghost" id="exportWallet">⬇ Download wallet report JSON</button>
        <button class="btn ghost" id="scanTopHolding" ${holdings.length ? '' : 'disabled'}>Investigate top holding as token</button>
        <button class="btn ghost" id="walletLaunchHistory">Check dev launch history (module #1)</button>
      </div>`;
    $('#exportWallet').addEventListener('click', () => downloadJson('solwatch-wallet-report.json', lastWalletReport));
    const historyBtn = $('#walletLaunchHistory');
    if (historyBtn) historyBtn.addEventListener('click', () => {
      showView('alerts');
      openRoadmapModule('dev-reputation');
    });
    const topBtn = $('#scanTopHolding');
    if (topBtn && holdings.length) topBtn.addEventListener('click', () => {
      $('#mintInput').value = holdings[0].mint;
      showView('scan');
      scanToken(holdings[0].mint).catch(logAsyncError('token scan'));
    });
  } catch (e) {
    errBox.textContent = e.message;
    errBox.hidden = false;
    box.innerHTML = '<div class="empty">Wallet watch failed — see the message above.</div>';
  } finally {
    btn.disabled = false; btn.textContent = 'Watch wallet';
  }
}

/* ============================ market board ============================== */
const MARKET_TOKENS = [
  ['bitcoin','BTC','Bitcoin'],['ethereum','ETH','Ethereum'],['solana','SOL','Solana'],
  ['binancecoin','BNB','BNB'],['ripple','XRP','XRP'],['cardano','ADA','Cardano'],
  ['dogecoin','DOGE','Dogecoin'],['tron','TRX','TRON'],['litecoin','LTC','Litecoin'],
  ['avalanche-2','AVAX','Avalanche'],['chainlink','LINK','Chainlink'],['polkadot','DOT','Polkadot'],
  ['polygon-ecosystem-token','POL','Polygon'],['near','NEAR','NEAR'],['aptos','APT','Aptos'],
  ['sui','SUI','Sui'],['arbitrum','ARB','Arbitrum'],['optimism','OP','Optimism'],
  ['injective-protocol','INJ','Injective'],['pepe','PEPE','Pepe'],['dogwifcoin','WIF','dogwifhat'],
  ['bonk','BONK','Bonk'],['jupiter-exchange-solana','JUP','Jupiter'],['render-token','RENDER','Render'],
  ['fetch-ai','FET','Fetch.ai'],['bittensor','TAO','Bittensor'],['the-open-network','TON','Toncoin'],
  ['shiba-inu','SHIB','Shiba Inu'],['uniswap','UNI','Uniswap'],['aave','AAVE','Aave'],
];
let marketData = [];
function signalTag(change24h) {
  if (change24h === null || change24h === undefined) return ['—', 'unknown'];
  if (change24h >= 8) return ['🔥 Hot', 'swap'];
  if (change24h >= 2) return ['↗ Warming', 'receive'];
  if (change24h > -2) return ['➖ Flat', 'unknown'];
  if (change24h > -8) return ['↘ Soft', 'transfer'];
  return ['❄ Cooling', 'info'];
}
function drawSpark(canvas, prices, up) {
  if (!canvas || !prices || prices.length < 2) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 180, h = 36;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const min = Math.min(...prices), max = Math.max(...prices), range = max - min || 1;
  ctx.beginPath();
  prices.forEach((p, i) => {
    const x = (i / (prices.length - 1)) * (w - 4) + 2;
    const y = h - 3 - ((p - min) / range) * (h - 6);
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.strokeStyle = up ? '#14f195' : '#ff5c6c';
  ctx.lineWidth = 1.8; ctx.stroke();
}
function renderMarket(filter) {
  const q = (filter || '').trim().toLowerCase();
  const rows = marketData.filter((c) => !q || c.symbol.toLowerCase().includes(q) || c.name.toLowerCase().includes(q));
  const green = marketData.filter((c) => (c.change24h || 0) > 0).length;
  $('#statMarket').textContent = marketData.length ? green + '/' + marketData.length + ' green' : '—';
  $('#marketBreadth').textContent = marketData.length
    ? `Breadth: ${green} of ${marketData.length} green in 24h` : '';
  $('#marketBoard').innerHTML = rows.length ? rows.map((c, i) => {
    const [tag, cls] = signalTag(c.change24h);
    return `<div class="coin">
      <div class="top"><span class="sym">${esc(c.symbol)}</span><span class="badge ${cls}">${tag}</span></div>
      <div class="name">${esc(c.name)}</div>
      <div class="price">${fmtUsd(c.price)}</div>
      <div class="${(c.change24h || 0) >= 0 ? 'up' : 'down'}">${fmtPct(c.change24h)} <span class="muted">24h</span></div>
      <canvas data-spark="${i}" aria-hidden="true"></canvas>
    </div>`;
  }).join('') : '<div class="empty">No tokens match that filter.</div>';
  rows.forEach((c, i) => {
    const canvas = document.querySelector(`canvas[data-spark="${i}"]`);
    drawSpark(canvas, c.spark, (c.change24h || 0) >= 0);
  });
}
async function loadMarket() {
  const src = $('#marketSource');
  const ids = MARKET_TOKENS.map((t) => t[0]).join(',');
  try {
    const res = await fetch('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=' +
      encodeURIComponent(ids) + '&price_change_percentage=24h&sparkline=true');
    if (!res.ok) throw new Error('CoinGecko HTTP ' + res.status);
    const json = await res.json();
    const byId = Object.fromEntries(json.map((c) => [c.id, c]));
    marketData = MARKET_TOKENS.map(([id, symbol, name]) => {
      const c = byId[id];
      return c ? { id, symbol, name, price: c.current_price, change24h: c.price_change_percentage_24h,
                   spark: c.sparkline_in_7d ? c.sparkline_in_7d.price : null }
               : { id, symbol, name, price: null, change24h: null, spark: null };
    });
    try { localStorage.setItem('solwatch.market.v1', JSON.stringify({ at: Date.now(), data: marketData })); } catch { /* ignore */ }
    src.textContent = 'live · CoinGecko · ' + new Date().toLocaleTimeString('en-GB');
    renderMarket($('#marketSearch').value);
    const sorted = [...marketData].filter((c) => c.change24h !== null).sort((a, b) => b.change24h - a.change24h);
    if (sorted.length) {
      const green = marketData.filter((c) => (c.change24h || 0) > 0).length;
      MemoryStore.addNote('Memory',
        `Market breadth ${green}/${marketData.length} green. Leader ${sorted[0].symbol} ${fmtPct(sorted[0].change24h)}, weakest ${sorted[sorted.length - 1].symbol} ${fmtPct(sorted[sorted.length - 1].change24h)}. Wallet signals read against this.`, null);
    }
  } catch (e) {
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem('solwatch.market.v1')); } catch { /* ignore */ }
    if (cached && cached.data && cached.data.length) {
      marketData = cached.data;
      src.textContent = 'cached board · ' + timeAgo(cached.at / 1000) + ' (CoinGecko unavailable)';
      renderMarket($('#marketSearch').value);
    } else {
      src.textContent = 'market unavailable';
      $('#marketBoard').innerHTML = '<div class="empty">CoinGecko is unreachable and no cached board exists yet. ' +
        'Token and wallet scans still work from Solana RPC. Tap Refresh in a minute.</div>';
    }
  }
}



/* ================= Phase 4: all 12 modules run live ===================
   Ported from the Muse Space build. Every module detail screen now RUNS
   on real data: RugCheck public API (lockers, insider flags, holder
   count, creator, launchpad), DexScreener, Solana RPC via Helius proxy,
   BSC public RPC, and on-device alerts/memory. Honesty rules unchanged:
   no invented unlock dates or curve %, transfer != sale, a user watchlist
   is not "proven smart money", rule-based analyst != LLM, on-device
   scoreboard != public track record. */
const rugCache = new Map();
async function fetchRugCheck(mint) {
  const hit = rugCache.get(mint);
  if (hit && Date.now() - hit.at < 300000) return hit.value;
  try {
    const res = await fetch('https://api.rugcheck.xyz/v1/tokens/' +
      encodeURIComponent(mint) + '/report');
    if (!res.ok) return null;
    const json = await res.json();
    if (!json || json.mint !== mint) return null;
    rugCache.set(mint, { at: Date.now(), value: json });
    return json;
  } catch { return null; }
}
const rugcheckUrl = (m) => 'https://rugcheck.xyz/tokens/' + encodeURIComponent(m);

/* #5 LP lock countdown from RugCheck locker records. unlockDate is unix
   seconds; 0/missing = no date in the record (labelled, never invented).
   usdcLocked is RugCheck's USD estimate of locked value. */
function lpLockAnalysis(rc, nowSec) {
  const now = nowSec || Date.now() / 1000;
  if (!rc) return { available: false, lockStatus: 'UNKNOWN',
    verdict: 'RugCheck report unavailable — LP lock status UNKNOWN, no unlock date claimed.' };
  const lockers = Object.entries(rc.lockers || {}).map(([id, l]) => ({
    id, type: l.type || 'locker', programID: l.programID || null,
    owner: l.owner || null, uri: l.uri || null,
    unlockDate: l.unlockDate > 0 ? l.unlockDate : null,
    usdcLocked: typeof l.usdcLocked === 'number' ? l.usdcLocked : null,
  })).sort((a, b) => (b.usdcLocked || 0) - (a.usdcLocked || 0));
  const totalLockedUsd = lockers.reduce((a, l) => a + (l.usdcLocked || 0), 0);
  const totalLiq = typeof rc.totalMarketLiquidity === 'number' ? rc.totalMarketLiquidity : null;
  const lockedPct = totalLiq > 0 ? (totalLockedUsd / totalLiq) * 100 : null;
  const future = lockers.filter((l) => l.unlockDate && l.unlockDate > now)
    .sort((a, b) => a.unlockDate - b.unlockDate);
  const nextUnlock = future.length ? future[0] : null;
  const noDate = lockers.filter((l) => !l.unlockDate).length;
  const expired = lockers.filter((l) => l.unlockDate && l.unlockDate <= now).length;
  return { available: true, lockers, lockerCount: lockers.length,
    totalLockedUsd, totalMarketLiquidity: totalLiq, lockedPct,
    nextUnlock, daysToUnlock: nextUnlock ? (nextUnlock.unlockDate - now) / 86400 : null,
    noDateCount: noDate, expiredCount: expired,
    lockStatus: lockers.length ? 'LOCKERS FOUND' : 'NO LOCKERS FOUND',
    verdict: !lockers.length
      ? 'RugCheck found no LP locker records for this token. That does not prove liquidity is unlocked-and-dumpable — LP may be burned or held in a wallet — but no lock evidence exists. No unlock date claimed.'
      : `${lockers.length} locker record(s), ~${fmtUsd(totalLockedUsd)} locked` +
        (lockedPct !== null ? ` (${lockedPct.toFixed(1)}% of RugCheck total market liquidity ${fmtUsd(totalLiq)})` : '') +
        (nextUnlock ? `. Next unlock ${fmtDate(nextUnlock.unlockDate)} (${Math.ceil((nextUnlock.unlockDate - now) / 86400)}d away, ${fmtUsd(nextUnlock.usdcLocked)} via ${nextUnlock.type}).`
          : '. No future unlock date in these records' +
            (noDate ? ` (${noDate} record(s) carry no date — may be permanent/burned-style locks, not proven)` : '') +
            (expired ? `; ${expired} record(s) already past their unlock date` : '') + '.') };
}

/* #2 upgrade: RugCheck insider graph flags on top holders. */
function insiderAnalysis(rc) {
  if (!rc || !Array.isArray(rc.topHolders)) return { available: false,
    verdict: 'RugCheck top-holder insider data unavailable — not estimated.' };
  const holders = rc.topHolders;
  const insiders = holders.filter((h) => h.insider);
  const insiderPct = insiders.reduce((a, h) => a + (h.pct || 0), 0);
  const top10Pct = holders.slice(0, 10).reduce((a, h) => a + (h.pct || 0), 0);
  const networks = Array.isArray(rc.insiderNetworks) ? rc.insiderNetworks.length : null;
  return { available: true, holderCount: holders.length, insiderCount: insiders.length,
    insiderPct, top10Pct, graphInsiders: rc.graphInsidersDetected ?? null,
    networkCount: networks, insiders,
    verdict: insiders.length
      ? `${insiders.length} of top ${holders.length} holders are flagged insider-linked by RugCheck's graph, holding ${insiderPct.toFixed(2)}% combined. A graph flag is a pattern, not proof of coordination.`
      : `No insider flags among RugCheck's top ${holders.length} holders (top-10 hold ${top10Pct.toFixed(1)}%). Absence of a flag is not proof of a fair launch.` };
}

/* #8 Launchpad graduation: evidence-based stage, never an invented
   bonding-curve %. Sources: RugCheck launchpad/deploy fields,
   DexScreener pool types, GeckoTerminal token pools, and one Pump.fun
   API attempt (progress % only if Pump.fun itself returns it — verified
   refusing 404/530 on 23 Dec 2026, so normally no % is shown). */
function launchpadAnalysis(rc, dex, gecko, pump) {
  const pairs = dex && dex.pairs ? dex.pairs : [];
  const geckoPools = gecko && Array.isArray(gecko.pools) ? gecko.pools : [];
  const dexIds = [...new Set([...pairs.map((p) => p.dexId),
    ...geckoPools.map((p) => p.dexId)].filter(Boolean))];
  const launchpad = rc ? (rc.launchpad || null) : null;
  const deployPlatform = rc && rc.deployPlatform && rc.deployPlatform !== 'unknown'
    ? rc.deployPlatform : null;
  const isCurveDex = (id) => /pump/i.test(id || '') && !/pumpswap/i.test(id || '');
  const curvePool = pairs.some((p) => isCurveDex(p.dexId)) ||
    geckoPools.some((p) => isCurveDex(p.dexId));
  const ammPool = pairs.some((p) => !isCurveDex(p.dexId)) ||
    geckoPools.some((p) => p.dexId && !isCurveDex(p.dexId));
  const pumpSwapPool = dexIds.some((id) => /pumpswap/i.test(id || ''));
  const evidence = launchpad || deployPlatform || curvePool || pumpSwapPool ||
    (pump && pump.available);
  const poolCount = Math.max(pairs.length, geckoPools.length);
  const geckoDeepest = geckoPools.slice()
    .sort((a, b) => (b.reserveUsd || 0) - (a.reserveUsd || 0))[0] || null;
  const poolTimes = [...pairs.map((p) => p.pairCreatedAt ? p.pairCreatedAt / 1000 : null),
    ...geckoPools.map((p) => p.createdAt)].filter(Boolean);
  const oldestPoolAt = poolTimes.length ? Math.min(...poolTimes) : null;
  const deepestPoolAgeDays = oldestPoolAt
    ? Math.max(0, (Date.now() / 1000 - oldestPoolAt) / 86400) : null;
  const curveProgressPct = pump && pump.available &&
    Number.isFinite(pump.progressPct) ? pump.progressPct : null;
  const pumpNote = pump
    ? (pump.available
      ? (curveProgressPct !== null
        ? ` Pump.fun API reports bonding-curve progress ${curveProgressPct.toFixed(1)}%.`
        : ' Pump.fun API returned coin data without a progress number, so no curve % is shown.')
      : ' ' + pump.reason + '.')
    : '';
  const geckoReason = gecko && !gecko.available
    ? (gecko.reason || 'GeckoTerminal unavailable') : null;
  /* A failed/rate-limited GeckoTerminal call is UNKNOWN pool count,
     never a bare "0 pool(s)" — only a real empty result is zero. */
  const geckoPart = geckoPools.length
    ? `${geckoPools.length} GeckoTerminal pool(s) on its first page`
    : geckoReason
      ? (/no pools/i.test(geckoReason)
        ? `0 GeckoTerminal pool(s) (${geckoReason})`
        : `GeckoTerminal pool count unknown (${geckoReason})`)
      : 'GeckoTerminal not queried (pool count unknown)';
  const poolNote = poolCount
    ? ` ${pairs.length} DexScreener pair(s) and ${geckoPart} (pages overlap — not a union count; dexes: ${dexIds.join(', ') || 'unknown'})` +
      (geckoDeepest && geckoDeepest.reserveUsd !== null
        ? `, deepest GeckoTerminal reserve ${fmtUsd(geckoDeepest.reserveUsd)} on ${geckoDeepest.dexId || 'unknown dex'}` : '') +
      (oldestPoolAt ? `, oldest pool ${fmtDate(oldestPoolAt)} (${deepestPoolAgeDays < 1 ? Math.round(deepestPoolAgeDays * 24) + 'h' : deepestPoolAgeDays.toFixed(1) + 'd'} old)` : '') +
      (poolCount >= 2 ? ' — multi-pool trading.' : '.')
    : ` No DexScreener pairs observed; ${geckoPart}.`;
  let stage, verdict;
  if (pump && pump.available && pump.complete === true) {
    stage = 'Graduated / migrated (observed)';
    verdict = 'Pump.fun API reports this coin complete/migrated.' + poolNote + pumpNote;
  } else if (evidence && ammPool) {
    stage = 'Graduated / migrated (observed)';
    verdict = `Launchpad origin evidence (${launchpad || deployPlatform || (pumpSwapPool ? 'PumpSwap pool' : 'pump pool')}) plus live AMM pool(s) — migration has already happened.` + poolNote + pumpNote;
  } else if (evidence) {
    stage = 'Pre-graduation (launchpad stage)';
    verdict = `Launchpad evidence (${launchpad || deployPlatform || 'pump pool'}) and no non-launchpad AMM pool observed yet.` +
      poolNote + (pumpNote || ' Curve progress % is NOT invented — check the launchpad page for exact curve state.');
  } else if (ammPool) {
    stage = 'No launchpad evidence — AMM-traded';
    verdict = 'No launchpad origin in RugCheck/DexScreener/GeckoTerminal evidence.' + poolNote +
      ' Graduation watch does not apply unless a launchpad origin is proven.';
  } else {
    stage = 'Unknown';
    verdict = 'No launchpad or AMM pool evidence found (RugCheck/DexScreener/GeckoTerminal). Stage unknown — not estimated.' + poolNote + pumpNote;
  }
  return { available: !!(rc || dex || geckoPools.length || (pump && pump.available)),
    stage, launchpad, deployPlatform, dexIds,
    pumpPool: curvePool, pumpSwapPool, ammPool, poolCount,
    geckoPoolCount: geckoPools.length,
    geckoReason,
    deepestReserveUsd: geckoDeepest ? geckoDeepest.reserveUsd : null,
    oldestPoolAt, deepestPoolAgeDays, multiPool: poolCount >= 2,
    curveProgressPct, verdict };
}

/* #4 Smart-money overlap (honest basic): your OWN watched wallets checked
   against the token's top holders, creator, and their classified recent
   buys of this mint. Watchlist wallets are user-chosen, NOT proven
   smart money — no PnL claim is made. */
function smartMoneyOverlap({ mint, watchItems, scans, rc }) {
  const wallets = (watchItems || []).filter((x) => x.kind === 'wallet');
  const owners = new Map(((rc && rc.topHolders) || [])
    .filter((h) => h.owner).map((h) => [h.owner, h.pct]));
  const rows = wallets.map((w) => {
    const s = (scans || {})[w.address] || {};
    const buys = (s.recentEvents || []).filter((e) => e.subtype === 'buy' &&
      (e.tokenIn || []).some((t) => t.mint === mint));
    const sells = (s.recentEvents || []).filter((e) => e.kind === 'swap' &&
      e.subtype !== 'buy' && (e.tokenOut || []).some((t) => t.mint === mint));
    return { wallet: w.address, label: w.label || short(w.address),
      topHolderPct: owners.has(w.address) ? owners.get(w.address) : null,
      isCreator: !!(rc && rc.creator === w.address),
      recentBuys: buys.length, recentSells: sells.length,
      confirmedBuys: buys.filter((e) => e.evidenceGrade === 'indexed-confirmed').length,
      confirmedSells: sells.filter((e) => e.evidenceGrade === 'indexed-confirmed').length,
      buySigs: buys.map((e) => e.signature).filter(Boolean),
      sellSigs: sells.map((e) => e.signature).filter(Boolean),
      scannedAt: s.at || null };
  });
  const hits = rows.filter((r) => r.topHolderPct !== null || r.isCreator ||
    r.recentBuys || r.recentSells);
  return { available: wallets.length > 0, watchedCount: wallets.length, rows, hits,
    verdict: !wallets.length
      ? 'No watched wallets yet. Add trader/dev wallets in Wallet watch — overlap is checked against YOUR list, which SOLWATCH does not label proven smart money.'
      : hits.length
        ? `${hits.length} of your ${wallets.length} watched wallet(s) overlap this token (top-holder / creator / recent classified buy-sell). Signal clash check: buys by watched wallets while creator-linked wallets distribute is the pattern to inspect — evidence below.`
        : `None of your ${wallets.length} watched wallet(s) appear in this token's top holders, creator field, or recent classified buys/sells of this mint. Watched wallets are user-chosen, not proven smart money.` };
}

/* #9 Dump replay (reconstruction): timestamped evidence timeline from
   pool creation, earliest reached tx, DexScreener price windows, stored
   alerts/scans for this mint. Labelled reconstruction — not a backtest
   with point-in-time state, and no look-ahead claim. */
function dumpReplayTimeline({ mint, dex, earliest, sigs, alerts, scans }) {
  const events = [];
  const d = dex && dex.deepest;
  if (d && d.pairCreatedAt) events.push({ at: d.pairCreatedAt / 1000, kind: 'pool',
    title: `Deepest pool created on ${d.dexId}`,
    detail: `Pair ${short(d.pairAddress)} · liquidity now ${d.liquidity ? fmtUsd(d.liquidity.usd) : 'unknown'} (current value, not at creation).`,
    url: d.url });
  if (earliest && earliest.earliestSig && earliest.earliestSig.blockTime)
    events.push({ at: earliest.earliestSig.blockTime, kind: 'tx',
      title: 'Earliest mint tx reached in this scan',
      detail: earliest.sigWindow + '. May not be true creation on busy tokens.',
      url: solscanTx(earliest.earliestSig.signature) });
  const pc = d && d.priceChange;
  if (pc) for (const [k, label, secs] of [['h1', '1h', 3600], ['h6', '6h', 21600], ['h24', '24h', 86400]])
    if (pc[k] !== null && pc[k] !== undefined)
      events.push({ at: Date.now() / 1000 - secs, kind: 'price',
        title: `Price ${fmtPct(pc[k])} over last ${label}`,
        detail: 'DexScreener window change on deepest pool — window summary, not tick history.',
        url: d.url });
  (alerts || []).filter((a) => a.subject === mint).forEach((a) =>
    events.push({ at: a.at / 1000, kind: 'alert',
      title: `SOLWATCH alert (${a.severity}): ${a.title}`, detail: a.detail,
      url: a.evidenceUrl }));
  const s = (scans || {})[mint];
  if (s && s.at) events.push({ at: s.at / 1000, kind: 'scan',
    title: `Last SOLWATCH scan: risk ${s.risk ?? '—'}/100`,
    detail: `Top-10 ${s.top10 !== undefined ? s.top10.toFixed(1) + '%' : 'unknown'} · holders ${s.totalHolders ?? 'unknown'}.`,
    url: solscanToken(mint) });
  Object.values(scans || {}).forEach((scan) => {
    ((scan && scan.recentEvents) || []).forEach((e) => {
      if (!e || !e.at) return;
      const touchesMint = [...(e.tokenIn || []), ...(e.tokenOut || [])]
        .some((t) => t.mint === mint);
      if (!touchesMint) return;
      events.push({ at: e.at, kind: 'wallet',
        title: e.label || (e.kind === 'swap' ? 'Watched-wallet swap evidence'
          : 'Watched-wallet ' + (e.kind || 'activity')),
        detail: `Evidence grade: ${e.evidenceGrade || 'inferred'}` +
          (e.evidenceGrade === 'indexed-confirmed'
            ? ' — Helius indexer typed this transaction.'
            : ' — balance-delta inference, not indexer-confirmed.') +
          ' Stored from a wallet scan on this device.',
        url: e.signature ? solscanTx(e.signature) : null });
    });
  });
  (sigs || []).slice(0, 5).forEach((x) => { if (x.blockTime)
    events.push({ at: x.blockTime, kind: 'tx', title: 'Recent mint activity',
      detail: x.err ? 'Failed transaction touching mint.' : 'Successful transaction touching mint.',
      url: solscanTx(x.signature) }); });
  events.sort((a, b) => a.at - b.at);
  return { available: events.length > 0, events,
    verdict: events.length
      ? `${events.length} evidence point(s) in timestamp order. This is a reconstruction from pool/price-window/alert evidence — NOT a point-in-time backtest, so it does not claim SOLWATCH would have fired at each step.`
      : 'No timeline evidence available for this mint yet — scan it first.' };
}

/* #10 AI Analyst with receipts (rule-based): answers ONLY from evidence
   lines built from live scan data; every line carries a receipt link.
   Explicitly not an LLM and never free-form facts. */
function analystEvidence({ mint, symbol, risk, mintInfo, dex, rc, lock, insider, launchpad, scans }) {
  const lines = [];
  const add = (topic, claim, url) => lines.push({ topic, claim, url });
  if (risk) add('risk', `${symbol} observed-risk ${risk.total}/100 (${risk.category}, confidence ${risk.confidence}). Not a rug probability.`, solscanToken(mint));
  if (mintInfo) add('authority', `Mint authority ${mintInfo.mintAuthority ? 'NOT revoked (' + short(mintInfo.mintAuthority) + ')' : 'revoked'}; freeze authority ${mintInfo.freezeAuthority ? 'present (' + short(mintInfo.freezeAuthority) + ')' : 'revoked'}.`, solscanToken(mint));
  if (dex && dex.deepest) add('liquidity', `Deepest pool ${dex.deepest.dexId} liquidity ${dex.deepest.liquidity ? fmtUsd(dex.deepest.liquidity.usd) : 'unknown'}, price ${dex.deepest.priceUsd ? fmtUsd(Number(dex.deepest.priceUsd)) : 'unknown'}, 24h ${dex.deepest.priceChange ? fmtPct(dex.deepest.priceChange.h24) : 'unknown'}.`, dex.deepest.url);
  if (lock && lock.available) add('lock', lock.verdict, rugcheckUrl(mint));
  if (insider && insider.available) add('holders', insider.verdict, rugcheckUrl(mint));
  if (rc && rc.totalHolders) add('holders', `RugCheck counts ${rc.totalHolders.toLocaleString()} holders; creator ${rc.creator ? short(rc.creator) : 'unknown'}${rc.creatorBalance !== undefined ? ', creator balance ' + fmtNum(rc.creatorBalance) + ' (raw units as reported)' : ''}. Creator field is RugCheck attribution, not proven identity.`, rugcheckUrl(mint));
  if (rc && Array.isArray(rc.risks) && rc.risks.length)
    add('risk', 'RugCheck risks: ' + rc.risks.map((r) => `${r.name} (${r.level})`).join('; ') + '.', rugcheckUrl(mint));
  if (launchpad) add('launchpad', launchpad.verdict, rugcheckUrl(mint));
  const walletEvents = Object.values(scans || {})
    .flatMap((scan) => ((scan && scan.recentEvents) || []))
    .filter((e) => e && [...(e.tokenIn || []), ...(e.tokenOut || [])]
      .some((t) => t.mint === mint) && e.kind === 'swap');
  const confirmed = walletEvents.filter((e) =>
    e.evidenceGrade === 'indexed-confirmed');
  const inferred = walletEvents.filter((e) =>
    e.evidenceGrade !== 'indexed-confirmed');
  add('swap-evidence',
    walletEvents.length
      ? `Stored watched-wallet swap evidence for ${symbol}: ${confirmed.length} indexer-confirmed (Helius typed SWAP with wallet legs), ${inferred.length} inferred swap-like (balance deltas only). Confirmed and inferred are never merged into one claim; a transfer is not a sale in either grade.`
      : `No stored watched-wallet swap evidence for ${symbol} on this device yet. Grade rule: "Confirmed swap" requires the Helius indexer to type a transaction SWAP with the wallet's legs; balance-delta evidence alone stays "swap-like" (inferred), and a transfer is never a sale.`,
    confirmed.length && confirmed[0].signature
      ? solscanTx(confirmed[0].signature) : solscanToken(mint));
  return lines;
}
function analystAnswer(question, lines) {
  const q = String(question || '').toLowerCase();
  const topics = /swap|sold|sell|selling|confirmed|evidence grade|dump/.test(q)
      ? ['swap-evidence', 'authority', 'holders']
    : /lock|unlock|liquidity|pool/.test(q) ? ['lock', 'liquidity']
    : /holder|insider|bundle|whale|concentrat/.test(q) ? ['holders']
    : /dev|creator|authorit|mint|freeze/.test(q) ? ['authority', 'holders', 'swap-evidence']
    : /launch|graduat|pump|curve|migrat/.test(q) ? ['launchpad']
    : /risk|safe|danger|why/.test(q)
      ? ['risk', 'authority', 'liquidity', 'lock', 'holders']
      : null;
  if (!topics) {
    // Phase 6: unknown questions get an honest capability list, never a
    // generic risk dump dressed up as an answer. analystUnknownVerdict
    // is defined in the Phase 6 section below (function hoisting).
    return { lines: [], unknown: true, verdict: analystUnknownVerdict() };
  }
  const picked = (lines || []).filter((l) => topics.includes(l.topic));
  return { lines: picked,
    verdict: picked.length
      ? 'Answer built only from the receipt lines below (rule-based, not an LLM). Anything not in evidence is not claimed.'
      : 'No evidence line matches that question — SOLWATCH will not guess. Scan the token / re-run to gather evidence.' };
}

/* #12 Alert lead-time scoreboard (on-device): stored alerts vs later scan
   outcomes for the same mint. Outcome = risk/liquidity state at the next
   scan after the alert. Misses/false alarms stay visible; alerts with no
   later scan are "unresolved", never counted as wins. */
function alertScoreboard(alerts, scans) {
  const rows = (alerts || []).map((a) => {
    const s = a.subject ? (scans || {})[a.subject] : null;
    const later = s && s.at > a.at ? s : null;
    const judged = judgeAlertOutcome(a, later);
    return { ...a, outcome: judged.outcome, outcomeKind: judged.kind,
      leadHours: judged.leadHours, resolved: judged.kind !== 'unresolved' };
  });
  const caught = rows.filter((r) => r.outcomeKind === 'caught').length;
  const falseAlarms = rows.filter((r) => r.outcomeKind === 'false-alarm').length;
  const unresolved = rows.filter((r) => r.outcomeKind === 'unresolved').length;
  return { available: rows.length > 0, rows, total: rows.length,
    resolvedCount: caught + falseAlarms, caught, falseAlarms, unresolved,
    bySeverity: ['critical', 'warning', 'info'].map((sev) =>
      ({ sev, n: rows.filter((r) => r.severity === sev).length })),
    verdict: !rows.length
      ? 'No alerts stored on this device yet — scoreboard is honestly empty. Run scans; warnings and misses will both be recorded here.'
      : `${rows.length} alert(s) on this device: ${caught} caught (later danger/price/liquidity collapse confirmed), ${falseAlarms} possible false alarm(s) kept on the board, ${unresolved} unresolved (never counted as wins). Judged against later scans on this device only — not a public track record.` };
}

/* #6 upgrade: true holder-count delta between stored snapshots. */
function holderChurnDelta(prev, current) {
  if (!prev || prev.totalHolders === undefined || !current ||
      current.totalHolders === undefined)
    return { available: false,
      verdict: 'Holder snapshot comparison needs two scans with RugCheck holder counts — this scan becomes the baseline.' };
  const delta = current.totalHolders - prev.totalHolders;
  const hours = Math.max((current.at - prev.at) / 3600000, 0.01);
  return { available: true, delta, perHour: delta / hours, hours,
    verdict: `Holders ${prev.totalHolders.toLocaleString()} → ${current.totalHolders.toLocaleString()} (${delta >= 0 ? '+' : ''}${delta.toLocaleString()} over ${hours < 1 ? Math.round(hours * 60) + ' min' : hours.toFixed(1) + 'h'}). Real snapshot delta, not the activity proxy.` };
}


/* ================= Phase 5 (v1.9): evidence depth ======================
   Three upgrades, same honesty rules:
   1. Insider graph — visual node/edge view of data already fetched
      (RugCheck top holders + insider networks, creator field, creator
      candidates). Network shape is parsed defensively; an unrecognised
      shape is labelled UNKNOWN, never guessed. No bundler is named and
      co-membership is a pattern, not proof of identity or collusion.
   2. True holder-churn snapshots — per-mint top-holder snapshots kept
      on-device; entered/exited/changed vs the previous snapshot.
      "Entered/exited" means the top-holder list, not existence.
   3. Dump replay price context — GeckoTerminal public OHLCV (no key)
      for the deepest pool, aligned to evidence events using only
      candles at-or-before each event (no look-ahead). Unavailable or
      out-of-window price is UNKNOWN, never invented. Still a
      reconstruction, not a point-in-time backtest. */

const GRAPH_ADDR_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
function extractNetworkAddresses(entry, depth, out) {
  if (depth > 4 || out.size >= 60 || entry === null || entry === undefined) return out;
  if (typeof entry === 'string') {
    if (GRAPH_ADDR_RE.test(entry.trim())) out.add(entry.trim());
    return out;
  }
  if (Array.isArray(entry)) {
    entry.forEach((x) => extractNetworkAddresses(x, depth + 1, out));
    return out;
  }
  if (typeof entry === 'object') {
    const preferred = ['wallets', 'addresses', 'accounts', 'members', 'nodes',
      'owners', 'holders', 'insiders', 'edges', 'links', 'source', 'target',
      'from', 'to', 'owner', 'address', 'wallet'];
    let usedPreferred = false;
    for (const k of preferred) {
      if (entry[k] !== undefined) {
        usedPreferred = true;
        extractNetworkAddresses(entry[k], depth + 1, out);
      }
    }
    if (!usedPreferred) {
      for (const [k, v] of Object.entries(entry)) {
        if (/^(name|label|type|symbol|uri|url)$/i.test(k)) continue;
        extractNetworkAddresses(v, depth + 1, out);
      }
    }
  }
  return out;
}
/* RugCheck insiderNetworks shape is not documented and is null on many
   tokens (verified live on BONK, 23 Dec 2026). Parse what is recognisable;
   anything else is reported, not interpreted. */
function parseInsiderNetworks(rc) {
  if (!rc || rc.insiderNetworks === null || rc.insiderNetworks === undefined)
    return { state: 'none', networks: [] };
  const raw = rc.insiderNetworks;
  const entries = Array.isArray(raw) ? raw
    : (typeof raw === 'object' ? Object.values(raw) : null);
  if (!entries) return { state: 'unrecognised', networks: [] };
  if (!entries.length) return { state: 'none', networks: [] };
  const networks = entries
    .map((e) => [...extractNetworkAddresses(e, 0, new Set())])
    .filter((a) => a.length >= 2);
  return networks.length
    ? { state: 'parsed', networks }
    : { state: 'unrecognised', networks: [] };
}
function buildInsiderGraph({ mint, symbol, rc, creatorCandidates } = {}) {
  const nodes = new Map();
  const edges = [];
  const addNode = (address, kind, label, pct, insider) => {
    if (!address || typeof address !== 'string') return null;
    const existing = nodes.get(address);
    if (existing) {
      if (!existing.kinds.includes(kind)) existing.kinds.push(kind);
      if (pct !== null && pct !== undefined) existing.pct = pct;
      if (insider) existing.insider = true;
      return existing;
    }
    const node = { id: address, address, kind, kinds: [kind],
      label: label || short(address),
      pct: pct === undefined ? null : pct, insider: !!insider };
    nodes.set(address, node);
    return node;
  };
  addNode(mint, 'token', symbol || 'Token', null, false);
  const holders = rc && Array.isArray(rc.topHolders) ? rc.topHolders.slice(0, 12) : [];
  holders.forEach((h) => {
    const owner = h.owner || h.address;
    if (!owner || owner === mint) return;
    addNode(owner, 'holder', short(owner),
      typeof h.pct === 'number' ? h.pct : null, !!h.insider);
    edges.push({ from: owner, to: mint, kind: 'holds',
      label: typeof h.pct === 'number' ? `holds ${h.pct.toFixed(2)}%` : 'top holder' });
  });
  if (rc && rc.creator && rc.creator !== mint) {
    addNode(rc.creator, 'creator', short(rc.creator), null, false);
    edges.push({ from: rc.creator, to: mint, kind: 'creator',
      label: 'creator field (RugCheck attribution, not proven identity)' });
  }
  (creatorCandidates || []).slice(0, 5).forEach((c) => {
    if (!c || !c.address || c.address === mint) return;
    const isNew = !nodes.has(c.address);
    addNode(c.address, 'candidate', short(c.address), null, false);
    if (isNew) edges.push({ from: c.address, to: mint, kind: 'candidate',
      label: `creator candidate (${c.confidence || 'unrated'} confidence, not proof)` });
  });
  const parsed = parseInsiderNetworks(rc);
  let networkEdges = 0;
  parsed.networks.forEach((addrs) => {
    const present = addrs.filter((a) => a !== mint).slice(0, 10);
    present.forEach((a) => {
      if (nodes.size < 18) addNode(a, 'network', short(a), null, true);
    });
    for (let i = 0; i < present.length && networkEdges < 30; i++) {
      for (let j = i + 1; j < present.length && networkEdges < 30; j++) {
        if (nodes.has(present[i]) && nodes.has(present[j])) {
          edges.push({ from: present[i], to: present[j], kind: 'network',
            label: 'same RugCheck insider network — pattern, not proof of collusion' });
          networkEdges++;
        }
      }
    }
  });
  const nodeList = [...nodes.values()];
  const insiderCount = nodeList.filter((n) => n.insider).length;
  const available = nodeList.length > 1;
  const networkNote = parsed.state === 'parsed'
    ? `${parsed.networks.length} RugCheck insider network(s) parsed into ${networkEdges} co-membership edge(s).`
    : parsed.state === 'unrecognised'
      ? 'RugCheck returned insider-network data in a shape SOLWATCH does not recognise — network edges are UNKNOWN and not guessed; holder/creator nodes still shown.'
      : 'RugCheck reported no insider networks for this token — absence of a network is not proof of a fair launch.';
  return { available, mint, symbol: symbol || null, nodes: nodeList, edges,
    networkState: parsed.state, networkCount: parsed.networks.length,
    networkEdges, insiderCount,
    verdict: available
      ? `${nodeList.length} node(s), ${edges.length} edge(s) from RugCheck top holders, creator field and creator candidates. ${networkNote} Tap any wallet node to watch it or open its Solscan evidence. A graph flag is a pattern — no bundler is named and identity/collusion is not proven.`
      : 'Insider graph UNKNOWN — RugCheck top-holder/creator data unavailable for this mint, so no graph is drawn rather than an invented one.' };
}
function graphLayout(nodes) {
  const token = nodes.find((n) => n.kind === 'token');
  const ring = nodes.filter((n) => n !== token);
  const pos = new Map();
  if (token) pos.set(token.id, { x: 50, y: 50 });
  ring.forEach((n, i) => {
    const angle = (i / Math.max(ring.length, 1)) * Math.PI * 2 - Math.PI / 2;
    pos.set(n.id, { x: 50 + Math.cos(angle) * 39, y: 50 + Math.sin(angle) * 41 });
  });
  return pos;
}
const GRAPH_INSTANCES = {};
function insiderGraphHtml(graph, uid) {
  if (!graph || !graph.available)
    return `<div class="empty">${esc(graph ? graph.verdict : 'Insider graph UNKNOWN — no data.')}</div>`;
  GRAPH_INSTANCES[uid] = graph;
  const pos = graphLayout(graph.nodes);
  const lines = graph.edges.map((e) => {
    const a = pos.get(e.from), b = pos.get(e.to);
    if (!a || !b) return '';
    const stroke = e.kind === 'network' ? '#ff5c6c'
      : e.kind === 'creator' ? '#ffb454'
      : e.kind === 'candidate' ? '#4da3ff' : '#2a3d5f';
    const dash = e.kind === 'holds' ? '' : ' stroke-dasharray="2.5 2"';
    const width = e.kind === 'network' ? 0.55 : 0.35;
    return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${stroke}" stroke-width="${width}"${dash}><title>${esc(e.label)}</title></line>`;
  }).join('');
  const buttons = graph.nodes.map((n) => {
    const p = pos.get(n.id);
    const cls = 'graph-node kind-' + n.kind + (n.insider ? ' insider' : '');
    const sub = n.kind === 'token' ? 'token'
      : n.pct !== null ? n.pct.toFixed(2) + '%'
      : n.kinds.join(' + ');
    return `<button type="button" class="${cls}" style="left:${p.x.toFixed(1)}%;top:${p.y.toFixed(1)}%"
      data-graph-node="${esc(n.address)}" aria-label="${esc(n.kind)} ${esc(n.address)}${n.pct !== null ? ', holds ' + n.pct.toFixed(2) + ' percent' : ''}${n.insider ? ', insider-flagged' : ''}">
      <span class="graph-node-addr">${esc(n.kind === 'token' ? n.label : short(n.address))}</span>
      <span class="graph-node-sub">${esc(sub)}${n.insider && n.kind !== 'token' ? ' · insider-flagged' : ''}</span>
    </button>`;
  }).join('');
  return `<div class="insider-graph" id="graph-${esc(uid)}">
    <div class="graph-stage" role="group" aria-label="Insider graph — tap a wallet node for actions">
      <svg class="graph-edges" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>
      ${buttons}
    </div>
    <div class="graph-legend"><span class="gl holds">— holds</span>
      <span class="gl creator">- - creator field</span>
      <span class="gl candidate">- - creator candidate</span>
      <span class="gl network">- - same insider network</span></div>
    <div class="graph-detail" id="graph-detail-${esc(uid)}">
      <span class="hint">Tap a wallet node — watch it in Wallet watch or open its Solscan evidence.</span>
    </div>
    <p class="hint">${esc(graph.verdict)}</p>
  </div>`;
}
function bindInsiderGraph(root, uid, symbol) {
  const wrap = root && root.querySelector('#graph-' + uid);
  const graph = GRAPH_INSTANCES[uid];
  if (!wrap || !graph) return;
  const detail = wrap.querySelector('#graph-detail-' + uid);
  wrap.querySelectorAll('[data-graph-node]').forEach((btn) => {
    btn.addEventListener('click', () => {
      wrap.querySelectorAll('.graph-node.selected')
        .forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
      const node = graph.nodes.find((n) => n.address === btn.dataset.graphNode);
      if (!node || !detail) return;
      const rel = graph.edges.filter((e) => e.from === node.address || e.to === node.address)
        .map((e) => e.label);
      if (node.kind === 'token') {
        detail.innerHTML = `<strong>${esc(node.label)} token</strong>
          <span class="addr">${esc(node.address)}</span>
          <div class="actions"><a class="btn ghost" href="${esc(solscanToken(node.address))}" target="_blank" rel="noopener">Solscan token ↗</a></div>`;
        return;
      }
      detail.innerHTML = `<strong>${esc(node.kinds.join(' + '))}${node.insider ? ' · insider-flagged by RugCheck graph' : ''}</strong>
        <span class="addr">${esc(node.address)}</span>
        <span class="hint">${node.pct !== null ? 'Holds ' + node.pct.toFixed(3) + '% of supply (RugCheck top holders). ' : ''}${esc(rel.join(' · '))}. Pattern only — not proven identity or collusion.</span>
        <div class="actions">
          <button type="button" class="btn ghost" data-graph-watch="${esc(node.address)}">👁 Watch this wallet</button>
          <a class="btn ghost" href="${esc(solscanAccount(node.address))}" target="_blank" rel="noopener">Solscan evidence ↗</a>
        </div>`;
      const watchBtn = detail.querySelector('[data-graph-watch]');
      if (watchBtn) watchBtn.addEventListener('click', () => {
        const addr = watchBtn.dataset.graphWatch;
        const label = (symbol || 'Token') + ' graph wallet';
        const wi = document.querySelector('#walletInput');
        const wl = document.querySelector('#walletLabel');
        if (wi) wi.value = addr;
        if (wl) wl.value = label;
        showView('wallet');
        scanWallet(addr, label, '').catch(logAsyncError('wallet scan'));
      });
    });
  });
}
function bindWatchButtons(root, symbol) {
  if (!root) return;
  root.querySelectorAll('[data-watch-wallet]').forEach((b) => {
    if (b.dataset.watchBound) return;
    b.dataset.watchBound = '1';
    b.addEventListener('click', () => {
      const label = (symbol || 'Token') + ' ' + (b.dataset.watchLabel || 'holder');
      const wi = document.querySelector('#walletInput');
      const wl = document.querySelector('#walletLabel');
      if (wi) wi.value = b.dataset.watchWallet;
      if (wl) wl.value = label;
      showView('wallet');
      scanWallet(b.dataset.watchWallet, label, '').catch(logAsyncError('wallet scan'));
    });
  });
}

/* ---- #6 true holder-churn snapshots (on-device) ---- */
function holderSnapshotFromRc(rc, atMs) {
  if (!rc || !Array.isArray(rc.topHolders) || !rc.topHolders.length) return null;
  const byOwner = new Map();
  rc.topHolders.forEach((h) => {
    const owner = h.owner || h.address;
    if (!owner || typeof h.pct !== 'number' || !Number.isFinite(h.pct)) return;
    const prev = byOwner.get(owner);
    byOwner.set(owner, { owner, pct: (prev ? prev.pct : 0) + h.pct,
      insider: !!(prev && prev.insider) || !!h.insider });
  });
  const holders = [...byOwner.values()].sort((a, b) => b.pct - a.pct).slice(0, 20);
  if (!holders.length) return null;
  return { at: atMs || Date.now(),
    totalHolders: typeof rc.totalHolders === 'number' ? rc.totalHolders : null,
    holders };
}
function diffHolderSnapshots(prev, curr) {
  if (!curr) return { available: false, baseline: false, entered: [], exited: [],
    changed: [], verdict: 'Holder snapshot unavailable — RugCheck top-holder data missing, so churn is UNKNOWN, not estimated.' };
  if (!prev) return { available: false, baseline: true, entered: [], exited: [],
    changed: [], verdict: `Baseline top-holder snapshot saved (${curr.holders.length} holder(s)${curr.totalHolders !== null ? ', ' + curr.totalHolders.toLocaleString() + ' total holders' : ''}). True churn needs a later scan of this mint — re-scan later and entered/exited/share changes will be computed against this baseline.` };
  const prevMap = new Map(prev.holders.map((h) => [h.owner, h]));
  const currMap = new Map(curr.holders.map((h) => [h.owner, h]));
  const entered = curr.holders.filter((h) => !prevMap.has(h.owner));
  const exited = prev.holders.filter((h) => !currMap.has(h.owner));
  const changed = curr.holders
    .filter((h) => prevMap.has(h.owner))
    .map((h) => ({ owner: h.owner, from: prevMap.get(h.owner).pct, to: h.pct,
      delta: h.pct - prevMap.get(h.owner).pct, insider: h.insider }))
    .filter((c) => Math.abs(c.delta) > 0.001)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const unchanged = curr.holders.length - entered.length - changed.length;
  const hours = Math.max((curr.at - prev.at) / 3600000, 0);
  const span = hours < 1 ? Math.max(Math.round(hours * 60), 1) + ' min'
    : hours < 48 ? hours.toFixed(1) + 'h' : (hours / 24).toFixed(1) + 'd';
  return { available: true, baseline: false, entered, exited, changed,
    unchangedCount: Math.max(unchanged, 0), hours,
    verdict: `Top-holder list vs snapshot ${span} earlier: ${entered.length} entered, ${exited.length} left the top-${Math.max(prev.holders.length, curr.holders.length)} list, ${changed.length} share change(s) over 0.001pp. "Left the list" can mean still holding below the cutoff — it is not proof of a full exit or a sale.` };
}
const HolderSnapshots = {
  KEY: 'solwatch.holderSnapshots.v1',
  read() {
    try {
      if (typeof localStorage === 'undefined') return {};
      return JSON.parse(localStorage.getItem(this.KEY)) || {};
    } catch { return {}; }
  },
  write(data) {
    try {
      if (typeof localStorage !== 'undefined')
        localStorage.setItem(this.KEY, JSON.stringify(data));
    } catch { /* full/blocked — diff still shown for this scan */ }
  },
  record(mint, rc, nowMs) {
    const now = nowMs || Date.now();
    const curr = holderSnapshotFromRc(rc, now);
    if (!curr) return { prev: null, curr: null, diff: diffHolderSnapshots(null, null) };
    const all = this.read();
    const list = Array.isArray(all[mint]) ? all[mint] : [];
    const last = list[list.length - 1] || null;
    if (last && now - last.at < 5 * 60 * 1000) {
      const prev = list[list.length - 2] || null;
      return { prev, curr: last, diff: diffHolderSnapshots(prev, last), deduped: true };
    }
    list.push(curr);
    all[mint] = list.slice(-5);
    const mints = Object.keys(all);
    if (mints.length > 30) {
      mints.sort((a, b) => ((all[a][all[a].length - 1] || {}).at || 0) -
        ((all[b][all[b].length - 1] || {}).at || 0));
      mints.slice(0, mints.length - 30).forEach((m) => { delete all[m]; });
    }
    this.write(all);
    return { prev: last, curr, diff: diffHolderSnapshots(last, curr) };
  },
};
function holderSnapshotHtml(result) {
  if (!result || !result.curr)
    return `<div class="empty">${esc(result && result.diff ? result.diff.verdict : 'Holder snapshot unavailable.')}</div>`;
  const { prev, curr, diff } = result;
  const row = (h, note) => `<div class="watch-item"><div>
      <strong class="mono">${esc(short(h.owner))}</strong>${h.insider ? ' <span class="badge warning">insider-flagged</span>' : ''}<br>
      <small>${esc(note)}</small></div>
      <span><button type="button" class="btn ghost" data-watch-wallet="${esc(h.owner)}" data-watch-label="Top holder">👁 Watch</button>
      <a class="btn ghost" href="${esc(solscanAccount(h.owner))}" target="_blank" rel="noopener">Solscan ↗</a></span></div>`;
  let body = '';
  if (diff.available) {
    body =
      diff.entered.slice(0, 6).map((h) => row(h,
        `entered top list · now ${h.pct.toFixed(3)}% of supply`)).join('') +
      diff.exited.slice(0, 6).map((h) => row(h,
        `left top list · was ${h.pct.toFixed(3)}% (may still hold below cutoff — not proof of sale)`)).join('') +
      diff.changed.slice(0, 6).map((c) => row(c,
        `share ${c.from.toFixed(3)}% → ${c.to.toFixed(3)}% (${c.delta >= 0 ? '+' : ''}${c.delta.toFixed(3)}pp)`)).join('') +
      (!diff.entered.length && !diff.exited.length && !diff.changed.length
        ? '<div class="empty">No top-holder changes since the previous snapshot — same list, same shares within 0.001pp.</div>' : '');
  }
  return `<div class="holder-snapshots">
    <p class="hint"><strong>Top-holder snapshots (on-device):</strong>
    ${prev ? `previous ${esc(fmtDate(prev.at / 1000))} → current ${esc(fmtDate(curr.at / 1000))}` : `baseline saved ${esc(fmtDate(curr.at / 1000))}`}
    · top ${curr.holders.length} owner(s) tracked${curr.totalHolders !== null ? ' · ' + curr.totalHolders.toLocaleString() + ' total holders (RugCheck)' : ''}.
    ${esc(diff.verdict)}</p>${body}</div>`;
}

/* ---- #9 dump replay price context (GeckoTerminal public OHLCV) ---- */
function parseGeckoOhlcv(json) {
  const list = json && json.data && json.data.attributes &&
    Array.isArray(json.data.attributes.ohlcv_list)
    ? json.data.attributes.ohlcv_list : [];
  const byAt = new Map();
  list.forEach((row) => {
    if (!Array.isArray(row) || row.length < 6) return;
    const [at, open, high, low, close, volume] = row.map(Number);
    if (!Number.isFinite(at) || at <= 0 || !Number.isFinite(close) || close <= 0) return;
    byAt.set(at, { at, open, high, low, close,
      volume: Number.isFinite(volume) ? volume : null });
  });
  return [...byAt.values()].sort((a, b) => a.at - b.at);
}
function priceContextFromCandles(candles) {
  if (!candles || !candles.length) return { available: false,
    verdict: 'No GeckoTerminal candles returned for this pool — price context UNKNOWN, timeline kept without invented prices.' };
  const first = candles[0], last = candles[candles.length - 1];
  const changePct = candles.length > 1 && first.close > 0
    ? ((last.close - first.close) / first.close) * 100 : null;
  const high = Math.max(...candles.map((c) => c.high || c.close));
  const low = Math.min(...candles.map((c) => c.low || c.close));
  return { available: true, count: candles.length, firstAt: first.at,
    lastAt: last.at, firstClose: first.close, lastClose: last.close,
    changePct, high, low,
    verdict: `${candles.length} hourly GeckoTerminal candle(s) for the deepest pool, ${fmtDate(first.at)} → ${fmtDate(last.at)}: close ${fmtUsd(first.close)} → ${fmtUsd(last.close)}${changePct !== null ? ' (' + fmtPct(changePct) + ')' : ''}, range ${fmtUsd(low)}–${fmtUsd(high)}. Real pool candles, aligned to events with no look-ahead; still a reconstruction, not a point-in-time backtest.` };
}
/* Attach the latest candle close at-or-before each event. Events before
   the candle window (or >maxGap after the last candle) get priceClose
   null = UNKNOWN. Future candles are never used (no look-ahead). */
function alignEventsWithPrice(events, candles, maxGapSec) {
  const gap = maxGapSec || 7200;
  const sorted = (candles || []).slice().sort((a, b) => a.at - b.at);
  return (events || []).map((e) => {
    let best = null;
    for (const c of sorted) {
      if (c.at <= e.at) best = c; else break;
    }
    const usable = best && (e.at - best.at) <= gap;
    return { ...e, priceClose: usable ? best.close : null,
      priceAt: usable ? best.at : null };
  });
}
const geckoCache = new Map();
async function fetchGeckoOhlcv(poolAddress) {
  if (!poolAddress) return { available: false, candles: [],
    reason: 'no deepest pool address from DexScreener' };
  const hit = geckoCache.get(poolAddress);
  if (hit && Date.now() - hit.at < 300000) return hit.value;
  let value;
  try {
    const res = await fetch('https://api.geckoterminal.com/api/v2/networks/solana/pools/' +
      encodeURIComponent(poolAddress) + '/ohlcv/hour?aggregate=1&limit=48&currency=usd',
      { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      value = { available: false, candles: [],
        reason: 'GeckoTerminal HTTP ' + res.status + (res.status === 429 ? ' (rate-limited)' : '') };
    } else {
      const candles = parseGeckoOhlcv(await res.json());
      value = candles.length
        ? { available: true, candles, pool: poolAddress }
        : { available: false, candles: [], reason: 'GeckoTerminal returned no candles for this pool' };
    }
  } catch (e) {
    value = { available: false, candles: [],
      reason: 'GeckoTerminal unreachable (' + (e && e.message ? e.message : 'network error') + ')' };
  }
  geckoCache.set(poolAddress, { at: Date.now(), value });
  return value;
}
function dumpReplayPriceHtml(gecko, dex) {
  const pool = dex && dex.deepest ? dex.deepest : null;
  if (!gecko || !gecko.available) {
    return `<div class="empty">Price context unavailable — ${esc(gecko && gecko.reason ? gecko.reason : 'GeckoTerminal not queried')}.
      The evidence timeline below is kept as-is; no prices are invented to fill the gap.</div>`;
  }
  const ctx = priceContextFromCandles(gecko.candles);
  return `<div class="replay-price">
    ${cardsHtml([['Pool close (latest candle)', fmtUsd(ctx.lastClose), '', pool ? pool.dexId + ' deepest pool' : 'deepest pool'],
      ['Candle window change', ctx.changePct !== null ? fmtPct(ctx.changePct) : '—',
        ctx.changePct !== null && ctx.changePct < 0 ? 'bad' : 'good', ctx.count + ' hourly candles'],
      ['Window range', fmtUsd(ctx.low) + ' – ' + fmtUsd(ctx.high), '', 'low – high'],
      ['Price source', 'GeckoTerminal', '', 'public OHLCV · no key']])}
    <canvas id="replaySpark" class="replay-spark" aria-hidden="true"></canvas>
    <p class="hint">${esc(ctx.verdict)}${pool ? ` Pool <span class="mono">${esc(short(pool.pairAddress))}</span>.` : ''}
    Events outside the candle window show price UNKNOWN.</p>
  </div>`;
}


/* ================= Phase 6 (v2.0): live watch =======================
   1. Live Watch — while the app stays open, sequentially re-checks
      watchlist wallets (new signatures only, classified with the same
      evidence rules) and watchlist tokens (lightweight risk re-score).
      Events dedupe by signature; first check of a wallet baselines its
      existing activity so old transactions never alert. This is NOT a
      24/7 server: closing the tab stops it, hidden tabs pause cycles.
   2. Analyst deepening — compare / what-changed / insiders, still
      rule-based and receipt-linked, explicitly not an LLM.
   3. Shareable risk report card — canvas PNG + copy-text from the real
      scan numbers; missing fields read UNKNOWN.
   4. Common-funder check — bounded earliest-tx lookup for fresh top
      holders (max 4 owners, 1 tx fetch each); shared funder is a
      pattern, never proof of coordination. */

const LIVE_WATCH_DEFAULT_INTERVAL_MS = 120000;
const LIVE_WATCH_INTERVALS_MS = [60000, 120000, 300000];
const LIVE_WATCH_MAX_CLASSIFY_PER_WALLET = 4;
const LIVE_WATCH_SEEN_CAP = 500;

/* Scheduler decision (pure): one place decides run/wait/skip so the
   countdown UI and the engine can never disagree. */
function liveWatchDecision({ enabled, running, hidden, nowMs, nextRunAtMs } = {}) {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const next = Number.isFinite(nextRunAtMs) ? nextRunAtMs : 0;
  if (!enabled) return { action: 'off', msUntil: null };
  if (running) return { action: 'running', msUntil: null };
  if (now < next) return { action: 'wait', msUntil: next - now };
  if (hidden) return { action: 'skip-hidden', msUntil: 0 };
  return { action: 'run', msUntil: 0 };
}
function liveEventKey(address, signature, kind) {
  return String(address || '') + '|' + String(signature || '') + '|' + String(kind || '');
}
/* Dedupe events against previously seen event keys (pure). Returns the
   fresh events plus the next seen list, capped so storage stays bounded;
   oldest keys drop first. */
function dedupeLiveEvents(events, seenKeys, cap) {
  const limit = Number.isFinite(cap) && cap > 0 ? cap : LIVE_WATCH_SEEN_CAP;
  const seen = new Set(Array.isArray(seenKeys) ? seenKeys : []);
  const fresh = [];
  for (const e of events || []) {
    if (!e || !e.key || seen.has(e.key)) continue;
    seen.add(e.key);
    fresh.push(e);
  }
  let nextSeen = [...seen];
  if (nextSeen.length > limit) nextSeen = nextSeen.slice(nextSeen.length - limit);
  return { fresh, seen: nextSeen };
}
/* One classified wallet transaction -> a Live Watch alert event, or null
   when it is not alert-worthy. Sell-like, transfer-out and liquidity-ish
   removal only; buys/receives/burns stay in Wallet watch, not alerts.
   Transfer wording keeps the never-a-sale rule front and centre. */
function liveWalletEvent({ wallet, label, sig, cls } = {}) {
  if (!wallet || !sig || !sig.signature || !cls) return null;
  const name = label || short(wallet);
  const base = { key: liveEventKey(wallet, sig.signature, cls.kind + ':' + (cls.subtype || '')),
    subject: wallet, evidenceUrl: solscanTx(sig.signature),
    signature: sig.signature, at: sig.blockTime || null };
  if (cls.kind === 'swap' && cls.subtype !== 'buy') {
    const confirmed = cls.evidenceGrade === 'indexed-confirmed';
    return { ...base, severity: 'warning',
      title: confirmed
        ? `${name}: confirmed swap sell (Live Watch)`
        : `${name}: swap-like sell evidence (Live Watch)`,
      detail: `${cls.label}. ${cls.evidence} New transaction since the last Live Watch check — verify on Solscan before acting.` };
  }
  if (cls.kind === 'transfer') {
    return { ...base, severity: 'warning',
      title: `${name}: transfer out / distribution (Live Watch)`,
      detail: `${cls.label}. ${cls.evidence} A transfer is not a confirmed sale — it can be treasury, another wallet, liquidity or burn.` };
  }
  if (cls.kind === 'liquidity' && /remove/.test(cls.subtype || '')) {
    const confirmed = cls.evidenceGrade === 'indexed-confirmed';
    return { ...base, severity: 'warning',
      title: confirmed
        ? `${name}: liquidity removed, indexed (Live Watch)`
        : `${name}: liquidity-ish removal (Live Watch)`,
      detail: `${cls.label}. ${cls.evidence}` +
        (confirmed ? ' Indexer-confirmed pool-liquidity removal.'
          : ' Labelled liquidity-ish (inferred), not a confirmed pool withdrawal.') };
  }
  return null;
}
function liveRevivalEvent({ wallet, label, sig, gapDays } = {}) {
  if (!wallet || !sig || !sig.signature || !gapDays) return null;
  const name = label || short(wallet);
  return { key: liveEventKey(wallet, sig.signature, 'revival'),
    severity: 'critical', subject: wallet,
    evidenceUrl: solscanTx(sig.signature), signature: sig.signature,
    at: sig.blockTime || null,
    title: `${name}: dormant wallet just woke up (Live Watch)`,
    detail: `First activity after ~${gapDays} days of silence, ${sig.blockTime ? timeAgo(sig.blockTime) : 'just now'}. A quiet dev moving again can precede a relaunch or an exit — check the transaction evidence.` };
}
/* Token risk re-score -> alert only on a meaningful change: crossing
   into High (60+) or Critical (80+), or a jump of 15+ points. A first
   score with nothing to compare against baselines silently. */
function liveTokenRiskEvent({ mint, symbol, prevScore, currScore, category } = {}) {
  if (!mint || !Number.isFinite(currScore)) return null;
  const name = symbol || short(mint);
  if (!Number.isFinite(prevScore)) return null;
  const crossed = (prevScore < 60 && currScore >= 60) ||
    (prevScore < 80 && currScore >= 80);
  const jumped = currScore - prevScore >= 15;
  if (!crossed && !jumped) return null;
  return { key: liveEventKey(mint, 'risk-' + prevScore + '-to-' + currScore, 'token-risk'),
    severity: currScore >= 80 ? 'critical' : 'warning', subject: mint,
    evidenceUrl: solscanToken(mint), signature: null, at: null,
    title: `${name}: risk ${prevScore} → ${currScore}/100 (Live Watch)`,
    detail: `Lightweight Live Watch re-score moved ${name} from ${prevScore} to ${currScore}/100 (${category || 'observed'} risk). Observed-risk score, not a rug probability — run a full token scan for factor evidence.` };
}

/* ---- Analyst deepening (rule-based, receipt-linked, not an LLM) ---- */
const ANALYST_CAPABILITIES = [
  '“Why is this coin risky?” — risk factors with receipts',
  '“Compare <mintA> vs <mintB>” — side-by-side observed risk (or fill the compare box)',
  '“What changed?” — holder-snapshot diff + score/liquidity deltas vs your last scan',
  '“Who are the insiders / biggest holders?” — top holders, insider flags, graph summary',
  '“Lock / liquidity?”, “Dev / creator / authority?”, “Launchpad / graduation?”',
  '“Did the dev sell / is it a confirmed swap?” — indexer-confirmed vs inferred swap-like grades from stored wallet scans',
];
function extractAnalystAddresses(question) {
  const found = String(question || '').match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) || [];
  return [...new Set(found.filter((a) => isValidSolanaAddress(a)))];
}
function parseAnalystIntent(question, fallbackMint, compareMint) {
  const q = String(question || '').toLowerCase();
  const addrs = extractAnalystAddresses(question);
  const mint = addrs[0] || fallbackMint || null;
  if (/compare|versus|\bvs\b/.test(q)) {
    const a = addrs[0] || fallbackMint || null;
    const b = addrs[1] || compareMint || null;
    if (a && b && a !== b) return { type: 'compare', mintA: a, mintB: b };
    return { type: 'compare-incomplete', mintA: a, mintB: b };
  }
  if (/what changed|changed since|change since|since (my )?last|diff/.test(q))
    return { type: 'changed', mint };
  if (/insider|biggest holder|largest holder|top holder|who holds|whale/.test(q))
    return { type: 'insiders', mint };
  if (/lock|unlock|liquidity|pool|holder|concentrat|dev|creator|authorit|mint|freeze|launch|graduat|pump|curve|migrat|risk|safe|danger|why|swap|sold|sell|confirmed|dump/.test(q))
    return { type: 'topic', mint };
  return { type: 'unknown', mint };
}
function analystUnknownVerdict() {
  return 'I can only answer from SOLWATCH evidence, and that question does not match anything I can check — I will not guess. I can answer: ' +
    ANALYST_CAPABILITIES.join(' · ') + '. (Rule-based analyst, not an LLM.)';
}
/* Side-by-side compare model (pure). Inputs are per-token summaries;
   every missing value renders UNKNOWN, never a filled-in number. */
function buildCompareSummary(a, b) {
  const fmtScore = (t) => t && t.risk && Number.isFinite(t.risk.total)
    ? `${t.risk.total}/100 (${t.risk.category}, confidence ${t.risk.confidence})` : 'UNKNOWN';
  const fmtMaybe = (v, fmt) => Number.isFinite(v) ? fmt(v) : 'UNKNOWN';
  const factorRow = (name) => {
    const fa = a && a.risk ? (a.risk.factors || []).find((f) => f.name === name) : null;
    const fb = b && b.risk ? (b.risk.factors || []).find((f) => f.name === name) : null;
    return { label: name,
      a: fa ? `${fa.score}/${fa.max}` : 'UNKNOWN',
      b: fb ? `${fb.score}/${fb.max}` : 'UNKNOWN',
      evidence: [fa ? 'A: ' + fa.evidence : null, fb ? 'B: ' + fb.evidence : null]
        .filter(Boolean).join(' ') };
  };
  const rows = [
    { label: 'Observed risk', a: fmtScore(a), b: fmtScore(b),
      evidence: 'Transparent factor score — not a rug probability for either token.' },
    factorRow('Authority risk'),
    factorRow('Holder concentration'),
    factorRow('Liquidity depth'),
    factorRow('Sell pressure (24h)'),
    factorRow('Token age'),
    { label: 'Deepest-pool liquidity',
      a: fmtMaybe(a && a.liquidityUsd, (v) => fmtUsd(v)),
      b: fmtMaybe(b && b.liquidityUsd, (v) => fmtUsd(v)),
      evidence: 'DexScreener deepest Solana pool.' },
    { label: 'Top-10 concentration',
      a: fmtMaybe(a && a.top10, (v) => v.toFixed(2) + '%'),
      b: fmtMaybe(b && b.top10, (v) => v.toFixed(2) + '%'),
      evidence: 'Largest token accounts incl. pool vaults — an upper bound.' },
    { label: 'Insider-flagged share',
      a: fmtMaybe(a && a.insiderPct, (v) => v.toFixed(2) + '%'),
      b: fmtMaybe(b && b.insiderPct, (v) => v.toFixed(2) + '%'),
      evidence: 'RugCheck graph flags among top holders — pattern, not proof.' },
    { label: 'LP lock status',
      a: (a && a.lockStatus) || 'UNKNOWN', b: (b && b.lockStatus) || 'UNKNOWN',
      evidence: 'RugCheck locker records; UNKNOWN means no lock evidence found.' },
    { label: 'Total holders',
      a: fmtMaybe(a && a.totalHolders, (v) => v.toLocaleString()),
      b: fmtMaybe(b && b.totalHolders, (v) => v.toLocaleString()),
      evidence: 'RugCheck holder count.' },
  ];
  const sa = a && a.risk && Number.isFinite(a.risk.total) ? a.risk.total : null;
  const sb = b && b.risk && Number.isFinite(b.risk.total) ? b.risk.total : null;
  const nameA = (a && a.symbol) || 'Token A';
  const nameB = (b && b.symbol) || 'Token B';
  let verdict;
  if (sa === null || sb === null) {
    verdict = `Compare incomplete: observed risk is UNKNOWN for ${sa === null ? nameA : nameB} (mint data could not be read), so no lower-risk call is made. Rows below show what evidence exists; UNKNOWN is never filled in.`;
  } else if (sa === sb) {
    verdict = `${nameA} and ${nameB} score the same observed risk (${sa}/100). Read the factor rows — equal totals can hide very different risk shapes. Neither score is a rug probability or a safety guarantee.`;
  } else {
    const lower = sa < sb ? nameA : nameB;
    verdict = `${lower} shows lower observed risk (${Math.min(sa, sb)} vs ${Math.max(sa, sb)}/100) on today's evidence. Lower observed risk is not "safe" and neither score is a rug probability — check the factor rows and receipts before deciding.`;
  }
  return { rows, verdict, nameA, nameB };
}
/* What-changed model (pure): previous full-scan summary vs current
   values + holder-snapshot diff. Baseline honesty when there is no
   previous scan to compare against. */
function buildWhatChanged({ symbol, mint, prevScan, curr, snapshotDiff } = {}) {
  const name = symbol || 'This token';
  const lines = [];
  const add = (claim, url) => lines.push({ topic: 'changed', claim,
    url: url || (mint ? solscanToken(mint) : null) });
  const diff = snapshotDiff || null;
  if (diff && diff.available) {
    add(`Holder snapshots: ${diff.entered.length} entered the top list, ${diff.exited.length} left it, ${diff.changed.length} share change(s) over 0.001pp. ${diff.verdict}`,
      mint ? rugcheckUrl(mint) : null);
    diff.entered.slice(0, 3).forEach((h) =>
      add(`Entered top holders: ${short(h.owner)} now ${h.pct.toFixed(3)}%${h.insider ? ' (insider-flagged)' : ''}.`,
        solscanAccount(h.owner)));
    diff.exited.slice(0, 3).forEach((h) =>
      add(`Left top holders: ${short(h.owner)} was ${h.pct.toFixed(3)}% — may still hold below the cutoff; not proof of a sale.`,
        solscanAccount(h.owner)));
    diff.changed.slice(0, 3).forEach((c) =>
      add(`Share change: ${short(c.owner)} ${c.from.toFixed(3)}% → ${c.to.toFixed(3)}% (${c.delta >= 0 ? '+' : ''}${c.delta.toFixed(3)}pp).`,
        solscanAccount(c.owner)));
  } else if (diff && diff.baseline) {
    add(`Holder snapshot baseline saved just now for ${name}. True holder churn needs a later scan — ask "what changed" again after time has passed and entered/left/share changes will be computed against this baseline.`,
      mint ? rugcheckUrl(mint) : null);
  } else {
    add('Holder-snapshot change is UNKNOWN — RugCheck top-holder data was unavailable, so no churn is claimed.',
      mint ? rugcheckUrl(mint) : null);
  }
  if (!prevScan || prevScan.risk === undefined) {
    add(`No previous full SOLWATCH scan of ${name} on this device, so score/liquidity deltas have no baseline yet. This check becomes the comparison point only after a full token scan saves one.`);
    return { baseline: true, lines,
      verdict: `What changed for ${name}: baseline state — no previous full scan on this device to diff against. Nothing is invented to fill the gap. (Rule-based, receipt-linked, not an LLM.)` };
  }
  const when = prevScan.at ? timeAgo(prevScan.at / 1000) : 'previous scan';
  if (curr && Number.isFinite(curr.risk)) {
    const delta = curr.risk - prevScan.risk;
    add(`Observed risk ${prevScan.risk} → ${curr.risk}/100 (${delta > 0 ? '+' : ''}${delta}) since your scan ${when}. Not a rug probability.`);
  } else {
    add('Current observed risk is UNKNOWN (mint data unreadable), so no score delta is claimed.');
  }
  if (curr && Number.isFinite(curr.top10) && Number.isFinite(prevScan.top10))
    add(`Top-10 concentration ${prevScan.top10.toFixed(2)}% → ${curr.top10.toFixed(2)}% (incl. pool vaults, upper bound).`);
  if (curr && Number.isFinite(curr.liquidityUsd) && Number.isFinite(prevScan.liquidityUsd))
    add(`Deepest-pool liquidity ${fmtUsd(prevScan.liquidityUsd)} → ${fmtUsd(curr.liquidityUsd)} (DexScreener).`);
  if (curr && Number.isFinite(curr.totalHolders) && Number.isFinite(prevScan.totalHolders))
    add(`Holder count ${prevScan.totalHolders.toLocaleString()} → ${curr.totalHolders.toLocaleString()} (RugCheck).`,
      mint ? rugcheckUrl(mint) : null);
  if (curr && Number.isFinite(curr.insiderPct) && Number.isFinite(prevScan.insiderPct))
    add(`Insider-flagged share ${prevScan.insiderPct.toFixed(2)}% → ${curr.insiderPct.toFixed(2)}% (RugCheck graph pattern, not proof).`,
      mint ? rugcheckUrl(mint) : null);
  return { baseline: false, lines,
    verdict: `What changed for ${name} since your scan ${when} — only measured deltas below, each with a receipt. (Rule-based, not an LLM.)` };
}
/* Insiders / biggest-holders answer model (pure). */
function buildInsiderAnswer({ mint, symbol, rc, graph } = {}) {
  const name = symbol || 'This token';
  const lines = [];
  const add = (claim, url) => lines.push({ topic: 'holders', claim,
    url: url || (mint ? rugcheckUrl(mint) : null) });
  const holders = rc && Array.isArray(rc.topHolders) ? rc.topHolders : null;
  if (!holders || !holders.length) {
    add(`Biggest holders for ${name} are UNKNOWN — RugCheck top-holder data was unavailable, so no holder list is invented.`);
    return { available: false, lines,
      verdict: `Insiders for ${name}: UNKNOWN from available evidence. Absence of data is not proof of a fair launch. (Rule-based, not an LLM.)` };
  }
  const insiders = holders.filter((h) => h.insider);
  const insiderPct = insiders.reduce((sum, h) => sum + (h.pct || 0), 0);
  add(insiders.length
    ? `${insiders.length} of the top ${holders.length} holders are insider-flagged by RugCheck's graph, holding ${insiderPct.toFixed(2)}% combined. A graph flag is a pattern, not proof of coordination or identity.`
    : `No insider flags among RugCheck's top ${holders.length} holders for ${name}. Absence of a flag is not proof of a fair launch.`);
  holders.slice(0, 5).forEach((h, i) => {
    const owner = h.owner || h.address;
    add(`#${i + 1} holder ${owner ? short(owner) : 'unknown owner'} — ${typeof h.pct === 'number' ? h.pct.toFixed(3) + '% of supply' : 'share UNKNOWN'}${h.insider ? ' · insider-flagged' : ''}. Top-holder accounts can include pool vaults/program accounts.`,
      owner ? solscanAccount(owner) : (mint ? rugcheckUrl(mint) : null));
  });
  if (rc.creator) add(`RugCheck creator field: ${short(rc.creator)} — attribution from RugCheck, not proven human identity.`,
    solscanAccount(rc.creator));
  if (graph) add(`Insider graph: ${graph.verdict}`, mint ? rugcheckUrl(mint) : null);
  return { available: true, lines, insiderCount: insiders.length, insiderPct,
    verdict: `Biggest holders / insiders for ${name}, from RugCheck top-holder evidence only. Watch any wallet from the graph below to track its moves. (Rule-based, not an LLM.)` };
}

/* ---- Shareable risk report card model (pure) ---- */
function reportCardModel(report, nowMs) {
  const r = report || {};
  const risk = r.risk || null;
  const conc = risk && Array.isArray(risk.factors)
    ? risk.factors.find((f) => f.name === 'Holder concentration') : null;
  const liq = r.dex && r.dex.deepest && r.dex.deepest.liquidity
    ? r.dex.deepest.liquidity.usd : null;
  const price = r.dex && r.dex.deepest && r.dex.deepest.priceUsd
    ? Number(r.dex.deepest.priceUsd) : null;
  const factors = risk && Array.isArray(risk.factors)
    ? risk.factors.slice()
      .sort((x, y) => (y.score / Math.max(y.max, 1)) - (x.score / Math.max(x.max, 1)))
      .slice(0, 3)
      .map((f) => ({ name: f.name, score: f.score, max: f.max, evidence: f.evidence }))
    : [];
  const scanned = r.scannedAt ? new Date(r.scannedAt) : null;
  const when = scanned && Number.isFinite(scanned.getTime()) ? scanned
    : new Date(Number.isFinite(nowMs) ? nowMs : Date.now());
  return {
    brand: 'SOLWATCH',
    name: r.name || 'Unknown token',
    symbol: r.symbol || 'UNKNOWN',
    mint: r.mint || 'UNKNOWN',
    score: risk && Number.isFinite(risk.total) ? risk.total : null,
    scoreLabel: risk && Number.isFinite(risk.total) ? risk.total + '/100' : 'UNKNOWN',
    category: risk && risk.category ? risk.category : 'UNKNOWN',
    confidence: risk && risk.confidence ? risk.confidence : 'UNKNOWN',
    liquidityLabel: Number.isFinite(liq) ? fmtUsd(liq) : 'UNKNOWN',
    priceLabel: Number.isFinite(price) ? fmtUsd(price) : 'UNKNOWN',
    top10Label: conc && Number.isFinite(conc.top10) ? conc.top10.toFixed(2) + '%' : 'UNKNOWN',
    top1Label: conc && Number.isFinite(conc.top1) ? conc.top1.toFixed(2) + '%' : 'UNKNOWN',
    totalHoldersLabel: r.rugcheck && Number.isFinite(r.rugcheck.totalHolders)
      ? r.rugcheck.totalHolders.toLocaleString() : 'UNKNOWN',
    lockStatus: (r.lock && r.lock.lockStatus) || 'UNKNOWN',
    insiderLabel: r.insider && r.insider.available && Number.isFinite(r.insider.insiderPct)
      ? r.insider.insiderPct.toFixed(2) + '% insider-flagged' : 'UNKNOWN',
    mintAuthorityLabel: r.mintInfo
      ? (r.mintInfo.mintAuthority ? 'NOT revoked' : 'Revoked') : 'UNKNOWN',
    freezeAuthorityLabel: r.mintInfo
      ? (r.mintInfo.freezeAuthority ? 'Present' : 'Revoked') : 'UNKNOWN',
    factors,
    dateLabel: when.toLocaleString('en-GB',
      { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
    disclaimer: 'Evidence summary from live on-chain data — not financial advice. ' +
      'Risk score is observed risk, not a rug probability. A transfer is not a sale. ' +
      'UNKNOWN means the data was unavailable, never estimated.',
    evidenceUrl: r.mint ? solscanToken(r.mint) : null,
  };
}
function reportCardText(model) {
  const m = model || reportCardModel(null);
  const factorLines = m.factors.length
    ? m.factors.map((f) => `- ${f.name}: ${f.score}/${f.max} — ${f.evidence}`).join('\n')
    : '- Risk factors: UNKNOWN (no completed scan data)';
  return [
    `SOLWATCH risk report — ${m.name} (${m.symbol})`,
    `Mint: ${m.mint}`,
    `Observed risk: ${m.scoreLabel} · ${m.category} · confidence ${m.confidence}`,
    `Liquidity (deepest pool): ${m.liquidityLabel} · Price: ${m.priceLabel} · LP lock: ${m.lockStatus}`,
    `Top-10 concentration: ${m.top10Label} (top account ${m.top1Label}, incl. pool vaults)`,
    `Holders: ${m.totalHoldersLabel} · Insiders: ${m.insiderLabel}`,
    `Mint authority: ${m.mintAuthorityLabel} · Freeze authority: ${m.freezeAuthorityLabel}`,
    'Top risk factors:',
    factorLines,
    `Scanned: ${m.dateLabel}`,
    m.disclaimer,
    m.evidenceUrl ? `Evidence: ${m.evidenceUrl}` : 'Evidence: UNKNOWN',
  ].join('\n');
}

/* ---- Common-funder check for fresh holders (bounded) ---- */
/* Funder candidate from a wallet's earliest reached parsed tx (pure).
   Strongest: a System transfer INTO the wallet (source = funder).
   Next: createAccount funding it. Weakest: the fee payer, labelled as
   such — a fee payer can be a launchpad/exchange, so grouping on it is
   a pattern to investigate, never proof of one operator. */
function funderCandidateFromTx(tx, wallet) {
  if (!tx || !wallet) return { funder: null, evidence: 'Earliest transaction unavailable — funder UNKNOWN.' };
  for (const ix of parsedInstructions(tx)) {
    const info = ix.parsed && ix.parsed.info;
    const type = ix.parsed && ix.parsed.type;
    if (!info || !type) continue;
    if (type === 'transfer' && info.destination === wallet &&
        info.source && info.source !== wallet) {
      const sol = Number.isFinite(info.lamports) ? info.lamports / 1e9 : null;
      return { funder: info.source, kind: 'sol-transfer',
        evidence: `Earliest reached tx contains a SOL transfer into this wallet from ${short(info.source)}${sol !== null ? ' (' + Number(sol.toFixed(6)) + ' SOL)' : ''} — funder candidate.` };
    }
    if (type === 'createAccount' && info.newAccount === wallet &&
        info.source && info.source !== wallet) {
      return { funder: info.source, kind: 'account-creator',
        evidence: `Earliest reached tx creates/funds this account from ${short(info.source)} — funder candidate.` };
    }
  }
  const actors = extractTxActors(tx, null);
  if (actors.feePayer && actors.feePayer !== wallet) {
    return { funder: actors.feePayer, kind: 'fee-payer',
      evidence: `No direct SOL transfer into the wallet in its earliest reached tx; fee payer was ${short(actors.feePayer)} — weakest funder candidate (could be launchpad/exchange/relayer).` };
  }
  return { funder: null, kind: null,
    evidence: 'Earliest reached tx shows no external funder candidate (wallet paid its own fee / no inbound transfer parsed) — funder UNKNOWN.' };
}
function groupCommonFunders(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const byFunder = new Map();
  list.forEach((r) => {
    if (!r || !r.owner || !r.funder) return;
    if (!byFunder.has(r.funder)) byFunder.set(r.funder, []);
    byFunder.get(r.funder).push(r);
  });
  const groups = [...byFunder.entries()]
    .filter(([, members]) => members.length >= 2)
    .map(([funder, members]) => ({ funder, members,
      owners: members.map((m) => m.owner),
      combinedPct: members.reduce((sum, m) => sum + (Number.isFinite(m.pct) ? m.pct : 0), 0),
      kinds: [...new Set(members.map((m) => m.kind || 'unknown'))] }))
    .sort((x, y) => y.combinedPct - x.combinedPct);
  const checked = list.length;
  const unknown = list.filter((r) => !r.funder).length;
  return { available: checked > 0, checked, unknown, groups,
    bounds: 'Bounds: fresh top holders only, max 4 owners, 1 earliest-transaction fetch each, sequential, 1h cache (age paging already bounded to the top-6 sample, max 2×1000 signatures per owner).',
    verdict: !checked
      ? 'Common-funder check not run — no fresh top holders to check.'
      : groups.length
        ? `${groups.length} shared-funder group(s) among ${checked} fresh holder(s) checked: ${groups.map((g) => `${g.members.length} fresh wallets (${g.combinedPct.toFixed(2)}% combined) share funder candidate ${short(g.funder)}`).join('; ')}. Shared funding is a pattern to investigate — exchanges, launchpads and relayers also fund many wallets, so this is not proof of one operator or coordination.${unknown ? ' ' + unknown + ' funder(s) UNKNOWN.' : ''}`
        : `No shared funder candidate among ${checked} fresh holder(s) checked${unknown ? ' (' + unknown + ' UNKNOWN)' : ''}. That does not rule out coordination funded through separate wallets.` };
}
async function fetchCommonFunders(fresh) {
  const freshRows = fresh && Array.isArray(fresh.rows)
    ? fresh.rows.filter((r) => r.fresh && r.owner).slice(0, 4) : [];
  if (!freshRows.length) return groupCommonFunders([]);
  const rows = [];
  for (const r of freshRows) {
    let candidate = { funder: null, kind: null,
      evidence: 'Earliest signature unreachable within bounds — funder UNKNOWN.' };
    let signature = r.earliestSignature || null;
    if (signature) {
      try {
        const tx = await rpc('getTransaction', [signature,
          { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }],
          { cacheMs: 3600000 });
        candidate = funderCandidateFromTx(tx, r.owner);
      } catch {
        candidate = { funder: null, kind: null,
          evidence: 'Earliest transaction fetch failed (RPC limit) — funder UNKNOWN, not estimated.' };
      }
    }
    rows.push({ owner: r.owner, pct: r.pct, funder: candidate.funder,
      kind: candidate.kind, evidence: candidate.evidence, signature });
  }
  return { ...groupCommonFunders(rows), rows };
}
function commonFunderHtml(funder) {
  if (!funder || !funder.checked) return '';
  const groupHtml = funder.groups.map((g) => `<div class="alert warning">
      <span class="badge warning">SHARED FUNDER?</span>
      <strong>${g.members.length} fresh holders · ${g.combinedPct.toFixed(2)}% combined</strong>
      <span>Funder candidate <a class="mono" href="${esc(solscanAccount(g.funder))}" target="_blank" rel="noopener">${esc(short(g.funder))} ↗</a>
      (${g.kinds.map(esc).join(', ')} evidence). Members: ${g.owners.map((o) =>
        `<a class="mono" href="${esc(solscanAccount(o))}" target="_blank" rel="noopener">${esc(short(o))} ↗</a>`).join(' · ')}.
      Pattern only — not proof of one operator.</span></div>`).join('');
  const rowHtml = (funder.rows || []).map((r) => `<div class="watch-item"><div>
      <strong class="mono">${esc(short(r.owner))}</strong>
      <small>${Number.isFinite(r.pct) ? r.pct.toFixed(3) + '% · ' : ''}${esc(r.evidence)}</small></div>
      <span>${r.signature ? `<a class="btn ghost" href="${esc(solscanTx(r.signature))}" target="_blank" rel="noopener">Earliest tx ↗</a>` : ''}
      <button type="button" class="btn ghost" data-watch-wallet="${esc(r.owner)}" data-watch-label="Fresh holder">👁 Watch</button></span></div>`).join('');
  return `<h4>Common-funder check <span class="muted">(Phase 6, bounded — pattern, not proof)</span></h4>
    <p class="hint">${esc(funder.verdict)} ${esc(funder.bounds)}</p>${groupHtml}${rowHtml}`;
}

/* ---- Live Watch runtime ---- */
const LiveWatch = {
  KEY: 'solwatch.liveWatch.v1',
  timer: null,
  running: false,
  nextRunAt: 0,
  lastSummary: '',
  lastError: '',
  read() {
    const fallback = { enabled: false, intervalMs: LIVE_WATCH_DEFAULT_INTERVAL_MS,
      seen: [], seenEvents: [], baselineWallets: [], tokenRisk: {}, lastCheckAt: null };
    try {
      if (typeof localStorage === 'undefined') return fallback;
      const saved = JSON.parse(localStorage.getItem(this.KEY)) || {};
      return { ...fallback, ...saved,
        intervalMs: LIVE_WATCH_INTERVALS_MS.includes(saved.intervalMs)
          ? saved.intervalMs : LIVE_WATCH_DEFAULT_INTERVAL_MS,
        seen: Array.isArray(saved.seen) ? saved.seen : [],
        seenEvents: Array.isArray(saved.seenEvents) ? saved.seenEvents : [],
        baselineWallets: Array.isArray(saved.baselineWallets) ? saved.baselineWallets : [],
        tokenRisk: saved.tokenRisk && typeof saved.tokenRisk === 'object' ? saved.tokenRisk : {} };
    } catch { return fallback; }
  },
  write(state) {
    try {
      if (typeof localStorage !== 'undefined')
        localStorage.setItem(this.KEY, JSON.stringify(state));
    } catch { /* full/blocked — Live Watch still runs this session */ }
  },
  notificationLabel() {
    if (typeof Notification === 'undefined') return 'browser notifications unavailable here';
    if (Notification.permission === 'granted') return 'browser notifications on';
    if (Notification.permission === 'denied') return 'browser notifications blocked (alerts feed still works)';
    return 'browser notifications not asked yet (asked only when you turn Live Watch on)';
  },
  render() {
    if (typeof document === 'undefined') return;
    const state = this.read();
    const items = typeof Watchlist !== 'undefined' ? Watchlist.read() : [];
    const wallets = items.filter((x) => x.kind === 'wallet').length;
    const tokens = items.filter((x) => x.kind === 'token').length;
    const toggle = document.querySelector('#liveWatchToggle');
    if (toggle) {
      toggle.textContent = state.enabled ? '⏸ Turn Live Watch off' : '▶ Turn Live Watch on';
      toggle.setAttribute('aria-pressed', state.enabled ? 'true' : 'false');
      toggle.classList.toggle('primary', !state.enabled);
    }
    const select = document.querySelector('#liveWatchInterval');
    if (select && Number(select.value) !== state.intervalMs)
      select.value = String(state.intervalMs);
    const nowBtn = document.querySelector('#liveWatchNow');
    if (nowBtn) nowBtn.disabled = this.running;
    const decision = liveWatchDecision({ enabled: state.enabled,
      running: this.running,
      hidden: typeof document !== 'undefined' && document.hidden,
      nowMs: Date.now(), nextRunAtMs: this.nextRunAt });
    let status;
    if (this.running) status = 'Checking now — sequential re-scan in progress…';
    else if (!state.enabled) status = 'Off. Turn it on and SOLWATCH re-checks your watchlist while this app stays open.';
    else if (decision.action === 'skip-hidden')
      status = 'Paused — tab hidden, cycle skipped. It resumes on the next interval after you return.';
    else if (decision.msUntil !== null)
      status = `On — next check in ${Math.max(1, Math.ceil(decision.msUntil / 1000))}s.`;
    else status = 'On — check due now.';
    const last = state.lastCheckAt
      ? ` Last check ${new Date(state.lastCheckAt).toLocaleTimeString('en-GB')}.` : ' No check yet this session.';
    const html = `<strong>${esc(status)}</strong> Watching ${wallets} wallet(s) + ${tokens} token(s) every ${Math.round(state.intervalMs / 1000)}s, sequentially.${esc(last)} ` +
      `${esc(this.notificationLabel())}. <strong>Live while this app stays open — not a 24/7 server.</strong>` +
      (this.lastSummary ? `<br>${esc(this.lastSummary)}` : '') +
      (this.lastError ? `<br><span class="bad">Last cycle errors: ${esc(this.lastError)}</span>` : '');
    ['#liveWatchStatus', '#liveWatchStatusAlerts'].forEach((sel) => {
      const el = document.querySelector(sel);
      if (el) el.innerHTML = html;
    });
  },
  notify(event) {
    try {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const n = new Notification('SOLWATCH: ' + event.title,
        { body: event.detail.slice(0, 180), tag: event.key });
      n.onclick = () => { window.focus(); showView('alerts'); n.close(); };
    } catch { /* notification is best-effort; alerts feed already has it */ }
  },
  async checkWallet(item, state, events, prefetched) {
    const wallet = item.address;
    const label = item.label || short(wallet);
    const sigs = prefetched && prefetched.sigs !== undefined
      ? prefetched.sigs
      : await rpc('getSignaturesForAddress', [wallet, { limit: 8 }],
        { cacheMs: 0 });
    const list = Array.isArray(sigs) ? sigs : [];
    if (!state.baselineWallets.includes(wallet)) {
      list.forEach((s) => {
        const key = liveEventKey(wallet, s.signature, 'seen');
        if (!state.seen.includes(key)) state.seen.push(key);
      });
      state.baselineWallets.push(wallet);
      return { baselined: true, examined: 0, skipped: 0 };
    }
    const freshSigs = list.filter((s) =>
      !state.seen.includes(liveEventKey(wallet, s.signature, 'seen')));
    const toClassify = freshSigs.slice(0, LIVE_WATCH_MAX_CLASSIFY_PER_WALLET);
    const act = activityScore(list);
    if (act.revivalGapDays && list.length &&
        freshSigs.some((s) => s.signature === list[0].signature)) {
      const revival = liveRevivalEvent({ wallet, label, sig: list[0],
        gapDays: act.revivalGapDays });
      if (revival) events.push(revival);
    }
    const enhancedBySig = prefetched && prefetched.enhancedBySig;
    for (const sig of toClassify.slice().reverse()) {
      let cls = enhancedBySig && enhancedBySig.has(sig.signature)
        ? classifyEnhancedTx(enhancedBySig.get(sig.signature), wallet) : null;
      if (!cls) {
        cls = { kind: 'unknown', label: 'Not classified',
          evidenceGrade: 'unknown',
          evidence: 'Parsed transaction unavailable (RPC limit).' };
        try {
          const tx = await rpc('getTransaction', [sig.signature,
            { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }],
            { cacheMs: 3600000 });
          cls = classifyTx(tx, wallet);
        } catch { /* honest unknown; signature still marked seen below */ }
      }
      const event = liveWalletEvent({ wallet, label, sig, cls });
      if (event) events.push(event);
    }
    freshSigs.forEach((s) => state.seen.push(liveEventKey(wallet, s.signature, 'seen')));
    return { baselined: false, examined: toClassify.length,
      skipped: Math.max(0, freshSigs.length - toClassify.length) };
  },
  async checkToken(item, state, events) {
    const mint = item.address;
    const [account, dex] = await Promise.all([
      rpc('getAccountInfo', [mint, { encoding: 'jsonParsed' }], { cacheMs: 0 })
        .catch(() => null),
      fetchDexScreener(mint),
    ]);
    const parsed = account && account.value && account.value.data &&
      account.value.data.parsed;
    const mintInfo = parsed && parsed.type === 'mint' ? parsed.info : null;
    if (!mintInfo) throw new Error('mint account unreadable');
    const supplyUi = Number(mintInfo.supply) / Math.pow(10, mintInfo.decimals);
    let holders = null;
    try {
      holders = (await rpc('getTokenLargestAccounts', [mint], { cacheMs: 0 })).value;
    } catch { holders = null; }
    const risk = computeTokenRisk({ mintInfo, holders, supplyUi, dex });
    const symbol = dex ? dex.deepest.baseToken.symbol : (item.label || short(mint));
    const prevScan = MemoryStore.previousScan(mint);
    const prevScore = Number.isFinite(state.tokenRisk[mint])
      ? state.tokenRisk[mint]
      : (prevScan && Number.isFinite(prevScan.risk) ? prevScan.risk : null);
    const event = liveTokenRiskEvent({ mint, symbol, prevScore,
      currScore: risk.total, category: risk.category });
    if (event) {
      // Phase 7 scoreboard: record market state at alert time so the
      // outcome can be judged against later scans honestly.
      event.priceUsd = dex && dex.deepest.priceUsd !== null &&
        dex.deepest.priceUsd !== undefined &&
        Number.isFinite(Number(dex.deepest.priceUsd))
        ? Number(dex.deepest.priceUsd) : null;
      event.riskScore = risk.total;
      event.liquidityUsd = dex && dex.deepest.liquidity &&
        Number.isFinite(Number(dex.deepest.liquidity.usd))
        ? Number(dex.deepest.liquidity.usd) : null;
      events.push(event);
    }
    state.tokenRisk[mint] = risk.total;
    return { risk: risk.total, baselined: prevScore === null };
  },
  async runCycle(reason) {
    if (this.running) return;
    const state = this.read();
    this.running = true;
    this.nextRunAt = Date.now() + state.intervalMs;
    this.render();
    const items = Watchlist.read();
    const wallets = items.filter((x) => x.kind === 'wallet');
    const tokens = items.filter((x) => x.kind === 'token');
    const events = [];
    const errors = [];
    let baselined = 0, examined = 0, skipped = 0;
    try {
      // Phase 9 credit discipline: Enhanced costs 100 credits per
      // REQUEST, so collect every wallet's fresh signatures first and
      // parse them in ONE batch (max 10) per cycle. Signatures beyond
      // the batch, or an unavailable indexer, fall back to inferred
      // balance-delta labels — never claimed confirmed.
      const prefetched = new Map();
      const enhancedWanted = [];
      for (const item of wallets) {
        try {
          const sigs = await rpc('getSignaturesForAddress',
            [item.address, { limit: 8 }], { cacheMs: 0 });
          const list = Array.isArray(sigs) ? sigs : [];
          prefetched.set(item.address, { sigs: list });
          if (state.baselineWallets.includes(item.address)) {
            list.filter((sg) => !state.seen.includes(
              liveEventKey(item.address, sg.signature, 'seen')))
              .slice(0, LIVE_WATCH_MAX_CLASSIFY_PER_WALLET)
              .forEach((sg) => {
                if (enhancedWanted.length < ENHANCED_TX_BATCH_CAP &&
                    !enhancedWanted.includes(sg.signature))
                  enhancedWanted.push(sg.signature);
              });
          }
        } catch (e) {
          prefetched.set(item.address, { error: e });
        }
        await sleep(250);
      }
      let enhancedBySig = new Map();
      if (enhancedWanted.length) {
        const enhanced = await fetchEnhancedTransactions(enhancedWanted);
        enhancedBySig = enhanced.bySignature;
      }
      prefetched.forEach((entry) => { entry.enhancedBySig = enhancedBySig; });
      for (const item of [...wallets, ...tokens]) {
        try {
          const pre = item.kind === 'wallet' ? prefetched.get(item.address) : null;
          if (pre && pre.error) throw pre.error;
          const result = item.kind === 'wallet'
            ? await this.checkWallet(item, state, events, pre)
            : await this.checkToken(item, state, events);
          if (result.baselined) baselined++;
          examined += result.examined || 0;
          skipped += result.skipped || 0;
        } catch (e) {
          errors.push(`${item.label || short(item.address)}: ${e && e.message ? e.message : 'check failed'}`);
        }
        await sleep(250); // rate-limit aware: sequential + small gap
      }
      const deduped = dedupeLiveEvents(events, state.seenEvents);
      state.seenEvents = deduped.seen;
      deduped.fresh.forEach((event, i) => {
        Alerts.push(event.severity, event.title, event.detail,
          event.evidenceUrl, { subject: event.subject, dedupeKey: event.key,
            priceUsd: event.priceUsd, riskScore: event.riskScore,
            liquidityUsd: event.liquidityUsd });
        if (i < 3) this.notify(event);
      });
      state.seen = state.seen.slice(-LIVE_WATCH_SEEN_CAP);
      state.baselineWallets = state.baselineWallets.slice(-60);
      const tokenAddrs = new Set(tokens.map((t) => t.address));
      Object.keys(state.tokenRisk).forEach((mint) => {
        if (!tokenAddrs.has(mint)) delete state.tokenRisk[mint];
      });
      state.lastCheckAt = Date.now();
      this.write(state);
      this.lastSummary = items.length
        ? `Checked ${wallets.length} wallet(s) + ${tokens.length} token(s)${reason === 'manual' ? ' (manual check)' : ''}: ` +
          `${deduped.fresh.length} new alert(s)${deduped.fresh.length > 3 ? ' (first 3 notified, all in Alerts feed)' : ''}, ` +
          `${examined} new transaction(s) classified${baselined ? ', ' + baselined + ' baseline(s) set so old activity does not alert' : ''}` +
          `${skipped ? ', ' + skipped + ' extra new tx(s) marked seen beyond the per-wallet classify cap' : ''}.`
        : 'Watchlist is empty — scan a token or wallet first, then Live Watch has something to re-check.';
      this.lastError = errors.length
        ? `${errors.length} item(s) failed this cycle (${errors[0]}). Next cycle retries automatically.`
        : '';
    } finally {
      this.running = false;
      this.render();
    }
  },
  tick() {
    const state = this.read();
    const decision = liveWatchDecision({ enabled: state.enabled,
      running: this.running, hidden: document.hidden,
      nowMs: Date.now(), nextRunAtMs: this.nextRunAt });
    if (decision.action === 'run') {
      this.runCycle('scheduled').catch(logAsyncError('live watch cycle'));
    } else if (decision.action === 'skip-hidden') {
      this.nextRunAt = Date.now() + state.intervalMs;
      this.lastSummary = 'Cycle skipped while the tab was hidden — no checks ran in the background.';
      this.render();
    } else {
      this.render();
    }
  },
  startTimer() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), 1000);
  },
  stopTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  },
  async setEnabled(on) {
    const state = this.read();
    state.enabled = !!on;
    this.write(state);
    if (on) {
      this.nextRunAt = Date.now();
      this.startTimer();
      this.render();
      await this.runCycle('enabled');
    } else {
      this.stopTimer();
      this.lastSummary = 'Live Watch stopped cleanly. Seen-event memory is kept, so turning it back on will not re-alert old transactions.';
      this.render();
    }
  },
  init() {
    if (typeof document === 'undefined') return;
    const toggle = document.querySelector('#liveWatchToggle');
    const select = document.querySelector('#liveWatchInterval');
    const nowBtn = document.querySelector('#liveWatchNow');
    if (toggle) toggle.addEventListener('click', () => {
      const turningOn = !this.read().enabled;
      const proceed = () => {
        this.setEnabled(turningOn).catch(logAsyncError('live watch toggle'));
      };
      // Notification permission is requested ONLY from this tap, never
      // on page load. Denial/unavailability never blocks the feed.
      if (turningOn && typeof Notification !== 'undefined' &&
          Notification.permission === 'default') {
        Notification.requestPermission()
          .then(() => proceed())
          .catch(() => proceed());
      } else {
        proceed();
      }
    });
    if (select) select.addEventListener('change', () => {
      const state = this.read();
      const value = Number(select.value);
      if (LIVE_WATCH_INTERVALS_MS.includes(value)) {
        state.intervalMs = value;
        this.write(state);
        if (state.enabled && !this.running)
          this.nextRunAt = Date.now() + value;
      }
      this.render();
    });
    if (nowBtn) nowBtn.addEventListener('click', () => {
      this.runCycle('manual').catch(logAsyncError('live watch manual check'));
    });
    document.addEventListener('visibilitychange', () => this.render());
    const state = this.read();
    if (state.enabled) {
      // Resume after reload without prompting for anything.
      this.nextRunAt = Date.now();
      this.startTimer();
    }
    this.render();
  },
};

/* ---- Phase 8 (v2.2): 24/7 Telegram backend alerts panel ----
   Backend = Worker cron polling about every 2 minutes (proxy/alerts.mjs).
   This panel only pairs this browser's watchlist wallets to a Telegram
   chat via a single-use 6-digit code from the bot. It claims nothing
   until /watch/health says configured AND the bot username is set here.
   Live Watch above stays the while-open mode; this is the closed-app mode. */
// Divine's bot, created with BotFather 23 Dec 2026 (username without @).
// Empty would mean honest "bot setup pending" state; the panel still
// claims nothing until /watch/health reports configured.
const TELEGRAM_BOT_USERNAME = 'Solwatch_alert_bot';
const WATCH_API_BASE = 'https://solwatch-proxy.divboy542.workers.dev';
const TELEGRAM_MAX_WALLETS = 10;
function telegramPanelState({ botUsername, health, healthError } = {}) {
  if (!botUsername) {
    return { ready: false, stage: 'bot-pending',
      headline: 'Bot setup pending — 24/7 Telegram alerts are built but not switched on yet.',
      detail: 'The backend code is ready; it goes live only after the Telegram bot is created, ' +
        'its token is stored as a Cloudflare secret, the KV namespace exists, and a test message verifies end to end. ' +
        'Until then this panel cannot register anything and no Telegram messages are sent.' };
  }
  if (healthError) {
    return { ready: false, stage: 'unreachable',
      headline: 'Backend unreachable right now.',
      detail: 'The health check failed (' + healthError + '). Registration is paused rather than guessed; ' +
        'Live Watch while-open alerts above still work.' };
  }
  if (!health) {
    return { ready: false, stage: 'checking',
      headline: 'Checking backend status…',
      detail: 'Asking the server whether Telegram alerts are configured.' };
  }
  if (!health.configured) {
    return { ready: false, stage: 'not-configured',
      headline: 'Backend not configured yet.',
      detail: 'The server reports Telegram/KV setup incomplete, so registration is disabled. ' +
        'Nothing is watched server-side and no messages are sent until this reads configured.' };
  }
  return { ready: true, stage: 'ready',
    headline: 'Backend configured — checks run about every 2 minutes.',
    detail: 'Pair your Telegram chat with a fresh single-use code from the bot. ' +
      'Each register/status/unregister action consumes one code; send /start to the bot for a new one.' };
}
function watchWalletsPayload(items) {
  const wallets = (Array.isArray(items) ? items : [])
    .filter((x) => x && x.kind === 'wallet' && isValidSolanaAddress(x.address))
    .slice(0, TELEGRAM_MAX_WALLETS)
    .map((x) => ({ address: x.address, label: x.label || 'Watched wallet' }));
  const total = (Array.isArray(items) ? items : [])
    .filter((x) => x && x.kind === 'wallet').length;
  return { wallets, total, truncated: total > wallets.length };
}
function isValidPairCodeInput(code) {
  return typeof code === 'string' && /^\d{6}$/.test(code.trim());
}
const TelegramAlerts = {
  health: null,
  healthError: '',
  busy: false,
  message: '',
  messageOk: null,
  statusResult: null,
  async api(path, body) {
    const res = await fetch(WATCH_API_BASE + path, { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}) });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json || json.ok === false) {
      throw new Error((json && json.error) || ('backend HTTP ' + res.status));
    }
    return json;
  },
  async refreshHealth() {
    try {
      const res = await fetch(WATCH_API_BASE + '/watch/health');
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) throw new Error('HTTP ' + res.status);
      this.health = json;
      this.healthError = '';
    } catch (e) {
      this.health = null;
      this.healthError = e && e.message ? e.message : 'network error';
    }
    this.render();
  },
  render() {
    if (typeof document === 'undefined') return;
    const body = document.querySelector('#telegramAlertsBody');
    if (!body) return;
    const state = telegramPanelState({ botUsername: TELEGRAM_BOT_USERNAME,
      health: this.health, healthError: this.healthError });
    const payload = watchWalletsPayload(
      typeof Watchlist !== 'undefined' ? Watchlist.read() : []);
    const botStep = TELEGRAM_BOT_USERNAME
      ? `Open <a href="https://t.me/${esc(TELEGRAM_BOT_USERNAME)}" target="_blank" rel="noopener">@${esc(TELEGRAM_BOT_USERNAME)}</a> in Telegram`
      : 'Open the SOLWATCH alerts bot in Telegram (link appears here once the bot exists)';
    const disabled = state.ready && !this.busy ? '' : ' disabled';
    const statusHtml = this.statusResult
      ? `<div class="live-status"><strong>${this.statusResult.registered
          ? 'Registered: ' + this.statusResult.walletCount + ' wallet(s) for chat ' + esc(this.statusResult.chat || '')
          : 'Not registered for chat ' + esc(this.statusResult.chat || '')}</strong>` +
        (this.statusResult.wallets && this.statusResult.wallets.length
          ? '<br>' + this.statusResult.wallets.map((w) =>
              esc(w.label) + ' (' + esc(w.address) + ')').join('<br>')
          : '') +
        (this.statusResult.lastCheckedAt
          ? '<br>Last backend check: ' +
            esc(new Date(this.statusResult.lastCheckedAt).toLocaleString('en-GB'))
          : '<br>No backend check recorded yet.') + '</div>'
      : '';
    body.innerHTML =
      `<div class="live-status"><strong>${esc(state.headline)}</strong><br>${esc(state.detail)}</div>` +
      `<ol class="hint" style="margin:12px 0;padding-left:20px;line-height:1.7">
        <li>${botStep}.</li>
        <li>Send <strong>/start</strong> — the bot replies with a 6-digit pairing code (valid 15 minutes, single use).</li>
        <li>Enter the code here.</li>
        <li>Register your watched wallets (${payload.wallets.length} wallet(s) from your watchlist` +
        `${payload.truncated ? ', first ' + TELEGRAM_MAX_WALLETS + ' of ' + payload.total : ''}). ` +
        `Old transactions baseline silently; only new moves alert, about every 2 minutes.</li>
      </ol>` +
      `<div class="live-controls">
        <label for="telegramPairCode">Pairing code</label>
        <input id="telegramPairCode" type="text" inputmode="numeric" autocomplete="one-time-code"
          maxlength="6" placeholder="6-digit code" ${disabled}
          style="background:var(--bg);border:1px solid var(--line);border-radius:12px;color:var(--text);padding:10px 12px;font:inherit;max-width:160px">
        <button type="button" class="btn primary" id="telegramRegister"${disabled}>Register watched wallets</button>
        <button type="button" class="btn ghost" id="telegramStatus"${disabled}>Check status</button>
        <button type="button" class="btn ghost" id="telegramUnregister"${disabled}>Unregister</button>
        <button type="button" class="btn ghost" id="telegramHealthRefresh">↻ Re-check backend</button>
      </div>` +
      (payload.wallets.length === 0
        ? '<p class="hint">No wallets on your watchlist yet — scan a dev wallet first, then register it here. ' +
          'Tokens are not registered server-side in this phase; wallet moves are the alert source.</p>'
        : '') +
      (this.message
        ? `<div class="${this.messageOk ? 'live-status' : 'error'}" role="status">${esc(this.message)}</div>`
        : '') +
      statusHtml;
    const codeInput = document.querySelector('#telegramPairCode');
    const readCode = () => (codeInput ? codeInput.value.trim() : '');
    const bind = (selector, handler) => {
      const el = document.querySelector(selector);
      if (el) el.addEventListener('click', () => {
        handler(readCode()).catch(logAsyncError('telegram alerts panel'));
      });
    };
    bind('#telegramRegister', (code) => this.register(code));
    bind('#telegramStatus', (code) => this.checkStatus(code));
    bind('#telegramUnregister', (code) => this.unregister(code));
    const refresh = document.querySelector('#telegramHealthRefresh');
    if (refresh) refresh.addEventListener('click', () => {
      this.refreshHealth().catch(logAsyncError('telegram health check'));
    });
  },
  async runAction(action, fn) {
    if (this.busy) return;
    this.busy = true;
    this.message = '';
    this.messageOk = null;
    this.render();
    try {
      await fn();
    } catch (e) {
      this.messageOk = false;
      this.message = action + ' failed: ' +
        (e && e.message ? e.message : 'unknown error') +
        '. Pairing codes are single-use — send /start to the bot for a fresh code and retry.';
    } finally {
      this.busy = false;
      this.render();
    }
  },
  requireCode(code) {
    if (!isValidPairCodeInput(code)) {
      throw new Error('enter the 6-digit code from the bot first');
    }
    return code.trim();
  },
  async register(code) {
    const payload = watchWalletsPayload(Watchlist.read());
    if (!payload.wallets.length) {
      this.messageOk = false;
      this.message = 'No watchlist wallets to register — scan a dev wallet first.';
      this.render();
      return;
    }
    await this.runAction('Registration', async () => {
      const result = await this.api('/watch/register',
        { code: this.requireCode(code), wallets: payload.wallets });
      this.statusResult = null;
      this.messageOk = true;
      this.message = 'Registered ' + result.walletCount + ' wallet(s) for Telegram chat ' +
        (result.chat || '') + '. Backend checks run about every 2 minutes' +
        (result.baselinePending
          ? '; ' + result.baselinePending + ' wallet(s) baseline on the first check, so old activity will not alert.'
          : '; existing activity was baselined, so only new moves alert.');
    });
  },
  async checkStatus(code) {
    await this.runAction('Status check', async () => {
      this.statusResult = await this.api('/watch/status',
        { code: this.requireCode(code) });
      this.messageOk = true;
      this.message = 'Status loaded. That code is now used up — send /start for a fresh one before the next action.';
    });
  },
  async unregister(code) {
    await this.runAction('Unregister', async () => {
      const result = await this.api('/watch/unregister',
        { code: this.requireCode(code) });
      this.statusResult = null;
      this.messageOk = true;
      this.message = 'Unregistered Telegram chat ' + (result.chat || '') +
        '. Backend alerts to that chat have stopped.';
    });
  },
  init() {
    if (typeof document === 'undefined') return;
    this.render();
    this.refreshHealth().catch(logAsyncError('telegram health check'));
  },
};

/* ---- Analyst runtime (compare / changed / insiders / topic) ---- */
async function fetchAnalystToken(mint) {
  const [account, dex, rc, gecko] = await Promise.all([
    rpc('getAccountInfo', [mint, { encoding: 'jsonParsed' }]).catch(() => null),
    fetchDexScreener(mint),
    fetchRugCheck(mint),
    fetchGeckoTokenPools(mint),
  ]);
  const parsed = account && account.value && account.value.data &&
    account.value.data.parsed;
  const mintInfo = parsed && parsed.type === 'mint' ? parsed.info : null;
  let holders = null;
  try { holders = (await rpc('getTokenLargestAccounts', [mint])).value; }
  catch { holders = null; }
  const supplyUi = mintInfo
    ? Number(mintInfo.supply) / Math.pow(10, mintInfo.decimals) : null;
  const risk = mintInfo ? computeTokenRisk({ mintInfo, holders, supplyUi, dex }) : null;
  const conc = risk ? risk.factors.find((f) => f.name === 'Holder concentration') : null;
  const lock = lpLockAnalysis(rc);
  const insider = insiderAnalysis(rc);
  return { mint, mintInfo, dex, rc, holders, risk, lock, insider,
    launchpad: launchpadAnalysis(rc, dex, gecko),
    symbol: dex ? dex.deepest.baseToken.symbol
      : (rc && rc.tokenMeta ? rc.tokenMeta.symbol : short(mint)),
    name: dex ? dex.deepest.baseToken.name : 'Unknown token',
    liquidityUsd: dex && dex.deepest.liquidity ? dex.deepest.liquidity.usd : null,
    top10: conc && Number.isFinite(conc.top10) ? conc.top10 : null,
    insiderPct: insider.available ? insider.insiderPct : null,
    lockStatus: lock.lockStatus,
    totalHolders: rc && Number.isFinite(rc.totalHolders) ? rc.totalHolders : null };
}
function analystLinesHtml(lines) {
  return (lines || []).map((l) => `<div class="note"><strong>${esc(l.topic)}</strong>
    <span>${esc(l.claim)}</span>${l.url
      ? `<br><small><a href="${esc(l.url)}" target="_blank" rel="noopener">receipt ↗</a></small>` : ''}</div>`).join('');
}
async function runAnalystModule(addr, out) {
  const question = (document.querySelector('#moduleQuestion') || {}).value || '';
  const compareInput = ((document.querySelector('#moduleCompareInput') || {}).value || '').trim();
  const intent = parseAnalystIntent(question, addr,
    isValidSolanaAddress(compareInput) ? compareInput : null);
  if (intent.type === 'unknown') {
    out.innerHTML = `<p class="hint">${esc(analystUnknownVerdict())}</p>`;
    return;
  }
  if (intent.type === 'compare-incomplete') {
    out.innerHTML = `<p class="hint">Compare needs two different token mints. Put mint A in the token box and mint B in the compare box, or ask “compare &lt;mintA&gt; vs &lt;mintB&gt;”. Nothing was guessed.</p>`;
    return;
  }
  if (intent.type === 'compare') {
    const a = await fetchAnalystToken(intent.mintA);
    const b = await fetchAnalystToken(intent.mintB);
    const summary = buildCompareSummary(a, b);
    out.innerHTML = `<p class="hint">${esc(summary.verdict)} Rule-based compare from live evidence — not an LLM, not financial advice.</p>
      <table class="compare-table"><thead><tr><th>Measure</th>
      <th>${esc(summary.nameA)}<br><small class="mono">${esc(short(intent.mintA))}</small></th>
      <th>${esc(summary.nameB)}<br><small class="mono">${esc(short(intent.mintB))}</small></th></tr></thead>
      <tbody>${summary.rows.map((row) => `<tr><td><strong>${esc(row.label)}</strong><br>
        <small class="muted">${esc(row.evidence)}</small></td>
        <td>${esc(row.a)}</td><td>${esc(row.b)}</td></tr>`).join('')}</tbody></table>
      <p class="hint">Receipts: <a href="${esc(solscanToken(intent.mintA))}" target="_blank" rel="noopener">${esc(summary.nameA)} Solscan ↗</a> ·
      <a href="${esc(rugcheckUrl(intent.mintA))}" target="_blank" rel="noopener">${esc(summary.nameA)} RugCheck ↗</a> ·
      <a href="${esc(solscanToken(intent.mintB))}" target="_blank" rel="noopener">${esc(summary.nameB)} Solscan ↗</a> ·
      <a href="${esc(rugcheckUrl(intent.mintB))}" target="_blank" rel="noopener">${esc(summary.nameB)} RugCheck ↗</a></p>`;
    return;
  }
  const mint = intent.mint || addr;
  if (!isValidSolanaAddress(mint)) throw new Error('Paste a valid Solana token mint first.');
  const data = await fetchAnalystToken(mint);
  if (intent.type === 'changed') {
    const prevScan = MemoryStore.previousScan(mint);
    const snapshot = HolderSnapshots.record(mint, data.rc);
    const changed = buildWhatChanged({ symbol: data.symbol, mint, prevScan,
      curr: { risk: data.risk ? data.risk.total : null, top10: data.top10,
        liquidityUsd: data.liquidityUsd, totalHolders: data.totalHolders,
        insiderPct: data.insiderPct },
      snapshotDiff: snapshot.diff });
    out.innerHTML = `<p class="hint">${esc(changed.verdict)}</p>` +
      analystLinesHtml(changed.lines) + holderSnapshotHtml(snapshot);
    bindWatchButtons(out, data.symbol);
    return;
  }
  if (intent.type === 'insiders') {
    const graph = buildInsiderGraph({ mint, symbol: data.symbol, rc: data.rc });
    const answer = buildInsiderAnswer({ mint, symbol: data.symbol,
      rc: data.rc, graph });
    out.innerHTML = `<p class="hint">${esc(answer.verdict)}</p>` +
      analystLinesHtml(answer.lines) + insiderGraphHtml(graph, 'module-analyst');
    bindInsiderGraph(out, 'module-analyst', data.symbol);
    return;
  }
  const lines = analystEvidence({ mint, symbol: data.symbol, risk: data.risk,
    mintInfo: data.mintInfo, dex: data.dex, rc: data.rc, lock: data.lock,
    insider: data.insider, launchpad: data.launchpad,
    scans: MemoryStore.read().scans });
  const ans = analystAnswer(question, lines);
  out.innerHTML = `<p class="hint">${esc(ans.verdict)}</p>` + analystLinesHtml(ans.lines);
}

/* ---- Report card PNG rendering (canvas, real scan numbers only) ---- */
function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length >= maxLines) break;
    } else {
      line = trial;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * lineHeight));
  return y + lines.length * lineHeight;
}
function drawReportCard(canvas, model) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#0b1220');
  grad.addColorStop(1, '#070b12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#14f195';
  ctx.lineWidth = 6;
  ctx.strokeRect(24, 24, W - 48, H - 48);
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#14f195';
  ctx.font = '800 54px system-ui, sans-serif';
  ctx.fillText('◎ SOLWATCH', 64, 48);
  ctx.fillStyle = '#93a4bd';
  ctx.font = '400 30px system-ui, sans-serif';
  ctx.fillText('Solana developer & insider early warning', 64, 116);
  ctx.fillStyle = '#eef3fb';
  ctx.font = '800 64px system-ui, sans-serif';
  wrapCanvasText(ctx, `${model.name} (${model.symbol})`, 64, 172, W - 128, 68, 2);
  ctx.fillStyle = '#93a4bd';
  ctx.font = '400 27px ui-monospace, monospace';
  wrapCanvasText(ctx, model.mint, 64, 312, W - 128, 34, 2);
  const scoreColor = model.score === null ? '#93a4bd'
    : model.score >= 60 ? '#ff5c6c' : model.score >= 40 ? '#ffb454' : '#14f195';
  ctx.fillStyle = scoreColor;
  ctx.font = '900 150px system-ui, sans-serif';
  ctx.fillText(model.score === null ? '?' : String(model.score), 64, 392);
  ctx.font = '700 44px system-ui, sans-serif';
  ctx.fillText(model.score === null ? 'risk UNKNOWN' : '/100 observed risk', 64, 556);
  ctx.fillStyle = '#eef3fb';
  ctx.font = '600 36px system-ui, sans-serif';
  ctx.fillText(`${model.category} · confidence ${model.confidence}`, 64, 612);
  const stats = [
    ['Liquidity (deepest pool)', model.liquidityLabel],
    ['Price', model.priceLabel],
    ['Top-10 concentration', model.top10Label + ' (incl. pool vaults)'],
    ['Holders', model.totalHoldersLabel],
    ['Insiders', model.insiderLabel],
    ['LP lock', model.lockStatus],
    ['Mint / freeze authority', model.mintAuthorityLabel + ' / ' + model.freezeAuthorityLabel],
  ];
  let y = 682;
  stats.forEach(([label, value]) => {
    ctx.fillStyle = '#93a4bd';
    ctx.font = '500 29px system-ui, sans-serif';
    ctx.fillText(label, 64, y);
    ctx.fillStyle = '#eef3fb';
    ctx.font = '700 33px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(value, W - 64, y - 3);
    ctx.textAlign = 'left';
    y += 46;
  });
  y += 14;
  ctx.fillStyle = '#14f195';
  ctx.font = '800 36px system-ui, sans-serif';
  ctx.fillText('Top risk factors', 64, y);
  y += 50;
  if (model.factors.length) {
    model.factors.forEach((f) => {
      ctx.fillStyle = '#eef3fb';
      ctx.font = '700 32px system-ui, sans-serif';
      ctx.fillText(`${f.name}: ${f.score}/${f.max}`, 64, y);
      y += 40;
      ctx.fillStyle = '#b8c4d8';
      ctx.font = '400 27px system-ui, sans-serif';
      y = wrapCanvasText(ctx, f.evidence, 64, y, W - 128, 32, 2) + 14;
    });
  } else {
    ctx.fillStyle = '#b8c4d8';
    ctx.font = '400 29px system-ui, sans-serif';
    y = wrapCanvasText(ctx, 'UNKNOWN — no completed scan factors to show.',
      64, y, W - 128, 36, 2) + 16;
  }
  ctx.fillStyle = '#93a4bd';
  ctx.font = '400 26px system-ui, sans-serif';
  y = Math.max(y + 10, H - 252);
  y = wrapCanvasText(ctx, model.disclaimer, 64, y, W - 128, 33, 4);
  ctx.fillStyle = '#6f8099';
  ctx.font = '500 26px system-ui, sans-serif';
  ctx.fillText(`Scanned ${model.dateLabel} · solwatch.pages.dev`, 64, H - 92);
  return canvas;
}
function downloadReportCard(report, btn) {
  const model = reportCardModel(report);
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1600;
  drawReportCard(canvas, model);
  const filename = 'solwatch-' + String(model.symbol || 'token')
    .replace(/[^A-Za-z0-9_-]/g, '') + '-risk-card.png';
  const save = (href) => {
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.click();
    if (btn) btn.textContent = 'Report card saved ✓';
  };
  if (canvas.toBlob) {
    canvas.toBlob((blob) => {
      if (!blob) { save(canvas.toDataURL('image/png')); return; }
      const url = URL.createObjectURL(blob);
      save(url);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }, 'image/png');
  } else {
    save(canvas.toDataURL('image/png'));
  }
}



/* ================= Phase 7 (v2.1): dev history + launchpad truth =======
   1. Dev launch history via Helius DAS (getAssetsByCreator +
      getAssetsByAuthority) through the SOLWATCH proxy only — the key
      stays server-side and public RPC cannot serve DAS, so there is no
      silent fallback endpoint. If DAS is unavailable (e.g. proxy update
      not deployed yet), a bounded parsed-transaction mint-creation scan
      runs instead and says exactly what it checked. Outcomes are
      DexScreener-observed: still trading / illiquid / no pair found.
      "No pair found" is never dressed up as "rugged".
   2. Launchpad staging from RugCheck + DexScreener + GeckoTerminal
      token pools + one Pump.fun API attempt. Bonding-curve % is shown
      only if Pump.fun itself returns a progress number; it currently
      refuses (404/530 verified 23 Dec 2026), so no % is invented.
   3. Early-buyer sniper window for young tokens inside strict bounds;
      outside them it refuses with the bound stated.
   4. Scoreboard auto-outcomes: Live Watch token alerts record price/
      risk/liquidity at alert time and are judged against later scans.
      False alarms stay on the board; unresolved is never a win. */

const LAUNCH_HISTORY_LIMIT = 20;
const EARLY_BUYER_MAX_TOTAL_SIGS = 300;
const EARLY_BUYER_MAX_AGE_DAYS = 14;
const EARLY_BUYER_PARSED_CAP = 20;

/* ---- DAS asset parsing (pure) ---- */
function parseDasAssets(result, wallet, source) {
  const items = result && Array.isArray(result.items) ? result.items : [];
  return items.map((item) => {
    const meta = (item.content && item.content.metadata) || {};
    const tokenInfo = item.token_info || null;
    const iface = item.interface || '';
    const creators = Array.isArray(item.creators) ? item.creators : [];
    const authorities = Array.isArray(item.authorities) ? item.authorities : [];
    return {
      mint: item.id || null,
      name: meta.name || (tokenInfo && tokenInfo.name) || 'Unknown asset',
      symbol: meta.symbol || (tokenInfo && tokenInfo.symbol) || '—',
      interface: iface || 'unknown',
      fungible: /fungible/i.test(iface) || !!tokenInfo,
      burnt: !!item.burnt,
      verifiedCreator: creators.some((c) => c.address === wallet && c.verified),
      listedCreator: creators.some((c) => c.address === wallet),
      listedAuthority: authorities.some((a) => a.address === wallet),
      source: source || 'das',
    };
  }).filter((r) => r.mint && isValidSolanaAddress(r.mint));
}
function mergeLaunchRows(rowLists) {
  const byMint = new Map();
  for (const rows of rowLists || []) {
    for (const row of rows || []) {
      const prev = byMint.get(row.mint);
      if (!prev) { byMint.set(row.mint, { ...row, sources: [row.source] }); continue; }
      prev.sources = [...new Set([...(prev.sources || [prev.source]), row.source])];
      prev.verifiedCreator = prev.verifiedCreator || row.verifiedCreator;
      prev.listedCreator = prev.listedCreator || row.listedCreator;
      prev.listedAuthority = prev.listedAuthority || row.listedAuthority;
      prev.fungible = prev.fungible || row.fungible;
      if (prev.symbol === '—' && row.symbol !== '—') prev.symbol = row.symbol;
      if (prev.name === 'Unknown asset' && row.name !== 'Unknown asset') prev.name = row.name;
    }
  }
  return [...byMint.values()];
}
/* DexScreener outcome for one created mint (pure). Thresholds are stated
   in the UI: >= $10k deepest-pool liquidity = still trading; a pair with
   less = illiquid; no Solana pair = no pair found (not "rugged"). */
function classifyLaunchOutcome(dex) {
  if (!dex || !dex.deepest) return { outcome: 'no pair found', liquidityUsd: null,
    priceUsd: null, pairCount: 0, dexId: null, poolAgeDays: null, url: null };
  const d = dex.deepest;
  const liq = d.liquidity && Number.isFinite(Number(d.liquidity.usd))
    ? Number(d.liquidity.usd) : null;
  const pairs = Array.isArray(dex.pairs) && dex.pairs.length ? dex.pairs : [d];
  const created = pairs.map((p) => p.pairCreatedAt).filter(Boolean);
  const oldest = created.length ? Math.min(...created) / 1000 : null;
  return {
    outcome: liq === null ? 'pair found, liquidity UNKNOWN'
      : liq >= 10000 ? 'still trading' : 'illiquid',
    liquidityUsd: liq,
    priceUsd: d.priceUsd !== null && d.priceUsd !== undefined &&
      Number.isFinite(Number(d.priceUsd)) ? Number(d.priceUsd) : null,
    pairCount: dex.pairCount || pairs.length,
    dexId: d.dexId || null,
    poolAgeDays: oldest ? Math.max(0, (Date.now() / 1000 - oldest) / 86400) : null,
    url: d.url || null,
  };
}
function summarizeLaunchHistory({ rows, source, bounds, totalReturned } = {}) {
  const all = rows || [];
  const fungible = all.filter((r) => r.fungible);
  const checked = fungible.filter((r) => r.outcome);
  const count = (name) => checked.filter((r) => r.outcome === name).length;
  const summary = {
    available: true, source: source || 'unknown', bounds: bounds || '',
    totalReturned: Number.isFinite(totalReturned) ? totalReturned : all.length,
    assetCount: all.length, fungibleCount: fungible.length,
    nonFungibleCount: all.length - fungible.length,
    checked: checked.length, stillTrading: count('still trading'),
    illiquid: count('illiquid'), noPair: count('no pair found'),
    unknownLiquidity: count('pair found, liquidity UNKNOWN'),
    rows: fungible,
  };
  summary.verdict = !all.length
    ? 'No created assets returned in this bounded sample. That is not proof the wallet never launched anything — DAS only indexes assets listing this wallet as creator/authority, and the fallback only sees recent transactions.'
    : !fungible.length
      ? `${all.length} created asset(s) returned, none fungible in the sample (${summary.nonFungibleCount} NFT/other excluded from launch outcomes). No token launch outcome can be judged from this sample.`
      : `${checked.length} fungible launch(es) checked on DexScreener: ${summary.stillTrading} still trading (≥$10k deepest-pool liquidity), ${summary.illiquid} illiquid, ${summary.noPair} with no pair found` +
        (summary.unknownLiquidity ? `, ${summary.unknownLiquidity} pair(s) with liquidity UNKNOWN` : '') +
        '. "No pair found" means no Solana DexScreener pair today — it is not proof of a rug (delisted, migrated, or never listed all look the same here).';
  return summary;
}
/* Launch-history caution factor (pure). Only scored with >=3 checked
   launches; a tiny sample adds 0 and says why, so one dead coin cannot
   brand a wallet. Max 20 points of the reputation caution score. */
function launchHistoryFactor(summary) {
  if (!summary || !summary.available)
    return { name: 'Launch history (bounded sample)', points: 0,
      evidence: 'Launch history unavailable in this run — scored 0, not assumed clean or dirty.' };
  const checked = summary.checked || 0;
  if (checked < 3)
    return { name: 'Launch history (bounded sample)', points: 0,
      evidence: `Only ${checked} fungible launch(es) could be checked in the bounded sample — too few to score. ${summary.verdict}` };
  const dead = (summary.noPair || 0) + (summary.illiquid || 0);
  const points = Math.round(20 * dead / checked);
  return { name: 'Launch history (bounded sample)', points,
    evidence: `${dead} of ${checked} checked launch(es) are illiquid or have no pair found today (${summary.stillTrading} still trading). Sample-bounded and DexScreener-observed — no pair found is not proof of a rug.` };
}
/* Fallback mint-creation extraction from one parsed tx (pure). Only
   initializeMint instructions count; mintTo alone can mint more of an
   existing token and is not creation evidence. */
function mintCreationsFromTx(tx, wallet) {
  const actors = extractTxActors(tx, null);
  const out = [];
  for (const ix of parsedInstructions(tx)) {
    const type = ix.parsed && ix.parsed.type;
    const info = ix.parsed && ix.parsed.info;
    if (!type || !info || !/initializemint/i.test(String(type))) continue;
    const mint = info.mint || info.mintAccount || null;
    if (!mint || !isValidSolanaAddress(mint)) continue;
    const authority = info.mintAuthority || info.authority || null;
    const matchedBy = authority === wallet ? 'mint authority in creation tx'
      : actors.feePayer === wallet ? 'fee payer of creation tx' : null;
    if (!matchedBy) continue;
    out.push({ mint, name: 'Unknown asset', symbol: '—', interface: 'FungibleToken',
      fungible: true, burnt: false, verifiedCreator: false,
      listedCreator: false, listedAuthority: authority === wallet,
      source: 'parsed-tx fallback', matchedBy,
      signature: tx && tx.transaction && tx.transaction.signatures
        ? tx.transaction.signatures[0] : null });
  }
  return out;
}

/* DAS through the SOLWATCH proxy ONLY. Public RPC cannot serve DAS, so
   unlike rpc() there is no fallback endpoint to silently degrade to. */
const dasCache = new Map();
async function dasCall(method, params) {
  const key = method + JSON.stringify(params);
  const hit = dasCache.get(key);
  if (hit && Date.now() - hit.at < 300000) return hit.value;
  const res = await fetch(RPC_ENDPOINTS[0].url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const json = await res.json().catch(() => null);
  if (!json || json.error) {
    const msg = json && json.error && json.error.message
      ? json.error.message : 'HTTP ' + res.status;
    throw new Error('DAS ' + method + ': ' + msg);
  }
  dasCache.set(key, { at: Date.now(), value: json.result });
  return json.result;
}
/* DexScreener batch: comma-separated mints (verified live 23 Dec 2026,
   BONK+POPCAT in one call). Returns Map mint -> {deepest,pairCount,pairs}
   in the same shape fetchDexScreener returns; missing mint = no pair. */
async function fetchDexBatch(mints) {
  const map = new Map();
  const unique = [...new Set((mints || []).filter(Boolean))].slice(0, 30);
  if (!unique.length) return map;
  try {
    const res = await fetch('https://api.dexscreener.com/latest/dex/tokens/' +
      unique.map(encodeURIComponent).join(','));
    if (!res.ok) return map;
    const json = await res.json();
    for (const pair of json.pairs || []) {
      if (pair.chainId !== 'solana' || !pair.baseToken) continue;
      const mint = pair.baseToken.address;
      if (!unique.includes(mint)) continue;
      if (!map.has(mint)) map.set(mint, []);
      map.get(mint).push(pair);
    }
    for (const [mint, pairs] of map) {
      pairs.sort((a, b) => ((b.liquidity && b.liquidity.usd) || 0) -
        ((a.liquidity && a.liquidity.usd) || 0));
      map.set(mint, { deepest: pairs[0], pairCount: pairs.length, pairs });
    }
  } catch { /* empty map = outcomes unknown, handled by caller bounds */ }
  return map;
}
async function enrichLaunchRows(rows) {
  const fungible = rows.filter((r) => r.fungible).slice(0, LAUNCH_HISTORY_LIMIT);
  const dexMap = await fetchDexBatch(fungible.map((r) => r.mint));
  const enriched = new Map(fungible.map((r) => [r.mint,
    { ...r, ...classifyLaunchOutcome(dexMap.get(r.mint) || null) }]));
  return rows.map((r) => enriched.get(r.mint) || r);
}
async function fetchLaunchHistory(wallet) {
  const dasParams = (addressField) => ({ [addressField]: wallet, page: 1,
    limit: LAUNCH_HISTORY_LIMIT,
    sortBy: { sortBy: 'created', sortDirection: 'desc' },
    options: { showFungible: true } });
  const errors = [];
  const rowLists = [];
  let totalReturned = 0;
  for (const [method, field, source] of [
    ['getAssetsByCreator', 'creatorAddress', 'DAS creator'],
    ['getAssetsByAuthority', 'authorityAddress', 'DAS authority'],
  ]) {
    try {
      const params = dasParams(field);
      if (method === 'getAssetsByCreator') params.onlyVerified = false;
      const result = await dasCall(method, params);
      const rows = parseDasAssets(result, wallet, source);
      rowLists.push(rows);
      totalReturned += rows.length;
    } catch (e) { errors.push(e.message); }
  }
  if (rowLists.length) {
    const merged = mergeLaunchRows(rowLists).slice(0, LAUNCH_HISTORY_LIMIT * 2);
    const rows = await enrichLaunchRows(merged);
    return summarizeLaunchHistory({ rows, totalReturned,
      source: 'Helius DAS via SOLWATCH proxy (' +
        rowLists.length + ' of 2 lookups answered' +
        (errors.length ? '; failed: ' + errors.join('; ') : '') + ')',
      bounds: `Bounded sample: latest ${LAUNCH_HISTORY_LIMIT} assets per DAS lookup (creator + authority, newest first), fungible outcomes DexScreener-checked for up to ${LAUNCH_HISTORY_LIMIT}. Older launches, launches under other wallets, and assets not listing this wallet as creator/authority may not appear.` });
  }
  // Fallback: bounded parsed-transaction mint-creation detection.
  const sigs = await rpc('getSignaturesForAddress', [wallet, { limit: 100 }],
    { cacheMs: 3600000 }).catch(() => []);
  const found = [];
  let parsedCount = 0;
  for (const sig of (sigs || []).slice(0, 20)) {
    if (sig.err) continue;
    try {
      const tx = await rpc('getTransaction', [sig.signature,
        { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }],
        { cacheMs: 3600000 });
      parsedCount++;
      found.push(...mintCreationsFromTx(tx, wallet));
    } catch { /* unreachable tx = not counted, bounds say so */ }
  }
  const merged = mergeLaunchRows([found]);
  const rows = await enrichLaunchRows(merged);
  return summarizeLaunchHistory({ rows, totalReturned: merged.length,
    source: 'parsed-transaction fallback (DAS unavailable: ' +
      (errors.join('; ') || 'no DAS answer') + ')',
    bounds: `Bounded fallback sample: latest 100 signatures listed, ${parsedCount} parsed transactions checked for initializeMint instructions naming this wallet as mint authority or fee payer. Older launches outside this window will not appear.` });
}
function launchHistoryHtml(history) {
  if (!history) return '';
  const badge = (outcome) => outcome === 'still trading' ? 'ok'
    : outcome === 'illiquid' ? 'warning' : 'unknown';
  const rows = (history.rows || []).map((r) => `
    <div class="watch-item"><div>
      <strong>${esc(r.symbol)} — ${esc(r.name)}</strong>
      <span class="badge ${badge(r.outcome)}">${esc(r.outcome || 'not checked')}</span><br>
      <small class="mono"><a href="${esc(solscanToken(r.mint))}" target="_blank" rel="noopener">${esc(short(r.mint))} ↗</a></small>
      <small>${r.liquidityUsd !== null && r.liquidityUsd !== undefined ? 'liquidity ' + fmtUsd(r.liquidityUsd) : 'liquidity UNKNOWN'}` +
      `${r.priceUsd ? ' · price ' + fmtUsd(r.priceUsd) : ''}` +
      `${r.pairCount ? ' · ' + r.pairCount + ' pair(s)' + (r.dexId ? ' deepest ' + esc(r.dexId) : '') : ''}` +
      `${r.poolAgeDays !== null && r.poolAgeDays !== undefined ? ' · oldest pool ' + (r.poolAgeDays < 1 ? Math.round(r.poolAgeDays * 24) + 'h' : r.poolAgeDays.toFixed(1) + 'd') + ' old' : ''}` +
      ` · via ${esc((r.sources || [r.source]).join(' + '))}` +
      `${r.verifiedCreator ? ' · verified creator' : ''}${r.matchedBy ? ' · ' + esc(r.matchedBy) : ''}</small>
      ${r.url ? `<br><small><a href="${esc(r.url)}" target="_blank" rel="noopener">DexScreener pool ↗</a></small>` : ''}
    </div>
    <button type="button" class="btn ghost" data-launch-scan="${esc(r.mint)}">Scan token</button></div>`).join('');
  return `<h3>Dev launch history <span class="muted">(Phase 7, bounded sample)</span></h3>
    ${cardsHtml([['Assets returned', String(history.totalReturned), '', history.source],
      ['Fungible checked', String(history.checked), '', history.nonFungibleCount + ' NFT/other excluded'],
      ['Still trading', String(history.stillTrading), history.stillTrading ? 'good' : '', '≥$10k deepest-pool liquidity'],
      ['Illiquid / no pair', history.illiquid + ' / ' + history.noPair, history.noPair ? 'warn' : '', 'DexScreener-observed today']])}
    <p class="hint">${esc(history.verdict)}</p>
    ${rows || '<div class="empty">No fungible launches in this bounded sample to list.</div>'}
    <p class="hint">${esc(history.bounds)} Attribution is DAS creator/authority listing or creation-tx evidence — not proof the same human operated every launch.</p>`;
}
function bindLaunchScanButtons(root) {
  if (!root) return;
  root.querySelectorAll('[data-launch-scan]').forEach((b) => {
    if (b.dataset.launchBound) return;
    b.dataset.launchBound = '1';
    b.addEventListener('click', () => {
      const input = document.querySelector('#mintInput');
      if (input) input.value = b.dataset.launchScan;
      showView('scan');
      scanToken(b.dataset.launchScan).catch(logAsyncError('token scan'));
    });
  });
}

/* ---- Launchpad truth: GeckoTerminal token pools + Pump.fun attempt ---- */
function parseGeckoTokenPools(json) {
  const data = json && Array.isArray(json.data) ? json.data : [];
  return data.map((pool) => {
    const a = pool.attributes || {};
    const rel = pool.relationships || {};
    const dexId = rel.dex && rel.dex.data ? rel.dex.data.id : null;
    const created = a.pool_created_at ? Date.parse(a.pool_created_at) / 1000 : null;
    return {
      poolAddress: String(pool.id || '').replace(/^solana_/, '') || null,
      dexId, name: a.name || 'pool',
      createdAt: Number.isFinite(created) ? created : null,
      reserveUsd: Number.isFinite(Number(a.reserve_in_usd))
        ? Number(a.reserve_in_usd) : null,
      priceUsd: Number.isFinite(Number(a.base_token_price_usd))
        ? Number(a.base_token_price_usd) : null,
    };
  }).filter((p) => p.poolAddress);
}
const geckoPoolCache = new Map();
async function fetchGeckoTokenPools(mint) {
  const hit = geckoPoolCache.get(mint);
  if (hit && Date.now() - hit.at < 300000) return hit.value;
  let value;
  try {
    const res = await fetch('https://api.geckoterminal.com/api/v2/networks/solana/tokens/' +
      encodeURIComponent(mint) + '/pools?page=1',
      { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      value = { available: false, pools: [],
        reason: 'GeckoTerminal HTTP ' + res.status + (res.status === 429 ? ' (rate-limited)' : '') };
    } else {
      const pools = parseGeckoTokenPools(await res.json());
      value = pools.length ? { available: true, pools }
        : { available: false, pools: [], reason: 'GeckoTerminal returned no pools for this token' };
    }
  } catch (e) {
    value = { available: false, pools: [],
      reason: 'GeckoTerminal unreachable (' + (e && e.message ? e.message : 'network error') + ')' };
  }
  geckoPoolCache.set(mint, { at: Date.now(), value });
  return value;
}
/* Pump.fun coin payload (pure). Progress % is accepted ONLY if the API
   itself returns a finite progress number — reserves are never turned
   into an invented percentage. */
function parsePumpCoin(json) {
  if (!json || typeof json !== 'object' || !json.mint) return null;
  const progress = Number(json.progress);
  return {
    available: true, mint: json.mint,
    complete: typeof json.complete === 'boolean' ? json.complete : null,
    progressPct: Number.isFinite(progress) && progress >= 0 && progress <= 100
      ? progress : null,
    creator: json.creator || null,
    createdAt: Number.isFinite(Number(json.created_timestamp))
      ? Number(json.created_timestamp) / 1000 : null,
  };
}
async function fetchPumpCoin(mint) {
  try {
    const res = await fetch('https://frontend-api-v3.pump.fun/coins/' +
      encodeURIComponent(mint), { headers: { Accept: 'application/json' } });
    if (!res.ok) return { available: false,
      reason: 'Pump.fun API HTTP ' + res.status + ' — no coin data returned, curve % not invented' };
    const parsed = parsePumpCoin(await res.json());
    return parsed || { available: false,
      reason: 'Pump.fun API returned an unrecognised payload — curve % not invented' };
  } catch (e) {
    return { available: false,
      reason: 'Pump.fun API unreachable (' + (e && e.message ? e.message : 'network error') + ') — curve % not invented' };
  }
}

/* ---- Early-buyer sniper window (young tokens, strict bounds) ---- */
function earlyBuyerBounds({ reachedStart, totalSignatures, firstBlockTime, nowSec } = {}) {
  const now = nowSec || Date.now() / 1000;
  const reasons = [];
  if (!reachedStart)
    reasons.push('signature paging did not reach the first transaction, so the true launch window is not in hand');
  if (!Number.isFinite(totalSignatures) || totalSignatures > EARLY_BUYER_MAX_TOTAL_SIGS)
    reasons.push(`total mint signatures in the paged window exceed the ${EARLY_BUYER_MAX_TOTAL_SIGS} bound (busy token)`);
  const ageDays = firstBlockTime ? (now - firstBlockTime) / 86400 : null;
  if (ageDays === null) reasons.push('first transaction time unknown');
  else if (ageDays > EARLY_BUYER_MAX_AGE_DAYS)
    reasons.push(`token is ${ageDays.toFixed(1)}d old, beyond the ${EARLY_BUYER_MAX_AGE_DAYS}d young-token bound`);
  return { withinBounds: reasons.length === 0, reasons, ageDays,
    bounds: `Bounds: first transaction reached, ≤${EARLY_BUYER_MAX_TOTAL_SIGS} total mint signatures, first tx ≤${EARLY_BUYER_MAX_AGE_DAYS}d old, earliest ${EARLY_BUYER_PARSED_CAP} transactions parsed.` };
}
/* Buy evidence in one parsed tx (pure): a signer/fee-payer whose mint
   balance rose while SOL or another token fell. Signer requirement keeps
   pool vaults (which receive the mint on every sell) out of the buyer set. */
function extractEarlyBuys(tx, mint, sigMeta) {
  if (!tx || !tx.meta || tx.meta.err) return [];
  const keys = ((tx.transaction && tx.transaction.message &&
    tx.transaction.message.accountKeys) || [])
    .map((k) => (typeof k === 'string' ? { pubkey: k } : k));
  const signers = new Set(keys.filter((k) => k.signer).map((k) => k.pubkey));
  if (keys.length) signers.add(keys[0].pubkey);
  const deltas = new Map(); // owner -> Map mint -> delta
  const add = (list, sign) => (list || []).forEach((b) => {
    if (!b.owner) return;
    if (!deltas.has(b.owner)) deltas.set(b.owner, new Map());
    const byMint = deltas.get(b.owner);
    const amt = (b.uiTokenAmount && b.uiTokenAmount.uiAmount) || 0;
    byMint.set(b.mint, (byMint.get(b.mint) || 0) + sign * amt);
  });
  add(tx.meta.postTokenBalances, +1);
  add(tx.meta.preTokenBalances, -1);
  const out = [];
  for (const [owner, byMint] of deltas) {
    const received = byMint.get(mint) || 0;
    if (received <= 1e-9 || !signers.has(owner)) continue;
    const idx = keys.findIndex((k) => k.pubkey === owner);
    let solDelta = 0;
    if (idx >= 0 && tx.meta.preBalances && tx.meta.postBalances) {
      solDelta = (tx.meta.postBalances[idx] - tx.meta.preBalances[idx]) / 1e9;
      if (idx === 0 && tx.meta.fee) solDelta += tx.meta.fee / 1e9;
    }
    const otherOut = [...byMint.entries()]
      .some(([m, v]) => m !== mint && v < -1e-9);
    if (!(solDelta < -0.00001 || otherOut)) continue;
    out.push({ buyer: owner, amount: received,
      solSpent: solDelta < 0 ? Math.abs(solDelta) : null,
      slot: sigMeta && sigMeta.slot !== undefined ? sigMeta.slot : tx.slot,
      blockTime: sigMeta && sigMeta.blockTime ? sigMeta.blockTime : tx.blockTime,
      signature: sigMeta && sigMeta.signature ? sigMeta.signature
        : (tx.transaction.signatures || [])[0] || null });
  }
  return out;
}
function earlyBuyerAnalysis(events, { topHolderOwners, freshOwners } = {}) {
  const rows = (events || []).filter((e) => e && e.buyer && e.amount > 0)
    .slice().sort((a, b) => (a.slot || 0) - (b.slot || 0) ||
      (a.blockTime || 0) - (b.blockTime || 0));
  if (!rows.length) return { available: false, events: [],
    verdict: 'No signer buy evidence in the parsed earliest transactions (creation/liquidity/other activity may dominate them). That does not rule out sniping outside the parsed window.' };
  const byBuyer = new Map();
  rows.forEach((e) => {
    const prev = byBuyer.get(e.buyer) || { buyer: e.buyer, amount: 0, buys: 0,
      solSpent: 0, firstSlot: e.slot, firstAt: e.blockTime, signature: e.signature };
    prev.amount += e.amount; prev.buys++;
    prev.solSpent += e.solSpent || 0;
    byBuyer.set(e.buyer, prev);
  });
  const buyers = [...byBuyer.values()].sort((a, b) => b.amount - a.amount);
  const totalAmount = rows.reduce((a, e) => a + e.amount, 0);
  const share = (list) => totalAmount > 0
    ? list.reduce((a, b) => a + b.amount, 0) / totalAmount * 100 : null;
  const slotCounts = new Map();
  rows.forEach((e) => slotCounts.set(e.slot, (slotCounts.get(e.slot) || 0) + 1));
  const maxSameSlot = Math.max(...slotCounts.values());
  const firstAt = rows[0].blockTime || null;
  const within60 = firstAt
    ? rows.filter((e) => e.blockTime && e.blockTime - firstAt <= 60) : [];
  const topSet = new Set(topHolderOwners || []);
  const freshSet = new Set(freshOwners || []);
  const stillTop = buyers.filter((b) => topSet.has(b.buyer));
  const freshOverlap = buyers.filter((b) => freshSet.has(b.buyer));
  const top1Share = share(buyers.slice(0, 1));
  const top5Share = share(buyers.slice(0, 5));
  const clustered = maxSameSlot >= 3 || (within60.length >= 5 &&
    share(within60.map((e) => ({ amount: e.amount }))) >= 50);
  return { available: true, events: rows, buyers, buyerCount: buyers.length,
    buyCount: rows.length, totalAmount, top1Share, top5Share,
    maxSameSlot, within60Count: within60.length,
    within60Share: share(within60.map((e) => ({ amount: e.amount }))),
    stillTopCount: stillTop.length,
    stillTopShare: share(stillTop),
    freshOverlapCount: freshOverlap.length, clustered,
    verdict: `${rows.length} early buy(s) by ${buyers.length} signer wallet(s) in the parsed launch window; top buyer took ${top1Share.toFixed(1)}% of early buy amount, top 5 took ${top5Share.toFixed(1)}%, max ${maxSameSlot} buy(s) in one slot, ${within60.length} within 60s of the first parsed buy` +
      (topSet.size ? `; ${stillTop.length} early buyer(s) are still in the current top-holder list` : '') +
      (freshSet.size ? `; ${freshOverlap.length} overlap the fresh-wallet sample` : '') +
      `. ${clustered ? 'Clustering/concentration is consistent with sniped or bundled entry — also possible in a hot fair launch. ' : ''}Pattern only: no bundler is named and funding sources are not proven here.` };
}
async function fetchEarlyBuyers(mint, earliest, rc) {
  const bounds = earlyBuyerBounds({
    reachedStart: !!(earliest && earliest.reachedStart),
    totalSignatures: earliest ? earliest.fetched : null,
    firstBlockTime: earliest && earliest.earliestSig
      ? earliest.earliestSig.blockTime : null });
  if (!bounds.withinBounds) {
    return { available: false, refused: true, bounds: bounds.bounds,
      verdict: 'Early-buyer window not run — ' + bounds.reasons.join('; ') +
        '. SOLWATCH refuses to extrapolate launch buyers for old/busy tokens from a partial window.' };
  }
  const window = (earliest.earliestWindow || []).slice(0, EARLY_BUYER_PARSED_CAP);
  const events = [];
  let parsed = 0;
  for (const sig of window) {
    if (sig.err) continue;
    try {
      const tx = await rpc('getTransaction', [sig.signature,
        { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }],
        { cacheMs: 3600000 });
      parsed++;
      events.push(...extractEarlyBuys(tx, mint, sig));
    } catch { /* unreachable tx stays uncounted; verdict bounds say parsed count */ }
  }
  const analysis = earlyBuyerAnalysis(events, {
    topHolderOwners: ((rc && rc.topHolders) || []).map((h) => h.owner).filter(Boolean) });
  return { ...analysis, refused: false, bounds: bounds.bounds,
    parsedCount: parsed,
    verdict: analysis.verdict + ` Parsed ${parsed} of the earliest ${window.length} transaction(s).` };
}
function earlyBuyerHtml(early, symbol) {
  if (!early) return '';
  if (!early.available) {
    return `<h3>Early-buyer sniper window <span class="muted">(Phase 7, young tokens only)</span></h3>
      <div class="empty">${esc(early.verdict)}</div>
      <p class="hint">${esc(early.bounds || '')}</p>`;
  }
  const rows = early.buyers.slice(0, 8).map((b) => `
    <div class="watch-item"><div>
      <strong class="mono"><a href="${esc(solscanAccount(b.buyer))}" target="_blank" rel="noopener">${esc(short(b.buyer))} ↗</a></strong>
      <small>${fmtNum(b.amount)} ${esc(symbol || 'tokens')} in ${b.buys} buy(s)${b.solSpent ? ' · ~' + fmtNum(b.solSpent, 3) + ' SOL spent (fee-adjusted)' : ''} · slot ${b.firstSlot !== null && b.firstSlot !== undefined ? Number(b.firstSlot).toLocaleString() : '—'} · ${esc(fmtDate(b.firstAt))}</small>
      ${b.signature ? `<br><small><a href="${esc(solscanTx(b.signature))}" target="_blank" rel="noopener">first buy tx ↗</a></small>` : ''}
    </div>
    <button type="button" class="btn ghost" data-watch-wallet="${esc(b.buyer)}" data-watch-label="early buyer">👁 Watch</button></div>`).join('');
  return `<h3>Early-buyer sniper window <span class="muted">(Phase 7, pattern not proof)</span></h3>
    ${cardsHtml([['Early buyers', String(early.buyerCount), '', early.buyCount + ' buy(s) parsed'],
      ['Top-1 / top-5 share', early.top1Share.toFixed(1) + '% / ' + early.top5Share.toFixed(1) + '%', early.clustered ? 'warn' : '', 'of early buy amount'],
      ['Max buys in one slot', String(early.maxSameSlot), early.maxSameSlot >= 3 ? 'warn' : '', early.within60Count + ' within 60s'],
      ['Still top holders', String(early.stillTopCount), '', 'overlap with RugCheck top list']])}
    <p class="hint">${esc(early.verdict)}</p>${rows}
    <p class="hint">${esc(early.bounds || '')}</p>`;
}

/* ---- Scoreboard auto-outcome judging (pure) ---- */
function judgeAlertOutcome(alert, later) {
  if (!alert || !later || !(later.at > alert.at))
    return { kind: 'unresolved', leadHours: null,
      outcome: 'unresolved — no later scan of this mint on this device' };
  const leadHours = (later.at - alert.at) / 3600000;
  const priceDrop = Number.isFinite(alert.priceUsd) && alert.priceUsd > 0 &&
    Number.isFinite(later.priceUsd)
    ? (later.priceUsd - alert.priceUsd) / alert.priceUsd * 100 : null;
  const liqDrop = Number.isFinite(alert.liquidityUsd) && alert.liquidityUsd > 0 &&
    Number.isFinite(later.liquidityUsd)
    ? (later.liquidityUsd - alert.liquidityUsd) / alert.liquidityUsd * 100 : null;
  const danger = (Number.isFinite(later.risk) && later.risk >= 60) ||
    (priceDrop !== null && priceDrop <= -30) ||
    (liqDrop !== null && liqDrop <= -50);
  const moveNote = [priceDrop !== null ? 'price ' + fmtPct(priceDrop) + ' since alert' : null,
    liqDrop !== null ? 'liquidity ' + fmtPct(liqDrop) + ' since alert' : null]
    .filter(Boolean).join(', ');
  if (danger)
    return { kind: 'caught', leadHours, priceDrop, liqDrop,
      outcome: `caught — later scan risk ${later.risk ?? '—'}/100${moveNote ? ' (' + moveNote + ')' : ''}; danger confirmed after the alert` };
  if (Number.isFinite(later.risk) && later.risk < 40)
    return { kind: 'false-alarm', leadHours, priceDrop, liqDrop,
      outcome: `possible false alarm — later scan risk ${later.risk}/100${moveNote ? ' (' + moveNote + ')' : ''}; kept on board, not hidden` };
  return { kind: 'unresolved', leadHours, priceDrop, liqDrop,
    outcome: `unresolved — later scan risk ${later.risk ?? '—'}/100 still elevated${moveNote ? ' (' + moveNote + ')' : ''}; neither confirmed danger nor cleared` };
}

/* ===================== 12 sophisticated modules ===================== */
/* Every roadmap item is tappable. Live/partial items jump to the working
   feature; planned items open an honest detail screen saying they are not
   built yet and naming the dependency that unlocks them. No dead clicks. */
const ROADMAP_MODULES = [
  {
    id: 'dev-reputation', number: 1, title: 'Dev Reputation Score',
    status: 'partial', statusLabel: 'Partial · heuristic runs live',
    phase: 'Phase 9 indexed-confirmed sell evidence + Phase 7 launch history live → sell-speed/holder outcomes next',
    summary: 'Caution score from observed behaviour plus a bounded launch-history sample (DAS creator/authority, DexScreener outcomes).',
    does: 'Scores how cautiously to treat a dev wallet. The full version will show past launches, collapses, sell speed and holder outcomes so a serial rugger is flagged when a new coin is pasted.',
    dataSource: 'Parsed recent wallet transactions plus Helius DAS getAssetsByCreator/getAssetsByAuthority through the SOLWATCH proxy (latest 20 assets per lookup, fungible outcomes DexScreener-checked in batch), with a bounded parsed-transaction mint-creation fallback if DAS is unavailable.',
    liveNow: 'Wallet scans show the behaviour heuristic; this screen adds Phase 7 launch history: created assets from DAS creator/authority lookups, each fungible launch classified still trading (≥$10k deepest-pool liquidity) / illiquid / no pair found, folded into the caution score only with ≥3 checked launches. No pair found is never called a rug, and the sample bounds are stated on screen.',
    unlocks: 'Sell-speed per launch, holder outcomes, and launches under other wallets need deeper indexed history. Attribution stays confidence-labelled; a shared funder alone is never proof of the same operator.',
    action: { view: 'wallet', label: 'Open live reputation in Wallet →' },
  },
  {
    id: 'bundle-sniper', number: 2, title: 'Bundle & sniper detection',
    status: 'partial', statusLabel: 'Partial · burst heuristic + tappable insider graph live',
    phase: 'Phase 7 early-buyer window (young tokens) live → indexed funding tracing next',
    summary: 'Same-block, same-funder launch buyers and their hidden share of supply.',
    does: 'Finds wallets that bought in the launch block or first seconds and were funded from one source, then shows their combined supply share as a pattern with transaction evidence.',
    dataSource: 'Today: earliest mint signatures from Solana public RPC (bounded paging) plus RugCheck top holders, creator field and insider networks (parsed defensively; unrecognised shape = UNKNOWN edges). Full version: Helius parsed transactions around pool creation at slot level, funding-source tracing and holder balances.',
    liveNow: 'Token scans and this screen run the launch-burst heuristic when the window covers launch, draw the tappable insider graph, and (Phase 7, this screen) run an early-buyer sniper window for young tokens inside strict bounds — first tx reached, ≤300 total mint signatures, first tx ≤14d old, earliest 20 txs parsed: signer buy evidence only (pool vaults excluded), buyer count, top-1/top-5 share of early buy amount, same-slot/60s clustering, still-top-holder overlap. Outside the bounds it refuses with the reason stated. It never names a bundler or claims identity/collusion.',
    unlocks: 'Full bundle detection needs the Helius proxy/indexed history plus launch-transaction decoding and funding-source tracing. Public RPC paging is too slow and rate-limited for busy launches.',
    action: { view: 'scan', label: 'Open bundle heuristic in Scan →' },
  },
  {
    id: 'fresh-wallet-cluster', number: 3, title: 'Fresh-wallet cluster alarm',
    status: 'partial', statusLabel: 'Partial · sample cluster + common-funder check live',
    phase: 'Phase 6 bounded common-funder check live → Helius full-holder ages next',
    summary: 'Many brand-new wallets suddenly holding a large combined share of supply.',
    does: 'Checks whether top holders are newly created wallets and whether their combined supply share looks like a coordinated setup before those wallets start selling.',
    dataSource: 'Today: top-6 largest token accounts owner-resolved via public RPC getMultipleAccounts + bounded earliest-signature paging per owner, plus (Phase 6) one earliest-transaction fetch for up to 4 fresh owners to find a funder candidate (SOL transfer source, account creator, or fee payer — labelled by strength). Full version: Helius owner-resolved top 50–100 holders with wallet ages and indexed funding tracing.',
    liveNow: 'Every token scan owner-resolves a bounded top-6 holder sample, checks each owner wallet age (≤14d = fresh; lower-bound ages never counted fresh), and flags ≥3 fresh holding ≥10% or ≥2 fresh holding ≥20%. Phase 6 adds a bounded common-funder check: up to 4 fresh owners, 1 earliest-tx fetch each, grouped when 2+ share a funder candidate with combined % — pattern only, never proof of one operator (exchanges/launchpads fund many wallets), UNKNOWN when unreachable. Sample-limited and labelled; pool vaults can appear.',
    unlocks: 'Helius unlocks the full version: owner-resolved top 50–100 holders, exact first-activity ages, and vault/program exclusion so the sample limit and pool-vault noise disappear.',
    action: { view: 'scan', label: 'Open fresh-cluster check in Scan →' },
  },
  {
    id: 'smart-money-overlap', number: 4, title: 'Smart-money overlap',
    status: 'partial', statusLabel: 'Partial · overlap check live',
    phase: 'Phase 4 basic live → derived PnL set next',
    summary: 'Proven wallets buying while a dev distributes — a signal clash worth alerting.',
    does: 'Compares recent buyers of a scanned token with wallets that have proven trading records, and flags overlap when smart money accumulates while developer-linked wallets distribute.',
    dataSource: 'Your watched wallets vs RugCheck top holders/creator plus classified recent buys/sells of this mint from shared memory, split indexer-confirmed (Phase 9 Helius SWAP typing) vs inferred swap-like. Derived PnL smart set: indexed swap history later.',
    liveNow: 'Runs live on this screen: paste a mint and SOLWATCH checks whether any of your watched wallets are top holders, the RugCheck creator field, or recent classified buyers/sellers of this mint, with tx receipts and confirmed-vs-inferred counts. Your list is user-chosen — not labelled proven smart money.',
    unlocks: 'A derived win-record set needs indexed swap history and careful PnL derivation (multi-hop, partial exits) before any wallet is called proven.',
    action: { view: 'wallet', label: 'Manage watched wallets →' },
  },
  {
    id: 'liquidity-lock-countdown', number: 5, title: 'Liquidity lock countdown',
    status: 'live', statusLabel: 'Live · lock countdown (RugCheck)',
    phase: 'Phase 4 live via RugCheck lockers → scheduled alerts next',
    summary: 'LP unlock date, amount and share of liquidity — alerted before unlock day.',
    does: 'Identifies liquidity-provider locks for a token pool, shows when locked liquidity can be withdrawn, how much is involved, and warns ahead of the unlock.',
    dataSource: 'RugCheck public API locker records (type, unlock date, USD locked estimate) plus DexScreener pool liquidity. Records without a date are labelled no-date, never assigned one.',
    liveNow: 'Runs live on this screen and in every token scan: locker count, locked USD and share of market liquidity, next dated unlock with day countdown, per-locker receipts. Unlock within 7 days fires an alert.',
    unlocks: 'Scheduled 7d/24h/1h push warnings need Phase 4 notifications; protocol-native decoding would replace the RugCheck dependency.',
    action: { view: 'scan', label: 'Open liquidity panel in Scan →' },
  },
  {
    id: 'holder-churn', number: 6, title: 'Holder churn velocity',
    status: 'partial', statusLabel: 'Partial · true top-holder snapshot churn live',
    phase: 'Phase 5 on-device snapshots live → server snapshots next',
    summary: 'How fast holder activity is rotating; fast churn plus dev selling can mean an exit is in progress.',
    does: 'Measures holder rotation over time. The full version compares holder snapshots so entries, exits and concentration changes are measured directly.',
    dataSource: 'Today: RugCheck top-holder lists snapshotted on-device per mint (last 5 kept) plus holder-count delta and the mint-signature activity proxy. Full version: server-side snapshots built from Helius data, shared across devices.',
    liveNow: 'Every token scan and this screen save a top-20 holder snapshot (owner, share %, insider flag, time) on this device. First scan honestly saves a baseline; later scans show who entered/left the top list and share changes with snapshot times, watch buttons and Solscan links. Leaving the top list is not proof of a full exit or sale. The activity-pace proxy still runs, labelled a proxy.',
    unlocks: 'Server-side snapshot storage (and Meko shared memory once its datapack is provisioned) would make churn history survive device changes and cover holders beyond the RugCheck top list; today snapshots are on-device only.',
    action: { view: 'scan', label: 'Open holder snapshots in Scan →' },
  },
  {
    id: 'cross-chain-dev-watch', number: 7, title: 'Cross-chain dev watch (Solana + BSC)',
    status: 'live', statusLabel: 'Live · basic cross-chain watch',
    phase: 'v1.5 live → Phase 3 BSC token/transfer decoding',
    summary: 'The same dev on Solana and BNB Smart Chain in one watch profile.',
    does: 'Lets you attach a dev’s BSC address to a Solana wallet watch, so movement on either chain can be checked from one place — useful for projects that exist on both chains.',
    dataSource: 'Solana public RPC for the Solana wallet; public BSC RPC eth_getBalance and eth_getTransactionCount for BNB balance and outgoing transaction count, with BscScan evidence links.',
    liveNow: 'Live in Wallet: add the optional BSC address and SOLWATCH shows the live BNB balance, outgoing transaction count and BscScan link, saved with the watchlist entry.',
    unlocks: 'BSC token holdings and transfer decoding come in Phase 3 with an indexer/API. The Solana↔BSC identity link remains user-asserted because the chains themselves do not prove both addresses belong to the same person.',
    action: { view: 'wallet', label: 'Open cross-chain watch in Wallet →' },
  },
  {
    id: 'launchpad-graduation', number: 8, title: 'Launchpad graduation watch',
    status: 'partial', statusLabel: 'Partial · graduation stage live',
    phase: 'Phase 7 GeckoTerminal pools + Pump.fun attempt live → curve % only if the pad reports it',
    summary: 'Bonding-curve progress with dev behaviour scored before migration.',
    does: 'Tracks launchpad coins approaching bonding-curve completion/graduation and scores the dev wallet’s behaviour before liquidity migrates to a DEX pool.',
    dataSource: 'RugCheck launchpad/deployPlatform fields, DexScreener pool types, GeckoTerminal token pools (public API, verified live), and one Pump.fun API attempt for pump-evidenced tokens. Pump.fun refused 404/530 on 23 Dec 2026, so bonding-curve % shows only if Pump.fun itself returns a progress number.',
    liveNow: 'Runs live on this screen and in token scans: pre-graduation vs graduated/migrated (incl. PumpSwap) vs no-launchpad-evidence stage, pool count/multi-pool, deepest GeckoTerminal reserve, oldest pool age, and graduation evidence links. UNKNOWN states labelled; no curve % invented.',
    unlocks: 'Exact curve progress needs a working launchpad API/account decoder per pad; dev launch history runs via module 1.',
    action: { view: 'scan', label: 'Open in Scan →' },
  },
  {
    id: 'dump-replay', number: 9, title: 'Dump replay',
    status: 'partial', statusLabel: 'Partial · evidence replay + real price context live',
    phase: 'Phase 9 indexed wallet-event grades + Phase 5 price alignment live → point-in-time backtest next',
    summary: 'Replay a past rug minute by minute as warnings would have fired.',
    does: 'Reconstructs a historical token collapse in timestamp order and shows which SOLWATCH warnings would have fired using only information available at each moment.',
    dataSource: 'Pool creation, earliest reached mint tx, DexScreener price windows, stored SOLWATCH alerts/scans incl. watched-wallet events with Phase 9 evidence grades (indexer-confirmed vs inferred), recent mint signatures, plus GeckoTerminal public hourly OHLCV (no key, last 48 candles) for the deepest pool.',
    liveNow: 'Runs live on this screen: timestamped evidence timeline with real GeckoTerminal hourly pool candles (sparkline, window change/range) and each event aligned to the latest candle close at-or-before it — no look-ahead. Events outside the 48h candle window show price UNKNOWN; if GeckoTerminal is unavailable/rate-limited the timeline is kept with an honest fallback label. Still a reconstruction, not a point-in-time backtest.',
    unlocks: 'True replay needs indexed history plus point-in-time state reconstruction without look-ahead bias.',
    action: { view: 'alerts', label: 'Open alerts & memory →' },
  },
  {
    id: 'ai-analyst', number: 10, title: 'AI Analyst with receipts',
    status: 'partial', statusLabel: 'Partial · receipts analyst live (rule-based, compare/changed/insiders)',
    phase: 'Phase 9 confirmed-vs-inferred swap answers + Phase 6 compare/changed/insiders live → LLM over evidence store next',
    summary: 'Ask why a coin is risky and get answers only from linked on-chain evidence.',
    does: 'Answers questions such as “Why is this coin risky?” or “What did the dev do in the last hour?” using SOLWATCH’s verified scan, alert and memory evidence, with transaction signatures attached to claims.',
    dataSource: 'Live scan evidence only: risk factors, authorities, DexScreener liquidity, RugCheck lockers/insiders/holders/risks, launchpad stage, stored watched-wallet swap events split indexer-confirmed vs inferred — each line receipt-linked.',
    liveNow: 'Runs live on this screen: why risky, lock/liquidity, dev/creator, launchpad, plus Phase 6 “compare <mintA> vs <mintB>” (side-by-side factor rows, UNKNOWN never filled), “what changed?” (holder-snapshot diff + score/liquidity/holder deltas vs your last full scan, honest baseline if none), and “who are the insiders / biggest holders?” (top holders, insider flags, graph). Quick-question chips included. Rule-based, explicitly not an LLM; unknown questions get an honest list of what it can answer instead of a guess.',
    unlocks: 'A language model constrained to cite evidence IDs comes after the server evidence store; guardrail stays: no evidence, no claim.',
    action: { view: 'scan', label: 'Open in Scan →' },
  },
  {
    id: 'exposure-guard', number: 11, title: 'Exposure guard',
    status: 'live', statusLabel: 'Live · risk ranking',
    phase: 'v1.5 live → Phase 6 Live Watch re-scoring while app open',
    summary: 'Your watched tokens ranked by danger, riskiest position first.',
    does: 'Ranks watchlist tokens by their last SOLWATCH risk score so the position needing attention is always at the top. Unscanned tokens stay labelled unknown, never assumed safe.',
    dataSource: 'Watchlist tokens and their last on-device SOLWATCH risk scores. Later: scheduled live re-scans and optional user-entered position sizes, without wallet connection.',
    liveNow: 'Live now: scanned watchlist tokens are ranked riskiest-first with one-tap re-scan; unscanned tokens are shown as unknown. Phase 6 Live Watch (Watchlist tab) also re-scores watchlist tokens sequentially while the app stays open and alerts on crossing into High/Critical or a 15+ point jump — while-open only, not a 24/7 server.',
    unlocks: 'Phase 8 backend Telegram alerts are live (Worker cron polling about every 2 minutes, registration verified; first movement alert pending a registered wallet transacting) with Phase 9 confirmed/inferred titles. Position-size weighting is not built yet.',
    action: { view: 'watchlist', label: 'Open Watchlist →' },
  },
  {
    id: 'alert-lead-time-scoreboard', number: 12, title: 'Alert lead-time scoreboard',
    status: 'partial', statusLabel: 'Partial · on-device scoreboard live',
    phase: 'Phase 7 auto-outcomes live → public track record next',
    summary: 'How early warnings fired versus actual dumps — including misses and false alarms.',
    does: 'Publishes SOLWATCH’s warning track record: alert time, outcome, lead time, misses and false alarms, using an outcome definition fixed in advance.',
    dataSource: 'Stored on-device alerts judged against later scans of the same mint. Phase 7 Live Watch token alerts record price/risk/liquidity at alert time; outcome = caught (later risk ≥60, price ≤−30%, or liquidity ≤−50%), possible false alarm (later risk <40 without collapse), or unresolved.',
    liveNow: 'Runs live on this screen: caught / possible-false-alarm / unresolved counts plus every stored alert with its judged outcome and lead time. False alarms stay on the board; unresolved (incl. still-elevated) is never counted as a win. On-device only.',
    unlocks: 'Public scoreboard needs persistent server-side alerts plus a fixed outcome definition from price/liquidity history.',
    action: { view: 'alerts', label: 'Open alerts feed →' },
  },
];

/* ---- module runner UI: every detail screen runs live ---- */
function moduleDefaultInput(m) {
  const tokenMint = (lastTokenReport && lastTokenReport.mint) ||
    ((Watchlist.read().find((x) => x.kind === 'token') || {}).address) || SAMPLE_BONK_MINT;
  const wallet = (lastWalletReport && lastWalletReport.wallet) ||
    ((Watchlist.read().find((x) => x.kind === 'wallet') || {}).address) || '';
  if (['dev-reputation', 'cross-chain-dev-watch'].includes(m.id))
    return { label: 'Wallet address', value: wallet, placeholder: 'Paste dev/trader wallet' };
  if (['exposure-guard', 'alert-lead-time-scoreboard'].includes(m.id)) return null;
  return { label: 'Token mint', value: tokenMint, placeholder: 'Paste token mint' };
}
function moduleRunnerHtml(m) {
  const input = moduleDefaultInput(m);
  return `<div class="module-runner">
    <h4>▶ Run it live</h4>
    ${input ? `<label class="sr" for="moduleInput">${esc(input.label)}</label>
      <input id="moduleInput" type="text" spellcheck="false" autocomplete="off"
        value="${esc(input.value)}" placeholder="${esc(input.placeholder)}">` : ''}
    ${m.id === 'cross-chain-dev-watch' ? `<label class="sr" for="moduleBscInput">BSC address (optional)</label>
      <input id="moduleBscInput" type="text" spellcheck="false"
        autocomplete="off" placeholder="BSC address 0x… (optional)">` : ''}
    ${m.id === 'ai-analyst' ? `<label class="sr" for="moduleQuestion">Analyst question</label>
      <input id="moduleQuestion" type="text"
        placeholder="Ask: why risky? what changed? who are the insiders? compare A vs B" value="Why is this coin risky?">
      <label class="sr" for="moduleCompareInput">Compare against token mint (optional)</label>
      <input id="moduleCompareInput" type="text" spellcheck="false" autocomplete="off"
        placeholder="Compare against mint (optional — for “compare” questions)">
      <div class="analyst-chips" role="group" aria-label="Quick analyst questions">
        <button type="button" class="chip" data-analyst-q="Why is this coin risky?">Why risky?</button>
        <button type="button" class="chip" data-analyst-q="What changed since my last scan?">What changed?</button>
        <button type="button" class="chip" data-analyst-q="Who are the insiders and biggest holders?">Insiders / biggest holders</button>
        <button type="button" class="chip" data-analyst-q="Compare this token vs the compare mint">Compare</button>
        <button type="button" class="chip" data-analyst-q="When does liquidity unlock?">Lock / unlock</button>
      </div>
      <p class="hint">Rule-based analyst with receipts — not an LLM. It answers only from live SOLWATCH evidence; unknown questions get a list of what it can answer.</p>` : ''}
    <button type="button" class="btn primary" id="moduleRunBtn">Run ${esc(m.title)}</button>
    <div id="moduleRunResult" aria-live="polite"></div>
  </div>`;
}
const cardsHtml = (cards) => `<div class="cards">${cards.map((c) =>
  `<div class="card"><label>${esc(c[0])}</label><div class="big ${c[2] || ''}">${esc(c[1])}</div><small>${esc(c[3] || '')}</small></div>`).join('')}</div>`;
async function tokenBundle(mint) {
  const [dex, rc, gecko] = await Promise.all([fetchDexScreener(mint),
    fetchRugCheck(mint), fetchGeckoTokenPools(mint)]);
  const pumpEvidence = /pump$/i.test(mint) ||
    (rc && (/pump/i.test(rc.launchpad || '') ||
      /pump/i.test(rc.deployPlatform || ''))) ||
    (dex && dex.pairs.some((p) => /pump/i.test(p.dexId || '')));
  const pump = pumpEvidence ? await fetchPumpCoin(mint) : null;
  return { dex, rc, gecko, pump, lock: lpLockAnalysis(rc),
    insider: insiderAnalysis(rc),
    launchpad: launchpadAnalysis(rc, dex, gecko, pump) };
}
async function runModuleLive(m) {
  const out = document.querySelector('#moduleRunResult');
  const btn = document.querySelector('#moduleRunBtn');
  if (!out) return;
  btn.disabled = true;
  out.innerHTML = '<div class="loading"><span class="spinner"></span> Running on live data…</div>';
  try {
    const input = (document.querySelector('#moduleInput') || {}).value || '';
    const addr = input.trim();
    if (m.id === 'exposure-guard') {
      const ranked = rankExposure(Watchlist.read(), MemoryStore.read().scans);
      out.innerHTML = ranked.length ? ranked.map((r, i) =>
        `<div class="watch-item"><div><strong>#${i + 1} ${esc(r.symbol || r.label || short(r.address))}</strong><br><span class="addr">${esc(r.address)}</span></div>
        <span class="badge ${r.risk === null ? 'unknown' : r.risk >= 60 ? 'critical' : r.risk >= 40 ? 'warning' : 'ok'}">${r.risk === null ? 'UNKNOWN' : 'RISK ' + r.risk + '/100'}</span></div>`).join('')
        : '<div class="empty">No watchlist tokens yet — scan a token first, then exposure ranking runs here.</div>';
      return;
    }
    if (m.id === 'alert-lead-time-scoreboard') {
      const board = alertScoreboard(Alerts.read(), MemoryStore.read().scans);
      out.innerHTML = cardsHtml([['Alerts stored', String(board.total), '', 'on this device'],
        ['Caught', String(board.caught), board.caught ? 'good' : '', 'danger confirmed after alert'],
        ['Possible false alarms', String(board.falseAlarms), board.falseAlarms ? 'warn' : '', 'kept on board'],
        ['Unresolved', String(board.unresolved), '', 'never counted as wins'],
        ...board.bySeverity.map((s) => [s.sev, String(s.n), '', 'alerts'])]) +
        `<p class="hint">${esc(board.verdict)}</p>` +
        board.rows.slice(0, 10).map((r) => `<div class="alert ${esc(r.severity)}">
          <span class="badge ${esc(r.severity)}">${esc(r.severity.toUpperCase())}</span>
          <strong>${esc(r.title)}</strong><span>${esc(r.outcome)}${r.leadHours !== null ? ' · lead ' + r.leadHours.toFixed(1) + 'h to re-scan' : ''}</span><br>
          <small>${new Date(r.at).toLocaleString('en-GB')}${r.evidenceUrl ? ` · <a href="${esc(r.evidenceUrl)}" target="_blank" rel="noopener">evidence ↗</a>` : ''}</small></div>`).join('');
      return;
    }
    if (['dev-reputation', 'cross-chain-dev-watch'].includes(m.id)) {
      if (!isValidSolanaAddress(addr)) throw new Error('Paste a valid Solana wallet address first.');
      const bal = await rpc('getBalance', [addr]);
      const sigs = await rpc('getSignaturesForAddress', [addr, { limit: 20 }]).catch(() => []);
      const { classified } = await classifyWalletSignatures(addr, sigs.slice(0, 6));
      const act = activityScore(sigs);
      let holdingsCount = 0;
      /* Classic SPL + Token-2022, same as the wallet scan — SPL-only
         undercounted holdings (Token-2022 accounts were invisible). */
      for (const programId of ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
        'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']) {
        try { const h = await rpc('getTokenAccountsByOwner', [addr,
          { programId }, { encoding: 'jsonParsed' }]);
          holdingsCount += (h.value || []).filter((a) =>
            a.account.data.parsed.info.tokenAmount.uiAmount > 0).length;
        } catch { /* program may have no accounts / RPC limit — continue */ }
      }
      let launchHistory = null;
      if (m.id === 'dev-reputation') {
        try { launchHistory = await fetchLaunchHistory(addr); }
        catch { launchHistory = null; }
      }
      const rep = devReputation({ activity: act, classified, holdingsCount,
        sol: bal.value / 1e9, launchHistory });
      let extra = '';
      if (m.id === 'cross-chain-dev-watch') {
        const bscAddr = ((document.querySelector('#moduleBscInput') || {}).value || '').trim() ||
          ((Watchlist.read().find((x) => x.address === addr) || {}).bscAddress || '');
        if (bscAddr && isValidBscAddress(bscAddr)) {
          const bsc = await fetchBscWatch(bscAddr);
          let block = null;
          try { block = Number.parseInt((await bscRpc('eth_blockNumber', [])).result, 16); } catch { /* */ }
          extra = cardsHtml([['BSC balance', fmtNum(bsc.balanceBnb, 4) + ' BNB', '', short(bscAddr)],
            ['BSC outgoing tx', bsc.txCount === null ? '—' : String(bsc.txCount), '', 'nonce'],
            ['BSC block', block === null ? '—' : block.toLocaleString(), '', 'live head']]) +
            `<p class="hint">Identity link user-asserted, not proven. <a href="${esc(bscscanAccount(bscAddr))}" target="_blank" rel="noopener">BscScan ↗</a></p>`;
        } else extra = '<div class="empty">Add a BSC address above (or save one in Wallet watch) to run the BSC side live.</div>';
      }
      out.innerHTML = cardsHtml([['Reputation caution', rep.score + '/100', rep.score >= 60 ? 'bad' : rep.score >= 35 ? 'warn' : 'good', rep.grade],
        ['SOL balance', fmtNum(bal.value / 1e9, 4), '', 'live RPC'],
        ['Activity', act.score + '/100', '', act.verdict],
        ['Holdings', String(holdingsCount), '', 'SPL + Token-2022 positions > 0']]) +
        rep.factors.map((f) => `<div class="factor"><div class="row"><strong>${esc(f.name)}</strong><span>${f.points} pts</span></div><p>${esc(f.evidence)}</p></div>`).join('') +
        `<p class="hint">${esc(rep.disclaimer)} Transfer ≠ sale in every classification above.</p>` +
        (launchHistory ? launchHistoryHtml(launchHistory)
          : m.id === 'dev-reputation'
            ? '<div class="empty">Launch history could not be fetched this run (DAS and fallback both failed) — scored without it, not assumed clean.</div>' : '') + extra;
      bindLaunchScanButtons(out);
      return;
    }
    // Token modules. Analyst first: compare/unknown questions can be
    // answered from addresses typed in the question itself.
    if (m.id === 'ai-analyst') {
      await runAnalystModule(addr, out);
      return;
    }
    if (!isValidSolanaAddress(addr)) throw new Error('Paste a valid Solana token mint first.');
    const { dex, rc, lock, insider, launchpad } = await tokenBundle(addr);
    const symbol = dex ? dex.deepest.baseToken.symbol : (rc && rc.tokenMeta ? rc.tokenMeta.symbol : short(addr));
    if (m.id === 'liquidity-lock-countdown') {
      out.innerHTML = cardsHtml([['Lock status', lock.lockStatus, lock.lockerCount ? 'good' : 'warn', 'RugCheck lockers'],
        ['Locked value', lock.available ? fmtUsd(lock.totalLockedUsd) : '—', '', lock.lockedPct !== null && lock.lockedPct !== undefined ? lock.lockedPct.toFixed(1) + '% of market liquidity' : ''],
        ['Next unlock', lock.nextUnlock ? fmtDate(lock.nextUnlock.unlockDate) : 'None dated', lock.daysToUnlock !== null && lock.daysToUnlock < 7 ? 'bad' : '', lock.daysToUnlock !== null ? Math.ceil(lock.daysToUnlock) + 'd countdown' : 'no future date in records'],
        ['Lockers', String(lock.lockerCount ?? 0), '', (lock.noDateCount || 0) + ' without date']]) +
        (lock.lockers || []).slice(0, 8).map((l) => `<div class="watch-item"><div><strong>${esc(l.type)}</strong><br>
          <small>${l.unlockDate ? 'unlocks ' + esc(fmtDate(l.unlockDate)) : 'no unlock date in record'} · ${fmtUsd(l.usdcLocked)}</small></div>
          ${l.uri ? `<a class="btn ghost" href="${esc(l.uri)}" target="_blank" rel="noopener">Locker ↗</a>` : ''}</div>`).join('') +
        `<p class="hint">${esc(lock.verdict)} <a href="${esc(rugcheckUrl(addr))}" target="_blank" rel="noopener">RugCheck receipt ↗</a></p>`;
      return;
    }
    if (m.id === 'bundle-sniper') {
      const earliest = await fetchEarliestMintEvidence(addr, dex);
      const bundle = bundleHeuristic({ sigs: earliest.earliestWindow,
        pairCreatedAt: dex && dex.deepest.pairCreatedAt ? dex.deepest.pairCreatedAt / 1000 : null,
        reachedStart: earliest.reachedStart });
      const early = await fetchEarlyBuyers(addr, earliest, rc);
      out.innerHTML = bundleHtml(bundle) + earlyBuyerHtml(early, symbol) + cardsHtml([
        ['Insider-flagged top holders', insider.available ? insider.insiderCount + ' (' + insider.insiderPct.toFixed(2) + '%)' : '—', insider.insiderCount ? 'bad' : 'good', 'RugCheck graph'],
        ['Top-10 share', insider.available ? insider.top10Pct.toFixed(1) + '%' : '—', '', 'RugCheck top holders'],
        ['Graph insiders', insider.graphInsiders === null || insider.graphInsiders === undefined ? '—' : String(insider.graphInsiders), '', 'detected networks: ' + (insider.networkCount ?? '—')]]) +
        `<p class="hint">${esc(insider.verdict)} <a href="${esc(rugcheckUrl(addr))}" target="_blank" rel="noopener">RugCheck receipt ↗</a></p>` +
        insiderGraphHtml(buildInsiderGraph({ mint: addr, symbol, rc }), 'module-bundle');
      bindInsiderGraph(out, 'module-bundle', symbol);
      bindWatchButtons(out, symbol);
      return;
    }
    if (m.id === 'fresh-wallet-cluster') {
      let holders = null, supplyUi = null;
      try { holders = (await rpc('getTokenLargestAccounts', [addr])).value; } catch { /* */ }
      try { supplyUi = (await rpc('getTokenSupply', [addr])).value.uiAmount; } catch { /* */ }
      const fresh = await fetchFreshWalletCluster(holders, supplyUi);
      out.innerHTML = freshClusterHtml(fresh) +
        `<p class="hint">RugCheck holder count: ${rc && rc.totalHolders ? rc.totalHolders.toLocaleString() : 'unavailable'} · top-10 ${insider.available ? insider.top10Pct.toFixed(1) + '%' : '—'}. <a href="${esc(rugcheckUrl(addr))}" target="_blank" rel="noopener">Receipt ↗</a></p>`;
      bindWatchButtons(out, symbol);
      return;
    }
    if (m.id === 'smart-money-overlap') {
      const overlap = smartMoneyOverlap({ mint: addr, watchItems: Watchlist.read(),
        scans: MemoryStore.read().scans, rc });
      out.innerHTML = cardsHtml([['Watched wallets', String(overlap.watchedCount), '', 'your list'],
        ['Overlaps', String(overlap.hits.length), overlap.hits.length ? 'warn' : 'good', symbol],
        ['Creator', rc && rc.creator ? short(rc.creator) : '—', '', 'RugCheck attribution']]) +
        overlap.hits.map((r) => `<div class="watch-item"><div><strong>${esc(r.label)}</strong><br>
          <small>${r.topHolderPct !== null ? 'top holder ' + r.topHolderPct.toFixed(2) + '% · ' : ''}${r.isCreator ? 'creator field · ' : ''}${r.recentBuys} recent buy(s) (${r.confirmedBuys || 0} indexer-confirmed), ${r.recentSells} sell(s) (${r.confirmedSells || 0} indexer-confirmed) of this mint in classified scans</small></div>
          ${r.buySigs.length ? `<a class="btn ghost" href="${esc(solscanTx(r.buySigs[0]))}" target="_blank" rel="noopener">Buy tx ↗</a>` : ''}</div>`).join('') +
        `<p class="hint">${esc(overlap.verdict)}</p>`;
      return;
    }
    if (m.id === 'holder-churn') {
      const sigs = await rpc('getSignaturesForAddress', [addr, { limit: 20 }]).catch(() => []);
      const churn = churnProxy(sigs || []);
      const prev = MemoryStore.previousScan(addr);
      const delta = holderChurnDelta(prev && prev.totalHolders !== undefined
        ? { totalHolders: prev.totalHolders, at: prev.at } : null,
        rc && rc.totalHolders ? { totalHolders: rc.totalHolders, at: Date.now() } : null);
      const holderSnapshot = HolderSnapshots.record(addr, rc);
      out.innerHTML = cardsHtml([['Holders now', rc && rc.totalHolders ? rc.totalHolders.toLocaleString() : '—', '', 'RugCheck'],
        ['Holder-count delta', delta.available ? (delta.delta >= 0 ? '+' : '') + delta.delta.toLocaleString() : 'baseline', '', delta.available ? delta.perHour.toFixed(1) + '/h' : 'needs 2nd scan'],
        ['Top-list entered / left', holderSnapshot.diff.available
          ? holderSnapshot.diff.entered.length + ' / ' + holderSnapshot.diff.exited.length : 'baseline', '',
          holderSnapshot.diff.available ? holderSnapshot.diff.changed.length + ' share change(s)' : 'snapshot saved'],
        ['Activity pace', churn.available ? churn.ratePerHour.toFixed(1) + ' tx/h' : '—', '', 'mint signature proxy']]) +
        `<p class="hint">${esc(delta.verdict)} ${esc(churn.verdict)} Proxy ≠ holder change; the snapshot diff below is the real top-holder churn measure.</p>` +
        holderSnapshotHtml(holderSnapshot);
      bindWatchButtons(out, symbol);
      return;
    }
    if (m.id === 'launchpad-graduation') {
      out.innerHTML = cardsHtml([['Stage', launchpad.stage, '', 'evidence-based'],
        ['Launchpad', launchpad.launchpad || launchpad.deployPlatform || 'none found', '', 'RugCheck'],
        ['Pools observed', String(launchpad.poolCount || 0), launchpad.multiPool ? 'warn' : '', (launchpad.dexIds.join(', ') || 'none') + ' · DexScreener+GeckoTerminal'],
        ['Deepest reserve (Gecko)', launchpad.deepestReserveUsd !== null && launchpad.deepestReserveUsd !== undefined ? fmtUsd(launchpad.deepestReserveUsd) : 'UNKNOWN', '', launchpad.geckoReason || 'GeckoTerminal token pools'],
        ['Oldest pool age', launchpad.deepestPoolAgeDays !== null && launchpad.deepestPoolAgeDays !== undefined ? (launchpad.deepestPoolAgeDays < 1 ? Math.round(launchpad.deepestPoolAgeDays * 24) + 'h' : launchpad.deepestPoolAgeDays.toFixed(1) + 'd') : 'UNKNOWN', '', launchpad.oldestPoolAt ? fmtDate(launchpad.oldestPoolAt) : 'no pool time evidence'],
        ['Bonding-curve %', launchpad.curveProgressPct !== null && launchpad.curveProgressPct !== undefined ? launchpad.curveProgressPct.toFixed(1) + '%' : 'UNKNOWN', '', launchpad.curveProgressPct !== null && launchpad.curveProgressPct !== undefined ? 'reported by Pump.fun API' : 'not reported by the pad — not invented'],
        ['Liquidity', dex && dex.deepest.liquidity ? fmtUsd(dex.deepest.liquidity.usd) : '—', '', 'DexScreener deepest pool']]) +
        `<p class="hint">${esc(launchpad.verdict)} Dev check: paste the creator wallet into module #1 for launch history. <a href="${esc(rugcheckUrl(addr))}" target="_blank" rel="noopener">RugCheck receipt ↗</a> · <a href="https://www.geckoterminal.com/solana/tokens/${esc(addr)}" target="_blank" rel="noopener">GeckoTerminal pools ↗</a></p>`;
      return;
    }
    if (m.id === 'dump-replay') {
      const [earliest, sigs] = await Promise.all([fetchEarliestMintEvidence(addr, dex),
        rpc('getSignaturesForAddress', [addr, { limit: 10 }]).catch(() => [])]);
      const replay = dumpReplayTimeline({ mint: addr, dex, earliest, sigs,
        alerts: Alerts.read(), scans: MemoryStore.read().scans });
      const gecko = await fetchGeckoOhlcv(dex && dex.deepest ? dex.deepest.pairAddress : null);
      const events = alignEventsWithPrice(replay.events,
        gecko.available ? gecko.candles : []);
      out.innerHTML = dumpReplayPriceHtml(gecko, dex) +
        `<p class="hint">${esc(replay.verdict)}</p>` +
        events.map((e) => `<div class="alert info"><span class="badge info">${esc(e.kind.toUpperCase())}</span>
          <strong>${esc(e.title)}</strong><span>${esc(e.detail)}</span><br>
          <small>${esc(fmtDate(e.at))} · ${esc(timeAgo(e.at))} · pool close near event: ${e.priceClose !== null
            ? fmtUsd(e.priceClose) + ' (hourly candle ' + esc(fmtDate(e.priceAt)) + ', GeckoTerminal)'
            : 'UNKNOWN (outside candle window)'}${e.url ? ` · <a href="${esc(e.url)}" target="_blank" rel="noopener">evidence ↗</a>` : ''}</small></div>`).join('');
      if (gecko.available) {
        const closes = gecko.candles.map((c) => c.close);
        drawSpark(out.querySelector('#replaySpark'), closes,
          closes[closes.length - 1] >= closes[0]);
      }
      return;
    }
    out.innerHTML = '<div class="empty">Runner not wired for this module — that is a bug, not a feature.</div>';
  } catch (e) {
    out.innerHTML = `<div class="empty">Run failed: ${esc(e.message)} Nothing was faked to fill the gap.</div>`;
  } finally { btn.disabled = false; }
}

let selectedRoadmapModule = null;
function roadmapStatusBadgeClass(status) {
  return status === 'live' ? 'ok' : status === 'partial' ? 'warning' : 'info';
}
function renderRoadmapModules() {
  const list = document.querySelector('#roadmapList');
  if (!list) return;
  list.innerHTML = ROADMAP_MODULES.map((m) => `
    <li>
      <button type="button" class="roadmap-item" data-roadmap-module="${esc(m.id)}"
        aria-expanded="${selectedRoadmapModule === m.id ? 'true' : 'false'}"
        aria-controls="roadmapDetail">
        <span class="roadmap-item-main">
          <strong>${esc(m.title)}</strong>
          <small>${esc(m.summary)}</small>
        </span>
        <span class="badge ${roadmapStatusBadgeClass(m.status)}">${esc(m.statusLabel)}</span>
        <span class="roadmap-chevron" aria-hidden="true">›</span>
      </button>
    </li>`).join('');
  list.querySelectorAll('[data-roadmap-module]').forEach((button) => {
    button.addEventListener('click', () => openRoadmapModule(button.dataset.roadmapModule));
  });
}
function openRoadmapModule(id) {
  const m = ROADMAP_MODULES.find((item) => item.id === id);
  const detail = document.querySelector('#roadmapDetail');
  if (!m || !detail) return;
  selectedRoadmapModule = m.id;
  renderRoadmapModules();
  document.querySelector('#roadmapDetailKicker').textContent = `Module ${m.number} of 12`;
  document.querySelector('#roadmapDetailTitle').textContent = m.title;
  document.querySelector('#roadmapDetailBadges').innerHTML = `
    <span class="badge ${roadmapStatusBadgeClass(m.status)}">${esc(m.statusLabel)}</span>
    <span class="badge info">${esc(m.phase)}</span>`;
  const honestyTitle = m.status === 'partial' ? 'Runs live — read the limit' : 'Live today';
  document.querySelector('#roadmapDetailBody').innerHTML = `
    <div class="roadmap-facts">
      <div class="roadmap-fact wide"><label>What it does</label><p>${esc(m.does)}</p></div>
      <div class="roadmap-fact"><label>Status</label><p>${esc(m.statusLabel)}</p></div>
      <div class="roadmap-fact"><label>Phase</label><p>${esc(m.phase)}</p></div>
      <div class="roadmap-fact wide"><label>Data source</label><p>${esc(m.dataSource)}</p></div>
      <div class="roadmap-fact wide"><label>${m.status === 'planned' ? 'What exists today' : 'Live today'}</label><p>${esc(m.liveNow)}</p></div>
      <div class="roadmap-fact wide"><label>${m.status === 'planned' ? 'What unlocks it' : 'What comes next'}</label><p>${esc(m.unlocks)}</p></div>
    </div>
    <div class="roadmap-honesty"><strong>${honestyTitle}.</strong>
      This screen runs the module live above on real data; anything beyond the live scope stated is still planned and labelled.
    </div>`;
  document.querySelector('#roadmapDetailBody').innerHTML += moduleRunnerHtml(m);
  const runBtn = document.querySelector('#moduleRunBtn');
  if (runBtn) runBtn.addEventListener('click', () => { runModuleLive(m).catch(logAsyncError('module run')); });
  document.querySelectorAll('[data-analyst-q]').forEach((chip) =>
    chip.addEventListener('click', () => {
      const q = document.querySelector('#moduleQuestion');
      if (q) q.value = chip.dataset.analystQ;
      runModuleLive(m).catch(logAsyncError('module run'));
    }));
  const actions = document.querySelector('#roadmapDetailActions');
  actions.innerHTML = m.action
    ? `<button type="button" class="btn primary" data-roadmap-action="${esc(m.action.view)}">${esc(m.action.label)}</button>
       <button type="button" class="btn ghost" data-roadmap-close>Back to all 12 modules</button>`
    : `<button type="button" class="btn ghost" data-roadmap-close>Back to all 12 modules</button>`;
  const actionButton = actions.querySelector('[data-roadmap-action]');
  if (actionButton) actionButton.addEventListener('click', () => showView(actionButton.dataset.roadmapAction));
  actions.querySelector('[data-roadmap-close]').addEventListener('click', closeRoadmapModule);
  detail.hidden = false;
  detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
  document.querySelector('#roadmapDetailTitle').focus({ preventScroll: true });
  runModuleLive(m).catch(logAsyncError('module run')); // detail screens run live immediately, editable to re-run
}
function closeRoadmapModule() {
  const detail = document.querySelector('#roadmapDetail');
  if (detail) detail.hidden = true;
  const selected = selectedRoadmapModule;
  selectedRoadmapModule = null;
  renderRoadmapModules();
  const button = selected && document.querySelector(`[data-roadmap-module="${selected}"]`);
  if (button) {
    button.scrollIntoView({ behavior: 'smooth', block: 'center' });
    button.focus({ preventScroll: true });
  }
}


/* ============================ app navigation =========================== */
/* Differentiated app sections: one interface at a time, hash-routed so
   back button and deep links (#scan, #wallet…) work. */
const VIEWS = ['home', 'market', 'scan', 'wallet', 'watchlist', 'alerts'];
let currentView = 'home';
function showView(name, opts) {
  opts = opts || {};
  if (!VIEWS.includes(name)) name = 'home';
  currentView = name;
  document.querySelectorAll('.view').forEach((v) => { v.hidden = v.dataset.view !== name; });
  document.querySelectorAll('.tab-btn[data-view-link]').forEach((b) => {
    const active = b.dataset.viewLink === name;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  if (opts.updateHash !== false && location.hash !== '#' + name) {
    history.pushState(null, '', '#' + name);
  }
  if (name === 'market' && typeof marketData !== 'undefined' && marketData.length) {
    renderMarket(($('#marketSearch') || {}).value || '');
  }
  if (name === 'watchlist' && typeof TelegramAlerts !== 'undefined') {
    // Health check on panel open: configured/not-configured shown honestly.
    TelegramAlerts.refreshHealth().catch(logAsyncError('telegram health check'));
  }
  window.scrollTo({ top: 0 });
}
function viewFromHash() {
  const name = (location.hash || '').replace('#', '');
  return VIEWS.includes(name) ? name : 'home';
}
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    const name = viewFromHash();
    if (name !== currentView) showView(name, { updateHash: false });
  });
}

/* ================================ init ================================== */
if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', () => {
  const tick = () => { $('#clock').textContent = new Date().toLocaleString('en-GB',
    { weekday: 'short', hour: '2-digit', minute: '2-digit' }); };
  tick(); setInterval(tick, 30000);
  document.querySelectorAll('[data-view-link]').forEach((b) =>
    b.addEventListener('click', () => showView(b.dataset.viewLink)));
  if (!location.hash) history.replaceState(null, '', '#home');
  showView(viewFromHash(), { updateHash: false });
  $('#statScans').textContent = MemoryStore.scanCount();
  renderAlerts(); renderNotes(); MemoryStore.probeMeko().catch(logAsyncError('Meko probe')); renderWatchlist(); renderCoordinated(); renderRoadmapModules();
  LiveWatch.init();
  TelegramAlerts.init();
  $('#roadmapDetailClose').addEventListener('click', closeRoadmapModule);
  loadMarket().catch(logAsyncError('market load'));

  $('#tokenForm').addEventListener('submit', (e) => { e.preventDefault(); scanToken($('#mintInput').value).catch(logAsyncError('token scan')); });
  document.querySelectorAll('[data-mint]').forEach((b) => b.addEventListener('click', () => {
    $('#mintInput').value = b.dataset.mint; scanToken(b.dataset.mint).catch(logAsyncError('token scan'));
  }));
  $('#walletForm').addEventListener('submit', (e) => {
    e.preventDefault(); scanWallet($('#walletInput').value, $('#walletLabel').value, $('#bscInput').value).catch(logAsyncError('wallet scan'));
  });
  $('#noteForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#noteInput').value.trim();
    if (v) { MemoryStore.addNote('Trader (you)', v, null); $('#noteInput').value = ''; }
  });
  $('#clearAlerts').addEventListener('click', () => { Alerts.write([]); renderAlerts(); });
  $('#marketSearch').addEventListener('input', (e) => renderMarket(e.target.value));
  $('#marketRefresh').addEventListener('click', () => {
    loadMarket().catch(logAsyncError('market load'));
  });
});

/* Unit-test exports (ignored in browser). */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { isValidSolanaAddress, isValidBscAddress, weiHexToBnb,
    churnProxy, devReputation, rankExposure, classifyTx, activityScore, computeTokenRisk,
    instructionEvidence, extractTxActors, creatorCandidates, coordinatedActivity, DEX_PROGRAMS,
    freshWalletCluster, bundleHeuristic, liquidityAnalysis, FRESH_WALLET_DAYS,
    lpLockAnalysis, insiderAnalysis, launchpadAnalysis, smartMoneyOverlap,
    dumpReplayTimeline, analystEvidence, analystAnswer, alertScoreboard, holderChurnDelta,
    parseInsiderNetworks, buildInsiderGraph, graphLayout, holderSnapshotFromRc,
    diffHolderSnapshots, parseGeckoOhlcv, priceContextFromCandles, alignEventsWithPrice,
    liveWatchDecision, liveEventKey, dedupeLiveEvents, liveWalletEvent,
    liveRevivalEvent, liveTokenRiskEvent, LIVE_WATCH_DEFAULT_INTERVAL_MS,
    parseAnalystIntent, extractAnalystAddresses, analystUnknownVerdict,
    ANALYST_CAPABILITIES, buildCompareSummary, buildWhatChanged,
    buildInsiderAnswer, reportCardModel, reportCardText,
    funderCandidateFromTx, groupCommonFunders,
    parseDasAssets, mergeLaunchRows, classifyLaunchOutcome,
    summarizeLaunchHistory, launchHistoryFactor, mintCreationsFromTx,
    parseGeckoTokenPools, parsePumpCoin, earlyBuyerBounds,
    extractEarlyBuys, earlyBuyerAnalysis, judgeAlertOutcome,
    LAUNCH_HISTORY_LIMIT, EARLY_BUYER_MAX_TOTAL_SIGS,
    EARLY_BUYER_MAX_AGE_DAYS, EARLY_BUYER_PARSED_CAP,
    classifyEnhancedTx, normalizeEnhancedTx, enhancedWalletLegs,
    evidenceGradeLabel, trimEnhancedTx, mergeEnhancedCache,
    isValidSignature, enhancedSourceLabel,
    ENHANCED_TX_BATCH_CAP, ENHANCED_TX_CACHE_CAP,
    telegramPanelState, watchWalletsPayload, isValidPairCodeInput,
    TELEGRAM_BOT_USERNAME, TELEGRAM_MAX_WALLETS,
    ROADMAP_MODULES, mekoToolCall, parseMekoResult,
    timeAgo, imbalanceLabel, liquidityDepthNote, bundleHtml };
}

/* ---------- PWA: service worker + install prompt ---------- */
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => { /* file:// or unsupported — app still works */ });
  });
}
(function installPrompt() {
  if (typeof window === 'undefined') return;
  const btn = document.getElementById('installBtn');
  if (!btn) return;
  let deferred = null;
  const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
  if (standalone) return; // already installed
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    btn.hidden = false;
  });
  btn.addEventListener('click', async () => {
    if (!deferred) return;
    deferred.prompt();
    const choice = await deferred.userChoice.catch(() => null);
    if (choice && choice.outcome === 'accepted') btn.hidden = true;
    deferred = null;
  });
  window.addEventListener('appinstalled', () => { btn.hidden = true; deferred = null; });
  // iOS Safari has no beforeinstallprompt: show manual hint once.
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (isIos && !standalone) {
    btn.hidden = false;
    btn.textContent = '⬇ Install: Share → Add to Home Screen';
    btn.addEventListener('click', () => alert('In Safari: tap Share, then "Add to Home Screen" to install SOLWATCH.'));
  }
})();
