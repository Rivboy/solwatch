// SOLWATCH live verification — hits the same free public sources the app uses.
// Usage: node scripts/verify.mjs
const RPC = 'https://api.mainnet-beta.solana.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function rpc(method, params) {
  for (let attempt = 0; attempt < 5; attempt++) {
    let res;
    try { res = await fetch(RPC, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    });
    if (res.status === 429 || res.status >= 500) { await sleep(1200 * 2 ** attempt); continue; }
    } catch (e) { if (attempt === 4) throw e; await sleep(1200 * 2 ** attempt); continue; }
    const json = await res.json();
    if (json.error) throw new Error(method + ': ' + json.error.message);
    if (json.result === null && attempt < 4) { await sleep(1500); continue; }
    return json.result;
  }
  throw new Error(method + ': rate-limited after retries');
}

const MINTS = {
  BONK: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  POPCAT: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr',
  WIF: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHFxdM65zcjm', // reported honestly if not found
};

for (const [symbol, mint] of Object.entries(MINTS)) {
  console.log(`\n=== ${symbol} ${mint} ===`);
  const account = await rpc('getAccountInfo', [mint, { encoding: 'jsonParsed' }]);
  if (!account || !account.value) { console.log('mint account NOT FOUND on mainnet-beta (value=null) — skipping'); continue; }
  const info = account.value.data.parsed.info;
  console.log(`mintAuthority=${info.mintAuthority} freezeAuthority=${info.freezeAuthority} decimals=${info.decimals}`);
  await sleep(700);
  const supply = await rpc('getTokenSupply', [mint]);
  console.log(`supply uiAmount=${supply.value.uiAmountString}`);
  await sleep(700);
  try {
    const largest = await rpc('getTokenLargestAccounts', [mint]);
    const top = largest.value.slice(0, 10);
    const top10Pct = top.reduce((a, h) => a + h.uiAmount, 0) / supply.value.uiAmount * 100;
    console.log(`largest accounts=${largest.value.length} top1=${(top[0].uiAmount / supply.value.uiAmount * 100).toFixed(3)}% top10=${top10Pct.toFixed(3)}%`);
    console.log(`top account=${top[0].address}`);
  } catch (e) { console.log('largest accounts unavailable:', e.message); }
  await sleep(700);
  const sigs = await rpc('getSignaturesForAddress', [mint, { limit: 3 }]);
  console.log(`recent signatures=${sigs.length} latest=${sigs[0]?.signature} at=${sigs[0]?.blockTime ? new Date(sigs[0].blockTime * 1000).toISOString() : '?'}`);
  const dex = await (await fetch('https://api.dexscreener.com/latest/dex/tokens/' + mint)).json();
  const pairs = (dex.pairs || []).filter((p) => p.chainId === 'solana' && p.baseToken.address === mint)
    .sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
  if (pairs[0]) console.log(`dexscreener pairs=${pairs.length} deepest=${pairs[0].dexId} priceUsd=${pairs[0].priceUsd} liquidityUsd=${pairs[0].liquidity?.usd}`);
  await sleep(700);
}

// Wallet path: use BONK mint account's rent payer is unknown; instead verify
// getBalance + signatures + token accounts on the wrapped-SOL mint account
// as a known busy address, purely as an RPC shape check.
console.log('\n=== wallet RPC shape check (wSOL mint account) ===');
const busy = 'So11111111111111111111111111111111111111112';
const bal = await rpc('getBalance', [busy]);
console.log(`getBalance lamports=${Number(bal.value)}`);
await sleep(700);
const wsigs = await rpc('getSignaturesForAddress', [busy, { limit: 3 }]);
// Signature value itself is not logged: it is RPC-supplied text, and the
// shape check only needs to know one came back (avoids log injection).
console.log(`signatures=${Number(wsigs.length)} latestPresent=${Boolean(wsigs[0]?.signature)}`);
if (wsigs[0]) {
  await sleep(700);
  const tx = await rpc('getTransaction', [wsigs[0].signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }]);
  console.log(`getTransaction parsed=${!!tx} preTokenBalances=${Number(tx?.meta?.preTokenBalances?.length ?? 0)} postTokenBalances=${Number(tx?.meta?.postTokenBalances?.length ?? 0)}`);
}

console.log('\n=== CoinGecko 30-token board ===');
const ids = 'bitcoin,ethereum,solana,binancecoin,ripple,cardano,dogecoin,tron,litecoin,avalanche-2,chainlink,polkadot,polygon-ecosystem-token,near,aptos,sui,arbitrum,optimism,injective-protocol,pepe,dogwifcoin,bonk,jupiter-exchange-solana,render-token,fetch-ai,bittensor,the-open-network,shiba-inu,uniswap,aave';
const cg = await fetch('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=' + ids + '&price_change_percentage=24h&sparkline=true');
const markets = await cg.json();
console.log(`status=${Number(cg.status)} returned=${Array.isArray(markets) ? Number(markets.length) : 'error'} of 30`);
if (Array.isArray(markets)) {
  const missing = ids.split(',').filter((id) => !markets.some((c) => c.id === id));
  console.log('missing ids:', missing.length ? missing.join(',') : 'none');
  const btc = markets.find((c) => c.id === 'bitcoin');
  console.log(`BTC price=${btc?.current_price} 24h=${btc?.price_change_percentage_24h?.toFixed(2)}% sparkPoints=${btc?.sparkline_in_7d?.price?.length}`);
}
console.log('\nverify done');
