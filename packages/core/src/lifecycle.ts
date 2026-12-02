// Park a unit, or return it to service (docs/parked.md). Parked is a lifecycle status with its own dates,
// not a flag: parked time leaves calendar hours (A7 R2). Intervals are effective-dated and never deleted (rule 5):
// returning to service ends the parked interval and starts an active one.

import { can } from './permissions.js';
import { ms } from './time.js';
import type { Actor, Asset, AssetLifecycleInterval, AuditEntry, Iso } from './types.js';

export const LIFECYCLE_LIMITS = { maxBackdateDays: 7, reasonMax: 300 } as const;

export interface LifecycleContext {
  now: Iso;
  actor: Actor;
  asset: Asset;
  area?: string;
  /** This unit's lifecycle intervals, any status. */
  intervals: AssetLifecycleInterval[];
}

export type LifecycleResult =
  | { ok: true; intervals: AssetLifecycleInterval[]; status: 'active' | 'parked'; at: Iso; audit: AuditEntry[] }
  | { ok: false; errors: string[] };

const fail = (...errors: string[]): LifecycleResult => ({ ok: false, errors });

/** The interval a unit is in at a time. */
export const lifecycleIntervalAt = (intervals: AssetLifecycleInterval[], at: Iso) =>
  intervals.find((l) => ms(l.start) <= ms(at) && (!l.end || ms(at) < ms(l.end)));

function timeErrors(ctx: LifecycleContext, at: Iso): string[] {
  const t = Date.parse(at);
  if (Number.isNaN(t)) return ['The time is not a time.'];
  const e: string[] = [];
  if (t > ms(ctx.now) + 60_000) e.push('The time cannot be in the future.');
  if (ms(ctx.now) - t > LIFECYCLE_LIMITS.maxBackdateDays * 24 * 3_600_000) e.push(`The time can be up to ${LIFECYCLE_LIMITS.maxBackdateDays} days back.`);
  return e;
}

const audit = (ctx: LifecycleContext, action: string, before: unknown, after: unknown, reason?: string, effectiveAt?: Iso): AuditEntry => ({
  at: ctx.now, userId: ctx.actor.userId, action, entity: 'lifecycle', entityId: ctx.asset.id, before, after, reason, ...(effectiveAt ? { effectiveAt } : {}),
});

/** Close the interval the unit is in at `at` (if it is open) and start a new one. Everything else is kept. */
function switchTo(ctx: LifecycleContext, status: 'active' | 'parked', at: Iso): AssetLifecycleInterval[] {
  const out = ctx.intervals.map((l) => (!l.end && ms(l.start) < ms(at) ? { ...l, end: at } : l));
  return [...out, { assetId: ctx.asset.id, status, start: at, end: null }];
}

export function parkUnit(ctx: LifecycleContext, input: { reason: string; at?: Iso }): LifecycleResult {
  if (!can(ctx.actor, 'set_lifecycle', ctx.area ?? ctx.asset.fleet)) return fail('Your role cannot park a unit.');
  const at = input.at ?? ctx.now;
  const reason = input.reason.trim();
  const e = timeErrors(ctx, at);
  if (!reason) e.push('Give a reason for parking.');
  if (reason.length > LIFECYCLE_LIMITS.reasonMax) e.push(`The reason is up to ${LIFECYCLE_LIMITS.reasonMax} characters.`);
  const cur = lifecycleIntervalAt(ctx.intervals, at);
  if (cur && cur.status !== 'active') e.push('That unit is already parked.');
  if (ctx.intervals.some((l) => ms(l.start) >= ms(at) && l.status !== 'active')) e.push('The unit has a later parked period already.');
  if (e.length) return fail(...e);
  const intervals = switchTo(ctx, 'parked', at);
  return { ok: true, intervals, status: 'parked', at, audit: [audit(ctx, 'park_unit', cur?.status ?? 'active', 'parked', reason, input.at)] };
}

export function returnToService(ctx: LifecycleContext, input: { at?: Iso; reason?: string } = {}): LifecycleResult {
  if (!can(ctx.actor, 'set_lifecycle', ctx.area ?? ctx.asset.fleet)) return fail('Your role cannot return a unit to service.');
  const at = input.at ?? ctx.now;
  const e = timeErrors(ctx, at);
  const cur = lifecycleIntervalAt(ctx.intervals, ctx.now);
  if (!cur || cur.status === 'active') e.push('That unit is not parked.');
  else if (ms(at) <= ms(cur.start)) e.push('The unit cannot return before it was parked.');
  if (e.length) return fail(...e);
  const intervals = switchTo(ctx, 'active', at);
  return { ok: true, intervals, status: 'active', at, audit: [audit(ctx, 'return_to_service', cur!.status, 'active', input.reason?.trim() || undefined, input.at)] };
}
