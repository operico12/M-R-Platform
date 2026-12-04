// The realistic demo fleet (docs/synthetic-fleet.md): more machine types, models, places and bays, and a
// different number of failures each day. The default fleet is not changed.
import { describe, expect, it } from 'vitest';
import { REALISTIC_PLACE_DEFS, generateFleet } from '../src/synth/generate.js';

const END = '2026-12-01T20:00:00.000Z';
const big = generateFleet({ seed: 7, units: 110, days: 90, end: END, realistic: true });

describe('realistic synthetic fleet', () => {
  it('has the asked number of units over several machine types and models', () => {
    expect(big.assets).toHaveLength(110);
    expect(new Set(big.assets.map((a) => a.id)).size).toBe(110);
    expect(new Set(big.assets.map((a) => a.fleet)).size).toBeGreaterThanOrEqual(6);
    expect(new Set(big.assets.map((a) => a.model)).size).toBeGreaterThanOrEqual(10);
  });
  it('has more places and bays, with models that fit each shop', () => {
    expect(big.places).toHaveLength(REALISTIC_PLACE_DEFS.length);
    expect(new Set(big.places.map((p) => p.kind)).size).toBeGreaterThanOrEqual(8);
    expect(big.shopLines.length).toBeGreaterThan(18);
    expect(new Set(big.shopLines.map((l) => l.shop))).toEqual(new Set(['Truck shop', 'Heavy equipment shop']));
  });
  it('only ever puts a unit on a bay that fits its model, and every place named exists', () => {
    const lines = new Map(big.shopLines.map((l) => [l.id, l]));
    const model = new Map(big.assets.map((a) => [a.id, a.model]));
    const names = new Set(big.places.map((p) => p.name));
    for (const f of big.flags) for (const l of f.locations) {
      if (l.shopLineId) { const fits = lines.get(l.shopLineId)!.fits; expect(fits.length === 0 || fits.includes(model.get(f.unitId)!)).toBe(true); }
      if (l.fieldLocation) expect(names.has(l.fieldLocation)).toBe(true);
    }
  });
  it('has a different number of new unscheduled stops each day, with quiet and busy days', () => {
    const perDay = new Map<string, number>();
    for (const f of big.flags) if (f.type === 'unscheduled') { const d = f.start.slice(0, 10); perDay.set(d, (perDay.get(d) ?? 0) + 1); }
    const counts = [...perDay.values()];
    expect(new Set(counts).size).toBeGreaterThan(6);
    expect(Math.max(...counts)).toBeGreaterThan(2 * Math.min(...counts));
  });
  it('keeps the same fleet for the same seed, and leaves the default fleet alone', () => {
    expect(generateFleet({ seed: 7, units: 110, days: 90, end: END, realistic: true }).flags.length).toBe(big.flags.length);
    const d = generateFleet({ seed: 1, units: 40, days: 30, end: END });
    expect(new Set(d.assets.map((a) => a.fleet))).toEqual(new Set(['Haul trucks']));
    expect(d.places).toHaveLength(9);
  });
  it('no unit queues for weeks for a bay (a stop that finds none in time is skipped)', () => {
    for (const seed of [2, 11]) {
      const d = generateFleet({ seed, units: 110, days: 120, end: END, realistic: true });
      const end = Date.parse(END);
      for (const f of d.flags.filter((x) => x.state === 'open')) expect(end - Date.parse(f.start)).toBeLessThan(7 * 864e5);
    }
  }, 30_000);
});
