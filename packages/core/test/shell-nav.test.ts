import { describe, expect, it } from 'vitest';
import { MENU_PAGES } from '../src/menu.js';
import { SHELL_AREAS, SHELL_MERGED, activeTab, areaForRoute, tabsForArea } from '../src/shell-nav.js';

describe('shell navigation', () => {
  it('puts every menu page in exactly one area', () => {
    const all = SHELL_AREAS.flatMap((a) => a.pages);
    expect(new Set(all).size).toBe(all.length);
    expect([...all, ...Object.keys(SHELL_MERGED)].sort()).toEqual(MENU_PAGES.map((p) => p.href).sort());
  });

  it('has the six areas, in order', () => {
    expect(SHELL_AREAS.map((a) => a.id)).toEqual(['board', 'today', 'assets', 'analyse', 'improve', 'admin']);
  });

  it('finds the area of a route, sub-routes included', () => {
    expect(areaForRoute('#/board').id).toBe('board');
    expect(areaForRoute('#/unit/T-101').id).toBe('assets');
    expect(areaForRoute('#/event/abc').id).toBe('assets');
    expect(areaForRoute('#/analysis?x=1').id).toBe('analyse');
    expect(areaForRoute('#/rules').id).toBe('admin');
    expect(areaForRoute('#/nope').id).toBe('board');
    expect(areaForRoute('').id).toBe('board');
  });

  it('lists the tabs of an area, leaving out hidden pages', () => {
    const board = SHELL_AREAS[0]!;
    expect(tabsForArea(board).map((t) => t.label)).toEqual(['Fleet', 'Shop lines', 'Plant']);
    expect(tabsForArea(board, ['#/plant']).map((t) => t.href)).toEqual(['#/board', '#/lines']);
    expect(tabsForArea(SHELL_AREAS.find((a) => a.id === 'analyse')!).map((t) => t.label)).toContain('Performance');
    expect(tabsForArea(SHELL_AREAS.find((a) => a.id === 'analyse')!).map((t) => t.label)).not.toContain('Downtime');
    expect(tabsForArea(SHELL_AREAS.find((a) => a.id === 'analyse')!).map((t) => t.label)).toContain('Reliability');
    expect(tabsForArea(SHELL_AREAS.find((a) => a.id === 'admin')!).map((t) => t.href)).toContain('#/import');
  });

  it('lights the tab of the page a route belongs to', () => {
    expect(activeTab('#/unit/T-101')).toBe('#/units');
    expect(activeTab('#/analysis?x=1')).toBe('#/performance');
    expect(activeTab('#/nope')).toBeUndefined();
  });
});
