# Parked units, and raising flags on operational units

Ope, 2 Dec 2026: "i am still unable to raise flags for operational units and remove flags like HT212 is marked parked but
no button to remove this flag".

Code: `packages/core/src/lifecycle.ts` (tested in `test/lifecycle.test.ts`), `supabase/migrations/20261202000001_lifecycle.sql`
(tested in `supabase/tests/lifecycle_api.sql`). Screens: `Board.tsx` (row buttons), `UnitScreen.tsx` (`ParkControl`).

## Parked is a status, not a flag

Parked is the unit's **lifecycle** (A7 R2): parked time leaves calendar hours, so it does not count against PA, and the board shows
it as a tag under Operational (docs/status-board.md). It has dates, like a stop, but it is not a down flag, standby flag or wait tag.
Until now the app had no way to change it, so a unit parked in the data stayed parked.

## Park and return to service

- **Return to service**: on the board, the Parked line in the Flags column has a **Return to service** button, and the unit's flag
  sheet has it too (with an optional note). It ends the parked period now and starts an active one.
- **Park the unit**: a flag in the unit's flag sheet (Ope, 2 Dec 2026: "park unit should be a flag for operational unit, not on the main
  page"), not on the unit page. Needs a reason. Starts a parked period now.
- Both can be back-dated up to 7 days in the command (not in the screens yet), never into the future, never before the
  current period began. Parking an already parked unit, or returning one that is not parked, is refused.
- Nothing is deleted (rule 5): each period stays as an effective-dated row (`asset_attributes`), and each change goes to the
  audit log with the reason and who did it.
- **Who**: permission `set_lifecycle`: supervisor, reliability engineer, superintendent. Technicians, viewers and Admin (outside
  test mode) cannot. The database function `app_set_lifecycle` checks the same roles (and `admin_full` in test mode), because the
  table's own write rule is Admin-only for imports.

## Raising flags on operational units

Ope, 2 Dec 2026: "i like the previous style where you can mark as down and if you need to add flags you need to open unit to do that".
The board rows have no Flag button (it was added on 2 Dec and taken out the same day). Clicking a unit opens its flag sheet. On an
operational unit the sheet shows only what was asked for (docs/unit-screen.md): **Add flag** shows the standby reasons (waiting
operator, break time, shift change ...) and the Park box; **Mark down** shows the down form.

Ending one is still a single press on the board: **End** on a standby flag or wait tag, **Return to service** on Parked
(docs/standby.md).
