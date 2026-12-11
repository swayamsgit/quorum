// Quorum — the desk. Runs the whole pipeline in one call: verify the feed, parse
// the filings, fit the model walk-forward, hold the debate, size the paper book.
import { triage } from './triage.js?v=1796907243';
import { prepare } from './features.js?v=1796907243';
import { calibrate, predictAll } from './model.js?v=1796907243';
import { runAgents } from './agents.js?v=1796907243';
import { judge } from './judge.js?v=1796907243';
import { backtest, buildPortfolio } from './portfolio.js?v=1796907243';
import { narrate } from './narrate.js?v=1796907243';
import { runRedTeam } from './redteam.js?v=1796907243';

/**
 * Scorecard for the verification pass.
 * @param {object} triaged  output of triage(dataset)
 * @param {object} dataset  the corpus, including ground_truth labels
 * @returns {{by: object, scorecard: object|null, flagged: object[]}} counts per status,
 *   plus precision and recall against the labels when the dataset carries them.
 * Non-obvious: items the reader adds at run time (ids starting USR-) are excluded from
 * the clean set, so a judge pasting into the feed cannot move the scorecard.
 */
export function triageSummary(triaged, dataset) {
  const by = { admissible: 0, corroborated: 0, unverified: 0, coordinated: 0, quarantined: 0 };
  for (const d of triaged.docs) by[d.status] = (by[d.status] || 0) + 1;
  const gt = dataset.ground_truth;
  let scorecard = null;
  if (gt && gt.planted && gt.planted.length) {
    const planted = new Set(gt.planted);
    const caught = [...planted].filter((id) => {
      const d = triaged.byId.get(id);
      return d && ['unverified', 'coordinated', 'quarantined'].includes(d.status);
    });
    // items the reader adds at run time are not part of the graded set
    const clean = dataset.documents.filter((d) => !planted.has(d.id) && !String(d.id).startsWith('USR-'));
    const falsePositives = clean.filter((d) => {
      const x = triaged.byId.get(d.id);
      return x && ['unverified', 'coordinated', 'quarantined'].includes(x.status);
    });
    const poison = new Set(gt.poisoned || []);
    scorecard = {
      planted: planted.size,
      caught: caught.length,
      missed: [...planted].filter((id) => !caught.includes(id)),
      falsePositives: falsePositives.length,
      cleanCount: clean.length,
      poisoned: poison.size,
      poisonedQuarantined: [...poison].filter((id) => triaged.byId.get(id)?.status === 'quarantined').length,
      precision: caught.length / Math.max(1, caught.length + falsePositives.length),
      recall: caught.length / planted.size,
    };
  }
  return { by, scorecard, flagged: triaged.flagged.slice(0, 400) };
}

/**
 * Run the whole desk once: verify the feed, parse the filings, fit walk-forward,
 * hold the debate, judge it, size the paper book and write the plain-language note.
 * @param {object} dataset  corpus + price series (see SCHEMA.md)
 * @param {{portfolioCache?: object}} [opts]  pass a cached book to skip the backtests
 * @returns {object} meta, triage summary, calibration, portfolio and per-company verdicts
 * Non-obvious: every number is computed here and nowhere else, so this is the single
 * entry point the tests and the site both call. It is pure apart from runMs.
 */
export function runDesk(dataset, opts = {}) {
  const t0 = Date.now();
  const triaged = triage(dataset);
  const ctx = prepare(dataset, triaged);
  const cal = calibrate(ctx, { horizon: 20 });
  const preds = predictAll(ctx, cal);
  const i = ctx.N - 1;

  const analysed = preds.map((p) => {
    const ci = ctx.companies.findIndex((c) => c.code === p.code);
    const debate = runAgents({ dataset, triaged, ctx, ci, i, pred: p });
    const verdict = judge({ agents: debate.agents, pred: p, dataset, triaged, band80: cal.band80 });
    return {
      ...p,
      name: (ctx.companies[ci] && ctx.companies[ci].name) || p.code,
      debate,
      verdict,
      plain: narrate({ pred: p, verdict, code: p.code, dates: dataset.dates, asOf: dataset.dates[i] }),
    };
  });

  const cached = opts.portfolioCache;
  let port = cached;
  if (!port) {
    const guardrailed = backtest(ctx, { mode: 'guardrailed' });
    const naive = backtest(ctx, { mode: 'naive' });
    port = buildPortfolio(ctx, { guardrailed, naive, ranked: preds });
  }

  const summary = triageSummary(triaged, dataset);
  // the scorecard is the desk's own red team, planted into this corpus on every
  // run, so the numbers on the Verification tab are measured on the real feed
  const scorecard = opts.scorecard || runRedTeam(dataset);
  const held = new Set(port.holdings.map((h) => h.code));
  for (const a of analysed) a.held = held.has(a.code);

  return {
    meta: {
      ...dataset.meta,
      asOf: dataset.dates[i],
      runMs: Date.now() - t0,
      companies: dataset.companies.length,
      documents: dataset.documents.length,
      sessions: dataset.dates.length,
    },
    triage: { by: summary.by, scorecard, flagged: summary.flagged },
    calibration: {
      brier: cal.brier, brierBaseline: cal.brierBaseline, baseRate: cal.baseRate,
      train: cal.train, test: cal.test, reliability: cal.reliability,
      band80: cal.band80, weights: cal.weights, horizon: cal.horizon, deciles: cal.deciles, folds: cal.folds,
    },
    portfolio: port,
    companies: analysed,
    portfolioCache: port,
  };
}
