// Park a unit or return it to service (docs/parked.md).

import { describe, expect, it } from 'vitest';
import { lifecycleIntervalAt, parkUnit, returnToService, type LifecycleContext } from '../src/lifecycle.js';
import type { AssetLifecycleInterval } from '../src/types.js';
import { L, actor, truck } from './helpers.js';

const T = truck('ht1');
const NOW = L('2026-10-26 12:00');
const ctx = (intervals: AssetLifecycleInterval[], role: Parameters<typeof actor>[0] = 'supervisor', now = NOW): LifecycleContext => ({ now, actor: actor(role), asset: T, intervals });
const parked: AssetLifecycleInterval = { assetId: 'ht1', status: 'parked', start: L('2026-10-01 00:00'), end: null };

describe('returning a parked unit to service', () => {
  it('ends the parked interval and starts an active one, keeping history', () => {
    const r = returnToService(ctx([parked]), { reason: 'Back from storage' });
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.intervals).toEqual([{ ...parked, end: NOW }, { assetId: 'ht1', status: 'active', start: NOW, end: null }]);
    expect(lifecycleIntervalAt(r.intervals, NOW)?.status).toBe('active');
    expect(lifecycleIntervalAt(r.intervals, L('2026-10-10 00:00'))?.status).toBe('parked');
    expect(r.audit[0]).toMatchObject({ action: 'return_to_service', entity: 'lifecycle', entityId: 'ht1', before: 'parked', after: 'active', reason: 'Back from storage' });
  });

  it('can be back-dated up to 7 days, not into the future, not before it was parked', () => {
    expect(returnToService(ctx([parked]), { at: L('2026-10-25 08:00') }).ok).toBe(true);
    expect(returnToService(ctx([parked]), { at: L('2026-10-26 14:00') })).toMatchObject({ ok: false, errors: ['The time cannot be in the future.'] });
    expect(returnToService(ctx([parked]), { at: L('2026-10-18 00:00') })).toMatchObject({ ok: false });
    const recent = { ...parked, start: L('2026-10-26 08:00') };
    expect(returnToService(ctx([recent]), { at: L('2026-10-26 07:00') })).toMatchObject({ ok: false, errors: ['The unit cannot return before it was parked.'] });
  });

  it('refuses a unit that is not parked', () => {
    expect(returnToService(ctx([]))).toEqual({ ok: false, errors: ['That unit is not parked.'] });
    expect(returnToService(ctx([{ assetId: 'ht1', status: 'active', start: L('2026-01-01 00:00'), end: null }]))).toEqual({ ok: false, errors: ['That unit is not parked.'] });
  });

  it('is for supervisors and up; deny by default', () => {
    for (const role of ['viewer', 'technician', 'admin'] as const) expect(returnToService(ctx([parked], role)).ok).toBe(false);
    for (const role of ['supervisor', 'reliability_engineer', 'superintendent'] as const) expect(returnToService(ctx([parked], role)).ok).toBe(true);
    expect(returnToService({ ...ctx([parked], 'admin'), actor: { ...actor('admin'), fullAccess: true } }).ok).toBe(true);
  });
});

describe('parking a unit', () => {
  it('needs a reason, ends an open active interval, and starts a parked one', () => {
    const active: AssetLifecycleInterval = { assetId: 'ht1', status: 'active', start: L('2026-01-01 00:00'), end: null };
    expect(parkUnit(ctx([active]), { reason: '  ' })).toEqual({ ok: false, errors: ['Give a reason for parking.'] });
    const r = parkUnit(ctx([active]), { reason: 'Waiting for a decision on the engine' });
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.intervals).toEqual([{ ...active, end: NOW }, { assetId: 'ht1', status: 'parked', start: NOW, end: null }]);
    expect(r.audit[0]).toMatchObject({ action: 'park_unit', before: 'active', after: 'parked', reason: 'Waiting for a decision on the engine' });
  });

  it('works for a unit with no interval on record, and refuses one already parked', () => {
    expect(parkUnit(ctx([]), { reason: 'Storage' }).ok).toBe(true);
    expect(parkUnit(ctx([parked]), { reason: 'Again' })).toEqual({ ok: false, errors: ['That unit is already parked.'] });
  });

  it('records the back-dated time in the audit entry', () => {
    const r = parkUnit(ctx([]), { reason: 'Storage', at: L('2026-10-25 08:00') });
    expect(r.ok && r.audit[0]!.effectiveAt).toBe(L('2026-10-25 08:00'));
  });

  it('is for supervisors and up', () => {
    for (const role of ['viewer', 'technician', 'admin'] as const) expect(parkUnit(ctx([], role), { reason: 'x' }).ok).toBe(false);
    expect(parkUnit(ctx([], 'superintendent'), { reason: 'x' }).ok).toBe(true);
  });
});
