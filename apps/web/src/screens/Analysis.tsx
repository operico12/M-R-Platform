// Downtime analysis (MVP screen 3, plan 7.5 and 7.6): Pareto and trend for any
// slice of the data, every number drilling down to the events behind it.

import { EMPTY_FILTER, STAGE_LABELS, can, analyse, flagDownHours, filterFromQuery, filterToQuery, flagSystem, flagWhere, paretoOf, toCsv, weeklyTrend, type AnalyticsFilter, type ParetoKey, type Stage } from '@mr/core';
import { useMemo, useState } from 'react';
import { Bar, CartesianGrid, ComposedChart, LabelList, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FilterBar } from '../components/FilterBar';
import { ReliabilityViews, VIEWS as RELIAB_VIEWS, type View as ReliabView } from '../components/ReliabilityViews';
import { fmtHours, fmtNum, fmtPct, siteTime } from '../format';
import { newHref } from '../improve/describe';
import { useApp } from '../store';

const EVENTS_PER_PAGE = 25;
let keptTab: 'summary' | 'reliability' | 'events' = 'summary';
const GROUPS: Array<[ParetoKey, string]> = [['system', 'System'], ['component', 'Component'], ['failure_mode', 'Failure mode'], ['unit', 'Unit'], ['reason', 'Reason code']];

export function Analysis({ query }: { query: string }) {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const filter = useMemo(() => filterFromQuery(query), [query]);
  const setFilter = (f: AnalyticsFilter) => {
    const q = filterToQuery(f);
    window.location.hash = `#/analysis${q ? `?${q}` : ''}`;
  };
  const [by, setBy] = useState<ParetoKey>('system');
  const [tab, setTabState] = useState(keptTab);
  const setTab = (t: typeof keptTab) => { keptTab = t; setTabState(t); };
  const [chart, setChart] = useState<ReliabView>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const unitName = (id: string) => app.ds.assets.find((a) => a.id === id)?.unitNumber ?? id;
  const lineName = (id?: string) => { const l = app.ds.shopLines.find((x) => x.id === id); return l ? l.name ?? `Line ${l.number}` : ''; };

  const a = useMemo(
    () => analyse({ assets: app.ds.assets, flags: app.flags, smu: app.ds.smu, lifecycle: app.ds.lifecycle, rules: app.rules, now: app.now, calendar: app.ds.calendar, timeZone: tz }, filter),
    [app.ds, app.flags, app.rules, app.now, filter],
  );
  const pareto = useMemo(() => paretoOf(a, by, unitName).slice(0, 15), [a, by]);
  const trend = useMemo(() => weeklyTrend(a, tz), [a]);
  // Plan 7.7: actions raised on this same slice (any date range) are marked on the weekly chart
  // in the week they started and the week they were done.
  const sliceKey = filterToQuery({ ...filter, range: EMPTY_FILTER.range });
  const sliceActions = app.actions.filter((x) => x.source.query !== undefined && x.status !== 'cancelled' && filterToQuery({ ...filterFromQuery(x.source.query), range: EMPTY_FILTER.range }) === sliceKey && (sliceKey !== '' || x.source.kind === 'analysis'));
  const weekOf = (iso: string) => (Date.parse(iso) < Date.parse(a.period.to) ? [...trend].reverse().find((t) => Date.parse(t.from) <= Date.parse(iso))?.week : undefined);
  const markers = [...new Map(sliceActions.flatMap((x) => {
    const out: Array<{ week: string; kind: 'started' | 'done' }> = [];
    const st = weekOf(x.startedAt ?? x.createdAt);
    if (st) out.push({ week: st, kind: 'started' });
    const dn = x.doneAt ? weekOf(x.doneAt) : undefined;
    if (dn) out.push({ week: dn, kind: 'done' });
    return out;
  }).map((m) => [`${m.week}|${m.kind}`, m])).values()];
  const stages = (Object.keys(a.stageHours) as Stage[]).map((s) => ({ stage: STAGE_LABELS[s], hours: Math.round(a.stageHours[s]) })).filter((x) => x.hours > 0);
  const rows = [...a.events].sort((x, y) => y.hours - x.hours);

  // Drill in: clicking a bar narrows the filter to it.
  const drill = (key: string) => {
    if (by === 'system') setFilter({ ...filter, systems: [key], systemsExclude: false });
    else if (by === 'unit') { const u = app.ds.assets.find((x) => x.unitNumber === key); if (u) setFilter({ ...filter, units: [u.id] }); }
    else if (by === 'component') setFilter({ ...filter, components: [key] });
  };

  const exportRows = () => {
    const head = ['Unit', 'Start (site time)', 'End (site time)', 'Type', 'System', 'Component', 'Failure mode', 'Field or shop', 'Shop line', 'Detected by', 'Counts as failure', 'Down h in period', 'Work orders'];
    const body = rows.flatMap(({ event, flags }) => flags.map((f) => [
      unitName(f.unitId), siteTime(f.start, tz, true), f.end ? siteTime(f.end, tz, true) : 'open', f.type, flagSystem(f), f.release?.component ?? '', f.release?.failureModes?.join('; ') ?? '',
      flagWhere(f), lineName(f.locations.find((l) => l.shopLineId)?.shopLineId), f.release?.detectionMethod ?? '', event.isFailure ? 'yes' : 'no',
      flagDownHours(f, a.period, app.now).toFixed(2), f.workOrders.join('; '),
    ]));
    const url = URL.createObjectURL(new Blob([toCsv([head, ...body])], { type: 'text/csv' }));
    const el = document.createElement('a');
    el.href = url;
    el.download = 'downtime-events.csv';
    el.click();
    URL.revokeObjectURL(url);
  };

  const lc = q.trim().toLowerCase();
  const shown = lc ? rows.filter(({ event, flags }) => [unitName(event.unitId), ...flags.flatMap((f) => [flagSystem(f), f.release?.component ?? '', f.release?.failureModes?.join(' ') ?? '', f.workOrders.join(' ')])].join(' ').toLowerCase().includes(lc)) : rows;
  const pages = Math.max(1, Math.ceil(shown.length / EVENTS_PER_PAGE));
  const pg = Math.min(page, pages - 1);
  const actionBtn = { display: 'inline-flex', alignItems: 'center', textDecoration: 'none' } as const;
  const topN = pareto.slice(0, 10);
  const paretoData = topN.map((r) => ({ key: r.key, hours: Math.round(r.hours), cumulative: Math.round(r.cumulative * 100), label: `${Math.round(r.hours).toLocaleString()} h · ${Math.round(r.share * 100)}%` }));
  const narrow = typeof window !== 'undefined' && window.innerWidth < 600;
  const drillable = by === 'system' || by === 'unit' || by === 'component';

  return (
    <div className="stack">
      <div className="page-head" style={{ justifyContent: 'space-between' }}>
        <div>
          <h2>Downtime analysis</h2>
          <span className="muted small">{siteTime(a.period.from, tz, true)} – {siteTime(a.period.to, tz, true)} · {a.assets.length} units · {tz}</span>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => void navigator.clipboard?.writeText(window.location.href)} title="Copy a link to this view">Copy link</button>
          {can(app.actor, 'create_actions') && <a className="btn" style={actionBtn} href={newHref('actions', { kind: 'analysis', query: filterToQuery(filter) })}>Raise action</a>}
          {can(app.actor, 'run_rcas') && <a className="btn" style={actionBtn} href={newHref('rca', { kind: 'analysis', query: filterToQuery(filter) })}>Start RCA</a>}
          {can(app.actor, 'run_projects') && <a className="btn" style={actionBtn} href={newHref('projects', { kind: 'analysis', query: filterToQuery(filter) })}>Start project</a>}
        </div>
      </div>

      <FilterBar ds={app.ds} value={filter} onChange={setFilter} matched={`${a.events.length} events matched`} primary={['fleets', 'models', 'units', 'types', 'systems', 'components']}
        afterDates={tab === 'reliability' ? (
          <label className="small" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            <span className="sr-only">Chart</span>
            <select className="range-select" aria-label="Chart" value={chart} onChange={(e) => setChart(e.target.value as ReliabView)}>{RELIAB_VIEWS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
        ) : undefined} />

      <div className="grid kpis">
        <Tile label="Physical availability" v={fmtPct(a.kpis.pa)} sub="Selected units and dates" />
        <Tile label="Utilisation" v={fmtPct(a.kpis.utilisation)} sub="Selected units and dates" />
        <Tile label="MTBF" v={a.kpis.mtbf == null ? '—' : `${fmtNum(a.kpis.mtbf, 0)} h`} sub={`Operating h per failure · ${a.kpis.failures} failures`} />
        <Tile label="Matching downtime" v={`${Math.round(a.downHours).toLocaleString()} h`} sub={`${a.events.length} events match the filters`} />
        <Tile label="Matching failures" v={String(a.failures)} sub={a.failures ? `${fmtHours(a.downHours / a.failures)} down per failure` : '—'} />
      </div>
      <p className="small muted" style={{ margin: 0 }}>PA, utilisation and MTBF follow the unit and date filters. The other filters choose which downtime is analysed below.</p>

      <div className="chips" role="tablist" aria-label="Analysis sections">
        {([['summary', 'Summary'], ['reliability', 'Reliability'], ['events', `Events (${rows.length})`]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className="chip" aria-pressed={tab === k} style={{ minHeight: 40 }} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === 'summary' && (
        <>
          <div className="an-grid">
            <section className="card">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <h3 style={{ margin: 0 }}>Pareto: top {topN.length}</h3>
                <label className="small">Group by{' '}
                  <select value={by} onChange={(e) => setBy(e.target.value as ParetoKey)}>{GROUPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                </label>
              </div>
              {topN.length === 0 ? <p className="muted">No downtime matches these filters.</p> : (
                <div style={{ height: Math.max(220, topN.length * 34 + 30) }}>
                  <ResponsiveContainer>
                    <ComposedChart layout="vertical" data={paretoData} margin={{ top: 4, right: narrow ? 8 : 130, bottom: 0, left: 8 }}>
                      <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" unit=" h" tick={{ fontSize: 12, fill: 'var(--text-2)' }} />
                      <YAxis type="category" dataKey="key" width={120} interval={0} tick={{ fontSize: 12, fill: 'var(--text)' }} />
                      <Tooltip formatter={(v: number, n: string) => [n === 'Down h' ? `${v.toLocaleString()} h` : `${v}%`, n]} />
                      <Bar dataKey="hours" name="Down h" fill="var(--down)" isAnimationActive={false} cursor={drillable ? 'pointer' : undefined} onClick={(d: { key?: string }) => d.key && drill(d.key)}>
                        {!narrow && <LabelList dataKey="label" position="right" style={{ fontSize: 11, fill: 'var(--text-2)' }} />}
                      </Bar>
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
              <p className="small muted">Share of matching downtime beside each bar.{drillable ? ' Click a bar to filter to it.' : ''} Drill by system, component and major component in Reliability › Pareto levels.</p>
            </section>

            <section className="card">
              <h3 style={{ margin: 0 }}>Where the time goes</h3>
              <div style={{ height: 300 }}>
                <ResponsiveContainer>
                  <ComposedChart layout="vertical" data={stages} margin={{ top: 4, right: 16, bottom: 0, left: 8 }}>
                    <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" horizontal={false} />
                    <XAxis type="number" unit=" h" tick={{ fontSize: 12, fill: 'var(--text-2)' }} />
                    <YAxis type="category" dataKey="stage" width={110} interval={0} tick={{ fontSize: 12, fill: 'var(--text)' }} />
                    <Tooltip />
                    <Bar dataKey="hours" name="Hours" fill="var(--brand)" isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <p className="small muted">In repair is wrench time; every other stage is waiting.</p>
            </section>
          </div>

          <section className="card">
            <h3 style={{ margin: 0 }}>By week</h3>
            <div style={{ height: 260 }}>
              <ResponsiveContainer>
                <ComposedChart data={trend.map((w) => ({ ...w, hours: Math.round(w.hours) }))} margin={{ top: 8, right: 0, bottom: 0, left: -10 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis dataKey="week" tick={{ fontSize: 12, fill: 'var(--text-2)' }} />
                  <YAxis yAxisId="h" unit=" h" tick={{ fontSize: 12, fill: 'var(--text-2)' }} />
                  <YAxis yAxisId="n" orientation="right" allowDecimals={false} tick={{ fontSize: 12, fill: 'var(--text-2)' }} />
                  <Tooltip />
                  <Bar yAxisId="h" dataKey="hours" name="Down h" fill="var(--brand)" isAnimationActive={false} />
                  <Line yAxisId="n" dataKey="failures" name="Failures" stroke="var(--down)" strokeWidth={2} dot isAnimationActive={false} />
                  {markers.map((m) => <ReferenceLine key={`${m.week}|${m.kind}`} yAxisId="h" x={m.week} stroke={m.kind === 'done' ? 'var(--run)' : 'var(--text-2)'} strokeWidth={2} strokeDasharray="4 3" label={{ value: m.kind === 'done' ? 'Action done' : 'Action started', position: m.kind === 'done' ? 'insideTopLeft' : 'insideBottomLeft', fill: m.kind === 'done' ? 'var(--run)' : 'var(--text-2)', fontSize: 11 }} />)}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <p className="small muted">Weeks start Monday 00:00 site time. Events count in the week they start. Bars are down hours, the line is failures.{markers.length ? ' Dashed lines mark the weeks an action on this slice started (grey) and was done (green).' : ''}</p>
            {sliceActions.length > 0 && (
              <p className="small">Actions on this slice: {sliceActions.map((x, i) => <span key={x.id}>{i ? ', ' : ''}<a href={`#/actions/${x.id}`}>{x.title}</a></span>)}</p>
            )}
          </section>
        </>
      )}

      {tab === 'reliability' && (
        <ReliabilityViews a={a} view={chart} onView={setChart} onUnit={(id) => setFilter({ ...filter, units: [id] })} onSystem={(sys) => setFilter({ ...filter, systems: [sys], systemsExclude: false })} onCell={(id, sys) => setFilter({ ...filter, units: [id], systems: [sys], systemsExclude: false })} />
      )}

      {tab === 'events' && (
        <section>
          <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            <input type="search" value={q} placeholder="Search unit, system, component, work order…" aria-label="Search events" style={{ minHeight: 40, minWidth: 280, padding: '0 10px', border: '1px solid var(--border)', borderRadius: 6, background: 'var(--surface)' }}
              onChange={(e) => { setQ(e.target.value); setPage(0); }} />
            <button className="btn" onClick={exportRows} disabled={!rows.length}>Export all {rows.length} to CSV</button>
          </div>
          <div className="table-wrap">
            <table className="an-events">
              <thead><tr><th>Unit</th><th>Start</th><th>Type</th><th>System · component · mode</th><th>Where</th><th className="num">Down</th><th>Failure</th><th>Work order</th></tr></thead>
              <tbody>
                {shown.slice(pg * EVENTS_PER_PAGE, (pg + 1) * EVENTS_PER_PAGE).map(({ event, flags, hours }) => {
                  const f = flags[0]!;
                  return (
                    <tr key={event.id} className="clickable" onClick={() => { window.location.hash = `#/event/${f.id}`; }}>
                      <td><a href={`#/unit/${event.unitId}`} onClick={(e) => e.stopPropagation()}>{unitName(event.unitId)}</a></td>
                      <td className="nowrap">{siteTime(event.start, tz, true)}</td>
                      <td className="nowrap">{flags.map((x, i) => <span key={x.id}>{i > 0 ? ' → ' : ''}{x.type === 'scheduled' ? <span className="status sched">▲ Scheduled</span> : <span className="status down">■ Unscheduled</span>}</span>)}</td>
                      <td>{flagSystem(f)}{f.release?.component ? ` · ${f.release.component}` : ''}{f.release?.failureModes?.length ? ` · ${f.release.failureModes.join(', ')}` : ''}</td>
                      <td className="nowrap">{flagWhere(f) === 'field' ? 'Field' : lineName(f.locations.find((l) => l.shopLineId)?.shopLineId) || 'Shop'}</td>
                      <td className="num nowrap">{fmtHours(hours)}</td>
                      <td>{event.isFailure ? 'Yes' : event.isMinorStop ? 'Minor stop' : 'No'}</td>
                      <td className="nowrap">{flags.flatMap((x) => x.workOrders).join(', ')}</td>
                    </tr>
                  );
                })}
                {!shown.length && <tr><td colSpan={8} className="muted">No events match.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
            <span className="small muted">Longest first. {shown.length ? `${pg * EVENTS_PER_PAGE + 1}–${Math.min(shown.length, (pg + 1) * EVENTS_PER_PAGE)} of ${shown.length}.` : ''} Click a row to open the event.</span>
            <span className="row" style={{ gap: 8 }}>
              <button className="btn" disabled={pg === 0} onClick={() => setPage(pg - 1)}>Previous</button>
              <span className="small">Page {pg + 1} of {pages}</span>
              <button className="btn" disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>Next</button>
            </span>
          </div>
        </section>
      )}
    </div>
  );
}

function Tile({ label, v, sub }: { label: string; v: string; sub: string }) {
  return (
    <div className="card kpi">
      <div className="label">{label}</div>
      <div className="value">{v}</div>
      <div className="sub">{sub}</div>
    </div>
  );
}
