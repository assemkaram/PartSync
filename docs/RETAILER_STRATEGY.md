<!-- TEAM P02 | STEP P02-021 | Review this file, then remove this marker only. -->

# partsync — retailer and pricing strategy

This document describes where retailer data comes from and how it is refreshed. The counts below are computed from the JSON files committed to the repository, not from a live query against the stores.

## 1. Data files

| Retailer       | Rows | Source                                      |
| -------------- | ---: | ------------------------------------------- |
| Elbadr         | 2,044 | `client/public/data/retailer_snapshot.json` |
| Elnekhely      |   774 | `client/public/data/retailer_snapshot.json` |
| Alfrensia      | 4,459 | `client/public/data/retailer_snapshot.json` |
| Sigma Computer |   247 | `client/public/data/sigma_products.json`    |
| **Total**      | **7,524** | both snapshots                        |

Both snapshot files carry the **12 December 2026** capture, and they are fallback data rather than live prices. They are rebuilt every two days by `server/scripts/snapshot-retailers.mjs` (scheduled on GitHub Actions in `.github/workflows/retailer-prices.yml`), and every run writes a new `capturedAt`. A snapshot older than 48 hours is shown with a price-age warning, and an old price is never treated as a confirmed purchase offer.

| Category    | Rows in both snapshots |
| ----------- | ---------------------: |
| CPU         |                    427 |
| GPU         |                    778 |
| Motherboard |                  1,160 |
| RAM         |                    578 |
| Storage     |                  1,036 |
| PSU         |                    567 |
| Case        |                  1,449 |
| Cooling     |                  1,282 |

## 2. Retailer sync path

The sync runs as a Supabase Edge Function:

- Entry point: `server/supabase/functions/retailer-sync/index.js`.
- Retailer settings and parsers: `server/supabase/functions/retailer-sync/parsers.js`.
- Output data: the `retailer_products` table.
- One log row per attempt: the `retailer_sync_runs` table.
- Schedule: pg_cron settings in `server/supabase/migrations/009_retailer_cron.sql`.

The function uses sequential requests with delays and page/time limits. A listing that cannot be matched to a catalogue component stays in the raw retailer data, but it is not treated as a confirmed best offer until it passes the matching rules.

## 3. How store pages are parsed

The parsers are plain JavaScript in `parsers.js`. They use rules tied to each store's page structure and return product data that can be tested. When a store changes its template, a parser must fail conservatively or return fewer products instead of guessing wrong data.

Parser tests cover category classification, SKU grouping, placeholder prices and stock read from Schema.org:

```bash
pnpm --dir client test
node --test client/src/services/retailers/__tests__/*.test.js
node server/scripts/verify-retailer-stock-parser.mjs
node server/scripts/verify-retailer-stock-freshness.mjs
```

## 4. Sigma Computer

Sigma has its own browser-driven path: the worker in `server/scripts/sigma_worker.py` writes `client/public/data/sigma_products.json`. The app reads the feed through `client/src/services/retailers/sigmaFeed.js` and uses `sigmaSnapshot.js` as fallback data.

Running the worker needs Python, Playwright and Chromium:

```bash
pip install playwright
python -m playwright install chromium
python server/scripts/sigma_worker.py
```

Never edit the feed file by hand to produce prices. When a capture fails, record the failure instead of inventing rows or prices.

## 5. Matching products and grouping offers

Two different questions use two different rule sets:

1. Does a store listing match a component in the catalogue? Matching runs inside the `retailer-sync` function and keeps the component id and the confidence.
2. Do two listings from different stores represent the same SKU? The client uses `client/src/lib/skuGrouping.js` to build comparison groups.

Never merge two listings from the same store into one row just because the names look alike: they may be different revisions or different SKUs.

## 6. Price and stock rules

- A price accepted for a PC build must be valid, in EGP, and not a placeholder value.
- Unknown stock is never treated as in stock or out of stock.
- An old offer never outranks a fresh one just because its number is lower.
- When a part's price is invalid or missing, the UI never shows a partial sum as a complete total.
- Local snapshots are for fallback display; current prices are verified against fresh, trusted data.

The shared logic lives in `client/src/lib/buildTotals.js`, `offerRanking.js` and `stockFreshness.js`. Run the price checks after any change:

```bash
node server/scripts/verify-price-integrity.mjs
node server/scripts/verify-catalogue-categories.mjs
node server/scripts/verify-catalogue-specs.mjs
```
