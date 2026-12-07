# Status board

Plan 4.2, Figure 1. The board answers "what is down, why, for how long, and when is it back?"
Code: `packages/core/src/board.ts` (pure, tested in `test/board.test.ts`) and `apps/web/src/screens/Board.tsx`.

## Layout: three statuses (Ope, 29 Oct 2026)

Every unit is in one of three broad statuses. What it is doing inside that status is a sub-status, taken
from what is already recorded, never typed twice:

| Status | When | Sub-statuses |
| --- | --- | --- |
| **Operational** | No down flag is open. Being operational does not mean in use. | In use, on standby with its reason (docs/standby.md), or parked |
| **Scheduled down** | An open scheduled down flag | The flag's current stage (waiting for crew, in repair, waiting parts...) |
| **Unscheduled down** | An open unscheduled down flag | The flag's current stage |

Waiting parts or waiting crew on a down unit is the stage of its down flag, not a second flag, so the hours are
counted once. **Parked** (lifecycle status not active) is a tag, not a fourth status (Ope, 29 Oct 2026): a parked
unit with no open down flag is Operational with the sub-status Parked; a parked unit with an open down flag sits
under that flag's status and its row is tagged Parked. Parked time still leaves available time as before
(KPI-001); only the board changed.

1. The fleet bar shows the share of units in use, on standby, scheduled down, unscheduled down and parked.
2. Four tiles sit on top (Ope, 29 Oct 2026): **Operational**, **Unscheduled down**, **Scheduled down** and
   **Alerts**. Each status tile shows its count, its share of the fleet and its largest sub-statuses
   (for example "35 in use · 2 standby · 1 parked"). Pressing the Alerts tile goes to the alerts list, which sits
   at the bottom of the board in place of the old downline queue (Ope, 29 Oct 2026). The queue's content, units
   waiting for a crew, a tow or a line, now shows on each down unit's row as its stage and wait tags.
   - The alerts list shows each alert in plain words, most urgent kind first, then the longest on: the unit, what
     it is ("ETA passed"), what it means, the next step and who it goes to, and how long it has been on. Tapping
     one opens the unit. The words are `ALERT_PLAIN` in `packages/core/src/alerts.ts`; the order is `sortAlerts`.
   - A missing hour meter reading is shown on the unit's row, not counted as an alert.
3. The filters are model chips and a search box. They are hidden in TV mode.
4. **The units are one table** (Ope, 31 Oct 2026, replacing the columns of cards). Above it, one chip per
   sub-status with its count, coloured by its status; pressing one filters the table.
5. **Every unit is a row** (Ope, 31 Oct 2026). Columns:
   - Unit (number and model);
   - Status: a coloured pill with one of three words only: Operational, Unscheduled or Scheduled;
   - Where (the down location, or "In the field"), Problem (the reason), Stage (the current stage and its time);
   - Time: an arrow and how long, ↓ red for down (since the first flag of the stop), ↑ green for up (since the
     last release or standby);
   - ETA: its own column. A passed ETA is red; "No ETA" is red once the ETA rule applies; otherwise a dash;
   - **Flags**: only the things that take time from the unit, one sub-row each with its hours, so a stop can be
     read at a glance ("down 10 h: parts 5 h, technician 3 h"). For a down unit these are the wait tags of the
     stop (docs/wait-tags.md), open and ended, open ones first and marked as still running, then a total line
     "Waiting X of Y down" (overlaps counted once, KPI-046). For an operational unit they are its open standby
     flag with the reason (docs/standby.md), Parked with its time, and a proposed down flag. Being up is not the
     same as being used: standby time shows here.
   Alerts and a missing hour meter reading are no longer shown on the row; they are in the alerts list below.
   On a phone each row folds into a short block with only the filled-in fields. Tapping a row opens the unit's flag sheet (docs/unit-screen.md).
6. Row order: unscheduled down (longest first), scheduled down (longest first), then operational with
   something open first (standby longest first, then other open items, then parked), then the rest by unit number.
7. The alerts list follows the table.
8. Every flag, stage, wait tag, standby reason, location, status and alert has a small icon
   (`apps/web/src/components/FlagIcon.tsx`). The label is always shown beside it; the icon never stands alone.

## Times (rule 4: always calculated, never typed)

- **Down for** is now minus `downSince(flag)`. A type switch or a linked reopen continues the same stop, so the
  time counts from the first flag in the `linkedFromFlagId` chain. Voided flags are skipped.
- **Up** is now minus `upSince(unit)`, the latest end of a released flag or a standby flag at or before now. A unit with no
  released flag shows "no stops on record".
- **In stage** is now minus the start of the flag's current stage interval (`stageSince`). **On standby** is now
  minus the standby flag's start.
- These are elapsed calendar hours, not KPI hours. They do not change any KPI in `kpi-dictionary.md`.

## Filters

- Pressing a status tile shows only those units. Pressing it again undoes it, and several tiles can be on together.
- Pressing a sub-status in a column header (for example "Waiting parts 3") shows only those units, the same way.
- Model chips work the same way. "All models" clears them.
- The search matches the unit number, the model, the reason, the location and the stage.
- The counts are worked out after the model and search filters but before the status and sub-status filters. So
  a count always equals what pressing it would show.
- The filter is kept in the address (`#/board?status=unsched,sched&sub=unsched:waiting_parts&model=793F&q=brake`), so a filtered board can be
  shared or reloaded. The address is replaced, not pushed, so typing does not fill the back button.
- Old links with `status=run`, `standby`, `parked` or `down` still work: they open Operational or Unscheduled down.

## Equipment type and the TV wall (Ope, 3 Dec 2026)

- **Equipment type** chips sit above the status tiles (All equipment, then each fleet: haul trucks, dozers, graders, drills and so on,
  with counts). The choice is the unit's fleet, kept in the link as `type=`; the model chips and the counts follow it. The title shows
  the type, not "Haul trucks".
- **TV mode** is the 📺 button on the board (it opens `#/tv`, the same board, no separate page to build). It is a wall for the shop
  screen: every unit is a coloured tile grouped by model (green operational, blue scheduled down, red unscheduled down, amber ops delay
  or standby, grey parked) with its status, reason and stage, and hours in that state. The wall scales itself to fit the screen, so a TV
  that cannot scroll shows every unit at once. `?type=` limits it to one type and `?parked=0` hides parked units. Esc or the corner ✕ goes
  back. Nothing on the wall is clickable. No KPI changes.

## Density (UI review, 3 Dec 2026)

Operational rows are one tight line (unit and model side by side, less padding), so about 9 rows fit on a laptop screen where 6 did.
Down units stay first and keep their full row.

## This shift, shop line timers, grouping, live indicator, tip (Ope, 4 Dec 2026)

Code: `packages/core/src/board-extras.ts` (`shiftSummary`, `lineTimers`) with tests in `packages/core/test/board-extras.test.ts`.

- **This shift strip** (under the status tiles, for the chosen equipment type): units down now (open flags, scheduled or unscheduled), stops this shift
  (downtime events that started since the current shift began, site calendar), the longest current stop (the open stop with the earliest start, with
  its unit and how long) and PA so far today (KPI-001 from site midnight to now, for those units). Site time zone and shift calendar decide
  "today" and "this shift" (rule 7).
- **Shop lines strip:** one chip per open line. Free (nothing in it), part-full (room left), full (every place taken, with the earliest ETA of the
  units in it as "next free", or "no ETA" when none has one) or closed (closure reason). The strip leads with "N free now" or the soonest next free
  line. Capacity is the line's capacity (docs/shop-lines.md); a closed line has no free places. A unit counts in a line while its open flag's
  current location is that line. Click a chip to open Shop lines.
- **Group by:** None, Model or Shop line. By shop line groups the down units by the line they are in now ("Not in a shop line" for the rest); operational
  units stay in one "Operational" group. Kept in the link as `group=`.
- **Live indicator:** a dot beside Last sync: green within 15 minutes, amber after. Refresh reloads the data (live) or re-stamps the demo data.
- **How-to tip:** the "Press a status…" paragraph is a ? button next to the title that opens it; it is no longer at the bottom of the page.
- **Where for an operational unit** shows "Last: <place>" (the location of its latest released flag, when that was a shop line or yard) or a dash; "In the field" is gone.
- **Flags column:** waits of the open stop are listed longest first, and the total reads "Waiting 1 h 35 of 3 h 10 down".

## Reading the board at a glance (Ope, 4 Dec 2026)

- **Down units sort by time down, longest first**, scheduled and unscheduled together (the status pill still shows which). The time is amber from 4 h and red
  from 12 h (`DOWN_AGE` in `board-extras.ts`; a display threshold, not a flag rule). A missed ETA (the latest ETA has passed) shows red with "passed N ago"
  and the row's ETA cell is shaded.
- **Alerts naming.** The board card and the list at the bottom are now **Stop checks**: the checks on units that are down (no ETA, ETA passed, waiting too
  long...). The sidebar bell and the Alerts page count **rule alerts** (alert rules, docs/alert-rules.md). The card also shows "N rule alerts" and links
  to the Alerts page, so the two numbers are never shown under the same name.
- **Legend** under the coloured bar: each segment is named with its count and share (in use, standby, parked, scheduled down, unscheduled down).
- **Sub-status chips** for a down group carry the group: "Unscheduled · In repair", "Scheduled · In repair".
- **Operational units in use with nothing open** are a compact tile grid (unit number and up time, click to open) instead of one row each; "Show as rows" switches
  back. Down, standby, parked, proposed and flagged units keep full rows. With Group by, each group has its own tile block.

## Calm board (icon-rail layout only, Ope, 7 Dec 2026)

In the new layout (`?shell=new`, [shell.md](shell.md)) the Status board is a quieter page. The classic board above is unchanged, and TV mode still uses it.
Ope's reason: the same numbers showed three or four times (header pills, gauge, colour bar, four status cards, This shift).

Top to bottom:

1. **One header line:** `Status board · Site time 12:13 · Synced 11:46 (amber when the data is over 15 minutes old) · Refresh`, and a TV wall button.
2. **One summary strip, plain numbers:** Up, Down (with the unscheduled and scheduled counts), PA today, Alerts. Up is the Operational status (in use, standby and parked), Down is
   scheduled plus unscheduled, PA today is "PA so far today" of the shift summary (KPI dictionary PA), Alerts is the bell's count of open alert rules. The numbers follow the filters below.
   A thin colour line under it shows the split, with no legend.
3. **One filter row:** equipment type (a segmented control: All, Haul trucks, Loaders...), a Model list, and search (unit, problem, stage, place). The model chips, sub-status chips and Group by are gone.
4. **The down units, longest down first:** Unit, Problem, Stage, Where, Down for, ETA. A row is red when its ETA has passed or is missing past the site's limit (`etaMissed`).
   Pressing a row opens the unit's panel from the right (Stage, Move, ETA, Switch type, Release, Void; link to the unit page). The row has no buttons.
5. **Units that are up, folded into one line:** `103 operational · 2 standby (HT101, HT102) · 1 parked (DR106) ▸`. It opens to a tile grid (unit number and up time; standby and parked say so).
6. **Gone from this page:** the Stop checks tile and list, This shift, the status cards, the shop lines strip, the legend. Down units' wait tags, and the End buttons for standby, waits and return to service,
   are on the unit page (or in the panel), not on the board.

Style: colour only for status (green up, red unscheduled, amber scheduled; amber for stale). One size for data (14 px), one for the title (28 px), no bold numbers, no cards or borders round sections.
Code: `apps/web/src/shell/CalmBoard.tsx` and `calm.css`.
