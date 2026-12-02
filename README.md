# nomadic-ai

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

The original leisure mockup (`index.html`, `results.html`, `member.html`) is unchanged.
