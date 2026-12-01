// Asset history (docs/asset-history.md): every place a unit sat during a stop, fleet-wide.
// Search, date range, sortable columns, paging and CSV export. The rows come from core; nothing is changed here.

import { PAGE_SIZES, fmtHrs, historyCsv, historyRows, pageOf, searchRows, siteDay, sortRows, type HistorySortKey, type SortDir } from '@mr/core';
import { useMemo, useState } from 'react';
import { fromLocalInput, toLocalInput } from '../format';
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

export function History() {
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
              <tr key={r.key} style={r.counted ? undefined : { opacity: 0.55, textDecoration: 'line-through' }}>
                <td><a href={`#/unit/${r.unitId}`}>{r.unitNumber}</a></td>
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
