// Fleet status board (plan 4.2, Figure 1, docs/status-board.md). Three statuses (Ope, 29 Oct 2026):
// operational, scheduled down, unscheduled down. Every unit is a table row listing what is open on it
// and for how long (Ope, 31 Oct 2026). Readable from 3 metres in TV mode.

import {
  ALERT_PLAIN, BOARD_SUB_LABELS, STAGE_LABELS, can, endStandby, endWait, returnToService, sortAlerts, activeAlerts, boardCounts, boardFilterFromQuery, boardFilterToQuery, boardPlace, currentStandby,
  currentStage, currentLocation, downAge, etaMissed, openAlerts, downSince, filterBoard, lineTimers, lineName, shiftSummary, openWaits, stageSince, subKey, toggleIn, upSince, waitBreakdown,
  type Alert, type Asset, type BoardFilter, type BoardGroup, type BoardSub, type DownFlag, type StandbyFlag,
} from '@mr/core';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FlagIcon } from '../components/FlagIcon';
import { fmtPct } from '../format';
import { fmtHours, hoursSince, locationLabel, siteTime, unitStatus } from '../format';
import { useApp } from '../store';

// Ope, 29 Oct 2026: four tiles on top (these three and Alerts). Parked is a tag under any of them;
// the alerts list replaces the downline queue at the bottom.
const GROUPS: { group: BoardGroup; word: string; empty: string }[] = [
  { group: 'operational', word: 'Operational', empty: 'No units are operational.' },
  { group: 'unsched', word: 'Unscheduled down', empty: 'Nothing is down unscheduled.' },
  { group: 'sched', word: 'Scheduled down', empty: 'Nothing is scheduled down.' },
];
const TILES = GROUPS;
const NO_READING_HOURS = 14;
// Alerts already shown another way on the card: the ETA line, the proposal line, the reading line, the stage line.
const SHOWN_ELSEWHERE = new Set<Alert['kind']>(['no_eta', 'eta_passed', 'proposal_unconfirmed', 'no_smu_reading', 'waiting_line', 'waiting_parts']);

interface Row {
  unitId: string; unitNumber: string; model: string; group: BoardGroup; sub: BoardSub; text?: string;
  a: Asset; flag?: DownFlag; standby?: StandbyFlag; proposal?: DownFlag; since?: string;
  noReadingSince?: string | null; lastPlace?: string; alerts: Alert[]; stageLate: boolean; busy: boolean; parked: boolean; parkedSince?: string;
}

export function Board({ tv, query = '' }: { tv: boolean; query?: string }) {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const [filter, setFilterState] = useState<BoardFilter>(() => boardFilterFromQuery(query));
  // Equipment type (the unit's fleet: haul trucks, dozers, graders, drills ...), chosen above the models (Ope, 3 Dec 2026).
  const [type, setTypeState] = useState<string>(() => new URLSearchParams(query).get('type') ?? '');
  // Group the table by model or by the shop line a down unit is in (Ope, 4 Dec 2026).
  const [groupBy, setGroupByState] = useState<'none' | 'model' | 'line'>(() => { const g = new URLSearchParams(query).get('group'); return g === 'model' || g === 'line' ? g : 'none'; });
  const [tip, setTip] = useState(false);
  const [opRows, setOpRows] = useState(false);
  const sync = (f: BoardFilter, t: string, g: 'none' | 'model' | 'line' = groupBy) => {
    const parts = [boardFilterToQuery(f), t ? `type=${encodeURIComponent(t)}` : '', g !== 'none' ? `group=${g}` : ''].filter(Boolean).join('&');
    // replaceState: a filtered board can be shared or reloaded without filling the back button.
    window.history.replaceState(null, '', `#/${tv ? 'tv' : 'board'}${parts ? `?${parts}` : ''}`);
  };
  const setFilter = (f: BoardFilter) => { setFilterState(f); sync(f, type); };
  const setGroupBy = (g: 'none' | 'model' | 'line') => { setGroupByState(g); sync(filter, type, g); };
  const setType = (t: string) => { setTypeState(t); const f = { ...filter, models: [] }; setFilterState(f); sync(f, t); };

  const alerts = useMemo(
    () => activeAlerts({ assets: app.ds.assets, flags: app.flags, smu: app.ds.smu, rules: app.rules, calendar: app.ds.calendar, now: app.now }),
    [app.ds, app.flags, app.rules, app.now],
  );
  const sbLabel = (code: string) => app.standbyReasons.find((x) => x.code === code)?.label ?? code;
  const waitLabel = (code: string) => app.waitKinds.find((x) => x.code === code)?.label ?? code;
  // One press ends a standby flag or a wait tag from the board (docs/standby.md, docs/wait-tags.md). The row does not open.
  const [endError, setEndError] = useState<string | null>(null);

  const allRows = useMemo<Row[]>(() => {
    const lastReading = new Map<string, string>();
    for (const r of app.ds.smu) lastReading.set(r.unitId, r.at);
    return app.ds.assets.map((a) => {
      const u = unitStatus(a.id, app.flags, app.ds, app.now);
      const flag = u.flag;
      const parked = u.status === 'parked';
      // Down wins over standby (docs/standby.md).
      const sb = !flag && !parked ? currentStandby(a.id, app.standby) : undefined;
      const { group, sub } = boardPlace(flag, sb, parked);
      const isParked = parked;
      const parkedSince = parked ? app.ds.lifecycle.filter((l) => l.assetId === a.id && l.status !== 'active' && !l.end).map((l) => l.start).sort().at(-1) : undefined;
      const proposal = !flag && !parked ? app.flags.find((f) => f.unitId === a.id && f.state === 'proposed') : undefined;
      const last = lastReading.get(a.id);
      const noReadingSince = group === 'operational' && !parked && (!last || hoursSince(last, app.now) > NO_READING_HOURS) ? (last ?? null) : undefined;
      const since = flag ? downSince(flag, app.flags) : group === 'operational' ? upSince(a.id, app.flags, app.now, app.standby) : undefined;
      // Last place it was repaired (the location of its latest released flag), shown for an operational unit; nothing when there is none.
      const lastFlag = !flag ? app.flags.filter((f) => f.unitId === a.id && f.state === 'released' && f.end).sort((x, y) => Date.parse(y.end!) - Date.parse(x.end!))[0] : undefined;
      const lastLoc = lastFlag ? currentLocation(lastFlag) : undefined;
      const lastPlace = lastFlag && lastLoc && lastLoc.kind !== 'field' ? `Last: ${locationLabel(lastFlag, app.ds)}` : undefined;
      const mine = alerts.filter((x) => x.unitId === a.id);
      const stageLate = mine.some((x) => x.kind === 'waiting_line' || x.kind === 'waiting_parts');
      const text = flag
        ? `${flag.reasonCode} ${locationLabel(flag, app.ds)} ${openWaits(a.id, app.waits).map((w) => `waiting ${waitLabel(w.kind)}`).join(' ')}`
        : sb ? `standby ${sbLabel(sb.reasonCode)}` : proposal ? `proposed ${proposal.reasonCode}` : undefined;
      const shownAlerts = mine.filter((x) => !SHOWN_ELSEWHERE.has(x.kind));
      const busy = Boolean(sb || proposal || isParked || noReadingSince !== undefined || shownAlerts.length);
      return { unitId: a.id, unitNumber: a.unitNumber, model: a.model, lastPlace, group, sub, text: isParked ? `${text ?? ''} parked` : text, a, flag, standby: sb, proposal, since, noReadingSince, alerts: shownAlerts, stageLate, busy, parked: isParked, parkedSince };
    });
  }, [app.ds, app.flags, app.now, app.standby, app.standbyReasons, app.waits, app.waitKinds, alerts]);

  const rows = useMemo(() => (type ? allRows.filter((r) => r.a.fleet === type) : allRows), [allRows, type]);
  const types = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of allRows) m.set(r.a.fleet, (m.get(r.a.fleet) ?? 0) + 1);
    return [...m].sort((x, y) => x[0].localeCompare(y[0]));
  }, [allRows]);
  const counts = boardCounts(rows, filter);
  const total = Object.values(counts.groups).reduce((s, n) => s + n, 0);
  const shown = filterBoard(rows, filter);
  const models = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.model, (m.get(r.model) ?? 0) + 1);
    return [...m].sort((x, y) => x[0].localeCompare(y[0]));
  }, [rows]);

  // A missing reading is shown on the unit's row, not counted as an alert.
  const alertList = useMemo(() => sortAlerts(alerts.filter((a) => a.kind !== 'no_smu_reading')), [alerts]);
  const alertCount = alertList.length;
  const alertKinds = Object.entries(alertList.reduce<Record<string, number>>((m, a) => ({ ...m, [a.kind]: (m[a.kind] ?? 0) + 1 }), {}));
  const ruleAlertCount = useMemo(
    () => openAlerts(app.ruleAlerts, app.alertAnswers, app.now, app.alertSettings.snoozeDays, tz).open.length,
    [app.ruleAlerts, app.alertAnswers, app.now, app.alertSettings.snoozeDays, tz],
  );
  const ids = useMemo(() => rows.map((r) => r.unitId), [rows]);
  const shift = useMemo(() => {
    try {
      return shiftSummary({ assets: app.ds.assets, flags: app.flags, smu: app.ds.smu, lifecycle: app.ds.lifecycle, rules: app.rules, now: app.now, standby: app.standby, calendar: app.ds.calendar, timeZone: tz }, ids);
    } catch { return null; }
  }, [app.ds, app.flags, app.rules, app.now, app.standby, tz, ids]);
  const lines = useMemo(() => lineTimers(app.ds.shopLines, app.flags, app.ds.closures, app.now), [app.ds.shopLines, app.ds.closures, app.flags, app.now]);
  const unitOf = (id: string) => app.ds.assets.find((a) => a.id === id);
  const toAlerts = () => document.getElementById('board-alerts')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const tech = app.actor.role === 'technician';
  const filtered = filter.groups.length > 0 || filter.subs.length > 0 || filter.models.length > 0 || filter.q.trim() !== '';
  const clear = () => setFilter({ groups: [], subs: [], models: [], q: '' });

  const byNumber = (x: Row, y: Row) => x.unitNumber.localeCompare(y.unitNumber, undefined, { numeric: true });
  const longest = (x: Row, y: Row) => Date.parse(x.since ?? x.flag!.start) - Date.parse(y.since ?? y.flag!.start);
  const opOrder = (x: Row, y: Row) => {
    // Something open first: standby longest first, then other open items, then in use by unit number.
    const rank = (r: Row) => (r.standby ? 0 : r.parked ? 2 : r.busy ? 1 : 3);
    if (rank(x) !== rank(y)) return rank(x) - rank(y);
    if (x.standby && y.standby) return Date.parse(x.standby.start) - Date.parse(y.standby.start);
    return byNumber(x, y);
  };
  const inGroup = (g: BoardGroup) => shown.filter((r) => r.group === g).sort(g === 'operational' ? opOrder : longest);
  // Sub-statuses of a status with a count, largest first.
  const subsOf = (g: BoardGroup) => Object.entries(counts.subs)
    .filter(([k]) => k.startsWith(`${g}:`))
    .map(([k, n]) => ({ key: k, sub: k.slice(g.length + 1) as BoardSub, n }))
    .sort((x, y) => y.n - x.n || BOARD_SUB_LABELS[x.sub].localeCompare(BOARD_SUB_LABELS[y.sub]));
  // A click opens the unit's own screen (docs/unit-screen.md); flag down and updates are there.
  // Clicking a unit goes straight to its page (Ope, 3 Dec 2026). Mark down, flags, release and the rest live there, not on the board.
  const open = (a: Asset) => { if (!tv) window.location.hash = a.assetClass === 'fixed_plant' ? '#/plant' : `#/unit/${a.id}`; };
  const hrs = (iso?: string | null) => (iso ? fmtHours(hoursSince(iso, app.now)) : '');
  const pct = (n: number) => (total ? `${Math.round((n / total) * 100)}%` : '');
  const groups = GROUPS;
  const bar = [
    { key: 'operational:in_use', cls: 'fb-run', word: 'in use' },
    { key: 'operational:standby', cls: 'fb-standby', word: 'on standby' },
    { key: 'operational:parked', cls: 'fb-parked', word: 'parked' },
  ].map((b) => ({ ...b, n: counts.subs[b.key] ?? 0 }))
    .concat([
      { key: 'sched', cls: 'fb-sched', word: 'scheduled down', n: counts.groups.sched },
      { key: 'unsched', cls: 'fb-down', word: 'unscheduled down', n: counts.groups.unsched },
    ]);

  // One table row per unit (Ope, 31 Oct 2026). The Flags column lists only what takes time from the unit,
  // one sub-row each with its hours: wait tags of the stop for a down unit; standby, parked or a proposal when up.
  const report = (res: { ok: boolean; errors?: string[] }) => setEndError(res.ok ? null : (res.errors ?? ['That could not be done.']).join(' '));
  type Item = { key: string; code: string; label: string; time: string; running: boolean; cls: string; end?: () => void; endWhat?: string; endText?: string };
  const items = (r: Row): Item[] => {
    const out: Item[] = [];
    const f = r.flag;
    if (f) {
      const from = Date.parse(r.since ?? f.start);
      // Only waits still running (Ope, 3 Dec 2026): an ended one is history, kept on the event page.
      const stop = app.waits.filter((w) => w.unitId === r.unitId && w.state === 'open' && !w.end && Date.parse(w.start) >= from)
        .sort((x, y) => (Date.parse(y.end ?? app.now) - Date.parse(y.start)) - (Date.parse(x.end ?? app.now) - Date.parse(x.start)));
      for (const w of stop) {
        const h = ((w.end ? Date.parse(w.end) : Date.parse(app.now)) - Date.parse(w.start)) / 3_600_000;
        const canEnd = !w.end && !tv && can(app.actor, 'set_waits', r.a.fleet);
        out.push({
          key: w.id, code: w.kind, label: `${waitLabel(w.kind)}${w.note ? ` · ${w.note}` : ''}`, time: fmtHours(h), running: !w.end, cls: 'fi-wait',
          ...(canEnd ? { endWhat: waitLabel(w.kind), end: () => report(app.runWaits(r.a, (c) => endWait(c, w.id, new Date().toISOString()))) } : {}),
        });
      }
    } else {
      if (r.standby) {
        const sb = r.standby;
        const canEnd = !tv && can(app.actor, 'set_standby', r.a.fleet);
        out.push({
          key: 'sb', code: sb.reasonCode, label: `Standby: ${sbLabel(sb.reasonCode)}`, time: hrs(sb.start), running: true, cls: 'fi-standby',
          ...(canEnd ? { endWhat: sbLabel(sb.reasonCode), end: () => report(app.runStandby(r.a, (c) => endStandby(c, sb.id, new Date().toISOString()))) } : {}),
        });
      }
      if (r.proposal) out.push({ key: 'pr', code: 'proposed', label: `Down proposed: ${r.proposal.reasonCode}`, time: hrs(r.proposal.enteredAt), running: true, cls: 'fi-warn' });
    }
    if (r.parked) {
      const canReturn = !tv && can(app.actor, 'set_lifecycle', r.a.fleet);
      out.push({
        key: 'pk', code: 'parked', label: 'Parked', time: hrs(r.parkedSince), running: true, cls: 'fi-parked',
        ...(canReturn ? { endText: 'Return to service', endWhat: 'parked', end: () => report(app.runLifecycle(r.a, (c) => returnToService(c, {}))) } : {}),
      });
    }
    return out;
  };
  // Hours of the stop with at least one wait open (overlaps counted once, KPI-046).
  const waitingOf = (r: Row) => {
    if (!r.flag || !r.since) return 0;
    const stop = app.waits.filter((w) => w.unitId === r.unitId && Date.parse(w.start) >= Date.parse(r.since!));
    return waitBreakdown(stop, { from: r.since, to: app.now }, app.now).waiting;
  };
  const STATUS_WORD: Record<BoardGroup, string> = { operational: 'Operational', unsched: 'Unscheduled', sched: 'Scheduled' };
  const etaCell = (f?: DownFlag) => {
    if (!f) return <span className="muted">—</span>;
    const eta = f.etas.at(-1);
    if (eta) {
      const late = Date.parse(eta.eta) < Date.parse(app.now);
      return <span className={late ? 'eta-late' : ''}>{siteTime(eta.eta, tz, true)}{late && <span className="bt-sub">⚠ passed {hrs(eta.eta)} ago</span>}</span>;
    }
    if (hoursSince(f.start, app.now) >= app.rules.etaRequiredAfterHours) return <span className="eta-late">No ETA</span>;
    return <span className="muted">—</span>;
  };
  const row = (r: Row) => {
    const f = r.flag;
    const st = f ? currentStage(f) : undefined;
    const list = items(r);
    const statusText = STATUS_WORD[r.group];
    const waiting = list.length && f ? waitingOf(r) : 0;
    return (
      <tr key={r.unitId} className={`brow br-${r.group}`} onClick={() => open(r.a)} tabIndex={tv ? -1 : 0}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(r.a); } }}
        aria-label={`${r.unitNumber}, ${statusText}${r.since ? `, ${f ? 'down' : 'up'} ${hrs(r.since)}` : ''}`}>
        <td className="bt-unit"><a href={`#/unit/${r.unitId}`} onClick={(e) => e.stopPropagation()} className="bt-unit-link"><strong>{r.unitNumber}</strong></a><span className="muted small">{r.model}</span></td>
        <td className="bt-status"><span className={`spill sp-${r.group}`}><span className="dot" />{statusText}</span></td>
        <td className="bt-where" data-label="Where">{f ? locationLabel(f, app.ds) : r.lastPlace ? <span className="muted">{r.lastPlace}</span> : <span className="muted">—</span>}</td>
        <td className="bt-problem" data-label="Problem">{f ? f.reasonCode : <span className="muted">—</span>}</td>
        <td className="bt-stage" data-label="Stage">{f ? <span className={r.stageLate ? 'ch-warn-text' : ''}><FlagIcon code={st?.stage ?? 'no_stage'} /> {st ? STAGE_LABELS[st.stage] : BOARD_SUB_LABELS.no_stage}<span className="bt-sub">{hrs(stageSince(f))}</span></span> : <span className="muted">—</span>}</td>
        <td className="bt-time" data-label="Time">{r.since
          ? <span className={f ? `tm-down tm-${downAge(hoursSince(r.since, app.now))}` : 'tm-up'}><span className="tm-arrow" aria-hidden="true">{f ? '↓' : '↑'}</span>{hrs(r.since)}</span>
          : <span className="muted small">no stops on record</span>}</td>
        <td className={`bt-eta${f && etaMissed(f, app.now) ? ' bt-eta-missed' : ''}`} data-label="ETA">{etaCell(f)}</td>
        <td className="bt-flags" data-label="Flags">
          {list.length === 0 ? <span className="muted">—</span> : (
            <ul className="fitems">
              {list.map((c) => (
                <li key={c.key} className={`${c.cls}${c.running ? ' fi-run' : ''}`}>
                  <span className="fi-l"><FlagIcon code={c.code} size={14} /> {c.label}</span><span className="fi-t">{c.time}</span>
                  {c.end && (
                    <button type="button" className="fi-end" aria-label={`${c.endText ?? `End ${c.endWhat}`} on ${r.unitNumber}`} title={c.endText ?? 'End now'}
                      onClick={(e) => { e.stopPropagation(); c.end!(); }}
                      onKeyDown={(e) => e.stopPropagation()}>{c.endText ?? 'End'}</button>
                  )}
                </li>
              ))}
              {f && waiting > 0 && <li className="fi-total"><span className="fi-l">Waiting {fmtHours(waiting)} of {hrs(r.since)} down</span></li>}
            </ul>
          )}
        </td>
      </tr>
    );
  };
  // Down units first, longest stop first (Ope, 4 Dec 2026), then operational (something open first).
  const ordered = [...[...inGroup('unsched'), ...inGroup('sched')].sort(longest), ...inGroup('operational')];
  const sectionOf = (r: Row): string => {
    if (groupBy === 'model') return r.model;
    if (!r.flag) return 'Operational';
    const loc = currentLocation(r.flag);
    const line = loc?.kind === 'shop_line' ? app.ds.shopLines.find((l) => l.id === loc.shopLineId) : undefined;
    return line ? lineName(line) : 'Not in a shop line';
  };
  const sectionRank = (name: string) => {
    if (groupBy === 'model') return name;
    const i = app.ds.shopLines.findIndex((l) => lineName(l) === name);
    return i >= 0 ? String(i).padStart(4, '0') : name === 'Not in a shop line' ? '8000' : '9000';
  };
  const isPlain = (r: Row) => r.group === 'operational' && !r.busy && !r.flag;
  // Units in use with nothing open are a tile grid, not 30 rows of dashes.
  const plainBlock = (list: Row[], key: string): React.ReactNode[] => {
    if (!list.length) return [];
    if (opRows) return list.map(row);
    return [(
      <tr key={`p-${key}`} className="bplain"><td colSpan={8}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
          <strong className="small">{list.length} in use, nothing open</strong>
        </div>
        <div className="otiles">{list.map((r) => (
          <a key={r.unitId} href={`#/unit/${r.unitId}`} className="otile" title={`${r.unitNumber} · ${r.model}${r.since ? ` · up ${hrs(r.since)}` : ''}`}>
            <strong>{r.unitNumber}</strong><span>{r.since ? hrs(r.since) : '—'}</span>
          </a>
        ))}</div>
      </td></tr>
    )];
  };
  const tableRows: React.ReactNode[] = (() => {
    if (groupBy === 'none') return [...ordered.filter((r) => opRows || !isPlain(r)).map(row), ...plainBlock(ordered.filter(isPlain), 'all')];
    const m = new Map<string, Row[]>();
    for (const r of ordered) m.set(sectionOf(r), [...(m.get(sectionOf(r)) ?? []), r]);
    return [...m].sort((x, y) => sectionRank(x[0]).localeCompare(sectionRank(y[0]))).flatMap(([name, list]) => [
      <tr key={`h-${name}`} className="bgroup"><th colSpan={8}>{name} <span className="muted">({list.length})</span></th></tr>,
      ...list.filter((r) => opRows || !isPlain(r)).map(row),
      ...plainBlock(list.filter(isPlain), name),
    ]);
  })();
  const allSubs = groups.flatMap((g) => subsOf(g.group).map((x) => ({ ...x, group: g.group })));

  if (tv) return <TvWall rows={rows} type={type} types={types} setType={setType} allCount={allRows.length} title={type || 'All equipment'} counts={counts.groups} now={app.now} tz={tz} hideParked={new URLSearchParams(query).get('parked') === '0'} />;

  return (
    <div className="board">
      <div className="page-head">
        <h2>Fleet status · {type || 'All equipment'}</h2>
        <div className="trust">
          <span>Site time {siteTime(app.now, tz)}</span>
          {/* Amber when the data is more than 15 minutes old, so a stale board is not mistaken for a live one. */}
          {(() => {
            const stale = Date.parse(app.now) - Date.parse(app.lastSync) > 15 * 60_000;
            return (
              <span style={stale ? { color: 'var(--warn, #d9a400)', fontWeight: 600 } : undefined} title={stale ? 'The data is more than 15 minutes old' : 'The data is up to date'}>
                <span className={`livedot ${stale ? 'livedot-stale' : 'livedot-ok'}`} aria-hidden="true" /> Last sync {siteTime(app.lastSync, tz, true)}{' '}
                <button type="button" className="linkish" onClick={app.refresh}>Refresh</button>
              </span>
            );
          })()}
          <span>Data: synthetic fleet</span>
        </div>
        <button type="button" className="btn tipbtn" aria-expanded={tip} aria-label="How the board works" title="How the board works" onClick={() => setTip(!tip)}>?</button>
        <a className="btn" href={`#/tv${type ? `?type=${encodeURIComponent(type)}` : ''}`} title="Full-screen wall for the shop TV: every unit on one screen, no scrolling">📺 TV mode</a>
      </div>

      {tip && (
        <div className="card tipbox" role="note">
          Press a status or a sub-status to show only those units, and again to undo. Tap a unit to open its page, where you can flag it down, move its stage, release it or put it on standby.
          A unit is operational unless a down flag is open. Down time counts from the first flag of the stop; up time from the last release or standby.
        </div>
      )}

      {types.length > 0 && (
        <div className="bmodels" role="group" aria-label="Equipment type" style={{ marginBottom: 8 }}>
          <button type="button" className="bchip" aria-pressed={type === ''} onClick={() => setType('')}>All equipment <span className="muted">{allRows.length}</span></button>
          {types.map(([t, n]) => (
            <button key={t} type="button" className="bchip" aria-pressed={type === t} onClick={() => setType(t)}>{t} <span className="muted">{n}</span></button>
          ))}
        </div>
      )}

      {total > 0 && (
        <div className="fleetbar" role="img" aria-label={bar.filter((b) => b.n > 0).map((b) => `${b.n} ${b.word}`).join(', ')}>
          {bar.filter((b) => b.n > 0).map((b) => <span key={b.key} className={b.cls} style={{ flexGrow: b.n }} title={`${b.n} ${b.word}`} />)}
        </div>
      )}

      {total > 0 && (
        <ul className="fleetlegend" aria-hidden="true">
          {bar.filter((b) => b.n > 0).map((b) => <li key={b.key}><span className={`lg-dot ${b.cls}`} />{b.word} <strong>{b.n}</strong> <span className="muted">{pct(b.n)}</span></li>)}
        </ul>
      )}

      <div className="bstatus" aria-label="Units by status, and stop checks. Press a status to show only those units.">
        {TILES.map((g) => {
          const subs = subsOf(g.group);
          return (
            <button
              key={g.group}
              type="button"
              className={`bstat bs-${g.group}`}
              aria-pressed={filter.groups.includes(g.group)}
              disabled={tv}
              onClick={() => setFilter({ ...filter, groups: toggleIn(filter.groups, g.group) })}
              title={tv ? undefined : `Show only ${g.word.toLowerCase()} units (press again to undo)`}
            >
              <span className="bs-w">{g.word}</span>
              <span className="bs-n">{counts.groups[g.group]}<span className="bs-pct">{pct(counts.groups[g.group])}</span></span>
              <span className="bs-subs">{subs.length ? subs.slice(0, 3).map((x) => `${x.n} ${BOARD_SUB_LABELS[x.sub].toLowerCase()}`).join(' · ') : 'None'}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={`bstat bs-alerts${alertCount ? ' bs-alerts-on' : ''}`}
          disabled={tv}
          onClick={toAlerts}
          title={tv ? undefined : 'Go to the alerts list'}
        >
          <span className="bs-w">Stop checks</span>
          <span className="bs-n">{alertCount}<span className="bs-pct">{alertCount && !tv ? 'see list ▾' : ''}</span></span>
          <span className="bs-subs">{alertCount ? alertKinds.slice(0, 2).map(([k, n]) => `${n} ${ALERT_PLAIN[k as Alert['kind']].title}`).join(' · ') : 'Nothing needs action'}</span>
        </button>
      </div>
      {!tv && ruleAlertCount > 0 && <p className="small" style={{ margin: '4px 0' }}><a href="#/alerts">{ruleAlertCount} rule alert{ruleAlertCount === 1 ? '' : 's'} open</a> <span className="muted">(alert rules, the bell in the sidebar). Stop checks are the checks on units that are down.</span></p>}

      {!tv && (shift || lines.lines.length > 0) && (
        <div className="bstrips">
          {shift && (
            <section className="card bstrip" aria-label="This shift">
              <h3>This shift <span className="muted small">{shift.shift}</span></h3>
              <dl>
                <div><dt>Down now</dt><dd>{shift.downNow}<span className="muted small"> of {shift.units}</span></dd></div>
                <div><dt>Stops this shift</dt><dd>{shift.stopsThisShift}</dd></div>
                <div><dt>Longest current stop</dt><dd>{shift.longest ? <><a href={`#/unit/${shift.longest.unitId}`}>{unitOf(shift.longest.unitId)?.unitNumber}</a> <span className="small">{fmtHours(shift.longest.hours)}</span></> : '—'}</dd></div>
                <div><dt>PA so far today</dt><dd>{fmtPct(shift.paToday)}</dd></div>
              </dl>
            </section>
          )}
          {lines.lines.length > 0 && (
            <section className="card bstrip" aria-label="Shop lines">
              <h3>Shop lines <span className="muted small">{lines.freeNow > 0 ? `${lines.freeNow} free now` : lines.soonest ? `next free: ${lineName(lines.lines.find((l) => l.line.id === lines.soonest!.lineId)!.line)} at ${siteTime(lines.soonest.at, tz, true)}` : 'none free, no ETA'}</span></h3>
              <div className="lchips">
                {lines.lines.map((l) => (
                  <a key={l.line.id} href="#/lines" className={`lchip lc-${l.state}`}
                    title={l.state === 'closed' ? `Closed: ${l.closedReason}` : l.occupants.map((o) => `${unitOf(o.unitId)?.unitNumber ?? o.unitId} in since ${siteTime(o.since, tz, true)}${o.eta ? `, ETA ${siteTime(o.eta, tz, true)}` : ', no ETA'}`).join('\n') || 'Free'}>
                    <strong>{lineName(l.line)}</strong>
                    <span>{l.state === 'closed' ? 'Closed' : l.state === 'free' ? 'Free' : l.state === 'part' ? `${l.free} free` : l.nextFree ? `Full · free ${siteTime(l.nextFree, tz, true)}` : 'Full · no ETA'}</span>
                    {l.occupants.length > 0 && <span className="small">{l.occupants.map((o) => unitOf(o.unitId)?.unitNumber ?? o.unitId).join(', ')}</span>}
                  </a>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {!tv && (
        <div className="btools">
          <div className="bmodels" role="group" aria-label="Model">
            <button type="button" className="bchip" aria-pressed={filter.models.length === 0} onClick={() => setFilter({ ...filter, models: [] })}>All models</button>
            {models.map(([m, n]) => (
              <button key={m} type="button" className="bchip" aria-pressed={filter.models.includes(m)} onClick={() => setFilter({ ...filter, models: toggleIn(filter.models, m) })}>
                {m} <span className="muted">{n}</span>
              </button>
            ))}
          </div>
          <button type="button" className="bchip" aria-pressed={opRows} onClick={() => setOpRows(!opRows)} title="Show every operational unit as a table row">Operational as rows</button>
          <label className="small">Group by{' '}
            <select value={groupBy} onChange={(e) => setGroupBy(e.target.value as 'none' | 'model' | 'line')}>
              <option value="none">None</option><option value="model">Model</option><option value="line">Shop line</option>
            </select>
          </label>
          <input
            className="bsearch"
            type="search"
            placeholder="Find a unit, reason, stage or place"
            aria-label="Find a unit, reason, stage or place"
            value={filter.q}
            onChange={(e) => setFilter({ ...filter, q: e.target.value })}
          />
          {filtered && <button type="button" className="linkish" onClick={clear}>Clear filters</button>}
        </div>
      )}

      {shown.length === 0 && (
        <div className="card bempty">
          No units match these filters.{' '}
          <button type="button" className="linkish" onClick={clear}>Clear filters</button>
        </div>
      )}

      {shown.length > 0 && (
        <>
          {!tv && allSubs.length > 0 && (
            <div className="bsubs" role="group" aria-label="Sub-status">
              {allSubs.map((x) => (
                <button key={x.key} type="button" className={`bsub bsub-${x.sub} bsub-g-${x.group}`} aria-pressed={filter.subs.includes(x.key)}
                  onClick={() => setFilter({ ...filter, subs: toggleIn(filter.subs, x.key) })}>
                  <FlagIcon code={x.sub} size={14} /> {x.group === 'unsched' ? 'Unscheduled · ' : x.group === 'sched' ? 'Scheduled · ' : ''}{BOARD_SUB_LABELS[x.sub]} <strong>{x.n}</strong>
                </button>
              ))}
            </div>
          )}
          {endError && <div className="errors" role="alert"><div>{endError}</div></div>}
          <div className="btable-wrap">
            <table className="btable">
              <thead>
                <tr><th>Unit</th><th>Status</th><th>Where</th><th>Problem</th><th>Stage</th><th>Time</th><th>ETA</th><th>Flags</th></tr>
              </thead>
              <tbody>{tableRows}</tbody>
            </table>
          </div>
        </>
      )}

      <section id="board-alerts" className="balerts" aria-label="Stop checks">
        <h3><FlagIcon code="alert" size={18} /> Stop checks · {alertCount}{alertCount > 0 ? ', most urgent first' : ''}</h3>
        {alertCount === 0 ? <p className="muted small">No stop checks. Nothing needs action right now.</p> : (
          <ol>
            {alertList.map((x) => {
              const u = unitOf(x.unitId);
              const p = ALERT_PLAIN[x.kind];
              return (
                <li key={`${x.kind}-${x.unitId}-${x.flagId ?? ''}`}>
                  <button type="button" className="balert" onClick={() => u && open(u)} disabled={tv}>
                    <span className="ba-unit">{u?.unitNumber ?? x.unitId}</span>
                    <span className="ba-body">
                      <strong>{p.title}</strong>
                      <span className="muted small">{p.what} Next: {p.next} ({x.goesTo.join(', ')}).</span>
                    </span>
                    <span className="ba-time">{x.kind === 'pm_overrun' ? 'now' : hrs(x.since)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        {!tv && <a className="small" href="#/alerts">Open the alerts page ({ruleAlertCount} rule alerts)</a>}
      </section>


    </div>
  );
}


// ---------- TV wall (Ope, 3 Dec 2026) ----------
// One screen, no scrolling: every unit is a coloured tile grouped by model, and the wall scales itself to fit the screen
// so anybody passing the shop can see which unit is on and off. Reached from the board's TV button (#/tv); Esc or the corner link goes back.

function TvWall({ rows, type, types, setType, allCount, title, counts, now, tz, hideParked }: { rows: Row[]; type: string; types: Array<[string, number]>; setType: (t: string) => void; allCount: number; title: string; counts: Record<BoardGroup, number>; now: string; tz: string; hideParked: boolean }) {
  const app = useApp();
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const shownRows = hideParked ? rows.filter((r) => !r.parked) : rows;
  const groups = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of shownRows) m.set(r.model, [...(m.get(r.model) ?? []), r]);
    return [...m].sort((x, y) => x[0].localeCompare(y[0])).map(([model, list]) => ({ model, list: list.sort((x, y) => x.unitNumber.localeCompare(y.unitNumber, undefined, { numeric: true })) }));
  }, [shownRows]);
  // Scale the wall until all of it fits the screen: grow while there is room, shrink when there is not.
  useLayoutEffect(() => {
    const fit = () => {
      const o = outer.current; const i = inner.current;
      if (!o || !i) return;
      const W = o.clientWidth - 32; const H = o.clientHeight - 24;
      let k = 2.2;
      for (; k > 0.2; k -= 0.04) {
        i.style.width = `${W / k}px`; i.style.transform = `scale(${k})`;
        if (i.offsetHeight * k <= H) break;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (outer.current) ro.observe(outer.current);
    return () => ro.disconnect();
  }, [groups]);
  useLayoutEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') window.location.hash = '#/board'; };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  const word = (r: Row) => (r.group === 'unsched' ? 'Unscheduled' : r.group === 'sched' ? 'Scheduled' : r.parked ? 'Parked' : r.standby ? 'Ops delay' : 'Operational');
  const cls = (r: Row) => (r.group === 'unsched' ? 'tvt-un' : r.group === 'sched' ? 'tvt-sc' : r.parked ? 'tvt-pk' : r.standby ? 'tvt-sb' : 'tvt-op');
  const sub = (r: Row) => {
    if (r.flag) { const st = currentStage(r.flag); return `${r.flag.reasonCode}${st ? ` · ${STAGE_LABELS[st.stage]}${st.reason ? ` (${st.reason})` : ''}` : ''}`; }
    if (r.standby) return app.standbyReasons.find((x) => x.code === r.standby!.reasonCode)?.label ?? r.standby.reasonCode;
    return r.parked ? 'Parked' : 'In use';
  };
  // A third line for what a passer-by wants to know: where it is, when it is due back, the work order.
  const extra = (r: Row): string[] => {
    const f = r.flag;
    if (f) {
      const eta = f.etas.at(-1);
      const wo = f.workOrders[0];
      return [locationLabel(f, app.ds), eta ? `ETA ${siteTime(eta.eta, tz, true)}` : 'No ETA', ...(wo ? [`WO ${wo}`] : []), `down since ${siteTime(r.since ?? f.start, tz, true)}`];
    }
    if (r.standby) return [`since ${siteTime(r.standby.start, tz, true)}`];
    if (r.parked && r.parkedSince) return [`since ${siteTime(r.parkedSince, tz, true)}`];
    return [];
  };
  const hrs = (r: Row) => { const t = r.flag ? r.since ?? r.flag.start : r.standby ? r.standby.start : r.since; return t ? `${hoursSince(t, now).toFixed(1)} hr` : ''; };
  const up = counts.operational; const down = counts.unsched + counts.sched;
  return (
    <div className="tvwall">
      <header className="tvhead">
        <h1>{title}</h1>
        {types.length > 1 && (
          <div className="tvtypes" role="group" aria-label="Equipment type">
            <button type="button" aria-pressed={type === ''} onClick={() => setType('')}>All equipment {allCount}</button>
            {types.map(([t, n]) => <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)}>{t} {n}</button>)}
          </div>
        )}
        <span className="tvcount tvc-op">{up} operational</span>
        <span className="tvcount tvc-sc">{counts.sched} scheduled</span>
        <span className="tvcount tvc-un">{counts.unsched} unscheduled</span>
        <span className="tvmuted">{up + down} units · {siteTime(now, tz)}</span>
        <a className="tvexit" href="#/board" title="Back to the board (Esc)">✕</a>
      </header>
      <div className="tvfit" ref={outer}>
        <div className="tvinner" ref={inner}>
          {groups.map((g) => (
            <section key={g.model} className="tvgroup">
              <h2>{g.model} <span>({g.list.length})</span></h2>
              <div className="tvtiles">
                {g.list.map((r) => (
                  <div key={r.unitId} className={`tvt ${cls(r)}`}>
                    <div className="tvt-top"><strong>{r.unitNumber}</strong><span>{word(r)}</span></div>
                    <div className="tvt-bot"><span>{sub(r)}</span><span>{hrs(r)}</span></div>
                    {extra(r).length > 0 && <div className="tvt-more">{extra(r).join(' · ')}</div>}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
