// One event: a single down flag (docs/event-page.md). Opened by clicking a stop in the unit's Down flags table.
// Shows the stop, its repair details, event notes (technician progress, new findings) and the history of the event.

import { LOCATION_LABELS, STAGE_LABELS, buildEvents, can, eventHours, markInvestigation, stageHours, timeToFirstWrench, workOrdersForFlag } from '@mr/core';
import { useState } from 'react';
import { FlagSheet } from '../components/FlagSheet';
import { fmtHours, locationLabel, siteTime } from '../format';
import { newHref } from '../improve/describe';
import { useApp } from '../store';
import { HistoryCard, InvestigationCard, RepairDetailsCard, TechniciansCard } from './UnitScreen';

const linkBtn = { display: 'inline-flex', alignItems: 'center', textDecoration: 'none' } as const;

export function EventPage({ id }: { id: string }) {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const [sheet, setSheet] = useState(false);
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
  // One action: raising the RCA also marks the stop for investigation (Ope, 3 Dec 2026).
  const raiseRca = () => {
    if (can(app.actor, 'mark_investigation') && !(f.investigation && !f.investigation.clearedAt)) app.run(a, (ctx) => markInvestigation(ctx, f, 'RCA raised'));
    window.location.hash = newHref('rca', { kind: 'flag', unitId: a.id, flagIds: [f.id] }).replace(/^#/, '');
  };
  const hrs = (iso: string, end: string | null) => fmtHours(((end ? Date.parse(end) : Date.parse(app.now)) - Date.parse(iso)) / 3_600_000);

  return (
    <div className="stack">
      <p className="small"><a href={`#/unit/${a.id}`}>← {a.unitNumber}</a></p>
      <div className="page-head">
        <h2>{a.unitNumber} · {f.release?.system ?? f.system ?? f.reasonCode}</h2>
        <span className="muted">{multi ? <span className="status stale">◆ Multi</span> : f.type === 'scheduled' ? 'Scheduled' : 'Unscheduled'} · {f.reasonCode} · {f.state}</span>
        {real && can(app.actor, 'run_rcas') && (rcas.length
          ? <a className="btn" style={linkBtn} href={`#/rca/${rcas[0]!.id}`}>Open RCA</a>
          : <button className="btn primary" onClick={raiseRca}>Raise RCA</button>)}
        {f.state === 'open' && can(app.actor, 'set_waits', a.fleet) && <button className="btn" onClick={() => setSheet(true)}>Add flag</button>}
        {real && can(app.actor, 'create_actions') && <a className="btn" style={linkBtn} href={newHref('actions', { kind: 'flag', unitId: a.id, flagId: f.id })}>Raise action</a>}
      </div>
      {sheet && <FlagSheet asset={a} initial="flags" onClose={() => setSheet(false)} />}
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
          <RepairDetailsCard key={`d-${f.id}`} a={a} f={f} />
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
            <div className="table-wrap" style={{ maxHeight: 240 }}>
              <table>
                <thead><tr><th>Stage</th><th>From</th><th>To</th><th className="num">Time</th></tr></thead>
                <tbody>{fl.flatMap((x) => x.stages).map((s, i) => (
                  <tr key={i}><td>{STAGE_LABELS[s.stage]}{s.reason ? ` · ${s.reason}` : ''}</td><td>{siteTime(s.start, tz, true)}</td><td>{s.end ? siteTime(s.end, tz, true) : 'now'}</td><td className="num">{hrs(s.start, s.end)}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <h4>Places</h4>
            <div className="table-wrap" style={{ maxHeight: 240 }}>
              <table>
                <thead><tr><th>Place</th><th>From</th><th>To</th><th className="num">Time</th></tr></thead>
                <tbody>{fl.flatMap((x) => x.locations).map((l, i) => (
                  <tr key={i}><td>{l.kind === 'shop_line' ? locationLabel({ ...f, locations: [l] }, app.ds) : `${LOCATION_LABELS[l.kind]}${l.fieldLocation ? ` · ${l.fieldLocation}` : ''}`}</td><td>{siteTime(l.start, tz, true)}</td><td>{l.end ? siteTime(l.end, tz, true) : 'now'}</td><td className="num">{hrs(l.start, l.end)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </section>
        </div>
        <div className="stack">
          <HistoryCard a={a} f={f} flags={fl} />
        </div>
      </div>
    </div>
  );
}
