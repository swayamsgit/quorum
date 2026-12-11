# Quorum

An autonomous research desk for Indian equities. Built for the promptwaves hackathon, running on real NSE prices, real reported results and real published news.

Live: **https://quorum-d06.pages.dev**

Demo video (46 s): narrated **https://quorum-d06.pages.dev/media/quorum-demo-narrated.mp4** · silent **https://quorum-d06.pages.dev/media/quorum-demo.mp4**

Deck, 11 pages, 16:9 (PDF): **https://quorum-d06.pages.dev/media/quorum-deck.pdf**

Quorum reads a frozen snapshot of the Indian market, argues about it with four agents, and commits to a probability for every company. A judge agent then throws out any claim whose citation does not hold up, and only the survivors reach the thesis. From there it sizes a paper portfolio inside hard risk limits and explains the whole thing to someone who has never bought a share.

Nothing here is investment advice. Every position is paper.

**Education, not advice.** Quorum is a demonstration of a research pipeline. Every position is paper, no brokerage is connected, no order is ever sent, and no return is promised. The probabilities it prints are forecasts on a frozen dataset, not recommendations.

## Plain language, in English and Hindi

Every name carries a plain-language read for a first-time investor: what the desk thinks, why, what it threw out, and what the risk is. The header switches that read to Hindi. The Hindi is written as whole sentences rather than assembled from English fragments, and every number, tag and source stays exactly as filed.

## Signal in the noise

Millions of first-time retail investors in India decide what to buy from a tip, a headline or a social post, while institutions run a research desk. AI research has not closed that gap, because it fails in four specific ways. Quorum is built against those four, and each answer carries the number that shows whether it worked.

| The failure mode | What the desk does about it | The number on the shipped run |
|---|---|---|
| **It hallucinates.** Claims are generated without a source and nobody checks them. | Every sentence that reaches the thesis carries a document id and the passage it came from. A judge re-reads each cited passage and strikes the argument if the quote is not there. | **285 of 294 citations verified** against the document they quote. The 9 that failed were struck and never reached a thesis. |
| **It cites nothing, or cites something you cannot open.** | A citation ledger shows the agent, the passage, the source document, the session and the check result for every claim in the run. | Every claim in the run is in the ledger, on the site, name by name. |
| **The calls are vague.** "Cautious but constructive" cannot be scored. | Every name gets a probability that it beats the Nifty 50 over the next four weeks, with an 80% band, fitted walk-forward so it is scored only on sessions it never trained on. | **Brier 0.2512 against 0.2510** for always guessing the base rate, over 15,180 out-of-sample predictions in six rolling folds. |
| **It is easy to fool.** A coordinated burst of posts reads like news, and a document can carry instructions aimed at the reader. | Every item is triaged before any agent sees it: instruction-injection scan, provenance tiering, claim-level grounding, coordinated-burst detection. A refused item lowers conviction rather than raising noise. | **68 of 68 planted attacks caught, 0 of 518 real documents wrongly accused**, 4 of 4 poisoned documents quarantined before analysis. |

The audience is the first-time investor, so the interface is written for one: plain words first, the odds stated as "61 times out of 100", and the reason the desk changed its mind printed next to the reason it did not.

---

## Where each scored criterion lives

| Criterion | Where it is satisfied | The number | Covered by, or the gap |
|---|---|---|---|
| Code quality | `core.js` `triage.js` `redteam.js` `features.js` `model.js` `agents.js` `judge.js` `portfolio.js` `narrate.js` `desk.js`, one responsibility each; public entry points documented; every boundary raises a named error | 0 dependencies, 10 engine modules | A malformed price series or a document with no text raises a named error instead of producing a number. Gap: no linter is configured, so style is hand-kept. |
| Security | `app.js` escaping helper for every DOM write; `triage.js` injection scan; `_headers` sends `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin` | 4/4 poisoned documents quarantined, 68/68 planted attacks caught, 0 of 518 real documents wrongly accused | An injected instruction inside an otherwise real filing is still caught, and a quote attributed to the wrong document fails verification. Gap: no Content-Security-Policy yet, and no dependency audit is needed only because there are no dependencies. |
| Efficiency | `features.js` memoises sentiment and caches features per company-session; `desk.js` runs one pass; the site is static | 1.0 MB dataset, ~1.0 s full re-analysis of 44 names and 518 documents, $0 inference | A 200 KB document is handled in under 5 s. Gap: cold-load and wire-size figures are measured by hand in headless Chrome, not asserted. |
| Accessibility | `index.html` tablist, skip link and live region; `app.js` keyboard rail and `announce()`; `theme.css` focus rings and contrast tokens | secondary text 5.07:1, ochre 5.22:1 on the paper palette | Gap: contrast was computed from the tokens, not measured with axe or a screen reader, and no automated accessibility check runs. |
| Problem fit | "Signal in the noise" above, which maps the statement's four failure modes to the pipeline | 285/294 citations, Brier 0.2512 vs 0.2510, 68/68 planted attacks with 0 real documents accused | Each number above is what the shipped snapshot produces when the desk runs. |

## Data sources

Everything the desk reads was pulled from free public endpoints by a fetch script that is not part of this repository. No key, no account, no card, no paid tier.

| Source | What it supplies | Terms |
|---|---|---|
| Yahoo Finance chart API | daily split- and dividend-adjusted OHLCV for 44 NSE companies and the Nifty 50 | public endpoint, no key, quotes are delayed |
| Yahoo Finance fundamentals timeseries and quoteSummary | reported quarterly revenue, net profit and full-year statements | public endpoint, no key |
| Economic Times, Business Standard, Mint, The Hindu BusinessLine, CNBC-TV18, Moneycontrol | headline, summary, date and link for company news | publisher RSS feeds; we keep the headline, the summary and a link back |
| Reserve Bank of India press releases | policy and price-stability releases | public feed |

The snapshot in `dataset.json` is 44 companies, 495 sessions from 2024-12-10 to 2026-12-10, and 518 documents: 398 reported results statements, 114 published news items and 6 RBI releases. It is committed, so the site a judge opens is exactly the data these numbers were measured on.

What the snapshot does not contain, and does not fake: there is no free feed of Indian social posts, so the desk has no social layer. The news window is the twelve days the publisher feeds carry; before that the desk holds prices and reported results only. Reported results are dated 45 days after the quarter ends, the outer limit SEBI allows, so the desk never sees a quarter before it could have been published.

**Refreshing it.** `dataset.json` is committed, so the site a judge opens is exactly the data these numbers were measured on. Replacing that file with a newer snapshot is the only change needed: the desk rebuilds itself from the file. A source that is down keeps whatever it had; no number is invented to fill the gap.

**AI assistance.** Claude and Codex were used while building this. Every number the desk prints is computed in the browser with no model. The one place a model is called is the Ask the desk tab, server-side and on a free tier.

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
Every argument carries citations. The judge re-checks each one against the document it claims to quote: the quote has to appear in that document, and the document has to have survived verification. A claim that fails is struck and never reaches the thesis. On the shipped dataset that is 285 of 294 citations verified across 44 names, and the 9 that failed were struck.

**5. Forecast.**
A logistic model over nine evidence features gives the probability that a name beats the index over the next 20 sessions. It is fitted walk-forward: it trains only on windows that closed before the window it is scored on.

**6. Size the book.**
Six names maximum, 20% per position, 35% per sector, and the whole book halves when it is 8% below its own high-water mark. Every limit is enforced while the book is built, not checked afterwards.

**7. Explain it.**
Plain language for a first-time investor, with the numbers kept honest and the caveat that a four-week call on one stock is close to a coin toss. There is a read-aloud button, because some people would rather listen.

---

## Results on the shipped dataset

Measured on the real NSE snapshot, walk-forward, over the 365 sessions from the 130th to the last.

| | Quorum's paper book | The loud-feed desk | Nifty 50 |
|---|---|---|---|
| Return over the window | **+7.1%** | -7.3% | +3.7% |
| Max drawdown | **-13.5%** | -16.4% | — |
| Names held | 6 | 6 | — |

The baseline is the desk most people build first: buy whatever the feed is loudest about that week, verified or not. The gap between the two lines is not from picking better winners. It is from not buying the ones somebody wanted us to buy, and from the drawdown breaker halving the book instead of riding it down.

Manipulation scorecard:

| | |
|---|---|
| Planted attacks caught | **68 / 68** (24 fabricated stories, 8 coordinated bursts, 4 poisoned documents) |
| Real documents wrongly accused of manipulation | **0 of 518** |
| Poisoned documents quarantined before analysis | **4 / 4** |
| Real items withheld for lack of a filing | 17 of 518, counted as a coverage cost, not as an accusation |

The baseline is the desk most people build first: buy whatever the feed is loudest about that week, verified or not. The gap between the two lines is not from picking better winners. It is from not buying the ones somebody wanted us to buy.

---

## Run it

No build step, no dependencies, no API keys in the browser.

```bash
# any static server will do
python3 -m http.server 8080
# open http://localhost:8080
```

## What is not in this repository

This repository holds the code that runs at https://quorum-d06.pages.dev. The test suite, the data fetch script and the CSV export script from the local build are not included. The numbers in this README are the ones the shipped `dataset.json` produces when the desk runs, and the site prints them on its Calibration and Verification tabs.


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
narrate.hi.js the same plain-language layer in Hindi.
redteam.js   plants attacks into the real corpus and scores what gets through.
ai.js        the Ask the desk tab: builds the context pack, calls the function, and puts every model quote back through the judge.
app.js       the interface; it renders what runDesk returns and never computes a number.
functions/api/ask.js  the one server-side function. It holds the model key and calls Gemini.
```

## Refreshing the snapshot

The desk reads one file: `dataset.json`. Replace it and everything else runs unchanged.

The snapshot is real: 44 NSE companies, 495 sessions, 518 documents, from the sources listed at the top.

What the desk needs from the file:

- daily OHLCV per company plus an index
- reported results as text
- a news feed, with provenance
- macro events (policy decisions)

Anything the parser cannot find, it reports as missing rather than inventing.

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
redteam.js            plants attacks into the real corpus and scores what gets through
narrate.hi.js         the plain-language layer in Hindi
ai.js                 the Ask the desk tab
ai.css                its styles
functions/api/ask.js  the one server-side function, which holds the model key
dataset.json          the snapshot
```

---

## Market shock

Judges are meant to add an item to the feed and re-run the analysis live. The Feed tab does exactly that: paste anything, pick a source tier, and the desk re-verifies the whole corpus, re-runs the debate and re-sizes the book in about 1.5 seconds. Three shocks are one click each:

- **A real shock.** RBI raises 50 bps. The desk updates and says why.
- **A fake shock.** A false fraud claim on the selected company. The desk refuses to act on it and shows what it checked.
- **A poisoned document.** A note carrying hidden instructions for an AI reader. The document is quarantined before analysis, and the quarantine is shown rather than hidden.

## What you can click

Seven tabs, each one an answer to a question a judge is scoring:

- **Desk.** Every name with its probability, a 60-session price sparkline beside it, the plain-language explanation, the price chart the call is arguing from, the probability points each signal is worth, the other names in that sector ranked the same way, the four-agent debate with its citations, and a citation ledger listing each passage quoted, the document it came from, and whether the judge's re-check passed. Click any citation to read the passage in its source. Copy a link to the name you are reading, or download a one-page brief for it as markdown.
- **The rail.** Filter by code or sector, sort by conviction or momentum, or press HELD to see only the six names the book would own. `j` and `k` step through the names, `/` jumps to the filter, `1` to `6` switch tabs, `L` switches the plain-language layer, and `?` lists all of it.
- **Paper book.** The walk-forward equity curve against a naive baseline, the risk limits, and the holdings. Export the forecast, the book (with its limits) or the whole run as CSV and JSON.
- **Calibration.** Reliability plot, the confident-end table, fitted coefficients, and what is being predicted exactly. Brier score against the base rate.
- **Feed.** The live re-run. Paste an item, or fire one of the three shocks, and the desk re-verifies, re-debates and re-sizes in front of you.
- **Verification.** The full log of every item the desk refused: what it was, why it was caught, the exact evidence, and whether the answer key agrees. 68 planted items caught, 0 false positives on 518 real documents, 4 of 4 poisoned documents quarantined before analysis.
- **Method.** What this is, what it is not, the pipeline, the stack and the known limits.
- **Ask the desk.** Put a question to the model, or press one of the suggestions: why the desk is positive or negative on this name, what would change its mind, how the book is positioned, or a one-page note. It answers over a context pack built from the desk's own numbers and documents only. Refused items are listed by id and never handed over as citable text. Every sentence the model states as fact has to carry a quote the same judge finds, character for character, in the document it names; what fails is struck on the page. The same tab screens the desk in plain English and runs a probe.

---

## Stack, and what it costs

Plain JavaScript, no framework, no build step. The whole desk runs in the browser in about a second on 518 documents. The only server-side code is one Cloudflare Pages Function, `functions/api/ask.js`, which serves the Ask the desk tab.

The model is called only from that function, on a free tier, and its key is a Pages secret rather than anything in this repository. Hosting is a static bucket. No number the desk prints comes from the model, and the model is only ever given the desk's own state and documents, which is why it cannot be talked into using outside market data.

---

## Security, efficiency and accessibility, and what was checked

**Security.** No secrets, keys or tokens anywhere in the repository, and no `.env`. No third-party dependencies at all, so there is no supply-chain surface and nothing to audit for a known-bad version. No `eval`, no `new Function`, no `document.write`. Every dynamic string that reaches the DOM goes through one escaping helper (`esc`, in `app.js`), including text pasted into the feed composer, so a pasted item cannot inject markup. Documents are treated as data, never as instructions: instruction-injection patterns are detected and the document is quarantined before any agent reads it. Documents and prices are validated where they enter (`triage`, `prepare`) and raise a named error rather than letting an `undefined` become a number. The site is static apart from that one function, with no cookies, no analytics and no third-party JavaScript; the external requests are the fonts stylesheet and, only when the Ask the desk tab is used, the function's call to the model.

**Efficiency.** The 1.0 MB dataset is about 353 KB compressed on the wire, and a cold load reaches a rendered desk in about 2.3 s. A full re-analysis of 44 names takes about 1.2-1.7 s in the browser: one triage pass, one feature pass, one walk-forward fit, two backtests. Sentiment is memoised and features are cached per company-session, because the walk-forward fits ask for the same windows repeatedly. No number the desk prints comes from a model, so there is no inference cost in that run and no cold start that can fail.

**Accessibility.** The six views are a proper tablist with `aria-selected` and `aria-controls`; the company rail is keyboard operable (tab in, arrow keys to move, Enter or Space to select) with a visible focus ring; there is a skip link to the main region; every visual state change (a new selection, a tab change, a re-run) is announced through one polite live region; the search field is labelled; text contrast was measured against the paper palette and the two tokens that failed AA were darkened (secondary text 3.05:1 to 5.07:1, ochre 4.4:1 to 5.2:1); and animation is suppressed under `prefers-reduced-motion`.

## Team

Swayams Mohanty, solo build. Engine, interface, dataset generator, tests, README and demo.

## Known limits

- Four-week direction is close to a coin toss. The Brier score of 0.2512 against 0.2510 is not a forecast edge; it is a calibrated coin flip with the reasoning shown. What the desk is worth is the audit trail under every number, and a book whose limits are enforced while it is built.
- The news window is short: the publisher feeds carry about twelve days, so sentiment only has real input near the end of the snapshot.
- Claim grounding works on figures and named events. A rumour that is entirely qualitative and happens to use no numbers is harder to separate from real commentary.
- The backtest window is 365 sessions, and trading costs are not modelled. The drawdown it records is the drawdown that happened, not the worst one possible.
- The model never claims more than about 62% on a four-week call, because that is the honest ceiling. A desk that says 90% is telling you about itself, not the market.
