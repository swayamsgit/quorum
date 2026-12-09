// Quorum — the forecast model and its honest scorecard.
// A logistic model over nine evidence features, fitted walk-forward: it only ever
// trains on windows that closed before the window it is scored on.
import { FEATURES, featuresAt, labelAt } from './features.js';
import { mean, sd, sigmoid, clamp } from './core.js';

function standardise(X) {
  const k = X[0].length;
  const mu = new Array(k).fill(0), sg = new Array(k).fill(1);
  for (let j = 0; j < k; j++) {
    const col = X.map((r) => r[j]);
    mu[j] = mean(col);
    sg[j] = sd(col) || 1;
  }
  return {
    mu, sg,
    apply: (row) => row.map((v, j) => (v - mu[j]) / sg[j]),
  };
}

export function fitLogistic(X, y, { l2 = 0.08, iters = 600, lr = 0.35 } = {}) {
  const n = X.length, k = X[0].length;
  const w = new Array(k).fill(0);
  let b = 0;
  for (let it = 0; it < iters; it++) {
    const gw = new Array(k).fill(0);
    let gb = 0;
    for (let i = 0; i < n; i++) {
      let z = b;
      for (let j = 0; j < k; j++) z += w[j] * X[i][j];
      const p = sigmoid(z);
      const e = p - y[i];
      for (let j = 0; j < k; j++) gw[j] += e * X[i][j];
      gb += e;
    }
    for (let j = 0; j < k; j++) w[j] -= lr * (gw[j] / n + l2 * w[j]);
    b -= lr * (gb / n);
  }
  return { w, b, predict: (row) => sigmoid(b + row.reduce((s, v, j) => s + v * w[j], 0)) };
}

export function buildSamples(ctx, { from = 70, to = null, step = 3, horizon = 20 } = {}) {
  const end = to == null ? ctx.N - horizon - 1 : to;
  const X = [], y = [], meta = [];
  for (let i = from; i <= end; i += step) {
    for (let ci = 0; ci < ctx.companies.length; ci++) {
      const f = featuresAt(ctx, ci, i);
      const lab = labelAt(ctx, ci, i, horizon);
      if (lab == null) continue;
      X.push(FEATURES.map((k) => f[k] ?? 0));
      y.push(lab);
      meta.push({ i, code: f.code });
    }
  }
  return { X, y, meta };
}

export function brier(preds, ys) {
  if (!preds.length) return null;
  return preds.reduce((s, p, i) => s + (p - ys[i]) ** 2, 0) / preds.length;
}

export function reliability(preds, ys, bins = 5) {
  const out = [];
  for (let b = 0; b < bins; b++) {
    const lo = b / bins, hi = (b + 1) / bins;
    const idx = preds.map((p, i) => (p >= lo && (p < hi || (b === bins - 1 && p <= hi)) ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) { out.push({ lo, hi, n: 0, predicted: null, actual: null }); continue; }
    out.push({
      lo, hi, n: idx.length,
      predicted: mean(idx.map((i) => preds[i])),
      actual: mean(idx.map((i) => ys[i])),
    });
  }
  return out;
}

// Fit the model walk-forward and score it on the window it never saw.
export function calibrate(ctx, { horizon = 20, split = 0.7, l2 = 0.03 } = {}) {
  const cut = Math.floor((70 + (ctx.N - horizon - 1)) * split / 1) ;
  const train = buildSamples(ctx, { from: 70, to: Math.min(cut, ctx.N - horizon - 1), step: 2, horizon });
  const test = buildSamples(ctx, { from: Math.min(cut + 2, ctx.N - horizon - 1), to: ctx.N - horizon - 1, step: 1, horizon });
  const scaler = standardise(train.X);
  const Xt = train.X.map(scaler.apply);
  const model = fitLogistic(Xt, train.y, { l2 });
  const Xs = test.X.map(scaler.apply);
  const preds = Xs.map(model.predict);
  const baseRate = mean(train.y);
  const basePreds = preds.map(() => baseRate);
  const res = preds.map((p, i) => Math.abs(p - test.y[i]));
  const sorted = [...res].sort((a, b) => a - b);
  const q80 = sorted.length ? sorted[Math.floor(sorted.length * 0.8)] : 0.4;
  // how the confident end of the book actually did
  const hi = preds.map((p, i) => ({ p, y: test.y[i] })).filter((x) => x.p >= 0.55);
  const lo = preds.map((p, i) => ({ p, y: test.y[i] })).filter((x) => x.p <= 0.45);
  const deciles = {
    hiN: hi.length, hiRate: hi.length ? mean(hi.map((x) => x.y)) : null,
    loN: lo.length, loRate: lo.length ? mean(lo.map((x) => x.y)) : null,
  };
  return {
    model, scaler, horizon, deciles,
    train: { n: train.y.length, from: 70, to: Math.min(cut, ctx.N - horizon - 1), baseRate },
    test: { n: test.y.length, from: Math.min(cut + 2, ctx.N - horizon - 1) },
    brier: brier(preds, test.y),
    brierBaseline: brier(basePreds, test.y),
    baseRate,
    reliability: reliability(preds, test.y),
    band80: Math.max(0.06, Math.min(0.22, q80)),
    weights: Object.fromEntries(FEATURES.map((k, j) => [k, model.w[j]])),
  };
}

export function predictAll(ctx, cal, i = ctx.N - 1) {
  const rows = ctx.companies.map((c, ci) => {
    const f = featuresAt(ctx, ci, i);
    const x = cal.scaler.apply(FEATURES.map((k) => f[k] ?? 0));
    let p = cal.model.predict(x);
    // a compromised information environment shrinks the call toward a coin flip
    if (f.hype) p = 0.5 + (p - 0.5) * 0.75;
    return {
      code: c.code, sector: c.sector,
      raw: cal.model.predict(x),
      prob: clamp(p, 0.05, 0.95),
      features: f,
      direction: p >= 0.5 ? 'outperform' : 'underperform',
    };
  });
  rows.sort((a, b) => b.prob - a.prob);
  return rows;
}
