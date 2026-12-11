// Quorum — the plain-language layer. Written for someone buying their first share,
// with the numbers kept honest and the caveats kept short.

const money = (x) => '₹' + Math.round(x).toLocaleString('en-IN');

export function narrate({ pred, verdict, code, asOf }) {
  const p = Math.round(pred.prob * 100);
  const f = pred.features;
  const better = pred.prob >= 0.5;
  const accepted = verdict.strongest.filter((a) => a.citations.length).slice(0, 2);
  const struck = verdict.struck;

  const oneLine = better
    ? `We think ${code} is more likely than not to beat the index over the next four weeks: ${p} times out of 100.`
    : `We think ${code} is more likely than not to fall behind the index over the next four weeks: ${100 - p} times out of 100.`;

  const why = [];
  if (f.revYoY != null) {
    why.push(`Its last filed quarter showed sales ${f.revYoY >= 0 ? 'up' : 'down'} ${Math.abs(f.revYoY)}% from a year earlier${f.margin != null ? `, at a net margin of ${f.margin}%` : ''}.`);
  } else if (f.patYoY != null) {
    why.push(`Its last filed quarter showed profit ${f.patYoY >= 0 ? 'up' : 'down'} ${Math.abs(f.patYoY)}% from a year earlier${f.margin != null ? `, at a net margin of ${f.margin}%` : ''}.`);
  }
  why.push(`The share price is ${Math.abs(f.mom60 * 100).toFixed(1)} points ${f.mom60 >= 0 ? 'ahead of' : 'behind'} the index over the last three months.`);
  if (f.fund && f.fund.recvGap > 12) {
    why.push(`One thing we do not like: customers are taking longer to pay. Receivables grew ${f.fund.recvGap.toFixed(0)} points faster than sales.`);
  }

  const ignored = struck.length
    ? `${struck.length} claim${struck.length > 1 ? 's were' : ' was'} thrown out in this run because the quote did not hold up or the source did not survive verification.`
    : 'Nothing had to be thrown out on this name in this run.';

  const hype = f.flaggedRecent
    ? `${f.flaggedRecent} item${f.flaggedRecent > 1 ? 's' : ''} on this name in the last two weeks ${f.flaggedRecent > 1 ? 'were' : 'was'} unverified or coordinated, so we pushed the call toward a coin flip rather than follow ${f.flaggedRecent > 1 ? 'them' : 'it'}.`
    : null;

  const risk = `A four-week call on a single stock is close to a coin toss even when the research is good. This is a paper position, not advice, and the band around ${p}% is about ${Math.round(verdict.band * 100)} points wide.`;

  return { oneLine, why, ignored, hype, risk, headline: oneLine };
}
