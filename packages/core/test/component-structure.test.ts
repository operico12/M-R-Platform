import { describe, expect, it } from 'vitest';
import { DEFAULT_STRUCTURE, MOBILE_EQUIPMENT_STRUCTURE, SYSTEMS, addMajor, addSystemCodes, defaultReasonCodes, importMajors, systemCodes, GENERIC_MODES, defaultMajorComponents, defaultMajorFor, majorNames, renameMajor, retireMajor } from '../src/index.js';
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

describe('mobile equipment list', () => {
  const total = Object.values(MOBILE_EQUIPMENT_STRUCTURE).reduce((t, v) => t + v.length, 0);

  it('has 21 systems and 161 major components, none repeated under a system', () => {
    expect(Object.keys(MOBILE_EQUIPMENT_STRUCTURE)).toHaveLength(21);
    expect(total).toBe(161);
    for (const v of Object.values(MOBILE_EQUIPMENT_STRUCTURE)) expect(new Set(v.map((x) => x.toLowerCase())).size).toBe(v.length);
  });

  it('adds what is missing, leaves matching names alone, and is repeatable', () => {
    const r = importMajors(ctx(), [], 's1', MOBILE_EQUIPMENT_STRUCTURE);
    expect(r.ok && r.records.length).toBe(total);
    if (!r.ok) return;
    expect(r.audit).toHaveLength(total);
    expect(majorNames(r.records, 'Engine')[0]).toBe('Cylinder block and liners');
    const again = importMajors(ctx(), r.records, 's1', MOBILE_EQUIPMENT_STRUCTURE);
    expect(again.ok && again.audit.length).toBe(0);
  });

  it('with replace retires the old ones with a reason and keeps them', () => {
    const r = importMajors(ctx(), base, 's1', MOBILE_EQUIPMENT_STRUCTURE, true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.records).toHaveLength(base.length + total);
    const old = r.records.filter((m) => base.some((b) => b.id === m.id));
    expect(old.every((m) => m.retiredAt && m.retiredReason)).toBe(true);
    expect(majorNames(r.records, 'Transmission')).toEqual([]);
    expect(importMajors(ctx('viewer'), base, 's1', MOBILE_EQUIPMENT_STRUCTURE).ok).toBe(false);
  });

  it('offers the structure systems for failure coding, with generic modes where there is no starter list', () => {
    const r = importMajors(ctx(), [], 's1', MOBILE_EQUIPMENT_STRUCTURE);
    if (!r.ok) throw new Error('import');
    const sc = systemCodes(r.records, SYSTEMS);
    expect(Object.keys(sc)).toHaveLength(21);
    expect(sc['Cooling system']!.modes).toEqual(GENERIC_MODES);
    expect(systemCodes([], SYSTEMS)).toBe(SYSTEMS);
  });

  it('gives each system an unscheduled reason code with a unique short code, and with replace retires the rest', () => {
    const r = addSystemCodes(ctx(), defaultReasonCodes(), Object.keys(MOBILE_EQUIPMENT_STRUCTURE), true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const active = r.records.filter((c) => !c.retiredAt && c.appliesTo === 'unscheduled');
    expect(active.map((c) => c.label).sort()).toEqual(Object.keys(MOBILE_EQUIPMENT_STRUCTURE).sort());
    expect(new Set(r.records.map((c) => c.code)).size).toBe(r.records.length);
    expect(r.records.every((c) => /^[A-Z0-9_]{1,16}$/.test(c.code))).toBe(true);
    expect(r.records.filter((c) => c.appliesTo === 'scheduled' && c.retiredAt)).toHaveLength(0);
    const again = addSystemCodes(ctx(), r.records, Object.keys(MOBILE_EQUIPMENT_STRUCTURE), true);
    expect(again.ok && again.audit.length).toBe(0);
  });
});
