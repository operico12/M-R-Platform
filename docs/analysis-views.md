# Analysis views: trends, levels, heatmap, failure modes, top 10

Code: `packages/core/src/analysis-views.ts`. Screens: `apps/web/src/screens/Analysis.tsx`, `apps/web/src/components/ReliabilityViews.tsx`.
Every view uses the same filtered analysis as the Pareto (`analyse`), so numbers add up across views.

## Levels (System › Major component › Component)

- One tree for the Jack-knife and the Pareto. Level 1 is the system (`release.system`, else the flag's system, else reason code),
  level 2 the major component (`release.majorComponent`, else "Not recorded"), level 3 the component (`release.component`, else "Not recorded").
- A node's events are the distinct downtime events with at least one matching flag under it. Hours are the matching flags' down hours inside the period.
  A multi-part event can therefore count once under two systems; the root counts it once.
- Selecting a node shows its children on the chart. "All systems" shows the systems.
- Min downtime (h) hides nodes below that many hours. Hiding a node (× or right-click) removes it from the chart and from the limits; the choice is only a view setting, nothing is stored or deleted.
- Jack-knife keeps KPI-024 (events against mean h per event, same limits). The four zones are named as quadrants:
  acute and chronic = Critical bad actor, chronic = Repetitive issue, acute = Severe rare issue, within = Lower priority.

## Trends (KPI-053)

- MTBF trend and MTTR trend over a rolling 8-day window (default), stepped one day. Each point is the KPI (KPI-005 / KPI-006 definitions) for the window ending that day, for the unit and date filters.
- Baseline = the first 40% of points (at least 5). Control limits = baseline mean ± 2 standard deviations (sample), lower limit not below 0.
- A shift is flagged at the third of 3 consecutive points outside the limits on the same side. Points with no value (no operating hours, no repairs) are skipped and break a run.
- Fewer than 6 points with a value: "Not enough history in this filter" (no chart).

## Heatmap (KPI-054)

- Rows are units, columns are systems, cells are matching down hours (or event count) in the period.
- Units are ranked by total matching downtime. Colour uses one fleet-wide scale (0 to the largest cell), so a low-hour unit never looks as bad as a high-hour one.
- Clicking a cell filters the page to that unit and system.

## Failure modes (KPI-055)

- Frequency (events) and downtime impact (hours) by failure mode (the first mode on the flag, "Not recorded" when none), a weekly trend of the top 5 modes by events, and a summary table.

## Top 10 units (KPI-056)

Four lists over the matching events: down hours, failures (events that count as failures), availability loss (matching down h ÷ calendar h of the period for that unit), and slowest repairs
(mean down h per failure event, units with at least one failure). Ties break by unit number.

Also: lowest MTBF per unit (operating h of that unit in the period ÷ its failures, units with at least one failure, lowest first).

## Components by repeat failure (KPI-056)

Failure events per major component under its system (`release.majorComponent`, level 2 of the failure hierarchy; "Not recorded" when none) with their down hours, most failures first. The table shows System and Major component, because two systems can share a major component name. Severity: High = 3 or more failures, Med = 2, Low = 1. (Ope, 8 Dec 2026: this was by component; it is by major component now.)

## Repeat failures (KPI-025)

A repeat is a failure on the same unit and the same major component within the window after its last release (default); "System" is the secondary match, for failures that have no major component recorded. Columns: Unit, System, Major component, Failed, Previous release, Days between, Repeats in period (how many repeats that unit had on that match in the period), Previous component · mode, Recent component · mode. Sorted by repeats in the period, most first, then fewest days between. The at-a-glance card shows the first 50; Open shows the full list, 50 at a time.

## Page layout (Ope, 3 Dec 2026)

- Header: title and period on the left; Copy link, Raise action, Start RCA and Start project on the right (they are not filters).
- Filter bar: one date-range dropdown (Last 7 / 28 / 90 days, or Choose dates…), Equipment type (the unit's fleet: haul trucks, dozers, graders…), Model, Unit, Type, System, Component, then "More filters" for the rest (open while any of them is in use). Active filters show as removable chips.
- KPI tiles always show; MTBF carries its unit.
- Two sections: Summary (horizontal top-10 Pareto with share, where the time goes, by week) and Reliability (trends, jack-knife levels, heatmap, failure modes, top 10, repeat failures, coding). There is no Events list here any more (4 Dec 2026): History of all units is the one searchable events list. An "Export N events (CSV)" button beside the section tabs still downloads the events that match the filters.

## Fewer, clearer charts (4 Dec 2026)

Ope: not many charts, charts that communicate. Three views were repeats and are gone from the Chart list (their numbers are
unchanged and still in the views that stay):

| Removed | Why | Where it lives now |
|---|---|---|
| Pareto levels | The same System > Major component > Component tree as the Jack-knife; the summary already has the Pareto | Jack-knife table (Down, Share) and the Summary Pareto |
| Jack-knife by unit or mode | The same chart as the Jack-knife with a Group by list | Jack-knife (system, major component, component), Top 10 (units), Failure modes (modes) |
| Bad actors | The Top 10 down-hours list with a repeat count | Top 10 units and Repeat failures |

Seven views stay: Trends, Jack-knife, Heatmap, Failure modes, Top 10, Repeat failures, Coding quality.
In the Jack-knife table the Quadrant column starts with the same coloured dot as the chart legend, and the legend has room above the dashed-line label.

## All charts at a glance (4 Dec 2026)

Ope asked to see all the reliability charts at once. On the Reliability tab the Chart list sits right after the date range
in the filter bar. "All charts at a glance" (the default) shows every view one under the other, each in a full-width card at its natural height (no
inner scrolling, nothing squeezed into a half column), with an Open link; picking one chart in the list shows it full size, with a "Show all charts" link
to go back. The charts follow the same filters as the rest of the page.

History of all units: the Last 7 days, 30 days, 90 days and 1 year chips are now one Range list beside Search. Choosing
"Choose dates..." shows the From and To boxes. A named range is worked out again from now each time the page opens.
