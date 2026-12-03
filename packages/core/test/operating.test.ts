import { describe, expect, it } from 'vitest';
import { flagDown } from '../src/flags.js';
import { operatingPeriods } from '../src/operating.js';
import type { StandbyFlag } from '../src/standby.js';
import type { UnitNote } from '../src/unit-notes.js';
import { L, Store, truck } from './helpers.js';

const at = (hhmm: string) => L(`2026-10-26 ${hhmm}`);

describe('Operating periods: the time between downs, with parked kept separate', () => {
  const s = new Store(truck('ht1'));
  s.apply(flagDown(s.ctx(at('08:00')), { type: 'unscheduled', reasonCode: 'Breakdown', system: 'Hydraulics', start: at('08:00'), location: { kind: 'field', fieldLocation: 'Pit 2' } }));
  const down = { ...s.flags[0]!, state: 'released' as const, end: at('10:00'), stages: s.flags[0]!.stages.map((x) => ({ ...x, end: x.end ?? at('10:00') })), locations: s.flags[0]!.locations.map((x) => ({ ...x, end: x.end ?? at('10:00') })) };
  const sb = (id: string, a: string, b: string | null, code: string): StandbyFlag => ({ id, tenantId: 't', siteId: 's', unitId: 'ht1', reasonCode: code, kind: 'operating_delay', start: at(a), end: b ? at(b) : null, state: b ? 'ended' : 'open', setBy: 'u', enteredAt: at(a) });
  const note = (id: string, when: string, flag?: string): UnitNote => ({ id, tenantId: 't', siteId: 's', unitId: 'ht1', downFlagId: flag, kind: 'repair', text: 'x', by: 'u', at: at(when) });
  const lifecycle = [{ assetId: 'ht1', status: 'parked' as const, start: at('14:00'), end: at('16:00') }];
  const p = operatingPeriods({
    unitId: 'ht1', flags: [down], lifecycle, since: at('06:00'), now: at('18:00'),
    standby: [sb('a', '11:00', '11:30', 'crib'), sb('b', '12:00', '12:30', 'crib'), sb('c', '09:00', '09:30', 'crib')],
    notes: [note('n1', '12:00'), note('n2', '09:00', down.id), note('n3', '17:00')],
  });
  it('splits into operating, parked and operating again, down time cut out', () => {
    expect(p.map((x) => [x.kind, x.start, x.end])).toEqual([
      ['operational', at('06:00'), at('08:00')],
      ['operational', at('10:00'), at('14:00')],
      ['parked', at('14:00'), at('16:00')],
      ['operational', at('16:00'), null],
    ]);
    expect(p.map((x) => x.hours)).toEqual([2, 4, 2, 2]);
  });
  it('counts break time inside the period it happened in, summed by reason; standby during a down is left out', () => {
    expect(p[1]!.standbyHours).toBe(1);
    expect(p[1]!.inUseHours).toBe(3);
    expect(p[1]!.standbyByReason).toEqual([{ reasonCode: 'crib', hours: 1 }]);
    expect(p[0]!.standbyHours).toBe(0);
  });
  it('puts notes written while up under the period; a stop\'s note stays with the stop', () => {
    expect(p[1]!.notes.map((n) => n.id)).toEqual(['n1']);
    expect(p[3]!.notes.map((n) => n.id)).toEqual(['n3']);
    expect(p.flatMap((x) => x.notes).some((n) => n.id === 'n2')).toBe(false);
  });
});
