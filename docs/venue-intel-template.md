# Venue intel template

Stage 2 · Schema: `$defs/Venue` in [`nomadic-ai.schema.json`](./nomadic-ai.schema.json)

A venue-intel record is the intel layer behind a touring **HomeBase**. The same shape works for any base (convention center, stage, office); only the fields that get emphasized change.

## What `unknown` means

`"unknown"` = **not verified from a cited source as of `last_verified`.** It does **not** mean "none", "no", or "zero".

- Never replace `unknown` with an estimate, a third-party number, or a value that's "probably right."
- Every `unknown` field path is also listed in `unknowns[]`, so gaps are easy to query ("which venues have no verified bus parking?").
- The UI shows `unknown` as an **unverified** cell (dashed outline). It's never shown as a 0 score or left out.
- A field leaves `unknown` only with a `source` (official page) or a `Score` with `basis` + `as_of` (e.g. Aaron's operator knowledge).
- If two official figures conflict, keep **both** and add a `conflicts[]` entry. Don't reconcile them.

## Statement shape

Sourced facts are arrays of statements:

```json
{ "kind": "quote", "text": "…verbatim…", "source": "ec-parking" }
{ "kind": "paraphrase", "text": "…faithful restatement…", "source": "ec-directions" }
```

`source` resolves to an entry in the record's `sources[]`: `{ id, url, publisher, accessed }`.

## Blank template

```json
{
  "id": "",
  "official_name": "",
  "alt_names": [],
  "venue_type": "arena | stadium | theater | amphitheatre | club | convention_center | studio | office | other",
  "address": { "line1": "", "city": "", "region": "", "postal_code": "", "country": "US" },
  "official_website": "",
  "phones": "unknown",
  "email": "unknown",
  "operator_or_owner": "unknown",
  "capacities": "unknown",
  "parking": { "guest": "unknown", "bus_oversized": "unknown", "on_site_vs_nearby": "unknown" },
  "rideshare_dropoff": "unknown",
  "public_transit": "unknown",
  "production_back_of_house": "unknown",
  "load_in": { "docks": "unknown", "clearance": "unknown", "notes": "unknown" },
  "stay_notes": {
    "day_rooms": "unknown",
    "quiet_floors": "unknown",
    "early_checkin_late_checkout": "unknown",
    "preferred_hotels": "unknown"
  },
  "nearby": { "food": "unknown", "laundry": "unknown", "grocery": "unknown" },
  "scores": {
    "parking": "unknown", "bus_parking": "unknown", "load_in_proximity": "unknown",
    "day_room_reliability": "unknown", "quiet_floors": "unknown",
    "early_checkin_late_checkout": "unknown", "late_food": "unknown",
    "laundry": "unknown", "grocery": "unknown"
  },
  "other": [],
  "conflicts": [],
  "sources": [],
  "last_verified": "YYYY-MM-DD",
  "unknowns": []
}
```

## Field definitions

| Field | Definition | Accepts |
|---|---|---|
| `official_name` / `alt_names` | Name as the venue publishes it; other official forms of the name or address. | string |
| `venue_type` | Physical type. | enum |
| `address` | Street address from an official page. | Address |
| `official_website` | Venue's own site. | URI |
| `phones` | Each number with the label the source gives it. Don't promote one to "main" unless the source does. | `[{label, number, source}]` or `unknown` |
| `operator_or_owner` | As stated by an official page. | Statements or `unknown` |
| `capacities` | One entry per configuration, with the exact quote. `approximate: true` when the source says "approximately / nearly / up to / +". | `[{config, value, quote, source}]` or `unknown` |
| `parking.guest` | Public/guest parking rules, partners, timing. | Statements or `unknown` |
| `parking.bus_oversized` | Buses, trailers, RVs, oversized vehicles: where they stage, drop, or park. | Statements or `unknown` |
| `parking.on_site_vs_nearby` | What's attached or on site vs nearby garages and lots. | Statements or `unknown` |
| `rideshare_dropoff` | Published rideshare partner, drop/pick zones, street closures. | Statements or `unknown` |
| `public_transit` | Published transit guidance. | Statements or `unknown` |
| `production_back_of_house` | Only what an official page states (marshalling area, truck access, dressing rooms). | Statements or `unknown` |
| `load_in.docks / clearance / notes` | Dock count, door/height clearance, load-in notes. | Statements or `unknown` |
| `stay_notes.*` | Day-room reliability, quiet floors, early in / late out, preferred hotels near this base. | Statements or `unknown` |
| `nearby.food / laundry / grocery` | Late food, laundry, and grocery near the base. | Statements or `unknown` |
| `scores.*` | 0–5 with `basis` + `as_of` (+ `source` when the basis is a source). | Score or `unknown` |
| `other` | Sourced facts that don't fit above (entrances, suites, elevation). | Statements |
| `conflicts` | Official figures that disagree; all are kept. | `[{field, description, sources}]` |
| `sources` | Every page cited. Official pages are preferred; no blogs or Wikipedia for numbers when an official page exists. | `[{id, url, publisher, accessed}]` |
| `last_verified` | Date the record was last checked against its sources. | date |
| `unknowns` | Dotted paths of every `unknown` field, plus finer gaps (e.g. `capacities.hockey`). | string[] |

## Filled records

The 13 filled records are in [`venues/venues.json`](./venues/venues.json). They were built only from the sourced facts file, which is copied to [`venues/SOURCE-NOTES.md`](./venues/SOURCE-NOTES.md). Every field not covered there is `unknown`.

All 13 records validate against `$defs/Venue`. As of 2026-12-02, every `scores.*` value is `unknown`. Seeding scores from Aaron's road knowledge is the next step.
