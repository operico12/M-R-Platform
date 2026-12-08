// Management console (plan 11.4, 11.6, 11.7): Users, Targets, Approvals,
// settings, Flags and codes, Audit log. Same layout on every page: a list, a
// panel to change it, a note on what the change affects. Phase 2: targets and
// governed role changes go through approvals (docs/approvals.md).

import {
  JOB_TITLES,
  accessEndFromLastDay,
  accessEnded,
  crewLabel,
  crewShiftAt,
  jobTitle,
  lastDayOfAccess,
  siteCrews,
  titleLabel,
  ASSIGNABLE_ROLES,
  GOVERNED_ROLES,
  ROLE_LABELS,
  TARGET_KPIS,
  addCode,
  addUser,
  can,
  changeUser,
  editCode,
  permission,
  permissionsFor,
  retireCode,
  retireUser,
  hasSuperintendent,
  siteToday,
  proposeTarget,
  requestActingRole,
  requestRole,
  targetFor,
  waitingOn,
  type ReasonCode,
  type Role,
  type SiteUser,
  type TargetKpi,
  addMajor, renameMajor, retireMajor, importMajors, addSystemCodes, MOBILE_EQUIPMENT_STRUCTURE, SYSTEMS, type MajorComponent,
} from '@mr/core';
import { useState, type ReactNode } from 'react';
import { siteTime } from '../format';
import { useApp } from '../store';
import { FlagRules } from './DataQuality';
import { AlertRulesPage } from './AlertRules';
import { ApprovalsPage } from './Approvals';
import { AuditLogPage } from './AuditLog';
import { WorkSettingsPage } from './WorkSettings';
import { AccessPage } from './AccessSettings';

type Tab = 'users' | 'access' | 'targets' | 'approvals' | 'work' | 'alerts' | 'codes' | 'structure' | 'audit';
const TABS: Array<[Tab, string]> = [['users', 'Users'], ['access', 'Access'], ['targets', 'Targets'], ['approvals', 'Approvals'], ['work', 'Work settings'], ['alerts', 'Alert rules'], ['codes', 'Flags and codes'], ['structure', 'Component structure'], ['audit', 'Audit log']];

export function Console({ tab }: { tab: string }) {
  const t: Tab = TABS.some(([k]) => k === tab) ? (tab as Tab) : 'users';
  const app = useApp();
  const waiting = waitingOn(app.requests, app.actor.userId, app.actor).length;
  const asks = can(app.actor, 'manage_access') ? (app.accessRequests ?? []).filter((r) => r.status === 'pending').length : 0;
  return (
    <div className="stack">
      <div className="page-head"><h2>Console</h2><span className="muted small">Every change is in the audit trail with who, when, before and after.</span></div>
      <div className="chips" role="tablist">
        {TABS.map(([k, l]) => <a key={k} role="tab" aria-selected={t === k} className="chip" aria-pressed={t === k} style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none', minHeight: 40 }} href={`#/console/${k}`}>{l}{k === 'approvals' && waiting > 0 && <span className="nav-count" aria-label={`${waiting} waiting for you`}>{waiting}</span>}{k === 'access' && asks > 0 && <span className="nav-count" aria-label={`${asks} account requests waiting`}>{asks}</span>}</a>)}
      </div>
      {t === 'users' && <Users />}
      {t === 'access' && <AccessPage />}
      {t === 'targets' && <Targets />}
      {t === 'approvals' && <ApprovalsPage />}
      {t === 'work' && <WorkSettingsPage />}
      {t === 'alerts' && <AlertRulesPage />}
      {t === 'structure' && <ComponentStructure />}
      {t === 'codes' && <Codes />}
      {t === 'audit' && <AuditLogPage />}
    </div>
  );
}

function Errors({ list }: { list: string[] | null }) {
  if (!list?.length) return null;
  return <div className="errors" role="alert">{list.map((e) => <div key={e}>{e}</div>)}</div>;
}

function Panel({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <section className="card" aria-label={title} style={{ borderColor: 'var(--brand)' }}>
      <div className="row" style={{ justifyContent: 'space-between' }}><h3 style={{ margin: 0 }}>{title}</h3><button className="btn" onClick={onClose}>Close</button></div>
      {children}
    </section>
  );
}

const PERM_WORD: Record<string, string> = { yes: 'Yes', area: 'In their area', propose: 'Propose', approve: 'Approve', request: 'Request' };

// ---------- users ----------

function Users() {
  const app = useApp();
  const allowed = can(app.actor, 'manage_users');
  const [edit, setEdit] = useState<SiteUser | 'new' | null>(null);
  const [view, setView] = useState<SiteUser | null>(null);
  const [acting, setActing] = useState<SiteUser | null>(null);
  const pendingFor = (id: string) => app.requests.filter((r) => r.status === 'pending' && (r.payload as { userId?: string }).userId === id);
  const live = app.users.filter((u) => !u.retiredAt);
  const gone = app.users.filter((u) => u.retiredAt);
  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <p className="small muted" style={{ margin: 0 }}>The job title is what someone does; the access role is what the app lets them do. Roles: Viewer, Technician, Supervisor, Reliability engineer, Superintendent and Admin. Giving the Admin or Superintendent role, and acting roles, need a superintendent's approval{hasSuperintendent(app.users, app.now) ? '' : ' once the site has one'}.</p>
        <button className="btn primary" disabled={!allowed} onClick={() => setEdit('new')}>Add user</button>
      </div>
      {!allowed && <p className="small muted">Only the Admin can change users. You can see who has access.</p>}
      {edit && <UserForm user={edit === 'new' ? null : edit} onDone={() => setEdit(null)} />}
      {acting && <ActingForm user={acting} onDone={() => setActing(null)} />}
      {view && (
        <Panel title={`What ${view.name} can do now`} onClose={() => setView(null)}>
          <p className="small muted">{ROLE_LABELS[view.role]} · {view.scope.includes('*') ? 'whole site' : view.scope.join(', ')}. From the permission matrix (plan 11.2); anything not listed is not allowed.</p>
          <ul>{permissionsFor(view.role).map((p) => <li key={p.action}>{p.label}: <strong>{PERM_WORD[p.permission]}</strong></li>)}</ul>
        </Panel>
      )}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Job title and crew</th><th>Access role</th><th>Scope</th><th /></tr></thead>
          <tbody>
            {live.map((u) => (
              <tr key={u.id}>
                <td>{u.name}{u.id === app.actor.userId ? ' (you)' : ''}<div className="small muted">{u.email}</div></td>
                <td><PersonCell u={u} /></td>
                <td>{ROLE_LABELS[u.role]}{ASSIGNABLE_ROLES.includes(u.role) ? '' : ' · demo only'}
                  {u.actingRole && u.actingUntil && Date.parse(u.actingUntil) > Date.parse(app.now) && <div className="small">Acting {ROLE_LABELS[u.actingRole]} to the end of {siteToday(new Date(Date.parse(u.actingUntil) - 60000).toISOString(), app.ds.site.timeZone)}</div>}
                  {pendingFor(u.id).map((r) => <div key={r.id} className="small muted">Waiting for approval: {r.title}</div>)}</td>
                <td>{u.scope.includes('*') ? 'Whole site' : u.scope.join(', ')}</td>
                <td className="row" style={{ gap: 6 }}>
                  <button className="btn" onClick={() => setView(u)}>What they can do</button>
                  {allowed && <button className="btn" onClick={() => setEdit(u)}>Change</button>}
                  {allowed && !u.invited && <button className="btn" onClick={() => setActing(u)}>Acting role</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {gone.length > 0 && (
        <details><summary className="small">Removed users ({gone.length})</summary>
          <ul className="small">{gone.map((u) => <li key={u.id}>{u.name} ({u.email}), removed {siteTime(u.retiredAt!, app.ds.site.timeZone, true)}: {u.retiredReason}</li>)}</ul>
        </details>
      )}
    </>
  );
}

function UserForm({ user, onDone }: { user: SiteUser | null; onDone: () => void }) {
  const app = useApp();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [role, setRole] = useState<Role>(user && ASSIGNABLE_ROLES.includes(user.role) ? user.role : 'viewer');
  const needsApproval = GOVERNED_ROLES.includes(role) && role !== user?.role && hasSuperintendent(app.users, app.now);
  const [asked, setAsked] = useState(false);
  const [whole, setWhole] = useState(user ? user.scope.includes('*') : true);
  const [areas, setAreas] = useState(user && !user.scope.includes('*') ? user.scope.join(', ') : '');
  const [title, setTitle] = useState(user?.jobTitle ?? '');
  const [titleOther, setTitleOther] = useState(user?.jobTitleOther ?? '');
  const [crew, setCrew] = useState(user?.crew ?? '');
  const tz = app.ds.site.timeZone;
  const [lastDay, setLastDay] = useState(user?.accessUntil ? lastDayOfAccess(user.accessUntil, tz) : '');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<string[] | null>(null);
  const t = jobTitle(title);
  // A blank or unreadable last day is passed through as text so the core check names the problem.
  const accessUntil = lastDay ? accessEndFromLastDay(lastDay, tz) ?? lastDay : undefined;
  const input = {
    name, email, role, scope: whole ? ['*'] : areas.split(',').map((x) => x.trim()).filter(Boolean),
    jobTitle: title || undefined, jobTitleOther: title === 'other' ? titleOther : undefined, crew: crew || undefined, accessUntil,
  };
  const pickTitle = (id: string) => {
    setTitle(id);
    const s = jobTitle(id)?.suggestedRole;
    // Suggest the role for a new person; a change of title never changes an existing person's access by itself.
    if (!user && s && ASSIGNABLE_ROLES.includes(s)) setRole(s);
  };

  const save = () => {
    if (user && needsApproval) {
      // Other changes apply now; the role waits for a superintendent.
      const other = { ...input, role: user.role };
      const changed = other.name.trim() !== user.name || other.email.trim().toLowerCase() !== user.email || other.scope.join() !== user.scope.join()
        || (other.jobTitle ?? '') !== (user.jobTitle ?? '') || (other.jobTitleOther ?? '') !== (user.jobTitleOther ?? '') || (other.crew ?? '') !== (user.crew ?? '') || (other.accessUntil ?? '') !== (user.accessUntil ?? '');
      if (changed) {
        const c = app.runConsole('users', (x) => changeUser(x, app.users, user.id, other, reason));
        if (!c.ok) { setErrors(c.errors); return; }
      }
      const r = app.runRequest((x) => requestRole(x, app.users, app.requests, user.id, role, reason));
      if (r.ok) setAsked(true); else setErrors(r.errors);
      return;
    }
    const r = user
      ? app.runConsole('users', (c) => changeUser(c, app.users, user.id, input, reason))
      : app.runConsole('users', (c) => addUser(c, app.users, input));
    if (r.ok) onDone(); else setErrors(r.errors);
  };
  if (asked) {
    return (
      <Panel title={`Change ${user!.name}`} onClose={onDone}>
        <p role="status">✓ Sent for approval: {user!.name} to {ROLE_LABELS[role]}. A superintendent who did not ask approves it in Console → Approvals.</p>
      </Panel>
    );
  }
  const remove = () => {
    const r = app.runConsole('users', (c) => retireUser(c, app.users, user!.id, reason));
    if (r.ok) onDone(); else setErrors(r.errors);
  };
  return (
    <Panel title={user ? `Change ${user.name}` : 'Add user'} onClose={onDone}>
      <div className="grid two">
        <label className="field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span>Email</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field"><span>Job title</span>
          <select value={title} onChange={(e) => pickTitle(e.target.value)}>
            <option value="">Not set</option>
            {JOB_TITLES.map((j) => <option key={j.id} value={j.id}>{j.label}</option>)}
          </select>
        </label>
        {title === 'other' && <label className="field"><span>Job title (Other)</span><input value={titleOther} maxLength={60} onChange={(e) => setTitleOther(e.target.value)} placeholder="e.g. Tyre fitter" /></label>}
        <label className="field"><span>Crew</span>
          <select value={crew} onChange={(e) => setCrew(e.target.value)}>
            <option value="">Not set</option>
            {siteCrews(app.ds.calendar).map((c) => <option key={c} value={c}>{crewLabel(c)}</option>)}
          </select>
        </label>
        <label className="field"><span>Last day of access{t?.external ? '' : ' (optional)'}</span>
          <input type="date" value={lastDay} onChange={(e) => setLastDay(e.target.value)} />
        </label>
        <label className="field"><span>Access role{t && !user ? ` (suggested for ${t.label.toLowerCase()})` : ''}</span>
          <select value={role} onChange={(e) => setRole(e.target.value as Role)}>{ASSIGNABLE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}{GOVERNED_ROLES.includes(r) && r !== user?.role && hasSuperintendent(app.users, app.now) ? ' (needs approval)' : ''}</option>)}</select>
        </label>
        <div className="field"><span>Scope</span>
          <label className="small"><input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} /> Whole site</label>
          {!whole && <input placeholder="Areas or fleets, comma separated" value={areas} onChange={(e) => setAreas(e.target.value)} />}
        </div>
        {user && <label className="field"><span>Reason for the change</span><input value={reason} onChange={(e) => setReason(e.target.value)} /></label>}
        {t?.external && <p className="small muted">{t.label}s are from outside the company: access stops at midnight site time after the last day (up to a year; extend it later if needed).</p>}
        {!user && needsApproval && <p className="small muted">Add them as a viewer first, then ask for the {ROLE_LABELS[role]} role.</p>}
      </div>
      <p className="small muted">They will be able to: {permissionsFor(role).map((p) => `${p.label.toLowerCase()} (${PERM_WORD[p.permission]!.toLowerCase()})`).join('; ')}.</p>
      <Errors list={errors} />
      <div className="row">
        <button className="btn primary" onClick={save}>{user ? (needsApproval ? 'Ask for approval' : 'Save') : 'Add user'}</button>
        {user && <button className="btn danger" onClick={remove}>Remove access</button>}
      </div>
      {user && <p className="small muted">Removing access keeps the person's records and history. Nothing is deleted.</p>}
    </Panel>
  );
}

function PersonCell({ u }: { u: SiteUser }) {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const on = crewShiftAt(app.ds.calendar, u.crew, app.now);
  const title = titleLabel(u);
  return (
    <>
      {title || <span className="muted">—</span>}
      {u.crew && <div className="small">{crewLabel(u.crew)}{on ? (on.onShift ? ` · on ${on.shift} shift now` : ' · off shift now') : ''}</div>}
      {u.accessUntil && (
        <div className={`small ${accessEnded(u, app.now) ? 'status down' : 'muted'}`}>
          {accessEnded(u, app.now) ? 'Access ended ' : 'Access to the end of '}{lastDayOfAccess(u.accessUntil, tz)}
        </div>
      )}
    </>
  );
}

function ActingForm({ user, onDone }: { user: SiteUser; onDone: () => void }) {
  const app = useApp();
  const [role, setRole] = useState<Role>('superintendent');
  const [until, setUntil] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<string[] | null>(null);
  const [done, setDone] = useState(false);
  const ask = () => {
    const r = app.runRequest((c) => requestActingRole(c, app.users, app.requests, user.id, role, until, reason));
    if (r.ok) setDone(true); else setErrors(r.errors);
  };
  return (
    <Panel title={`Acting role for ${user.name}`} onClose={onDone}>
      {done ? <p role="status">✓ Sent for approval. Once a superintendent approves, {user.name} acts as {ROLE_LABELS[role]} until the end of {until}, then goes back to {ROLE_LABELS[user.role]} automatically.</p> : (
        <>
          <p className="small muted">For leave and shift cover (plan 11.3). A superintendent who did not ask approves it. It ends by itself at midnight site time after the last day.</p>
          <div className="grid two">
            <label className="field"><span>Acting as</span><select value={role} onChange={(e) => setRole(e.target.value as Role)}>{(['supervisor', 'reliability_engineer', 'superintendent'] as Role[]).filter((r) => r !== user.role).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select></label>
            <label className="field"><span>Last day</span><input type="date" value={until} onChange={(e) => setUntil(e.target.value)} /></label>
            <label className="field"><span>Reason</span><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Covers Sol on leave" /></label>
          </div>
          <Errors list={errors} />
          <button className="btn primary" onClick={ask}>Ask for approval</button>
        </>
      )}
    </Panel>
  );
}

// ---------- targets ----------

const fmtTarget = (kpi: TargetKpi, v: number) => (TARGET_KPIS[kpi].unit === '%' ? `${(v * 100).toFixed(1)}%` : `${v.toFixed(1)} h`);

function Targets() {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const p = permission(app.actor, 'change_targets');
  const allowed = p === 'propose' || p === 'approve';
  const [kpi, setKpi] = useState<TargetKpi>('pa');
  const [model, setModel] = useState('');
  const [value, setValue] = useState('');
  const [amber, setAmber] = useState('');
  const [from, setFrom] = useState<'next_shift' | 'date'>('next_shift');
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<string[] | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const pct = TARGET_KPIS[kpi].unit === '%';
  const models = [...new Set(app.ds.assets.map((a) => a.model))].sort();
  const history = [...app.targetList].sort((a, b) => Date.parse(b.setAt) - Date.parse(a.setAt));
  const pending = app.requests.filter((r) => r.kind === 'target' && r.status === 'pending');

  const save = () => {
    const v = Number(value) / (pct ? 100 : 1);
    const a = Number(amber || 0) / (pct ? 100 : 1);
    const r = app.runRequest((c) => proposeTarget(c, app.targetList, app.requests, { kpi, fleet: 'Haul trucks', model: model || undefined, value: v, amber: a, from: from === 'next_shift' ? 'next_shift' : date, reason }));
    if (r.ok) { setErrors(null); setSaved(`Sent for approval: ${r.records.at(-1)!.title}. A superintendent who did not ask approves it in Console → Approvals; it applies from then.`); setValue(''); setReason(''); }
    else { setSaved(null); setErrors(r.errors); }
  };

  return (
    <>
      <section className="card">
        <h3>Targets in force now · Haul trucks</h3>
        <table>
          <thead><tr><th>KPI</th><th className="num">Target</th><th className="num">Amber band</th><th>Since</th><th>Set by</th></tr></thead>
          <tbody>
            {(Object.keys(TARGET_KPIS) as TargetKpi[]).map((k) => {
              const t = targetFor(app.targetList, k, { fleet: 'Haul trucks' }, app.now);
              const v = app.targetOf(k);
              return (
                <tr key={k}>
                  <td>{TARGET_KPIS[k].label}</td>
                  <td className="num">{v ? fmtTarget(k, v.value) : '—'}</td>
                  <td className="num">{v ? `${TARGET_KPIS[k].higherIsBetter ? '−' : '+'}${TARGET_KPIS[k].unit === '%' ? `${(v.amber * 100).toFixed(1)} pts` : `${v.amber.toFixed(1)} h`}` : '—'}</td>
                  <td>{t ? siteTime(t.effectiveFrom, tz, true) : v ? 'Placeholder' : 'Not set'}</td>
                  <td>{t ? app.userName(t.setBy) : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="small muted">Green on or better than target, amber within the band, red beyond it. A model target overrides the fleet target for that model.</p>
      </section>

      <section className="card">
        <h3>Ask for a target change</h3>
        <p className="small muted">{allowed ? 'A superintendent who did not ask approves it before it applies (plan 11.3).' : 'Reliability engineers and superintendents ask for target changes; a superintendent approves them.'}</p>
        <fieldset disabled={!allowed} style={{ border: 0, padding: 0, margin: 0 }}>
          <div className="grid two">
            <label className="field"><span>KPI</span><select value={kpi} onChange={(e) => setKpi(e.target.value as TargetKpi)}>{(Object.keys(TARGET_KPIS) as TargetKpi[]).map((k) => <option key={k} value={k}>{TARGET_KPIS[k].label}</option>)}</select></label>
            <label className="field"><span>Applies to</span><select value={model} onChange={(e) => setModel(e.target.value)}><option value="">All haul trucks</option>{models.map((m) => <option key={m} value={m}>Model {m} only</option>)}</select></label>
            <label className="field"><span>Target ({pct ? '%' : 'hours'})</span><input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder={pct ? 'e.g. 90' : 'e.g. 120'} /></label>
            <label className="field"><span>Amber band ({pct ? 'points' : 'hours'})</span><input inputMode="decimal" value={amber} onChange={(e) => setAmber(e.target.value)} placeholder={pct ? 'e.g. 3' : 'e.g. 10'} /></label>
            <div className="field"><span>Applies from</span>
              <label className="small"><input type="radio" checked={from === 'next_shift'} onChange={() => setFrom('next_shift')} /> The next shift</label>
              <label className="small"><input type="radio" checked={from === 'date'} onChange={() => setFrom('date')} /> A date (00:00 site time) <input type="date" value={date} onChange={(e) => { setDate(e.target.value); setFrom('date'); }} /></label>
            </div>
            <label className="field"><span>Reason</span><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. 2027 budget" /></label>
          </div>
          <p className="small muted">Affects: the Performance page, the weekly pack and red, amber and green on every PA and utilisation figure from that date. Past weeks keep the target that applied then.</p>
          <Errors list={errors} />
          {saved && <p className="small" role="status">✓ {saved}</p>}
          <button className="btn primary" onClick={save}>Ask for approval</button>
        </fieldset>
        {pending.length > 0 && (
          <>
            <h4>Waiting for approval</h4>
            <ul className="small">{pending.map((r) => <li key={r.id}>{r.title}, asked by {app.userName(r.requestedBy)} {siteTime(r.requestedAt, tz, true)}. <a href="#/console/approvals">Open</a></li>)}</ul>
          </>
        )}
      </section>

      <section className="card">
        <h3>Target history</h3>
        {history.length === 0 ? <p className="small muted">No targets set yet. The app uses placeholders (PA 90%, utilisation 85%).</p> : (
          <div className="table-wrap"><table>
            <thead><tr><th>KPI</th><th>Applies to</th><th className="num">Target</th><th>From</th><th>Set by</th><th>Set at</th><th>Reason</th></tr></thead>
            <tbody>{history.map((t) => <tr key={t.id}><td>{TARGET_KPIS[t.kpi].label}</td><td>{t.model ? `Model ${t.model}` : t.fleet ?? 'All'}</td><td className="num">{fmtTarget(t.kpi, t.value)}</td><td>{siteTime(t.effectiveFrom, tz, true)}</td><td>{app.userName(t.setBy)}{t.approvedBy ? <div className="small muted">approved by {app.userName(t.approvedBy)}</div> : null}</td><td>{siteTime(t.setAt, tz, true)}</td><td>{t.reason}</td></tr>)}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}

// ---------- component structure ----------

/** The Admin builds level 2 of the failure hierarchy (system > major component > component) here (docs/component-structure.md). */
function ComponentStructure() {
  const app = useApp();
  const allowed = can(app.actor, 'edit_codes');
  const [err, setErr] = useState<string[] | null>(null);
  const [warn, setWarn] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [newSystem, setNewSystem] = useState('');
  const used = new Map<string, number>();
  for (const f of app.flags) { const k = `${f.release?.system ?? f.system ?? ''}|${f.release?.majorComponent ?? ''}`; used.set(k, (used.get(k) ?? 0) + 1); }
  const systems = [...new Set([...(app.ds.majorComponents.length ? [] : Object.keys(SYSTEMS)), ...app.ds.majorComponents.map((m) => m.system), ...app.flags.map((f) => f.release?.system ?? f.system ?? '').filter(Boolean)])].sort();
  const done = (r: { ok: boolean; errors?: string[]; warnings?: string[] }) => { if (r.ok) { setErr(null); setWarn(r.warnings ?? []); } else setErr(r.errors ?? []); return r.ok; };
  const add = (system: string) => {
    const name = drafts[system] ?? '';
    if (done(app.runMajors((x, l) => addMajor(x, l, app.ds.site.id, system, name)))) setDrafts({ ...drafts, [system]: '' });
  };
  const loadList = (replace: boolean) => {
    const n = Object.values(MOBILE_EQUIPMENT_STRUCTURE).reduce((t, v) => t + v.length, 0);
    const msg = `Load the mobile equipment list: ${Object.keys(MOBILE_EQUIPMENT_STRUCTURE).length} systems and ${n} major components.`
      + (replace ? ' The current major components and system reason codes that are not on this list will be retired (not deleted; old failures keep them).' : ' Anything already there stays.');
    if (!window.confirm(msg)) return;
    const r = app.runMajors((x, l) => importMajors(x, l, app.ds.site.id, MOBILE_EQUIPMENT_STRUCTURE, replace));
    if (!done(r)) return;
    const c = app.runConsole('codes', (x) => addSystemCodes(x, app.codes, Object.keys(MOBILE_EQUIPMENT_STRUCTURE), replace));
    if (!c.ok) setErr(c.errors ?? []);
  };
  const rename = (m: MajorComponent) => {
    const name = window.prompt(`New name for ${m.name}`, m.name); if (!name) return;
    const why = window.prompt('Reason for the change') ?? ''; if (!why.trim()) return;
    done(app.runMajors((x, l) => renameMajor(x, l, m.id, name, why)));
  };
  const retire = (m: MajorComponent) => {
    const why = window.prompt(`Reason for retiring ${m.name}`) ?? ''; if (!why.trim()) return;
    done(app.runMajors((x, l) => retireMajor(x, l, m.id, why)));
  };
  return (
    <>
      <section className="card stack">
        <h3 style={{ margin: 0 }}>Component structure</h3>
        <p className="small muted">Level 1 is the system, level 2 the major component (the Admin builds it here; people pick it from a list when they record a failure), level 3 the component (typed in).
          {' '}Major components are retired, never deleted, so old failures keep the name they were recorded with.{allowed ? '' : ' Only the Admin changes this.'}</p>
        <Errors list={err} />
        {warn.length > 0 && <ul className="small warnbox">{warn.map((w) => <li key={w}>{w}</li>)}</ul>}
        {allowed && (
          <div className="row" style={{ gap: 8 }}>
            <input aria-label="New system" placeholder="Add a system" value={newSystem} onChange={(e) => setNewSystem(e.target.value)} />
            <button className="btn" disabled={!newSystem.trim()} onClick={() => { const s = newSystem.trim(); setDrafts({ ...drafts, [s]: drafts[s] ?? '' }); setNewSystem(''); }}>Add system</button>
          </div>
        )}
        {allowed && (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="btn" onClick={() => loadList(false)}>Load the mobile equipment list (add)</button>
            <button className="btn" onClick={() => loadList(true)}>Load it and retire the rest</button>
          </div>
        )}
      </section>
      {[...new Set([...systems, ...Object.keys(drafts)])].sort().map((system) => {
        const list = app.ds.majorComponents.filter((m) => m.system === system && !m.retiredAt).sort((a, b) => a.order - b.order);
        const gone = app.ds.majorComponents.filter((m) => m.system === system && m.retiredAt);
        return (
          <section className="card stack" key={system}>
            <h3 style={{ margin: 0 }}>{system}</h3>
            {list.length === 0 && <p className="small muted">No major components yet, so people type this level in by hand.</p>}
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
              {list.map((m) => (
                <li key={m.id} className="row" style={{ justifyContent: 'space-between' }}>
                  <span>{m.name} <span className="small muted">{used.get(`${system}|${m.name}`) ?? 0} failures</span></span>
                  {allowed && <span className="row" style={{ gap: 6 }}><button className="btn" onClick={() => rename(m)}>Rename</button><button className="btn danger" onClick={() => retire(m)}>Retire</button></span>}
                </li>
              ))}
            </ul>
            {allowed && (
              <div className="row" style={{ gap: 8 }}>
                <input aria-label={`New major component under ${system}`} placeholder="New major component" value={drafts[system] ?? ''} onChange={(e) => setDrafts({ ...drafts, [system]: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') add(system); }} />
                <button className="btn" disabled={!(drafts[system] ?? '').trim()} onClick={() => add(system)}>Add</button>
              </div>
            )}
            {gone.length > 0 && <details><summary className="small">Retired ({gone.length})</summary><ul className="small">{gone.map((m) => <li key={m.id}>{m.name}: {m.retiredReason}</li>)}</ul></details>}
          </section>
        );
      })}
      <p className="small muted">Failures with no major component show as "Not recorded" in the Reliability charts. Coding quality shows how many.</p>
    </>
  );
}

// ---------- flags and codes ----------

function Codes() {
  const app = useApp();
  const allowed = can(app.actor, 'edit_codes');
  const [edit, setEdit] = useState<ReasonCode | 'new' | null>(null);
  const live = app.codes.filter((c) => !c.retiredAt);
  const gone = app.codes.filter((c) => c.retiredAt);
  return (
    <>
      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>Reason codes</h3>
          <button className="btn primary" disabled={!allowed} onClick={() => setEdit('new')}>Add code</button>
        </div>
        <p className="small muted">{allowed ? 'Codes are retired, never deleted, so old flags keep their reason.' : permission(app.actor, 'edit_codes') === 'propose' ? 'Code change proposals come later. The Admin makes changes for now.' : 'Only the Admin can change codes.'}</p>
        {edit && <CodeForm code={edit === 'new' ? null : edit} onDone={() => setEdit(null)} />}
        <div className="table-wrap">
          <table>
            <thead><tr><th>Code</th><th>Label</th><th>For</th><th>Maximo code</th><th /></tr></thead>
            <tbody>{live.map((c) => (
              <tr key={c.id}><td><code>{c.code}</code></td><td>{c.label}</td><td>{c.appliesTo}</td><td>{c.externalCode ?? <span className="muted">not mapped</span>}</td>
                <td>{allowed && <button className="btn" onClick={() => setEdit(c)}>Change</button>}</td></tr>
            ))}</tbody>
          </table>
        </div>
        {gone.length > 0 && (
          <details><summary className="small">Retired codes ({gone.length})</summary>
            <ul className="small">{gone.map((c) => <li key={c.id}><code>{c.code}</code> {c.label}: {c.retiredReason}</li>)}</ul>
          </details>
        )}
      </section>
      <FlagRules />
    </>
  );
}

function CodeForm({ code, onDone }: { code: ReasonCode | null; onDone: () => void }) {
  const app = useApp();
  const [c, setC] = useState(code?.code ?? '');
  const [label, setLabel] = useState(code?.label ?? '');
  const [appliesTo, setAppliesTo] = useState<ReasonCode['appliesTo']>(code?.appliesTo ?? 'unscheduled');
  const [ext, setExt] = useState(code?.externalCode ?? '');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<string[] | null>(null);
  const inUse = code ? app.flags.filter((f) => f.reasonCode === code.label).length : 0;
  const save = () => {
    const r = code
      ? app.runConsole('codes', (x) => editCode(x, app.codes, code.id, { label, appliesTo, externalCode: ext }, reason))
      : app.runConsole('codes', (x) => addCode(x, app.codes, { code: c, label, appliesTo, externalCode: ext }));
    if (r.ok) onDone(); else setErrors(r.errors);
  };
  const retire = () => {
    const r = app.runConsole('codes', (x) => retireCode(x, app.codes, code!.id, reason));
    if (r.ok) onDone(); else setErrors(r.errors);
  };
  return (
    <Panel title={code ? `Change ${code.code}` : 'Add reason code'} onClose={onDone}>
      <div className="grid two">
        <label className="field"><span>Code</span><input value={c} disabled={!!code} onChange={(e) => setC(e.target.value.toUpperCase())} /></label>
        <label className="field"><span>Label shown when flagging</span><input value={label} onChange={(e) => setLabel(e.target.value)} /></label>
        <label className="field"><span>For</span><select value={appliesTo} onChange={(e) => setAppliesTo(e.target.value as ReasonCode['appliesTo'])}><option value="unscheduled">Unscheduled</option><option value="scheduled">Scheduled</option></select></label>
        <label className="field"><span>Maximo failure class or problem code</span><input value={ext} onChange={(e) => setExt(e.target.value)} /></label>
        {code && <label className="field"><span>Reason for the change</span><input value={reason} onChange={(e) => setReason(e.target.value)} /></label>}
      </div>
      {code && <p className="small muted">Affects: new flags only. {inUse} existing flags use this reason and keep it as entered.</p>}
      <Errors list={errors} />
      <div className="row">
        <button className="btn primary" onClick={save}>{code ? 'Save' : 'Add code'}</button>
        {code && <button className="btn danger" onClick={retire}>Retire code</button>}
      </div>
    </Panel>
  );
}
