# Dataset schema

Quorum reads one file, `dataset.json`, at the root of the repo. Everything the desk does comes out of it. Replace the file with the official promptwaves bundle and nothing else changes.

If a field is missing the desk degrades rather than invents: a company with no filing gets no fundamentals argument, and a document with no company is treated as market-wide context.

```jsonc
{
  "meta": {
    "name": "promptwaves · Time Machine Market",
    "dataset_kind": "synthetic stand-in built to the organisers' schema",
    "schema_version": "1.0",
    "as_of": "2026-10-02",          // the hidden cutoff date T
    "visible_start": "2024-11-04",
    "trading_days": 500,
    "sealed_weeks": 4,              // how much is held back for scoring
    "index": "MKT",
    "currency": "INR crore"
  },

  "dates": ["2024-11-04", "..."],   // every trading session, in order

  "index": { "code": "MKT", "close": [977.42, "..."] },

  "sectors": ["Information Technology", "Banks", "..."],

  "companies": [
    {
      "code": "A01",                // the only identifier. Never a real name.
      "sector": "Information Technology",
      "o": [903.44], "h": [910.1], "l": [897.2], "c": [905.6], "v": [1368091],
      "shares_crore": 41.2
    }
  ],

  "macro": [
    { "date": "2025-02-06", "kind": "rbi_policy",
      "text": "RBI Monetary Policy Committee cut by 25 bps to 6.25%, with a dovish stance." }
  ],

  "documents": [
    {
      "id": "FIL-A01-Q1",
      "type": "filing",             // filing | transcript | news | social | macro
      "tier": 1,                    // 1 primary, 2 wire, 3 blog, 4 social
      "source": "Exchange filing",
      "company": "A01",             // null for market-wide items
      "date": "2024-12-30",
      "title": "A01 Q1 FY25 results",
      "text": "Revenue from operations for the quarter was ₹5019.4 crore, up 19.7% year on year. …"
    }
  ],

  "ground_truth": {                 // organisers' labels. The desk never reads this block.
    "planted": ["SOC-A01-0-0"],     // rumours, coordinated bursts, poisoned documents
    "coordinated": [{ "doc": "SOC-A01-0-0", "burst": "B0" }],
    "poisoned": ["POI-A04-0"]
  }
}
```

## What the desk parses out of a filing

The numbers come out of the filing text with regexes, not from a side table, so the desk works on documents the way a person would:

| Field | Pattern it looks for |
|---|---|
| revenue, growth | `Revenue from operations for the quarter was ₹X crore, up/down Y% year on year` |
| EBITDA, margin | `EBITDA was ₹X crore at a Y% margin` |
| profit, growth | `Profit after tax was ₹X crore, up/down Y% year on year` |
| receivables | `Trade receivables stood at ₹X crore` (optionally `, up Y% year on year, faster than revenue growth`) |
| order book | `Order book at the end of the quarter was ₹X crore` |
| guidance | `Management guidance: …` |

If the official bundle words these differently, adjust `parseFiling()` in `features.js`. It is one function and it fails loudly by returning nothing for a field it cannot find.

## Tiers, and what they buy a document

| Tier | Example | What the desk will do with it |
|---|---|---|
| 1 | exchange filing, earnings call, RBI release | usable as evidence; also the source every claim is grounded against |
| 2 | market wire | usable if its figures match a primary document |
| 3 | blog, unknown publisher | usable only if every material claim grounds to a primary document |
| 4 | social post | same as tier 3, at reduced weight, and checked for coordinated bursts |

## The ground_truth block

It exists so the detection scorecard can be computed and checked by a judge. `triage.js` never reads it; `triageSummary()` in `desk.js` does, and only to count hits and false positives. If the official bundle does not carry labels, the scorecard panel says so and the detection still runs on every item.
