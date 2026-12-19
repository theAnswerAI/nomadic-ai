# Nomadic AI — Stage 2 data model

December 2, 2026 · Machine-readable form: [`nomadic-ai.schema.json`](./nomadic-ai.schema.json) (JSON Schema 2020-12)

## The one idea

**People + a home base + a day schedule + nearby stays.**

Every group on the road has the same shape: a party of people who work somewhere (the *home base*) on a schedule (the *day*), and need somewhere to sleep, rest, or stage nearby (the *stay*). Touring is the launch default. Conventions, film productions, executives, and first-time creator tours use the same objects; they change only the **defaults** (which fields are shown first, which schedule items are expected) and the **data** (which bases have intel). There is no per-industry type, table, or app.

```
Organization ──< Party ──< Person (party_number, prefs)
                   │
                   └──< Trip ──< Day ── HomeBase ── Venue (intel)
                                  │  └─< ScheduleItem
                                  │
                                  ├── Stay ── Hotel
                                  │    ├─< RoomAssignment
                                  │    ├── FolioRules
                                  │    └─< BagTag
                                  ├─< Ride           (→ ScheduleItem)
                                  ├─< RunnerRequest
                                  └─< Itinerary      (per Person, day off)
```

## Objects

| Object | What it is | Key fields | Relationships |
|---|---|---|---|
| **Organization** | The account (tour company, production, exhibitor). | `industry_profile`, `rideshare_business_accounts[]` | Owns parties. |
| **Person** | One traveler. | `party_number` (short code on tags/lists), `role`, `prefs` (sleep window, quiet room, no housekeeping, food/activity/shopping, `surprise_me`) | Belongs to parties; occupies rooms; rides; requests runs. |
| **Party** | The group traveling together. | `lead_person_id` (TM/lead who books), `member_ids`, `groups[]` (artist, crew, bus 2), `vehicles[]` (bus, trailer, sprinter; height/length may be `unknown`) | Has trips. |
| **HomeBase** | Where the party works that day. | `kind` (venue, convention_center, set, office), `venue_id`, `access_points[]` (stage door, dock, Gate 2) | Touring bases link to **Venue** intel. |
| **Venue** | Intel record for a base. | Sourced facts (`capacities`, `parking`, `rideshare_dropoff`, `load_in`, …), `scores{}`, `conflicts[]`, `sources[]`, `unknowns[]`, `last_verified` | See [venue-intel-template.md](./venue-intel-template.md). |
| **Trip** | A run/routing (tour leg, show week, shoot block). | `industry_profile`, ordered `day_ids` | Built by pasting a routing. |
| **Day** | One day sheet. | `date`, `day_type` (show / off / travel / work / event), `travel_mode` (bus / fly / drive), `home_base_id`, `stay_id`, `schedule[]`, `free_windows[]`, `imported_from` | Drives search, rides, runner, itinerary. |
| **ScheduleItem** | A line on the day sheet. | `time`, `kind` (bus_call, lobby_call, load_in, doors, show, curfew, load_out, checkout, call_time, wrap…), `applies_to` | Rides attach to these. |
| **Hotel** | A property. | `attributes` (bus parking, day rooms, quiet floors, early in / late out, late food, laundry), `sources[]`, `is_sample` | Referenced by stays. |
| **Stay** | A recommended/requested stay for a base. | `stay_kind` (overnight, day_room, both), `status`, `booking_channel`, `reason_codes[]`, `travel_to_base`, `rate`, `cutoff_date`, `rooming[]`, `folio_rules`, `confirm_with_desk[]` | Has bag tags. |
| **RoomAssignment** | One rooming-list line. | `room_label`, `occupant_ids` (shares), `bed`, `requests`, `billing` | Exported to the hotel. |
| **FolioRules** | Who pays what. | `master_covers[]` (room, tax, parking…), `incidentals` (guest card / master / blocked) | Printed on the export. |
| **BagTag** | A tagged bag. | `tag` (e.g. `P07-2`), `person_id`, `party_number`, `bag_index`, `status` (tagged → listed_to_hotel → delivered_to_room → loaded_at_checkout) | Tag-to-room list rides along with the rooming export. |
| **Ride** | Ground transport tied to the schedule. | `mode` (`master_account` or `individual_deeplink`), `provider`, `pickup`/`dropoff`, `rider_ids`, `payer`, `schedule_item_id` | Schema enforces master account ⇒ master pays, deep link ⇒ rider pays. |
| **RunnerRequest** | Virtual runner job. | `kind` (courier_run / store_order), `items[]`, `dropoff`, `needed_by`, `candidates[]` (cost, ETA, distance, item fit, score), `selected_service`, `payer`, `status` | Candidates are stored so the pick is explainable. |
| **Itinerary** | Day-off plan for one person. | `window` (from the day's free window), `origin` (stay or base), `input_mode` (profile / entered / surprise_me), `variant` (increments on regenerate), `stops[]` with travel minutes and `ride_handoff` | Can hand rides to **Ride**. |

## How industries stay data, not products

| Concept | Touring default | Convention | Film | Creator tour |
|---|---|---|---|---|
| HomeBase.kind | `venue` | `convention_center` | `set` | `venue` (smaller rooms) |
| Day types | show / off / travel | event / travel | work / travel | show / off / travel |
| Schedule kinds first | bus_call, load_in, doors, show, load_out | meeting, call_time | call_time, wrap | load_in, show |
| Stay reason codes first | bus_parking, day_rooms, quiet_floors, late_checkout | walk_to_base, early_checkin | short_drive_to_base, quiet_floors | rate_under_cap, walk_to_load_in |
| Base intel emphasised | bus parking, load-in, dock clearance | exhibit-hall hours, freight door | basecamp parking | parking, late food |

Switching `industry_profile` reorders and relabels; it never changes the schema.

## Rules that keep the data honest

- **`unknown` is a value, not a gap.** Unverified venue or hotel facts are the literal string `"unknown"` and are listed in `unknowns[]`. The UI renders them as *unverified* — never as a guess or a 0 score.
- **Every fact has a source.** Sourced fields are `Statement` objects (`kind: quote | paraphrase`, `text`, `source`) pointing at `sources[]` (URL, publisher, accessed date).
- **Conflicts are recorded, not resolved.** When two official figures disagree, both are kept and a `conflicts[]` entry explains it (e.g. Climate Pledge Arena 18,100 vs 18,300; United Center lot-open timing).
- **Scores need provenance.** A `Score` is `0–5` with `basis` (source, operator_knowledge, crew_report) and `as_of`, or `"unknown"`. Stage 2 ships every score as `unknown`; Aaron's road knowledge seeds them next.
- **Sample data is flagged.** `is_sample: true` on people, parties, hotels, stays, rides, runner requests, and itineraries used in demos.

## Booking: export first

Stage 2 has **no live booking API**. A `Stay` moves `recommended → shortlisted → requested → confirmed_offline` with `booking_channel = export_only | agent_offline`: Nomadic AI produces the rooming list, folio rules, bag list, and TM one-sheet; Aaron (or the TM) books as the agent. `agency_api_future` is reserved for a later agency-model hotel API (e.g. Duffel Stays, 1–8 rooms). Group blocks stay negotiated. Rideshare `master_account` and runner `uber_direct` / `doordash_drive` need partner approval; `individual_deeplink` and store-order handoffs do not, so they can ship first.

## Imports and exports

- **In:** pasted routing → `Trip` + `Day[]`; Daysheets / Master Tour exports → `Day.schedule` (`imported_from`).
- **Out:** rooming list + folio rules + bag list (CSV/PDF, front-desk ready), TM one-sheet per stay. Nomadic AI plugs into those tools rather than replacing them.

> **Stage 3 note:** hotel options in the saved trip carry an optional `road_intel.shopping` (yes / no / unknown) fact for shopping or grocery nearby. It isn't in the Stage 2 schema yet and is additive only: no schema break.
