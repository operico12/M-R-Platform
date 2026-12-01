// Asset history table (docs/asset-history.md).

import { describe, expect, it } from 'vitest';
import { HISTORY_CSV_HEAD, historyCsv, historyRows, pageOf, placeLabel, searchRows, siteDay, sortRows } from '../src/fleet-history.js';
import type { DownFlag, LocationInterval } from '../src/types.js';
import { L, LINES, TZ, fixtureFlag, truck } from './helpers.js';

const assets = [truck('ht1', { unitNumber: '101', model: '793F' }), truck('ht2', { unitNumber: '102', model: '794 AC' })];
const NOW = L('2026-10-26 12:00');
const loc = (kind: LocationInterval['kind'], start: string, end: string | null, extra: Partial<LocationInterval> = {}): LocationInterval => ({ kind, start, end, setBy: 'x', enteredAt: start, ...extra });

// ht1: 08:00 to 14:00 (6 h): in the field 08:00-10:00 (2 h), then Line 3 10:00-14:00 (4 h). Released.
const t1 = L('2026-10-25 08:00');
const f1: DownFlag = fixtureFlag({
  id: 'f1', unitId: 'ht1', type: 'unscheduled', start: t1, end: L('2026-10-25 14:00'), system: 'Hydraulics',
  locations: [loc('field', t1, L('2026-10-25 10:00'), { fieldLocation: 'Pit 2' }), loc('shop_line', L('2026-10-25 10:00'), L('2026-10-25 14:00'), { shopLineId: 'L3' })],
});
// ht2: scheduled PM, open since 2026-10-26 06:00 on Line 1. 6 h at NOW.
const f2: DownFlag = fixtureFlag({
  id: 'f2', unitId: 'ht2', type: 'scheduled', state: 'open', start: L('2026-10-26 06:00'), end: null,
  locations: [loc('shop_line', L('2026-10-26 06:00'), null, { shopLineId: 'L1' })],
});
// A voided stop on ht1.
const f3: DownFlag = fixtureFlag({ id: 'f3', unitId: 'ht1', type: 'unscheduled', state: 'voided', start: L('2026-10-24 01:00'), end: L('2026-10-24 02:00') });
const input = { assets, flags: [f1, f2, f3], shopLines: LINES, now: NOW };
const week = { from: L('2026-10-20 00:00'), to: NOW };

describe('historyRows', () => {
  it('makes one row per location interval, with calculated durations', () => {
    const rows = historyRows(input, week);
    expect(rows.map((r) => [r.unitNumber, r.location, r.hours])).toEqual([
      ['102', 'Truck shop - Line 1', 6],
      ['101', 'Truck shop - Line 3', 4],
      ['101', 'Down in field - Pit 2', 2],
    ]);
    expect(rows[0]!.end).toBeNull();
    expect(rows[1]!.status).toBe('Hydraulics - Unscheduled');
    expect(rows[0]!.status).toBe('PM - Scheduled');
  });

  it('keeps voided stops out unless asked, and marks them when shown', () => {
    expect(historyRows(input, week).some((r) => r.flagId === 'f3')).toBe(false);
    const all = historyRows(input, { ...week, includeVoided: true });
    expect(all.find((r) => r.flagId === 'f3')?.counted).toBe(false);
    expect(all.find((r) => r.flagId === 'f1')?.counted).toBe(true);
  });

  it('keeps rows that overlap the range and drops the rest', () => {
    // 11:00-13:00 on the 25th overlaps only the Line 3 interval.
    const r = historyRows(input, { from: L('2026-10-25 11:00'), to: L('2026-10-25 13:00') });
    expect(r.map((x) => x.location)).toEqual(['Truck shop - Line 3']);
    // A range ending exactly when a row starts does not include it.
    expect(historyRows(input, { from: L('2026-10-25 00:00'), to: t1 })).toEqual([]);
    // An open row is included while it runs.
    expect(historyRows(input, { from: L('2026-10-26 11:00'), to: NOW }).map((x) => x.unitNumber)).toEqual(['102']);
  });

  it('lists a stop with no location steps as one row, and skips units that are not in the site', () => {
    const bare = fixtureFlag({ id: 'f4', unitId: 'ht1', type: 'unscheduled', start: L('2026-10-22 01:00'), end: L('2026-10-22 03:00'), locations: [] });
    const ghost = fixtureFlag({ id: 'f5', unitId: 'nope', type: 'unscheduled', start: L('2026-10-22 01:00'), end: L('2026-10-22 03:00') });
    const r = historyRows({ ...input, flags: [bare, ghost] }, week);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ location: '—', hours: 2 });
  });
});

describe('placeLabel', () => {
  it('words every kind of place', () => {
    expect(placeLabel(loc('towing', t1, null), LINES)).toBe('Towing');
    expect(placeLabel(loc('shop_yard', t1, null), LINES)).toBe('Shop yard');
    expect(placeLabel(loc('shop_line', t1, null, { shopLineId: 'WASH' }), LINES)).toBe('Truck shop - Wash pad');
    expect(placeLabel(loc('shop_line', t1, null, { shopLineId: 'gone' }), LINES)).toBe('Shop line');
    expect(placeLabel(loc('in_place', t1, null, { functionalLocation: 'Crusher 1' }), LINES)).toBe('In place - Crusher 1');
    expect(placeLabel(undefined, LINES)).toBe('—');
  });
});

describe('search, sort and pages', () => {
  const rows = historyRows(input, week);
  it('needs every typed word to match', () => {
    expect(searchRows(rows, '').length).toBe(3);
    expect(searchRows(rows, '101 line').map((r) => r.location)).toEqual(['Truck shop - Line 3']);
    expect(searchRows(rows, '794').map((r) => r.unitNumber)).toEqual(['102']);
    expect(searchRows(rows, 'hydraulics pit').length).toBe(1);
    expect(searchRows(rows, 'zzz')).toEqual([]);
  });

  it('sorts both ways, treats an open row as the latest end, and does not change the input', () => {
    const before = rows.map((r) => r.key);
    expect(sortRows(rows, 'hours', 'asc').map((r) => r.hours)).toEqual([2, 4, 6]);
    expect(sortRows(rows, 'hours', 'desc').map((r) => r.hours)).toEqual([6, 4, 2]);
    expect(sortRows(rows, 'end', 'desc')[0]!.end).toBeNull();
    expect(sortRows(rows, 'end', 'asc').at(-1)!.end).toBeNull();
    expect(sortRows(rows, 'unit', 'asc')[0]!.unitNumber).toBe('101');
    expect(rows.map((r) => r.key)).toEqual(before);
  });

  it('sorts unit numbers as numbers inside the text', () => {
    const mk = (n: string) => ({ ...rows[0]!, key: n, unitNumber: n });
    expect(sortRows([mk('62-34'), mk('6228'), mk('6190')], 'unit', 'asc').map((r) => r.unitNumber)).toEqual(['62-34', '6190', '6228']);
  });

  it('pages, clamping to the last page', () => {
    const list = Array.from({ length: 25 }, (_, i) => i);
    expect(pageOf(list, 1, 10)).toMatchObject({ page: 1, pages: 3, total: 25, rows: list.slice(0, 10) });
    expect(pageOf(list, 3, 10).rows).toEqual([20, 21, 22, 23, 24]);
    expect(pageOf(list, 9, 10).page).toBe(3);
    expect(pageOf(list, 0, 10).page).toBe(1);
    expect(pageOf([], 4, 10)).toMatchObject({ page: 1, pages: 1, total: 0, rows: [] });
  });
});

describe('dates and export', () => {
  it('shows the day in the site time zone, not the viewer’s', () => {
    // 2026-10-26 02:00 UTC is still the 25th in Vancouver.
    expect(siteDay('2026-10-26T02:00:00Z', TZ)).toBe('2026-10-25');
    expect(siteDay('2026-10-26T02:00:00Z', 'UTC')).toBe('2026-10-26');
  });

  it('exports every row it is given, with N/A for open rows', () => {
    const csv = historyCsv(historyRows(input, week), TZ);
    expect(csv[0]).toEqual(HISTORY_CSV_HEAD);
    expect(csv).toHaveLength(4);
    expect(csv[1]).toEqual(['102', '794 AC', 'Truck shop - Line 1', 'PM - Scheduled', '2026-10-26 06:00', 'N/A', '6.00', 'counted']);
    expect(csv[3]![4]).toBe('2026-10-25 08:00');
  });

  it('marks text that a spreadsheet would run as a formula', () => {
    // The status starts with the system name, which people type (or an import brings in).
    const evil = fixtureFlag({ id: 'f6', unitId: 'ht1', type: 'unscheduled', start: L('2026-10-26 01:00'), end: L('2026-10-26 02:00'), system: '=HYPERLINK("http://x")' });
    const csv = historyCsv(historyRows({ ...input, flags: [evil] }, week), TZ);
    expect(csv[1]![3]).toBe(`'=HYPERLINK("http://x") - Unscheduled`);
    expect(csv[1]![0]).toBe('101');
  });
});
