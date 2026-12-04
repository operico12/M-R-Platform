// Status board extras (docs/status-board.md): the "this shift" strip and shop line timers.
// Pure functions; durations are always calculated (rule 4).

import { DateTime } from 'luxon';
import { downSince } from './board.js';
import { currentLocation } from './flags.js';
import { buildEvents, computeKpis, countingFlags, type KpiInput } from './kpis.js';
import { closureNow, unitsOnLine } from './shop-lines.js';
import { shiftAt, type ShiftCalendar } from './time.js';
import type { DownFlag, Iso, ShopLine, ShopLineClosure } from './types.js';

const ms = (iso: string) => Date.parse(iso);

export interface ShiftSummary {
  shift: string;
  shiftStart: Iso;
  dayStart: Iso;
  units: number;
  downNow: number;
  stopsThisShift: number;
  longest?: { unitId: string; since: Iso; hours: number };
  /** KPI-001 from site midnight to now; null when the units had no available time. */
  paToday: number | null;
}

/** `unitIds` limits the units (the board's equipment type); empty or undefined means all of `input.assets`. */
export function shiftSummary(input: KpiInput & { calendar: ShiftCalendar; timeZone: string }, unitIds?: string[]): ShiftSummary {
  const assets = unitIds?.length ? input.assets.filter((a) => unitIds.includes(a.id)) : input.assets;
  const ids = new Set(assets.map((a) => a.id));
  const sh = shiftAt(input.calendar, input.now);
  const dayStart = DateTime.fromISO(input.now, { zone: input.timeZone }).startOf('day').toUTC().toISO()!;
  const flags = countingFlags(input.flags).filter((f) => ids.has(f.unitId));
  const open = flags.filter((f) => f.state === 'open');
  let longest: ShiftSummary['longest'];
  for (const f of open) {
    const since = downSince(f, input.flags);
    if (!longest || ms(since) < ms(longest.since)) longest = { unitId: f.unitId, since, hours: (ms(input.now) - ms(since)) / 3_600_000 };
  }
  const stops = buildEvents(flags, input.rules, input.now).filter((e) => ms(e.start) >= ms(sh.start) && ms(e.start) <= ms(input.now)).length;
  const pa = computeKpis({ ...input, assets }, { from: dayStart, to: input.now }).pa;
  return { shift: sh.name, shiftStart: sh.start, dayStart, units: assets.length, downNow: new Set(open.map((f) => f.unitId)).size, stopsThisShift: stops, ...(longest ? { longest } : {}), paToday: pa };
}

export type LineState = 'free' | 'part' | 'full' | 'closed';

export interface LineTimer {
  line: ShopLine;
  state: LineState;
  occupants: Array<{ unitId: string; flagId: string; since: Iso; eta?: Iso }>;
  free: number;
  /** Full line: the earliest ETA of the units in it. Undefined when none has an ETA. */
  nextFree?: Iso;
  closedReason?: string;
}

export interface LineTimers {
  lines: LineTimer[];
  /** Places free now across open lines. */
  freeNow: number;
  /** The full line that frees up first, when nothing is free now. */
  soonest?: { lineId: string; at: Iso };
}

export function lineTimers(lines: ShopLine[], flags: DownFlag[], closures: ShopLineClosure[], now: Iso): LineTimers {
  const out: LineTimer[] = lines.filter((l) => !l.retiredAt).map((line) => {
    const closed = closureNow(line.id, closures, now);
    const occ = unitsOnLine(line.id, flags).map((f) => {
      const eta = f.etas.at(-1)?.eta;
      return { unitId: f.unitId, flagId: f.id, since: currentLocation(f)?.start ?? f.start, ...(eta ? { eta } : {}) };
    });
    if (closed) return { line, state: 'closed' as const, occupants: occ, free: 0, closedReason: closed.reason };
    const free = Math.max(0, line.capacity - occ.length);
    const etas = occ.map((o) => o.eta).filter((e): e is Iso => !!e).sort();
    const state: LineState = free === 0 ? 'full' : occ.length ? 'part' : 'free';
    return { line, state, occupants: occ, free, ...(state === 'full' && etas.length ? { nextFree: etas[0] } : {}) };
  });
  const freeNow = out.reduce((n, l) => n + l.free, 0);
  const soon = freeNow === 0 ? out.filter((l) => l.nextFree).sort((a, b) => ms(a.nextFree!) - ms(b.nextFree!))[0] : undefined;
  return { lines: out, freeNow, ...(soon ? { soonest: { lineId: soon.line.id, at: soon.nextFree! } } : {}) };
}

// ---------- how long a stop has run, and a missed ETA ----------

/** Down time colours on the board: amber from 4 h, red from 12 h (Ope, 4 Dec 2026). A display threshold, not a flag rule. */
export const DOWN_AGE = { amberHours: 4, redHours: 12 } as const;
export type DownAge = 'ok' | 'amber' | 'red';

export const downAge = (hours: number): DownAge => (hours >= DOWN_AGE.redHours ? 'red' : hours >= DOWN_AGE.amberHours ? 'amber' : 'ok');

/** The latest ETA on the flag has passed. */
export const etaMissed = (flag: Pick<DownFlag, 'etas'>, now: Iso): boolean => {
  const eta = flag.etas.at(-1);
  return !!eta && ms(eta.eta) < ms(now);
};
