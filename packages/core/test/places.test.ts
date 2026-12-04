// Places: the managed list of field locations (docs/places.md).
import { describe, expect, it } from 'vitest';
import type { ConsoleContext } from '../src/console.js';
import { moveLocation } from '../src/flags.js';
import { activePlaces, addPlace, editPlace, placeHistory, placesByArea, retirePlace, unitsAt, type Place } from '../src/places.js';
import type { Role } from '../src/types.js';
import { L, Store, TZ, cal, actor, fixtureFlag, truck } from './helpers.js';

const NOW = '2026-11-10T20:00:00.000Z';
let n = 0;
const ctx = (role: Role): ConsoleContext => ({ actor: actor(role), now: NOW, newId: () => `p${++n}`, timeZone: TZ, calendar: cal });
const field = (id: string, unit: string, type: 'scheduled' | 'unscheduled', place: string, open = true) => fixtureFlag({
  id, unitId: unit, type, start: L('2026-11-10 08:00'), end: open ? null : L('2026-11-10 12:00'), state: open ? 'open' : 'released',
  locations: [{ kind: 'field', fieldLocation: place, start: L('2026-11-10 08:00'), end: open ? null : L('2026-11-10 12:00'), setBy: 'x', enteredAt: L('2026-11-10 08:00') }],
});
const base: Place[] = [
  { id: 'a', siteId: 's1', name: 'Pit 2 north ramp', kind: 'ramp', area: 'North pit' },
  { id: 'b', siteId: 's1', name: 'Pit 1 north', kind: 'pit', area: 'North pit' },
  { id: 'c', siteId: 's1', name: 'Fuel bay', kind: 'fuel' },
  { id: 'd', siteId: 's1', name: 'Old dump', kind: 'dump', area: 'Dumps', retiredAt: NOW, retiredReason: 'Closed' },
];

describe('adding and changing places', () => {
  it('only the superintendent and the Admin change places', () => {
    const input = { name: 'Bench 1450', kind: 'bench' as const, area: 'North pit' };
    for (const role of ['technician', 'supervisor', 'reliability_engineer'] as Role[]) expect(addPlace(ctx(role), base, 's1', input).ok).toBe(false);
    const r = addPlace(ctx('superintendent'), base, 's1', { ...input, description: ' Upper bench ' });
    expect(r.ok && r.records.at(-1)).toMatchObject({ name: 'Bench 1450', kind: 'bench', area: 'North pit', description: 'Upper bench' });
    expect(r.ok && r.audit[0]).toMatchObject({ action: 'add_place', entity: 'place' });
    expect(addPlace(ctx('admin'), base, 's1', input).ok).toBe(true);
  });
  it('needs a name, a kind and a name no other open place has; a retired place name can be reused', () => {
    expect(addPlace(ctx('admin'), base, 's1', { name: ' ', kind: 'pit' }).ok).toBe(false);
    const dup = addPlace(ctx('admin'), base, 's1', { name: 'fuel BAY', kind: 'fuel' });
    expect(dup.ok || dup.errors).toEqual(['There is already a place called fuel BAY.']);
    expect(addPlace(ctx('admin'), base, 's1', { name: 'Old dump', kind: 'dump' }).ok).toBe(true);
  });
  it('renames with a warning that past stops keep the old name', () => {
    const r = editPlace(ctx('admin'), base, 'c', { name: 'Fuel island', kind: 'fuel' }, 'New name on the signs');
    expect(r.ok && r.warnings).toEqual(['Stops already recorded here keep the old name.']);
    expect(r.ok && r.records.find((p) => p.id === 'c')).toMatchObject({ name: 'Fuel island' });
    expect(editPlace(ctx('admin'), base, 'd', { name: 'x', kind: 'dump' }).ok).toBe(false); // retired
  });
  it('retires with a reason, never a place with a unit at it, and keeps it for history', () => {
    const at = field('f1', 'HT1', 'scheduled', 'Fuel bay');
    expect(retirePlace(ctx('admin'), base, [at], 'c', 'Closed').ok).toBe(false);
    expect(retirePlace(ctx('admin'), base, [], 'c', ' ').ok).toBe(false);
    const r = retirePlace(ctx('superintendent'), base, [], 'c', 'Bay removed');
    expect(r.ok && r.records).toHaveLength(base.length);
    expect(r.ok && activePlaces(r.records).map((p) => p.id)).toEqual(['a', 'b']);
  });
});

describe('seeing where units are', () => {
  const flags = [field('f1', 'HT1', 'scheduled', 'Fuel bay'), field('f2', 'HT2', 'unscheduled', 'pit 1 north'), field('f3', 'HT3', 'unscheduled', 'Fuel bay', false)];
  it('lists units at a place now, scheduled and unscheduled, ignoring case and released stops', () => {
    expect(unitsAt('Fuel bay', flags).map((f) => f.unitId)).toEqual(['HT1']);
    expect(unitsAt('Pit 1 North', flags).map((f) => f.unitId)).toEqual(['HT2']);
  });
  it('counts the stops that were ever at a place', () => {
    expect(placeHistory('Fuel bay', flags)).toEqual({ stops: 2, lastUsed: L('2026-11-10 12:00') });
    expect(placeHistory('Bench 1', flags)).toEqual({ stops: 0 });
  });
  it('groups open places by area, A to Z, places with no area last', () => {
    expect(placesByArea(base).map((g) => [g.area, g.places.map((p) => p.name)])).toEqual([
      ['North pit', ['Pit 1 north', 'Pit 2 north ramp']],
      ['Other places', ['Fuel bay']],
    ]);
  });
  it('a scheduled unit can be moved to another place like an unscheduled one', () => {
    const f = field('f9', 'HT9', 'scheduled', 'Fuel bay');
    const st = new Store(truck('HT9'));
    st.flags = [f];
    const r = moveLocation(st.ctx(NOW), f, { kind: 'field', fieldLocation: 'Pit 1 north' });
    expect(r.ok).toBe(true);
    expect(r.ok && r.flags[0]!.locations.map((l) => l.fieldLocation)).toEqual(['Fuel bay', 'Pit 1 north']);
  });
  it('a unit cannot be moved to the place it is already at', () => {
    const f = field('f8', 'HT8', 'scheduled', 'Fuel bay');
    const st = new Store(truck('HT8'));
    st.flags = [f];
    const r = moveLocation(st.ctx(NOW), f, { kind: 'field', fieldLocation: 'fuel bay' });
    expect(r.ok || r.errors).toEqual(['The unit is already at that place.']);
  });
});
