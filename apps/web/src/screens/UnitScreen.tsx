// Unit screen parts (docs/unit-screen.md): the stop now, repair details, assigned technicians,
// investigation, notes and the unit's history. Screens call core commands only.

import {
  STAGE_LABELS, addNote, assignTechnician, assignable, clearInvestigation, technicianTotals, currentStage, lineName,
  historyBeforeEvent, historyOfEvent, parkUnit, returnToService, setRepairDetails, unassignTechnician, unitHistory, voidNote, can, hasRole,
  type Asset, type DownFlag, type HistoryItem, type LocationInterval, type RepairDetails,
} from '@mr/core';
import { useMemo, useState } from 'react';
import { FlagIcon } from '../components/FlagIcon';
import { fmtHours, fromLocalInput, hoursSince, locationLabel, siteTime, toLocalInput } from '../format';
import { newHref } from '../improve/describe';
import { useApp } from '../store';

const Errors = ({ e }: { e: string[] | null }) => (e && e.length ? <div className="errors" role="alert">{e.map((x) => <div key={x}>{x}</div>)}</div> : null);

/** The stop as it is now: problem, stage, where, ETA, waits. */
export function UnitNow({ a, f }: { a: Asset; f: DownFlag }) {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const st = currentStage(f);
  const eta = f.etas.at(-1);
  const waits = app.waits.filter((w) => w.unitId === a.id && w.state !== 'voided' && Date.parse(w.start) >= Date.parse(f.start) - 1);
  const kind = (c: string) => app.waitKinds.find((k) => k.code === c)?.label ?? c;
  return (
    <section className="card us-now">
      <h3>Now</h3>
      <dl className="us-facts">
        <div><dt>Problem</dt><dd>{f.reasonCode}</dd></div>
        <div><dt>Stage</dt><dd><FlagIcon code={st?.stage ?? 'no_stage'} /> {st ? STAGE_LABELS[st.stage] : 'No stage set'}{st && <span className="muted small"> · {fmtHours(hoursSince(st.start, app.now))}</span>}</dd></div>
        <div><dt>Where</dt><dd>{locationLabel(f, app.ds)}</dd></div>
        <div><dt>ETA</dt><dd>{eta ? <span className={Date.parse(eta.eta) < Date.parse(app.now) ? 'eta-late' : ''}>{siteTime(eta.eta, tz, true)}</span> : <span className="muted">None set</span>}</dd></div>
        <div><dt>Work orders</dt><dd>{f.workOrders.length ? f.workOrders.join(', ') : <span className="muted">None</span>}</dd></div>
      </dl>
      {waits.length > 0 && (
        <ul className="fitems us-waits">
          {waits.map((w) => (
            <li key={w.id} className={`fi-wait${w.state === 'open' ? ' fi-run' : ''}`}>
              <span className="fi-l"><FlagIcon code={w.kind} size={14} /> {kind(w.kind)}{w.note ? ` · ${w.note}` : ''}</span>
              <span className="fi-t">{fmtHours((Date.parse(w.end ?? app.now) - Date.parse(w.start)) / 3.6e6)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** System, major component, component, failure mode and findings, filled in while the stop is open. */
export function RepairDetailsCard({ a, f }: { a: Asset; f: DownFlag }) {
  const app = useApp();
  const r = f.release ?? {};
  const editable = f.state === 'open' && can(app.actor, 'update_stage', a.fleet);
  const [edit, setEdit] = useState(false);
  const [d, setD] = useState<RepairDetails>({});
  const [err, setErr] = useState<string[] | null>(null);
  // Suggestions from what the site has recorded before.
  const seen = useMemo(() => {
    const sys = new Set<string>(), maj = new Set<string>(), comp = new Set<string>(), fm = new Set<string>();
    for (const x of app.flags) {
      const q = x.release; if (!q) continue;
      if (q.system) sys.add(q.system); if (q.majorComponent) maj.add(q.majorComponent); if (q.component) comp.add(q.component);
      for (const m of q.failureModes ?? []) fm.add(m);
    }
    return { sys: [...sys].sort(), maj: [...maj].sort(), comp: [...comp].sort(), fm: [...fm].sort() };
  }, [app.flags]);
  const start = () => { setD({ system: r.system ?? f.system, majorComponent: r.majorComponent, component: r.component, failureModes: r.failureModes, findings: r.findings }); setErr(null); setEdit(true); };
  const save = () => {
    const res = app.run(a, (ctx) => setRepairDetails(ctx, f, d));
    if (res.ok) setEdit(false); else setErr(res.errors);
  };
  const field = (label: string, key: 'system' | 'majorComponent' | 'component', list: string[]) => (
    <label className="field"><span>{label}</span>
      <input list={`us-${key}`} value={(d[key] as string) ?? ''} onChange={(e) => setD({ ...d, [key]: e.target.value })} maxLength={200} />
      <datalist id={`us-${key}`}>{list.map((x) => <option key={x} value={x} />)}</datalist>
    </label>
  );
  return (
    <section className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h3>Repair details</h3>
        {editable && !edit && <button className="btn" onClick={start}>Edit</button>}
      </div>
      {!edit ? (
        <dl className="us-facts">
          <div><dt>System</dt><dd>{r.system ?? f.system ?? <span className="muted">Not yet</span>}</dd></div>
          <div><dt>Major component</dt><dd>{r.majorComponent ?? <span className="muted">Not yet</span>}</dd></div>
          <div><dt>Component</dt><dd>{r.component ?? <span className="muted">Not yet</span>}</dd></div>
          <div><dt>Failure mode</dt><dd>{r.failureModes?.length ? r.failureModes.join(', ') : <span className="muted">Not yet</span>}</dd></div>
          <div><dt>Findings</dt><dd>{r.findings ?? <span className="muted">None</span>}</dd></div>
          {f.state === 'released' && r.repairSummary && <div><dt>Repair</dt><dd>{r.repairSummary}</dd></div>}
        </dl>
      ) : (
        <div className="stack">
          {field('System', 'system', seen.sys)}
          {field('Major component', 'majorComponent', seen.maj)}
          {field('Component', 'component', seen.comp)}
          <label className="field"><span>Failure mode</span>
            <input list="us-fm" value={d.failureModes?.[0] ?? ''} onChange={(e) => setD({ ...d, failureModes: e.target.value ? [e.target.value] : [] })} maxLength={200} />
            <datalist id="us-fm">{seen.fm.map((x) => <option key={x} value={x} />)}</datalist>
          </label>
          <label className="field"><span>Findings</span><textarea rows={3} value={d.findings ?? ''} onChange={(e) => setD({ ...d, findings: e.target.value })} maxLength={2000} /></label>
          <Errors e={err} />
          <div className="row"><button className="btn primary" onClick={save}>Save details</button><button className="btn" onClick={() => setEdit(false)}>Cancel</button></div>
        </div>
      )}
      {!editable && f.state === 'open' && <p className="small muted">Technicians, supervisors in this area, reliability engineers and superintendents fill these in.</p>}
    </section>
  );
}

/**
 * People on the event, with the hours each has put in. Several people can be on at different times, and the same person can be put on and
 * taken off again. The time of putting on or taking off can be changed from "now" (Ope, 3 Dec 2026).
 */
export function TechniciansCard({ a, f, flags }: { a: Asset; f: DownFlag; flags?: DownFlag[] }) {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const evIds = new Set((flags && flags.length ? flags : [f]).map((x) => x.id));
  const mine = app.assignments.filter((x) => x.downFlagId && evIds.has(x.downFlagId) && x.state !== 'voided');
  const on = mine.filter((x) => x.state === 'open');
  const totals = technicianTotals(mine, app.now);
  const may = f.state === 'open' && can(app.actor, 'assign_technicians', a.fleet);
  const pickable = assignable(app.users, app.now).filter((p) => !on.some((x) => x.userId === p.id));
  const [who, setWho] = useState('');
  const [when, setWhen] = useState('');
  const [offId, setOffId] = useState<string | null>(null);
  const [offWhen, setOffWhen] = useState('');
  const [err, setErr] = useState<string[] | null>(null);
  const assign = () => {
    const r = app.runAssignments(a, (ctx, list) => assignTechnician(ctx, list, who, when ? fromLocalInput(when, tz) : undefined));
    if (r.ok) { setWho(''); setWhen(''); setErr(null); } else setErr(r.errors);
  };
  const off = (id: string) => {
    const r = app.runAssignments(a, (ctx, list) => unassignTechnician(ctx, list, id, offWhen ? fromLocalInput(offWhen, tz) : undefined));
    if (r.ok) { setOffId(null); setOffWhen(''); setErr(null); } else setErr(r.errors);
  };
  return (
    <section className="card">
      <h3>Technicians</h3>
      {totals.length === 0 ? <p className="small muted">Nobody assigned{f.state === 'open' ? ' yet' : ''}.</p> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Technician</th><th className="num">Hours</th><th className="num">Stints</th><th>On it</th><th /></tr></thead>
            <tbody>
              {totals.map((t) => {
                const open = on.find((x) => x.userId === t.userId);
                return (
                  <tr key={t.userId}>
                    <td><FlagIcon code="LABOUR" /> <strong>{app.userName(t.userId)}</strong></td>
                    <td className="num">{fmtHours(t.hours)}</td>
                    <td className="num">{t.sessions}</td>
                    <td className="small">{open ? `since ${siteTime(open.start, tz, true)}` : <span className="muted">off</span>}</td>
                    <td>{may && open && (offId === open.id ? (
                      <span className="row" style={{ gap: 6 }}>
                        <input type="datetime-local" value={offWhen} onChange={(e) => setOffWhen(e.target.value)} max={toLocalInput(app.now, tz)} aria-label="Taken off at (blank for now)" />
                        <button className="btn primary" onClick={() => off(open.id)}>Take off</button>
                        <button className="linklike small" onClick={() => setOffId(null)}>Cancel</button>
                      </span>
                    ) : <button className="linklike small" onClick={() => { setOffId(open.id); setOffWhen(''); }}>Take off</button>)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot><tr><td><strong>Total</strong></td><td className="num"><strong>{fmtHours(totals.reduce((t, x) => t + x.hours, 0))}</strong></td><td /><td /><td /></tr></tfoot>
          </table>
        </div>
      )}
      {may && (
        <div className="stack" style={{ marginTop: 8 }}>
          <div className="row">
            <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Person to assign">
              <option value="">Choose a person…</option>
              {pickable.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <button className="btn primary" disabled={!who} onClick={assign}>Assign</button>
          </div>
          <label className="field small"><span>Started (site time, blank for now)</span>
            <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} max={toLocalInput(app.now, tz)} />
          </label>
        </div>
      )}
      {f.state === 'open' && !may && <p className="small muted">Supervisors in this area, reliability engineers and superintendents assign people.</p>}
      <Errors e={err} />
    </section>
  );
}

/** A stop marked for investigation. Marking happens when an RCA is raised (one action, Ope 3 Dec 2026); here it is read, and cleared with a reason. */
export function InvestigationCard({ a, f }: { a: Asset; f: DownFlag }) {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const inv = f.investigation && !f.investigation.clearedAt ? f.investigation : undefined;
  const may = can(app.actor, 'mark_investigation');
  const [reason, setReason] = useState('');
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string[] | null>(null);
  if (!inv) return null;
  const clear = () => {
    const r = app.run(a, (ctx) => clearInvestigation(ctx, f, reason));
    if (r.ok) { setReason(''); setOpen(false); setErr(null); } else setErr(r.errors);
  };
  return (
    <section className="card us-inv-on">
      <h3>Investigation</h3>
      <p className="small"><strong>Marked for investigation</strong> by {app.userName(inv.by)}, {siteTime(inv.at, tz, true)}: {inv.reason}</p>
      {may && !open && <button className="btn" onClick={() => setOpen(true)}>Clear the mark</button>}
      {may && open && (
        <div className="stack">
          <label className="field"><span>Why it is not needed</span><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></label>
          <div className="row"><button className="btn primary" disabled={!reason.trim()} onClick={clear}>Clear</button><button className="btn" onClick={() => setOpen(false)}>Cancel</button></div>
        </div>
      )}
      <Errors e={err} />
    </section>
  );
}

function placeOf(l: LocationInterval | undefined, lines: { id: string }[]): string {
  if (!l) return '';
  if (l.kind === 'shop_line') { const x = lines.find((s) => s.id === l.shopLineId); return x ? lineName(x as never) : 'a shop line'; }
  if (l.kind === 'field') return l.fieldLocation ? `the field (${l.fieldLocation})` : 'the field';
  if (l.kind === 'towing') return 'towing';
  if (l.kind === 'shop_yard') return 'the shop yard';
  return l.functionalLocation ?? 'in place';
}

/** One tab for the event: write a note (progress, a finding, anything the next person should know) and read the whole history. Notes belong to the event (docs/event-page.md). */
export function HistoryCard({ a, f, flags }: { a: Asset; f: DownFlag; flags?: DownFlag[] }) {
  const span = flags && flags.length ? flags : [f];
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const may = can(app.actor, 'add_notes') && (f.state === 'open' || f.state === 'released');
  const [text, setText] = useState('');
  const [err, setErr] = useState<string[] | null>(null);
  const [voiding, setVoiding] = useState<string | null>(null);
  const [why, setWhy] = useState('');
  // One kind of note (Ope, 3 Dec 2026: no reason for repair note and comment to be separate). Old comments still read as notes.
  const add = () => { const r = app.runNotes(a, (ctx, notes) => addNote(ctx, notes, { kind: 'repair', text, flagId: f.id })); if (r.ok) { setText(''); setErr(null); } else setErr(r.errors); };
  const doVoid = (id: string) => { const r = app.runNotes(a, (ctx, notes) => voidNote(ctx, notes, id, why)); if (r.ok) { setVoiding(null); setWhy(''); setErr(null); } else setErr(r.errors); };
  const noteBy = (id: string) => app.notes.find((n) => n.id === id)?.by;
  const [all, setAll] = useState(false);
  const allItems = useMemo(() => unitHistory({
    unitId: a.id, flags: app.flags, standby: app.standby, waits: app.waits, assignments: app.assignments, notes: app.notes, lifecycle: app.ds.lifecycle, actions: app.actions, rcas: app.rcas, now: app.now,
  }), [a.id, app.flags, app.standby, app.waits, app.assignments, app.notes, app.ds.lifecycle, app.actions, app.rcas, app.now]);
  const items = historyOfEvent(allItems, span, app.now);
  const before = historyBeforeEvent(allItems, span);
  const [allBefore, setAllBefore] = useState(false);
  const [only, setOnly] = useState<'all' | 'stops' | 'notes' | 'standby'>('all');
  const group = (k: HistoryItem['kind']) => (k === 'note' ? 'notes' : k === 'standby' || k === 'standby_end' || k === 'parked' || k === 'parked_end' ? 'standby' : 'stops');
  const picked = only === 'all' ? items : items.filter((h) => group(h.kind) === only);
  const shown = all ? picked : picked.slice(0, 40);
  const pickedBefore = only === 'all' ? before : before.filter((h) => group(h.kind) === only);
  const shownBefore = allBefore ? pickedBefore : pickedBefore.slice(0, 25);
  const wait = (c?: string) => app.waitKinds.find((k) => k.code === c)?.label ?? c ?? '';
  const sb = (c?: string) => app.standbyReasons.find((k) => k.code === c)?.label ?? c ?? '';
  const who = (id?: string) => (!id ? '' : id === app.actor.userId ? 'You' : app.userName(id));
  const say = (h: HistoryItem): { icon: string; text: string; tone: string } => {
    switch (h.kind) {
      case 'down': return { icon: h.code ?? 'unscheduled', text: `Marked down${h.code === 'scheduled' ? ' (scheduled)' : ''}: ${h.text}`, tone: h.code === 'scheduled' ? 'sched' : 'down' };
      case 'proposed': return { icon: 'proposed', text: `Down proposed: ${h.text}`, tone: 'warn' };
      case 'stage': return { icon: h.code ?? 'no_stage', text: `Stage: ${STAGE_LABELS[h.code as keyof typeof STAGE_LABELS] ?? h.code}`, tone: 'info' };
      case 'move': return { icon: h.location?.kind ?? 'field', text: `Moved to ${placeOf(h.location, app.ds.shopLines)}`, tone: 'info' };
      case 'eta': return { icon: 'eta', text: `ETA set: ${h.text ? siteTime(h.text, tz, true) : ''}`, tone: 'info' };
      case 'release': return { icon: 'in_use', text: `Marked operational, up again after ${fmtHours(h.hours)} down`, tone: 'run' };
      case 'void': return { icon: 'alert', text: `Stop voided${h.text ? `: ${h.text}` : ''}`, tone: 'muted' };
      case 'investigate': return { icon: 'alert', text: `Marked for investigation: ${h.text}`, tone: 'warn' };
      case 'investigate_clear': return { icon: 'alert', text: `Investigation mark cleared: ${h.text}`, tone: 'muted' };
      case 'standby': return { icon: h.code ?? 'standby', text: `Standby: ${sb(h.code)}${h.text ? ` · ${h.text}` : ''}`, tone: 'standby' };
      case 'standby_end': return { icon: 'standby', text: `Standby ended (${sb(h.code)}, ${fmtHours(h.hours)})`, tone: 'muted' };
      case 'parked': return { icon: 'parked', text: 'Parked', tone: 'muted' };
      case 'parked_end': return { icon: 'parked', text: `Back from parked after ${fmtHours(h.hours)}`, tone: 'muted' };
      case 'wait': return { icon: h.code ?? 'OTHER', text: `Waiting: ${wait(h.code)}${h.text ? ` · ${h.text}` : ''}`, tone: 'sched' };
      case 'wait_end': return { icon: h.code ?? 'OTHER', text: `${wait(h.code)} wait ended (${fmtHours(h.hours)})`, tone: 'muted' };
      case 'assign': return { icon: 'LABOUR', text: `Assigned: ${app.userName(h.code ?? '')}`, tone: 'info' };
      case 'unassign': return { icon: 'LABOUR', text: `${app.userName(h.code ?? '')} off the unit (${fmtHours(h.hours)})`, tone: 'muted' };
      case 'action': return { icon: 'TOOLS', text: `Action raised: ${h.text}`, tone: 'info' };
      case 'rca': return { icon: 'alert', text: `RCA started: ${h.text}`, tone: 'warn' };
      case 'note': return { icon: 'TOOLS', text: `Note: ${h.text}`, tone: 'note' };
      default: return { icon: 'OTHER', text: h.kind, tone: 'info' };
    }
  };
  const rows = (list: HistoryItem[]) => (
    <ol className="us-history">
      {list.map((h, i) => {
        const x = say(h);
        return (
          <li key={`${h.refId}-${h.kind}-${i}`} className={`uh-${x.tone}${h.voided ? ' us-voided' : ''}`}>
            <span className="uh-time small muted">{siteTime(h.at, tz, true)}</span>
            <span className="uh-icon"><FlagIcon code={x.icon} size={14} /></span>
            <span className="uh-text">{x.text}{h.by && <span className="muted small"> · {who(h.by)}</span>}
              {h.kind === 'note' && !h.voided && ((noteBy(h.refId) === app.actor.userId && may) || hasRole(app.actor, 'superintendent')) && (voiding === h.refId ? (
                <span className="row"><input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Why it is wrong" aria-label="Reason" /><button className="btn" disabled={!why.trim()} onClick={() => doVoid(h.refId)}>Void</button><button className="linklike small" onClick={() => setVoiding(null)}>Cancel</button></span>
              ) : <button className="linklike small" style={{ marginLeft: 8 }} onClick={() => { setVoiding(h.refId); setWhy(''); }}>Void</button>)}
            </span>
          </li>
        );
      })}
    </ol>
  );
  const [tab, setTab] = useState<'event' | 'history' | 'earlier'>('event');
  // Chat-style notes (Ope, 3 Dec 2026): oldest first, author and time under each bubble, composer at the bottom.
  const canVoid = (h: HistoryItem) => !h.voided && ((noteBy(h.refId) === app.actor.userId && may) || hasRole(app.actor, 'superintendent'));
  const bubbles = (list: HistoryItem[], empty: string) => {
    const ns = list.filter((h) => h.kind === 'note').sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
    if (!ns.length) return <p className="small muted">{empty}</p>;
    return (
      <div className="us-bubbles">
        {ns.map((h) => (
          <div key={h.refId} className={h.voided ? 'us-voided' : undefined}>
            <div className="us-bubble">{h.text}</div>
            <div className="small muted us-bubble-meta">
              {who(h.by)} • {siteTime(h.at, tz, true)}
              {canVoid(h) && (voiding === h.refId ? (
                <span className="row" style={{ display: 'inline-flex', marginLeft: 8 }}><input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Why it is wrong" aria-label="Reason" /><button className="btn" disabled={!why.trim()} onClick={() => doVoid(h.refId)}>Void note</button><button className="linklike small" onClick={() => setVoiding(null)}>Cancel</button></span>
              ) : <button className="linklike small" style={{ marginLeft: 8 }} onClick={() => { setVoiding(h.refId); setWhy(''); }}>Void</button>)}
            </div>
          </div>
        ))}
      </div>
    );
  };
  return (
    <section className="card">
      <h3>Notes</h3>
      <div className="us-tabs" role="tablist">
        {([['event', 'Event notes'], ['history', 'History'], ['earlier', 'Earlier notes']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : undefined} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === 'event' && (
        <>
          {bubbles(items, 'No notes on this event yet.')}
          {may ? (
            <div className="us-composer">
              <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Start typing a note" aria-label="Note" />
              <div style={{ textAlign: 'right' }}><button className="btn primary" disabled={!text.trim()} onClick={add}>Save note</button></div>
            </div>
          ) : <p className="small muted">Technicians, supervisors, reliability engineers and superintendents add notes.</p>}
          <Errors e={err} />
        </>
      )}
      {tab === 'history' && (
        <>
          <div className="chips" role="radiogroup" aria-label="Show" style={{ marginBottom: 8 }}>
            {([['all', 'All'], ['stops', 'Stops and repairs'], ['notes', 'Notes'], ['standby', 'Standby and parked']] as const).map(([k, l]) => (
              <button key={k} type="button" className="chip" aria-pressed={only === k} onClick={() => setOnly(k)}>{l}</button>
            ))}
          </div>
          {picked.length === 0 ? <p className="small muted">Nothing recorded on this event yet.</p> : rows(shown)}
          {picked.length > 40 && <button className="linklike small" onClick={() => setAll(!all)}>{all ? 'Show less' : `Show all ${picked.length}`}</button>}
          <h4 style={{ marginTop: 16 }}>Before this event</h4>
          <p className="small muted" style={{ marginTop: 0 }}>What happened to {a.unitNumber} earlier, newest first (up to {before.length >= 250 ? '250' : 'all'} items).</p>
          {pickedBefore.length === 0 ? <p className="small muted">Nothing earlier on record.</p> : rows(shownBefore)}
          {pickedBefore.length > 25 && <button className="linklike small" onClick={() => setAllBefore(!allBefore)}>{allBefore ? 'Show less' : `Show all ${pickedBefore.length}`}</button>}
        </>
      )}
      {tab === 'earlier' && bubbles(before, `No earlier notes on ${a.unitNumber}.`)}
      {tab !== 'event' && <Errors e={err} />}
    </section>
  );
}

/** Park a unit, or return it to service (docs/parked.md). For supervisors and up. */
export function ParkControl({ a, onDone }: { a: Asset; onDone?: () => void }) {
  const app = useApp();
  const parked = unitIsParked(app.ds.lifecycle, a.id, app.now);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string[] | null>(null);
  if (!can(app.actor, 'set_lifecycle', a.fleet)) return null;
  const go = () => {
    const r = app.runLifecycle(a, (c) => (parked ? returnToService(c, { reason }) : parkUnit(c, { reason })));
    if (r.ok) { setOpen(false); setReason(''); setErr(null); onDone?.(); } else setErr(r.errors);
  };
  if (!open) return <button className="btn" onClick={() => setOpen(true)}>{parked ? 'Return to service' : 'Park unit'}</button>;
  return (
    <span className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
      <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={parked ? 'Note (optional)' : 'Why it is parked'} aria-label={parked ? 'Note' : 'Why it is parked'} maxLength={300} autoFocus />
      <button className="btn primary" disabled={!parked && !reason.trim()} onClick={go}>{parked ? 'Return to service' : 'Park'}</button>
      <button className="linklike small" onClick={() => { setOpen(false); setErr(null); }}>Cancel</button>
      <Errors e={err} />
    </span>
  );
}

const unitIsParked = (lifecycle: { assetId: string; status: string; start: string; end: string | null }[], unitId: string, now: string) =>
  lifecycle.some((l) => l.assetId === unitId && l.status !== 'active' && Date.parse(l.start) <= Date.parse(now) && (!l.end || Date.parse(now) < Date.parse(l.end)));
