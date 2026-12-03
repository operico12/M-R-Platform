# Unit screen

Ope, 1 Nov 2026: "when a unit is clicked it should show a whole screen on that unit". The screen should allow:
- repair notes and comments
- assigning technicians
- raising flags
- the repair details: what system, what major component, what components
- marking the stop for an investigation
- the failure mode, if it was entered when the unit was marked down

For an up unit, the screen shows the history of notes and statuses.

Code: `packages/core/src/unit-notes.ts`, `unit-history.ts` and `flags.ts` (repair details, investigation),
tested in `test/unit-screen.test.ts`. Screen: `apps/web/src/screens/Units.tsx` (`UnitPage`).

## Opening it

Ope, 2 Dec 2026: "when i click a unit from dashboard that is what i want, like it was before". Ope, 3 Dec 2026: clicking a row (or an alert) on the status
board goes straight to the **unit page**; the row buttons below open the forms as a side panel. On the unit page, **Mark down** opens the mark-down form directly (**Update flag** opens the More options on a down unit) and **Add flag** applies to the latest event: waiting flags on a stop, standby and Park on an operational unit. The board has **no action buttons** (Ope, 3 Dec 2026: "remove all the buttons, they should go under the unit"); the only controls left in a row are the small End buttons on a running flag, a running wait or a parked unit. Everything else is on the unit page header: an **operational** unit has **Mark down** ("Propose down" for a technician; opens the mark-down form directly) and **Add flag** (standby flags and Park); a **down** unit has **Release** (straight into the release checklist), **Add flag** (the waiting flags only) and **More** (only the option buttons: Stage, Flags, Move, ETA, Switch type, Release, Void; each shows only its own panel, with **← More** to go back); a **parked** unit also has **Return to service**. Stage and flags are separate: the **Stage** panel is the one running stage with **End stage** (the stop stays open and down and shows "No stage set" until a stage is picked again; `endStage` in `flags.ts`, audited as `end_stage`; not allowed while towing; release needs a running stage), and the **Flags** panel is the waiting flags, several at once. **Switch type** lists the waiting flags still running with a tick box each, all ticked, so the ones that belonged to the old stop can be ended in the same step. A button only shows if the role can do it. Only waiting flags still running show in the Flags column; an ended one is history and stays on the event page. After Move, ETA, Switch type or Park succeeds the sheet closes. The unit page (`#/unit/<id>`) is the sheet's **Open unit page** link. On a
TV board nothing opens. The End and Return to service buttons in a row do not open the sheet.

## The flag sheet: only what was asked for

Ope, 2 Dec 2026: the standby flags and Park "should only show when the flag action is clicked, it is noise when i want to flag a
unit, and vice versa."

- **Operational unit**, opened by a row button: **Mark down** shows only the down form; **Add flag** shows only the standby flags
  (shift change, break, waiting for an operator, ...) and the **Park the unit** box (docs/parked.md).
- **Operational unit**, opened by clicking the row: two buttons, **Mark unit down** and **Add flag (standby, park)**. Either one
  shows its part, with **← Other actions** to go back. Add flag shows only for roles that can raise standby or park.
- **Fixed plant unit**: goes straight to the stop form (plant has no standby).
- **Down unit**: the stage, location and ETA, and the **waiting flags** (parts or materials, management decision,
  technician, tow, ...), open by default. Mark operational (release) is here too.

## What the unit page shows

Ope, 2 Dec 2026: stats first, then the last 7 days, then the events; notes, repair details and history are not on the unit page but
on each event (docs/event-page.md): "if i need to see current notes or repair details for a unit i open the most recent down where
the machine has not been released. the notes should be tied to event not unit." Raising an RCA is only done on the event page.

1. **Header**: unit, model, fleet, status, time down or up, and **Mark down** or **Update flag** (opens the sheet), **Raise action**.
   There is no Start RCA and no Park button here.
2. A box linking to **the current stop** (most recent, not released); for an up unit, when it came back and from what.
3. **Stats**: SMU reading and the 28-day KPIs (PA, utilisation, MTBF, MTTR, mean downtime), with the fleet beside each.
4. **Last 7 days** timeline.
5. **Events**: every stop, newest first. Clicking one opens that event.
6. Open work orders, components and condition.

On the **event** (`#/event/<id>`): the stop, repair details, assigned technicians, the investigation mark, the **event
notes**, the **history** of the event with up to 250 earlier items of the unit below it, and **Raise RCA**.

## Notes

- Kinds: **repair note** (what was found or done) and **comment** (anything else).
- A note has its text, who wrote it, when it was entered, and the **stop it belongs to**. Notes are written on a stop, not on
  the unit: with no stop to put it on (an up unit), a note is refused. Notes from before this rule that belong to no stop
  stay in the unit's history.
- Notes are added, never edited or deleted (rule 5). A wrong note is voided with a reason by the person who
  wrote it, or by a superintendent. A voided note stays in the history, struck through.
- Up to 2,000 characters. Empty notes are refused.
- Who: anyone who may add notes (technician, supervisor, reliability engineer, superintendent).

## Assigned technicians

- A down unit can have any number of people assigned. Each assignment is timed: from when they were assigned
  until they were taken off or the unit was released. Durations are calculated, never typed (rule 4).
- The list to pick from is the site's people whose access role or job title is technician, or who are
  supervisors. Retired people and people past their last day of access are left out.
- The same person cannot be assigned twice at once.
- When the unit is released and no down flag is left open, open assignments end at the release time.
  When the flag is voided, assignments made under it are voided too.
- Who: a supervisor in the area, a reliability engineer or a superintendent (`assign_technicians`).

## Repair details

- These fields can be filled in at any time while the stop is open:
  - system
  - major component (new)
  - component
  - failure mode
  - findings

  They are the same fields as the release checklist (A7 section 6), so the release form starts with them
  filled in and can still change them.
- The failure mode and system can be entered when the unit is first marked down. Both are optional there,
  and the release checklist still needs them.
- Who: anyone who may update the stage (`update_stage`).

## Mark for investigation

- A stop can be marked for investigation with a reason. It records who marked it and when. The mark can be
  cleared with a reason, never deleted. Both steps go to the audit log.
- Marked stops are listed on the RCA page under "Marked for investigation", each with a "Start RCA" link.
- Who: a supervisor, a reliability engineer or a superintendent (`mark_investigation`).

## No More button (Ope, 3 Dec 2026)

A down unit lists every action in the header: Release, Add flag, Stage, Move, ETA, Switch type, Void, Raise action. Each opens the
sheet on only that panel. There is no More menu.

## Waiting is a stage; flags are for operational units (Ope, 3 Dec 2026)

On a scheduled or unscheduled stop there is no separate "waiting for" list. The Stage panel holds everything: In repair, Waiting for
crew / a line / parts / labour, and Waiting other, which asks "Waiting for what?" from the D12 list (`waitingOtherReasons`, now including
the old tags: Lowboy or transport, Operator, Management decision, Tools or equipment, Specialist or contractor, Engineering or
information, Approval or permit, Access or safety clearance, Other). One stage runs at a time. The header's Add flag shows on
operational units only (standby, parked). The event page has Change stage instead of Add flag. Waits already on record still show in
the history and the old tags can still be ended from Switch type. No migration; see `docs/a7-open-questions.md` (D12).
