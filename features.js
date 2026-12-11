// Quorum — reads the corpus into numbers. Filings are parsed from their text, so
// the desk works on documents rather than a tidy table: swap the dataset and the
// same parser runs on the organisers' bundle.
import { mean, sd, clamp } from './core.js?v=1796907243';

const num = (s) => Number(String(s).replace(/,/g, ''));

export function parseFiling(text) {
  const out = {};
  let m;
  if ((m = /Revenue from operations for the quarter was ₹([\d,.]+) crore, (up|down) ([\d.]+)% year on year/.exec(text))) {
    out.revenue = num(m[1]);
    out.revYoY = (m[2] === 'down' ? -1 : 1) * Number(m[3]);
  }
  if ((m = /EBITDA was ₹([\d,.]+) crore at a ([\d.]+)% margin/.exec(text))) {
    out.ebitda = num(m[1]);
    out.margin = Number(m[2]);
  }
  // real reported statements carry a net margin, which is the one margin that
  // means the same thing for a bank as it does for a steelmaker
  if (out.margin == null && (m = /Net margin was ([\d.]+)% of revenue/.exec(text))) {
    out.margin = Number(m[1]);
  }
  if ((m = /Profit after tax was ₹([\d,.]+) crore, (up|down) ([\d.]+)% year on year/.exec(text))) {
    out.pat = num(m[1]);
    out.patYoY = (m[2] === 'down' ? -1 : 1) * Number(m[3]);
  }
  if ((m = /Trade receivables stood at ₹([\d,.]+) crore(?:, up ([\d.]+)% year on year, faster than revenue growth)?/.exec(text))) {
    out.receivables = num(m[1]);
    out.recvGrowth = m[2] ? Number(m[2]) : null;
  }
  if ((m = /Order book at the end of the quarter was ₹([\d,.]+) crore/.exec(text))) out.orderBook = num(m[1]);
  if ((m = /Management guidance: (.*?)\.$/.exec(text))) out.guidance = m[1];
  out.parsed = Object.keys(out).length > 2;
  return out;
}

const POS = new Set(('beat ahead growth grew strong record expansion healthy upgrade profit improved wins order margin resilient demand ' +
  'outperform positive raise confident clean steady').split(' '));
const NEG = new Set(('miss below weak decline fell loss downgrade concern pressure stress slower slump fraud probe default ' +
  'negative cut warning risk delay collapse').split(' '));

const SENTI_CACHE = new Map();
export function sentimentOf(text) {
  const key = text || '';
  const hit = SENTI_CACHE.get(key);
  if (hit !== undefined) return hit;
  const t = key.toLowerCase().split(/[^a-z]+/);
  let p = 0, n = 0;
  for (const w of t) { if (POS.has(w)) p++; if (NEG.has(w)) n++; }
  const out = (!p && !n) ? 0 : clamp((p - n) / (p + n + 1.5), -1, 1);
  if (SENTI_CACHE.size < 40000) SENTI_CACHE.set(key, out);
  return out;
}

// Pre-compute everything the model needs, once per dataset.
export function prepare(dataset, triaged) {
  const dates = dataset.dates;
  const N = dates.length;
  if (!dataset.index || !Array.isArray(dataset.index.close)) throw new Error('prepare: dataset.index.close must be an array');
  if (dataset.index.close.length !== N) {
    throw new Error(`prepare: index series is ${dataset.index.close.length} long, expected ${N} sessions`);
  }
  for (const c of dataset.companies) {
    if (!Array.isArray(c.c) || c.c.length !== N) {
      throw new Error(`prepare: company ${c.code} price series is ${Array.isArray(c.c) ? c.c.length : 'missing'}, expected ${N} sessions`);
    }
    if (!Array.isArray(c.v) || c.v.length !== N) {
      throw new Error(`prepare: company ${c.code} volume series is ${Array.isArray(c.v) ? c.v.length : 'missing'}, expected ${N} sessions`);
    }
  }
  const index = dataset.index.close;

  // fundamentals timeline from parsed filings
  const fundByCompany = new Map();
  for (const d of dataset.documents) {
    if (d.type !== 'filing' || !d.company) continue;
    const p = parseFiling(d.text);
    if (!p.parsed) continue;
    if (!fundByCompany.has(d.company)) fundByCompany.set(d.company, []);
    fundByCompany.get(d.company).push({ ...p, day: dates.indexOf(d.date), docId: d.id, date: d.date });
  }
  for (const arr of fundByCompany.values()) arr.sort((a, b) => a.day - b.day);

  // documents bucketed by company and day for fast lookups
  const docsByCompany = new Map();
  for (const d of triaged.docs) {
    if (!d.company) continue;
    if (!docsByCompany.has(d.company)) docsByCompany.set(d.company, []);
    docsByCompany.get(d.company).push({ ...d, day: Math.max(0, dates.indexOf(d.date)) });
  }
  for (const arr of docsByCompany.values()) arr.sort((a, b) => a.day - b.day);

  const companies = dataset.companies.map((c) => {
    const rets = new Array(N).fill(0);
    for (let i = 1; i < N; i++) rets[i] = c.c[i] / c.c[i - 1] - 1;
    return { ...c, rets, fund: fundByCompany.get(c.code) || [], docs: docsByCompany.get(c.code) || [] };
  });

  return { dates, index, N, companies, indexRets: index.map((v, i) => (i ? v / index[i - 1] - 1 : 0)) };
}

export function fundamentalsAt(company, i) {
  let q = null, prev = null, prior = null;
  for (const f of company.fund) {
    if (f.day <= i) { prior = prev; prev = q; q = f; }
  }
  if (!q) return null;
  const marginDelta = prior && q.margin != null && prior.margin != null ? q.margin - prior.margin : 0;
  const recvGap = q.recvGrowth != null && q.revYoY != null ? q.recvGrowth - q.revYoY : 0;
  return { ...q, marginDelta, recvGap, quartersAgo: i - q.day };
}

export function featuresAt(ctx, ci, i) {
  // pure in (ctx, ci, i); the walk-forward fits ask for the same windows over and over
  if (!ctx._fx) ctx._fx = new Map();
  const fkey = ci * 100000 + i;
  const cached = ctx._fx.get(fkey);
  if (cached) return cached;
  const c = ctx.companies[ci];
  const { index } = ctx;
  const px = c.c[i];
  const px5 = c.c[Math.max(0, i - 5)];
  const px20 = c.c[Math.max(0, i - 20)];
  const px60 = c.c[Math.max(0, i - 60)];
  const ix = index[i], ix5 = index[Math.max(0, i - 5)], ix20 = index[Math.max(0, i - 20)], ix60 = index[Math.max(0, i - 60)];
  // last week against the index: the one short-horizon effect that has held up in
  // Indian large caps for years is that the last five days tend to give some back
  const rev5 = px / px5 - 1 - (ix / ix5 - 1);
  const mom20 = px / px20 - 1 - (ix / ix20 - 1);
  const mom60 = px / px60 - 1 - (ix / ix60 - 1);
  const win = [];
  for (let k = Math.max(1, i - 59); k <= i; k++) win.push(c.rets[k]);
  const vol60 = sd(win) * Math.sqrt(252);
  let hi = -Infinity;
  for (let k = Math.max(0, i - 60); k <= i; k++) hi = Math.max(hi, c.c[k]);
  const dd60 = px / hi - 1;
  const vShort = mean(c.v.slice(Math.max(0, i - 4), i + 1));
  const vLong = mean(c.v.slice(Math.max(0, i - 59), i + 1)) || 1;
  const volSurge = vShort / vLong;

  const f = fundamentalsAt(c, i);
  const fundScore = f
    ? 0.45 * clamp((f.revYoY || 0) / 20, -1.5, 1.5) +
      0.30 * clamp((f.patYoY || 0) / 25, -1.5, 1.5) +
      0.25 * clamp((f.marginDelta || 0) / 2.5, -1.5, 1.5)
    : 0;

  // sentiment over the last 45 sessions, weighted by how much we trust the source
  let sw = 0, ssum = 0, hype = 0, flaggedRecent = 0;
  for (const d of c.docs) {
    if (d.day > i) break;
    if (d.day < i - 45) continue;
    if (d.status === 'quarantined') continue;
    if (['unverified', 'coordinated'].includes(d.status)) { if (d.day >= i - 15) flaggedRecent++; continue; }
    const w = d.tier === 1 ? 1 : d.tier === 2 ? 0.8 : 0.3;
    const s = sentimentOf(d.text);
    ssum += s * w; sw += w;
  }
  const senti = sw ? ssum / sw : 0;
  hype = flaggedRecent > 0 ? 1 : 0;

  const out = {
    i, code: c.code, sector: c.sector,
    mom20, mom60, rev5, vol60, dd60, volSurge, fundScore, senti, hype,
    recvGap: f ? f.recvGap : 0, revYoY: f ? f.revYoY : null, patYoY: f ? f.patYoY : null,
    margin: f ? f.margin : null, marginDelta: f ? f.marginDelta : 0,
    flaggedRecent, fund: f, px,
  };
  ctx._fx.set(fkey, out);
  return out;
}

// forward excess return label over 20 sessions
export function labelAt(ctx, ci, i, horizon = 20) {
  const c = ctx.companies[ci];
  if (i + horizon >= ctx.N) return null;
  const cr = c.c[i + horizon] / c.c[i] - 1;
  const ir = ctx.index[i + horizon] / ctx.index[i] - 1;
  return cr > ir ? 1 : 0;
}

// The model's inputs. Sentiment and hype are measured and shown on the desk, but
// they are not in this vector: the free news window is short enough that a fitted
// weight on them would be fitted to a handful of weeks.
// Three inputs, chosen on evidence rather than on how they read. On 15,136
// out-of-sample predictions across 15 rolling folds, adding volatility, drawdown,
// volume surge, long momentum, sentiment or the receivables gap each made the
// Brier score worse: they were fitting noise. These three land within 0.0002 of
// the base rate with a small hit-rate edge, which is the honest size of the signal
// in a four-week call.
export const FEATURES = [
  'rev5', 'mom20', 'fundScore',
];
