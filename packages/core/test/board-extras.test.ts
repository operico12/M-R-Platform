// Status board extras (docs/status-board.md): this shift strip and shop line timers, hand-worked.

import { describe, expect, it } from 'vitest';
import { DEFAULT_FLAG_RULES } from '../src/config.js';
import { lineTimers, shiftSummary } from '../src/board-extras.js';
import type { DownFlag } from '../src/types.js';
import { L, LINES, TZ, cal, fixtureFlag, truck } from './helpers.js';

const NOW = L('2026-11-10 14:00'); // day shift 06:00 to 18:00
const inLine = (id: string, unit: string, type: DownFlag['type'], start: string, end: string | null, line: string, eta?: string): DownFlag => {
  const s = L(start);
  return fixtureFlag({
    id, unitId: unit, type, start: s, end: end ? L(end) : null, state: end ? 'released' : 'open',
    stages: [{ stage: 'in_repair', start: s, end: end ? L(end) : null, setBy: 'x', enteredAt: s }],
    locations: [{ kind: 'shop_line', shopLineId: line, start: s, end: end ? L(end) : null, setBy: 'x', enteredAt: s }],
    etas: eta ? [{ eta: L(eta), setBy: 'x', setAt: s }] : [],
  });
};
const flags = [
  inLine('a1', 'a', 'unscheduled', '2026-11-10 08:00', null, 'L2', '2026-11-10 17:00'),
  inLine('b1', 'b', 'scheduled', '2026-11-09 20:00', null, 'L3', '2026-11-10 16:00'),
  inLine('c1', 'c', 'unscheduled', '2026-11-10 07:00', '2026-11-10 09:00', 'L1'),
];
const input = { assets: [truck('a'), truck('b'), truck('c')], flags, smu: [], rules: DEFAULT_FLAG_RULES, now: NOW, calendar: cal, timeZone: TZ };

describe('this shift strip', () => {
  const s = shiftSummary(input);
  it('counts units down now, stops that began this shift, and the longest current stop', () => {
    expect(s.shift).toBe('day');
    expect(s.downNow).toBe(2);
    expect(s.stopsThisShift).toBe(2); // a (08:00) and c (07:00); b began on the night shift
    expect(s.longest).toMatchObject({ unitId: 'b' });
    expect(s.longest!.hours).toBeCloseTo(18, 5); // 20:00 to 14:00 next day
  });
  it('PA so far today uses site midnight to now', () => {
    // 3 units x 14 h = 42 h; down today: a 6 h, b 14 h, c 2 h = 22 h; PA = 20 / 42
    expect(s.paToday).toBeCloseTo(20 / 42, 4);
  });
  it('limits to the chosen units', () => {
    const only = shiftSummary(input, ['a']);
    expect(only.downNow).toBe(1);
    expect(only.longest!.unitId).toBe('a');
    expect(only.paToday).toBeCloseTo(8 / 14, 4);
  });
});

describe('shop line timers', () => {
  it('free places, closed lines and who is in which line', () => {
    const t = lineTimers(LINES, flags, [{ lineId: 'L4', start: L('2026-11-10 06:00'), end: null, reason: 'Crane out' }], NOW);
    const by = (id: string) => t.lines.find((x) => x.line.id === id)!;
    expect(by('L2')).toMatchObject({ state: 'full', free: 0 });
    expect(by('L2').occupants.map((o) => o.unitId)).toEqual(['a']);
    expect(by('L4')).toMatchObject({ state: 'closed', free: 0, closedReason: 'Crane out' });
    expect(by('L1')).toMatchObject({ state: 'free', free: 1 }); // c was released
    expect(t.freeNow).toBe(4); // L1, L5, L6 and the wash pad
    expect(t.soonest).toBeUndefined();
  });
  it('a full line shows the earliest ETA, and the soonest line leads when nothing is free', () => {
    const only = LINES.filter((l) => l.id === 'L2' || l.id === 'L3');
    const t = lineTimers(only, flags, [], NOW);
    expect(t.freeNow).toBe(0);
    expect(t.lines.find((x) => x.line.id === 'L3')!.nextFree).toBe(L('2026-11-10 16:00'));
    expect(t.soonest).toEqual({ lineId: 'L3', at: L('2026-11-10 16:00') });
  });
  it('a full line with no ETA has no next free time; a two-place line with one unit is part full', () => {
    const noEta = [inLine('x1', 'a', 'unscheduled', '2026-11-10 08:00', null, 'L2')];
    const two = [{ ...LINES[1]!, capacity: 2 }];
    expect(lineTimers([LINES[1]!], noEta, [], NOW).lines[0]).toMatchObject({ state: 'full' });
    expect(lineTimers([LINES[1]!], noEta, [], NOW).lines[0]!.nextFree).toBeUndefined();
    expect(lineTimers(two, noEta, [], NOW).lines[0]).toMatchObject({ state: 'part', free: 1 });
  });
  it('leaves retired lines out', () => {
    const t = lineTimers([{ ...LINES[0]!, retiredAt: NOW, retiredReason: 'x' }, LINES[1]!], [], [], NOW);
    expect(t.lines).toHaveLength(1);
  });
});

describe('down time colours and missed ETA', () => {
  it('amber from 4 h, red from 12 h', async () => {
    const { downAge, etaMissed } = await import('../src/board-extras.js');
    expect([0, 3.99, 4, 11.99, 12, 40].map(downAge)).toEqual(['ok', 'ok', 'amber', 'amber', 'red', 'red']);
    expect(etaMissed(flags[0]!, NOW)).toBe(false); // ETA 17:00, now 14:00
    expect(etaMissed(flags[0]!, L('2026-11-10 17:30'))).toBe(true);
    expect(etaMissed(flags[2]!, NOW)).toBe(false); // no ETA is not a missed ETA
  });
});
