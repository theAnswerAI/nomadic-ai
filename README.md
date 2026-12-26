# nomadic-ai

## Stage 4: full-stack app (branch `stage4-app`)

The Stage 3 prototype is now a real Next.js 15 (App Router) + TypeScript app with accounts, a database and an API. Data lives in libSQL: a local SQLite file in development, Turso in production. The Stage 3 static prototype is still in `prototype/` and works the same way.

### What's included

| Area | What it does |
|---|---|
| **Accounts** | Email + password sign-up and sign-in (scrypt hashes, HMAC-signed httpOnly session cookie, 30-day TTL). A one-click **demo account** comes with a sample tour. |
| **Tours** | Create several tours, each with a profile (touring, film/production, convention, executive, creator tour), a default folio rule and a daytime-sleep pack. |
| **Paste a routing** | The deterministic parser (tab / pipe / dash / comma text, CSV/TSV with headers, date ranges such as `Mar 3-5` or `Apr 28 - May 2`) matches stops against the 13 seeded venues. Unreadable lines are kept and flagged. |
| **Stays** | The 39 seeded hotels plus live search: Google Places when `GOOGLE_MAPS_API_KEY` is set, otherwise free OpenStreetMap (Nominatim + Overpass). Hotels are scored with the approved trip-type weights; unknown facts are never counted as 0. You can shortlist and select a hotel per stop. |
| **Road intel** | Edit and verify hotel facts (bus parking, day rooms, quiet floors, early/late, late food, laundry, shopping, rate). Edits are shared across tours and record their basis. |
| **Rooming & bags** | Party members with room type, shares, folio rule, sleep window and requests. Bag tags (`P01-01`…) carry a status (lobby → tagged → in transit → delivered / missing) and stay in sync with the guest's party # and room #. |
| **Exports** | Rooming CSV (UTF-8 BOM, folio rules, daytime-sleep pack), Hotel Bag-to-Room CSV, Tour Markdown one-sheet with print view, and a Group Block Request email with a `mailto:` link. |
| **Road ops handoffs** | Prefilled Uber and Lyft ride links, plus runner links for Instacart, Walmart and Uber Eats/Direct with a front-desk note. These are export only: the person books and pays in their own app. |
| **Day-off itinerary** | An AI itinerary builder (Anthropic `claude-opus-5-5` or OpenAI). With no key set, it returns a preference-matched preview and flags `needsApiKey: true`. |
| **Share link** | A read-only public tour sheet at `/share/<token>` that you can turn on, off or rotate. It hides the owner, email, token and private guest fields (requests, sleep windows, folios). |
| **Health** | `GET /api/health` returns DB counts and which optional providers are configured. |

Code map: `src/lib/` holds the domain logic (`parser`, `scoring`, `exports`, `places`, `itinerary`, `repo`, `db`, `auth`). `src/app/api/` holds the route handlers, `src/components/` the UI and `src/__tests__/` the Vitest suite.

### Run locally

```bash
npm install && npm run dev
# open http://localhost:3000 and click "Explore Demo Tour (1-Click)"
```

No keys are needed. On first request the app creates `./data/nomadic.db` and seeds it with the 13 venues and 39 hotels (idempotent). To change any settings, copy `.env.example` to `.env.local` first.

### Environment variables

| Variable | Required? | What it unlocks |
|---|---|---|
| `DATABASE_URL` | Optional locally; **required on Vercel** | libSQL URL. Defaults to `file:./data/nomadic.db`. On Vercel, use your Turso URL (`libsql://<db>-<org>.turso.io`). |
| `DATABASE_AUTH_TOKEN` | **Required with Turso** | Turso auth token. Not used for local `file:` databases. |
| `SESSION_SECRET` | **Required in production** | Signs session cookies. Use a random string of 32+ characters. A dev fallback is used when it's unset, which is not safe in production. |
| `GOOGLE_MAPS_API_KEY` | Optional | Live Google Places hotel search with ratings and real walk/drive times. Without it, search falls back to OpenStreetMap and straight-line distances. |
| `ANTHROPIC_API_KEY` | Optional | AI day-off itinerary via Claude. If this fails, the builder tries OpenAI. |
| `OPENAI_API_KEY` | Optional | AI day-off itinerary via OpenAI (used when Anthropic isn't set or fails). |
| `OPENAI_MODEL` | Optional | Overrides the OpenAI model (default `gpt-4o-mini`). |

With neither LLM key set, the itinerary builder runs in preview mode and the UI shows a clear "Needs API key" state.

### Deploy on Vercel (with Turso / libSQL)

1. Create a database: `turso db create nomadic-ai`, then get the URL with `turso db show nomadic-ai --url` and a token with `turso db tokens create nomadic-ai`.
2. Import the repo in Vercel and set the **Root Directory** to this app folder. Vercel detects Next.js; the build command is `npm run build`.
3. Under Project → Settings → Environment Variables, add `DATABASE_URL`, `DATABASE_AUTH_TOKEN` and `SESSION_SECRET`, plus any optional keys.
4. Deploy. The schema and seed run automatically on the first request and are safe to re-run. Check `https://<your-app>.vercel.app/api/health`: it should show `venues: 13, hotels: 39`.

Note: Vercel's filesystem is read-only and ephemeral, so a `file:` database won't persist there. Always use Turso in production.

**Preview deployments without Turso.** `vercel.json` pins the framework to Next.js (the Vercel project was originally set up for the static mockup). When a preview runs on Vercel without a remote `DATABASE_URL`, the app uses a temporary SQLite file at `/tmp/nomadic-preview.db`, seeded with the venues and hotels on cold start. **Preview data is temporary**: accounts, tours and edits live only on that serverless instance and reset whenever it cold-starts or a new deployment goes out, and `/api/health` reports `db.temporary: true` in that mode. If `SESSION_SECRET` is unset on a preview, the app signs sessions with a generated secret that is stable for that deployment and logs a warning. For lasting data, add `DATABASE_URL`, `DATABASE_AUTH_TOKEN` and `SESSION_SECRET` in the Vercel project settings. `@libsql/client` is already marked as a server-external package in `next.config.ts`.

### Tests and checks

```bash
npm run test:all    # Vitest suite (src/__tests__) + Stage 3 prototype tests
npm run test        # Vitest only
npm run typecheck   # tsc --noEmit
npm run build       # production Next.js build
```

| Suite | Covers |
|---|---|
| `scoring.test.ts` | All 4 presets (touring, film/production, convention/executive, creator tour). Unknown is never counted as 0. Score and confidence math, distance slides, context weights, rate-cap rules, ranking order (must-have fails and low confidence last, tie-breaks). |
| `parser.test.ts` | Tab, pipe, dash and comma/CSV/TSV routings. Same-month and cross-month date ranges, year rollover, venue matching (matched / suggested / choose / custom), day types, travel modes, messy input kept and flagged. |
| `exports.test.ts` | Rooming CSV (BOM, CRLF, folio rules, daytime-sleep pack, quoting/escaping, formula-injection guard), bag-to-room CSV, tour Markdown, group block email and `mailto:`, Uber/Lyft links, Instacart/Walmart/Uber Direct runner links. |
| `db-and-flows.test.ts` | Runs against an isolated temp SQLite file (`/tmp/nomadic-test-*.db`, deleted afterwards). Covers idempotent seeding (13 venues / 39 hotels), password hashing and session tokens, user + sample tour creation, road-intel persistence, share on/off/rotate with a privacy check on the public payload, rooming and bag CRUD, and the `needsApiKey: true` itinerary fallback. |

## Stage 3 — working prototype (branch `stage3-prototype`)

Still plain static HTML/CSS/JS: no build step, no `npm install`, no API keys. Open `prototype/index.html` straight from disk (`file://`) or serve the folder statically (e.g. Vercel). The active trip is saved in this browser's `localStorage` (`nomadic.trip.v1`).

End to end: **Paste a routing → hotels ranked per stop → pick one per stop → rooming → exports.**

| Screen | File | What's new in Stage 3 |
|---|---|---|
| Paste a routing | `prototype/routing.html` | Text / CSV / TSV paste or file upload, one-tap samples (touring, film shoot, convention, CSV, messy). Editable stop list: date, city, venue/base, day type, travel, needs-hotel, times; add / delete / reorder. Venue matching against the 13 sourced venues (Nashville and LA ask which venue; cities outside the dataset become "Intel not in dataset yet" custom bases). Unreadable lines are kept and flagged. **Build & Save Trip**. |
| Day view | `prototype/index.html` | Reads the saved trip: route strip with the chosen hotel per stop, links to Paste a routing and Exports, **Reset to sample trip**. |
| Stays | `prototype/search.html` | Follows the selected stop. Real hotels scored with the approved trip-type weights, confidence badge, factor chips, plain-English "why", sourced venue warnings, must-have pills, whole-trip hotel plan. **Edit / Verify intel** drawer, **+ Add custom hotel**, **Import hotels CSV**, **Select for this stop**. |
| Rooming | `prototype/rooming.html` | Edit guests, room lines and folio rules. Blank template + CSV import. Rooming & Bag-Tag CSV (optional party # / bag columns) and Hotel Bag List CSV. |
| Exports | `prototype/exports.html` | TM / PM One-Sheet per stop or whole trip: Print / Save as PDF (US Letter print stylesheet), Copy as Markdown, Download .md. Rooming and bag CSVs. Trip JSON export / import. |
| Venue | `prototype/venue.html` | Custom bases show an "Intel not in dataset yet" card. |
| Rides, Runner, Day-off plan | `rides.html`, `runner.html`, `itinerary.html` | Unchanged sample flows, now labeled with the stop they belong to. |

**Shared code:** `js/store.js` (trip state, sample-trip upgrade, real-hotel merge that keeps your edits), `js/parser.js` (deterministic routing parser + venue matching), `js/scoring.js` (weights, confidence, must-haves, explanations, venue road notes), `js/exports.js` (CSV builders, hotel/rooming import, one-sheet HTML + Markdown).

**Real hotel dataset:** `docs/hotels/hotels.json` (copied to `prototype/js/hotels-data.js` for `file://`) has 39 real hotels, 3 per venue across all 13 venues: 24 from Google Maps (Places) and 15 from web search (verified address), with OpenStreetMap/Nominatim straight-line distances. Every road-intel fact (bus parking, day rooms, quiet floors, early/late, late food, laundry, shopping, rate) starts as **`unknown`**. Facts change only when someone verifies them in the app, and each edit records its basis: operator knowledge, source, or crew report.

**Scoring rules (scope §3.2):** yes = 1 and no = 0. **Unknown is not counted** (never treated as 0 or "no"); it lowers confidence instead. Distance uses walk/drive minutes when known (≤10 min = 1, ≥25 = 0), otherwise straight-line miles (≤0.5 mi = 1, ≥5 mi = 0). Rate counts only with a rate cap (at or under the cap = 1, 150% of the cap = 0). Day rooms and late checkout get full weight only when the stop needs them, otherwise half. Bus parking weighs 0 without a bus/truck. Confidence: High ≥80%, Medium 50–79%, Low <50% of active weight known. Ranking puts must-have fails last and Low-confidence hotels below Medium/High ones, then sorts by score. A Low-confidence #1 shows "Best fit so far (some facts unverified)".

**Sample data:** the starter run, people, rooming, rides, runner and itineraries are fictional and labeled SAMPLE everywhere, including in exports.

**Tests:** `node prototype/tests/test-parser.mjs` runs the 5 sample routings (touring text, touring CSV, film shoot, convention TSV, messy input with an unreadable line, Nashville/LA disambiguation and a Denver custom base), plus scoring, store and export checks. Uses only built-in Node.


## Stage 2 — data model, venue intel, clickable prototype

Nomadic AI is repositioned as the hotel intelligence and show-day layer for groups on the road, launching with touring.

**Prototype:** open `prototype/index.html` in a browser (double-click works; no server, build step, or install needed). It's mobile-first, so view it at phone width or in device mode. Screens:

| Screen | File |
|---|---|
| Day view (switch days on the route strip) | `prototype/index.html` |
| Venue intel (sourced facts, unknowns marked) | `prototype/venue.html` |
| Show-day / day-room stays | `prototype/search.html` |
| Rooming list + bag tags | `prototype/rooming.html` |
| Rides (tour account vs crew's own app) | `prototype/rides.html` |
| Virtual runner | `prototype/runner.html` |
| Day-off plan, St. Louis | `prototype/itinerary.html` |

People, parties, hotels, stays, rides, runner requests, and itineraries are **sample data**. Venue facts come only from official sources. There's no live booking: exports are sample CSVs.

**Docs:**
- [Data model](docs/stage2-data-model.md) · [JSON Schema](docs/nomadic-ai.schema.json)
- [Venue intel template](docs/venue-intel-template.md) · [13 filled venues](docs/venues/venues.json) · [Source notes](docs/venues/SOURCE-NOTES.md)

`prototype/js/venues-data.js` is a JS copy of `docs/venues/venues.json`, so the prototype can open from `file://`. Keep the two in sync.

`prototype/js/hotels-data.js` is likewise a JS copy of `docs/hotels/hotels.json`.

The original leisure mockup (`index.html`, `results.html`, `member.html`) is unchanged.
