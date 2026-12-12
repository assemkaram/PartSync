<!-- TEAM P02 | STEP P02-017 | Review this file, then remove this marker only. -->

# partsync — database and Supabase

The database is PostgreSQL on Supabase. **The SQL files in `server/supabase/migrations/` are the final source for the schema and the RLS policies**; this document is an operating map, not a substitute for reading the SQL before a change.

## Folder boundaries

- `server/supabase/migrations/`: the ordered database changes.
- `server/supabase/seed.sql`: initial/demo data for the project, not a source for current retailer prices.
- `server/supabase/functions/`: Supabase Edge Functions written in JavaScript/Deno.
- `server/supabase/config.toml`: Supabase CLI settings.
- `server/scripts/`: data, price and API verification tools.

## Current migration log

The repository carries the following series. Never edit a migration that has already been applied to a shared environment; add a new file with the next number instead.

| File                                    | Purpose                                                                                                    |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `001_initial_schema.sql`                | Core tables for components, builds, compatibility rules, alerts and community, with their functions and indexes |
| `002_catalogue_rls.sql`                 | Catalogue editor roles and restricted write policies                                                        |
| `003_1_performance_data.sql`            | Performance data, FPS, FPS estimates and AI usage                                                           |
| `003_2_fps_benchmarks_seed.sql`         | Initial reference FPS data                                                                                  |
| `004_chat.sql`                          | Chat sessions, messages and ownership policies                                                              |
| `005_ratings.sql`                       | Build ratings, community averages and the view counter                                                      |
| `006_fix_storage_rule.sql`              | Storage policy fix                                                                                          |
| `007_i18n_content.sql`                  | Multilingual content                                                                                        |
| `008_retailer_products.sql`             | Retailer products and their sync runs                                                                       |
| `009_retailer_cron.sql`                 | Scheduling for the retailer sync jobs                                                                       |
| `010_price_units.sql`                   | Price units and currencies                                                                                  |
| `011_atomic_ai_usage_quota.sql`         | Atomic AI quota consumption                                                                                 |
| `012_legacy_build_prices_egp.sql`       | Legacy build prices converted to EGP                                                                        |
| `013_authenticated_ai_quota.sql`        | AI quota for the signed-in user and identity checks                                                         |
| `014_guest_ai_quota.sql`                | Guest AI quota with a hashed fingerprint                                                                    |
| `015_username_signup_rate_limit.sql`    | Rate limit on account creation by username                                                                  |
| `016_retailer_build_item_snapshots.sql` | Part data stored inside build items so records survive catalogue changes                                    |
| `017_retailer_cron_secret_key.sql`      | Secret key used by the scheduled retailer job                                                               |
| `018_build_items_retailer_skus.sql`     | Build items keyed by retailer SKU, plus the build budget column                                             |

## Main entities

The migrations hold the real columns, indexes and relationships. The core data groups are:

- **Catalogue and compatibility:** `components`, `compatibility_rules`.
- **Builds:** `builds`, `build_items`, plus the part snapshots stored by migration 016.
- **Community and ratings:** `community_builds`, `build_ratings`.
- **Performance:** `fps_benchmarks`, `ai_fps_estimates`.
- **Chat:** `chat_sessions`, `chat_messages`.
- **Retailers:** `retailer_products`, `retailer_sync_runs`.
- **Usage and safety:** `ai_usage`, `ai_guest_usage`, `username_signup_attempts`.

Read and write access is governed by RLS and the policies in the migrations. Never disable RLS to work around a UI problem, and never put `SUPABASE_SECRET_KEY` into client variables or `VITE_*` files.

## Running locally

Run the Supabase CLI commands from the project root or from `server/`, and make sure the intended project is selected:

```bash
supabase start
supabase db reset
```

`db reset` recreates the local Supabase database and applies the migrations and the seed file according to the CLI settings; never use it on the remote database.

## Deploying migrations to a hosted project

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

Review the migration list before pushing and keep a backup according to the project policy. Never run `db reset` against production.

## Updating project data

- Retailer sync runs through `server/supabase/functions/retailer-sync/` into the `retailer_products` table.
- The JSON data in `client/public/data/` is a fallback snapshot for when the live source is unavailable, not a guarantee of a fresh price.
- Every change to a price source or to the shape of product data must pass the price and catalogue checks before it is merged.

```bash
node server/scripts/verify-catalogue-categories.mjs
node server/scripts/verify-catalogue-specs.mjs
node server/scripts/verify-price-integrity.mjs
```

## JavaScript, not TypeScript

The client and the server are written in JavaScript/JSX. There are no `database.ts` type folders and no `supabase gen types typescript` step. When the database changes, update the data access and the mapping in JavaScript files such as `client/src/services/componentsService.js` and test the data contract; do not add TypeScript files.
