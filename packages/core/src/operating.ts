// Operating periods (Ope, 3 Dec 2026, docs/event-page.md): the time between downs is an event too, so standby flags
// (breaks, shift change, waiting for an operator) and notes made while the unit was up sit under the period they
// happened in. Derived, never typed (rule 4): nothing new is stored. Parked time is its own period, not operating time.

import { HOUR_MS, ms, toIso } from './time.js';
import { countingFlags, downIntervals } from './kpis.js';
import { standbySpans, type StandbyFlag } from './standby.js';
import type { UnitNote } from './unit-notes.js';
import type { AssetLifecycleInterval, DownFlag, Iso } from './types.js';

export interface OperatingPeriod {
  /** `op:<unit>:<start>`: stable while the period's start does not move. */
  id: string;
  unitId: string;
  kind: 'operational' | 'parked';
  start: Iso;
  /** Null while it is still running. */
  end: Iso | null;
  hours: number;
  /** Standby and operating-delay hours inside the period (operational only). */
  standbyHours: number;
  /** Hours the unit was available and not on standby. */
  inUseHours: number;
  standbyByReason: Array<{ reasonCode: string; hours: number }>;
  standby: StandbyFlag[];
  /** Notes written while the unit was up (no stop attached) inside the period. */
  notes: UnitNote[];
}

type Span = [number, number];

function merge(spans: Span[]): Span[] {
  const s = spans.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const out: Span[] = [];
  for (const sp of s) {
    const last = out[out.length - 1];
    if (last && sp[0] <= last[1]) last[1] = Math.max(last[1], sp[1]);
    else out.push([sp[0], sp[1]]);
  }
  return out;
}

/**
 * Split [since, now] for one unit into operating and parked periods; down time (counting flags) is cut out and is
 * shown as downtime events. A period that is still running has `end: null`.
 */
export function operatingPeriods(input: {
  unitId: string;
  flags: DownFlag[];
  lifecycle: AssetLifecycleInterval[];
  standby: StandbyFlag[];
  notes: UnitNote[];
  since: Iso;
  now: Iso;
}): OperatingPeriod[] {
  const { unitId, since, now } = input;
  const from = ms(since);
  const to = ms(now);
  if (to <= from) return [];
  const clip = (a: number, b: number): Span => [Math.max(a, from), Math.min(b, to)];
  const mine = input.flags.filter((f) => f.unitId === unitId);
  const down = merge(countingFlags(mine).flatMap((f) => downIntervals(f, now)).map((i) => clip(ms(i.start), ms(i.end))));
  const parked = merge(
    input.lifecycle.filter((l) => l.assetId === unitId && l.status !== 'active' && l.status !== 'not_commissioned').map((l) => clip(ms(l.start), l.end ? ms(l.end) : to)),
  );
  // Operating = window minus down minus parked.
  const cut = merge([...down, ...parked]);
  const operating: Span[] = [];
  let cur = from;
  for (const [a, b] of cut) {
    if (a > cur) operating.push([cur, a]);
    cur = Math.max(cur, b);
  }
  if (cur < to) operating.push([cur, to]);

  const periods: OperatingPeriod[] = [];
  const noteOf = (a: number, b: number, open: boolean) =>
    input.notes.filter((n) => n.unitId === unitId && !n.downFlagId && ms(n.at) >= a && (open ? true : ms(n.at) < b));
  for (const [a, b] of operating) {
    const open = b >= to;
    const p = { from: toIso(a), to: toIso(b) };
    const spans = standbySpans(unitId, input.standby, mine, input.lifecycle, p, now);
    const sbH = spans.reduce((s, i) => s + (ms(i.end) - ms(i.start)) / HOUR_MS, 0);
    const reasons = new Map<string, number>();
    const inside: StandbyFlag[] = [];
    for (const s of input.standby) {
      if (s.unitId !== unitId || s.state === 'voided') continue;
      const h = standbySpans(unitId, [s], mine, input.lifecycle, p, now).reduce((x, i) => x + (ms(i.end) - ms(i.start)) / HOUR_MS, 0);
      if (h > 0) { inside.push(s); reasons.set(s.reasonCode, (reasons.get(s.reasonCode) ?? 0) + h); }
    }
    const hours = (b - a) / HOUR_MS;
    periods.push({
      id: `op:${unitId}:${toIso(a)}`, unitId, kind: 'operational', start: toIso(a), end: open ? null : toIso(b), hours,
      standbyHours: sbH, inUseHours: Math.max(0, hours - sbH),
      standbyByReason: [...reasons].map(([reasonCode, hours]) => ({ reasonCode, hours })).sort((x, y) => y.hours - x.hours),
      standby: inside, notes: noteOf(a, b, open),
    });
  }
  for (const [a, b] of parked) {
    const open = b >= to;
    periods.push({ id: `parked:${unitId}:${toIso(a)}`, unitId, kind: 'parked', start: toIso(a), end: open ? null : toIso(b), hours: (b - a) / HOUR_MS, standbyHours: 0, inUseHours: 0, standbyByReason: [], standby: [], notes: noteOf(a, b, open) });
  }
  return periods.sort((x, y) => ms(x.start) - ms(y.start));
}
