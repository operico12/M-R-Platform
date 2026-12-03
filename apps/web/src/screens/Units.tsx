// Unit list and unit page (plan 4.2, Figure 3).

import { DEFAULT_STANDBY_REASONS, PAGE_SIZES, buildEvents, operatingPeriods, can, canPropose, computeKpis, eventHours, flagDownHours, pageOf, returnToService, openWorkOrders, stageHours, timeToFirstWrench, workOrdersForFlag, type Asset, type DowntimeEvent, type DownFlag } from '@mr/core';
import { useMemo, useState } from 'react';
import { FlagSheet } from '../components/FlagSheet';
import { STATUS_WORD, fmtHours, fmtNum, fmtPct, hoursSince, siteTime, unitStatus } from '../format';
import { newHref } from '../improve/describe';
import { useApp } from '../store';
import { UnitComponents } from './Components';
import { UnitCondition } from './Condition';

const DAY = 864e5;

export function UnitList() {
  const app = useApp();
  const p = { from: new Date(Date.parse(app.now) - 28 * DAY).toISOString(), to: app.now };
  const [q, setQ] = useState('');
  const rows = useMemo(
    () =>
      app.ds.assets.map((a) => {
        const k = computeKpis({ assets: [a], flags: app.flags, smu: app.ds.smu, lifecycle: app.ds.lifecycle, rules: app.rules, now: app.now, standby: app.standby }, p);
        return { a, k, s: unitStatus(a.id, app.flags, app.ds, app.now) };
      }),
    [app.flags, app.now, app.standby],
  );
  const shown = rows.filter((r) => r.a.unitNumber.toLowerCase().includes(q.toLowerCase())).sort((x, y) => (x.k.pa ?? 1) - (y.k.pa ?? 1));
  return (
    <div>
      <div className="page-head"><h2>Units</h2><span className="muted small">Last 28 days, worst PA first</span></div>
      <input placeholder="Search units" value={q} onChange={(e) => setQ(e.target.value)} className="btn" style={{ marginBottom: 12, fontWeight: 400 }} aria-label="Search units" />
      <div className="table-wrap">
        <table>
          <thead><tr><th>Unit</th><th>Model</th><th>Status</th><th className="num">PA</th><th className="num">Utilisation</th><th className="num">Failures</th><th className="num">MTBF (h)</th><th className="num">Unsched. down</th></tr></thead>
          <tbody>
            {shown.map(({ a, k, s }) => (
              <tr key={a.id}>
                <td><a href={`#/unit/${a.id}`}>{a.unitNumber}</a></td>
                <td>{a.model}</td>
                <td><span className={`status ${s.status === 'parked' ? 'stale' : s.status}`}>{STATUS_WORD[s.status]}</span></td>
                <td className="num">{fmtPct(k.pa)}</td>
                <td className="num">{fmtPct(k.utilisation)}</td>
                <td className="num">{k.failures}</td>
                <td className="num">{fmtNum(k.mtbf, 0)}</td>
                <td className="num">{fmtHours(k.unscheduledDownHours)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function UnitPage({ id }: { id: string }) {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const a = app.ds.assets.find((x) => x.id === id);
  const [actionError, setActionError] = useState<string | null>(null);
  const [perPage, setPerPage] = useState<number>(10);
  const [page, setPage] = useState(1);
  const [view, setView] = useState<'down' | 'operational'>('down');
  const [showParked, setShowParked] = useState(true);
  const [sheet, setSheet] = useState<{ asset: Asset; initial?: 'down' | 'flag' | 'release' | 'stage' | 'flags' | 'more' | 'move' | 'eta' | 'switch' | 'void' } | null>(null);
  // Stops marked in the Down flags table, to raise one RCA over them.
  const [marked, setMarked] = useState<string[]>([]);
  if (!a) return <p>Unit not found.</p>;
  const p = { from: new Date(Date.parse(app.now) - 28 * DAY).toISOString(), to: app.now };
  const input = { flags: app.flags, smu: app.ds.smu, lifecycle: app.ds.lifecycle, rules: app.rules, now: app.now, standby: app.standby };
  const k = computeKpis({ ...input, assets: [a] }, p);
  const fleet = computeKpis({ ...input, assets: app.ds.assets }, p);
  const s = unitStatus(a.id, app.flags, app.ds, app.now);
  const flags = app.flags.filter((f) => f.unitId === a.id).sort((x, y) => Date.parse(y.start) - Date.parse(x.start));
  const events = buildEvents(flags, app.rules, app.now);
  const lastSmu = app.ds.smu.filter((r) => r.unitId === a.id).at(-1);
  const openWos = openWorkOrders(app.ds.workOrders, a.id);
  const woStatus = (n: string) => workOrdersForFlag([n], app.ds.workOrders)[0]?.status;

  // 7-day timeline
  const t0 = Date.parse(app.now) - 7 * DAY;
  const span = 7 * DAY;
  const segs = flags
    .filter((f) => f.state === 'open' || f.state === 'released')
    .map((f) => ({ f, s: Math.max(t0, Date.parse(f.start)), e: f.end ? Date.parse(f.end) : Date.parse(app.now) }))
    .filter((x) => x.e > t0);

  // The last stop that ended, for an up unit: when it came back and what it was.
  const last = flags.find((f) => f.state === 'released');
  const since = s.flag ? s.flag.start : last?.end;

  return (
    <div className="stack">
      <p className="small"><a href="#/">← Board</a></p>
      <div className="page-head">
        <h2>{a.unitNumber}</h2>
        <span className="muted">{[a.model, a.fleet, a.serial ? `serial ${a.serial}` : '', a.externalAssetId && a.externalAssetId !== a.unitNumber ? a.externalAssetId : ''].filter(Boolean).join(' · ')}</span>
        <span className={`status ${s.status === 'parked' ? 'stale' : s.status}`}>{STATUS_WORD[s.status]}</span>
        {since && <span className="small muted">{s.flag ? '↓ down' : '↑ up'} {fmtHours(hoursSince(since, app.now))}</span>}
        {/* Ope, 3 Dec 2026: every action lives here, not on the board. Up: Mark down, Add flag. Down: Release, Add flag, Stage, Move, ETA, Switch type, Void. Parked: Return to service too. */}
        {!s.flag && (can(app.actor, 'set_clear_flag', a.fleet) || canPropose(app.actor, 'set_clear_flag', a.fleet)) && (
          <button className="btn primary" onClick={() => setSheet({ asset: a, initial: 'down' })}>{can(app.actor, 'set_clear_flag', a.fleet) ? 'Mark down' : 'Propose down'}</button>
        )}
        {s.flag?.state === 'open' && can(app.actor, 'set_clear_flag', a.fleet) && (
          <button className="btn primary" onClick={() => setSheet({ asset: a, initial: 'release' })}>Release</button>
        )}
        {/* Waiting reasons are stages on a down unit (Ope, 3 Dec 2026); flags (standby, parked) are for operational units. */}
        {!s.flag && (can(app.actor, 'set_standby', a.fleet) || can(app.actor, 'set_lifecycle', a.fleet)) && (
          <button className="btn" onClick={() => setSheet({ asset: a, initial: 'flag' })}>Add flag</button>
        )}
        {s.flag?.state === 'open' && (() => {
          // Every action for a down unit sits here; no More menu (Ope, 3 Dec 2026).
          const act = (label: string, initial: 'stage' | 'move' | 'eta' | 'switch' | 'void', ok: boolean, cls = 'btn') => <button key={label} className={cls} disabled={!ok} onClick={() => setSheet({ asset: a, initial })}>{label}</button>;
          const plantUnit = a.assetClass === 'fixed_plant';
          return (
            <>
              {act('Stage', 'stage', can(app.actor, 'update_stage', a.fleet))}
              {!plantUnit && act('Move', 'move', can(app.actor, 'move_location', a.fleet))}
              {act('ETA', 'eta', can(app.actor, 'set_clear_flag', a.fleet))}
              {act('Switch type', 'switch', can(app.actor, 'reclassify_flag', a.fleet))}
              {act('Void', 'void', can(app.actor, 'void_flag', a.fleet), 'btn danger')}
            </>
          );
        })()}
        {!s.flag && s.status === 'parked' && can(app.actor, 'set_lifecycle', a.fleet) && (
          <button className="btn" onClick={() => { const r = app.runLifecycle(a, (c) => returnToService(c, {})); setActionError(r.ok ? null : (r.errors ?? ['That could not be done.']).join(' ')); }}>Return to service</button>
        )}
        {can(app.actor, 'create_actions') && <a className="btn" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} href={newHref('actions', { kind: 'unit', unitId: a.id })}>Raise action</a>}
      </div>
      {actionError && <div className="errors" role="alert">{actionError}</div>}
      {(() => {
        const mine = app.actions.filter((x) => x.source.unitId === a.id && (x.status === 'open' || x.status === 'in_progress'));
        const rcas = app.rcas.filter((x) => x.source.unitId === a.id && x.status === 'open');
        if (!mine.length && !rcas.length) return null;
        return (
          <p className="small">
            {rcas.map((x) => <span key={x.id}>Open RCA: <a href={`#/rca/${x.id}`}>{x.title}</a>. </span>)}
            {mine.map((x) => <span key={x.id}>Open action: <a href={`#/actions/${x.id}`}>{x.title}</a> (due {x.due}). </span>)}
          </p>
        );
      })()}
      {s.flag ? (
        <section className="card us-current">
          <p style={{ margin: 0 }}>
            <strong>Down now:</strong> {s.flag.release?.system ?? s.flag.system ?? s.flag.reasonCode} since {siteTime(s.flag.start, tz, true)} ({fmtHours(hoursSince(s.flag.start, app.now))}).{' '}
            <a className="btn primary" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none', marginLeft: 8 }} href={`#/event/${s.flag.id}`}>Open the current stop</a>
          </p>
          <p className="small muted" style={{ margin: '6px 0 0' }}>Notes, repair details, technicians and history are on the stop, not the unit.</p>
        </section>
      ) : last ? (
        <p className="small">Up: back from <a href={`#/event/${last.id}`}>{last.release?.system ?? last.reasonCode}</a> at {siteTime(last.end!, tz, true)}, after {fmtHours(flagDownHours(last, { from: last.start, to: last.end! }, app.now))} down. Open a stop below to see its notes, repair details and history.</p>
      ) : <p className="small muted">No stops recorded for this unit.</p>}


      <div className="trust">SMU {lastSmu ? `${lastSmu.hours.toLocaleString()} h at ${siteTime(lastSmu.at, tz, true)}` : 'no reading'}</div>

      <div className="grid kpis">
        <Kpi label="PA, 28 days" v={fmtPct(k.pa)} sub={`Fleet ${fmtPct(fleet.pa)}`} />
        <Kpi label="Utilisation" v={fmtPct(k.utilisation)} sub={`Fleet ${fmtPct(fleet.utilisation)}`} />
        <Kpi label="MTBF (op. h)" v={fmtNum(k.mtbf, 0)} sub={`Fleet ${fmtNum(fleet.mtbf, 0)} · ${k.failures} failures`} />
        <Kpi label="MTTR" v={fmtHours(k.mttr)} sub={`Fleet ${fmtHours(fleet.mttr)}`} />
        <Kpi label="Mean downtime" v={fmtHours(k.meanDowntime)} sub={`Fleet ${fmtHours(fleet.meanDowntime)}`} />
      </div>

      <section className="card">
        <h3>Last 7 days</h3>
        <div className="timeline" role="img" aria-label="Status timeline, last 7 days">
          {segs.map(({ f, s: st, e }) => (
            <div key={f.id} className={`seg ${f.type === 'scheduled' ? 'sched' : 'down'}`} style={{ left: `${((st - t0) / span) * 100}%`, width: `${Math.max(0.3, ((e - st) / span) * 100)}%` }} title={`${f.reasonCode}: ${siteTime(f.start, tz, true)} – ${f.end ? siteTime(f.end, tz, true) : 'now'}`} />
          ))}
        </div>
        <div className="timeline-axis">{Array.from({ length: 8 }, (_, i) => <span key={i}>{new Date(t0 + i * DAY).toLocaleDateString('en-CA', { timeZone: tz, month: 'short', day: 'numeric' })}</span>)}</div>
        <div className="legend small" style={{ marginTop: 8 }}><span className="status run">● Up</span><span className="status sched">▲ Scheduled</span><span className="status down">■ Unscheduled</span></div>
      </section>

      <section>
        <div className="row" style={{ alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0 }}>Events</h3>
          <div className="chips">
            <button className="chip" aria-pressed={view === 'down'} onClick={() => { setView('down'); setPage(1); }}>Down</button>
            <button className="chip" aria-pressed={view === 'operational'} onClick={() => { setView('operational'); setPage(1); }}>Operational</button>
          </div>
        </div>
        {view === 'operational' ? (() => {
          // Operating periods are the time between downs, worked out from the stops (nothing new is stored). Parked is its own period.
          const periods = operatingPeriods({ unitId: a.id, flags, lifecycle: app.ds.lifecycle, standby: app.standby, notes: app.notes, since: new Date(Date.parse(app.now) - 90 * DAY).toISOString(), now: app.now })
            .filter((x) => showParked || x.kind !== 'parked').sort((x, y) => Date.parse(y.start) - Date.parse(x.start));
          const pg = pageOf(periods, page, perPage);
          const reasonLabel = (c: string) => DEFAULT_STANDBY_REASONS.find((r) => r.code === c)?.label ?? c;
          return (
            <>
              <p className="small muted" style={{ margin: '8px 0' }}>The last 90 days between downs. Break and standby time and notes made while the unit was up sit under the period they happened in. Parked time is its own period.</p>
              <label className="row small" style={{ gap: 6, margin: '0 0 8px' }}><input type="checkbox" checked={showParked} onChange={(e) => setShowParked(e.target.checked)} /> Show parked periods</label>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Period</th><th>Start</th><th>End</th><th className="num">Hours</th><th className="num">In use</th><th className="num">Break / standby</th><th>By reason</th><th className="num">Notes</th></tr></thead>
                  <tbody>
                    {pg.rows.map((x) => (
                      <tr key={x.id}>
                        <td>{x.kind === 'parked' ? '▫ Parked' : '● Operational'}</td>
                        <td>{siteTime(x.start, tz, true)}</td>
                        <td>{x.end ? siteTime(x.end, tz, true) : 'running'}</td>
                        <td className="num">{fmtHours(x.hours)}</td>
                        <td className="num">{x.kind === 'parked' ? '—' : fmtHours(x.inUseHours)}</td>
                        <td className="num">{x.kind === 'parked' ? '—' : fmtHours(x.standbyHours)}</td>
                        <td className="small">{x.standbyByReason.map((r) => `${reasonLabel(r.reasonCode)} ${fmtHours(r.hours)}`).join(' · ') || '—'}</td>
                        <td className="num">{x.notes.length}</td>
                      </tr>
                    ))}
                    {pg.rows.length === 0 && <tr><td colSpan={8} className="muted">No operating periods in the last 90 days.</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="row small" style={{ marginTop: 8, gap: 12, alignItems: 'center' }}>
                <span className="muted">{pg.total} periods</span>
                <button className="btn" disabled={pg.page <= 1} onClick={() => setPage(pg.page - 1)}>Previous</button>
                <span>Page {pg.page} of {pg.pages}</span>
                <button className="btn" disabled={pg.page >= pg.pages} onClick={() => setPage(pg.page + 1)}>Next</button>
              </div>
            </>
          );
        })() : <p className="small muted" style={{ margin: '0 0 8px' }}>Click an event to see its notes, repair details and history. An RCA is raised from the event.</p>}
        {view === 'down' && (() => {
          // One row per event (linked flags are one event, Ope 3 Dec 2026); a type switch makes it Multi with the time of both types.
          type Row = { key: string; start: string; ev?: DowntimeEvent; f?: DownFlag };
          const rows: Row[] = [
            ...events.map((e) => ({ key: e.flags[0]!.id, start: e.start, ev: e })),
            ...flags.filter((f) => f.state === 'voided' || f.state === 'proposed').map((f) => ({ key: f.id, start: f.start, f })),
          ].sort((x, y) => Date.parse(y.start) - Date.parse(x.start));
          const pg = pageOf(rows, page, perPage);
          const open = (id: string) => { window.location.hash = `#/event/${id}`; };
          return (
            <>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Type</th><th>Reason / system</th><th>Start</th><th>End</th><th className="num">Down</th><th className="num">In repair</th><th className="num">Waiting</th><th className="num">To 1st wrench</th><th>Work order</th><th>State</th></tr></thead>
                  <tbody>
                    {pg.rows.map((r) => {
                      const fl = r.ev ? r.ev.flags : [r.f!];
                      const first = fl[0]!;
                      const last = fl[fl.length - 1]!;
                      const h = r.ev ? eventHours(r.ev, app.now) : null;
                      const tot = h ? h.total : (r.f!.end ? (Date.parse(r.f!.end) - Date.parse(r.f!.start)) / 3_600_000 : 0);
                      const rep = fl.reduce((t, f) => t + stageHours(f, { from: f.start, to: f.end ?? app.now }, app.now).in_repair, 0);
                      const ttfw = r.ev ? timeToFirstWrench(r.ev) : null;
                      const wos = [...new Set(fl.flatMap((f) => f.workOrders))];
                      const voided = !r.ev;
                      const multi = !!h?.multi;
                      return (
                        <tr key={r.key} className="row-link" tabIndex={0} aria-label={`Open the ${first.reasonCode} event of ${siteTime(first.start, tz, true)}`}
                          style={{ cursor: 'pointer', ...(voided && r.f!.state === 'voided' ? { opacity: 0.5, textDecoration: 'line-through' } : {}) }}
                          onClick={() => open(first.id)}
                          onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(first.id); } }}>
                          <td>{multi
                            ? <span className="status stale" title="Both scheduled and unscheduled time">◆ Multi</span>
                            : <><span className={`status ${first.type === 'scheduled' ? 'sched' : 'down'}`}>{first.type === 'scheduled' ? '▲' : '■'}</span> {first.type}</>}</td>
                          <td>{first.release?.system ?? last.release?.system ?? first.reasonCode}{last.release?.component ? ` · ${last.release.component}` : ''}{last.release?.failureModes?.length ? ` · ${last.release.failureModes.join(', ')}` : ''}</td>
                          <td>{siteTime(first.start, tz, true)}</td>
                          <td>{r.ev ? (r.ev.end ? siteTime(r.ev.end, tz, true) : 'open') : (first.end ? siteTime(first.end, tz, true) : 'open')}</td>
                          <td className="num">{fmtHours(tot)}{multi && h && <span className="small muted" style={{ display: 'block' }}>▲ {fmtHours(h.scheduled)} · ■ {fmtHours(h.unscheduled)}</span>}</td>
                          <td className="num">{fmtHours(rep)}</td>
                          <td className="num">{fmtHours(tot - rep)}</td>
                          <td className="num">{ttfw === null ? '—' : fmtHours(ttfw)}</td>
                          <td>{wos.map((n) => `${n}${woStatus(n) ? ` (${woStatus(n)})` : ''}`).join(', ')}</td>
                          <td>{last.state}{r.ev && !r.ev.isFailure && first.type === 'unscheduled' && !first.linkKind && !multi ? ' · minor stop' : ''}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="row small" style={{ marginTop: 8, gap: 12, alignItems: 'center' }}>
                <span className="muted">{pg.total} events</span>
                <label>Show <select value={perPage} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }} aria-label="Events per page">{PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
                <button className="btn" disabled={pg.page <= 1} onClick={() => setPage(pg.page - 1)}>Previous</button>
                <span>Page {pg.page} of {pg.pages}</span>
                <button className="btn" disabled={pg.page >= pg.pages} onClick={() => setPage(pg.page + 1)}>Next</button>
              </div>
            </>
          );
        })()}
      </section>

      <section className="card">
        <h3>Open work orders ({openWos.length})</h3>
        {openWos.length === 0 ? <p className="small muted">None open in the ERP.</p> : (
          <div className="table-wrap" style={{ maxHeight: 260 }}>
            <table>
              <thead><tr><th>Work order</th><th>Type</th><th>Status</th><th>Priority</th><th>Description</th><th>Reported</th></tr></thead>
              <tbody>{openWos.map((w) => (
                <tr key={w.id}><td>{w.number}</td><td>{w.woType ?? '—'}</td><td>{w.status ?? '—'}</td><td>{w.priority ?? '—'}</td><td>{w.description}</td><td>{w.reportedAt ? siteTime(w.reportedAt, tz, true) : '—'}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <p className="small muted">From the last ERP import. The ERP stays the system of record; nothing is written back.</p>
      </section>

      <UnitComponents unitId={id} />
      <UnitCondition unitId={id} />

      {sheet && <FlagSheet asset={sheet.asset} initial={sheet.initial} onClose={() => setSheet(null)} />}
    </div>
  );
}

function Kpi({ label, v, sub }: { label: string; v: string; sub: string }) {
  return (
    <div className="card kpi">
      <div className="label">{label}</div>
      <div className="value">{v}</div>
      <div className="sub">{sub}</div>
    </div>
  );
}
