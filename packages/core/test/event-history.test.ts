import { describe, expect, it } from 'vitest';
import { DEFAULT_FLAG_RULES } from '../src/config.js';
import { eventHistoryCsv, eventHistoryRows, searchEventRows, sortEventRows } from '../src/event-history.js';
import { flagDown, switchType } from '../src/flags.js';
import { L, Store, truck } from './helpers.js';

const at = (hhmm: string, d = '26') => L(`2026-10-${d} ${hhmm}`);
const UNSCHED = { system: 'Hydraulics', component: 'Pump', failureModes: ['Leak'], repairSummary: 'Hose', workOrder: 'WO1' };

describe('History of all units, one row per event', () => {
  const s = new Store(truck('ht1'));
  s.apply(flagDown(s.ctx(at('08:00')), { type: 'unscheduled', reasonCode: 'Breakdown', system: 'Hydraulics', start: at('08:00'), location: { kind: 'field', fieldLocation: 'Pit 2' } }));
  s.apply(switchType(s.ctx(at('10:00')), s.flags[0]!, { reason: 'PM due', details: UNSCHED }));
  const input = { assets: [s.asset], flags: s.flags, rules: DEFAULT_FLAG_RULES, shopLines: [], now: at('12:00') };
  const q = { from: at('00:00', '25'), to: at('23:00', '27'), includeVoided: false };
  const rows = eventHistoryRows(input, q);
  it('a type switch is one Multi row with both times', () => {
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'multi', unscheduledH: 2, scheduledH: 2, downH: 4, flagCount: 2, state: 'open' });
  });
  it('leaves out events outside the range', () => {
    expect(eventHistoryRows(input, { ...q, from: at('00:00', '20'), to: at('23:00', '21') })).toHaveLength(0);
  });
  it('searches, sorts and exports', () => {
    expect(searchEventRows(rows, 'ht1 multi')).toHaveLength(1);
    expect(searchEventRows(rows, 'dozer')).toHaveLength(0);
    expect(sortEventRows(rows, 'down', 'desc')[0]!.key).toBe(rows[0]!.key);
    expect(eventHistoryCsv(rows, 'America/Vancouver')[1]![3]).toBe('Multi');
  });
});
