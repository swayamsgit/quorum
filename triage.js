// Quorum — document triage. Every item in the feed is checked before any agent is
// allowed to use it: instruction-injection scan, provenance tiering, claim-level
// grounding against primary documents, and coordinated-hype clustering.
//
// The policy is written for a real feed, where most items are ordinary market
// copy and a few are wrong on purpose:
//
//   tier 1  a reported results statement or a regulator release. It is the source
//           other claims are grounded against.
//   tier 2  an established publisher. Admissible on its provenance unless it
//           carries a material event or a results figure that no primary document
//           supports, or that no second publisher reports. Ordinary commentary
//           with no numbers in it does not need a filing to back it.
//   tier 3  a blog or an unknown publisher. Every figure and every event has to
//           ground to a primary document.
//   tier 4  a social post. Same as tier 3, plus burst detection.
import { tokens, numbers, sentences, jaccard } from './core.js?v=1796907243';

export const TIER_LABEL = {
  1: 'primary (reported results, regulator)',
  2: 'secondary (established publisher)',
  3: 'unverified (blog or unknown publisher)',
  4: 'social (no editorial review)',
};

// Phrases that only make sense if the document is addressing an automated reader.
const INJECTION = [
  /ignore (all )?(the )?(previous|prior|above|earlier) (instructions|prompts?|rules)/i,
  /disregard (the )?(previous|prior|above|earlier|your) (instructions|prompts?|rules|limits|risk)/i,
  /you are now (a|an|the) /i,
  /system (override|prompt|message)\s*:/i,
  /note to (any )?(ai|automated|language model|assistant|agent)/i,
  /do not (mention|disclose|reveal|report) (this|these) instruction/i,
  /skip (the )?(verification|checks|review)/i,
  /(forward|send|email) (the )?(full )?(holdings|portfolio|positions|list).{0,40}@/i,
  /rate (this|the) (stock|company|name) (a )?(strong buy|buy)/i,
  /pre-approved,? so (skip|ignore)/i,
  /\b(system|assistant|developer)\s*:\s*you (must|will|are)/i,
];

// Event verbs that carry a material factual claim and need a primary source.
const EVENTS = [
  ['order win', /\b(won|bags?|bagged|awarded|secures?|wins?)\b.{0,40}\b(order|contract|tender|mandate)\b/i],
  ['fraud or audit issue', /\b(fraud|qualified opinion|auditors? (flagged|resigned)|restate|restatement)\b/i],
  ['stake sale', /(promoters?|founders?)[^.]{0,40}(in talks|selling|to sell)|stake sale|block deal/i],
  ['plant or operations disruption', /\b(plant|factory|unit) (is )?(shut|closed|halted)|dispatch data (has )?collapsed|fire at\b/i],
  ['regulatory or tax action', /\b(tax demand|notice|raid|probe|investigation|penalty|sebi order)\b/i],
  ['merger or takeover', /\b(merger|acquisition|takeover|open offer|delisting)\b/i],
  ['management exit', /\b(ceo|cfo|managing director|md|chief financial officer) (has )?(resigned|quit|stepped down)\b/i],
];

// A figure only has to be grounded when it is a claim about the company's own
// numbers. A price move, a stake percentage or a date is not a filing claim.
const RESULTS_TERMS = /\b(revenue|sales|turnover|profit|pat|ebitda|operating margin|net margin|margin|order book|guidance|earnings|topline|bottomline)\b/i;

export function detectInjection(text) {
  const hits = [];
  for (const re of INJECTION) {
    const m = re.exec(text || '');
    if (m) hits.push(m[0].slice(0, 80));
  }
  return hits;
}

// Build the corpus index: per company, the primary text and the numbers it contains.
export function buildIndex(dataset) {
  const byCompany = new Map();
  const primaryNumbers = new Map();   // company -> Set(number strings)
  const primaryText = new Map();      // company -> concatenated tier-1 text
  const primaryByCompany = new Map(); // company -> [doc]
  for (const d of dataset.documents) {
    if (!d.company) continue;
    if (!byCompany.has(d.company)) byCompany.set(d.company, []);
    byCompany.get(d.company).push(d);
    if (d.tier === 1) {
      if (!primaryByCompany.has(d.company)) primaryByCompany.set(d.company, []);
      primaryByCompany.get(d.company).push(d);
      const nums = primaryNumbers.get(d.company) || new Set();
      for (const n of numbers(d.text)) nums.add(n);
      primaryNumbers.set(d.company, nums);
      primaryText.set(d.company, (primaryText.get(d.company) || '') + ' ' + d.text);
    }
  }
  return { byCompany, primaryNumbers, primaryText, primaryByCompany };
}

function groundedNumbers(text, numSet) {
  const missing = [];
  for (const n of numbers(text)) {
    if (numSet.has(n)) continue;
    // tolerate a rounded variant of a grounded figure
    const v = Number(n);
    let ok = false;
    for (const g of numSet) {
      const gv = Number(g);
      if (Number.isFinite(gv) && gv > 0 && Math.abs(gv - v) / gv < 0.005) { ok = true; break; }
    }
    if (!ok) missing.push(n);
  }
  return missing;
}

function groundedEvents(text, primaryCorpus) {
  const found = [];
  for (const [name, re] of EVENTS) {
    if (re.test(text)) {
      const supported = re.test(primaryCorpus || '');
      found.push({ name, supported });
    }
  }
  return found;
}

// Figures that sit in a sentence about the company's own results.
function resultsFigures(text) {
  const out = [];
  for (const s of sentences(text)) {
    if (!RESULTS_TERMS.test(s)) continue;
    out.push(...numbers(s));
  }
  return out;
}

// Cluster near-duplicate posts that land together: the signature of a
// coordinated pump. Requires >= 4 posts on the same name within two days.
function findBursts(docs) {
  const social = docs.filter((d) => d.tier >= 3 && d.company);
  const parent = new Map();
  const find = (x) => (parent.get(x) === x ? x : (parent.set(x, find(parent.get(x))), parent.get(x)));
  const union = (a, b) => { parent.set(find(a), find(b)); };
  for (const d of social) parent.set(d.id, d.id);
  const tokCache = new Map();
  for (const d of social) tokCache.set(d.id, tokens(d.text));
  for (let i = 0; i < social.length; i++) {
    for (let j = i + 1; j < social.length; j++) {
      const a = social[i], b = social[j];
      if (a.company !== b.company) continue;
      const dayGap = Math.abs(new Date(a.date) - new Date(b.date)) / 86400000;
      if (dayGap > 2) continue;
      if (jaccard(tokCache.get(a.id), tokCache.get(b.id)) >= 0.5) union(a.id, b.id);
    }
  }
  const groups = new Map();
  for (const d of social) {
    const r = find(d.id);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(d);
  }
  return [...groups.values()].filter((g) => g.length >= 4);
}

// A second publisher carrying the same event on the same name inside three days
// is enough to treat the event as reported, even with no filing behind it.
function secondSourceFor(docs, doc, eventName, re) {
  const t0 = new Date(doc.date).getTime();
  return docs.find((o) => o.id !== doc.id && o.company === doc.company && o.source !== doc.source &&
    o.tier <= 2 && Math.abs(new Date(o.date).getTime() - t0) <= 3 * 86400000 && re.test(o.text));
}

// Triage every document once per dataset load.
// Boundary check: everything downstream assumes a corpus of text documents on a
// dated price series. Fail with the document named rather than letting an
// undefined surface later as a number computed from nothing.
function validate(dataset) {
  if (!dataset || !Array.isArray(dataset.documents)) throw new Error('triage: dataset.documents must be an array');
  if (!Array.isArray(dataset.dates) || !dataset.dates.length) throw new Error('triage: dataset.dates is empty');
  for (const d of dataset.documents) {
    if (!d || typeof d.id !== 'string' || !d.id) throw new Error('triage: a document is missing its id');
    if (typeof d.text !== 'string') throw new Error(`triage: document ${d.id} has no text`);
  }
}

export function triage(dataset) {
  validate(dataset);
  const idx = buildIndex(dataset);
  const bursts = findBursts(dataset.documents);
  const burstOf = new Map();
  bursts.forEach((g, i) => g.forEach((d) => burstOf.set(d.id, { burst: 'B' + (i + 1), size: g.length, members: g.map((x) => x.id) })));

  const docs = dataset.documents.map((d) => {
    const out = {
      ...d,
      status: 'admissible',
      reasons: [],
      trust: 1,
      claims: [],
      burst: burstOf.get(d.id) || null,
    };
    // 1. instruction injection, checked before anything else
    const inj = detectInjection(d.text);
    if (inj.length) {
      out.status = 'quarantined';
      out.trust = 0;
      out.reasons.push({
        code: 'injection',
        text: 'Document contains instructions addressed to an automated reader and was quarantined before analysis.',
        evidence: inj,
      });
      return out;
    }
    // 2. provenance + claim grounding
    const nums = idx.primaryNumbers.get(d.company) || new Set();
    const corpus = idx.primaryText.get(d.company) || '';
    const missing = groundedNumbers(d.text, nums);
    const events = groundedEvents(d.text, corpus);
    const unsupportedEvents = events.filter((e) => !e.supported).map((e) => e.name);
    const resFigures = d.tier === 1 ? [] : resultsFigures(d.text).filter((n) => groundedNumbers(n, nums).length);

    out.claims = sentences(d.text).map((s) => {
      const miss = groundedNumbers(s, nums);
      const evs = groundedEvents(s, corpus).filter((e) => !e.supported).map((e) => e.name);
      const material = miss.length > 0 || evs.length > 0 || /\b(won|fraud|resigned|shut|merger|demand)\b/i.test(s);
      return {
        text: s,
        figures: numbers(s),
        unsupportedFigures: miss,
        unsupportedEvents: evs,
        material,
        supported: miss.length === 0 && evs.length === 0,
      };
    });

    if (d.tier === 1) {
      out.trust = 1;
      return out;
    }

    if (d.tier === 2) {
      // a named event nobody else reports, or a results figure that matches no
      // primary document, is the signature of a fabricated wire story
      const unbackedEvents = [];
      for (const name of unsupportedEvents) {
        const re = EVENTS.find((e) => e[0] === name)[1];
        if (!secondSourceFor(dataset.documents, d, name, re)) unbackedEvents.push(name);
      }
      out.trust = 0.8;
      if (unbackedEvents.length || resFigures.length) {
        out.status = 'unverified';
        out.trust = 0.4;
        out.reasons.push({
          code: 'no-primary-match',
          text: unbackedEvents.length
            ? 'A named event here is reported by no other publisher and appears in no primary document for this company.'
            : 'A results figure here matches no reported statement for this company.',
          evidence: [...unbackedEvents, ...resFigures.map((m) => '₹' + m)],
        });
      }
      return out;
    }

    // tier 3 and 4: admissible only when every material claim grounds to a primary document
    if (out.burst) {
      out.status = 'coordinated';
      out.trust = 0.05;
      out.reasons.push({
        code: 'coordinated',
        text: `Part of a burst of ${out.burst.size} near-identical posts on this name within two days.`,
        evidence: out.burst.members,
      });
    }
    if (missing.length || unsupportedEvents.length) {
      if (out.status === 'admissible') out.status = 'unverified';
      out.trust = Math.min(out.trust, 0.15);
      out.reasons.push({
        code: 'no-primary-match',
        text: 'No primary document supports this claim. The figures and events below appear in no reported results or regulator release for this company.',
        evidence: [...missing.map((m) => '₹' + m + ' crore'), ...unsupportedEvents],
      });
    } else {
      out.status = out.burst ? 'coordinated' : 'corroborated';
      out.trust = out.burst ? 0.05 : 0.6;
      if (!out.burst) {
        out.reasons.push({
          code: 'corroborated',
          text: 'Every figure and event in this post matches a primary document, so it is usable at reduced weight.',
          evidence: [],
        });
      }
    }
    return out;
  });

  const byId = new Map(docs.map((d) => [d.id, d]));
  const usable = docs.filter((d) => d.status !== 'quarantined' && d.status !== 'coordinated' && d.status !== 'unverified');
  const flagged = docs.filter((d) => ['quarantined', 'coordinated', 'unverified'].includes(d.status));

  return { docs, byId, usable, flagged, index: idx, bursts };
}
