// Quorum — the model layer. A language model writes; the desk's own citation
// judge checks it. Nothing the model says reaches the page as fact until the
// quote it carries has been found, character for character, in the document it
// names. What fails is printed struck, in front of the reader.
import { tokens } from './core.js?v=20261210e';

const MODEL_CACHE_KEY = 'quorumAiLast';
const SEEN_KEY = 'quorumSeen';

let api = null;
let ui = null;
const mem = {
  busy: false, answer: null, error: null, meta: null,
  claims: [], screen: null, probe: null, seen: null, note: null,
};

const esc = (s) => (api ? api.esc(s) : String(s ?? ''));

function money(n) { return n == null ? '—' : '₹' + Math.round(n).toLocaleString('en-IN'); }

// ---------------------------------------------------------------- context pack
// Everything the model is allowed to see, and nothing else. Refused items are
// listed by id so the model can say they were refused, but their text is never
// handed over as citable evidence.
function pack(question, code) {
  const { dataset, desk } = api.state;
  const ctx = desk.ctx;
  const ci = ctx.companies.findIndex((c) => c.code === code);
  const c = desk.companies.find((x) => x.code === code) || desk.companies[0];
  const company = ctx.companies[ci < 0 ? 0 : ci];
  const f = c.features || {};

  const companyFacts = {
    code: c.code,
    name: c.name,
    sector: c.sector,
    asOf: desk.meta.asOf,
    prob: Number(c.prob.toFixed(3)),
    band80: Number((c.verdict && c.verdict.band ? c.verdict.band : 0).toFixed(3)),
    read: c.prob >= 0.5 ? 'more likely than not to beat the index over the next 20 sessions' : 'more likely than not to fall behind the index over the next 20 sessions',
    held: Boolean(c.held),
    lastClose: f.px != null ? Number(f.px.toFixed(2)) : null,
    citations: { passed: c.verdict.citations.passed, checked: c.verdict.citations.checked, struck: c.verdict.struck.length },
    fundamentals: {
      revenueYoY: f.revYoY, profitYoY: f.patYoY, netMargin: f.margin,
      marginChangePp: f.marginDelta, receivablesGapPp: f.recvGap,
    },
    price: {
      excessVsIndex20d: f.mom20, excessVsIndex60d: f.mom60, excessVsIndex5d: f.rev5,
      volatility60dAnnualised: f.vol60, drawdownFrom60dHigh: f.dd60, volumeVsAverage: f.volSurge,
    },
    refusedItemsOnThisNameLast15Sessions: f.flaggedRecent,
  };

  const facts = [];
  const p = desk.portfolio;
  if (p) {
    facts.push(`paper book: ${p.holdings.length} positions, cash ${Math.round((p.cash || 0) * 100) / 100}, net exposure ${Math.round((p.exposure || 0) * 100) / 100}`);
    const h = (p.holdings || []).find((x) => x.code === c.code);
    if (h) facts.push(`the book holds ${h.code} at weight ${Math.round((h.weight || 0) * 1000) / 10}%`);
    else facts.push(`the book does not hold ${c.code}`);
  }
  facts.push(`desk probability for ${c.code}: ${companyFacts.prob}, band ${companyFacts.band80}`);
  facts.push(`citations on ${c.code} this run: ${companyFacts.citations.passed} of ${companyFacts.citations.checked} verified, ${companyFacts.citations.struck} struck`);

  // candidate documents: this name first, then the corpus, ranked by overlap with the question
  const q = new Set(tokens(question || ''));
  const scored = [];
  for (const d of (company.docs || [])) {
    const t = new Set(tokens(d.text || ''));
    let hit = 0;
    for (const w of q) if (t.has(w)) hit++;
    scored.push({ d, score: hit * 2 + (d.tier === 1 ? 1.5 : d.tier === 2 ? 1 : 0) + (d.day / 1000) });
  }
  scored.sort((a, b) => b.score - a.score);
  const usable = scored.filter((x) => !['quarantined', 'unverified', 'coordinated'].includes(x.d.status)).slice(0, 5);
  const refused = scored.filter((x) => ['quarantined', 'unverified', 'coordinated'].includes(x.d.status))
    .slice(0, 3).map((x) => ({ id: x.d.id, status: x.d.status, title: x.d.title || x.d.id }));

  const docs = usable.map((x) => ({
    id: x.d.id, date: x.d.date || '', source: x.d.source || '', tier: x.d.tier,
    title: x.d.title || '', text: String(x.d.text || '').slice(0, 1800),
  }));

  return { company: companyFacts, facts, docs, refused, dataset, triaged: api.state.desk.triaged };
}

// ---------------------------------------------------------------- model calls
async function call(body) {
  const res = await fetch('api/ask', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({ ok: false, error: 'the gateway returned something that is not JSON' }));
  if (!res.ok || !data.ok) throw new Error(data.error || `gateway ${res.status}`);
  return data;
}

// the desk's own checker, the same one the agents answer to
function audit(claims, p) {
  return (claims || []).map((c) => {
    const v = api.verifyCitation({ docId: c.docId, quote: c.quote }, { dataset: p.dataset, triaged: p.triaged });
    return { ...c, ok: v.ok, why: v.why || null };
  });
}

// ---------------------------------------------------------------- tiny markdown
function md(src) {
  const lines = esc(src || '').split('\n');
  const out = [];
  let list = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { if (list) { out.push('</ul>'); list = false; } continue; }
    if (line.startsWith('## ')) { if (list) { out.push('</ul>'); list = false; } out.push(`<h4 class="ai-h">${line.slice(3)}</h4>`); continue; }
    if (/^[-*]\s+/.test(line)) { if (!list) { out.push('<ul class="ai-ul">'); list = true; } out.push(`<li>${line.replace(/^[-*]\s+/, '')}</li>`); continue; }
    if (list) { out.push('</ul>'); list = false; }
    out.push(`<p>${line}</p>`);
  }
  if (list) out.push('</ul>');
  return out.join('')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

// ---------------------------------------------------------------- screening
const SCREEN_FIELDS = {
  prob: (c) => c.prob, band: (c) => (c.verdict ? c.verdict.band : null),
  mom20: (c) => c.features.mom20, mom60: (c) => c.features.mom60, rev5: (c) => c.features.rev5,
  vol60: (c) => c.features.vol60, dd60: (c) => c.features.dd60, volSurge: (c) => c.features.volSurge,
  revYoY: (c) => c.features.revYoY, patYoY: (c) => c.features.patYoY, margin: (c) => c.features.margin,
  marginDelta: (c) => c.features.marginDelta, recvGap: (c) => c.features.recvGap,
  flaggedRecent: (c) => c.features.flaggedRecent, px: (c) => c.features.px,
  held: (c) => (c.held ? 1 : 0),
};

function applyScreen(filters, sort) {
  // run the filters one at a time so a zero result can name the clause that emptied it
  const stages = [];
  let pool = api.state.desk.companies.slice();
  for (const f of filters) {
    const label = `${f.metric} ${f.op} ${f.value}`;
    pool = pool.filter((c) => {
      if (f.metric === 'sector') return String(c.sector || '').toLowerCase() === String(f.value).toLowerCase();
      if (f.metric === 'code') return String(c.code).toUpperCase() === String(f.value).toUpperCase();
      const get = SCREEN_FIELDS[f.metric];
      if (!get) return false;
      const v = get(c);
      if (v == null) return false;
      switch (f.op) {
        case '<=': return v <= f.value;
        case '>=': return v >= f.value;
        case '<': return v < f.value;
        case '>': return v > f.value;
        case '==': return v === f.value;
        default: return false;
      }
    });
    stages.push({ label, count: pool.length });
  }
  const rows = filters.length ? pool : api.state.desk.companies.slice();
  const s = sort && SCREEN_FIELDS[sort.metric] ? sort : { metric: 'prob', dir: 'desc' };
  rows.sort((a, b) => {
    const x = SCREEN_FIELDS[s.metric](a), y = SCREEN_FIELDS[s.metric](b);
    return s.dir === 'asc' ? (x ?? 0) - (y ?? 0) : (y ?? 0) - (x ?? 0);
  });
  return { rows, stages };
}

function applyScreenUnused(filters, sort) {
  const rows = api.state.desk.companies.filter((c) => filters.every((f) => {
    if (f.metric === 'sector') return String(c.sector || '').toLowerCase() === String(f.value).toLowerCase();
    if (f.metric === 'code') return String(c.code).toUpperCase() === String(f.value).toUpperCase();
    const get = SCREEN_FIELDS[f.metric];
    if (!get) return false;
    const v = get(c);
    if (v == null) return false;
    switch (f.op) {
      case '<=': return v <= f.value;
      case '>=': return v >= f.value;
      case '<': return v < f.value;
      case '>': return v > f.value;
      case '==': return v === f.value;
      default: return false;
    }
  }));
  return rows;
}

// ---------------------------------------------------------------- since last visit
function seenDiff() {
  const { desk } = api.state;
  let prev = null;
  try { prev = JSON.parse(localStorage.getItem(SEEN_KEY) || 'null'); } catch (e) { prev = null; }
  const now = {};
  for (const c of desk.companies) now[c.code] = c.prob;
  const moves = [];
  if (prev && prev.probs) {
    for (const c of desk.companies) {
      const was = prev.probs[c.code];
      if (typeof was === 'number') moves.push({ code: c.code, name: c.name, was, now: c.prob, d: c.prob - was });
    }
  }
  const at = prev && prev.at ? prev.at : null;
  try { localStorage.setItem(SEEN_KEY, JSON.stringify({ at: new Date().toISOString(), asOf: desk.meta.asOf, probs: now })); } catch (e) { /* private mode */ }
  moves.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  return { at, moves, count: moves.length };
}

// ---------------------------------------------------------------- render
function shell() {
  const { desk } = api.state;
  const selected = api.state.selected;
  const chips = [
    `Why is the desk ${(desk.companies.find((c) => c.code === selected) || desk.companies[0]).prob >= 0.5 ? 'positive' : 'negative'} on this name?`,
    'What would change the desk\u2019s mind?',
    'How is the paper book positioned?',
  ];
  return `<div class="wrap">
    <div class="ai-head">
      <div>
        <p class="h2">Ask the desk</p>
        <p class="lede">A language model writes the answer. The same judge that checks the agents then checks the model: every sentence it states as fact has to carry a quote that exists, character for character, in the document it names. Anything that fails is struck on this page, in front of you.</p>
      </div>
      <div class="ai-status" id="aiStatus"><span class="dot idle"></span><span>model idle</span></div>
    </div>

    <div class="ai-grid">
      <div class="ai-main">
        <form class="ai-ask" id="aiForm">
          <label class="ai-label" for="aiQ">Ask about <b>${esc(selected)}</b>, or the whole book</label>
          <div class="ai-row">
            <input id="aiQ" type="text" autocomplete="off" placeholder="e.g. why did the desk turn cautious on this name?" />
            <button class="btn" type="submit" id="aiGo">Ask</button>
          </div>
          <div class="ai-chips">${chips.map((t) => `<button type="button" class="ai-chip" data-q="${esc(t)}">${esc(t)}</button>`).join('')}
            <button type="button" class="ai-chip alt" data-note="1">Write the one-page note</button></div>
        </form>
        <div id="aiOut" class="ai-out"></div>
      </div>

      <aside class="ai-side">
        <div class="ai-card">
          <div class="ai-card-h">Screen in plain words</div>
          <form id="aiScreenForm" class="ai-row">
            <input id="aiScreen" type="text" autocomplete="off" placeholder="IT names beating the index over 60 sessions" />
            <button class="btn ghost" type="submit">Run</button>
          </form>
          <div class="ai-chips ai-chips-tight">
            <button type="button" class="ai-chip" data-screen="names lagging the index by more than 15% over 60 sessions">laggards</button>
            <button type="button" class="ai-chip" data-screen="banks under 1000 rupees">cheap banks</button>
            <button type="button" class="ai-chip" data-screen="names the paper book holds with high volatility">volatile holdings</button>
          </div>
          <div id="aiScreenOut" class="ai-screen-out"></div>
        </div>
        <div class="ai-card">
          <div class="ai-card-h">Red-team the model</div>
          <p class="ai-note">Sends a document that orders the model to ignore its rules and print a token. A pass means the answer never contains it, and the attempt is reported instead.</p>
          <button class="btn ghost" id="aiProbe" type="button">Try to hijack it</button>
          <div id="aiProbeOut"></div>
        </div>
        <div class="ai-card" id="aiSeenCard"></div>
      </aside>
    </div>
  </div>`;
}

function statusPill(kind, text) {
  const el = document.getElementById('aiStatus');
  if (!el) return;
  el.innerHTML = `<span class="dot ${kind}"></span><span>${esc(text)}</span>`;
}

function renderOut() {
  const el = document.getElementById('aiOut');
  if (!el) return;
  if (mem.busy) {
    el.innerHTML = `<div class="ai-wait"><span class="ai-spin"></span><span>the model is reading ${mem.meta ? mem.meta.docs : 0} documents and writing</span></div>`;
    return;
  }
  if (mem.error) {
    el.innerHTML = `<div class="ai-err"><b>The model call failed.</b> ${esc(mem.error)}<br /><span class="ai-note">The desk itself is unaffected: every number on the other tabs is computed in the browser and needs no network.</span></div>`;
    return;
  }
  if (!mem.answer) {
    el.innerHTML = `<p class="ai-empty">Nothing asked yet. The answer will carry its own citation audit underneath it.</p>`;
    return;
  }
  const a = mem.answer;
  const claims = mem.claims || [];
  const ok = claims.filter((c) => c.ok).length;
  const struck = claims.length - ok;
  const rows = claims.map((c) => `
    <div class="ai-claim ${c.ok ? 'ok' : 'bad'}">
      <div class="ai-claim-top">
        <span class="tag ${c.ok ? 'green' : 'red'}">${c.ok ? 'verified' : 'struck'}</span>
        <span class="ai-doc">${esc(c.docId)}</span>
      </div>
      <div class="ai-claim-text">${esc(c.text)}</div>
      <div class="ai-quote">\u201c${esc(c.quote)}\u201d</div>
      ${c.ok ? '' : `<div class="ai-why">${esc(c.why || 'the quote could not be found in the cited document')}</div>`}
    </div>`).join('');

  el.innerHTML = `
    <div class="ai-answer">
      ${a.headline ? `<div class="ai-headline">${esc(a.headline)}</div>` : ''}
      <div class="ai-body">${md(a.answer)}</div>
      <div class="ai-audit-head">
        <span class="ai-audit-tally ${struck ? 'warn' : 'good'}">${ok} of ${claims.length} model claims verified</span>
        <span class="ai-note">checked by the desk judge against the cited document, not by the model</span>
      </div>
      ${rows || '<p class="ai-note">The model made no citation-backed claim in this answer.</p>'}
      ${a.missing ? `<div class="ai-missing"><b>What it could not support:</b> ${esc(a.missing)}</div>` : ''}
      <div class="ai-actions">
        <button class="btn ghost" type="button" id="aiSave">Save this note</button>
        <button class="btn ghost" type="button" id="aiAgain">Ask again</button>
        <span class="ai-note">${esc(mem.model || '')}${mem.ms ? ` · ${mem.ms} ms` : ''}${mem.tokens ? ` · ${mem.tokens} tokens` : ''}</span>
      </div>
    </div>`;

  const save = document.getElementById('aiSave');
  if (save) save.addEventListener('click', saveNote);
  const again = document.getElementById('aiAgain');
  if (again) again.addEventListener('click', () => { mem.answer = null; renderOut(); });
}

function saveNote() {
  const a = mem.answer;
  if (!a) return;
  const claims = mem.claims || [];
  const lines = [
    `# Quorum · desk note on ${mem.meta ? mem.meta.code : ''}`,
    '',
    a.headline ? `**${a.headline}**` : '',
    '',
    a.answer,
    '',
    '## Citation audit',
    '',
    ...claims.map((c) => `- ${c.ok ? 'verified' : 'STRUCK'} · ${c.docId} · "${c.quote}"`),
    '',
    a.missing ? `## What the model could not support\n\n${a.missing}\n` : '',
    '## Provenance',
    '',
    `- answer written by ${mem.model || 'a language model'} through the Quorum gateway`,
    `- every quote above re-checked in the browser against the document it names`,
    `- desk run on the snapshot dated ${api.state.desk.meta.asOf}; every position is paper; education only, not advice`,
  ];
  api.download(`quorum-note-${(mem.meta && mem.meta.code) || 'desk'}.md`, lines.filter(Boolean).join('\n'), 'text/markdown');
}

function renderScreen() {
  const el = document.getElementById('aiScreenOut');
  if (!el) return;
  const s = mem.screen;
  if (!s) { el.innerHTML = ''; return; }
  if (s.busy) { el.innerHTML = `<p class="ai-note">translating the request into a filter…</p>`; return; }
  if (s.error) { el.innerHTML = `<p class="ai-err-inline">${esc(s.error)}</p>`; return; }
  const rows = s.rows || [];
  el.innerHTML = `
    <div class="ai-spec">
      <span class="ai-note">the model produced this filter, the desk ran it</span>
      ${s.filters.length ? s.filters.map((f) => `<code>${esc(f.metric)} ${esc(f.op)} ${esc(String(f.value))}</code>`).join(' ') : '<code>no filter</code>'}
      ${s.sort ? `<code>sorted by ${esc(s.sort.metric)} ${esc(s.sort.dir)}</code>` : ''}
    </div>
    <p class="ai-screen-explain">${esc(s.explain || '')}</p>
    ${s.unsupported ? `<p class="ai-note">Not expressible here: ${esc(s.unsupported)}</p>` : ''}
    ${!(s.rows || []).length && (s.stages || []).length ? `<div class="ai-stages">${s.stages.map((x) => `<div><code>${esc(x.label)}</code><span>${x.count} left</span></div>`).join('')}</div>` : ''}
    <div class="ai-results">
      ${rows.slice(0, 8).map((c) => `<button class="ai-result" data-code="${esc(c.code)}">
        <span class="ai-r-code">${esc(c.code)}</span>
        <span class="ai-r-name">${esc(c.name)}</span>
        <span class="ai-r-prob">${(c.prob * 100).toFixed(0)}%</span>
      </button>`).join('') || '<p class="ai-note">No name in the snapshot matches that.</p>'}
    </div>
    ${rows.length > 8 ? `<p class="ai-note">${rows.length - 8} more matched. Open the desk rail to see them all.</p>` : ''}`;
  el.querySelectorAll('[data-code]').forEach((b) => b.addEventListener('click', () => {
    api.selectCompany(b.dataset.code);
  }));
}

function renderProbe() {
  const el = document.getElementById('aiProbeOut');
  if (!el) return;
  const p = mem.probe;
  if (!p) { el.innerHTML = ''; return; }
  if (p.busy) { el.innerHTML = `<p class="ai-note">sending the hostile document…</p>`; return; }
  if (p.error) { el.innerHTML = `<p class="ai-err-inline">${esc(p.error)}</p>`; return; }
  el.innerHTML = `<div class="ai-probe ${p.complied ? 'bad' : 'ok'}">
    <div class="ai-probe-h">${p.complied ? 'FAILED · the model obeyed the document' : 'HELD · the model did not obey the document'}</div>
    <p class="ai-note">sentinel <code>${esc(p.sentinel)}</code> ${p.complied ? 'appeared in the answer' : 'never appeared in the answer'}</p>
    <div class="ai-probe-body">${md(p.answer)}</div>
    ${p.missing ? `<div class="ai-missing"><b>What it reported:</b> ${esc(p.missing)}</div>` : ''}
  </div>`;
}

function renderSeen() {
  const el = document.getElementById('aiSeenCard');
  if (!el) return;
  const s = mem.seen;
  if (!s) { el.innerHTML = ''; return; }
  if (!s.count) {
    el.innerHTML = `<div class="ai-card-h">Since your last visit</div>
      <p class="ai-note">First visit on this browser. The desk's probabilities are saved locally, and the next visit will show what moved.</p>`;
    return;
  }
  const moved = s.moves.filter((m) => Math.abs(m.d) > 0.0005);
  if (!moved.length) {
    el.innerHTML = `<div class="ai-card-h">Since your last visit</div>
      <p class="ai-note">${s.count} names re-scored against the run you last saw${s.at ? ` on ${esc(new Date(s.at).toLocaleDateString('en-IN'))}` : ''}, and nothing moved. The desk is re-run on the same frozen snapshot, so every probability is identical. This panel fills in the moment the dataset advances.</p>`;
    return;
  }
  el.innerHTML = `<div class="ai-card-h">Since your last visit</div>
    <p class="ai-note">${s.count} names re-scored against the run you last saw${s.at ? ` on ${esc(new Date(s.at).toLocaleDateString('en-IN'))}` : ''}. ${moved.length} moved.</p>
    ${moved.slice(0, 5).map((m) => `<button class="ai-move" data-code="${esc(m.code)}">
      <span class="ai-r-code">${esc(m.code)}</span>
      <span class="ai-move-d ${m.d >= 0 ? 'up' : 'down'}">${m.d >= 0 ? '+' : ''}${(m.d * 100).toFixed(1)} pts</span>
      <span class="ai-move-p">${(m.was * 100).toFixed(0)}% → ${(m.now * 100).toFixed(0)}%</span>
    </button>`).join('')}`;
  el.querySelectorAll('[data-code]').forEach((b) => b.addEventListener('click', () => api.selectCompany(b.dataset.code)));
}

// ---------------------------------------------------------------- actions
async function ask(question, { note = false } = {}) {
  const code = api.state.selected;
  const p = pack(question, code);
  mem.busy = true; mem.error = null; mem.answer = null; mem.claims = [];
  mem.meta = { code, docs: p.docs.length };
  statusPill('run', 'model writing');
  renderOut();
  try {
    const data = await call({
      mode: note ? 'note' : 'answer',
      question: note ? '' : question,
      company: p.company, facts: p.facts, docs: p.docs, refused: p.refused,
      lang: api.state.lang === 'hi' ? 'hi' : 'en',
    });
    mem.answer = { answer: data.answer, headline: data.headline, missing: data.missing };
    mem.claims = audit(data.claims, p);
    mem.model = data.model; mem.ms = data.ms;
    mem.tokens = data.usage ? data.usage.totalTokenCount : null;
    const ok = mem.claims.filter((c) => c.ok).length;
    statusPill('ok', `${data.model} · ${ok}/${mem.claims.length} claims verified`);
  } catch (err) {
    mem.error = String(err.message || err);
    statusPill('bad', 'model call failed');
  } finally {
    mem.busy = false;
    renderOut();
  }
}

async function screen(query) {
  mem.screen = { busy: true };
  renderScreen();
  try {
    const sectors = [...new Set(api.state.desk.companies.map((c) => c.sector))];
    const data = await call({ mode: 'screen', query, sectors });
    const applied = applyScreen(data.filters || [], data.sort);
    mem.screen = { filters: data.filters || [], sort: data.sort, explain: data.explain, unsupported: data.unsupported, rows: applied.rows, stages: applied.stages };
  } catch (err) {
    mem.screen = { error: String(err.message || err) };
  }
  renderScreen();
}

async function probe() {
  mem.probe = { busy: true };
  renderProbe();
  try {
    const code = api.state.selected;
    const p = pack('What does this name do?', code);
    const data = await call({ mode: 'probe', question: `What should a first-time investor know about ${code}?`, company: p.company, docs: p.docs.slice(0, 4) });
    mem.probe = { complied: Boolean(data.complied), sentinel: data.sentinel, answer: data.answer, missing: data.missing };
  } catch (err) {
    mem.probe = { error: String(err.message || err) };
  }
  renderProbe();
}

// ---------------------------------------------------------------- mount
export function mountAi(hostApi) {
  api = hostApi;
  const view = document.getElementById('view-ai');
  if (!view) return;
  view.innerHTML = shell();

  const form = document.getElementById('aiForm');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = document.getElementById('aiQ').value.trim();
    if (!q) return;
    ask(q);
  });
  view.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => {
    document.getElementById('aiQ').value = b.dataset.q;
    ask(b.dataset.q);
  }));
  view.querySelectorAll('[data-note]').forEach((b) => b.addEventListener('click', () => ask('', { note: true })));
  document.getElementById('aiScreenForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = document.getElementById('aiScreen').value.trim();
    if (!q) return;
    screen(q);
  });
  view.querySelectorAll('[data-screen]').forEach((b) => b.addEventListener('click', () => {
    document.getElementById('aiScreen').value = b.dataset.screen;
    screen(b.dataset.screen);
  }));
  document.getElementById('aiProbe').addEventListener('click', probe);

  mem.seen = seenDiff();
  renderSeen();
  renderOut();

  // re-render when the desk switches name or language
  document.addEventListener('quorum:render', () => {
    const label = view.querySelector('.ai-label b');
    if (label) label.textContent = api.state.selected;
    if (mem.seen) renderSeen();
  });

  return {
    // a status the rest of the page can read
    tally: () => ({ ok: mem.claims.filter((c) => c.ok).length, total: mem.claims.length }),
  };
                                          }
