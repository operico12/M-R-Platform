// Places (docs/places.md): the field locations of the site, grouped by area, with the units at each one now
// (scheduled and unscheduled) and, for the superintendent and the Admin, add, rename and retire.
// Every change runs a core command; a move to a place is done on the unit's own sheet.

import {
  PLACE_KINDS, PLACE_KIND_LABELS, PLACE_LIMITS, addPlace, can, editPlace, placeHistory, placesByArea, retirePlace, unitsAt,
  type Asset, type Place, type PlaceKind,
} from '@mr/core';
import { useMemo, useState } from 'react';
import { FlagSheet } from '../components/FlagSheet';
import { fmtHours, hoursSince, siteTime } from '../format';
import { useApp } from '../store';

export function Places() {
  const app = useApp();
  const tz = app.ds.site.timeZone;
  const canEdit = can(app.actor, 'edit_places');
  const [open, setOpen] = useState<Asset | null>(null);
  const [manage, setManage] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [q, setQ] = useState('');
  const [onlyUsed, setOnlyUsed] = useState(false);
  const unit = (id: string) => app.ds.assets.find((a) => a.id === id);
  const groups = useMemo(() => placesByArea(app.ds.places), [app.ds.places]);
  const retired = app.ds.places.filter((p) => p.retiredAt);
  const stats = useMemo(() => new Map(app.ds.places.map((p) => [p.id, { here: unitsAt(p.name, app.flags), ...placeHistory(p.name, app.flags) }])), [app.ds.places, app.flags]);
  const total = groups.reduce((n, g) => n + g.places.length, 0);
  const unitsOut = [...stats.values()].reduce((n, s) => n + s.here.length, 0);
  const match = (p: Place) => (!q.trim() || `${p.name} ${p.area ?? ''} ${PLACE_KIND_LABELS[p.kind]}`.toLowerCase().includes(q.trim().toLowerCase())) && (!onlyUsed || (stats.get(p.id)?.here.length ?? 0) > 0);

  return (
    <div className="stack places">
      <div className="page-head">
        <h2>Places</h2>
        {canEdit && <button type="button" className="btn" onClick={() => setManage(!manage)} aria-expanded={manage}>{manage ? 'Done managing' : 'Manage places'}</button>}
      </div>
      <p className="muted small">Field locations on site. A unit that is down, scheduled or not, can be moved to a place from its own sheet, so the board and history say where it is.</p>
      <div className="sl-summary" aria-label="Places summary">
        <div><b>{total}</b> places</div>
        <div><b>{groups.length}</b> areas</div>
        <div><b>{unitsOut}</b> {unitsOut === 1 ? 'unit' : 'units'} at a place now</div>
      </div>
      <div className="row wrap">
        <input type="search" placeholder="Find a place" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a place" />
        <label className="check"><input type="checkbox" checked={onlyUsed} onChange={(e) => setOnlyUsed(e.target.checked)} /> Only places with a unit</label>
      </div>
      {msg && <p role="status" className={msg.ok ? 'ok' : 'err'}>{msg.text}</p>}
      {manage && canEdit && <AddPlace onMsg={setMsg} areas={groups.map((g) => g.area).filter((a) => a !== 'Other places')} />}

      {groups.map((g) => {
        const list = g.places.filter(match);
        if (!list.length) return null;
        return (
          <section key={g.area} className="card" aria-label={g.area}>
            <h3>{g.area} <span className="muted small">{list.length}</span></h3>
            <ul className="place-list">
              {list.map((p) => {
                const s = stats.get(p.id)!;
                return (
                  <li key={p.id} className="place-row">
                    <div className="place-main">
                      <b>{p.name}</b> <span className="fchip ch-muted"><span className="fchip-l">{PLACE_KIND_LABELS[p.kind]}</span></span>
                      {p.description && <div className="muted small">{p.description}</div>}
                      <div className="muted small">{s.stops} {s.stops === 1 ? 'stop' : 'stops'} here{s.lastUsed ? `, last ${siteTime(s.lastUsed, tz, true)}` : ''}</div>
                    </div>
                    <div className="place-units">
                      {s.here.length === 0 ? <span className="muted small">No unit here</span> : s.here.map((f) => {
                        const a = unit(f.unitId);
                        return (
                          <button key={f.id} type="button" className={`sl-occupant ${f.type === 'scheduled' ? 'so-sched' : 'so-unsched'}`} onClick={() => a && setOpen(a)}>
                            <b>{a?.unitNumber ?? f.unitId}</b> <span className="muted small">{f.type === 'scheduled' ? 'Scheduled' : 'Unscheduled'} · {fmtHours(hoursSince(f.start, app.now))}</span>
                          </button>
                        );
                      })}
                    </div>
                    {manage && canEdit && <PlaceEditor place={p} busy={s.here.length > 0} onMsg={setMsg} areas={groups.map((x) => x.area).filter((a) => a !== 'Other places')} />}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {total === 0 && <p className="muted">No places yet.{canEdit ? ' Use Manage places to add one.' : ''}</p>}

      {retired.length > 0 && (
        <details className="card">
          <summary>Retired places ({retired.length})</summary>
          <ul className="place-list">
            {retired.map((p) => <li key={p.id} className="place-row"><div className="place-main"><b>{p.name}</b> <span className="muted small">{p.retiredAt ? siteTime(p.retiredAt, tz, true) : ''}{p.retiredReason ? `, ${p.retiredReason}` : ''}</span></div></li>)}
          </ul>
        </details>
      )}
      {open && <FlagSheet asset={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Fields({ v, set, areas }: { v: { name: string; kind: PlaceKind; area: string; description: string }; set: (n: Partial<typeof v>) => void; areas: string[] }) {
  const listId = 'place-areas';
  return (
    <div className="row wrap">
      <label>Name <input value={v.name} maxLength={PLACE_LIMITS.nameMax} onChange={(e) => set({ name: e.target.value })} /></label>
      <label>Kind <select value={v.kind} onChange={(e) => set({ kind: e.target.value as PlaceKind })}>{PLACE_KINDS.map((k) => <option key={k} value={k}>{PLACE_KIND_LABELS[k]}</option>)}</select></label>
      <label>Area <input list={listId} value={v.area} maxLength={PLACE_LIMITS.areaMax} onChange={(e) => set({ area: e.target.value })} placeholder="North pit" /></label>
      <datalist id={listId}>{areas.map((a) => <option key={a} value={a} />)}</datalist>
      <label>Note <input value={v.description} maxLength={PLACE_LIMITS.descriptionMax} onChange={(e) => set({ description: e.target.value })} /></label>
    </div>
  );
}

function AddPlace({ onMsg, areas }: { onMsg: (m: { ok: boolean; text: string }) => void; areas: string[] }) {
  const app = useApp();
  const blank = { name: '', kind: 'pit' as PlaceKind, area: '', description: '' };
  const [v, setV] = useState(blank);
  const add = () => {
    const r = app.runPlaces((ctx, places) => addPlace(ctx, places, app.ds.site.id, v));
    onMsg(r.ok ? { ok: true, text: `Added ${v.name.trim()}.` } : { ok: false, text: r.errors.join(' ') });
    if (r.ok) setV(blank);
  };
  return (
    <section className="card" aria-label="Add a place">
      <h3>Add a place</h3>
      <Fields v={v} set={(n) => setV({ ...v, ...n })} areas={areas} />
      <button type="button" className="btn primary" disabled={!v.name.trim()} onClick={add}>Add place</button>
    </section>
  );
}

function PlaceEditor({ place, busy, onMsg, areas }: { place: Place; busy: boolean; onMsg: (m: { ok: boolean; text: string }) => void; areas: string[] }) {
  const app = useApp();
  const init = { name: place.name, kind: place.kind, area: place.area ?? '', description: place.description ?? '' };
  const [v, setV] = useState(init);
  const [retiring, setRetiring] = useState(false);
  const [reason, setReason] = useState('');
  const dirty = JSON.stringify(v) !== JSON.stringify(init);
  const save = () => {
    const r = app.runPlaces((ctx, places) => editPlace(ctx, places, place.id, v));
    onMsg(r.ok ? { ok: true, text: `Saved ${v.name.trim()}. ${r.warnings.join(' ')}`.trim() } : { ok: false, text: r.errors.join(' ') });
  };
  const retire = () => {
    const r = app.runPlaces((ctx, places) => retirePlace(ctx, places, app.flags, place.id, reason));
    onMsg(r.ok ? { ok: true, text: `Retired ${place.name}.` } : { ok: false, text: r.errors.join(' ') });
  };
  return (
    <div className="place-edit">
      <Fields v={v} set={(n) => setV({ ...v, ...n })} areas={areas} />
      <div className="row wrap">
        <button type="button" className="btn primary" disabled={!dirty} onClick={save}>Save</button>
        {!retiring && <button type="button" className="linkish small" onClick={() => setRetiring(true)} disabled={busy} title={busy ? 'A unit is here. Move it first.' : undefined}>Retire</button>}
      </div>
      {retiring && (
        <div className="row wrap">
          <label>Reason <input value={reason} maxLength={PLACE_LIMITS.reasonMax} onChange={(e) => setReason(e.target.value)} /></label>
          <button type="button" className="btn danger" disabled={!reason.trim()} onClick={retire}>Retire place</button>
          <button type="button" className="btn" onClick={() => setRetiring(false)}>Cancel</button>
        </div>
      )}
    </div>
  );
}
