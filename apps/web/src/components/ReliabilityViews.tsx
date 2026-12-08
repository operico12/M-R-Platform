// Reliability views on the downtime analysis page (phase 2): trends, jack-knife
// levels, heatmap, failure modes, top 10, repeat failures and failure coding quality. Same filter
// as the Pareto above them, so the numbers add up.

import {
  CODING_CHECK_LABELS, buildEvents, codingQuality, flagSystem, repeatFailures, type RepeatBy,
  type CodingCheck, type FilteredAnalysis,
} from '@mr/core';
import { useMemo, useState } from 'react';
import { fmtHours, fmtPct, siteTime } from '../format';
import { HeatmapView, LevelsView, ModesView, TopTen, TrendsView } from './AnalysisViews';
import { useApp } from '../store';

export type View = 'all' | 'trends' | 'jack' | 'heat' | 'modes' | 'top' | 'repeats' | 'coding';
export const VIEWS: Array<[View, string]> = [['all', 'All charts at a glance'], ['trends', 'Trends'], ['jack', 'Jack-knife'], ['heat', 'Heatmap'], ['modes', 'Failure modes'], ['top', 'Top 10'], ['repeats', 'Repeat failures'], ['coding', 'Coding quality']];

export function ReliabilityViews({ a, view, onView, onUnit, onSystem, onCell }: { a: FilteredAnalysis; view: View; onView: (v: View) => void; onUnit: (id: string) => void; onSystem: (s: string) => void; onCell: (unitId: string, system: string) => void }) {
  const render = (v: View, glance = false) => (
    v === 'trends' ? <TrendsView a={a} />
    : v === 'jack' ? <LevelsView a={a} mode="jack" />
    : v === 'heat' ? <HeatmapView a={a} onCell={onCell} />
    : v === 'modes' ? <ModesView a={a} />
    : v === 'top' ? <TopTen a={a} />
    : v === 'repeats' ? <Repeats a={a} glance={glance} />
    : v === 'coding' ? <Coding a={a} /> : null
  );
  if (view === 'all') {
    return (
      <section aria-label="Reliability charts">
        <h3 style={{ margin: '0 0 8px' }}>Reliability <span className="muted small">all charts for the filter above; each one shows in full; the Chart list picks a single chart</span></h3>
        <div className="reliab-glance">
          {VIEWS.filter(([k]) => k !== 'all').map(([k, l]) => (
            <section key={k} className="card reliab-cell" aria-label={l}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <h4 style={{ margin: 0 }}>{l}</h4>
                <button type="button" className="linkish small" onClick={() => onView(k)}>Open</button>
              </div>
              <div className="reliab-cell-body">{render(k, true)}</div>
            </section>
          ))}
        </div>
      </section>
    );
  }
  return (
    <section className="card">
      <h3 style={{ margin: '0 0 8px' }}>Reliability <span className="muted small">{VIEWS.find(([k]) => k === view)?.[1]}</span> <button type="button" className="linkish small" onClick={() => onView('all')}>Show all charts</button></h3>
      {render(view)}
    </section>
  );
}

function useRepeats(a: FilteredAnalysis, days: number, by: RepeatBy) {
  const app = useApp();
  const history = useMemo(() => buildEvents(app.flags, app.rules, app.now), [app.flags, app.rules, app.now]);
  return useMemo(() => repeatFailures(a, history, days, by), [a, history, days, by]);
}

const REPEAT_PAGE = 50;

function Repeats({ a, glance = false }: { a: FilteredAnalysis; glance?: boolean }) {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const [days, setDays] = useState(30);
  const [by, setBy] = useState<RepeatBy>('major');
  const [shown, setShown] = useState(REPEAT_PAGE);
  const r = useRepeats(a, days, by);
  const unit = (id: string) => app.ds.assets.find((x) => x.id === id)?.unitNumber ?? id;
  const rows = r.repeats.slice(0, glance ? REPEAT_PAGE : shown);
  const cols = 9;
  return (
    <>
      <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
        <label className="small">Repeat on <select value={by} onChange={(e) => { setBy(e.target.value as RepeatBy); setShown(REPEAT_PAGE); }}><option value="major">Major component</option><option value="system">System (secondary)</option></select></label>
        <label className="small">Window <select value={days} onChange={(e) => { setDays(Number(e.target.value)); setShown(REPEAT_PAGE); }}>{[7, 14, 30, 60, 90].map((d) => <option key={d} value={d}>{d} days</option>)}</select></label>
        <strong>{fmtPct(r.share, 0)}</strong><span className="small muted">of {r.failures} failures were repeats ({r.repeats.length}).</span>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Unit</th><th>System</th><th>Major component</th><th className="num">Repeats in period</th><th>Failed</th><th>Previous release</th><th className="num">Days between</th><th>Previous component · mode</th><th>Recent component · mode</th></tr></thead>
          <tbody>
            {rows.map((x) => {
              const pf = x.previous.flags[0]!;
              const cf = x.event.flags[0]!;
              return (
                <tr key={x.event.id}>
                  <td><a href={`#/unit/${x.event.unitId}`}>{unit(x.event.unitId)}</a></td>
                  <td>{x.system}</td>
                  <td>{x.major || <span className="muted">Not recorded</span>}</td>
                  <td className="num">{x.count}</td>
                  <td>{siteTime(x.event.start, tz, true)}</td>
                  <td>{siteTime(x.previous.end!, tz, true)}</td>
                  <td className="num">{x.days.toFixed(1)}</td>
                  <td className="small">{pf.release?.component ?? ''} · {pf.release?.failureModes?.join(', ') ?? ''}</td>
                  <td className="small">{cf.release?.component ?? ''} · {cf.release?.failureModes?.join(', ') ?? ''}</td>
                </tr>
              );
            })}
            {!r.repeats.length && <tr><td colSpan={cols} className="muted">No repeat failures in this slice.</td></tr>}
          </tbody>
        </table>
      </div>
      {glance && r.repeats.length > REPEAT_PAGE && <p className="small muted">The first {REPEAT_PAGE} of {r.repeats.length}, most repeats first. Open shows the rest.</p>}
      {!glance && r.repeats.length > shown && <button type="button" className="btn" onClick={() => setShown((n) => n + REPEAT_PAGE)}>Show {Math.min(REPEAT_PAGE, r.repeats.length - shown)} more (showing {shown} of {r.repeats.length})</button>}
      <p className="small muted">A repeat is a failure on the same unit and {by === 'major' ? 'major component' : 'system'} within the window after the last one was released, even if that was before the period (KPI-025). {by === 'major' ? 'A failure with no major component recorded cannot be a repeat here; switch to System to include it. ' : ''}Repeats in period counts the repeats on that unit with the same {by === 'major' ? 'major component' : 'system'}. Same component twice points at the repair; different components point at the major component or system.</p>
    </>
  );
}

function Coding({ a }: { a: FilteredAnalysis }) {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const q = useMemo(() => codingQuality(a, app.ds.calendar), [a]);
  const [check, setCheckState] = useState<CodingCheck | null>(null);
  const [gapShown, setGapShown] = useState(10);
  const setCheck = (c: CodingCheck | null) => { setCheckState(c); setGapShown(10); };
  const unit = (id: string) => app.ds.assets.find((x) => x.id === id)?.unitNumber ?? id;
  const rows = q.rows.filter((r) => (check ? r.issues.includes(check) : r.issues.length));
  return (
    <>
      <div className="grid kpis" style={{ marginTop: 8 }}>
        <div className="card kpi"><div className="label">Clean coding</div><div className="value">{fmtPct(q.score, 0)}</div><div className="sub">{q.clean} of {q.released} released failures</div></div>
        {(Object.keys(CODING_CHECK_LABELS) as CodingCheck[]).map((c) => (
          <button key={c} className="card kpi" aria-pressed={check === c} onClick={() => setCheck(check === c ? null : c)} style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit', borderColor: check === c ? 'var(--brand)' : undefined }}>
            <div className="label">{CODING_CHECK_LABELS[c]}</div><div className="value">{q.byCheck[c]}</div><div className="sub">{fmtPct(q.released ? q.byCheck[c] / q.released : null, 0)}</div>
          </button>
        ))}
      </div>
      <div className="grid two">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Crew and shift at release</th><th className="num">Released</th><th className="num">Clean</th></tr></thead>
            <tbody>{q.byCrew.map((c) => <tr key={c.crew}><td>{c.crew}</td><td className="num">{c.released}</td><td className="num">{fmtPct(c.score, 0)}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="small muted">Checks against the reference lists (A9 starter lists until the site's own are loaded): a specific component that belongs to the system, a known failure mode, and a cause code. By crew and shift, not by person, so it points at coaching and the code lists rather than at people (KPI-026). Click a check to list the flags.</p>
      </div>
      <h4>{check ? CODING_CHECK_LABELS[check] : 'Flags with any gap'} ({rows.length})</h4>
      <div className="table-wrap">
        <table className="small">
          <thead><tr><th>Unit</th><th>Released</th><th>System</th><th>Component</th><th>Failure mode</th><th>Cause</th><th>Gaps</th></tr></thead>
          <tbody>
            {rows.slice(0, gapShown).map(({ flag: f, issues }) => (
              <tr key={f.id}>
                <td><a href={`#/unit/${f.unitId}`}>{unit(f.unitId)}</a></td>
                <td>{siteTime(f.end ?? f.start, tz, true)}</td>
                <td>{flagSystem(f)}</td>
                <td>{f.release?.component ?? ''}</td>
                <td>{f.release?.failureModes?.join(', ') ?? ''}</td>
                <td>{f.release?.causeCode ?? ''}</td>
                <td>{issues.map((i) => CODING_CHECK_LABELS[i]).join('; ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > gapShown && <button type="button" className="btn" onClick={() => setGapShown((n) => n + 10)}>Show 10 more (showing {gapShown} of {rows.length})</button>}
    </>
  );
}
