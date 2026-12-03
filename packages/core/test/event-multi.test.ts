import { describe, expect, it } from 'vitest';
import { DEFAULT_FLAG_RULES } from '../src/config.js';
import { changeStage, correctStart, flagDown, switchType } from '../src/flags.js';
import { buildEvents, eventHours } from '../src/kpis.js';
import { historyBeforeEvent, historyOfEvent, type HistoryItem } from '../src/unit-history.js';
import { L, Store, truck } from './helpers.js';

const at = (hhmm: string) => L(`2026-10-26 ${hhmm}`);
const UNSCHED = { system: 'Hydraulics', component: 'Pump', failureModes: ['Leak'], repairSummary: 'Replaced hose', workOrder: 'WO1' };
const SCHED = { pmOrWorkOrder: 'PM250', repairSummary: 'PM done so far', findings: 'None' };

describe('Multi events: a type switch keeps one event with the time of both types', () => {
  const s = new Store(truck('ht1'));
  s.apply(flagDown(s.ctx(at('08:00')), { type: 'unscheduled', reasonCode: 'Breakdown', system: 'Hydraulics', start: at('08:00'), location: { kind: 'field', fieldLocation: 'Pit 2' } }));
  const first = s.flags[0]!;
  s.apply(switchType(s.ctx(at('10:00')), first, { reason: 'Found during PM', details: UNSCHED }));
  const now = at('12:00');
  const ev = buildEvents(s.flags, DEFAULT_FLAG_RULES, now);

  it('is one event of two flags', () => expect(ev).toHaveLength(1));
  it('2 h unscheduled + 2 h scheduled = 4 h, tagged multi', () => {
    const h = eventHours(ev[0]!, now);
    expect(h.unscheduled).toBeCloseTo(2, 5);
    expect(h.scheduled).toBeCloseTo(2, 5);
    expect(h.total).toBeCloseTo(4, 5);
    expect(h.multi).toBe(true);
  });
  it('a plain event is not multi', () => {
    const t = new Store(truck('ht2'));
    t.apply(flagDown(t.ctx(at('08:00')), { type: 'scheduled', reasonCode: 'PM', system: 'Engine', start: at('08:00'), location: { kind: 'shop_yard' } }));
    const h = eventHours(buildEvents(t.flags, DEFAULT_FLAG_RULES, now)[0]!, now);
    expect(h.multi).toBe(false);
    expect(h.scheduled).toBeCloseTo(4, 5);
    expect(h.unscheduled).toBe(0);
  });
  it('history of the event covers both flags; "before" is only what came earlier than the whole event', () => {
    const [a, b] = ev[0]!.flags;
    const items: HistoryItem[] = [
      { at: at('11:00'), kind: 'note', flagId: b!.id, refId: 'n2' },
      { at: at('09:00'), kind: 'note', flagId: a!.id, refId: 'n1' },
      { at: at('07:00'), kind: 'standby', refId: 's0' },
    ] as HistoryItem[];
    expect(historyOfEvent(items, ev[0]!.flags, now).map((i) => i.refId)).toEqual(['n2', 'n1']);
    expect(historyBeforeEvent(items, ev[0]!.flags).map((i) => i.refId)).toEqual(['s0']);
  });
});

describe('A second unscheduled problem closes the first and stays in the same event', () => {
  const mk = () => {
    const s = new Store(truck('ht2'));
    s.apply(flagDown(s.ctx(at('08:00')), { type: 'unscheduled', reasonCode: 'Brake fault', system: 'Brakes', start: at('08:00'), location: { kind: 'field', fieldLocation: 'Pit 2' } }));
    return s;
  };
  it('needs the issue of the new work', () => {
    const s = mk();
    const r = switchType(s.ctx(at('10:00')), s.flags[0]!, { reason: 'Steering also faulty', to: 'unscheduled', details: UNSCHED });
    expect(r.ok).toBe(false);
  });
  it('keeps each issue on its own flag, one event', () => {
    const s = mk();
    s.apply(switchType(s.ctx(at('10:00')), s.flags[0]!, { reason: 'Steering also faulty', to: 'unscheduled', system: 'Steering', details: { ...UNSCHED, system: 'Brakes' } }));
    expect(s.flags.map((f) => [f.type, f.system, f.state])).toEqual([['unscheduled', 'Brakes', 'released'], ['unscheduled', 'Steering', 'open']]);
    const ev = buildEvents(s.flags, DEFAULT_FLAG_RULES, at('12:00'));
    expect(ev).toHaveLength(1);
    expect(eventHours(ev[0]!, at('12:00')).multi).toBe(false);
  });
});

describe('Correcting when a stage or place began', () => {
  const mk = () => {
    const s = new Store(truck('ht3'));
    s.apply(flagDown(s.ctx(at('08:00')), { type: 'unscheduled', reasonCode: 'Breakdown', system: 'Hydraulics', start: at('08:00'), location: { kind: 'field', fieldLocation: 'Pit 2' } }));
    return s;
  };
  it('moves the start of the stop with its first stage and place, and needs a reason', () => {
    const s = mk();
    expect(correctStart(s.ctx(at('12:00')), s.flags[0]!, { kind: 'location', index: 0, start: at('07:30'), reason: '' }).ok).toBe(false);
    s.apply(correctStart(s.ctx(at('12:00')), s.flags[0]!, { kind: 'location', index: 0, start: at('07:30'), reason: 'Operator radioed it at 07:30' }));
    const f = s.flags[0]!;
    expect([f.start, f.locations[0]!.start, f.stages[0]?.start ?? f.start]).toEqual([at('07:30'), at('07:30'), at('07:30')]);
  });
  it('moves a later boundary and the row before it, and refuses a time that crosses the row before', () => {
    const s = mk();
    s.apply(changeStage(s.ctx(at('09:00')), s.flags[0]!, { stage: 'waiting_line', at: at('09:00') }));
    const f = s.flags[0]!;
    const i = f.stages.length - 1;
    expect(correctStart(s.ctx(at('12:00')), f, { kind: 'stage', index: i, start: at('07:00'), reason: 'x' }).ok).toBe(false);
    s.apply(correctStart(s.ctx(at('12:00')), f, { kind: 'stage', index: i, start: at('08:45'), reason: 'Logged late' }));
    const g = s.flags[0]!;
    expect(g.stages[i]!.start).toBe(at('08:45'));
    expect(g.stages[i - 1]!.end).toBe(at('08:45'));
  });
});

describe('What a unit waits for is a stage', () => {
  it('Waiting other takes the old waiting-for reasons, and refuses one that is not on the list', () => {
    const s = new Store(truck('ht4'));
    s.apply(flagDown(s.ctx(at('08:00')), { type: 'unscheduled', reasonCode: 'Breakdown', system: 'Hydraulics', start: at('08:00'), location: { kind: 'field', fieldLocation: 'Pit 2' } }));
    expect(changeStage(s.ctx(at('09:00')), s.flags[0]!, { stage: 'waiting_other', reason: 'Approval or permit', at: at('09:00') }).ok).toBe(true);
    expect(changeStage(s.ctx(at('09:00')), s.flags[0]!, { stage: 'waiting_other', reason: 'Lunch', at: at('09:00') }).ok).toBe(false);
  });
});

describe('Switching asks for the repair details of the work being closed', () => {
  it('refuses until the checklist passes, then keeps the details on the closed stop', () => {
    const s = new Store(truck('ht5'));
    s.apply(flagDown(s.ctx(at('08:00')), { type: 'unscheduled', reasonCode: 'Brake fault', system: 'Brakes', start: at('08:00'), location: { kind: 'field', fieldLocation: 'Pit 2' } }));
    const no = switchType(s.ctx(at('10:00')), s.flags[0]!, { reason: 'PM is due', to: 'scheduled' });
    expect(no.ok).toBe(false);
    s.apply(switchType(s.ctx(at('10:00')), s.flags[0]!, { reason: 'PM is due', to: 'scheduled', details: UNSCHED }));
    expect(s.flags[0]!.release?.repairSummary).toBe('Replaced hose');
    expect(s.flags[0]!.workOrders).toContain('WO1');
  });
});

describe('A switched part gets its own reason', () => {
  it('unscheduled work found at a PM takes the system, not the planned reason it came from', () => {
    const s = new Store(truck('ht6'));
    s.apply(flagDown(s.ctx(at('08:00')), { type: 'scheduled', reasonCode: 'PM 250', start: at('08:00'), location: { kind: 'field', fieldLocation: 'Pit 2' } }));
    s.apply(switchType(s.ctx(at('10:00')), s.flags[0]!, { reason: 'Found a leak', to: 'unscheduled', system: 'Engine', details: SCHED }));
    expect(s.flags[1]).toMatchObject({ type: 'unscheduled', reasonCode: 'Engine', system: 'Engine' });
  });
  it('scheduled work takes the planned reason chosen', () => {
    const s = new Store(truck('ht7'));
    s.apply(flagDown(s.ctx(at('08:00')), { type: 'unscheduled', reasonCode: 'Engine', system: 'Engine', start: at('08:00'), location: { kind: 'field', fieldLocation: 'Pit 2' } }));
    s.apply(switchType(s.ctx(at('10:00')), s.flags[0]!, { reason: 'PM is close', to: 'scheduled', reasonCode: 'PM 250', details: { ...UNSCHED, system: 'Engine' } }));
    expect(s.flags[1]).toMatchObject({ type: 'scheduled', reasonCode: 'PM 250' });
  });
});
