// Component structure: the managed list of major components under each system (docs/component-structure.md).
// Level 1 is the system, level 2 the major component (picked from this list), level 3 the component (typed by the
// technician). The Admin builds the list; the release form and the unit screen offer it as a drop-down.
// Pure commands that return new records and audit entries; nothing is deleted, a major component is retired with a reason.

import type { ConsoleContext, ConsoleResult } from './console.js';
import { can } from './permissions.js';
import type { AuditEntry } from './types.js';

export const MAJOR_LIMITS = { nameMax: 60, systemMax: 60, reasonMax: 300 } as const;

export interface MajorComponent {
  id: string;
  siteId: string;
  system: string;
  name: string;
  order: number;
  retiredAt?: string;
  retiredReason?: string;
}

/** The starting structure for a new or demo site: system, then major component, then the components usually seen under it. */
export const DEFAULT_STRUCTURE: Record<string, Record<string, string[]>> = {
  Engine: { 'Air system': ['Turbocharger', 'Aftercooler'], 'Fuel system': ['Fuel pump', 'Injector'] },
  Transmission: { 'Torque converter': ['Torque converter'], Gearbox: ['Clutch pack', 'Control valve'] },
  Hydraulics: { 'Hoist circuit': ['Hoist cylinder', 'Hose'], 'Pumps and valves': ['Hydraulic pump', 'Steering valve'] },
  Brakes: { 'Service brakes': ['Brake pack', 'Brake valve'], 'Brake control': ['Accumulator'] },
  Suspension: { Struts: ['Front strut', 'Rear strut'], Linkage: ['A-frame'] },
  Electrical: { 'Charging and starting': ['Alternator', 'Starter'], 'Wiring and sensing': ['Harness', 'Sensor'] },
  Tyres: { Tyres: ['Front tyre', 'Rear tyre'], Wheel: ['Rim'] },
  Cooling: { 'Radiator system': ['Radiator', 'Fan drive'], 'Water circuit': ['Water pump'] },
  'Frame and body': { Frame: ['Frame rail'], Body: ['Body pad', 'Tray'] },
  'Final drives': { 'Planetary drive': ['Planetary', 'Seal'], 'Wheel end': ['Wheel bearing'] },
  Steering: { 'Steering circuit': ['Steering cylinder', 'Pump'], Linkage: ['Tie rod'] },
};

/** The default major component for a component seen under a system (used to fill in the demo and to suggest on import). */
export function defaultMajorFor(system: string, component: string | undefined): string | undefined {
  if (!component) return undefined;
  const s = DEFAULT_STRUCTURE[system];
  if (!s) return undefined;
  return Object.keys(s).find((m) => s[m]!.some((c) => c.toLowerCase() === component.trim().toLowerCase()));
}

export function defaultMajorComponents(siteId: string, newId: (n: number) => string): MajorComponent[] {
  let n = 0;
  return Object.entries(DEFAULT_STRUCTURE).flatMap(([system, majors]) =>
    Object.keys(majors).map((name, i) => ({ id: newId(++n), siteId, system, name, order: i + 1 })));
}

export const activeMajors = (list: MajorComponent[]) => list.filter((m) => !m.retiredAt);

/** The names to offer for a system, in the Admin's order. Empty when none are set up for it. */
export function majorNames(list: MajorComponent[], system: string | undefined): string[] {
  if (!system) return [];
  return activeMajors(list).filter((m) => m.system === system).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)).map((m) => m.name);
}

/** Systems that have at least one major component, in name order. */
export const systemsWithMajors = (list: MajorComponent[]) => [...new Set(activeMajors(list).map((m) => m.system))].sort((a, b) => a.localeCompare(b));

const refuse = <T>(...errors: string[]): ConsoleResult<T> => ({ ok: false, errors });
const entry = (ctx: ConsoleContext, action: string, id: string, before: unknown, after: unknown, reason?: string): AuditEntry =>
  ({ at: ctx.now, userId: ctx.actor.userId, action, entity: 'major_component', entityId: id, before, after, ...(reason ? { reason } : {}) });
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const WHO = 'Only the Admin builds the component structure.';

function problems(list: MajorComponent[], system: string, name: string): string[] {
  const e: string[] = [];
  if (!system.trim()) e.push('Choose a system.');
  if (system.trim().length > MAJOR_LIMITS.systemMax) e.push(`The system is at most ${MAJOR_LIMITS.systemMax} characters.`);
  if (!name.trim()) e.push('Give the major component a name.');
  if (name.trim().length > MAJOR_LIMITS.nameMax) e.push(`The name is at most ${MAJOR_LIMITS.nameMax} characters.`);
  if (name.trim() && list.some((m) => same(m.system, system) && same(m.name, name))) e.push(`${system.trim()} already has a major component called ${name.trim()}.`);
  return e;
}

export function addMajor(ctx: ConsoleContext, list: MajorComponent[], siteId: string, system: string, name: string): ConsoleResult<MajorComponent> {
  if (!can(ctx.actor, 'edit_codes')) return refuse(WHO);
  const e = problems(activeMajors(list), system, name);
  if (e.length) return refuse(...e);
  const order = Math.max(0, ...activeMajors(list).filter((m) => m.system === system.trim()).map((m) => m.order)) + 1;
  const m: MajorComponent = { id: ctx.newId(), siteId, system: system.trim(), name: name.trim(), order };
  return { ok: true, records: [...list, m], audit: [entry(ctx, 'add_major_component', m.id, null, m)], warnings: [] };
}

/** Rename. Failures already recorded keep the name they were recorded with. */
export function renameMajor(ctx: ConsoleContext, list: MajorComponent[], id: string, name: string, reason: string): ConsoleResult<MajorComponent> {
  if (!can(ctx.actor, 'edit_codes')) return refuse(WHO);
  const m = list.find((x) => x.id === id && !x.retiredAt);
  if (!m) return refuse('That major component is retired.');
  const e = problems(activeMajors(list).filter((x) => x.id !== id), m.system, name);
  if (!reason.trim()) e.push('Give a reason for the change.');
  if (e.length) return refuse(...e);
  const after: MajorComponent = { ...m, name: name.trim() };
  return { ok: true, records: list.map((x) => (x.id === id ? after : x)), audit: [entry(ctx, 'rename_major_component', id, m, after, reason.trim())], warnings: ['Failures already recorded keep the old name. Retire this one and add the new name if you want a clean split.'] };
}

/** Retire, never delete. Old failures keep it; the drop-down no longer offers it. */
export function retireMajor(ctx: ConsoleContext, list: MajorComponent[], id: string, reason: string): ConsoleResult<MajorComponent> {
  if (!can(ctx.actor, 'edit_codes')) return refuse(WHO);
  const m = list.find((x) => x.id === id && !x.retiredAt);
  if (!m) return refuse('That major component is already retired.');
  if (!reason.trim()) return refuse('Give a reason.');
  if (reason.trim().length > MAJOR_LIMITS.reasonMax) return refuse(`The reason is at most ${MAJOR_LIMITS.reasonMax} characters.`);
  const after: MajorComponent = { ...m, retiredAt: ctx.now, retiredReason: reason.trim() };
  return { ok: true, records: list.map((x) => (x.id === id ? after : x)), audit: [entry(ctx, 'retire_major_component', id, m, after, reason.trim())], warnings: [] };
}
