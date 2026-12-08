# Synthetic fleet

Demo and seed data only (rule 9: no employer or site data). Two modes.

## Default (tests and `pnpm synth`)

40 haul trucks (793F and 797F), 9 shop lines, 9 places. Unchanged, so the hand-worked tests that use it stay valid.

## Realistic (the web demo, and `pnpm seed:sql ... --realistic`)

Asked for by Ope on 4 Dec 2026: more units, models, machine types, places and bays, and a different number of
events each day, so the demo looks like a real mine.

- **Units:** 110 on the main demo site, 60 on the second. Seven machine types by share: haul trucks (793F, 797F,
  789D), loaders (994K, 992K), excavators (PC5500, EX3600), dozers (D10T, D11T), graders (24M), water trucks (777G),
  drills (PV-271). Unit numbers carry the type (HT, LD, EX, DZ, GR, WT, DR). Per-model failure rate and PM length are in
  `MODEL_SPECS` (generate.ts); non-haul machines fail 1.5 times less often than their table value.
- **Bays:** Truck shop with lines 1 to 10 (line 6 is the PM line), tyre, weld and wash. Heavy equipment shop with 6
  lines, PM, tyre, weld, lube and wash. A bay lists the models that fit it, and a unit is only ever put on a bay
  that fits. A second closure (floor repair) is in the history.
- **Places:** 27 across North pit, South pit, Roads, Dumps, Plant and Services (fuel bay, wash bay, park-ups, yard).
- **Events each day:** every site-local day draws a factor: about 15 percent quiet days (0.3), 15 percent busy days
  (1.8 to 2.4), the rest 0.8 to 1.3. Each failure is kept with the chance its day allows (thinning), so the long run
  average stays the same but daily counts swing. The same day factor applies to every unit. The draw depends on the seed
  and the calendar day.
- **No long queues:** a stop that cannot get a bay within 48 hours (72 for a PM) is skipped, so no unit waits weeks
  in the yard.
- The demo history is generated again on every load, ending at the current time, so each day shows new days of events.
  The database seed is a one-off; to add days to a live database run the seed again with a later `--end`, or use the
  imports.

## A live demo that keeps moving (Supabase)

Asked for by Ope on 4 Dec 2026: many units and events, updating steadily like a real operation.

The demo site's history and its day-to-day updates are made **inside the database** by one simulator
(migration `20261205000001_demo_sim.sql`), so the seed is small (about 170 KB for 110 units, against 16 MB with
every flag written out) and the data never stops.

- `demo_simulate(site, from, to, step)` backfills history. `demo_tick()` carries on from the last tick to now.
  Both run only for a site whose name contains "(synthetic)", and only for the database owner (the SQL editor or
  pg_cron), never for an app user. State is in `demo_sim_state`.
- Each step: open flags move through stages and places (waiting for crew, repair in the field or tow to the shop yard,
  wait for a bay that fits and is free and not closed, repair, waiting parts, ready for release, release with coded
  component, mode and cause); units that are up fail at their model's rate scaled by the day (quiet and busy days);
  PMs fall due by model interval and take a PM bay, or a general one; SMU readings are added at each shift change.
- A bay never holds more than its capacity. Written rows follow the flag tables' own constraints (one open flag per
  unit, one open stage and place per open flag).
- It is a simplified model of the A7 flow (stages, places, bays), not the app's own commands; the simulator writes no audit entries of its own, the
  tables' audit triggers do.

### Bays and places change now and then

Ope, 4 Dec 2026: the simulator may touch bays and places, but not often (migration `20261205000003_demo_touch.sql`).
Per site, on average: a bay closed for 4 to 24 hours about every 8 days (never a bay with a unit in it, reasons such as crane
inspection or floor repair); a new place opened about every 2 weeks (from a list of pits, benches, roads, dumps and park-ups,
up to 45 open places); a place it opened earlier, unused for 2 weeks and with no unit there, retired about monthly with the
reason "Area closed"; rarely an "Extra bay" (up to 3). It never changes units, never retires a place that was there at the
start, and old names stay on past stops. A 120-day backfill on a test copy gave 17 closures and 6 new places.

### Events only, on the units already there (the usual way)

Ope, 4 Dec 2026: no new units, only events. The simulator never creates units, bays or places; it works on the ones
the demo site already has, whatever their models (an unknown model uses the default failure rate).

1. Run migrations `20261205000001_demo_sim.sql`, `20261205000002_demo_backfill.sql` and `20261205000003_demo_touch.sql`. Rows 38 to 40 of
   `supabase/check-migrations.sql` show they are in.
2. Optional: `select demo_clear_events();` removes the site's older events (flags, stages, places, ETAs, SMU readings and
   the copied work orders) and keeps the units, bays and places. Skip it to keep the history that is there: the
   simulator only gives a unit a new event where that unit has no other flag, so it carries on after the last one.
3. `select demo_backfill(120);` fills 120 days back from now. Every run stops by itself after 25 seconds (the SQL editor
   times out near a minute) and says "Not done: about N days still to fill. Run it again." until it says "Caught up."
4. Steady updates: enable pg_cron (Database, Extensions) and run once
   `select cron.schedule('demo-tick', '*/5 * * * *', 'select demo_tick()');`
5. More or fewer events: `update demo_sim_state set rate = 2;` doubles the failure rate (0.1 to 10). The default 1 gives
   about 7 unscheduled stops a day per 40 haul trucks, plus PMs, with quiet and busy days.

### Loading a whole new fleet (new project)

`supabase/reset-demo.sql` clears the synthetic site (units too). Then
`pnpm seed:sql --admin you@example.com --units 110 --days 120 --realistic --lean > seed.sql` loads units, bays and places
and runs 24 `demo_simulate` lines for the history. These are not time-limited, so use `select demo_backfill(120);`
instead of those lines if the editor times out.

Phase 3 data (components, oil, work orders) is not part of the lean seed; the full seed without `--lean` still has them
but is large and does not move.

## Demo plant (live demo site)

`demo_plant(site)` (migration 42) gives a synthetic site the same concentrator as the file demo: two plants,
areas, circuits and redundancy groups (16 nodes) and 23 pieces of fixed plant placed by functional location.
It adds structure and equipment only, with no history, so run signals, delays and shutdowns start empty and the
admin can add to them. It runs once per site, refuses a site that is not synthetic, and is not callable by app users.

## The demo on the mobile equipment systems, a year of history, 7 to 10 downs a day (Ope, 8 Dec 2026)

Migration 45 (`20261209000001_demo_new_systems.sql`) moves the live demo simulator onto the mobile equipment list (docs/component-structure.md):

- **Systems and major components.** `demo_structure()` lists the 15 systems the demo fails on, their major components (names exactly as in the list) and the components usually seen under each; `demo_systems()` gives each system its share, mean repair hours and modes. Every failure gets its system, component, mode and major component.
- **7 to 10 unscheduled downs a day.** Each day (site time) gets a random number between `demo_sim_state.downs_min` (7) and `downs_max` (10). The fleet spreads the day's remaining downs over the remaining steps, by each model's failure weight, and the last step of the day makes up any that are missing, so every full day lands in the range whatever the fleet size. `update demo_sim_state set downs_min = 5, downs_max = 8;` changes it. PMs (scheduled flags) still fall due by model interval (about one per unit every 2 to 3 weeks), so scheduled flags come on top.
- **Varying hours down.** About half of the repair stages are quick (x0.4 of the system's mean), 30% usual, 14% long (x3) and 6% severe (x8); PM lengths vary from 70% to 150% of plan. Down hours run from under an hour to several days.
- **A year of history, kept up to date.** `select demo_clear_events();` then `select demo_backfill(365);` rebuilds a year; the migration schedules `demo_tick` every minute with pg_cron (when the extension is on), which finishes the catch-up in the background and then keeps the demo moving. Change it to every 5 minutes afterwards if you like. The app loads 365 days for a synthetic site (`DEMO_SINCE_DAYS`).
- **Fix.** `demo_touch` counted the pool of new places by cells instead of rows, so a year of history ran past the end of the list and failed to insert a place with no name.

### Statistics after a big run, and a slow first load (8 Dec 2026)

After the rebuild of a year of history the main site load timed out (38 s). Measured on a local 60-unit copy: the main load for 365 days took 2.1 s while the planner's statistics were stale and 0.75 s after `ANALYZE`; it returns about 11.9 MB for a year (4.9 MB for 150 days). Migration 46 makes `demo_tick` run `ANALYZE` on the event tables after a run of 300 or more steps, and once when it is applied. While the catch-up runs (25 seconds of every minute) the database is busy, so the first loads can be slow until it is caught up; then change the job to every 5 minutes.

The sign-in screen now runs one load at a time (the sign-in events used to start a full load each, so every request went out twice), says so after 12 seconds, and shows the error with Try again if the load fails. The Coding quality list of flags with gaps shows 10 rows and "Show 10 more".
