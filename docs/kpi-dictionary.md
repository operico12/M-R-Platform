# KPI dictionary, tier 1 (A2 draft)

From build plan 3.3 and A7 section 9. Code: `packages/core/src/kpis.ts`. All hours come from timed
flag intervals and SMU readings; nothing is typed in. Fleet figures are ratios of sums.

| ID | KPI | Formula | Notes |
| --- | --- | --- | --- |
| KPI-001 | Physical availability (PA) | (calendar h − maintenance downtime h) ÷ calendar h | Scheduled and unscheduled flags count; standby does not. Parked or decommissioned time is out of calendar hours (R2). Voided and proposed flags never count. |
| KPI-002 | Utilisation | operating h (SMU) ÷ available h | SMU includes idle. Only time covered by SMU readings is used. |
| KPI-003 | Effective utilisation | operating h ÷ calendar h | = PA × utilisation; consistency check. |
| KPI-004 | Mechanical availability | operating h ÷ (operating h + downtime h) | Optional, not a headline. |
| KPI-005 | MTBF | operating h ÷ failures | Failure = downtime event that starts unscheduled and lasts ≥ D1 (15 min). PM-found defects are not failures by default (D5). Failures count in the period the event starts. With no operating hours (no SMU readings) the value is "—", not 0 (Ope, 3 Dec 2026). |
| KPI-006 | MTTR | In repair h ÷ repairs | Field diagnosis counts (D11). "Repairs" is an open question (see a7-open-questions R8). |
| KPI-007 | Mean downtime (MDT) | unscheduled downtime h ÷ failures | Open question C7. MDT − MTTR = logistics. |
| KPI-008 | Downline queue | units now Waiting for crew, In transit or Waiting for a line | |
| KPI-009 | Shop line occupancy | occupied line-h ÷ (open line-h × capacity) | Closed time excluded. |
| KPI-010 | Time to first wrench | event start → first In repair | |
| KPI-011 | Wait for a line | time in Waiting for a line | |
| KPI-012 | Shop release vs plan | releases on or before the first ETA ÷ releases with an ETA | D10. |
| KPI-013 | Field repair share | unscheduled events released from Down in field ÷ unscheduled events released | |
| KPI-014 | Repair duration | flag start → release, by repair type | Show median and spread (next). |
| KPI-015 | Action effect (phase 2) | (after − before) ÷ before, on matching down h per 1,000 calendar h | Plan 7.7. Same filters as the action's slice, date range ignored. Equal windows either side of the done time: up to 28 days, cut to the time since done. Judged after 7 days. A change within ±10% reads "no clear change". Code: `actionEffect`, `effectVerdict` in `improve.ts`. |
| KPI-016 | Project benefit (phase 2) | (baseline rate − after rate) × after calendar h, rates in matching down h per 1,000 calendar h | Plan 8. Baseline: 90 days before the project went in progress. After: since it closed, up to 365 days; early reading under 28 days. Downtime during the project is left out. Per year = avoided ÷ after days × 365. Value = avoided h × the project's value per down hour. Code: `projectBenefit` in `projects.ts`. |
| KPI-017 | Project status (phase 2) | Late, at risk or on track, from the records | Late: past its end date, or an open task past due (site date). At risk: a task due within 7 days not started, actual + forecast over budget, an open issue or a risk scoring ≥ 6 (likelihood × impact, 1 to 3 each), or a change request waiting. Code: `projectHealth`. |
| KPI-044 | Utilisation (time) | (available h − standby h) ÷ available h | From standby flags (docs/standby.md). A unit is in use unless a standby flag or a down flag says otherwise. Standby only counts while the unit is available: time it overlaps a counting down flag, or parked time, is left out. Overlapping standby flags on one unit count once. Voided standby never counts. Shown next to KPI-002 (hour meter); a gap between the two points to missing flags or readings. |
| KPI-045 | Standby hours | Σ standby h, by reason and by kind (operating delay or standby) | Same counting rules as KPI-044. |
| KPI-046 | Wait hours | By kind: Σ wait tag h, clipped to the period and now. Down time waiting: h with at least one wait tag open; share = that ÷ down h of the same flags | docs/wait-tags.md. Tags of different kinds can overlap; each counts in full by kind, once in down time waiting. Never added into down time or PA. |
| KPI-047 | Total downtime | scheduled down h + unscheduled down h | The same hours as KPI-001 uses. Standby is never downtime. Code: `KpiResult.downHours`. |
| KPI-048 | Uptime | calendar h − (idle h + total downtime h) | Idle h = standby hours from standby flags (KPI-045). Never below 0. Code: `uptimeHours` in `oee.ts`. |
| KPI-049 | Availability (OEE) | uptime h ÷ (calendar h − idle h) × 100 | Idle time is taken out of the denominator, so this reads higher than PA (KPI-001), which does not deduct standby. Empty when the whole period is idle. Code: `oeeAvailability`. |
| KPI-050 | Performance efficiency | actual production rate ÷ best production rate × 100 | Rates in units per hour (t/h for haul trucks and plant). Best rate is a setting per model or equipment, never a typed result. Empty when the best rate is 0 or missing. Production is not captured yet (no tonnage feed in phase 1a), so the function exists and the screens do not show it. Code: `performanceEfficiency`. |
| KPI-051 | Quality rate | (units produced − defective units) ÷ units produced × 100 | Same data gap as KPI-050. Empty when nothing was produced or defective exceeds produced. Code: `qualityRate`. |
| KPI-052 | Overall equipment effectiveness (OEE) | availability (KPI-049) × performance efficiency (KPI-050) × quality rate (KPI-051) | Empty unless all three exist. Code: `oee`. |
| KPI-053 | Rolling MTBF and MTTR trend (phase 2) | KPI-005 and KPI-006 for each rolling 8-day window, stepped daily | Control limits = baseline mean ± 2 sd (baseline = first 40% of points, min 5). Shift = 3 consecutive points outside the limits on one side. See docs/analysis-views.md. |
| KPI-054 | Downtime heatmap (phase 2) | Matching down h (or events) per unit and system, one fleet-wide colour scale | Units ranked by total. |
| KPI-055 | Failure mode summary (phase 2) | Events and down h per failure mode, weekly events for the top 5 | First mode on the flag. |
| KPI-056 | Top 10 units (phase 2) | Down h; failures; availability loss = down h ÷ calendar h; mean down h per failure; lowest MTBF per unit (unit operating h ÷ unit failures); components by failure count (High ≥ 3, Med 2, Low 1) | Matching events only. |

## Work and PM, tier 2 (phase 2, plan 3.3 tier 2 table)

From the ERP work orders; settings in `WorkSettings` (`packages/core/src/work.ts`), changed in Console, Work.
Code: `work.ts`. Hours are the work order's actual labour hours, else its estimate.

| ID | KPI | Formula | Notes |
| --- | --- | --- | --- |
| KPI-018 | PM compliance | PMs done by their due date + tolerance ÷ PMs due | Due = target finish (TARGCOMPDATE) in the period, site date. Tolerance: `pmToleranceDays` (default 3, site to agree; plan suggests ±10% of interval once intervals are loaded). A PM still inside its tolerance is left out until it is done or the tolerance ends. Cancelled PMs are left out. |
| KPI-019 | Schedule compliance | scheduled work done by its scheduled finish day ÷ scheduled work | Scheduled = scheduled start (SCHEDSTART) in the week. Measured weekly, Monday 00:00 site time. |
| KPI-020 | Planned work % | (work h − emergency work h) ÷ work h, for work finished in the period | Emergency = work type in `emergencyTypes` (default EM, BD) or priority in `emergencyPriorities` (default 1). Emergency work % shown beside it. |
| KPI-021 | Backlog (weeks) | open work h ÷ `craftHoursPerWeek` | Split ready to schedule from waiting (approval, parts, shutdown) using the status map. Shown only once craft hours per week is set. Work orders with no estimate are counted and listed. |
| KPI-022 | Work from inspections % | corrective work raised from a PM or inspection ÷ corrective work reported in the period | Raised from = origin work order (ORIGRECORDID) is a PM or inspection. |
| KPI-023 | Work order aging | open work orders by days since reported: 0–7, 8–30, 31–90, over 90 | By readiness. |

## Reliability analysis (phase 2, plan 7 downtime analysis)

Code: `packages/core/src/reliability.ts`. All use the downtime analysis filters, so they follow the same slice.

| ID | Measure | Formula | Notes |
| --- | --- | --- | --- |
| KPI-024 | Jack-knife chart | Per group (system, component, failure mode or unit): failure events against mean down h per event, log scales. Failures only (unscheduled events); planned work such as PMs is left out | Limits (Knights 2001): event limit = total events ÷ number of groups; duration limit = total down h ÷ total events. Above both = acute and chronic; events only = chronic; duration only = acute. Down hours = events × mean, so diagonals are equal downtime. |
| KPI-025 | Repeat failures | Failures on the same unit and the same major component (default) or the same system within N days of the last release on that unit, ÷ failures | Plan tier 3. N default 30 (plan text), set on the page. The match level is set on the page: major component (default, level 2 of the failure hierarchy; a failure with no major component never counts as a repeat) or system (secondary). Each repeat also carries the count of repeats on that unit and match in the period; the list is sorted by that count, most first. SMU-based windows come later. |
| KPI-026 | Failure coding quality | Released failure flags with complete, specific, consistent coding ÷ released failure flags | Checks: component not "Other"; failure mode not "Unknown"; component belongs to the system (A9 reference list); cause code given. Shown by crew and shift, never by named person (plan 11.2). |
| KPI-027 | Bad actors | Units ranked by matching down h in the period | With failures, repeat failures and the top system for each. |

## Analytics explorer (phase 2, plan 7.5 and 7.6)

| ID | Measure | Formula | Notes |
| --- | --- | --- | --- |
| KPI-028 | Explorer compare (phase 2) | Slice A vs slice B on each measure; difference and % change | Outside normal variation when two-sided p < 0.05 and both sides have ≥ 5 events. Failure rate: conditional binomial test (normal approximation). Per-event durations: Mann-Whitney U (normal approximation, tie correction). Counts and sums are not tested. Code: `compareSlices` in `explorer.ts`; docs/analytics-explorer.md. |
| KPI-029 | Control chart (phase 2) | XmR on a weekly value (down h, events or failures): centre = mean, limits = mean ± 2.66 × mean moving range, lower limit ≥ 0 | At least 6 weeks. A week outside the limits is flagged. Code: `controlChart` in `explorer.ts`. |

## Component life (phase 3, plan 3.3 tier 2 and 4.2)

| ID | KPI | Formula | Notes |
| --- | --- | --- | --- |
| KPI-030 | Component life ratio (phase 3) | Hours at the end of a component life ÷ target life for that model and kind, over lives that ended in the period | Lag. Shown separately for failures and planned removals (suspensions). Also: % of lives reaching target (ratio ≥ 1) and early failures (failed lives with ratio < 0.25). A life runs from Received or Back from rebuild to Sent to rebuild or Scrapped. Code: `lifeRatio` in `components.ts`; docs/component-life.md. |
| KPI-031 | Cost per hour of component life (phase 3) | (Purchase or rebuild cost that started each life − warranty recovered) ÷ hours of that life, summed over ended lives | Cost roles only (plan 11.2). Same formula as calculator C-09. Code: `costPerLifeHour` in `components.ts`. |
| KPI-032 | Condition monitoring response (phase 3, plan 3.3) | Oil alerts responded to within the target time ÷ oil alerts whose target time ended in the period | Lead. An alert is a sample at Action or Critical, not voided. Target time: Critical 24 h, Action 72 h from the lab report (settings). Alerts still inside their time are left out until it ends; late or missing answers count against. Code: `cmResponse` in `condition.ts`; docs/condition-monitoring.md. |

## Fixed plant (phase 3b, plan 4.3)

Code: `packages/core/src/plant.ts`; rules in docs/fixed-plant.md. Run hours come from the historian
in place of SMU. Process delays and idle installed spares never count as maintenance downtime.

| ID | KPI | Formula | Notes |
| --- | --- | --- | --- |
| KPI-033 | Equipment availability (plant) | KPI-001 for one fixed plant equipment | Scheduled flags are planned shutdown, unscheduled are unplanned maintenance. Process delays and standby time are available. |
| KPI-034 | Circuit and plant availability | (calendar h − h the node is down) ÷ calendar h | A node is down when fewer than its needed children are available (k of n, recursive up the structure). When process delays are what take it below needed, it is in process delay (KPI-038), not down. Calendar h is the whole period. |
| KPI-035 | Utilisation (plant) | run h ÷ available h | Run h from historian run and stop signals. A node runs when at least its needed children run. Empty when the equipment has no signals in the period. |
| KPI-036 | Unplanned trips per week | unscheduled down events that start in the period ÷ (calendar h ÷ 168) | Per equipment, or summed over a node's equipment. Events as R7. Minor stops count; they are trips. |
| KPI-037 | Throughput lost | Σ h the node is down or in process delay × the node's planned rate (t/h) | By cause: the system or reason of each flag, or the code of each delay, holding the node below k, shared equally at the same moment. Split into maintenance and process. Circuits are not summed into a plant total; the plant uses its own node. |
| KPI-038 | Process delay hours | h the node is in process delay | Process delays do not reduce availability (A7 section 11). |
| KPI-039 | Shutdown duration against plan | actual h ÷ planned h; overrun h = actual h − planned h | Planned h = planned end − planned start. Actual h = actual end − actual start (to now while it runs). Shown per shutdown; a shutdown counts in the period it ended. Late start (actual start − planned start) is shown beside it. |
| KPI-040 | Shutdown scope completion | scope work orders closed in the ERP ÷ scope work orders | Scope = work orders in scope and not taken out, including work added. A number not in the import counts as not closed and is listed. |
| KPI-041 | Work added after scope freeze | work orders added after the freeze ÷ work orders in scope at the freeze | Both counts leave out work orders taken out of scope. Empty when nothing was in scope at the freeze. |
| KPI-042 | Route compliance | due periods with a round done ÷ due periods | Per route (operator round or lube route). A due period is N shifts or N site days, counted from the period start in the site shift calendar. A period counts as done when a submitted or signed-off round started in it. The period still running counts only once done. |
| KPI-043 | Multi-site PA | Σ available h ÷ Σ calendar h over the sites shown | Sites page (docs/multi-site.md). Each site over its own last full reporting week (or four weeks) in its own time zone, with its own flag rules; mobile units only. Weights each site by its hours. |

## Worked examples encoded as tests

- KPI-047 to KPI-049, one 168 h week: scheduled down 10 h, unscheduled down 14 h (total downtime 24 h), idle 12 h. Uptime = 168 − (12 + 24) = 132 h. Availability (OEE) = 132 ÷ (168 − 12) = 84.6%; PA over the same week = (168 − 24) ÷ 168 = 85.7%.
- KPI-050 to KPI-052: actual 320 t/h against a best of 400 t/h → 80.0%. 9,500 produced, 475 defective → 95.0%. OEE = 84.6% × 80.0% × 95.0% = 64.3%.
- KPI-033 and KPI-034, duty and standby pumps (1 of 2), one week: duty pump down 6 h → duty 96.4%, circuit 100%, nothing lost; standby also down 2 h inside those 6 h → circuit 98.8%, 2 h × rate lost.
- KPI-037 and KPI-038: conveyor stopped 3 h by a full stockpile at 1,000 t/h → availability 100%, process delay 3 h, 3,000 t lost against "Bins or stockpile full".
- KPI-039 to KPI-041, a wet plant shutdown planned 06:00 to 18:00 (12 h), started 06:30 and ended 20:30 (14 h): 116.7% of plan, overrun 2 h, late start 30 min. Ten work orders in scope at the freeze, two added after it, one taken out: scope 11, work added 2 ÷ 9 = 22.2%; nine closed → completion 9 ÷ 11 = 81.8%.
- KPI-042, a round every shift on 12-hour shifts over one week (14 shifts), done in 13 of them, one shift with two rounds: 13 ÷ 14 = 92.9%. A route every 2 shifts in the same week: 7 periods.
- KPI-043, two sites over one week: site A 40 units, 6,720 calendar h, 5,712 available (PA 85.0%); site B 10 units, 1,680 calendar h, 1,512 available (PA 90.0%). Multi-site PA = 7,224 ÷ 8,400 = 86.0%, not the 87.5% average of the two.
- KPI-032: four alerts ending in the week, two answered in time, one 10 h late, one not answered → 50%.
- Plan 3.2, one 12-hour shift: PA 62.5%, utilisation 90.7%, standby 0.7 h, effective utilisation 56.7%.
- KPI-044 and KPI-045, the same shift with standby flags: shift change 06:00 to 06:30 (the unit went down at 06:10, so 10 min count), crib break 12:00 to 12:30 (30 min), waiting for an operator 15:00 to 17:00 (the PM ran to 16:00, so 1 h counts). Standby 1 h 40 (operating delay 40 min, standby 1 h). Utilisation (time) = (7.5 − 1.667) ÷ 7.5 = 77.8%. A voided 1 h flag and a second flag inside the crib break change nothing.
- KPI-046, one truck down 10:00 to 20:00 (10 h): tow 10:00 to 11:30, parts 12:00 to 18:00, labour 14:00 to 17:00, and a voided
  approval tag. Tow 1.5 h, parts 6 h, labour 3 h (by kind, 10.5 h). Down time waiting = 10:00 to 11:30 plus 12:00 to 18:00 = 7.5 h, 75% of down time.
- Plan Appendix A: one truck, one week, 28 h down → PA 83.3%, unchanged by 10 h standby.
- KPI-015, one truck: 20 h hydraulic down in the 28 days before, 5 h after → −75%, failures 2 → 1; a 6 h
  tyre stop is outside the slice but still lowers PA before (646 ÷ 672).
- KPI-016, one truck: 54 h hydraulic down in the 90 days before work (25 per 1,000 h), 9 h in the 30 days after
  closing (12.5 per 1,000 h) → 9 h avoided, 109.5 h a year; 100 h down during the project is left out.
- A7 section 10, HT107: 10 h 08 down (9 h 58 day, 10 min night), repair 4 h 55, waiting 5 h 13 by stage,
  locations 1 h 28 / 45 / 50 / 7 h 05, first wrench 38 min, missed first ETA.
