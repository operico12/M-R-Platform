// One event: a single down flag (docs/event-page.md). Opened by clicking a stop in the unit's Down flags table.
// Shows the stop, its repair details, event notes (technician progress, new findings) and the history of the event.

import { LOCATION_LABELS, STAGE_LABELS, buildEvents, can, flagDownHours, stageHours, timeToFirstWrench, workOrdersForFlag } from '@mr/core';
import { fmtHours, locationLabel, siteTime } from '../format';
import { newHref } from '../improve/describe';
import { useApp } from '../store';
import { HistoryCard, InvestigationCard, NotesCard, RepairDetailsCard, TechniciansCard } from './UnitScreen';

const linkBtn = { display: 'inline-flex', alignItems: 'center', textDecoration: 'none' } as const;

export function EventPage({ id }: { id: string }) {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const f = app.flags.find((x) => x.id === id);
  const a = f && app.ds.assets.find((x) => x.id === f.unitId);
  if (!f || !a) return <p>Event not found. <a href="#/units">Units</a></p>;

  const all = { from: f.start, to: f.end ?? app.now };
  const down = flagDownHours(f, all, app.now);
  const sh = stageHours(f, all, app.now);
  const ev = buildEvents(app.flags.filter((x) => x.unitId === a.id), app.rules, app.now).find((e) => e.flags[0]!.id === f.id);
  const ttfw = ev ? timeToFirstWrench(ev) : null;
  const wos = workOrdersForFlag(f.workOrders, app.ds.workOrders);
  const rcas = app.rcas.filter((r) => r.flagIds.includes(f.id) || r.source.flagId === f.id);
  const real = f.state === 'open' || f.state === 'released';
  const hrs = (iso: string, end: string | null) => fmtHours(((end ? Date.parse(end) : Date.parse(app.now)) - Date.parse(iso)) / 3_600_000);

  return (
    <div className="stack">
      <p className="small"><a href={`#/unit/${a.id}`}>← {a.unitNumber}</a></p>
      <div className="page-head">
        <h2>{a.unitNumber} · {f.release?.system ?? f.system ?? f.reasonCode}</h2>
        <span className="muted">{f.type === 'scheduled' ? 'Scheduled' : 'Unscheduled'} · {f.reasonCode} · {f.state}</span>
        {real && can(app.actor, 'run_rcas') && (rcas.length
          ? <a className="btn" style={linkBtn} href={`#/rca/${rcas[0]!.id}`}>Open RCA</a>
          : <a className="btn primary" style={linkBtn} href={newHref('rca', { kind: 'flag', unitId: a.id, flagIds: [f.id] })}>Raise RCA</a>)}
        {real && can(app.actor, 'create_actions') && <a className="btn" style={linkBtn} href={newHref('actions', { kind: 'flag', unitId: a.id, flagId: f.id })}>Raise action</a>}
      </div>
      <div className="trust">
        <span>Down {siteTime(f.start, tz, true)}</span>
        <span>{f.end ? `Out ${siteTime(f.end, tz, true)}` : 'Still down'}</span>
        <span>Down time {fmtHours(down)}</span>
        <span>In repair {fmtHours(sh.in_repair)}</span>
        <span>Waiting {fmtHours(down - sh.in_repair)}</span>
        <span>To first wrench {ttfw === null ? '—' : fmtHours(ttfw)}</span>
      </div>
      {f.state === 'voided' && <p className="small muted">This stop was voided{f.voidReason ? `: ${f.voidReason}` : ''}. It stays on record.</p>}

      <div className="us-grid">
        <div className="stack">
          <RepairDetailsCard key={`d-${f.id}`} a={a} f={f} />
          <TechniciansCard a={a} f={f} />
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
                <tbody>{f.stages.map((s, i) => (
                  <tr key={i}><td>{STAGE_LABELS[s.stage]}{s.reason ? ` · ${s.reason}` : ''}</td><td>{siteTime(s.start, tz, true)}</td><td>{s.end ? siteTime(s.end, tz, true) : 'now'}</td><td className="num">{hrs(s.start, s.end)}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <h4>Places</h4>
            <div className="table-wrap" style={{ maxHeight: 240 }}>
              <table>
                <thead><tr><th>Place</th><th>From</th><th>To</th><th className="num">Time</th></tr></thead>
                <tbody>{f.locations.map((l, i) => (
                  <tr key={i}><td>{l.kind === 'shop_line' ? locationLabel({ ...f, locations: [l] }, app.ds) : `${LOCATION_LABELS[l.kind]}${l.fieldLocation ? ` · ${l.fieldLocation}` : ''}`}</td><td>{siteTime(l.start, tz, true)}</td><td>{l.end ? siteTime(l.end, tz, true) : 'now'}</td><td className="num">{hrs(l.start, l.end)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </section>
        </div>
        <div className="stack">
          <NotesCard a={a} f={f} />
          <HistoryCard a={a} f={f} />
        </div>
      </div>
    </div>
  );
}
