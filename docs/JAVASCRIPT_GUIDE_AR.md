<!-- TEAM P03 | STEP P03-068 | Review this file, then remove this marker only. -->

# partsync — JavaScript and getting started

The project is written in **JavaScript and JSX** and uses ES Modules. There are no `.ts` or `.tsx` files, and no `tsc` step in the build commands.

## Project structure

| Path                     | Responsibility                                                     |
| ------------------------ | ------------------------------------------------------------------ |
| `client/src/pages/`      | React pages and the view routes                                    |
| `client/src/components/` | UI components: layout, shared, ui, domain, retail and scene        |
| `client/src/hooks/`      | Hooks for UI state and data                                        |
| `client/src/services/`   | AI, Supabase, search, retailer and persistence services            |
| `client/src/lib/`        | Compatibility rules, pricing, calculations and shared helpers      |
| `client/src/store/`      | Build state and UI settings                                        |
| `client/src/i18n/`       | Arabic and English translation files                               |
| `client/public/`         | Images, static data files and retailer snapshots                   |
| `server/api/`            | Account and AI API routes                                          |
| `server/lib/`            | Shared server logic, including the Gemini proxy                    |
| `server/supabase/`       | SQL migrations and Supabase Edge Functions                         |
| `server/scripts/`        | Checks, maintenance tools and retailer data updates                |
| `server/test/`           | Node server tests                                                  |
| `docs/`                  | Current documentation and the archive of earlier documents         |
| `team/`                  | File ownership map and the five-person split                       |

## Requirements and install

- Node.js 22 or newer.
- pnpm, matching `pnpm-lock.yaml`.

From the repository root:

```bash
pnpm install --frozen-lockfile
```

## Environment files

Create two local files from the templates and never commit the resulting files:

```powershell
Copy-Item client/.env.example client/.env.local
Copy-Item server/.env.example server/.env
```

- `client/.env.local`: public `VITE_*` variables only. Any value in it can appear in browser bundles.
- `server/.env`: Supabase and Gemini secrets plus the Node server settings. Never copy this file into `client/`.
- Never put `SUPABASE_SECRET_KEY` or a Gemini key inside a variable that starts with `VITE_`.

## Running the app

Run the client and the server together from the root:

```bash
pnpm dev
```

Run them separately:

```bash
pnpm dev:client
pnpm dev:server
```

Default addresses:

- Client: `http://localhost:5173`
- API server: `http://localhost:3001`
- Server health check: `http://localhost:3001/api/health`

## Main quality commands

```bash
pnpm lint
pnpm test
pnpm test:server
pnpm audit:env
pnpm audit:prices
pnpm audit:all
```

Plain JavaScript checks that do not need the client dependencies installed can run under Node, for example:

```bash
node server/scripts/verify-ai-function.mjs
node server/scripts/verify-signup-resilience.mjs
node server/scripts/verify-catalogue-categories.mjs
node server/scripts/verify-price-integrity.mjs
```

## Code conventions

1. Use `.js` for logic and services and `.jsx` for React components.
2. Use `import` and `export` rather than CommonJS inside the client and the server app.
3. Never copy pricing or compatibility logic into several pages; use the shared functions in `client/src/lib/`.
4. The client never talks to Gemini or to the Supabase service-role key directly; server requests go through `/api/*`.
5. Add every new interface string to both the Arabic and the English translation files.
6. Add tests when you change price calculations, compatibility or an API contract.
7. Never delete security or explanatory comments. The `TEAM Pxx | STEP Pxx-nnn` markers are temporary coordination markers and are removed only when the file's review is complete according to `team/FILE_OWNERSHIP.csv`.

## Working in a team of five

See `team/TEAM_SPLIT_AR.md` for the owner of each file, then use the matching `.sparse-checkout.person-0N` file to get the scope assigned to you. The `.gitignore.person-0N` files only help exclude local untracked files; they grant no permissions and hide no tracked files.
