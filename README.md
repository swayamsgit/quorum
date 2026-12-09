# Quorum

An autonomous research desk for the promptwaves Time Machine Market.

Live: **https://quorum-d06.pages.dev**

Demo video (47 s, no sound): **https://quorum-d06.pages.dev/media/quorum-demo.mp4**

Deck, 13 slides, 16:9 (PDF): **https://quorum-d06.pages.dev/media/quorum-deck.pdf**

Quorum reads a frozen, anonymised Indian market, argues about it with four agents, and commits to a probability for every company. A judge agent then throws out any claim whose citation does not hold up, and only the survivors reach the thesis. From there it sizes a paper portfolio inside hard risk limits and explains the whole thing to someone who has never bought a share.

Nothing here is investment advice. Every position is paper.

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

---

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

AI coding assistants were used to build this, and that is disclosed here as the rules require.

---

## Known limits

- Four-week direction is close to a coin toss. The Brier edge over the base rate is real but small, and it will move on a different market.
- Claim grounding works on figures and named events. A rumour that is entirely qualitative and happens to use no numbers is harder to separate from real commentary.
- The backtest window is short. Sharpe over 370 sessions is noisy, and the drawdown it records is the drawdown that happened, not the worst one possible.
- The model never claims more than about 62% on a four-week call, because that is the honest ceiling. A desk that says 90% is telling you about itself, not the market.
