# Event page

Ope, 1 Dec 2026, on the unit screen's Down flags table:
- "the raise RCA should be a button in front of the downs that can be marked, and the downs can be clicked for the view of that event"
- "each event should have the ability of technicians to comment progress of their work or someone to write new findings ... just event notes and history, history is a list of things that has happened to the machine: marked down, marked operational, comments, raise actions"
- "even flags pretty much everything that is done on the machine"

Code: `packages/core/src/unit-history.ts` (`historyOfStop`), `unit-notes.ts` (`addNote` with `flagId`), `improve.ts` (`rcaFlagIds`),
tested in `test/unit-screen.test.ts`. Screen: `apps/web/src/screens/Event.tsx` (`#/event/<flag id>`, under Units in the menu).

## Down flags table (unit screen)

- A **tick box** in front of each open or released stop. Voided and proposed stops cannot be ticked.
- **Raise RCA for N marked stops** above the table starts one RCA over every ticked stop. The form lists them. Only the
  unit's own stops are kept from the link (`rcaFlagIds`), so a pasted link cannot attach another unit's stops.
- The button is disabled with a reason for roles that cannot start RCAs (`run_rcas`: reliability engineers and
  superintendents). Anyone can tick; only the button is limited.
- **Click a row** (or Enter on it) to open that event. The tick box does not open it.

## What the event page shows

- Header: unit, system, type, state, and **Raise RCA** (or **Open RCA** if one already covers the stop) and **Raise action**.
- Times: down, out, down time, in repair, waiting, to first wrench.
- Repair details, technicians and the investigation mark of that stop (the same cards as the unit screen).
- The stop: where now, work orders, RCAs, the stage table and the places table.
- **Event notes** (notes belong to the event, not the unit): technicians write progress, anyone with `add_notes` writes new findings. Notes go on this stop even when it
  is long released. A note can be voided with a reason by its writer or a superintendent; nothing is deleted (rule 5).
  A voided stop takes no new notes.
- **Event history**, newest first: marked down, stage moves, place moves, ETAs, technicians, waits, notes, investigation marks,
  **actions raised**, **RCAs started** (an RCA over several stops shows under each), **marked operational** (the release), void.
  It also lists the other things done on the machine while the stop lasted (standby, parked time), since the history is
  "everything done on the machine".
- **Before this event**, under the event history: up to **250** earlier items of the unit (older stops, standby, parked time, notes,
  actions), newest first, 25 shown with "Show all". The unit page no longer has a notes or history card.

## Not here yet

- Pictures on notes (drag and drop, attach image) as in the reference screenshot.
- Separate tabs for weld shop notes and historical notes.
