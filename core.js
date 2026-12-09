// Quorum — shared stats and text helpers. No dependencies, runs in Node and the browser.

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
export function sd(a) {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1));
}
export function quantile(a, q) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const p = (s.length - 1) * q;
  const lo = Math.floor(p), hi = Math.ceil(p);
  return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (p - lo);
}
export const pct = (x, d = 1) => (x * 100).toFixed(d) + '%';

export const STOP = new Set(('a an the and or of to in on for from with by as at is are was were be been being this that these those it its ' +
  'we our you your they their he she his her has have had do does did not no but if then than so such into over under about more most ' +
  'said says say will would can could may might should must also just very much many any all some other new one two').split(' '));

export function tokens(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[₹$]/g, ' ')
    .split(/[^a-z0-9.%-]+/)
    .filter((t) => t && t.length > 1 && !STOP.has(t))
    .map((t) => t.replace(/[.,]+$/, ''));
}

export function numbers(text) {
  const out = [];
  const re = /\d[\d,]*(?:\.\d+)?/g;
  let m;
  while ((m = re.exec(text || ''))) {
    const raw = m[0].replace(/,/g, '');
    const v = Number(raw);
    if (Number.isFinite(v) && (raw.includes('.') || v >= 100)) out.push(raw);
  }
  return out;
}

export function jaccard(a, b) {
  const A = new Set(a), B = new Set(b);
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  const uni = A.size + B.size - inter;
  return uni ? inter / uni : 0;
}

export function overlap(a, b) {
  const A = new Set(a), B = new Set(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / Math.min(A.size, B.size);
}

export function sentences(text) {
  return (text || '').split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 12);
}

export const fmtCr = (x) => '₹' + Math.round(x).toLocaleString('en-IN') + ' crore';

// seeded PRNG so every run of the desk is reproducible
export function rng(seed = 42) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function logit(p) { return Math.log(p / (1 - p)); }
export function sigmoid(z) { return 1 / (1 + Math.exp(-z)); }
