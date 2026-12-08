// Analysis views (docs/analysis-views.md): trends with control limits, levels
// tree for the jack-knife and Pareto, heatmap, failure modes and top 10 lists.

import {
  ZONE_LABELS, componentRepeats, controlSeries, heatmap, jackKnife, levelTree, modeSummary, modeTrend, nodeAt, rollingKpi, unitLeaders, visibleChildren,
  type FilteredAnalysis, type JackKnifeZone, type LevelNode,
} from '@mr/core';
import { useMemo, useState } from 'react';
import { Bar, CartesianGrid, ComposedChart, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, Legend } from 'recharts';
import { fmtHours } from '../format';
import { useApp } from '../store';

const ZONE_COLOR: Record<JackKnifeZone, string> = { acute_chronic: 'var(--down)', chronic: 'var(--sched)', acute: 'var(--brand)', within: 'var(--stale)' };
const MODE_COLORS = ['var(--brand)', 'var(--down)', 'var(--run)', 'var(--sched)', 'var(--text-2)'];
const tick = { fontSize: 12, fill: 'var(--text-2)' };

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const el = document.createElement('a');
  el.href = url; el.download = name; el.click();
  URL.revokeObjectURL(url);
}

function useInput(a: FilteredAnalysis) {
  const app = useApp();
  return useMemo(() => ({ assets: a.assets, flags: app.flags, smu: app.ds.smu, lifecycle: app.ds.lifecycle, rules: app.rules, now: app.now, timeZone: app.ds.site.timeZone }), [a, app.flags, app.ds, app.rules, app.now]);
}

// ---------- trends ----------

export function TrendsView({ a }: { a: FilteredAnalysis }) {
  const input = useInput(a);
  return (
    <div className="stack" style={{ marginTop: 8 }}>
      <Trend a={a} input={input} pick="mtbf" title="MTBF trend" unit="h" />
      <Trend a={a} input={input} pick="mttr" title="MTTR trend" unit="h" />
      <p className="small muted">Rolling 8-day window, one point a day, for the unit and date filters (all systems). Dashed lines: baseline mean and ±2 standard deviations (baseline = first 40% of points). A red dot marks the third of 3 points in a row outside the limits: a shift worth a look. KPI-053.</p>
    </div>
  );
}

function Trend({ a, input, pick, title, unit }: { a: FilteredAnalysis; input: ReturnType<typeof useInput>; pick: 'mtbf' | 'mttr'; title: string; unit: string }) {
  const tz = input.timeZone;
  const pts = useMemo(() => rollingKpi(input, a, pick), [input, a, pick]);
  const cs = useMemo(() => controlSeries(pts), [pts]);
  const data = pts.map((p, i) => ({ day: new Date(p.at).toLocaleDateString('en-GB', { timeZone: tz, day: '2-digit', month: 'short' }), value: p.value == null ? null : Math.round(p.value * 10) / 10, shift: cs.shifts.includes(i) && p.value != null ? Math.round(p.value * 10) / 10 : null }));
  return (
    <section className="card">
      <h4 style={{ margin: 0 }}>{title} <span className="muted small">({unit})</span></h4>
      {!cs.enough ? <p className="muted">Not enough {pick === 'mtbf' ? 'failure' : 'repair'} history in this filter.</p> : (
        <div style={{ height: 240 }}>
          <ResponsiveContainer>
            <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: -6 }}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
              <XAxis dataKey="day" tick={tick} minTickGap={24} />
              <YAxis tick={tick} />
              <Tooltip />
              <ReferenceLine y={cs.mean} stroke="var(--text-2)" strokeDasharray="4 3" label={{ value: 'Mean', position: 'insideTopLeft', fill: 'var(--text-2)', fontSize: 11 }} />
              <ReferenceLine y={cs.upper} stroke="var(--sched)" strokeDasharray="4 3" label={{ value: '+2σ', position: 'insideTopLeft', fill: 'var(--sched)', fontSize: 11 }} />
              <ReferenceLine y={cs.lower} stroke="var(--sched)" strokeDasharray="4 3" label={{ value: '−2σ', position: 'insideBottomLeft', fill: 'var(--sched)', fontSize: 11 }} />
              <Line dataKey="value" name={pick.toUpperCase()} stroke="var(--brand)" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
              <Line dataKey="shift" name="Shift" stroke="var(--down)" strokeWidth={0} dot={{ r: 5, fill: 'var(--down)' }} activeDot={false} isAnimationActive={false} legendType="none" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      {cs.enough && <p className="small muted">{cs.shifts.length ? `${cs.shifts.length} shift${cs.shifts.length > 1 ? 's' : ''} flagged.` : 'No shift flagged.'} Mean {fmtHours(cs.mean)}, limits {fmtHours(cs.lower)} to {fmtHours(cs.upper)}.</p>}
    </section>
  );
}

// ---------- levels: jack-knife and Pareto ----------

const LEVEL_NAMES = ['System', 'Major component', 'Component'];

export function LevelsView({ a, mode }: { a: FilteredAnalysis; mode: 'jack' | 'pareto' }) {
  const root = useMemo(() => levelTree(mode === 'jack' ? { ...a, events: a.events.filter((e) => e.event.isFailure) } : a), [a, mode]);
  const [sel, setSel] = useState<string[]>([]);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [minH, setMinH] = useState(0);
  const node = nodeAt(root, sel) ?? root;
  const kids = visibleChildren(node, minH, hidden);
  const hide = (key: string) => setHidden(new Set(hidden).add(key));
  const toggle = (key: string) => { const s = new Set(open); if (s.has(key)) s.delete(key); else s.add(key); setOpen(s); };

  const row = (n: LevelNode, depth: number): React.ReactNode => {
    if (n.hours < minH || hidden.has(n.key)) return null;
    const isSel = n.key === (sel.length ? sel.join(' › ') : '');
    return (
      <div key={n.key}>
        <div className="row" style={{ paddingLeft: depth * 14, gap: 4, background: isSel ? 'var(--brand-bg, rgba(0,0,0,.06))' : undefined, borderBottom: '1px solid var(--border)', minHeight: 32 }}
          onContextMenu={(e) => { e.preventDefault(); hide(n.key); }}>
          <button className="btn" style={{ minHeight: 28, padding: '0 6px', visibility: n.children.length && depth < 2 ? 'visible' : 'hidden' }} aria-label={open.has(n.key) ? 'Collapse' : 'Expand'} onClick={() => toggle(n.key)}>{open.has(n.key) ? '⌄' : '›'}</button>
          <button style={{ all: 'unset', cursor: 'pointer', flex: 1, fontSize: 13, fontWeight: isSel ? 600 : 400 }} onClick={() => setSel(n.path)}>{n.path[n.path.length - 1]}</button>
          <span className="small muted">{n.events} / {Math.round(n.hours)}</span>
          <button className="btn" style={{ minHeight: 28, padding: '0 6px' }} aria-label={`Hide ${n.key}`} onClick={() => hide(n.key)}>×</button>
        </div>
        {open.has(n.key) && n.children.map((c) => row(c, depth + 1))}
      </div>
    );
  };

  if (!root.children.length) return <p className="muted">No {mode === 'jack' ? 'failures' : 'downtime'} in this slice.</p>;
  const levelName = LEVEL_NAMES[Math.min(sel.length, 2)] ?? 'System';
  const crumbs = ['All systems', ...sel];
  return (
    <div style={{ marginTop: 8 }}>
      <p className="small muted" style={{ margin: '0 0 8px' }}>{mode === 'jack' ? 'Jack-knife' : 'Pareto'} by {levelName.toLowerCase()}. Drill three levels: System › Major component › Component. Click a row to chart what is inside it; right-click a point, bar or row (or use ×) to hide it from the chart.</p>
      <div className="row" style={{ flexWrap: 'wrap', gap: 12 }}>
        <label className="small">Min downtime (h) <input type="number" min={0} value={minH} onChange={(e) => setMinH(Math.max(0, Number(e.target.value) || 0))} style={{ width: 80 }} /></label>
        <span className="small">{crumbs.map((c, i) => <span key={i}>{i > 0 && ' › '}<button style={{ all: 'unset', cursor: i < crumbs.length - 1 ? 'pointer' : 'default', textDecoration: i < crumbs.length - 1 ? 'underline' : 'none' }} onClick={() => setSel(sel.slice(0, i))}>{c}</button></span>)}</span>
        {hidden.size > 0 && <span className="small">Hidden: {[...hidden].map((k) => <button key={k} className="chip" style={{ minHeight: 28 }} title="Show again" onClick={() => { const s = new Set(hidden); s.delete(k); setHidden(s); }}>{k} ×</button>)}</span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 300px) minmax(0, 1fr)', gap: 12, marginTop: 8 }} className="levels-grid">
        <div style={{ border: '1px solid var(--border)', borderRadius: 6 }}>
          <div className="row small muted" style={{ justifyContent: 'space-between', padding: '4px 8px', borderBottom: '1px solid var(--border)' }}><span>Hierarchy</span><span>Events / h</span></div>
          <div className="row" style={{ borderBottom: '1px solid var(--border)', minHeight: 32, padding: '0 8px', background: sel.length === 0 ? 'var(--brand-bg, rgba(0,0,0,.06))' : undefined }}>
            <button style={{ all: 'unset', cursor: 'pointer', flex: 1, fontSize: 13, fontWeight: 600 }} onClick={() => setSel([])}>All systems</button>
            <span className="small muted">{root.events} / {Math.round(root.hours)}</span>
          </div>
          {root.children.map((c) => row(c, 0))}
        </div>
        <div>
          {kids.length === 0 ? <p className="muted">Nothing to chart here{minH ? ` at ${minH} h or more` : ''}. {node.children.length === 0 ? 'This is the lowest level.' : ''}</p>
            : mode === 'jack' ? <JackChart kids={kids} onPick={(n) => n.children.length && setSel(n.path)} onHide={(n) => hide(n.key)} />
            : <ParetoChart kids={kids} onPick={(n) => n.children.length && setSel(n.path)} onHide={(n) => hide(n.key)} />}
        </div>
      </div>
      {kids.length > 0 && (
        <div className="table-wrap" style={{ marginTop: 8 }}>
          <table className="small">
            <thead><tr><th>#</th><th>{LEVEL_NAMES[Math.min(sel.length, 2)]}</th><th className="num">Events</th><th className="num">Down</th><th className="num">Share</th>{mode === 'jack' && <th>Quadrant</th>}</tr></thead>
            <tbody>
              {(() => {
                const jk = mode === 'jack' ? jackKnife(kids.map((k) => ({ key: k.key, hours: k.hours, events: k.events }))) : null;
                const total = kids.reduce((s, k) => s + k.hours, 0);
                return kids.map((k, i) => (
                  <tr key={k.key}>
                    <td>{i + 1}</td><td>{k.path[k.path.length - 1]}</td><td className="num">{k.events}</td><td className="num">{fmtHours(k.hours)}</td>
                    <td className="num">{total ? Math.round((k.hours / total) * 100) : 0}%</td>
                    {jk && (() => { const z = jk.points.find((p) => p.key === k.key)?.zone ?? 'within'; return <td className="nowrap"><span aria-hidden="true" style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 5, background: ZONE_COLOR[z], marginRight: 6 }} />{ZONE_LABELS[z]}</td>; })()}
                  </tr>
                ));
              })()}
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted">{mode === 'jack' ? 'Failures only. Dashed lines: average events per group and mean hours per event (KPI-024). Hidden and filtered-out groups are left out of the lines.' : 'All matching downtime, largest first, with the cumulative share.'}</p>
    </div>
  );
}

function JackChart({ kids, onPick, onHide }: { kids: LevelNode[]; onPick: (n: LevelNode) => void; onHide: (n: LevelNode) => void }) {
  const j = useMemo(() => jackKnife(kids.map((k) => ({ key: k.key, hours: k.hours, events: k.events }))), [kids]);
  if (!j.points.length) return <p className="muted">No failures to chart here.</p>;
  const byKey = new Map(kids.map((k) => [k.key, k]));
  const maxE = Math.max(...j.points.map((p) => p.events));
  const xMax = Math.max(maxE * 1.5, j.eventLimit * 2);
  const xTicks = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].filter((t) => t <= xMax);
  const zones = (Object.keys(ZONE_LABELS) as JackKnifeZone[]).filter((z) => j.points.some((p) => p.zone === z));
  const data = j.points.map((p) => ({ ...p, label: byKey.get(p.key)!.path.slice(-1)[0] }));
  const means = j.points.map((p) => p.mean).filter((m) => m > 0);
  const yLo = Math.min(...means, j.meanLimit) * 0.75;
  const yHi = Math.max(...means, j.meanLimit) * 1.3;
  const xLo = 0.8;
  // Each quadrant names itself in its own corner, in its own colour (no separate legend).
  const quad: Array<[JackKnifeZone, number, number, number, number, 'insideTopLeft' | 'insideTopRight' | 'insideBottomLeft' | 'insideBottomRight']> = [
    ['acute', xLo, j.eventLimit, j.meanLimit, yHi, 'insideTopLeft'],
    ['acute_chronic', j.eventLimit, xMax, j.meanLimit, yHi, 'insideTopRight'],
    ['within', xLo, j.eventLimit, yLo, j.meanLimit, 'insideBottomLeft'],
    ['chronic', j.eventLimit, xMax, yLo, j.meanLimit, 'insideBottomRight'],
  ];
  return (
    <>
      <div style={{ height: 600 }}>
        <ResponsiveContainer>
          <ScatterChart margin={{ top: 28, right: 40, bottom: 28, left: 0 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
            {quad.map(([z, x1, x2, y1, y2, pos]) => (
              <ReferenceArea key={z} x1={x1} x2={x2} y1={y1} y2={y2} fill={ZONE_COLOR[z]} fillOpacity={0.05} stroke="none" ifOverflow="hidden"
                label={{ value: ZONE_LABELS[z], position: pos, fill: ZONE_COLOR[z], fontSize: 14, fontWeight: 700 }} />
            ))}
            <XAxis type="number" dataKey="events" name="Events" scale="log" domain={[0.8, xMax]} ticks={xTicks} allowDataOverflow tick={tick} label={{ value: 'Events (log)', position: 'insideBottom', offset: -12, fill: 'var(--text-2)', fontSize: 12 }} />
            <YAxis type="number" dataKey="mean" name="Mean h" scale="log" domain={[yLo, yHi]} allowDataOverflow tickFormatter={(v: number) => (v >= 10 ? v.toFixed(0) : v.toFixed(1))} tick={tick} label={{ value: 'Mean h per event (log)', angle: -90, position: 'insideLeft', offset: 12, fill: 'var(--text-2)', fontSize: 12 }} />
            <ReferenceLine x={j.eventLimit} stroke="var(--text-2)" strokeDasharray="4 3" label={{ value: `Avg events ${j.eventLimit.toFixed(1)}`, position: 'top', fill: 'var(--text-2)', fontSize: 11 }} />
            <ReferenceLine y={j.meanLimit} stroke="var(--text-2)" strokeDasharray="4 3" />
            <Tooltip formatter={(v: number, name: string) => [name === 'Events' ? v : fmtHours(v), name]} labelFormatter={() => ''} />
            {zones.map((z) => (
              <Scatter key={z} name={ZONE_LABELS[z]} data={data.filter((p) => p.zone === z)} fill={ZONE_COLOR[z]}
                shape={(p: { cx?: number; cy?: number; payload?: { key: string; label: string } }) => {
                  const n = p.payload && byKey.get(p.payload.key);
                  return (
                    <g style={{ cursor: 'pointer' }} onClick={() => n && onPick(n)} onContextMenu={(e) => { e.preventDefault(); if (n) onHide(n); }}>
                      <circle cx={p.cx} cy={p.cy} r={6} fill={ZONE_COLOR[z]} />
                      <text x={(p.cx ?? 0) + 9} y={(p.cy ?? 0) + 4} fontSize={11} fill="var(--text)">{p.payload?.label}</text>
                    </g>
                  );
                }} />
            ))}
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

function ParetoChart({ kids, onPick, onHide }: { kids: LevelNode[]; onPick: (n: LevelNode) => void; onHide: (n: LevelNode) => void }) {
  const total = kids.reduce((s, k) => s + k.hours, 0);
  let cum = 0;
  const data = kids.slice(0, 20).map((k) => { cum += k.hours; return { key: k.key, label: k.path[k.path.length - 1], hours: Math.round(k.hours), cumulative: total ? Math.round((cum / total) * 100) : 0 }; });
  const byKey = new Map(kids.map((k) => [k.key, k]));
  return (
    <div style={{ height: 360 }}>
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 8, right: 0, bottom: 60, left: -10 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis dataKey="label" angle={-35} textAnchor="end" interval={0} tick={{ fontSize: 11, fill: 'var(--text-2)' }} />
          <YAxis yAxisId="h" unit=" h" tick={tick} />
          <YAxis yAxisId="c" orientation="right" unit="%" domain={[0, 100]} tick={tick} />
          <Tooltip />
          <Bar yAxisId="h" dataKey="hours" name="Down h" fill="var(--down)"
            shape={(p: { x?: number; y?: number; width?: number; height?: number; payload?: { key: string } }) => {
              const n = p.payload && byKey.get(p.payload.key);
              return <rect x={p.x} y={p.y} width={p.width} height={p.height} fill="var(--down)" style={{ cursor: 'pointer' }} onClick={() => n && onPick(n)} onContextMenu={(e) => { e.preventDefault(); if (n) onHide(n); }} />;
            }} />
          <Line yAxisId="c" dataKey="cumulative" name="Cumulative %" stroke="var(--text-2)" dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---------- heatmap ----------

const cellColour = (v: number, max: number) => {
  if (v <= 0 || max <= 0) return 'var(--surface-2, rgba(127,127,127,.12))';
  const t = Math.min(1, v / max);
  return `hsl(${Math.round(120 - 120 * t)}, 70%, ${Math.round(52 - 6 * t)}%)`;
};

export function HeatmapView({ a, onCell }: { a: FilteredAnalysis; onCell: (unitId: string, system: string) => void }) {
  const app = useApp();
  const h = useMemo(() => heatmap(a), [a]);
  const [by, setBy] = useState<'hours' | 'events'>('hours');
  const [all, setAll] = useState(false);
  const unit = (id: string) => app.ds.assets.find((x) => x.id === id)?.unitNumber ?? id;
  const max = by === 'hours' ? h.maxHours : h.maxEvents;
  const rows = all ? h.rows : h.rows.slice(0, 25);
  if (!h.rows.length) return <p className="muted">No downtime in this slice.</p>;
  const csv = () => download('heatmap.csv', [['Unit', 'Total down h', ...h.systems], ...h.rows.map((r) => [unit(r.unitId), r.total.toFixed(1), ...h.systems.map((s) => String(by === 'hours' ? (r.cells[s]?.hours ?? 0).toFixed(1) : (r.cells[s]?.events ?? 0)))])].map((r) => r.join(',')).join('\n'));
  return (
    <div style={{ marginTop: 8 }}>
      <div className="row" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div className="chips">
          <button className="chip" aria-pressed={by === 'hours'} onClick={() => setBy('hours')}>Downtime hrs</button>
          <button className="chip" aria-pressed={by === 'events'} onClick={() => setBy('events')}>Event count</button>
        </div>
        <span className="small row" style={{ gap: 6 }}>0 <span style={{ width: 100, height: 8, borderRadius: 4, background: 'linear-gradient(90deg, hsl(120,70%,52%), hsl(60,70%,49%), hsl(0,70%,46%))' }} /> {by === 'hours' ? `${Math.round(max)} h` : max}</span>
        <button className="btn" onClick={csv}>Export to CSV</button>
      </div>
      <div className="table-wrap" style={{ marginTop: 8 }}>
        <table className="small" style={{ borderCollapse: 'separate', borderSpacing: 2 }}>
          <thead><tr><th>Unit</th><th className="num">Total down</th>{h.systems.map((s) => <th key={s} style={{ maxWidth: 70, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={s}>{s}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.unitId}>
                <td><a href={`#/unit/${r.unitId}`}>{unit(r.unitId)}</a></td>
                <td className="num"><strong>{fmtHours(r.total)}</strong></td>
                {h.systems.map((s) => {
                  const c = r.cells[s];
                  const v = c ? (by === 'hours' ? c.hours : c.events) : 0;
                  return (
                    <td key={s} className="num" title={c ? `${unit(r.unitId)} · ${s}: ${fmtHours(c.hours)}, ${c.events} event${c.events === 1 ? '' : 's'}, ${Math.round((c.hours / r.total) * 100)}% of the unit` : `${unit(r.unitId)} · ${s}: none`}
                      style={{ background: cellColour(v, max), color: v > 0 ? '#fff' : undefined, cursor: c ? 'pointer' : undefined, minWidth: 44, textAlign: 'center', borderRadius: 3 }}
                      onClick={() => c && onCell(r.unitId, s)}>{v > 0 ? (by === 'hours' ? (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v >= 100 ? Math.round(v) : v.toFixed(1)) : v) : ''}</td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {h.rows.length > 25 && <button className="btn" onClick={() => setAll(!all)}>{all ? 'Show top 25' : `Show all ${h.rows.length} units`}</button>}
      <p className="small muted">Units rank from worst to best by total downtime. Colours use one fleet-wide scale (0 to the largest cell), so a low-hour unit cannot look as severe as a high-hour one. Hover for the system's share of the unit; click a cell to filter to that unit and system. KPI-054.</p>
    </div>
  );
}

// ---------- failure modes ----------

export function ModesView({ a }: { a: FilteredAnalysis }) {
  const app = useApp();
  const rows = useMemo(() => modeSummary(a), [a]);
  const tr = useMemo(() => modeTrend(a, app.ds.site.timeZone, 5), [a, app.ds.site.timeZone]);
  if (!rows.length) return <p className="muted">No downtime in this slice.</p>;
  const top = rows.slice(0, 10);
  return (
    <div className="stack" style={{ marginTop: 8 }}>
      <div className="grid two">
        <section className="card"><h4 style={{ margin: 0 }}>Frequency by failure mode</h4>
          <div style={{ height: 260 }}><ResponsiveContainer><ComposedChart layout="vertical" data={top} margin={{ left: 40, right: 16 }}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis type="number" allowDecimals={false} tick={tick} /><YAxis type="category" dataKey="mode" width={110} tick={tick} /><Tooltip /><Bar dataKey="events" name="Events" fill="var(--brand)" /></ComposedChart></ResponsiveContainer></div>
        </section>
        <section className="card"><h4 style={{ margin: 0 }}>Downtime impact</h4>
          <div style={{ height: 260 }}><ResponsiveContainer><ComposedChart layout="vertical" data={[...top].sort((x, y) => y.hours - x.hours).map((r) => ({ ...r, hours: Math.round(r.hours) }))} margin={{ left: 40, right: 16 }}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis type="number" unit=" h" tick={tick} /><YAxis type="category" dataKey="mode" width={110} tick={tick} /><Tooltip /><Bar dataKey="hours" name="Down h" fill="var(--down)" /></ComposedChart></ResponsiveContainer></div>
        </section>
      </div>
      <section className="card"><h4 style={{ margin: 0 }}>Trend: top 5 modes (events a week)</h4>
        <div style={{ height: 240 }}><ResponsiveContainer><LineChart data={tr.weeks} margin={{ top: 8, right: 16, left: -10 }}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis dataKey="week" tick={tick} minTickGap={20} /><YAxis allowDecimals={false} tick={tick} /><Tooltip /><Legend />
          {tr.modes.map((m, i) => <Line key={m} dataKey={m} stroke={MODE_COLORS[i % MODE_COLORS.length]} strokeWidth={2} dot={false} isAnimationActive={false} />)}</LineChart></ResponsiveContainer></div>
      </section>
      <div className="table-wrap"><table><thead><tr><th>Failure mode</th><th className="num">Events</th><th className="num">Downtime hrs</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.mode}><td>{r.mode}</td><td className="num">{r.events}</td><td className="num">{Math.round(r.hours)}</td></tr>)}</tbody></table></div>
      <p className="small muted">The first failure mode on each flag; "Not recorded" when none. KPI-055.</p>
    </div>
  );
}

// ---------- top 10 ----------

function Leaders({ title, items, fmt, colour }: { title: string; items: Array<{ unitId: string; value: number }>; fmt: (v: number) => string; colour: string }) {
  const app = useApp();
  const max = Math.max(1e-9, ...items.map((i) => Math.abs(i.value)));
  const asset = (id: string) => app.ds.assets.find((x) => x.id === id);
  return (
    <section className="card">
      <h4 style={{ margin: '0 0 6px' }}>{title}</h4>
      {!items.length && <p className="muted small">Nothing to rank.</p>}
      {items.map((it, i) => (
        <div key={it.unitId} style={{ marginBottom: 6 }}>
          <div className="row small" style={{ justifyContent: 'space-between' }}>
            <span><span className="muted">#{i + 1}</span> <a href={`#/unit/${it.unitId}`}><strong>{asset(it.unitId)?.unitNumber ?? it.unitId}</strong></a> <span className="muted">{asset(it.unitId)?.model}</span></span>
            <strong>{fmt(it.value)}</strong>
          </div>
          <div style={{ height: 4, background: 'var(--border)', borderRadius: 2 }}><div style={{ height: 4, width: `${(Math.abs(it.value) / max) * 100}%`, background: colour, borderRadius: 2 }} /></div>
        </div>
      ))}
    </section>
  );
}

const SEV: Record<string, [string, string]> = { high: ['High', 'var(--down)'], med: ['Med', 'var(--sched)'], low: ['Low', 'var(--stale)'] };

export function TopTen({ a }: { a: FilteredAnalysis }) {
  const app = useApp();
  const input = useInput(a);
  const unitName = (id: string) => app.ds.assets.find((x) => x.id === id)?.unitNumber ?? id;
  const l = useMemo(() => unitLeaders(input, a, unitName), [input, a]);
  const comps = useMemo(() => componentRepeats(a).slice(0, 10), [a]);
  return (
    <div className="stack" style={{ marginTop: 8 }}>
      <div className="grid two">
        <Leaders title="Top 10 by downtime hours" items={l.hours} fmt={(v) => fmtHours(v)} colour="var(--down)" />
        <Leaders title="Top 10 by failure frequency" items={l.failures} fmt={(v) => `${v} failure${v === 1 ? '' : 's'}`} colour="var(--sched)" />
        <Leaders title="Top 10 by availability loss" items={l.availabilityLoss} fmt={(v) => `${(v * 100).toFixed(1)}%`} colour="var(--sched)" />
        <Leaders title="Top 10 by MTTR (slowest repairs)" items={l.slowestRepairs} fmt={(v) => fmtHours(v)} colour="var(--down)" />
        <Leaders title="Top 10 by lowest MTBF (most frequent failures)" items={l.lowestMtbf} fmt={(v) => fmtHours(v)} colour="var(--down)" />
      </div>
      <section className="card">
        <h4 style={{ margin: '0 0 6px' }}>Top major components by repeat failure</h4>
        <div className="table-wrap"><table><thead><tr><th>System</th><th>Major component</th><th className="num">Failure events</th><th className="num">Downtime hrs</th><th>Severity</th></tr></thead>
          <tbody>{comps.map((c) => <tr key={`${c.system}|${c.major}`}><td>{c.system}</td><td>{c.major}</td><td className="num">{c.events}</td><td className="num">{Math.round(c.hours)}</td><td><span className="chip" style={{ minHeight: 24, background: SEV[c.severity]![1], color: '#fff' }}>{SEV[c.severity]![0]}</span></td></tr>)}
            {!comps.length && <tr><td colSpan={5} className="muted">No failures in this slice.</td></tr>}</tbody></table></div>
        <p className="small muted">Severity: High 3 or more failures, Med 2, Low 1. Availability loss = down h ÷ calendar h of the period. KPI-056.</p>
      </section>
    </div>
  );
}
