// KPI-053 to KPI-056 and the levels tree, hand-worked (docs/analysis-views.md).

import { describe, expect, it } from 'vitest';
import { DEFAULT_FLAG_RULES } from '../src/config.js';
import { EMPTY_FILTER, analyse } from '../src/filters.js';
import { componentRepeats, controlSeries, heatmap, levelTree, modeSummary, nodeAt, unitLeaders, visibleChildren, type TrendPoint } from '../src/analysis-views.js';
import { twelveHourCalendar } from '../src/time.js';
import type { DownFlag, ReleaseDetails } from '../src/types.js';
import { L, TZ, truck } from './helpers.js';

const cal = twelveHourCalendar(TZ);
let n = 0;
function failure(unit: string, start: string, hours: number, system: string, rel: Partial<ReleaseDetails> = {}): DownFlag {
  const s = L(start);
  const e = new Date(Date.parse(s) + hours * 36e5).toISOString();
  return {
    id: `v${++n}`, tenantId: 't', siteId: 's', unitId: unit, type: 'unscheduled', state: 'released', reasonCode: system, system, start: s, end: e,
    stages: [{ stage: 'in_repair', start: s, end: e, setBy: 'x', enteredAt: s }], locations: [{ kind: 'field', start: s, end: e, fieldLocation: 'P', setBy: 'x', enteredAt: s }],
    etas: [], workOrders: ['1'], source: 'app', setBy: 'x', enteredAt: s,
    release: { system, component: 'Hose', failureModes: ['Burst'], causeCode: 'Wear', repairSummary: 'r', workOrder: '1', ...rel },
  };
}

const flags = [
  failure('a', '2026-11-02 08:00', 10, 'Brakes', { majorComponent: 'Caliper', component: 'Seal', failureModes: ['Leak'] }),
  failure('a', '2026-11-05 08:00', 6, 'Brakes', { majorComponent: 'Caliper', component: 'Seal', failureModes: ['Leak'] }),
  failure('a', '2026-11-09 08:00', 4, 'Brakes', { component: 'Pad', failureModes: ['Worn'] }),
  failure('b', '2026-11-10 08:00', 22, 'Cooling', { majorComponent: 'Radiator', component: 'Hose', failureModes: ['Burst'] }),
];
const input = { assets: [truck('a'), truck('b')], flags, smu: [], rules: DEFAULT_FLAG_RULES, now: L('2026-11-20 00:00'), calendar: cal, timeZone: TZ };
const an = analyse(input, { ...EMPTY_FILTER, range: { from: '2026-11-01', to: '2026-11-19' } });

describe('levels tree', () => {
  it('groups system, major component and component with distinct events and hours', () => {
    const t = levelTree(an);
    expect(t.events).toBe(4);
    expect(t.hours).toBeCloseTo(42);
    const brakes = nodeAt(t, ['Brakes'])!;
    expect(brakes.events).toBe(3);
    expect(brakes.hours).toBeCloseTo(20);
    expect(nodeAt(t, ['Brakes', 'Caliper'])!.events).toBe(2);
    expect(nodeAt(t, ['Brakes', 'Not recorded', 'Pad'])!.hours).toBeCloseTo(4);
    expect(t.children.map((c) => c.key)).toEqual(['Cooling', 'Brakes']);
  });
  it('hides nodes under the minimum hours and hidden nodes', () => {
    const t = levelTree(an);
    expect(visibleChildren(t, 23, new Set())).toHaveLength(0);
    expect(visibleChildren(t, 0, new Set(['Cooling'])).map((c) => c.key)).toEqual(['Brakes']);
  });
});

describe('KPI-053 control series', () => {
  const pts = (v: Array<number | null>): TrendPoint[] => v.map((value, i) => ({ at: new Date(Date.UTC(2026, 10, 1 + i)).toISOString(), value }));
  it('needs 6 points with a value', () => {
    expect(controlSeries(pts([1, 2, 3, null, 4, 5])).enough).toBe(false);
  });
  it('limits are baseline mean ± 2 sd and three in a row outside flag a shift', () => {
    // 15 points, baseline = first 6 = [10,12,10,12,10,12]: mean 11, sample sd sqrt(6/5)=1.0954, upper 13.19, lower 8.81
    const c = controlSeries(pts([10, 12, 10, 12, 10, 12, 11, 11, 11, 14, 14, 14, 11, 14, 14]));
    expect(c.enough).toBe(true);
    expect(c.mean).toBeCloseTo(11);
    expect(c.upper).toBeCloseTo(13.19, 1);
    expect(c.lower).toBeCloseTo(8.81, 1);
    expect(c.shifts).toEqual([11]); // third 14 in a row; the later run of 2 is not enough
  });
  it('a gap breaks the run', () => {
    const c = controlSeries(pts([10, 12, 10, 12, 10, 12, 14, 14, null, 14, 14, 14]));
    expect(c.shifts).toEqual([11]);
  });
});

describe('KPI-054 heatmap', () => {
  it('ranks units by total, systems by hours, with one fleet-wide maximum', () => {
    const h = heatmap(an);
    expect(h.rows.map((r) => r.unitId)).toEqual(['b', 'a']);
    expect(h.systems).toEqual(['Cooling', 'Brakes']);
    expect(h.rows[1]!.cells['Brakes']).toEqual({ hours: 20, events: 3 });
    expect(h.maxHours).toBeCloseTo(22);
    expect(h.maxEvents).toBe(3);
  });
});

describe('KPI-055 failure modes', () => {
  it('counts events then hours', () => {
    expect(modeSummary(an).map((r) => [r.mode, r.events, Math.round(r.hours)])).toEqual([['Leak', 2, 16], ['Burst', 1, 22], ['Worn', 1, 4]]);
  });
});

describe('KPI-056 top 10 and component repeats', () => {
  it('ranks units by hours, failures, availability loss and slowest repairs', () => {
    const l = unitLeaders(input, an, (id) => id.toUpperCase());
    expect(l.hours.map((x) => x.unitId)).toEqual(['b', 'a']);
    expect(l.failures[0]).toEqual({ unitId: 'a', value: 3 });
    expect(l.slowestRepairs.map((x) => [x.unitId, Math.round(x.value * 10) / 10])).toEqual([['b', 22], ['a', 6.7]]);
    // period 1 Nov to 19 Nov inclusive = 19 days = 456 h
    expect(l.availabilityLoss[0]!.value).toBeCloseTo(22 / 456, 4);
    expect(l.lowestMtbf.every((x) => x.value > 0)).toBe(true);
  });
  it('rates major components by failure count, under their system', () => {
    const r = componentRepeats(an);
    expect(r[0]).toMatchObject({ system: 'Brakes', major: 'Caliper', events: 2, severity: 'med' });
    expect(r.find((x) => x.major === 'Not recorded')).toMatchObject({ system: 'Brakes', events: 1, severity: 'low' });
  });
});
