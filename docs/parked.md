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

- **Return to service**: on the board, the Parked line in the Flags column has a **Return to service** button. On the unit page the
  header has **Return to service** (with an optional note). It ends the parked period now and starts an active one.
- **Park unit** (unit page header): needs a reason. Starts a parked period now.
- Both can be back-dated up to 7 days in the command (not in the screens yet), never into the future, never before the
  current period began. Parking an already parked unit, or returning one that is not parked, is refused.
- Nothing is deleted (rule 5): each period stays as an effective-dated row (`asset_attributes`), and each change goes to the
  audit log with the reason and who did it.
- **Who**: permission `set_lifecycle`: supervisor, reliability engineer, superintendent. Technicians, viewers and Admin (outside
  test mode) cannot. The database function `app_set_lifecycle` checks the same roles (and `admin_full` in test mode), because the
  table's own write rule is Admin-only for imports.

## Raising flags on operational units

- Every row on the board has a **+ Flag** button (**+ Wait** on a down unit) for roles that can raise flags there. It opens the
  flag sheet straight away, without opening the unit page first.
- On an operational unit the sheet now shows the standby reasons open by default (waiting operator, break time, shift change ...),
  with **Flag down** below.
- Ending one: the **End** button on the board row (docs/standby.md). Flagging the unit down ends its standby.
