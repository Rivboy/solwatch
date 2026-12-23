// SOLWATCH roadmap detail tests — every one of the 12 modules must be
// tappable, honestly labelled, and live/partial items must jump somewhere real.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { ROADMAP_MODULES } = require('../app.js');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');

let pass = 0, fail = 0;
const check = (name, cond) => {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
};

check('exactly 12 modules', ROADMAP_MODULES.length === 12);
check('numbers 1..12 in order',
  ROADMAP_MODULES.every((m, i) => m.number === i + 1));
check('unique ids', new Set(ROADMAP_MODULES.map((m) => m.id)).size === 12);
check('all detail fields present', ROADMAP_MODULES.every((m) =>
  ['title', 'statusLabel', 'phase', 'summary', 'does', 'dataSource', 'liveNow', 'unlocks']
    .every((k) => typeof m[k] === 'string' && m[k].length > 10) &&
  typeof m.status === 'string' && m.status.length >= 4));
check('statuses are live/partial/planned', ROADMAP_MODULES.every((m) =>
  ['live', 'partial', 'planned'].includes(m.status)));
check('planned modules honestly say not built yet', ROADMAP_MODULES
  .filter((m) => m.status === 'planned')
  .every((m) => /not built yet/i.test(m.statusLabel) && /not built yet/i.test(m.liveNow)));
check('planned modules name an unlock', ROADMAP_MODULES
  .filter((m) => m.status === 'planned')
  .every((m) => m.unlocks.length > 40));

const byId = Object.fromEntries(ROADMAP_MODULES.map((m) => [m.id, m]));
check('reputation partial -> Wallet',
  byId['dev-reputation'].status === 'partial' && byId['dev-reputation'].action.view === 'wallet');
check('churn partial -> Scan',
  byId['holder-churn'].status === 'partial' && byId['holder-churn'].action.view === 'scan');
check('exposure live -> Watchlist',
  byId['exposure-guard'].status === 'live' && byId['exposure-guard'].action.view === 'watchlist');
check('cross-chain live -> Wallet',
  byId['cross-chain-dev-watch'].status === 'live' && byId['cross-chain-dev-watch'].action.view === 'wallet');
check('every live/partial module has a real jump button', ROADMAP_MODULES
  .filter((m) => m.status !== 'planned')
  .every((m) => m.action && ['home', 'market', 'scan', 'wallet', 'watchlist', 'alerts'].includes(m.action.view)));
check('two live, five partial, five planned (Phase 3: #2 #3 #5 partial)',
  ROADMAP_MODULES.filter((m) => m.status === 'live').length === 2 &&
  ROADMAP_MODULES.filter((m) => m.status === 'partial').length === 5 &&
  ROADMAP_MODULES.filter((m) => m.status === 'planned').length === 5);

check('index has roadmap list + detail screen',
  html.includes('id="roadmapList"') && html.includes('id="roadmapDetail"') &&
  html.includes('Tap any module'));
check('app renders clickable buttons with detail opener',
  app.includes('data-roadmap-module') && app.includes('openRoadmapModule(button.dataset.roadmapModule)'));
check('detail screen shows status/phase/data source/unlock',
  ['What it does', 'Status', 'Phase', 'Data source', 'What unlocks it', 'Not built yet']
    .every((s) => app.includes(s)));
check('no static dead roadmap list remains', !html.includes('<ol class="roadmap-list">\n      <li>'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
