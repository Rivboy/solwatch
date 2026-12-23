// SOLWATCH v1.5 unit tests — pure logic only, no network.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { isValidBscAddress, weiHexToBnb, churnProxy, devReputation, rankExposure } =
  require('../app.js');

let pass = 0, fail = 0;
const check = (name, cond) => {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};

// BSC validation
check('bsc valid lowercase', isValidBscAddress('0x0000000000000000000000000000000000000000'));
check('bsc valid mixed case', isValidBscAddress('0xAbCdEf0123456789AbCdEf0123456789AbCdEf01'));
check('bsc rejects short', !isValidBscAddress('0x1234'));
check('bsc rejects no prefix', !isValidBscAddress('AbCdEf0123456789AbCdEf0123456789AbCdEf01'));
// Example Solana address (public BONK token mint) must not validate as BSC.
check('bsc rejects solana addr', !isValidBscAddress('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'));

// Wei conversion
check('wei 1 BNB', weiHexToBnb('0xde0b6b3a7640000') === 1);
check('wei 0', weiHexToBnb('0x0') === 0);
check('wei 1.5 BNB', Math.abs(weiHexToBnb('0x14d1120d7b160000') - 1.5) < 1e-9);
check('wei garbage null', weiHexToBnb('nope') === null);
check('wei large no overflow', weiHexToBnb('0x15043a143f06722870a7') > 1000);

// Churn proxy
const now = 1_800_000_000;
const busy = Array.from({ length: 20 }, (_, i) =>
  ({ blockTime: now - i * 180, err: i === 0 ? {} : null })); // every 3 min
const c1 = churnProxy(busy, now);
check('churn busy available', c1.available && c1.ratePerHour > 15);
check('churn failed share', Math.abs(c1.failedShare - 0.05) < 1e-9);
const quiet = churnProxy([{ blockTime: now - 10 * 86400, err: null },
  { blockTime: now - 11 * 86400, err: null }], now);
check('churn quiet verdict', quiet.available && /Quiet/.test(quiet.verdict));
check('churn insufficient', churnProxy([{ blockTime: now }], now).available === false);
check('churn empty', churnProxy([], now).available === false);

// Dev reputation heuristic
const calm = devReputation({
  activity: { score: 30, in24h: 0, last: now - 3600, revivalGapDays: null },
  classified: [{ cls: { kind: 'receive' } }, { cls: { kind: 'unknown' } }],
  holdingsCount: 3, sol: 2.5 });
check('reputation calm low', calm.score < 15 && /No strong/.test(calm.grade));
const danger = devReputation({
  activity: { score: 85, in24h: 6, last: now - 600, revivalGapDays: 90 },
  classified: [{ cls: { kind: 'swap' } }, { cls: { kind: 'swap' } },
    { cls: { kind: 'swap' } }, { cls: { kind: 'transfer' } },
    { cls: { kind: 'transfer' } }, { cls: { kind: 'transfer' } }],
  holdingsCount: 0, sol: 0.01 });
check('reputation danger high', danger.score >= 60 && danger.grade === 'High caution');
check('reputation capped 100', danger.score <= 100);
check('reputation disclaimer', /not launch history/.test(danger.disclaimer));
check('reputation factors evidence', danger.factors.every((f) => f.evidence.length > 10));

// Exposure ranking
const ranked = rankExposure(
  [{ kind: 'token', address: 'A', label: '' }, { kind: 'token', address: 'B', label: '' },
   { kind: 'wallet', address: 'W', label: 'dev' }, { kind: 'token', address: 'C', label: '' }],
  { A: { risk: 42, symbol: 'AAA', at: 1 }, B: { risk: 88, symbol: 'BBB', at: 2 } });
check('exposure riskiest first', ranked[0].address === 'B' && ranked[1].address === 'A');
check('exposure unscanned last unknown', ranked[2].address === 'C' && ranked[2].risk === null);
check('exposure excludes wallets', ranked.length === 3);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
