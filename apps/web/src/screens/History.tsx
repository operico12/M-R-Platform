// Asset history (docs/asset-history.md): every place a unit sat during a stop, fleet-wide.
// Search, date range, sortable columns, paging and CSV export. The rows come from core; nothing is changed here.

import { EVENT_KIND_LABELS, PAGE_SIZES, eventHistoryCsv, eventHistoryRows, fmtHrs, historyCsv, historyRows, pageOf, searchEventRows, searchRows, siteDay, sortEventRows, sortRows, type HistoryEventKind, type EventSortKey, type HistorySortKey, type SortDir } from '@mr/core';
import { useEffect, useMemo, useState } from 'react';
import { PillPick } from '../components/PillPick';
import { fmtHours, fromLocalInput, siteTime, toLocalInput } from '../format';
import { useApp } from '../store';

const DAY = 864e5;

const COLUMNS: { key: HistorySortKey; label: string; num?: boolean }[] = [
  { key: 'unit', label: 'Unit ID' },
  { key: 'model', label: 'Model' },
  { key: 'location', label: 'Location' },
  { key: 'status', label: 'Secondary status' },
  { key: 'start', label: 'Start date' },
  { key: 'end', label: 'Actual out date' },
  { key: 'hours', label: 'Duration', num: true },
];

function PlacesHistory() {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  // The range is typed in site time. It starts at 7 days back from the page's first draw, and "now" moves on without it.
  const [from, setFrom] = useState(() => toLocalInput(new Date(Date.parse(app.now) - 7 * DAY).toISOString(), tz));
  const [to, setTo] = useState(() => toLocalInput(app.now, tz));
  const [text, setText] = useState('');
  const [voided, setVoided] = useState(false);
  const [sort, setSort] = useState<{ key: HistorySortKey; dir: SortDir }>({ key: 'start', dir: 'desc' });
  const [perPage, setPerPage] = useState<number>(10);
  const [page, setPage] = useState(1);

  const fromIso = from ? fromLocalInput(from, tz) : null;
  const toIso = to ? fromLocalInput(to, tz) : null;
  const bad = fromIso && toIso && Date.parse(fromIso) >= Date.parse(toIso);

  const all = useMemo(
    () => (fromIso && toIso && !bad ? historyRows({ assets: app.ds.assets, flags: app.flags, shopLines: app.ds.shopLines, now: app.now }, { from: fromIso, to: toIso, includeVoided: voided }) : []),
    [app.ds.assets, app.ds.shopLines, app.flags, app.now, fromIso, toIso, bad, voided],
  );
  const shown = useMemo(() => sortRows(searchRows(all, text), sort.key, sort.dir), [all, text, sort]);
  const pg = pageOf(shown, page, perPage);

  const toggleSort = (key: HistorySortKey) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'start' || key === 'end' || key === 'hours' ? 'desc' : 'asc' }));
    setPage(1);
  };

  const exportCsv = () => {
    const rows = historyCsv(shown, tz);
    const csv = rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `asset-history-${siteDay(fromIso ?? app.now, tz)}-to-${siteDay(toIso ?? app.now, tz)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="stack">
      <div className="page-head">
        <h2>Asset historical records</h2>
        <span className="muted small">Every place a unit sat during a stop · site time zone {tz}</span>
      </div>
      <section className="card hist-controls">
        <label className="field hist-search">Search
          <input value={text} onChange={(e) => { setText(e.target.value); setPage(1); }} placeholder="Unit, model, location or status" />
        </label>
        <label className="field">Start date
          <input type="datetime-local" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
        </label>
        <label className="field">End date
          <input type="datetime-local" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
        </label>
        <label className="small hist-check"><input type="checkbox" checked={voided} onChange={(e) => { setVoided(e.target.checked); setPage(1); }} /> Include voided and proposed</label>
        <button className="btn primary" onClick={exportCsv} disabled={!shown.length}>Export history</button>
      </section>
      {bad && <div className="errors" role="alert"><div>The start date must be before the end date.</div></div>}

      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <table>
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th key={c.key} className={c.num ? 'num' : undefined} aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" className="linklike hist-sort" onClick={() => toggleSort(c.key)}>
                    {c.label}<span aria-hidden="true"> {sort.key === c.key ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pg.rows.map((r) => (
              <tr key={r.key} tabIndex={0} title="Open the event: place, status, notes, repair details and history" style={{ cursor: 'pointer', ...(r.counted ? {} : { opacity: 0.55, textDecoration: 'line-through' }) }}
                onClick={() => { window.location.hash = `#/event/${r.flagId}`; }} onKeyDown={(e) => { if (e.key === 'Enter') window.location.hash = `#/event/${r.flagId}`; }}>
                <td><a href={`#/unit/${r.unitId}`} onClick={(e) => e.stopPropagation()}>{r.unitNumber}</a></td>
                <td>{r.model}</td>
                <td>{r.location}</td>
                <td>{r.status}</td>
                <td>{siteDay(r.start, tz)}</td>
                <td>{r.end ? siteDay(r.end, tz) : 'N/A'}</td>
                <td className="num">{fmtHrs(r.hours)}</td>
              </tr>
            ))}
            {!pg.rows.length && <tr><td colSpan={COLUMNS.length} className="muted">No records in this range{text ? ' for that search' : ''}.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="hist-pager">
        <label className="small">Rows per page{' '}
          <select value={perPage} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }}>
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <span className="muted small">{pg.total} rows</span>
        <span className="hist-pages">
          <button className="btn" disabled={pg.page <= 1} onClick={() => setPage(pg.page - 1)}>Previous</button>
          <strong aria-live="polite">{pg.page} / {pg.pages}</strong>
          <button className="btn" disabled={pg.page >= pg.pages} onClick={() => setPage(pg.page + 1)}>Next</button>
        </span>
      </div>
    </div>
  );
}


const download = (rows: string[][], name: string) => {
  const csv = rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
};

const EV_COLUMNS: { key: EventSortKey; label: string; num?: boolean }[] = [
  { key: 'unit', label: 'Unit' }, { key: 'model', label: 'Model' }, { key: 'kind', label: 'Type' }, { key: 'what', label: 'System / reason' },
  { key: 'place', label: 'Place' }, { key: 'start', label: 'Down since' }, { key: 'end', label: 'Out' },
  { key: 'down', label: 'Down', num: true }, { key: 'repair', label: 'In repair', num: true }, { key: 'waiting', label: 'Waiting', num: true },
];
const RANGES: { label: string; days: number }[] = [{ label: '7 days', days: 7 }, { label: '30 days', days: 30 }, { label: '90 days', days: 90 }, { label: '1 year', days: 365 }];

/** The filters survive a trip to an event page and back (module memory, this tab only). */
let keep: Record<string, unknown> = {};
function useKept<T>(name: string, init: () => T): [T, (v: T | ((prev: T) => T)) => void] {
  const [v, setV] = useState<T>(() => (name in keep ? (keep[name] as T) : init()));
  return [v, (x) => { const next = typeof x === 'function' ? (x as (p: T) => T)(v) : x; keep[name] = next; setV(next); }];
}

/** One row per downtime event for every unit (Ope, 3 Dec 2026): filters by equipment type, model, type and state; click a row for the event. */
function EventsHistory() {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const [from, setFrom] = useKept('ev_from', () => toLocalInput(new Date(Date.parse(app.now) - 30 * DAY).toISOString(), tz));
  const [to, setTo] = useKept('ev_to', () => toLocalInput(app.now, tz));
  const [rangeDays, setRangeDays] = useKept('ev_range', () => '30');
  // A named range always means "back from now", so a kept one is worked out again on opening.
  useEffect(() => {
    if (rangeDays !== 'custom') { setFrom(toLocalInput(new Date(Date.parse(app.now) - Number(rangeDays) * DAY).toISOString(), tz)); setTo(toLocalInput(app.now, tz)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [text, setText] = useKept('ev_text', () => '');
  const [voided, setVoided] = useKept('ev_voided', () => false);
  const [fleets, setFleets] = useKept<string[]>('ev_fleets', () => []);
  const [models, setModels] = useKept<string[]>('ev_models', () => []);
  const [kinds, setKinds] = useKept<HistoryEventKind[]>('ev_kinds', () => []);
  const [states, setStates] = useKept<Array<'open' | 'released'>>('ev_states', () => []);
  const [sort, setSort] = useKept<{ key: EventSortKey; dir: SortDir }>('ev_sort', () => ({ key: 'start', dir: 'desc' }));
  const [perPage, setPerPage] = useKept<number>('ev_perPage', () => 25);
  const [page, setPage] = useState(1);
  const fromIso = from ? fromLocalInput(from, tz) : null;
  const toIso = to ? fromLocalInput(to, tz) : null;
  const bad = fromIso && toIso && Date.parse(fromIso) >= Date.parse(toIso);
  const all = useMemo(
    () => (fromIso && toIso && !bad ? eventHistoryRows({ assets: app.ds.assets, flags: app.flags, rules: app.rules, shopLines: app.ds.shopLines, now: app.now }, { from: fromIso, to: toIso, includeVoided: voided }) : []),
    [app.ds.assets, app.ds.shopLines, app.flags, app.rules, app.now, fromIso, toIso, bad, voided],
  );
  const fleetList = useMemo(() => [...new Set(all.map((r) => r.fleet))].sort(), [all]);
  const modelList = useMemo(() => [...new Set(all.filter((r) => !fleets.length || fleets.includes(r.fleet)).map((r) => r.model))].sort(), [all, fleets]);
  const shown = useMemo(() => {
    const f = all.filter((r) => (!fleets.length || fleets.includes(r.fleet)) && (!models.length || models.includes(r.model)) && (!kinds.length || kinds.includes(r.kind)) && (!states.length || states.includes(r.state as 'open' | 'released')));
    return sortEventRows(searchEventRows(f, text), sort.key, sort.dir);
  }, [all, fleets, models, kinds, states, text, sort]);
  const nFilters = fleets.length + models.length + kinds.length + states.length + (text.trim() ? 1 : 0) + (voided ? 1 : 0) + (rangeDays !== '30' ? 1 : 0);
  const resetFilters = () => {
    setFleets([]); setModels([]); setKinds([]); setStates([]); setText(''); setVoided(false);
    setRangeDays('30'); setFrom(toLocalInput(new Date(Date.parse(app.now) - 30 * DAY).toISOString(), tz)); setTo(toLocalInput(app.now, tz));
    reset();
  };
  const pg = pageOf(shown, page, perPage);
  const totalDown = shown.filter((r) => r.counted).reduce((t, r) => t + r.downH, 0);
  const reset = () => setPage(1);
  const toggleSort = (key: EventSortKey) => { setSort((x) => (x.key === key ? { key, dir: x.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: ['start', 'end', 'down', 'repair', 'waiting'].includes(key) ? 'desc' : 'asc' })); reset(); };
  return (
    <>
      <section className="card hist-controls">
        <label className="field hist-search">Search
          <input value={text} onChange={(e) => { setText(e.target.value); reset(); }} placeholder="Unit, model, system, place, work order" />
        </label>
        <label className="field">Range
          <select aria-label="Date range" value={rangeDays} onChange={(e) => {
            const v = e.target.value; setRangeDays(v);
            if (v !== 'custom') { setFrom(toLocalInput(new Date(Date.parse(app.now) - Number(v) * DAY).toISOString(), tz)); setTo(toLocalInput(app.now, tz)); reset(); }
          }}>
            {RANGES.map((r) => <option key={r.days} value={String(r.days)}>Last {r.label}</option>)}
            <option value="custom">Choose dates…</option>
          </select>
        </label>
        {rangeDays === 'custom' && <>
          <label className="field">From<input type="datetime-local" value={from} onChange={(e) => { setFrom(e.target.value); reset(); }} /></label>
          <label className="field">To<input type="datetime-local" value={to} onChange={(e) => { setTo(e.target.value); reset(); }} /></label>
        </>}
        <button className="btn primary" onClick={() => download(eventHistoryCsv(shown, tz), `unit-history-${siteDay(fromIso ?? app.now, tz)}-to-${siteDay(toIso ?? app.now, tz)}.csv`)} disabled={!shown.length}>Export</button>
      </section>
      {bad && <div className="errors" role="alert"><div>The start date must be before the end date.</div></div>}
      <div className="filterbar" aria-label="Filters">
        <PillPick label="Equipment type" options={fleetList.map((f) => ({ value: f, label: f }))} value={fleets}
          onChange={(v) => { setFleets(v); setModels(models.filter((m) => all.some((r) => r.model === m && (!v.length || v.includes(r.fleet))))); reset(); }} />
        <PillPick label="Model" options={modelList.map((m) => ({ value: m, label: m }))} value={models} onChange={(v) => { setModels(v); reset(); }} />
        <PillPick label="Type" options={(['unscheduled', 'scheduled', 'multi'] as const).map((k) => ({ value: k, label: EVENT_KIND_LABELS[k] }))} value={kinds}
          onChange={(v) => { setKinds(v as HistoryEventKind[]); reset(); }} />
        <PillPick label="State" options={[{ value: 'open', label: 'Still down' }, { value: 'released', label: 'Released' }]} value={states}
          onChange={(v) => { setStates(v as Array<'open' | 'released'>); reset(); }} />
        <button type="button" className="btn" onClick={resetFilters} disabled={nFilters === 0} title="Clear the search, the filters and the date range">Reset{nFilters ? ` (${nFilters})` : ''}</button>
        <label className="small"><input type="checkbox" checked={voided} onChange={(e) => { setVoided(e.target.checked); reset(); }} /> Include voided and proposed</label>
      </div>
      <p className="small muted" style={{ margin: 0 }}>{shown.length} events · {fmtHours(totalDown)} down · click a row to open the event</p>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <table>
          <thead><tr>
            {EV_COLUMNS.map((c) => (
              <th key={c.key} className={c.num ? 'num' : undefined} aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                <button type="button" className="linklike hist-sort" onClick={() => toggleSort(c.key)}>{c.label}<span aria-hidden="true"> {sort.key === c.key ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}</span></button>
              </th>
            ))}
            <th>Work order</th>
          </tr></thead>
          <tbody>
            {pg.rows.map((r) => (
              <tr key={r.key} tabIndex={0} style={{ cursor: 'pointer', ...(r.counted ? {} : { opacity: 0.55, textDecoration: 'line-through' }) }}
                onClick={() => { window.location.hash = `#/event/${r.key}`; }} onKeyDown={(e) => { if (e.key === 'Enter') window.location.hash = `#/event/${r.key}`; }}>
                <td><a href={`#/unit/${r.unitId}`} onClick={(e) => e.stopPropagation()}>{r.unitNumber}</a></td>
                <td>{r.model}</td>
                <td className="nowrap">{r.kind === 'multi' ? <span className="status stale" title="Moved between scheduled and unscheduled">◆ Multi</span> : r.kind === 'scheduled' ? <span className="status sched">▲ Scheduled</span> : <span className="status down">■ Unscheduled</span>}
                  {r.kind === 'multi' && <div className="small muted"><span className="status sched">▲</span> {fmtHours(r.scheduledH)} · <span className="status down">■</span> {fmtHours(r.unscheduledH)}</div>}</td>
                <td>{r.what}{r.isFailure ? <span className="small muted"> · failure</span> : null}</td>
                <td>{r.place}</td>
                <td>{siteTime(r.start, tz, true)}</td>
                <td>{r.end ? siteTime(r.end, tz, true) : <strong>still down</strong>}</td>
                <td className="num">{fmtHours(r.downH)}</td>
                <td className="num">{fmtHours(r.inRepairH)}</td>
                <td className="num">{fmtHours(r.waitingH)}</td>
                <td>{r.workOrders.join(', ') || '—'}</td>
              </tr>
            ))}
            {!pg.rows.length && <tr><td colSpan={EV_COLUMNS.length + 1} className="muted">No events match these filters in this range.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="hist-pager">
        <label className="small">Rows per page{' '}<select value={perPage} onChange={(e) => { setPerPage(Number(e.target.value)); reset(); }}>{PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <span className="muted small">{pg.total} rows</span>
        <span className="hist-pages">
          <button className="btn" disabled={pg.page <= 1} onClick={() => setPage(pg.page - 1)}>Previous</button>
          <strong aria-live="polite">{pg.page} / {pg.pages}</strong>
          <button className="btn" disabled={pg.page >= pg.pages} onClick={() => setPage(pg.page + 1)}>Next</button>
        </span>
      </div>
    </>
  );
}

/** History of all units: events (default) or every place a unit sat. */
export function History() {
  const [view, setView] = useKept<'events' | 'places'>('view', () => 'events');
  return (
    <div className="stack">
      <div className="page-head">
        <h2>History of all units</h2>
        <div className="chips">
          <button className="chip" aria-pressed={view === 'events'} onClick={() => setView('events')}>Events</button>
          <button className="chip" aria-pressed={view === 'places'} onClick={() => setView('places')}>Places</button>
        </div>
      </div>
      {view === 'events' ? <EventsHistory /> : <PlacesHistory />}
    </div>
  );
}
