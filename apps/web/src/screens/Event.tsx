// One event: a single down flag (docs/event-page.md). Opened by clicking a stop in the unit's Down flags table.
// Shows the stop, its repair details, event notes (technician progress, new findings) and the history of the event.

import type { Asset, DownFlag, LocationInterval, StageInterval } from '@mr/core';
import { LOCATION_LABELS, STAGE_LABELS, buildEvents, can, correctStart, eventHours, stageHours, timeToFirstWrench, workOrdersForFlag } from '@mr/core';
import { Fragment, useState } from 'react';
import { FlagSheet } from '../components/FlagSheet';
import { fmtHours, fromLocalInput, locationLabel, siteTime, toLocalInput } from '../format';
import { newHref } from '../improve/describe';
import { useApp } from '../store';
import { HistoryCard, InvestigationCard, RepairDetailsCard, TechniciansCard } from './UnitScreen';

const linkBtn = { display: 'inline-flex', alignItems: 'center', textDecoration: 'none' } as const;

export function EventPage({ id }: { id: string }) {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const [sheet, setSheet] = useState<false | 'stage' | 'move' | 'release' | 'eta' | 'switch' | 'void'>(false);
  const opened = app.flags.find((x) => x.id === id);
  const a = opened && app.ds.assets.find((x) => x.id === opened.unitId);
  if (!opened || !a) return <p>Event not found. <a href="#/units">Units</a></p>;

  // An event is its linked flags (a type switch keeps one event). The page works on the latest flag and sums the rest.
  const ev = buildEvents(app.flags.filter((x) => x.unitId === a.id), app.rules, app.now).find((e) => e.flags.some((x) => x.id === opened.id));
  const fl = ev ? ev.flags : [opened];
  const f = fl[fl.length - 1]!;
  const eh = ev ? eventHours(ev, app.now) : null;
  const start = fl[0]!.start;
  const down = eh ? eh.total : 0;
  const sh = fl.reduce((t, x) => t + stageHours(x, { from: x.start, to: x.end ?? app.now }, app.now).in_repair, 0);
  const multi = !!eh?.multi;
  const ttfw = ev ? timeToFirstWrench(ev) : null;
  const wos = workOrdersForFlag([...new Set(fl.flatMap((x) => x.workOrders))], app.ds.workOrders);
  const ids = new Set(fl.map((x) => x.id));
  const rcas = app.rcas.filter((r) => r.flagIds.some((x) => ids.has(x)) || (r.source.flagId !== undefined && ids.has(r.source.flagId)));
  const real = f.state === 'open' || f.state === 'released';
  // One action: submitting the RCA also marks the stop for investigation (done in the RCA form on save, not on this click).
  const raiseRca = () => {
    window.location.hash = newHref('rca', { kind: 'flag', unitId: a.id, flagIds: [f.id] }).replace(/^#/, '');
  };
  const hrs = (iso: string, end: string | null) => fmtHours(((end ? Date.parse(end) : Date.parse(app.now)) - Date.parse(iso)) / 3_600_000);

  return (
    <div className="stack">
      {/* Back goes to where the person came from (history, the unit, an RCA), not always to the unit (Ope, 3 Dec 2026). */}
      <p className="small row" style={{ gap: 12 }}>
        <button type="button" className="linklike" onClick={() => { if (window.history.length > 1) window.history.back(); else window.location.hash = `#/unit/${a.id}`; }}>← Back</button>
        <a href={`#/unit/${a.id}`}>Open {a.unitNumber}</a>
      </p>
      <div className="page-head">
        <h2>{a.unitNumber} · {f.release?.system ?? f.system ?? f.reasonCode}</h2>
        <span className="muted">{multi ? <span className="status stale">◆ Multi</span> : f.type === 'scheduled' ? 'Scheduled' : 'Unscheduled'} · {f.reasonCode} · {f.state}</span>
        {real && can(app.actor, 'run_rcas') && (rcas.length
          ? <a className="btn" style={linkBtn} href={`#/rca/${rcas[0]!.id}`}>Open RCA</a>
          : <button className="btn primary" onClick={raiseRca}>Raise RCA</button>)}
        {/* Every action for the stop is here too (Ope, 3 Dec 2026), the same as the unit page header. */}
        {f.state === 'open' && (() => {
          const act = (label: string, mode: 'stage' | 'move' | 'release' | 'eta' | 'switch' | 'void', ok: boolean, cls = 'btn') => <button key={label} className={cls} disabled={!ok} onClick={() => setSheet(mode)}>{label}</button>;
          return (
            <>
              {act('Release', 'release', can(app.actor, 'set_clear_flag', a.fleet), 'btn primary')}
              {act('Stage', 'stage', can(app.actor, 'update_stage', a.fleet))}
              {a.assetClass !== 'fixed_plant' && f.locations.length > 0 && act('Move', 'move', can(app.actor, 'move_location', a.fleet))}
              {act('ETA', 'eta', can(app.actor, 'set_clear_flag', a.fleet))}
              {act('Switch type', 'switch', can(app.actor, 'reclassify_flag', a.fleet))}
              {act('Void', 'void', can(app.actor, 'void_flag', a.fleet), 'btn danger')}
            </>
          );
        })()}
        {real && can(app.actor, 'create_actions') && <a className="btn" style={linkBtn} href={newHref('actions', { kind: 'flag', unitId: a.id, flagId: f.id })}>Raise action</a>}
      </div>
      {sheet && <FlagSheet asset={a} initial={sheet} onClose={() => setSheet(false)} />}
      <div className="trust">
        <span>Down {siteTime(start, tz, true)}</span>
        <span>{f.end ? `Out ${siteTime(f.end, tz, true)}` : 'Still down'}</span>
        <span>Down time {fmtHours(down)}</span>
        {multi && eh && <span>▲ Scheduled {fmtHours(eh.scheduled)} · ■ Unscheduled {fmtHours(eh.unscheduled)}</span>}
        <span>In repair {fmtHours(sh)}</span>
        <span>Waiting {fmtHours(down - sh)}</span>
        <span>To first wrench {ttfw === null ? '—' : fmtHours(ttfw)}</span>
      </div>
      {f.state === 'voided' && <p className="small muted">This stop was voided{f.voidReason ? `: ${f.voidReason}` : ''}. It stays on record.</p>}

      <div className="us-grid">
        <div className="stack">
          {/* A Multi event keeps the repair details of every part, newest first; earlier parts are read-only (Ope, 3 Dec 2026). */}
          {[...fl].reverse().map((x) => (
            <RepairDetailsCard key={`d-${x.id}`} a={a} f={x}
              title={fl.length > 1 ? `Repair details · ${x.type === 'scheduled' ? '▲ Scheduled' : '■ Unscheduled'} · ${siteTime(x.start, tz, true)} → ${x.end ? siteTime(x.end, tz, true) : 'now'}` : undefined} />
          ))}
          <TechniciansCard a={a} f={f} flags={fl} />
          <InvestigationCard key={`i-${f.id}`} a={a} f={f} />
          <section className="card">
            <h3>The stop</h3>
            <dl className="us-facts">
              <div><dt>Where now</dt><dd>{locationLabel(f, app.ds)}</dd></div>
              <div><dt>Work orders</dt><dd>{wos.length ? wos.map((w) => `${w.number}${w.status ? ` (${w.status})` : ''}`).join(', ') : f.workOrders.length ? f.workOrders.join(', ') : <span className="muted">None</span>}</dd></div>
              <div><dt>RCAs</dt><dd>{rcas.length ? rcas.map((r) => <a key={r.id} href={`#/rca/${r.id}`} style={{ marginRight: 8 }}>{r.title}</a>) : <span className="muted">None</span>}</dd></div>
            </dl>
            <h4>Stages</h4>
            <TimeTable kind="stage" a={a} fl={fl} />
            <h4>Places</h4>
            <TimeTable kind="location" a={a} fl={fl} />
          </section>
        </div>
        <div className="stack">
          <HistoryCard a={a} f={f} flags={fl} />
        </div>
      </div>
    </div>
  );
}

/** Stages or places of an event, each From time can be corrected with a reason (Ope, 3 Dec 2026). */
function TimeTable({ kind, a, fl }: { kind: 'stage' | 'location'; a: Asset; fl: DownFlag[] }) {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const [edit, setEdit] = useState<string | null>(null);
  const [when, setWhen] = useState('');
  const [why, setWhy] = useState('');
  const [err, setErr] = useState<string[] | null>(null);
  const rows = fl.flatMap((x) => (kind === 'stage' ? x.stages : x.locations).map((r, i) => ({ flag: x, i, r })));
  const may = can(app.actor, kind === 'stage' ? 'update_stage' : 'move_location', a.fleet);
  const name = (x: DownFlag, r: (typeof rows)[number]['r']) =>
    kind === 'stage'
      ? `${STAGE_LABELS[(r as StageInterval).stage]}${(r as StageInterval).reason ? ` · ${(r as StageInterval).reason}` : ''}`
      : (r as LocationInterval).kind === 'shop_line' ? locationLabel({ ...x, locations: [r as LocationInterval] }, app.ds) : `${LOCATION_LABELS[(r as LocationInterval).kind]}${(r as LocationInterval).fieldLocation ? ` · ${(r as LocationInterval).fieldLocation}` : ''}`;
  const save = (x: DownFlag, i: number) => {
    const res = app.run(a, (ctx) => correctStart(ctx, x, { kind, index: i, start: fromLocalInput(when, tz), reason: why }));
    if (res.ok) { setEdit(null); setWhy(''); setErr(null); } else setErr(res.errors);
  };
  return (
    <div className="table-wrap" style={{ maxHeight: 280 }}>
      <table>
        <thead><tr><th>{kind === 'stage' ? 'Stage' : 'Place'}</th><th>From</th><th>To</th><th className="num">Time</th>{may && <th />}</tr></thead>
        <tbody>{rows.map(({ flag, i, r }) => {
          const key = `${flag.id}:${i}`;
          const hrs = ((r.end ? Date.parse(r.end) : Date.parse(app.now)) - Date.parse(r.start)) / 3_600_000;
          return (
            <Fragment key={key}>
              <tr><td>{name(flag, r)}</td><td>{siteTime(r.start, tz, true)}</td><td>{r.end ? siteTime(r.end, tz, true) : 'now'}</td><td className="num">{fmtHours(hrs)}</td>
                {may && <td><button type="button" className="linklike small" onClick={() => { setEdit(edit === key ? null : key); setWhen(toLocalInput(r.start, tz)); setWhy(''); setErr(null); }}>Change time</button></td>}
              </tr>
              {edit === key && (
                <tr><td colSpan={5}>
                  <div className="row" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' }}>
                    <label className="field"><span>Started (site time)</span><input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></label>
                    <label className="field" style={{ flex: 1, minWidth: 200 }}><span>Why it is being corrected</span><input value={why} onChange={(e) => setWhy(e.target.value)} /></label>
                    <button className="btn primary" disabled={!when || !why.trim()} onClick={() => save(flag, i)}>Save</button>
                    <button className="btn" onClick={() => setEdit(null)}>Cancel</button>
                  </div>
                  {err && <div className="errors" role="alert">{err.join(' ')}</div>}
                  <p className="small muted" style={{ margin: '4px 0 0' }}>Moves the end of the row before it too. The first row moves when the stop started. The old value stays in the audit log.</p>
                </td></tr>
              )}
            </Fragment>
          );
        })}</tbody>
      </table>
    </div>
  );
}
