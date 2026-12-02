import { describe, expect, it } from 'vitest';
import { oee, oeeAvailability, performanceEfficiency, qualityRate, uptimeHours } from '../src/oee.js';

const r = (x: number | null, d = 3) => (x === null ? null : Number(x.toFixed(d)));

describe('OEE (KPI-047 to KPI-052), worked example', () => {
  it('uptime and availability: 168 h, 24 h down, 12 h idle', () => {
    expect(uptimeHours(168, 12, 24)).toBe(132);
    expect(r(oeeAvailability(168, 12, 24))).toBe(0.846);
  });
  it('performance 320 of 400 t/h, quality 9,500 with 475 defective, OEE 64.3%', () => {
    expect(performanceEfficiency(320, 400)).toBe(0.8);
    expect(qualityRate(9500, 475)).toBe(0.95);
    expect(r(oee(oeeAvailability(168, 12, 24), 0.8, 0.95), 3)).toBe(0.643);
  });
});

describe('OEE edge cases', () => {
  it('uptime never goes below 0', () => expect(uptimeHours(10, 8, 8)).toBe(0));
  it('availability is empty when everything is idle', () => expect(oeeAvailability(100, 100, 0)).toBeNull());
  it('availability is 100% with no downtime, whatever the idle time', () => expect(oeeAvailability(100, 30, 0)).toBe(1));
  it('performance is empty without a best rate', () => {
    expect(performanceEfficiency(300, 0)).toBeNull();
    expect(performanceEfficiency(-1, 400)).toBeNull();
  });
  it('quality is empty with nothing produced or more defective than produced', () => {
    expect(qualityRate(0, 0)).toBeNull();
    expect(qualityRate(10, 11)).toBeNull();
    expect(qualityRate(10, 10)).toBe(0);
  });
  it('OEE is empty unless all three exist', () => {
    expect(oee(0.9, null, 0.9)).toBeNull();
    expect(oee(null, 0.9, 0.9)).toBeNull();
  });
});
