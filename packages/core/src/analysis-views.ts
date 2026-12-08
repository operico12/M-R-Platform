// Analysis views (docs/analysis-views.md, KPI-053 to KPI-056): levels tree for the
// jack-knife and Pareto, rolling MTBF and MTTR trend with control limits, unit x
// system heatmap, failure mode summary and top 10 lists. Pure functions over the
// same filtered analysis the Pareto uses.

import { DateTime } from 'luxon';
import type { FilteredAnalysis } from './filters.js';
import { flagSystem } from './filters.js';
import { computeKpis, flagDownHours, type KpiInput, type Period } from './kpis.js';
import { ms } from './time.js';
import type { Iso } from './types.js';

// ---------- levels: system > major component > component ----------

export interface LevelNode {
  /** Names from the system down to this node. */
  path: string[];
  key: string;
  events: number;
  hours: number;
  children: LevelNode[];
}

export const NOT_RECORDED = 'Not recorded';
export const pathKey = (path: string[]) => path.join(' › ');

/** The tree of matching downtime by system, major component and component. */
export function levelTree(a: FilteredAnalysis): LevelNode {
  type Acc = { hours: number; events: Set<string>; kids: Map<string, Acc> };
  const mk = (): Acc => ({ hours: 0, events: new Set(), kids: new Map() });
  const root = mk();
  for (const e of a.events) {
    for (const fl of e.flags) {
      const h = flagDownHours(fl, a.period, a.now);
      const names = [flagSystem(fl), fl.release?.majorComponent?.trim() || NOT_RECORDED, fl.release?.component?.trim() || NOT_RECORDED];
      let node = root;
      root.events.add(e.event.id);
      root.hours += h;
      for (const n of names) {
        let k = node.kids.get(n);
        if (!k) { k = mk(); node.kids.set(n, k); }
        k.hours += h;
        k.events.add(e.event.id);
        node = k;
      }
    }
  }
  const conv = (acc: Acc, path: string[]): LevelNode => ({
    path,
    key: pathKey(path),
    events: acc.events.size,
    hours: acc.hours,
    children: [...acc.kids.entries()].map(([n, k]) => conv(k, [...path, n])).sort((x, y) => y.hours - x.hours || x.key.localeCompare(y.key)),
  });
  return conv(root, []);
}

/** The node at `path` ([] is the root), or undefined. */
export function nodeAt(root: LevelNode, path: string[]): LevelNode | undefined {
  let n: LevelNode | undefined = root;
  for (const p of path) n = n?.children.find((c) => c.path[c.path.length - 1] === p);
  return n;
}

/** Children of a node for a chart: hide nodes under `minHours` and nodes the viewer hid (by path key). */
export function visibleChildren(node: LevelNode, minHours: number, hidden: ReadonlySet<string>): LevelNode[] {
  return node.children.filter((c) => c.hours >= minHours && !hidden.has(c.key));
}

// ---------- rolling trend with control limits (KPI-053) ----------

export interface TrendPoint { at: Iso; value: number | null }

export interface ControlSeries {
  mean: number;
  sd: number;
  upper: number;
  lower: number;
  /** Indexes of the points that complete 3 in a row outside the limits on one side. */
  shifts: number[];
  /** False when fewer than 6 points have a value. */
  enough: boolean;
}

/** Baseline = first 40% of the points with a value (at least 5). Limits = mean ± 2 sample sd, lower not below 0. */
export function controlSeries(points: TrendPoint[]): ControlSeries {
  const vals = points.filter((p) => p.value != null);
  if (vals.length < 6) return { mean: 0, sd: 0, upper: 0, lower: 0, shifts: [], enough: false };
  const n = Math.min(vals.length, Math.max(5, Math.ceil(vals.length * 0.4)));
  const base = vals.slice(0, n).map((p) => p.value as number);
  const mean = base.reduce((s, v) => s + v, 0) / n;
  const sd = n > 1 ? Math.sqrt(base.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1)) : 0;
  const upper = mean + 2 * sd;
  const lower = Math.max(0, mean - 2 * sd);
  const shifts: number[] = [];
  let run = 0;
  let side = 0;
  points.forEach((p, i) => {
    const s = p.value == null ? 0 : p.value > upper ? 1 : p.value < lower ? -1 : 0;
    if (s === 0) { run = 0; side = 0; return; }
    if (s === side) run++; else { run = 1; side = s; }
    if (run === 3) shifts.push(i);
  });
  return { mean, sd, upper, lower, shifts, enough: true };
}

// The MTBF and MTTR trend charts read the same windows; compute each window once and let both pick from it.
const rollingCache = new WeakMap<FilteredAnalysis, { input: unknown; windowDays: number; stepDays: number; pts: Array<{ at: string; mtbf: number | null; mttr: number | null }> }>();

/** KPI per rolling window, one point per step (default 1 day), ending at each step. Fleet = the analysis's units. */
export function rollingKpi(
  input: KpiInput & { timeZone: string },
  a: FilteredAnalysis,
  pick: 'mtbf' | 'mttr',
  windowDays = 8,
  stepDays = 1,
): TrendPoint[] {
  const hit = rollingCache.get(a);
  if (hit && hit.input === input && hit.windowDays === windowDays && hit.stepDays === stepDays) {
    return hit.pts.map((p) => ({ at: p.at, value: p[pick] }));
  }
  const assets = a.assets;
  const pts: Array<{ at: string; mtbf: number | null; mttr: number | null }> = [];
  const end = ms(a.period.to);
  const first = DateTime.fromISO(a.period.from, { zone: input.timeZone }).startOf('day').plus({ days: windowDays });
  let step = stepDays;
  // Cap the work: at most about 90 points.
  const span = (end - ms(first.toUTC().toISO()!)) / 864e5;
  if (span / step > 90) step = Math.ceil(span / 90);
  for (let t = first; ms(t.toUTC().toISO()!) <= end; t = t.plus({ days: step })) {
    const to = t.toUTC().toISO()!;
    const from = t.minus({ days: windowDays }).toUTC().toISO()!;
    const period: Period = { from: ms(from) < ms(a.period.from) ? a.period.from : from, to };
    const k = computeKpis({ ...input, assets }, period);
    pts.push({ at: to, mtbf: k.mtbf, mttr: k.mttr });
  }
  rollingCache.set(a, { input, windowDays, stepDays, pts });
  return pts.map((p) => ({ at: p.at, value: p[pick] }));
}

// ---------- heatmap: units x systems (KPI-054) ----------

export interface Heatmap {
  systems: string[];
  rows: Array<{ unitId: string; total: number; events: number; cells: Record<string, { hours: number; events: number }> }>;
  /** Largest cell, for the fleet-wide colour scale. */
  maxHours: number;
  maxEvents: number;
}

export function heatmap(a: FilteredAnalysis): Heatmap {
  const units = new Map<string, { total: number; ev: Set<string>; cells: Map<string, { hours: number; ev: Set<string> }> }>();
  const sysTotal = new Map<string, number>();
  for (const e of a.events) {
    for (const fl of e.flags) {
      const h = flagDownHours(fl, a.period, a.now);
      const s = flagSystem(fl);
      const u = units.get(fl.unitId) ?? { total: 0, ev: new Set(), cells: new Map() };
      u.total += h;
      u.ev.add(e.event.id);
      const c = u.cells.get(s) ?? { hours: 0, ev: new Set() };
      c.hours += h;
      c.ev.add(e.event.id);
      u.cells.set(s, c);
      units.set(fl.unitId, u);
      sysTotal.set(s, (sysTotal.get(s) ?? 0) + h);
    }
  }
  const systems = [...sysTotal.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([s]) => s);
  const rows = [...units.entries()]
    .map(([unitId, u]) => ({
      unitId, total: u.total, events: u.ev.size,
      cells: Object.fromEntries([...u.cells.entries()].map(([s, c]) => [s, { hours: c.hours, events: c.ev.size }])),
    }))
    .sort((x, y) => y.total - x.total || x.unitId.localeCompare(y.unitId));
  const all = rows.flatMap((r) => Object.values(r.cells));
  return { systems, rows, maxHours: Math.max(0, ...all.map((c) => c.hours)), maxEvents: Math.max(0, ...all.map((c) => c.events)) };
}

// ---------- failure modes (KPI-055) ----------

export interface ModeRow { mode: string; events: number; hours: number }

export function modeSummary(a: FilteredAnalysis): ModeRow[] {
  const m = new Map<string, { hours: number; ev: Set<string> }>();
  for (const e of a.events) {
    for (const fl of e.flags) {
      const k = fl.release?.failureModes?.[0] ?? NOT_RECORDED;
      const r = m.get(k) ?? { hours: 0, ev: new Set() };
      r.hours += flagDownHours(fl, a.period, a.now);
      r.ev.add(e.event.id);
      m.set(k, r);
    }
  }
  return [...m.entries()].map(([mode, r]) => ({ mode, events: r.ev.size, hours: r.hours })).sort((x, y) => y.events - x.events || y.hours - x.hours || x.mode.localeCompare(y.mode));
}

/** Events per week (Monday 00:00 site time) for the top modes by events. */
export function modeTrend(a: FilteredAnalysis, timeZone: string, top = 5): { modes: string[]; weeks: Array<Record<string, number | string>> } {
  const modes = modeSummary(a).slice(0, top).map((r) => r.mode);
  const weeks: Array<Record<string, number | string>> = [];
  let w = DateTime.fromISO(a.period.from, { zone: timeZone }).startOf('week');
  while (ms(w.toUTC().toISO()!) < ms(a.period.to)) {
    const s = ms(w.toUTC().toISO()!);
    const e = ms(w.plus({ weeks: 1 }).toUTC().toISO()!);
    const row: Record<string, number | string> = { week: w.toFormat('dd LLL') };
    for (const m of modes) row[m] = 0;
    for (const x of a.events) {
      if (ms(x.event.start) < s || ms(x.event.start) >= e) continue;
      const m = x.flags[0]?.release?.failureModes?.[0] ?? NOT_RECORDED;
      if (modes.includes(m)) row[m] = (row[m] as number) + 1;
    }
    weeks.push(row);
    w = w.plus({ weeks: 1 });
  }
  return { modes, weeks };
}

// ---------- top 10 lists (KPI-056) ----------

export interface UnitLeaders {
  hours: Array<{ unitId: string; value: number }>;
  failures: Array<{ unitId: string; value: number }>;
  availabilityLoss: Array<{ unitId: string; value: number }>;
  slowestRepairs: Array<{ unitId: string; value: number }>;
  lowestMtbf: Array<{ unitId: string; value: number }>;
}

export function unitLeaders(input: KpiInput, a: FilteredAnalysis, unitName: (id: string) => string, top = 10): UnitLeaders {
  const u = new Map<string, { hours: number; failures: number; failHours: number }>();
  for (const e of a.events) {
    const r = u.get(e.event.unitId) ?? { hours: 0, failures: 0, failHours: 0 };
    r.hours += e.hours;
    if (e.event.isFailure) { r.failures++; r.failHours += e.hours; }
    u.set(e.event.unitId, r);
  }
  const calendar = Math.max(1, (ms(a.period.to) - ms(a.period.from)) / 36e5);
  const rank = (items: Array<{ unitId: string; value: number }>, dir: 1 | -1) =>
    items.sort((x, y) => dir * (y.value - x.value) || unitName(x.unitId).localeCompare(unitName(y.unitId))).slice(0, top);
  const list = (f: (r: { hours: number; failures: number; failHours: number }) => number | null) =>
    [...u.entries()].flatMap(([unitId, r]) => { const v = f(r); return v == null ? [] : [{ unitId, value: v }]; });
  const mtbf = [...u.entries()].flatMap(([unitId, r]) => {
    if (!r.failures) return [];
    const asset = a.assets.find((x) => x.id === unitId);
    if (!asset) return [];
    const k = computeKpis({ ...input, assets: [asset] }, a.period);
    return k.mtbf == null ? [] : [{ unitId, value: k.mtbf }];
  });
  return {
    hours: rank(list((r) => r.hours), 1),
    failures: rank(list((r) => r.failures || null), 1),
    availabilityLoss: rank(list((r) => r.hours / calendar), 1),
    slowestRepairs: rank(list((r) => (r.failures ? r.failHours / r.failures : null)), 1),
    lowestMtbf: rank(mtbf, -1),
  };
}

export type RepeatSeverity = 'high' | 'med' | 'low';

/** Failure events per major component (under its system) with down hours; High 3 or more, Med 2, Low 1. KPI-056. */
export function componentRepeats(a: FilteredAnalysis): Array<{ system: string; major: string; events: number; hours: number; severity: RepeatSeverity }> {
  const m = new Map<string, { system: string; major: string; hours: number; ev: Set<string> }>();
  for (const e of a.events) {
    if (!e.event.isFailure) continue;
    for (const fl of e.flags) {
      const system = flagSystem(fl);
      const major = fl.release?.majorComponent?.trim() || NOT_RECORDED;
      const k = `${system}|${major}`;
      const r = m.get(k) ?? { system, major, hours: 0, ev: new Set() };
      r.hours += flagDownHours(fl, a.period, a.now);
      r.ev.add(e.event.id);
      m.set(k, r);
    }
  }
  return [...m.values()]
    .map((r) => ({ system: r.system, major: r.major, events: r.ev.size, hours: r.hours, severity: (r.ev.size >= 3 ? 'high' : r.ev.size === 2 ? 'med' : 'low') as RepeatSeverity }))
    .sort((x, y) => y.events - x.events || y.hours - x.hours || x.system.localeCompare(y.system) || x.major.localeCompare(y.major));
}
