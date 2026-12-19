# nomadic-ai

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
