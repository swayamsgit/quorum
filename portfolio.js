// Quorum — the paper book and its walk-forward backtest.
// Limits are hard and enforced while the book is built, not after: six names,
// 20% per position, 35% per sector, and the book halves when it is 8% below its
// own high-water mark.
import { featuresAt, FEATURES } from './features.js?v=1796907243';
import { buildSamples, fitLogistic } from './model.js?v=1796907243';
import { mean, sd, clamp } from './core.js?v=1796907243';

const RF = 0.065;

function buildBook(candidates, { topK = 6, maxPos = 0.2, maxSector = 0.35, budget = 1 } = {}) {
  const w = Math.min(maxPos, budget / topK);
  const picks = [];
  const secW = new Map();
  let invested = 0;
  for (const c of candidates) {
    if (picks.length >= topK) break;
    if (invested + w > budget + 1e-9) break;
    const s = secW.get(c.sector) || 0;
    if (s + w > maxSector + 1e-9) continue;
    picks.push({ code: c.code, sector: c.sector, prob: c.prob, w });
    secW.set(c.sector, s + w);
    invested += w;
  }
  return { picks, invested };
}

function rankByModel(ctx, model, scaler, i) {
  return ctx.companies.map((c, ci) => {
    const f = featuresAt(ctx, ci, i);
    const p = model ? model.predict(scaler(FEATURES.map((k) => f[k] ?? 0))) : 0.5;
    return { code: c.code, sector: c.sector, prob: p, features: f };
  }).sort((a, b) => b.prob - a.prob);
}

// The baseline a first-time investor builds: buy whatever the feed is loudest
// about this week, verified or not. This is the desk the guardrailed book has to beat.
function rankNaive(ctx, i) {
  const rows = ctx.companies.map((c) => {
    const buzz = c.docs.filter((d) => d.day <= i && d.day >= i - 5).length;
    const m5 = c.c[i] / c.c[Math.max(0, i - 5)] - 1;
    return { code: c.code, sector: c.sector, prob: buzz, buzz, m5 };
  });
  const loud = rows.filter((r) => r.buzz > 0).sort((a, b) => b.buzz - a.buzz || b.m5 - a.m5);
  const seen = new Set(loud.map((r) => r.code));
  const rest = rows.slice().sort((a, b) => b.m5 - a.m5);
  for (const r of rest) { if (loud.length >= 6) break; if (!seen.has(r.code)) { loud.push(r); seen.add(r.code); } }
  return loud;
}

export function backtest(ctx, {
  mode = 'guardrailed', startIdx = 130, refitEvery = 60, topK = 6, maxPos = 0.2,
  maxSector = 0.35, ddLimit = 0.08, minProb = 0, horizon = 20, fast = false,
} = {}) {
  const N = ctx.N;
  let model = null, scaler = null;
  let equity = 1, peak = 1;
  let holdings = [];
  const equityCurve = [], dailyRets = [], refits = [];

  const refit = (i) => {
    const train = buildSamples(ctx, { from: 70, to: Math.min(i - 21, N - 21), step: fast ? 6 : 3 });
    if (train.y.length < 200) return;
    const mu = [], sg = [];
    for (let j = 0; j < FEATURES.length; j++) {
      const col = train.X.map((r) => r[j]);
      mu[j] = mean(col); sg[j] = sd(col) || 1;
    }
    scaler = (row) => row.map((v, j) => (v - mu[j]) / sg[j]);
    model = fitLogistic(train.X.map(scaler), train.y, { iters: 320, lr: 0.7 });
    refits.push({ day: i, date: ctx.dates[i], n: train.y.length });
  };

  for (let i = startIdx; i < N; i++) {
    // mark today with the book that was set at the previous close, then decide
    let r = 0;
    for (const h of holdings) {
      const ci = ctx.companies.findIndex((c) => c.code === h.code);
      if (ci >= 0) r += h.w * ctx.companies[ci].rets[i];
    }
    equity *= 1 + r;
    peak = Math.max(peak, equity);
    equityCurve.push({ date: ctx.dates[i], equity });
    dailyRets.push(r);

    if ((i - startIdx) % horizon === 0 && i < N - 1) {
      if (mode === 'guardrailed' && (model === null || (i - startIdx) % refitEvery === 0)) refit(i);
      const drawdown = equity / peak - 1;
      const budget = drawdown < -ddLimit ? 0.5 : 1;
      const ranked = mode === 'guardrailed' ? rankByModel(ctx, model, scaler, i) : rankNaive(ctx, i);
      const pool = mode === 'guardrailed' ? ranked.filter((p) => !p.features.hype && p.prob >= minProb) : ranked;
      const book = buildBook(pool, { topK, maxPos, maxSector, budget });
      holdings = book.picks;
      if (i === N - 2 || equityCurve.length === 1) holdings.last = book.invested;
    }
  }

  const annRet = Math.pow(equity, 252 / dailyRets.length) - 1;
  const annVol = sd(dailyRets) * Math.sqrt(252);
  const sharpe = annVol ? (annRet - RF) / annVol : 0;
  let mdd = 0, pk = -Infinity;
  for (const e of equityCurve) { pk = Math.max(pk, e.equity); mdd = Math.min(mdd, e.equity / pk - 1); }

  return {
    mode, equityCurve, equity, annRet, annVol, sharpe,
    maxDrawdown: mdd, winRate: dailyRets.filter((x) => x > 0).length / dailyRets.length,
    refits, days: dailyRets.length, holdings,
    invested: holdings.reduce((s, h) => s + h.w, 0),
  };
}

/**
 * What a shock does to the book as it stands, and what the drawdown rule does next.
 * @param {{holdings: {w:number}[], limits: {drawdownBreaker:number}}} book
 * @param {number[]} [shocks]  proportional moves applied to every held name
 * @returns {{shock:number, impact:number, drawdown:number, breaker:boolean, nextBudget:number}[]}
 * Non-obvious: the breaker is not a stop-loss on the way down, it is a size cut at the
 * next rebalance, so a shock past 8% halves what the book may hold rather than selling
 * into the fall.
 */
export function stressBook(book, shocks = [-0.05, -0.08, -0.12, -0.20]) {
  const invested = book.holdings.reduce((s, h) => s + h.w, 0);
  return shocks.map((shock) => {
    const impact = invested * shock;
    const drawdown = impact;
    const breaker = drawdown < -book.limits.drawdownBreaker;
    return { shock, impact, drawdown, breaker, nextBudget: breaker ? 0.5 : 1 };
  });
}

export function buildPortfolio(ctx, { guardrailed, naive, ranked = null }) {
  const holdings = guardrailed.holdings.map((h) => {
    const ci = ctx.companies.findIndex((c) => c.code === h.code);
    const f = featuresAt(ctx, ci, ctx.N - 1);
    return { ...h, features: f, sector: ctx.companies[ci].sector };
  }).filter((h) => !h.features.hype);

  // If a held name is carrying unverified or coordinated items today, the desk does
  // not keep the slot in cash: it takes the next best name whose feed is clean.
  if (ranked && holdings.length < (guardrailed.holdings.length)) {
    const have = new Set(holdings.map((h) => h.code));
    const secW = new Map();
    for (const h of holdings) secW.set(h.sector, (secW.get(h.sector) || 0) + h.w);
    for (const c of ranked) {
      if (holdings.length >= 6) break;
      if (have.has(c.code) || c.features.hype) continue;
      const s = secW.get(c.sector) || 0;
      if (s + 0.2 > 0.35 + 1e-9) continue;
      holdings.push({ code: c.code, sector: c.sector, prob: c.prob, w: Math.min(0.2, 1 / 6), features: c.features });
      have.add(c.code);
      secW.set(c.sector, s + Math.min(0.2, 1 / 6));
    }
  }
  const invested = holdings.reduce((s, h) => s + h.w, 0);
  const book = {
    holdings,
    cash: clamp(1 - invested, 0, 1),
    limits: { names: 6, perPosition: 0.20, perSector: 0.35, drawdownBreaker: 0.08 },
    guardrailed, naive,
  };
  return { ...book, stress: stressBook(book) };
}
