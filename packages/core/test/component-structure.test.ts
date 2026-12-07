import { describe, expect, it } from 'vitest';
import { DEFAULT_STRUCTURE, SYSTEMS, addMajor, defaultMajorComponents, defaultMajorFor, majorNames, renameMajor, retireMajor } from '../src/index.js';
import type { ConsoleContext } from '../src/console.js';

let n = 0;
const ctx = (role: 'admin' | 'viewer' = 'admin'): ConsoleContext => ({
  actor: { userId: 'u1', name: 'A', role, scope: [] } as never, now: '2026-12-07T12:00:00Z', newId: () => `id-${++n}`, timeZone: 'America/Vancouver',
  calendar: { shifts: [], rotation: [] } as never,
});
const base = defaultMajorComponents('s1', (i) => `m-${i}`);

describe('component structure', () => {
  it('gives every demo component a major component under its own system', () => {
    for (const [sys, d] of Object.entries(SYSTEMS)) for (const c of d.components) expect(defaultMajorFor(sys, c), `${sys} / ${c}`).toBeTruthy();
    expect(Object.keys(DEFAULT_STRUCTURE).sort()).toEqual(Object.keys(SYSTEMS).sort());
  });

  it('lists the names for a system in order, and none for an unknown system', () => {
    expect(majorNames(base, 'Engine')).toEqual(['Air system', 'Fuel system']);
    expect(majorNames(base, 'Nope')).toEqual([]);
    expect(majorNames(base, undefined)).toEqual([]);
  });

  it('lets only the Admin add, refuses a duplicate, and puts the new one last', () => {
    expect(addMajor(ctx('viewer'), base, 's1', 'Engine', 'Lube system').ok).toBe(false);
    expect(addMajor(ctx(), base, 's1', 'Engine', ' fuel system ').ok).toBe(false);
    const r = addMajor(ctx(), base, 's1', 'Engine', 'Lube system');
    expect(r.ok).toBe(true);
    if (r.ok) expect(majorNames(r.records, 'Engine')).toEqual(['Air system', 'Fuel system', 'Lube system']);
  });

  it('renames with a reason and retires without deleting', () => {
    const id = base.find((m) => m.name === 'Air system')!.id;
    expect(renameMajor(ctx(), base, id, 'Intake', '').ok).toBe(false);
    const rn = renameMajor(ctx(), base, id, 'Intake', 'Site naming');
    expect(rn.ok && majorNames(rn.records, 'Engine')).toEqual(['Intake', 'Fuel system']);
    const rt = retireMajor(ctx(), base, id, 'Merged');
    expect(rt.ok).toBe(true);
    if (rt.ok) {
      expect(rt.records.length).toBe(base.length);
      expect(majorNames(rt.records, 'Engine')).toEqual(['Fuel system']);
      expect(rt.audit[0]?.entity).toBe('major_component');
    }
    expect(retireMajor(ctx(), base, id, '').ok).toBe(false);
  });
});
