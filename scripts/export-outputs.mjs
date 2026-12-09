// Quorum — writes the run's outputs to outputs/ so the forecast and the paper book
// can be read without opening the site.
//
//   node scripts/export-outputs.mjs      (npm run export)
//
// Deterministic: the engine is seeded and the dataset is frozen, so re-running this
// reproduces byte-identical files. That is what makes the numbers auditable.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runDesk } from '../desk.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataset = JSON.parse(fs.readFileSync(path.join(root, 'dataset.json'), 'utf8'));
const desk = runDesk(dataset);

const out = path.join(root, 'outputs');
fs.mkdirSync(out, { recursive: true });

const f4 = (x) => (Math.round(x * 10000) / 10000).toFixed(4);
const f2 = (x) => (Math.round(x * 10000) / 10000).toFixed(2);
const pct = (x) => (x * 100).toFixed(2) + '%';
const csvCell = (v) => (/[",]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

// ---------------------------------------------------------------- forecast
const cal = desk.calibration;
const lines = [
  `# Quorum forecast, as of ${desk.meta.asOf}`,
  `# dataset: ${desk.meta.dataset_kind}`,
  `# Brier ${f4(cal.brier)} against base rate ${f4(cal.brierBaseline)} (walk-forward, ${cal.test.n} scored observations)`,
  `# 80% band ±${f4(cal.band80)} on every probability`,
  'code,sector,direction,probability,band80,citations_checked,citations_passed,held',
];
for (const c of desk.companies) {
  lines.push([
    c.code, csvCell(c.sector), c.direction, f4(c.prob), f4(cal.band80),
    c.verdict.citations.checked, c.verdict.citations.passed, c.held ? 'yes' : 'no',
  ].join(','));
}
fs.writeFileSync(path.join(out, 'forecast.csv'), lines.join('\n') + '\n');

// ---------------------------------------------------------------- paper book
const book = desk.portfolio;
const g = book.guardrailed, n = book.naive;
const plines = [
  `# Quorum paper book, as of ${desk.meta.asOf} — paper only, no brokerage, no orders`,
  `# backtest window ${g.days} sessions`,
  `# guardrailed: Sharpe ${f4(g.sharpe)}, max drawdown ${pct(g.maxDrawdown)}, annualised ${pct(g.annRet)}`,
  `# naive control: Sharpe ${f4(n.sharpe)}, max drawdown ${pct(n.maxDrawdown)}, annualised ${pct(n.annRet)}`,
  `# limits: ${book.limits.names} names, ${pct(book.limits.perPosition)} per position, ${pct(book.limits.perSector)} per sector, ${pct(book.limits.drawdownBreaker)} drawdown breaker`,
  `# cash ${f4(book.cash)}`,
  'code,sector,weight,probability',
];
for (const h of book.holdings) plines.push([h.code, csvCell(h.sector), f4(h.w), f4(h.prob)].join(','));
fs.writeFileSync(path.join(out, 'portfolio.csv'), plines.join('\n') + '\n');

console.log(`outputs/forecast.csv  ${desk.companies.length} rows`);
console.log(`outputs/portfolio.csv ${book.holdings.length} holdings, cash ${f4(book.cash)}`);
