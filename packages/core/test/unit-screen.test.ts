// Unit screen (docs/unit-screen.md): notes, assigned technicians, repair details, investigation, history.

import { describe, expect, it } from 'vitest';
import { changeStage, clearInvestigation, flagDown, markInvestigation, release, setRepairDetails, voidFlag } from '../src/flags.js';
import { addNote, assignTechnician, assignable, assignmentHours, settleAssignments, technicianTotals, unassignTechnician, voidNote, type Assignment, type UnitContext, type UnitNote } from '../src/unit-notes.js';
import { historyBefore, historyOfStop, unitHistory } from '../src/unit-history.js';
import { rcaFlagIds, type ImprovementAction, type Rca } from '../src/improve.js';
import { pageForRoute } from '../src/menu.js';
import type { Role } from '../src/types.js';
import { L, Store, actor, fixtureFlag, truck } from './helpers.js';

const T = truck('ht1');
let n = 0;
const newId = () => `u${++n}`;
const down = () => {
  const s = new Store(T);
  s.apply(flagDown(s.ctx(L('2026-10-26 08:00')), {
    type: 'unscheduled', reasonCode: 'Hydraulics', start: L('2026-10-26 08:00'), location: { kind: 'field', fieldLocation: 'Pit 2' },
    details: { system: 'Hydraulics', failureModes: ['Hose burst'] },
  }));
  return s;
};
const uctx = (s: Store, now: string, role: Role = 'supervisor', who = actor(role)): UnitContext => ({ now, actor: who, asset: T, unitFlags: s.flags, newId });

describe('failure mode and repair details', () => {
  it('can be entered when marking down, and are kept on the stop', () => {
    const s = down();
    expect(s.open.release).toEqual({ system: 'Hydraulics', failureModes: ['Hose burst'] });
    expect(s.open.system).toBe('Hydraulics');
  });

  it('are filled in while open by anyone who updates the stage, and blanks clear a field', () => {
    const s = down();
    const d = { system: 'Hydraulics', majorComponent: 'Hoist', component: 'Hoist cylinder hose', failureModes: ['Hose burst'], findings: 'Chafed on frame' };
    s.apply(setRepairDetails(s.ctx(L('2026-10-26 09:00'), actor('technician')), s.open, d));
    expect(s.open.release).toEqual(d);
    expect(setRepairDetails(s.ctx(L('2026-10-26 09:00'), actor('viewer')), s.open, d).ok).toBe(false);
    s.apply(setRepairDetails(s.ctx(L('2026-10-26 09:10')), s.open, { ...d, findings: ' ' }));
    expect(s.open.release?.findings).toBeUndefined();
  });

  it('count toward the release checklist and carry into the release record', () => {
    const s = down();
    s.apply(setRepairDetails(s.ctx(L('2026-10-26 09:00')), s.open, { system: 'Hydraulics', majorComponent: 'Hoist', component: 'Hose', failureModes: ['Hose burst'] }));
    s.apply(changeStage(s.ctx(L('2026-10-26 09:30')), s.open, { stage: 'in_repair', at: L('2026-10-26 09:30') }));
    const r = release(s.ctx(L('2026-10-26 11:00')), s.open, { details: { repairSummary: 'Hose replaced', workOrder: 'WO-1' } });
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.flags[0]!.release).toMatchObject({ majorComponent: 'Hoist', component: 'Hose', repairSummary: 'Hose replaced' });
  });

  it('cannot change after release', () => {
    const s = down();
    const closed = { ...s.open, state: 'released' as const, end: L('2026-10-26 10:00') };
    expect(setRepairDetails(s.ctx(L('2026-10-26 11:00')), closed, { system: 'Engine' }).ok).toBe(false);
  });
});

describe('mark for investigation', () => {
  it('a supervisor marks with a reason; it can be cleared with a reason; technicians cannot', () => {
    const s = down();
    expect(markInvestigation(s.ctx(L('2026-10-26 09:00'), actor('technician')), s.open, 'Third time').ok).toBe(false);
    expect(markInvestigation(s.ctx(L('2026-10-26 09:00')), s.open, ' ').ok).toBe(false);
    s.apply(markInvestigation(s.ctx(L('2026-10-26 09:00')), s.open, 'Third hose this month'));
    expect(s.open.investigation).toMatchObject({ reason: 'Third hose this month', by: 'supervisor-1' });
    expect(markInvestigation(s.ctx(L('2026-10-26 09:05')), s.open, 'again').ok).toBe(false);
    s.apply(clearInvestigation(s.ctx(L('2026-10-26 10:00'), actor('reliability_engineer')), s.open, 'Known routing issue, action open'));
    expect(s.open.investigation?.clearedBy).toBe('reliability_engineer-1');
    expect(s.audit.map((a) => (a as { action: string }).action)).toContain('clear_investigation');
  });
});

describe('notes', () => {
  it('repair notes and comments, tied to the open stop; never empty; viewers cannot', () => {
    const s = down();
    const r = addNote(uctx(s, L('2026-10-26 09:00'), 'technician'), [], { kind: 'repair', text: ' Found hose chafed ' });
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.records[0]).toMatchObject({ kind: 'repair', text: 'Found hose chafed', downFlagId: s.open.id, by: 'technician-1' });
    expect(addNote(uctx(s, L('2026-10-26 09:00'), 'technician'), [], { kind: 'comment', text: '  ' }).ok).toBe(false);
    expect(addNote(uctx(s, L('2026-10-26 09:00'), 'viewer'), [], { kind: 'comment', text: 'hi' }).ok).toBe(false);
    // Notes belong to a stop: with no stop to put it on, a note is refused.
    expect(addNote({ ...uctx(s, L('2026-10-26 09:00')), unitFlags: [] }, [], { kind: 'comment', text: 'Running well' }))
      .toEqual({ ok: false, errors: ['Notes are written on a stop. Open the stop and add the note there.'] });
  });

  it('only the writer or a superintendent voids a note, with a reason; it is kept', () => {
    const s = down();
    const r = addNote(uctx(s, L('2026-10-26 09:00'), 'technician'), [], { kind: 'comment', text: 'Wrong unit' });
    if (!r.ok) throw new Error();
    const id = r.records[0]!.id;
    expect(voidNote(uctx(s, L('2026-10-26 09:10'), 'supervisor'), r.records, id, 'x').ok).toBe(false);
    expect(voidNote(uctx(s, L('2026-10-26 09:10'), 'technician'), r.records, id, '').ok).toBe(false);
    const v = voidNote(uctx(s, L('2026-10-26 09:10'), 'technician'), r.records, id, 'Meant HT2');
    expect(v.ok && v.records.length).toBe(1);
    expect(v.ok && v.records[0]!.voidReason).toBe('Meant HT2');
    expect(voidNote(uctx(s, L('2026-10-26 09:10'), 'superintendent'), r.records, id, 'Cleanup').ok).toBe(true);
  });
});

describe('assigned technicians', () => {
  it('supervisors assign people to a down unit, once at a time each; technicians cannot assign', () => {
    const s = down();
    const a = assignTechnician(uctx(s, L('2026-10-26 09:00')), [], 'tech-a');
    if (!a.ok) throw new Error(a.errors.join());
    expect(assignTechnician(uctx(s, L('2026-10-26 09:00')), a.records, 'tech-a').ok).toBe(false);
    expect(assignTechnician(uctx(s, L('2026-10-26 09:00'), 'technician'), [], 'tech-b').ok).toBe(false);
    expect(assignTechnician({ ...uctx(s, L('2026-10-26 09:00')), unitFlags: [] }, [], 'tech-b').ok).toBe(false);
    expect(assignTechnician(uctx(s, L('2026-10-26 09:00'), 'supervisor', actor('supervisor', ['other-fleet'])), [], 'tech-b').ok).toBe(false);
    const off = unassignTechnician(uctx(s, L('2026-10-26 11:00')), a.records, a.records[0]!.id);
    if (!off.ok) throw new Error();
    expect(assignmentHours(off.records[0]!, L('2026-10-26 12:00'))).toBe(2);
  });

  it('the start and end times can be chosen: inside the stop, not in the future; hours per person add up over several stints', () => {
    const s = down();
    const now = L('2026-10-26 12:00');
    // The stop began 08:00 (see down()). Put Tia on from 09:00, off at 10:00, on again from 11:00 to now; Sam from 08:30.
    expect(assignTechnician(uctx(s, now), [], 'tech-a', L('2026-10-26 07:00')).ok).toBe(false);
    expect(assignTechnician(uctx(s, now), [], 'tech-a', L('2026-10-26 13:00')).ok).toBe(false);
    const a1 = assignTechnician(uctx(s, now), [], 'tech-a', L('2026-10-26 09:00'));
    if (!a1.ok) throw new Error(a1.errors.join());
    const id1 = a1.records[0]!.id;
    expect(unassignTechnician(uctx(s, now), a1.records, id1, L('2026-10-26 08:00')).ok).toBe(false);
    expect(unassignTechnician(uctx(s, now), a1.records, id1, L('2026-10-26 13:00')).ok).toBe(false);
    const off = unassignTechnician(uctx(s, now), a1.records, id1, L('2026-10-26 10:00'));
    if (!off.ok) throw new Error(off.errors.join());
    const a2 = assignTechnician(uctx(s, now), off.records, 'tech-a', L('2026-10-26 11:00'));
    if (!a2.ok) throw new Error(a2.errors.join());
    const a3 = assignTechnician(uctx(s, now), a2.records, 'tech-b', L('2026-10-26 08:30'));
    if (!a3.ok) throw new Error(a3.errors.join());
    const t = technicianTotals(a3.records, now);
    expect(t.map((x) => [x.userId, x.hours, x.sessions, x.onNow])).toEqual([['tech-b', 3.5, 1, true], ['tech-a', 2, 2, true]]);
  });

  it('end at the release, and are voided with the flag', () => {
    const s = down();
    const a = assignTechnician(uctx(s, L('2026-10-26 09:00')), [], 'tech-a');
    if (!a.ok) throw new Error();
    s.apply(changeStage(s.ctx(L('2026-10-26 09:30')), s.open, { stage: 'in_repair', at: L('2026-10-26 09:30') }));
    s.apply(release(s.ctx(L('2026-10-26 11:00')), s.open, { details: { component: 'Hose', repairSummary: 'Replaced', workOrder: 'WO-1' } }));
    const done = settleAssignments(a.records, s.flags, { now: L('2026-10-26 11:05'), actor: actor('supervisor') });
    expect(done.records[0]).toMatchObject({ state: 'ended', end: L('2026-10-26 11:00') });

    const s2 = down();
    const b = assignTechnician(uctx(s2, L('2026-10-26 09:00')), [], 'tech-a');
    if (!b.ok) throw new Error();
    s2.apply(voidFlag(s2.ctx(L('2026-10-26 09:10')), s2.open, 'Wrong unit'));
    expect(settleAssignments(b.records, s2.flags, { now: L('2026-10-26 09:10'), actor: actor('supervisor') }).records[0]!.state).toBe('voided');
  });

  it('can pick technicians, supervisors and technician job titles still on site', () => {
    const now = L('2026-10-26 09:00');
    const people = [
      { id: 'a', role: 'technician' }, { id: 'b', role: 'supervisor' }, { id: 'c', role: 'viewer', jobTitle: 'contractor' },
      { id: 'd', role: 'viewer' }, { id: 'e', role: 'technician', retiredAt: L('2026-10-01 00:00') }, { id: 'f', role: 'technician', accessUntil: L('2026-10-25 00:00') },
    ];
    expect(assignable(people, now).map((p) => p.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('history', () => {
  it('lists the stop, its steps, notes, technicians and standby, newest first', () => {
    const s = down();
    s.apply(markInvestigation(s.ctx(L('2026-10-26 08:30')), s.open, 'Repeat'));
    s.apply(changeStage(s.ctx(L('2026-10-26 09:30')), s.open, { stage: 'in_repair', at: L('2026-10-26 09:30') }));
    const a = assignTechnician(uctx(s, L('2026-10-26 09:00')), [], 'tech-a');
    const nt = addNote(uctx(s, L('2026-10-26 10:00'), 'technician'), [], { kind: 'repair', text: 'Hose replaced' });
    if (!a.ok || !nt.ok) throw new Error();
    s.apply(release(s.ctx(L('2026-10-26 11:00')), s.open, { details: { component: 'Hose', repairSummary: 'Replaced', workOrder: 'WO-1' } }));
    const assigns: Assignment[] = settleAssignments(a.records, s.flags, { now: L('2026-10-26 11:00'), actor: actor('supervisor') }).records;
    const notes: UnitNote[] = nt.records;
    const standby = [{ id: 'sb', tenantId: 't', siteId: 's', unitId: 'ht1', reasonCode: 'CRIB', kind: 'operating_delay' as const, start: L('2026-10-26 12:00'), end: L('2026-10-26 12:30'), state: 'ended' as const, setBy: 'x', enteredAt: L('2026-10-26 12:00') }];
    const h = unitHistory({ unitId: 'ht1', flags: s.flags, assignments: assigns, notes, standby, now: L('2026-10-26 13:00') });
    expect(h.map((x) => x.kind)).toEqual(['standby_end', 'standby', 'release', 'unassign', 'note', 'stage', 'assign', 'investigate', 'down']);
    expect(h.find((x) => x.kind === 'release')!.hours).toBe(3);
    expect(h.find((x) => x.kind === 'unassign')!.hours).toBe(2);
  });
});

describe('events: notes, history and RCAs per stop', () => {
  const s0 = down();
  const f0 = s0.open;
  const after = L('2026-10-26 12:00');
  const rel = () => {
    const s = down();
    s.apply(changeStage(s.ctx(L('2026-10-26 09:00')), s.open, { stage: 'in_repair', at: L('2026-10-26 09:00') }));
    s.apply(release(s.ctx(L('2026-10-26 10:00')), s.open, { details: { system: 'Hydraulics', component: 'Hose', failureModes: ['Hose burst'], repairSummary: 'Replaced hose', workOrder: 'WO-1' } }));
    return s;
  };

  it('puts a note on a past stop when asked, on the open stop otherwise, and refuses when there is no stop', () => {
    const s = rel();
    const flag = s.flags[0]!;
    const r = addNote(uctx(s, after), [], { kind: 'repair', text: 'Hose replaced, tested at pressure', flagId: flag.id });
    expect(r.ok && r.records[0]!.downFlagId).toBe(flag.id);
    // no flagId and no open stop: refused, a note is written on a stop
    expect(addNote(uctx(s, after), [], { kind: 'comment', text: 'Washed' }).ok).toBe(false);
  });

  it('refuses a stop that is not this unit’s, or that was voided', () => {
    const s = rel();
    expect(addNote(uctx(s, after), [], { kind: 'repair', text: 'x', flagId: 'nope' })).toEqual({ ok: false, errors: ['That stop is not on this unit.'] });
    const voided = { ...s.flags[0]!, state: 'voided' as const };
    const bad = addNote({ ...uctx(s, after), unitFlags: [voided] }, [], { kind: 'repair', text: 'x', flagId: voided.id });
    expect(bad).toEqual({ ok: false, errors: ['Notes go on a stop that is open or released.'] });
  });

  it('lists actions and RCAs in the history, and one RCA under every stop it covers', () => {
    const s = rel();
    const flag = s.flags[0]!;
    const act = { id: 'a1', title: 'Change hose spec', source: { kind: 'flag', unitId: T.id, flagId: flag.id, label: 'x' }, createdBy: 'u', createdAt: L('2026-10-26 11:00') } as ImprovementAction;
    const other = { ...act, id: 'a2', title: 'Other unit', source: { kind: 'unit', unitId: 'other', label: 'x' } } as ImprovementAction;
    const rca = { id: 'r1', title: 'Hose bursts', source: { kind: 'flag', unitId: T.id, label: 'x' }, flagIds: [flag.id, 'f-other'], createdBy: 'u', createdAt: L('2026-10-26 11:30') } as Rca;
    const items = unitHistory({ unitId: T.id, flags: s.flags, actions: [act, other], rcas: [rca], now: after });
    expect(items.map((i) => i.kind).slice(0, 3)).toEqual(['rca', 'action', 'release']);
    expect(items.some((i) => i.text === 'Other unit')).toBe(false);
    expect(historyOfStop(items, flag).map((i) => i.kind)).toEqual(expect.arrayContaining(['down', 'release', 'action', 'rca']));
    expect(historyOfStop(items, { ...flag, id: 'f-other', start: L('2020-01-01 00:00'), end: L('2020-01-02 00:00') }, after).map((i) => i.kind)).toEqual(['rca']);
  });

  it('adds what else was done on the machine while the stop lasted (standby, parked), and nothing outside it', () => {
    const s = rel();
    const flag = s.flags[0]!;
    const sb = (id: string, start: string, end: string) => ({ id, tenantId: 't1', siteId: 's1', unitId: T.id, reasonCode: 'break', kind: 'standby', start, end, state: 'ended', setBy: 'u', enteredAt: start }) as never;
    const items = unitHistory({ unitId: T.id, flags: s.flags, standby: [sb('s1', L('2026-10-26 08:30'), L('2026-10-26 08:45')), sb('s2', L('2026-10-20 08:30'), L('2026-10-20 08:45'))], now: after });
    const kinds = historyOfStop(items, flag, after).map((i) => `${i.kind}:${i.refId}`);
    expect(kinds).toContain('standby:s1');
    expect(kinds).not.toContain('standby:s2');
  });

  it('lists up to 250 older items of the unit before a stop, newest first, without the stop’s own', () => {
    const s = rel();
    const flag = s.flags[0]!;
    // an earlier stop on the same unit, released the day before
    const old = fixtureFlag({ id: 'old', unitId: T.id, type: 'unscheduled', start: L('2026-10-24 08:00'), end: L('2026-10-24 12:00') });
    const items = unitHistory({ unitId: T.id, flags: [old, flag], now: after });
    const before = historyBefore(items, flag);
    expect(before.length).toBeGreaterThan(0);
    expect(before.every((i) => i.flagId === 'old')).toBe(true);
    expect(before[0]!.kind).toBe('release');
    expect(before.map((i) => Date.parse(i.at))).toEqual([...before.map((i) => Date.parse(i.at))].sort((a, b) => b - a));
    expect(historyBefore(items, flag, 2)).toHaveLength(2);
    // nothing earlier than the unit's first stop
    expect(historyBefore(unitHistory({ unitId: T.id, flags: [flag], now: after }), flag)).toEqual([]);
  });

  it('keeps only the unit’s own stops from a new-RCA link', () => {
    const flags = [{ id: 'a', unitId: 'u1' }, { id: 'b', unitId: 'u1' }, { id: 'c', unitId: 'u2' }];
    expect(rcaFlagIds('a,b', 'u1', flags)).toEqual(['a', 'b']);
    expect(rcaFlagIds('b, a,a,c,zzz,', 'u1', flags)).toEqual(['b', 'a']);
    expect(rcaFlagIds(null, 'u1', flags)).toEqual([]);
    expect(rcaFlagIds('a', undefined, flags)).toEqual([]);
  });

  it('opens an event under Units in the menu', () => {
    expect(pageForRoute('#/event/abc')?.label).toBe('Units');
    expect(f0.id).toBeTruthy();
  });
});
