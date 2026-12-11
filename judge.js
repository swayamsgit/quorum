// Quorum — the judge. Nothing reaches the thesis until its citation is checked
// against the document it claims to quote.
import { clamp } from './core.js?v=1796907243';

export function verifyCitation(cite, { dataset, triaged }) {
  if (!cite) return { ok: false, why: 'no citation' };
  if (cite.kind === 'price') {
    const c = dataset.companies.find((x) => x.code === cite.docId.replace('PX-', ''));
    const day = dataset.dates.indexOf(cite.date);
    if (!c || day < 0) return { ok: false, why: 'session not in the dataset' };
    if (Math.abs(c.c[day] - cite.close) > 0.011) return { ok: false, why: 'close does not match the price series' };
    return { ok: true };
  }
  const doc = triaged.byId.get(cite.docId);
  if (!doc) return { ok: false, why: 'document not in the corpus' };
  if (['quarantined', 'unverified', 'coordinated'].includes(doc.status)) {
    return { ok: false, why: 'document did not survive verification' };
  }
  const q = (cite.quote || '').trim();
  if (q.length < 12) return { ok: false, why: 'quote too short to check' };
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  if (!norm(doc.text).includes(norm(q))) return { ok: false, why: 'quote does not appear in the cited document' };
  return { ok: true };
}

const WEIGHTS = { fundamentalist: 0.40, technician: 0.30, sentiment: 0.15, skeptic: 0.15 };

export function judge({ agents, pred, dataset, triaged, band80 }) {
  const verified = [];
  let checked = 0, passed = 0;

  const judged = agents.map((a) => {
    const args = a.args.map((arg) => {
      const checks = arg.citations.map((c) => {
        checked++;
        const v = verifyCitation(c, { dataset, triaged });
        if (v.ok) passed++;
        return { cite: c, ...v };
      });
      const bad = checks.filter((c) => !c.ok);
      const hasAny = checks.length > 0;
      const struck = hasAny ? bad.length > 0 : false;
      return { ...arg, checks, struck, strikeReason: bad.length ? bad[0].why : null };
    });
    const live = args.filter((x) => !x.struck);
    const weight = WEIGHTS[a.id] ?? 0.2;
    const contribution = a.stance * weight * (args.length ? live.length / args.length : 1);
    return { ...a, args, liveCount: live.length, struckCount: args.length - live.length, contribution };
  });

  const score = clamp(judged.reduce((s, a) => s + a.contribution, 0) / 1.0, -1, 1);
  const p = pred.prob;
  const modelDir = p >= 0.5 ? 1 : -1;
  const agree = Math.sign(score) === modelDir || Math.abs(score) < 0.08;

  const strongest = judged
    .flatMap((a) => a.args.filter((x) => !x.struck).map((x) => ({ ...x, agent: a.name })))
    .slice(0, 4);
  const struckList = judged.flatMap((a) => a.args.filter((x) => x.struck).map((x) => ({ ...x, agent: a.name })));

  return {
    agents: judged,
    score,
    probability: p,
    direction: modelDir > 0 ? 'outperform' : 'underperform',
    band: band80,
    agree,
    citations: { checked, passed },
    struck: struckList,
    strongest,
    headline: agree
      ? `The desk and the model point the same way: ${modelDir > 0 ? 'better' : 'worse'} than the index over the next four weeks.`
      : 'The debate and the model disagree, so the call stays close to a coin flip until one of them moves.',
  };
}
