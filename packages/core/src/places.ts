// Places: the managed list of field locations (docs/places.md). Pit, bench, ramp, haul road, dump, fuel bay,
// park-up and so on, each with an area, so a unit can be moved to a named place and the board, the event page
// and history say where it really is. Pure commands: they check the rules, return the new records and audit
// entries, and never delete anything. A move stores the place's name on the location row, so renaming or
// retiring a place never rewrites history.

import type { ConsoleContext, ConsoleResult } from './console.js';
import { currentLocation } from './flags.js';
import { can } from './permissions.js';
import type { AuditEntry, DownFlag, Iso } from './types.js';

export const PLACE_KINDS = ['pit', 'bench', 'ramp', 'haul_road', 'dump', 'rom_pad', 'crusher', 'fuel', 'wash', 'park_up', 'yard', 'other'] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];
export const PLACE_KIND_LABELS: Record<PlaceKind, string> = {
  pit: 'Pit', bench: 'Bench', ramp: 'Ramp', haul_road: 'Haul road', dump: 'Dump', rom_pad: 'ROM pad', crusher: 'Crusher pad',
  fuel: 'Fuel bay', wash: 'Wash', park_up: 'Park-up', yard: 'Yard', other: 'Other',
};
export const PLACE_LIMITS = { nameMax: 60, areaMax: 40, descriptionMax: 200, reasonMax: 300, maxPlaces: 300 } as const;

export interface Place {
  id: string;
  siteId: string;
  name: string;
  kind: PlaceKind;
  /** Groups places in the pickers: "North pit", "Plant", "Roads". */
  area?: string;
  description?: string;
  retiredAt?: Iso;
  retiredReason?: string;
}

export interface PlaceInput { name: string; kind: PlaceKind; area?: string; description?: string }

const refuse = <T>(...errors: string[]): ConsoleResult<T> => ({ ok: false, errors });
const entry = (ctx: ConsoleContext, action: string, id: string, before: unknown, after: unknown, reason?: string): AuditEntry =>
  ({ at: ctx.now, userId: ctx.actor.userId, action, entity: 'place', entityId: id, before, after, ...(reason ? { reason } : {}) });
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const activePlaces = (places: Place[]) => places.filter((p) => !p.retiredAt);

/** Open places grouped by area for a picker: areas A to Z, places with no area last. */
export function placesByArea(places: Place[]): Array<{ area: string; places: Place[] }> {
  const m = new Map<string, Place[]>();
  for (const p of activePlaces(places)) m.set(p.area?.trim() || '', [...(m.get(p.area?.trim() || '') ?? []), p]);
  return [...m.entries()]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))
    .map(([area, list]) => ({ area: area || 'Other places', places: list.sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true })) }));
}

/** Units at a place now: open flags whose current location is that field place. Scheduled and unscheduled alike. */
export const unitsAt = (name: string, flags: DownFlag[]) =>
  flags.filter((f) => f.state === 'open' && currentLocation(f)?.kind === 'field' && same(currentLocation(f)?.fieldLocation ?? '', name));

/** How often a place has been used: stops that were ever there, and when it was last used. Voided flags are left out. */
export function placeHistory(name: string, flags: DownFlag[]): { stops: number; lastUsed?: Iso } {
  let stops = 0;
  let last: number | undefined;
  for (const f of flags) {
    if (f.state === 'voided') continue;
    const there = f.locations.filter((l) => l.kind === 'field' && same(l.fieldLocation ?? '', name));
    if (!there.length) continue;
    stops++;
    for (const l of there) { const t = Date.parse(l.end ?? l.start); if (last === undefined || t > last) last = t; }
  }
  return { stops, ...(last !== undefined ? { lastUsed: new Date(last).toISOString() } : {}) };
}

function problems(input: PlaceInput, others: Place[]): string[] {
  const e: string[] = [];
  const name = input.name?.trim() ?? '';
  if (!name) e.push('Give the place a name.');
  if (name.length > PLACE_LIMITS.nameMax) e.push(`The name is at most ${PLACE_LIMITS.nameMax} characters.`);
  if (name && others.some((p) => same(p.name, name))) e.push(`There is already a place called ${name}.`);
  if (!PLACE_KINDS.includes(input.kind)) e.push('Choose a kind of place.');
  if ((input.area?.trim().length ?? 0) > PLACE_LIMITS.areaMax) e.push(`The area is at most ${PLACE_LIMITS.areaMax} characters.`);
  if ((input.description?.trim().length ?? 0) > PLACE_LIMITS.descriptionMax) e.push(`The description is at most ${PLACE_LIMITS.descriptionMax} characters.`);
  return e;
}

const build = (base: Pick<Place, 'id' | 'siteId'> & Partial<Place>, input: PlaceInput): Place => {
  const { area: _a, description: _d, ...rest } = base;
  const area = input.area?.trim();
  const description = input.description?.trim();
  return { ...rest, id: base.id, siteId: base.siteId, name: input.name.trim(), kind: input.kind, ...(area ? { area } : {}), ...(description ? { description } : {}) };
};

export function addPlace(ctx: ConsoleContext, places: Place[], siteId: string, input: PlaceInput): ConsoleResult<Place> {
  if (!can(ctx.actor, 'edit_places')) return refuse("Only the superintendent or the site's Admin adds or changes places.");
  const open = activePlaces(places);
  const e = problems(input, open);
  if (open.length >= PLACE_LIMITS.maxPlaces) e.push(`A site can have up to ${PLACE_LIMITS.maxPlaces} places.`);
  if (e.length) return refuse(...e);
  const p = build({ id: ctx.newId(), siteId }, input);
  return { ok: true, records: [...places, p], audit: [entry(ctx, 'add_place', p.id, null, p)], warnings: [] };
}

/** Rename or change a place. Past stops keep the name they were recorded with. */
export function editPlace(ctx: ConsoleContext, places: Place[], id: string, input: PlaceInput, reason?: string): ConsoleResult<Place> {
  if (!can(ctx.actor, 'edit_places')) return refuse("Only the superintendent or the site's Admin adds or changes places.");
  const p = places.find((x) => x.id === id && !x.retiredAt);
  if (!p) return refuse('That place is not open.');
  const e = problems(input, activePlaces(places).filter((x) => x.id !== id));
  if (e.length) return refuse(...e);
  const after = build(p, input);
  const warnings = same(p.name, after.name) ? [] : ['Stops already recorded here keep the old name.'];
  return { ok: true, records: places.map((x) => (x.id === id ? after : x)), audit: [entry(ctx, 'edit_place', id, p, after, reason?.trim() || undefined)], warnings };
}

export function retirePlace(ctx: ConsoleContext, places: Place[], flags: DownFlag[], id: string, reason: string): ConsoleResult<Place> {
  if (!can(ctx.actor, 'edit_places')) return refuse("Only the superintendent or the site's Admin adds or changes places.");
  const p = places.find((x) => x.id === id && !x.retiredAt);
  if (!p) return refuse('That place is not open.');
  const e: string[] = [];
  if (unitsAt(p.name, flags).length) e.push(`${p.name} has a unit at it. Move the unit first.`);
  if (!reason.trim()) e.push('Give a reason for retiring the place.');
  if (reason.trim().length > PLACE_LIMITS.reasonMax) e.push(`The reason is at most ${PLACE_LIMITS.reasonMax} characters.`);
  if (e.length) return refuse(...e);
  const after: Place = { ...p, retiredAt: ctx.now, retiredReason: reason.trim() };
  return { ok: true, records: places.map((x) => (x.id === id ? after : x)), audit: [entry(ctx, 'retire_place', id, p, after, reason.trim())], warnings: [] };
}
