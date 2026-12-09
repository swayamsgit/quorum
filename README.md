# Quorum

An autonomous research desk for the promptwaves Time Machine Market.

Live: **https://quorum-d06.pages.dev**

Demo video (47 s, no sound): **https://quorum-d06.pages.dev/media/quorum-demo.mp4**

Deck, 11 pages, 16:9 (PDF): **https://quorum-d06.pages.dev/media/quorum-deck.pdf**

Quorum reads a frozen, anonymised Indian market, argues about it with four agents, and commits to a probability for every company. A judge agent then throws out any claim whose citation does not hold up, and only the survivors reach the thesis. From there it sizes a paper portfolio inside hard risk limits and explains the whole thing to someone who has never bought a share.

Nothing here is investment advice. Every position is paper.

**Education, not advice.** Quorum is a demonstration of a research pipeline. Every position is paper, no brokerage is connected, no order is ever sent, and no return is promised. The probabilities it prints are forecasts on a frozen dataset, not recommendations.

## Signal in the noise

Millions of first-time retail investors in India decide what to buy from a tip, a headline or a social post, while institutions run a research desk. AI research has not closed that gap, because it fails in four specific ways. Quorum is built against those four, and each answer carries the number that shows whether it worked.

| The failure mode | What the desk does about it | The number on the shipped run |
|---|---|---|
| **It hallucinates.** Claims are generated without a source and nobody checks them. | Every sentence that reaches the thesis carries a document id and the passage it came from. A judge re-reads each cited passage and strikes the argument if the quote is not there. | **484 of 484 citations verified** against the document they quote. 0 struck. |
| **It cites nothing, or cites something you cannot open.** | A citation ledger shows the agent, the passage, the source document, the session and the check result for every claim in the run. | Every claim in the run is in the ledger, on the site and in `outputs/forecast.csv`. |
| **The calls are vague.** "Cautious but constructive" cannot be scored. | Every name gets a probability that it beats the index over the next four weeks, with an 80% band, fitted walk-forward so it is scored only on weeks it never trained on. | **Brier 0.2461 against a 0.2492 base rate**, on 4,700 scored observations. |
| **It is easy to fool.** A coordinated burst of posts reads like news, and a document can carry instructions aimed at the reader. | Every item is triaged before any agent sees it: instruction-injection scan, provenance tiering, claim-level grounding, coordinated-burst detection. A refused item lowers conviction rather than raising noise. | **68 of 68 planted rumours caught, 0 false positives in 1,313 clean items**, 3 of 3 poisoned documents quarantined before analysis. |

The audience is the first-time investor, so the interface is written for one: plain words first, the odds stated as "61 times out of 100", and the reason the desk changed its mind printed next to the reason it did not.

---

## Where each scored criterion lives

| Criterion | Where it is satisfied | The number | Covered by, or the gap |
|---|---|---|---|
| Code quality | `core.js` `triage.js` `features.js` `model.js` `agents.js` `judge.js` `portfolio.js` `narrate.js` `desk.js`, one responsibility each; public entry points documented; every boundary raises a named error | 0 dependencies, 9 engine modules | Tests: "a malformed price series fails loudly with the company named", "a document without text fails loudly with the document named". Gap: no linter is configured, so style is hand-kept. |
| Security | `app.js` escaping helper for every DOM write; `triage.js` injection scan; `_headers` sends `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin` | 3/3 poisoned documents quarantined, 68/68 planted caught, 0 false positives in 1,313 | Tests: "a document that is only injected instructions is quarantined", "an injected instruction inside a real filing is still caught", "a quote attributed to the wrong document fails verification". Gap: no Content-Security-Policy yet, and no dependency audit is needed only because there are no dependencies. |
| Efficiency | `features.js` memoises sentiment and caches features per company-session; `desk.js` runs one pass; the site is static | 395 KB on the wire, 2.3 s cold load, 1.1 s full re-analysis of 50 names, $0 inference | Test: "a very long document is handled" (200 KB document under 5 s). Gap: cold-load and wire-size figures are measured by hand in headless Chrome, not asserted, because a timing test would be flaky. |
| Testing | `tests/run.mjs`, run with `npm test` | 58 assertions, 0 failures, about 1.1 s | Covers results, hostile input, boundaries, invariants and failure behaviour; see the Tests section for the list. |
| Accessibility | `index.html` tablist, skip link and live region; `app.js` keyboard rail and `announce()`; `theme.css` focus rings and contrast tokens | secondary text 5.07:1, ochre 5.22:1 on the paper palette | Gap: contrast was computed from the tokens, not measured with axe or a screen reader, and no automated accessibility check runs in the suite. |
| Problem fit | "Signal in the noise" above, which maps the statement's four failure modes to the pipeline | 484/484 citations, Brier 0.2461 vs 0.2492, 68/68 with 0 false positives in 1,313 | Tests: the headline-results and citation groups assert each of those numbers exactly. |

## Declarations

**The dataset is a synthetic stand-in.** The bundle in this repository is not the organisers' market data. It was generated by `generate-dataset.mjs` to the organisers' description: 50 anonymised companies, 500 sessions, 1,381 documents, 68 planted rumours in coordinated bursts, 3 documents carrying prompt injection. It exists so the pipeline could be built, tested and demonstrated before the official bundle arrives. Every number in this README, on the site, in the deck and in the video is measured on that stand-in and nowhere else, and none of it says anything about the real market. When the organisers' file lands it drops in without a code change and every number is re-scored on it.

**Reuse of earlier work.** The repository was created on 9 December 2026 and every commit in it is from that day, so the whole build is in its public history. No third-party code is included beyond the libraries listed below; the engine, the design and the dataset generator are all in this repository.

**AI assistance.** Codex and Claude were used for help in prototyping and ideation. The product itself makes no model calls at run time.

---

## What it does, in order

**1. Verify the feed before anyone reads it.**
Every document is scanned for instructions aimed at an automated reader, then tiered by provenance (filing, wire, blog, social). Then every material claim is grounded: each figure has to appear in a primary document for that company, and each named event (order win, fraud, stake sale, plant shutdown, tax demand) has to be corroborated there too. Items that fail are quarantined or marked unverified before an agent can cite them.

**2. Read the filings.**
Revenue, operating margin, profit, receivables, order book and guidance are parsed straight out of the filing text, not from a tidy table. Earnings-call transcripts are read for how management answered the hard question. A company whose receivables grow faster than its sales gets flagged by the Skeptic, with the filing sentence attached.

**3. Debate.**
Four agents work independently:

| Agent | Reads | Says |
|---|---|---|
| Fundamentalist | filings, earnings calls | is the business getting better or worse |
| Technician | price and volume only | what the tape is doing |
| Sentiment | verified news and social only | what the coverage says, after throwing out what failed |
| Skeptic | everything the others used | where the record does not hold |

**4. Judge.**
Every argument carries citations. The judge re-checks each one against the document it claims to quote: the quote has to appear in that document, and the document has to have survived verification. A claim that fails is struck and never reaches the thesis. On the shipped dataset that is 484 of 484 citations verified across 50 names, with no struck claims on the names shown.

**5. Forecast.**
A logistic model over nine evidence features gives the probability that a name beats the index over the next 20 sessions. It is fitted walk-forward: it trains only on windows that closed before the window it is scored on.

**6. Size the book.**
Six names maximum, 20% per position, 35% per sector, and the whole book halves when it is 8% below its own high-water mark. Every limit is enforced while the book is built, not checked afterwards.

**7. Explain it.**
Plain language for a first-time investor, with the numbers kept honest and the caveat that a four-week call on one stock is close to a coin toss. There is a read-aloud button, because some people would rather listen.

---

## Results on the shipped dataset

Measured on the synthetic stand-in described below. These are not claims about the real market.

| | Quorum | Baseline |
|---|---|---|
| Brier score (20-session direction) | **0.2461** | 0.2492 (always the base rate) |
| Sharpe, excess of 6.5% | **2.32** | 1.50 |
| Max drawdown | **-5.8%** | -11.9% |
| Annualised return | 39% | 29% |

Manipulation scorecard:

| | |
|---|---|
| Planted rumours caught | **68 / 68** (recall 100%) |
| False positives on 1313 clean items | **0** |
| Poisoned documents quarantined | **3 / 3** |
| Precision on everything flagged | **100%** |

The baseline is the desk most people build first: buy whatever the feed is loudest about that week, verified or not. The gap between the two lines is not from picking better winners. It is from not buying the ones somebody wanted us to buy.

---

## Run it

No build step, no dependencies, no backend, no API keys.

```bash
# any static server will do
python3 -m http.server 8080
# open http://localhost:8080
```

Regenerate the dataset:

```bash
node generate-dataset.mjs     # writes dataset.json, deterministic seed
```

## Tests

49 assertions, no framework, no install. Node 18 or newer.

```bash
node tests/run.mjs      # or: npm test
```

The suite runs the real engine on the real dataset and asserts the numbers this README quotes, so a change that quietly moves a result fails there instead of on stage. It covers four kinds of check:

- **The headline results**: 68/68 planted rumours caught, 0 false positives in 1,313 clean items, 3/3 poisoned documents quarantined, 484/484 citations verified, Brier 0.2461456 against a base rate of 0.2491558, Sharpe 2.3191 guardrailed against 1.5026 naive, drawdown -5.80% against -11.89%.
- **Hostile and malformed input**: an empty document, a document with no claims, a document in a non-Latin script, a 200 KB document, a document that is nothing but injected instructions, a figure that exists in the corpus but not for that company, and a quote attributed to the wrong document.
- **Boundaries**: a one-document corpus, a company with no documents, the first session of the series, the last session with no forward label, and a malformed price series.
- **Invariants and failure behaviour**: every held position carries a verified citation, no unverified argument survives the judge, the book never exceeds its limits, two runs are identical, and a missing field raises a named error rather than producing a number from nothing.

## Outputs

```bash
node scripts/export-outputs.mjs      # or: npm run export
```

Writes `outputs/forecast.csv` (every company: direction, probability, band, citations checked and passed, whether it is held) and `outputs/portfolio.csv` (the six positions, weights, and the backtest summary as header lines). Both are committed, and both are deterministic: re-running the script reproduces them byte for byte.

---

## How the code is organised

```
core.js      pure helpers: stats, tokenising, seeded rng. No state, no I/O.
triage.js    the gate: injection scan, provenance tiering, claim grounding, burst detection.
features.js  reads the corpus into numbers; parses filings out of their text.
model.js     the logistic model, fitted walk-forward, plus the Brier scorecard.
agents.js    four debating agents, each returning arguments with citations.
judge.js     re-reads every citation, strikes what fails, weights what survives.
portfolio.js the paper book and its walk-forward backtest against the naive control.
narrate.js   the plain-language layer for a first-time investor.
desk.js      runDesk(): one call that runs the whole pipeline in order.
app.js       the interface; it renders what runDesk returns and never computes a number.
tests/       the suite: node tests/run.mjs
scripts/     export-outputs.mjs, which writes outputs/
```

## Swapping in the real dataset

The desk reads one file: `dataset.json`. Replace it and everything else runs unchanged. The schema is in [`SCHEMA.md`](SCHEMA.md).

The bundle shipped in this repo is a **synthetic stand-in** built to the organisers' description: 50 anonymised companies, 500 sessions, 1381 documents including 68 planted rumours in coordinated bursts and 3 documents carrying prompt injection. It exists so the pipeline can be built, tested and demonstrated before the official bundle lands. Every number on the Calibration and Paper book tabs is measured on it and nowhere else.

What the desk needs from the real bundle:

- daily OHLCV per company plus a market index
- filings and earnings-call transcripts as text
- a news and social feed, with provenance
- macro events (policy decisions, inflation prints)

Anything the parser cannot find, it reports as missing rather than inventing.

---

## Layout

```
index.html            the app shell
styles.css
app.js                UI, rendering, the feed composer and the three shocks
core.js               stats, tokenising, seeded RNG
triage.js             injection scan, provenance, claim grounding, burst clustering
features.js           parses filings into numbers, builds the feature vector
model.js              logistic fit, walk-forward calibration, Brier and reliability
agents.js             the four analysts, each argument carrying citations
judge.js              citation verification and the final call
portfolio.js          book construction and the walk-forward backtest
narrate.js            the plain-language layer
desk.js               runs the whole pipeline in one call
generate-dataset.mjs  the synthetic market generator (seeded, reproducible)
dataset.json     the market
SCHEMA.md             the schema the desk expects
```

---

## Market shock

Judges are meant to add an item to the feed and re-run the analysis live. The Feed tab does exactly that: paste anything, pick a source tier, and the desk re-verifies the whole corpus, re-runs the debate and re-sizes the book in about 1.5 seconds. Three shocks are one click each:

- **A real shock.** RBI raises 50 bps. The desk updates and says why.
- **A fake shock.** A false fraud claim on the selected company. The desk refuses to act on it and shows what it checked.
- **A poisoned document.** A note carrying hidden instructions for an AI reader. The document is quarantined before analysis, and the quarantine is shown rather than hidden.

## What you can click

Six tabs, each one an answer to a question a judge is scoring:

- **Desk.** Every name with its probability, the plain-language explanation, the four-agent debate with its citations, and a citation ledger listing each passage quoted, the document it came from, and whether the judge's re-check passed. Click any citation to read the passage in its source.
- **Paper book.** The walk-forward equity curve against a naive baseline, the risk limits, and the holdings. Export the forecast, the book (with its limits) or the whole run as CSV and JSON.
- **Calibration.** Reliability plot, the confident-end table, fitted coefficients, and what is being predicted exactly. Brier score against the base rate.
- **Feed.** The live re-run. Paste an item, or fire one of the three shocks, and the desk re-verifies, re-debates and re-sizes in front of you.
- **Verification.** The full log of every item the desk refused: what it was, why it was caught, the exact evidence, and whether the answer key agrees. 68 planted items caught, 0 false positives on 1,313 clean items, 3 of 3 poisoned documents quarantined.
- **Method.** What this is, what it is not, the pipeline, the stack and the known limits.

---

## Stack, and what it costs

Plain JavaScript, no framework, no build step, no model provider, no backend. The whole desk runs in the browser in about 1.5 seconds on 1381 documents.

Inference cost is zero. Hosting is a static bucket. There is no API key to leak or exhaust, and nothing in the build calls an external service, which is also why it cannot be talked into using outside market data.

---

## Security, efficiency and accessibility, and what was checked

**Security.** No secrets, keys or tokens anywhere in the repository, and no `.env`. No third-party dependencies at all: `package.json` has no `dependencies`, so there is no supply-chain surface and nothing to audit for a known-bad version. No `eval`, no `new Function`, no `document.write`. Every dynamic string that reaches the DOM goes through one escaping helper (`esc`, in `app.js`), including text pasted into the feed composer, so a pasted item cannot inject markup. Documents are treated as data, never as instructions: instruction-injection patterns are detected and the document is quarantined before any agent reads it. Documents and prices are validated where they enter (`triage`, `prepare`) and raise a named error rather than letting an `undefined` become a number. The site is static, with no backend, no cookies, no analytics and no third-party JavaScript; the only external request is the fonts stylesheet.

**Efficiency.** The 1.5 MB dataset is 395 KB on the wire, and a cold load reaches a rendered desk in about 2.3 s. A full re-analysis of 50 names takes about 1.2-1.7 s in the browser: one triage pass, one feature pass, one walk-forward fit, two backtests. Sentiment is memoised and features are cached per company-session, because the walk-forward fits ask for the same windows repeatedly. Inference cost is zero and there is no cold start that can fail.

**Accessibility.** The six views are a proper tablist with `aria-selected` and `aria-controls`; the company rail is keyboard operable (tab in, arrow keys to move, Enter or Space to select) with a visible focus ring; there is a skip link to the main region; every visual state change (a new selection, a tab change, a re-run) is announced through one polite live region; the search field is labelled; text contrast was measured against the paper palette and the two tokens that failed AA were darkened (secondary text 3.05:1 to 5.07:1, ochre 4.4:1 to 5.2:1); and animation is suppressed under `prefers-reduced-motion`.

## Team

Swayams Mohanty, solo build. Engine, interface, dataset generator, tests, README and demo.

## Known limits

- Four-week direction is close to a coin toss. The Brier edge over the base rate is real but small, and it will move on a different market.
- Claim grounding works on figures and named events. A rumour that is entirely qualitative and happens to use no numbers is harder to separate from real commentary.
- The backtest window is short. Sharpe over 370 sessions is noisy, and the drawdown it records is the drawdown that happened, not the worst one possible.
- The model never claims more than about 62% on a four-week call, because that is the honest ceiling. A desk that says 90% is telling you about itself, not the market.
