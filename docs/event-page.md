# Event page

Ope, 1 Dec 2026, on the unit screen's Down flags table:
- "the raise RCA should be a button in front of the downs that can be marked, and the downs can be clicked for the view of that event"
- "each event should have the ability of technicians to comment progress of their work or someone to write new findings ... just event notes and history, history is a list of things that has happened to the machine: marked down, marked operational, comments, raise actions"
- "even flags pretty much everything that is done on the machine"

Code: `packages/core/src/unit-history.ts` (`historyOfStop`), `unit-notes.ts` (`addNote` with `flagId`), `improve.ts` (`rcaFlagIds`),
tested in `test/unit-screen.test.ts`. Screen: `apps/web/src/screens/Event.tsx` (`#/event/<flag id>`, under Units in the menu).

## Events table (unit screen)

Ope, 2 Dec 2026: "remove the start rca button from the top and raise rca, it is only possible on the event page". The unit page's
table is called **Events** and sits after the stats and the last 7 days. It has no tick boxes and no RCA button. **Click a row** (or
press Enter on it) to open that event. The new-RCA link can still carry several stops (`rcaFlagIds`); no screen builds one now.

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

## Changes of 3 Dec 2026 (Ope)

- **One tab, one kind of note.** Event notes and event history are one card, **Notes and history**: the note box on top, then the history (notes are rows in it, with Void for your own note or any note for a superintendent). Repair note and comment are one: a note is a note. New notes are stored as `repair`; old comments read as notes.
- **Raise RCA is also marking for investigation.** One action: the **Raise RCA** button on the event marks the stop for investigation (reason "RCA raised", needs `mark_investigation`) and opens the RCA form. The **Investigation** card only shows when a stop is marked, with **Clear the mark** and a reason.
- **Multi events.** A type switch (scheduled to unscheduled or back) keeps one event made of linked flags. The Events table has one row per event; when both types appear it is tagged **◆ Multi** and shows the time of both (`eventHours` in `kpis.ts`: scheduled h, unscheduled h, total). The event page covers the whole event: both times in the header, the stages and places of every flag, the history of every flag (`historyOfEvent`, `historyBeforeEvent`). KPIs are unchanged: each flag's hours already count under its own type.
- **Events table paging.** 10, 25, 50 or 100 rows per page.
- **Technicians.** Several people can be on an event at different times, and the same person can be put on and taken off again. The card is a table: hours per person over all their stints, stints, and since when. **Started** and **Take off** accept a time (site time, blank for now): not before the stop began, not in the future. Needs SQL `20261203000001_assignment_times.sql` (the database used to stamp "now" on every assignment). `technicianTotals` in `unit-notes.ts`.
- **Add flag** on the event page (open event only) opens the waiting flags for this event; **Add flag** on the unit page applies to the unit's open event.

## Issue prompt on switches (Ope, 3 Dec 2026)

Switch type now also offers "Another unscheduled problem". It closes the current flag and opens a linked one in the same event
(`linkKind: 'type_switch'`), so the event stays one event and both times are kept. The prompt asks for the issue (system) on the
unscheduled work being closed, if it has none, and for the issue on any new unscheduled work. Each flag keeps its own system, so
each problem has its own failure data. Two unscheduled flags in one event are not tagged Multi (Multi is scheduled plus unscheduled).
No KPI formula changes. Rule: `switchType` in `packages/core/src/flags.ts`; tests in `packages/core/test/event-multi.test.ts`.

## Operational events (Ope, 3 Dec 2026)

The Events table on the unit page has a Down / Operational toggle (Down is the default). Operational shows the operating periods:
the time between downs, worked out from the stops, so nothing new is stored and no migration is needed
(`operatingPeriods` in `packages/core/src/operating.ts`, tests in `test/operating.test.ts`).

- Down time (counting flags) is cut out and stays in the Down view. Standby and wait time never move PA.
- **Parked is its own period**, not operating time (Ope's call). A "Show parked periods" tick hides it.
- Each period shows hours, hours in use, break/standby hours by reason (standby flags, KPI-044/045), and the notes written
  while the unit was up (notes with no stop attached). A note on a stop stays with the stop.
- The window is the last 90 days. A period still running shows "running".
- Not built: opening a period for its own page, and wait tags on a period (they belong to a stop). No KPI formula changes.

## Notes tabs and corrected times (Ope, 3 Dec 2026)

- The Notes card has three tabs: **Event notes** (chat-style bubbles, author and time under each, composer at the bottom, Save note),
  **History** (every filter, plus what happened before the event) and **Earlier notes** (notes on the unit from before the event).
- **Change time** on every row of the Stages and Places tables (`correctStart` in `packages/core/src/flags.ts`, tests in
  `test/event-multi.test.ts`). It moves the From of that row and the To of the row before it. Row 1 is when the stop started, so the
  stop and the first row of the other table move with it. A reason is required, and the old and new flag go to the audit log.
  Permissions: `update_stage` for stages, `move_location` for places, plus `set_clear_flag` for the first row. A stop that continues
  an earlier one (type switch) is changed on the earlier stop. Backdating limits (R4) and overlap with other stops (R3) apply.
  No migration: the existing flag save already carries stage and place times. No KPI formula changes.
- New action, New project and New RCA pages have a Back button.

## Changes of 3 Dec 2026, later (Ope)

- **History** is the whole unit's history, newest first, the latest 150 items (or all), so notes from earlier events show too.
  The Earlier notes tab is removed. The Event notes area has a fixed height: notes scroll above, the composer stays below, and an
  empty list leaves the same space.
- **Raise RCA** only opens the form. The stop is marked for investigation when the RCA is saved, not when the form is opened.
- **Move** is on the event page (open stops), next to Change stage, for a new place: another shop line or bay, the yard, field, a tow.
  A wash bay or tire shop is added as a shop line in Admin, then it can be chosen here. Change time still corrects when a row began.
- **Switch type** asks for the repair details of the work being closed first (the same checklist as a release: system, component,
  failure mode, repair summary and work order for unscheduled; PM or work order, repair summary and findings for scheduled). They are
  kept on the closed stop. Rule: `switchType` in `packages/core/src/flags.ts`, tests in `test/event-multi.test.ts`.

## Actions on the event page, centred dialogs, richer TV cards (Ope, 3 Dec 2026)

- The event page header lists every action for an open stop, as the unit page does: Release, Stage, Move, ETA, Switch type, Void, Raise
  action (and Raise RCA). Each opens only its own panel.
- Action panels open as a centred dialog, not a side panel. The "← More" link is gone; a panel opened from a button has no back link.
- TV wall cards: down units also show where the unit is, the latest ETA (or "No ETA"), the work order and when it went down; standby and
  parked units show since when. The wall header has an equipment type switcher (All equipment is the default).

## Back goes where you came from (Ope, 3 Dec 2026)

The event page's "← Back" returns to the page the person came from (history, the unit, an RCA). Before it always went to the unit.
"Open HT125" still opens the unit. The history page keeps its filters, range, sorting and view while away on an event, so Back
returns to the same list (kept for this tab only, in memory).

## Repair details per part, and fixes from the UI review (Ope, 3 Dec 2026)

- A Multi event shows one Repair details card per part, newest first, each titled with its type and period. Only the open part can be edited.
- **Switch type gives the new part its own reason.** Switching to unscheduled used the planned reason it came from ("Planned component change")
  while the unit page showed the system, so the board and the unit page disagreed. Unscheduled now takes the system (as when marked down),
  and switching to scheduled asks "What is the planned work?" from the planned reasons. Old switched stops keep the reason they had.
- MTBF shows "—" when there are no operating hours (KPI-005 in `docs/kpi-dictionary.md`), not 0.
- The Units page status "NO UPDATE" is now "No SMU reading": it means the last reading is over 14 hours old, not that the unit is down.
- The board's Last sync turns amber when the data is more than 15 minutes old.
