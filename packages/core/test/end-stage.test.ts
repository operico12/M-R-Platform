import { describe, expect, it } from 'vitest';
import { boardPlace, stageSince } from '../src/board.js';
import { changeStage, currentStage, endStage, flagDown, moveLocation, release } from '../src/flags.js';
import { downlineQueue } from '../src/kpis.js';
import { L, Store, actor, truck } from './helpers.js';

const at = (hhmm: string) => L(`2026-10-26 ${hhmm}`);
function openStop() {
  const s = new Store(truck('ht1'));
  s.apply(flagDown(s.ctx(at('08:00')), { type: 'unscheduled', reasonCode: 'Breakdown', system: 'Hydraulics', start: at('08:00'), location: { kind: 'field', fieldLocation: 'Pit 2' } }));
  return { s, id: s.flags[0]!.id };
}

describe('End a stage (docs/unit-screen.md)', () => {
  it('closes the running stage and leaves the stop open with no stage', () => {
    const { s, id } = openStop();
    s.apply(endStage(s.ctx(at('09:00')), s.get(id)));
    const f = s.get(id);
    expect(f.state).toBe('open');
    expect(f.stages.at(-1)!.end).toBe(at('09:00'));
    expect(currentStage(f)).toBeUndefined();
    expect(boardPlace(f, undefined, false).sub).toBe('no_stage');
    expect(stageSince(f)).toBe(at('09:00'));
    expect(downlineQueue([f], at('10:00'))).toEqual([]);
  });
  it('is audited and refused when no stage runs, for a viewer, or while towing', () => {
    const { s, id } = openStop();
    const r = endStage(s.ctx(at('09:00')), s.get(id));
    expect(r.ok && r.audit[0]!.action).toBe('end_stage');
    s.apply(r);
    expect(endStage(s.ctx(at('09:30')), s.get(id)).ok).toBe(false);
    const t = openStop();
    expect(endStage(t.s.ctx(at('09:00'), actor('viewer')), t.s.get(t.id)).ok).toBe(false);
    t.s.apply(moveLocation(t.s.ctx(at('08:30')), t.s.get(t.id), { kind: 'towing' }));
    expect(endStage(t.s.ctx(at('09:00')), t.s.get(t.id)).ok).toBe(false);
  });
  it('a new stage can follow, not before the old one ended, and the same stage can be picked again', () => {
    const { s, id } = openStop();
    s.apply(endStage(s.ctx(at('09:00')), s.get(id)));
    expect(changeStage(s.ctx(at('09:30')), s.get(id), { stage: 'waiting_crew', at: at('08:30') }).ok).toBe(false);
    s.apply(changeStage(s.ctx(at('09:30')), s.get(id), { stage: 'waiting_crew' }));
    expect(currentStage(s.get(id))!.start).toBe(at('09:30'));
    expect(s.get(id).stages).toHaveLength(2);
  });
  it('release is refused while no stage runs', () => {
    const { s, id } = openStop();
    s.apply(endStage(s.ctx(at('09:00')), s.get(id)));
    const r = release(s.ctx(at('10:00')), s.get(id), { details: { system: 'Hydraulics', failureModes: [], repairSummary: 'x', findings: 'y' } as never });
    expect(r.ok).toBe(false);
  });
  it('a running stage loaded from the database has no end field at all, and still counts as running (live bug, 3 Dec 2026)', () => {
    const { s, id } = openStop();
    const loaded = { ...s.get(id), stages: s.get(id).stages.map((x) => { const { end: _e, ...rest } = x; return rest as typeof x; }) };
    expect(currentStage(loaded)?.stage).toBe(s.get(id).stages[0]!.stage);
    expect(boardPlace(loaded, undefined, false).sub).toBe(s.get(id).stages[0]!.stage);
    const r = changeStage(s.ctx(at('09:00')), loaded, { stage: 'in_repair' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      const stages = r.flags[0]!.stages;
      expect(stages).toHaveLength(2);
      expect(stages[0]!.end).toBe(at('09:00'));
      expect(stages.filter((x) => x.end == null)).toHaveLength(1);
    }
    expect(endStage(s.ctx(at('09:00')), loaded).ok).toBe(true);
  });
});
