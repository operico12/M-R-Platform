// Overall equipment effectiveness (docs/kpi-dictionary.md, KPI-047 to KPI-052). Pure functions; all ratios are 0 to 1.
// Hours come from the KPI engine (down flags and standby flags); production figures are inputs, never typed results.

const ratio = (a: number, b: number): number | null => (b > 0 && Number.isFinite(a) && Number.isFinite(b) ? a / b : null);

/** KPI-048. Uptime h = calendar h − (idle h + total downtime h), never below 0. */
export function uptimeHours(calendarHours: number, idleHours: number, downtimeHours: number): number {
  return Math.max(0, calendarHours - (idleHours + downtimeHours));
}

/** KPI-049. Uptime ÷ (calendar h − idle h). Empty when the whole period is idle. */
export function oeeAvailability(calendarHours: number, idleHours: number, downtimeHours: number): number | null {
  return ratio(uptimeHours(calendarHours, idleHours, downtimeHours), calendarHours - idleHours);
}

/** KPI-050. Actual rate ÷ best rate (same unit per hour). Empty when the best rate is 0 or missing. */
export function performanceEfficiency(actualRate: number, bestRate: number): number | null {
  if (actualRate < 0) return null;
  return ratio(actualRate, bestRate);
}

/** KPI-051. (Produced − defective) ÷ produced. Empty when nothing was produced or defective exceeds produced. */
export function qualityRate(produced: number, defective: number): number | null {
  if (defective < 0 || defective > produced) return null;
  return ratio(produced - defective, produced);
}

/** KPI-052. Availability × performance × quality. Empty unless all three exist. */
export function oee(availability: number | null, performance: number | null, quality: number | null): number | null {
  return availability === null || performance === null || quality === null ? null : availability * performance * quality;
}
