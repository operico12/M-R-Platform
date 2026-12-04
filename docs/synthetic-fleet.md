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
