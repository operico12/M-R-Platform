# Asset history

Ope, 1 Dec 2026: add a history section as a table of past stops: unit, model, location, secondary status,
start date, actual out date, duration, with search, a date range, sorting, paging and an export.
(The reference was a screenshot from another system. Only the layout is followed; the data here is the app's own.)

Code: `packages/core/src/fleet-history.ts`, tested in `test/fleet-history.test.ts`.
Screen: `apps/web/src/screens/History.tsx` (`#/history`, Assets group in the menu).

## What a row is

One row per **place the unit sat** during a stop (a location interval), not one per stop. A unit that was
down in the field and then towed to Line 3 gives two rows. This is why the same unit can appear twice with
the same status.

| Column | Where it comes from |
| --- | --- |
| Unit ID, Model | The asset |
| Location | The location interval: "Truck shop - Line 3", "Down in field - Pit 2", Towing, Shop yard, In place |
| Secondary status | The repair system (or the reason code) and the flag type, e.g. "Hydraulics - Unscheduled" |
| Start date | When the unit arrived at that place, as a day in the **site** time zone |
| Actual out date | When it left that place, or N/A while it is still there |
| Duration | Out minus start, in hours to 2 decimals. An open row runs to now |

Durations are calculated, never typed (rule 4). A stop with no location steps shows as one row with
location "—". Gaps inside a reopened stop are not taken out of a row's duration; the Down flags table on
the unit screen is where reopen gaps are counted (D6).

## What is listed

- Rows that **overlap** the chosen range. The default range is the last 7 days. A row that ends exactly when
  the range starts, or starts exactly when it ends, is not included.
- Open and released stops. Voided, proposed and process-delay stops are left out unless "Include voided and
  proposed" is ticked; they then show struck through and are marked in the export. Nothing is deleted (rule 5).
- Search needs every typed word to appear in the unit, model, location or status.
- Sorting: click a column. Unit IDs sort with numbers inside the text in order (6190 before 6228). A row that
  has not ended counts as the latest end. The default is newest start first.
- Paging: 10, 25, 50 or 100 rows. A page past the end moves back to the last page.

## Export

"Export history" downloads a CSV of **every row that matches**, not only the page on screen. Dates in the
export include the time, in site time. It is a read-only copy; nothing is written back anywhere.

## Not here yet

- Column filters (the other system has a filter on each header). Search and the date range cover it for now.
- Standby, wait and parked time. Those are on each unit's History card on the unit screen.

## History of all units, by event (Ope, 3 Dec 2026)

The page now opens on **Events**: one row per downtime event for every unit (linked flags are one event; a type switch is tagged ◆ Multi
with the scheduled and unscheduled hours shown). There is no separate Places tab any more: the place of each event is a column, a **Place** pill filter (a stop in the chain, for example "Down in field - Bench 1510") and part of the search.

- Columns: unit, model, type, system or reason (and "failure" when the event counts as one), place (first, and the latest if it moved),
  down since, out, down hours, in repair, waiting, work order. Click a row to open the event; the unit number opens the unit.
- Filters: search, from and to (site time) with Last 7 days / 30 days / 90 days / 1 year, equipment type, model, type (unscheduled,
  scheduled, multi), state (still down, released), failures only, include voided and proposed. The default range is 30 days.
- Sort by any column, page 10, 25, 50 or 100, and export every matching row as CSV with the same columns plus equipment type and state.
- Code: `packages/core/src/event-history.ts`, tests in `test/event-history.test.ts`. Durations are calculated (rule 4). No KPI changes.
- TV mode is no longer in the menu; it is the 📺 button on the status board.

## Filters as dropdown pills (4 Dec 2026)

The events history filters are dropdown pills with checklists (Equipment type, Model, Type, State), the same style as the
Analysis filter bar. Several can be ticked in each; none ticked means all. A pill shows its name, the one choice, or
"Name: 2". Models list only the ticked equipment types' models. The Reset button clears the pills, the search, the voided
switch and puts the range back to the last 30 days; it shows how many are set and is off when none are.
