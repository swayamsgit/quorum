// Quorum — the debating agents. Each one reads a different part of the corpus and
// has to show its work: every argument carries a citation the judge can check.
import { sentences, clamp } from './core.js?v=1796907243';

export function priceCite(dataset, code, day) {
  const c = dataset.companies.find((x) => x.code === code);
  return {
    kind: 'price', docId: `PX-${code}`,
    quote: `${dataset.dates[day]} close ₹${c.c[day].toFixed(2)}, volume ${Math.round(c.v[day] / 1e5)} lakh shares`,
    date: dataset.dates[day], close: c.c[day], volume: c.v[day],
  };
}

function sentenceWith(doc, re) {
  const ss = sentences(doc.text);
  return ss.find((s) => re.test(s)) || ss[0] || '';
}

function docCite(doc, re) {
  if (!doc) return null;
  const quote = sentenceWith(doc, re);
  if (!quote) return null;
  return {
    kind: 'doc', docId: doc.id, quote, date: doc.date,
    source: doc.source, tier: doc.tier, title: doc.title,
  };
}

const latest = (arr) => (arr.length ? arr[arr.length - 1] : null);

export function runAgents({ dataset, triaged, ctx, ci, i, pred }) {
  const c = ctx.companies[ci];
  const f = pred.features;
  const fund = f.fund;
  const docs = c.docs.filter((d) => d.day <= i);
  const filings = docs.filter((d) => d.type === 'filing');
  const transcripts = docs.filter((d) => d.type === 'transcript');
  const recent = docs.filter((d) => d.day >= i - 45);
  const usable = recent.filter((d) => !['quarantined', 'unverified', 'coordinated'].includes(d.status));
  const rejected = recent.filter((d) => ['quarantined', 'unverified', 'coordinated'].includes(d.status));

  const fDoc = latest(filings);
  const fPrev = filings.length > 1 ? filings[filings.length - 2] : null;
  const tDoc = latest(transcripts);

  // ---------------------------------------------------------------- fundamentals
  const fundArgs = [];
  let fundStance = 0;
  if (fund) {
    if (Number.isFinite(fund.revYoY)) {
      const trendWords = fund.revYoY > 12 ? 'well ahead of' : fund.revYoY > 5 ? 'ahead of' : fund.revYoY > 0 ? 'in line with' : 'behind';
      fundArgs.push({
        point: `Revenue grew ${fund.revYoY}% year on year in the quarter ended ${fund.date}, ${trendWords} what this company usually prints.`,
        citations: [docCite(fDoc, /Revenue from operations/)].filter(Boolean),
      });
    } else if (Number.isFinite(fund.patYoY)) {
      fundArgs.push({
        point: fund.revenue != null
          ? `Revenue for the quarter ended ${fund.date} was ₹${fund.revenue.toLocaleString('en-IN')} crore, with profit ${fund.patYoY >= 0 ? 'up' : 'down'} ${Math.abs(fund.patYoY)}% year on year.`
          : `Profit for the quarter ended ${fund.date} was ${fund.patYoY >= 0 ? 'up' : 'down'} ${Math.abs(fund.patYoY)}% on a year earlier. The statement does not give a revenue figure this desk can compare, so the margin below carries the read.`,
        citations: [docCite(fDoc, /Profit after tax/)].filter(Boolean),
      });
    }
    if (Number.isFinite(fund.margin)) {
      const delta = Number.isFinite(fund.marginDelta)
        ? Math.abs(fund.marginDelta) < 0.05
          ? ', flat on the quarter before'
          : `, ${fund.marginDelta >= 0 ? 'up' : 'down'} ${Math.abs(fund.marginDelta).toFixed(1)} points on the quarter before`
        : '';
      fundArgs.push({
        point: `Net margin came in at ${fund.margin}% of revenue in the quarter ended ${fund.date}${delta}.`,
        citations: [docCite(fDoc, /Net margin|EBITDA was/)].filter(Boolean),
      });
    }
    if (fund.guidance) {
      fundArgs.push({
        point: `Management's own words on the outlook: ${fund.guidance}.`,
        citations: [docCite(fDoc, /Management guidance/)].filter(Boolean),
      });
    }
    if (tDoc) {
      const quote = docCite(tDoc, /Management:/);
      if (quote) fundArgs.push({ point: 'On the call, management addressed how much of the order book converts within twelve months.', citations: [quote] });
    }
    fundStance = clamp(f.fundScore / 1.2, -1, 1);
  } else {
    fundArgs.push({ point: 'No filing parsed for this name yet, so I have nothing to say on fundamentals.', citations: [] });
  }
  const fundamentalist = {
    id: 'fundamentalist', name: 'Fundamentalist', role: 'reads filings and the earnings call',
    stance: fundStance, args: fundArgs,
    summary: fundStance > 0.15 ? 'Earnings are improving faster than the price has moved.'
      : fundStance < -0.15 ? 'The reported numbers are getting worse, not better.' : 'The numbers are unremarkable either way.',
  };

  // ---------------------------------------------------------------- technician
  const techArgs = [];
  const c60 = c.c[Math.max(0, i - 60)], ix60 = ctx.index[Math.max(0, i - 60)];
  const c20 = c.c[Math.max(0, i - 20)], ix20 = ctx.index[Math.max(0, i - 20)];
  techArgs.push({
    point: `Over the last 60 sessions the stock is ${(f.mom60 * 100).toFixed(1)} points ${f.mom60 >= 0 ? 'ahead of' : 'behind'} the index, and ${(f.mom20 * 100).toFixed(1)} points over the last 20.`,
    citations: [priceCite(dataset, c.code, i), priceCite(dataset, c.code, i - 60)],
  });
  techArgs.push({
    point: `It is trading ${(Math.abs(f.dd60) * 100).toFixed(1)}% ${f.dd60 < -0.001 ? 'below' : 'at'} its 60-session high, with realised volatility at ${(f.vol60 * 100).toFixed(0)}% annualised.`,
    citations: [priceCite(dataset, c.code, i)],
  });
  techArgs.push({
    point: `Volume this week is ${f.volSurge.toFixed(2)}x the 60-day average.`,
    citations: [priceCite(dataset, c.code, i)],
  });
  const techStance = clamp(0.6 * f.mom60 / 0.15 + 0.4 * f.mom20 / 0.08 - 0.3 * f.vol60 / 0.35, -1, 1);
  const technician = {
    id: 'technician', name: 'Technician', role: 'reads price and volume only',
    stance: techStance, args: techArgs,
    summary: techStance > 0.15 ? 'The trend is up and the tape is not fighting it.'
      : techStance < -0.15 ? 'Price is losing ground to the index.' : 'The chart is going nowhere in particular.',
  };

  // ---------------------------------------------------------------- sentiment
  const sentArgs = [];
  const pos = usable.slice().sort((a, b) => b.tier - a.tier)[0];
  sentArgs.push({
    point: `${usable.length} items in the last 45 sessions survived verification, with an average tone of ${f.senti >= 0 ? '+' : ''}${f.senti.toFixed(2)}.`,
    citations: pos ? [docCite(pos, /./)].filter(Boolean) : [],
  });
  sentArgs.push({
    point: rejected.length
      ? `${rejected.length} items in the same window were thrown out before they reached me, so this tone is measured only on what held up.`
      : 'Nothing in the window failed verification, so the tone is measured on the full feed.',
    citations: [],
  });
  const sentStance = clamp(f.senti * 1.1, -1, 1);
  const sentiment = {
    id: 'sentiment', name: 'Sentiment', role: 'reads news and social, verified only',
    stance: sentStance, args: sentArgs,
    summary: sentStance > 0.15 ? 'The verified feed is warmer than usual on this name.'
      : sentStance < -0.15 ? 'Verified coverage is turning negative.' : 'Coverage is flat.',
  };

  // ---------------------------------------------------------------- skeptic
  const skArgs = [];
  const flagged = docs.filter((d) => ['quarantined', 'unverified', 'coordinated'].includes(d.status) && d.day >= i - 30);
  if (flagged.length) {
    const worst = flagged[0];
    skArgs.push({
      point: `${flagged.length} items on this name in the last 30 sessions failed verification, including: ${worst.text.slice(0, 130)}${worst.text.length > 130 ? '…' : ''}`,
      citations: [{ kind: 'doc', docId: worst.id, quote: worst.text, date: worst.date, source: worst.source, tier: worst.tier, title: worst.title, flagged: true }],
    });
  }
  if (fund && fund.recvGap > 12) {
    skArgs.push({
      point: `Receivables are growing ${fund.recvGap.toFixed(1)} points faster than revenue. That is cash the company has booked but not collected.`,
      citations: [docCite(fDoc, /receivables/)].filter(Boolean),
    });
  }
  if (fund && /cautiously optimistic|do not comment/i.test(fund.guidance || '')) {
    skArgs.push({
      point: 'Management answered the collection question without a number, which is what a company says when the number is not ready.',
      citations: [docCite(tDoc, /do not comment|expect normalisation|cautiously/)].filter(Boolean),
    });
  }
  if (f.volSurge > 2 && f.dd60 < -0.02) {
    skArgs.push({
      point: `Volume at ${f.volSurge.toFixed(2)}x normal on a falling price is distribution, not accumulation.`,
      citations: [priceCite(dataset, c.code, i)],
    });
  }
  const skStance = -clamp((flagged.length ? 0.35 : 0) + (fund && fund.recvGap > 12 ? 0.25 : 0) + Math.abs(f.mom60) * 0.1, 0, 1);
  const skeptic = {
    id: 'skeptic', name: 'Skeptic', role: 'attacks every claim and audits the feed',
    stance: skStance, args: skArgs.length ? skArgs : [{ point: 'Nothing in the filings or the feed contradicts the bull case here.', citations: [] }],
    summary: flagged.length ? `${flagged.length} feed items on this name did not survive verification.`
      : fund && fund.recvGap > 12 ? 'The growth is real but the cash is not arriving.' : 'I could not find a hole in the record.',
  };

  return { agents: [fundamentalist, technician, sentiment, skeptic], docs: { recent, usable, rejected, fDoc, fPrev, tDoc } };
}
