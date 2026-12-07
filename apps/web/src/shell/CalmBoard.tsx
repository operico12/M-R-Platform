// Status board for the icon-rail layout (docs/status-board.md, "Calm board"). One header line, one summary strip, one filter row,
// the down units as the table, and the units that are up folded into one line. Colour is for status only. Pressing a down unit opens
// its panel (release, stage, ETA); the row has no buttons. The classic Board stays as it was, and TV mode still uses it.

import { STAGE_LABELS, boardPlace, currentStage, currentStandby, downSince, etaMissed, openAlerts, shiftSummary, upSince, type Asset, type BoardGroup, type BoardSub, type DownFlag, type StandbyFlag } from '@mr/core';
import { useMemo, useState } from 'react';
import { FlagSheet } from '../components/FlagSheet';
import { fmtPct } from '../format';
import { fmtHours, hoursSince, locationLabel, siteTime, unitStatus } from '../format';
import { useApp } from '../store';
import { PageHeader } from './PageHeader';
import { PillTabs } from './PillTabs';
import './calm.css';

interface Row { a: Asset; group: BoardGroup; sub: BoardSub; flag?: DownFlag; standby?: StandbyFlag; since?: string }

export function CalmBoard({ query = '' }: { query?: string }) {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const p = new URLSearchParams(query);
  const [type, setTypeState] = useState(p.get('type') ?? '');
  const [model, setModelState] = useState(p.get('model') ?? '');
  const [q, setQState] = useState(p.get('q') ?? '');
  const [open, setOpen] = useState<Asset | null>(null);
  const [showUp, setShowUp] = useState(false);
  // replaceState: a filtered board can be shared or reloaded without filling the back button.
  const sync = (t: string, m: string, s: string) => {
    const parts = new URLSearchParams(); if (t) parts.set('type', t); if (m) parts.set('model', m); if (s.trim()) parts.set('q', s.trim());
    window.history.replaceState(null, '', `#/board${parts.toString() ? `?${parts}` : ''}`);
  };
  const setType = (t: string) => { setTypeState(t); setModelState(''); sync(t, '', q); };
  const setModel = (m: string) => { setModelState(m); sync(type, m, q); };
  const setQ = (s: string) => { setQState(s); sync(type, model, s); };

  const all = useMemo<Row[]>(() => app.ds.assets.map((a) => {
    const u = unitStatus(a.id, app.flags, app.ds, app.now);
    const parked = u.status === 'parked';
    const sb = !u.flag && !parked ? currentStandby(a.id, app.standby) : undefined;
    const { group, sub } = boardPlace(u.flag, sb, parked);
    const since = u.flag ? downSince(u.flag, app.flags) : group === 'operational' ? upSince(a.id, app.flags, app.now, app.standby) : undefined;
    return { a, group, sub, flag: u.flag, standby: sb, since };
  }), [app.ds, app.flags, app.now, app.standby]);

  const types = useMemo(() => [...new Set(all.map((r) => r.a.fleet))].sort(), [all]);
  const models = useMemo(() => [...new Set(all.filter((r) => !type || r.a.fleet === type).map((r) => r.a.model))].sort(), [all, type]);
  const place = (r: Row) => (r.flag ? locationLabel(r.flag, app.ds) : '');
  const stageOf = (r: Row) => { const s = r.flag && currentStage(r.flag); return s ? STAGE_LABELS[s.stage] : 'No stage'; };
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return all.filter((r) => (!type || r.a.fleet === type) && (!model || r.a.model === model)
      && (!t || [r.a.unitNumber, r.a.model, r.flag?.reasonCode ?? '', r.flag ? stageOf(r) : '', place(r)].some((x) => x.toLowerCase().includes(t))));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, type, model, q]);

  const down = rows.filter((r) => r.group !== 'operational').sort((x, y) => Date.parse(x.since ?? x.flag!.start) - Date.parse(y.since ?? y.flag!.start));
  const up = rows.filter((r) => r.group === 'operational');
  const parked = up.filter((r) => r.sub === 'parked');
  const standby = up.filter((r) => r.sub === 'standby');
  const inUse = up.length - parked.length - standby.length;
  const unsched = down.filter((r) => r.group === 'unsched').length;
  const sched = down.length - unsched;

  const ids = useMemo(() => rows.map((r) => r.a.id), [rows]);
  const pa = useMemo(() => {
    try { return shiftSummary({ assets: app.ds.assets, flags: app.flags, smu: app.ds.smu, lifecycle: app.ds.lifecycle, rules: app.rules, now: app.now, standby: app.standby, calendar: app.ds.calendar, timeZone: tz }, ids).paToday; } catch { return null; }
  }, [app.ds, app.flags, app.rules, app.now, app.standby, tz, ids]);
  // The same count as the bell.
  const alertCount = useMemo(
    () => openAlerts(app.ruleAlerts, app.alertAnswers, app.now, app.alertSettings.snoozeDays, tz).open.length,
    [app.ruleAlerts, app.alertAnswers, app.now, app.alertSettings.snoozeDays, tz],
  );

  const stale = Date.parse(app.now) - Date.parse(app.lastSync) > 15 * 60_000;
  const hrs = (iso?: string | null) => (iso ? fmtHours(hoursSince(iso, app.now)) : '');
  const eta = (f: DownFlag) => {
    const e = f.etas.at(-1);
    if (e) return Date.parse(e.eta) < Date.parse(app.now) ? `${siteTime(e.eta, tz, true)} passed` : siteTime(e.eta, tz, true);
    return etaMissed(f, app.now) ? 'No ETA' : '—';
  };
  const bar = [
    { cls: 'in', n: inUse }, { cls: 'sb', n: standby.length }, { cls: 'pk', n: parked.length }, { cls: 'sc', n: sched }, { cls: 'un', n: unsched },
  ].filter((b) => b.n > 0);
  const note = (list: Row[]) => (list.length <= 3 ? ` (${list.map((r) => r.a.unitNumber).join(', ')})` : '');

  return (
    <div className="calm">
      <PageHeader
        title="Status board"
        meta={<>Site time {siteTime(app.now, tz)} · <span className={stale ? 'is-stale' : undefined} title={stale ? 'The data is more than 15 minutes old' : 'The data is up to date'}>Synced {siteTime(app.lastSync, tz)}</span> <button type="button" className="linkish" onClick={app.refresh}>Refresh</button></>}
        action={<a className="btn" href="#/tv" title="Full-screen wall for the shop TV: every unit on one screen, no scrolling">TV wall</a>}
      />

      <section className="cb-top" aria-label="Summary">
      <div className="cb-sum">
        <span><i className="sd sd-run" aria-hidden="true" />Up {up.length}</span>
        <span><i className="sd sd-down" aria-hidden="true" />Down {down.length}{down.length > 0 && <span className="g"> ({unsched} unscheduled, {sched} scheduled)</span>}</span>
        <span>PA today {fmtPct(pa)}</span>
        <span><a href="#/alerts">Alerts {alertCount}</a></span>
      </div>
      {rows.length > 0 && <div className="cb-bar" role="img" aria-label={`${up.length} up, ${down.length} down`}>{bar.map((b) => <span key={b.cls} className={`b-${b.cls}`} style={{ flexGrow: b.n }} />)}</div>}
      </section>

      <section className="cb-filters" aria-label="Filters">
        {types.length > 0 && <PillTabs size="sm" label="Equipment type" active={type} onPick={setType} tabs={[{ id: '', label: 'All' }, ...types.map((t) => ({ id: t, label: t }))]} />}
        <select aria-label="Model" value={model} onChange={(e) => setModel(e.target.value)}>
          <option value="">All models</option>
          {models.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <input type="search" value={q} placeholder="Find a unit, problem, stage or place" aria-label="Find a unit, problem, stage or place" onChange={(e) => setQ(e.target.value)} />
      </section>

      <section aria-label="Units down">
        {down.length === 0 ? <p className="cb-empty">{rows.length ? 'Nothing is down.' : 'No units match.'}</p> : (
          <table className="cb-table">
            <thead><tr><th>Unit</th><th>Problem</th><th>Stage</th><th>Where</th><th>Down for</th><th>ETA</th></tr></thead>
            <tbody>
              {down.map((r) => {
                const f = r.flag!;
                const late = etaMissed(f, app.now);
                return (
                  <tr key={r.a.id} className={late ? 'late' : undefined} tabIndex={0} aria-label={`${r.a.unitNumber}, down ${hrs(r.since)}. Press to release, change stage or set an ETA`}
                    onClick={() => setOpen(r.a)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(r.a); } }}>
                    <td><i className={`sd ${r.group === 'sched' ? 'sd-sched' : 'sd-down'}`} aria-label={r.group === 'sched' ? 'Scheduled' : 'Unscheduled'} />{r.a.unitNumber} <span className="g">{r.a.model}</span></td>
                    <td>{f.reasonCode}</td>
                    <td>{stageOf(r)}</td>
                    <td>{place(r)}</td>
                    <td>{hrs(r.since)}</td>
                    <td className={late ? 'eta-late' : undefined}>{eta(f)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section className="cb-up" aria-label="Units up">
        <button type="button" className="cb-upline" aria-expanded={showUp} onClick={() => setShowUp(!showUp)}>
          <span aria-hidden="true">{showUp ? '▾' : '▸'}</span>
          {inUse} operational{standby.length > 0 && ` · ${standby.length} standby${note(standby)}`}{parked.length > 0 && ` · ${parked.length} parked${note(parked)}`}
        </button>
        {showUp && (
          <div className="cb-tiles">
            {[...up].sort((x, y) => x.a.unitNumber.localeCompare(y.a.unitNumber, undefined, { numeric: true })).map((r) => (
              <a key={r.a.id} href={`#/unit/${r.a.id}`} title={`${r.a.unitNumber} · ${r.a.model}${r.since ? ` · up ${hrs(r.since)}` : ''}`}>
                <i className="sd sd-run" aria-hidden="true" />{r.a.unitNumber}<span className="g">{r.sub === 'in_use' ? hrs(r.since) : r.sub === 'standby' ? 'standby' : 'parked'}</span>
              </a>
            ))}
          </div>
        )}
      </section>

      {open && <FlagSheet asset={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
