// Shared filter bar (plan 7.5, basic set for phase 1a). The filter lives in the
// page link, so a view can be bookmarked or sent to someone.

import { EMPTY_FILTER, SYSTEMS, type AnalyticsFilter, type Dataset, type RangePreset } from '@mr/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';

export type ListKey = 'fleets' | 'models' | 'units' | 'types' | 'systems' | 'majors' | 'components' | 'modes' | 'where' | 'lines' | 'detection' | 'shifts' | 'crews' | 'weekdays';

export interface Option { value: string; label: string }

export function filterOptions(ds: Dataset, value?: AnalyticsFilter): Record<ListKey, { title: string; options: Option[] }> {
  const uniq = (xs: Array<string | undefined>) => [...new Set(xs.filter((x): x is string => !!x))].sort();
  const systems = uniq([...Object.keys(SYSTEMS), ...ds.flags.map((f) => f.release?.system ?? f.system)]);
  return {
    fleets: { title: 'Equipment type', options: uniq(ds.assets.map((a) => a.fleet)).map((v) => ({ value: v, label: v })) },
    models: { title: 'Model', options: uniq(ds.assets.map((a) => a.model)).map((v) => ({ value: v, label: v })) },
    units: { title: 'Unit', options: [...ds.assets].sort((a, b) => a.unitNumber.localeCompare(b.unitNumber)).map((a) => ({ value: a.id, label: a.unitNumber })) },
    types: { title: 'Type', options: [{ value: 'unscheduled', label: 'Unscheduled' }, { value: 'scheduled', label: 'Scheduled' }] },
    systems: { title: 'System', options: systems.map((v) => ({ value: v, label: v })) },
    // Major components: the Admin's list plus any already recorded, and only those under the chosen systems.
    majors: {
      title: 'Major component',
      options: uniq([
        ...ds.majorComponents.filter((m) => !m.retiredAt && (!value?.systems.length || value.systems.includes(m.system) !== value.systemsExclude)).map((m) => m.name),
        ...ds.flags.filter((f) => !value?.systems.length || value.systems.includes(f.release?.system ?? f.system ?? '') !== value.systemsExclude).map((f) => f.release?.majorComponent),
      ]).map((v) => ({ value: v, label: v })),
    },
    components: { title: 'Component', options: uniq(ds.flags.map((f) => f.release?.component)).map((v) => ({ value: v, label: v })) },
    modes: { title: 'Failure mode', options: uniq(ds.flags.map((f) => f.release?.failureModes?.[0])).map((v) => ({ value: v, label: v })) },
    where: { title: 'Field or shop', options: [{ value: 'field', label: 'Fixed in the field' }, { value: 'shop', label: 'Went to the shop' }] },
    lines: { title: 'Shop line', options: ds.shopLines.map((l) => ({ value: l.id, label: l.name ?? `Line ${l.number}` })) },
    detection: { title: 'Detected by', options: ['operator', 'pm', 'inspection', 'condition_monitoring', 'alarm', 'other'].map((v) => ({ value: v, label: v === 'pm' ? 'PM' : v.replace('_', ' ').replace(/^./, (c) => c.toUpperCase()) })) },
    shifts: { title: 'Shift', options: ds.calendar.shifts.map((s) => ({ value: s.name, label: `${s.name[0]!.toUpperCase()}${s.name.slice(1)} (from ${s.startLocal})` })) },
    crews: { title: 'Crew', options: uniq((ds.calendar.rotation?.pattern ?? []).flatMap((d) => Object.values(d))).map((v) => ({ value: v, label: `Crew ${v}` })) },
    weekdays: { title: 'Day of week', options: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((l, i) => ({ value: String(i + 1), label: l })) },
  };
}

const PRESETS: Array<[RangePreset, string]> = [['7d', '7 days'], ['28d', '28 days'], ['90d', '90 days']];

export function FilterBar({ ds, value, onChange, matched, extra, afterDates, primary }: { ds: Dataset; value: AnalyticsFilter; onChange: (f: AnalyticsFilter) => void; matched: ReactNode; extra?: ReactNode; /** Sits right after the date range. */ afterDates?: ReactNode; primary?: ListKey[] }) {
  const opts = filterOptions(ds, value);
  // With `primary`, the other lists sit under "More filters" (open while any of them is in use).
  const allKeys = Object.keys(opts) as ListKey[];
  const rest = primary ? allKeys.filter((k) => !primary.includes(k)) : [];
  const restActive = rest.reduce((n, k) => n + (value[k] as string[]).length, 0) + (primary && value.failuresOnly ? 1 : 0);
  const [more, setMore] = useState(false);
  // One list open at a time; a click elsewhere closes it.
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => bar.current?.querySelectorAll('details[open]').forEach((d) => { if (!d.contains(e.target as Node)) d.removeAttribute('open'); });
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);
  const set = (patch: Partial<AnalyticsFilter>) => onChange({ ...value, ...patch });
  const toggle = (k: ListKey, v: string) => {
    const cur = value[k] as string[];
    set({ [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] } as Partial<AnalyticsFilter>);
  };
  const custom = !('preset' in value.range);
  const range = value.range;
  const label = (k: ListKey, v: string) => opts[k].options.find((o) => o.value === v)?.label ?? v;

  const chips: Array<{ text: string; clear: () => void }> = [];
  for (const k of Object.keys(opts) as ListKey[]) {
    for (const v of value[k] as string[]) {
      const not = k === 'systems' && value.systemsExclude ? 'not ' : '';
      chips.push({ text: `${opts[k].title}: ${not}${label(k, v)}`, clear: () => toggle(k, v) });
    }
  }
  if (value.failuresOnly) chips.push({ text: 'Failures only', clear: () => set({ failuresOnly: false }) });

  const list = (k: ListKey) => {
    const n = (value[k] as string[]).length;
    return (
      <details key={k}>
        <summary className={n ? 'on' : ''}>{opts[k].title}{n ? ` (${n})` : ''} ▾</summary>
        <div className="pop">
          {k === 'systems' && (
            <label style={{ borderBottom: '1px solid var(--border)', marginBottom: 4 }}>
              <input type="checkbox" checked={value.systemsExclude} onChange={(e) => set({ systemsExclude: e.target.checked })} /> Everything except the ticked
            </label>
          )}
          {opts[k].options.map((o) => (
            <label key={o.value}><input type="checkbox" checked={(value[k] as string[]).includes(o.value)} onChange={() => toggle(k, o.value)} /> {o.label}</label>
          ))}
        </div>
      </details>
    );
  };

  return (
    <section className="card" aria-label="Filters">
      <div className="filterbar" ref={bar}>
        <label className="small" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <span className="sr-only">Date range</span>
          <select className="range-select" aria-label="Date range" value={custom ? 'custom' : (range as { preset: RangePreset }).preset}
            onChange={(e) => {
              const v = e.target.value;
              if (v === 'custom') { if (!custom) set({ range: { from: isoDay(ds.site.timeZone, -28), to: isoDay(ds.site.timeZone, 0) } }); }
              else set({ range: { preset: v as RangePreset } });
            }}>
            {PRESETS.map(([p, l]) => <option key={p} value={p}>Last {l}</option>)}
            <option value="custom">Choose dates…</option>
          </select>
        </label>
        {'from' in range && (
          <>
            <input type="date" aria-label="From" value={range.from} max={range.to} onChange={(e) => e.target.value && set({ range: { from: e.target.value, to: range.to } })} />
            <span className="small muted">to</span>
            <input type="date" aria-label="To" value={range.to} min={range.from} onChange={(e) => e.target.value && set({ range: { from: range.from, to: e.target.value } })} />
          </>
        )}
        {afterDates}
        {(primary ?? allKeys).map((k) => list(k))}
        {primary && <button className="chip" style={{ minHeight: 40 }} aria-expanded={more || restActive > 0} aria-pressed={restActive > 0} onClick={() => setMore(!more)}>{more || restActive > 0 ? 'Fewer filters' : 'More filters'}{restActive ? ` (${restActive})` : ''}</button>}
        {!primary && (
        <label className="small" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <input type="checkbox" checked={value.failuresOnly} onChange={(e) => set({ failuresOnly: e.target.checked })} /> Failures only
        </label>)}
        {extra}
      </div>
      {primary && (more || restActive > 0) && (
        <div className="filterbar" style={{ marginTop: 'var(--s2)' }}>
          {rest.map((k) => list(k))}
          <label className="small" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={value.failuresOnly} onChange={(e) => set({ failuresOnly: e.target.checked })} /> Failures only
          </label>
        </div>
      )}
      <div className="active-chips">
        <strong className="small">{matched}</strong>
        {chips.map((c) => <button key={c.text} onClick={c.clear} aria-label={`Remove filter ${c.text}`}>{c.text} ✕</button>)}
        {chips.length > 0 && <button onClick={() => onChange({ ...structuredClone(EMPTY_FILTER), range: value.range })}>Clear all</button>}
      </div>
    </section>
  );
}


/** A date in the site time zone, never the browser's (CLAUDE.md rule 7). */
function isoDay(timeZone: string, offsetDays: number): string {
  return new Date(Date.now() + offsetDays * 864e5).toLocaleDateString('en-CA', { timeZone });
}
