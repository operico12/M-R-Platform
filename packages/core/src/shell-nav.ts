// Navigation for the icon-rail layout (docs/shell.md): seven main areas on the rail, the pages of the chosen
// area as the pill tabs along the top. Built on MENU_PAGES, so a page cannot be in the menu and missing here:
// the test checks that every menu page sits in exactly one area. Pure data and functions.

import { MENU_PAGES, pageForRoute, type MenuPage } from './menu.js';

export type ShellAreaId = 'board' | 'today' | 'assets' | 'analyse' | 'improve' | 'data' | 'admin';

export interface ShellArea {
  id: ShellAreaId;
  label: string;
  /** Pages of the area, in tab order. */
  pages: string[];
}

export const SHELL_AREAS: ShellArea[] = [
  { id: 'board', label: 'Status board', pages: ['#/board', '#/lines', '#/plant'] },
  { id: 'today', label: 'Today', pages: ['#/alerts', '#/work', '#/inspections', '#/pack'] },
  { id: 'assets', label: 'Assets', pages: ['#/units', '#/history', '#/places', '#/components', '#/condition', '#/spares'] },
  { id: 'analyse', label: 'Analyse', pages: ['#/performance', '#/explore', '#/rcm', '#/calc', '#/assist'] },
  { id: 'improve', label: 'Improve', pages: ['#/actions', '#/rca', '#/projects'] },
  { id: 'data', label: 'Data', pages: ['#/import', '#/quality'] },
  { id: 'admin', label: 'Admin', pages: ['#/console', '#/sites', '#/api', '#/account'] },
];

/** Shorter names for the tabs; the menu's own label is used when none is given. */
export const SHELL_TAB_LABELS: Record<string, string> = {
  '#/board': 'Fleet', '#/lines': 'Shop lines', '#/plant': 'Plant', '#/work': 'Work and PM', '#/pack': 'Weekly pack',
  '#/history': 'History', '#/performance': 'Performance', '#/rca': 'Root cause', '#/import': 'Import', '#/quality': 'Quality',
};

/** Pages that share another page's tab. Downtime is a view of Performance (one page, two views), so it has no tab of its own. */
export const SHELL_MERGED: Record<string, string> = { '#/analysis': '#/performance' };
const tabHref = (href: string) => SHELL_MERGED[href] ?? href;

const areaOfHref = new Map<string, ShellArea>(SHELL_AREAS.flatMap((a) => a.pages.map((h) => [h, a] as const)));

/** The area a route belongs to. Unit and event pages are under Assets; an unknown route falls back to the Status board. */
export function areaForRoute(hash: string): ShellArea {
  const p = pageForRoute(hash);
  return (p && areaOfHref.get(tabHref(p.href))) || SHELL_AREAS[0]!;
}

export interface ShellTab { href: string; label: string; page: MenuPage }

/** The tabs of an area, in order, without the hidden pages (an empty plant). */
export function tabsForArea(area: ShellArea, hidden: string[] = []): ShellTab[] {
  const byHref = new Map(MENU_PAGES.map((p) => [p.href, p]));
  return area.pages.filter((h) => !hidden.includes(h) && byHref.has(h)).map((h) => {
    const page = byHref.get(h)!;
    return { href: h, label: SHELL_TAB_LABELS[h] ?? page.label, page };
  });
}

/** The tab that is lit for a route (`unit/T-101` lights Units). Undefined when the route has no page in the menu. */
export const activeTab = (hash: string): string | undefined => {
  const h = pageForRoute(hash)?.href;
  return h === undefined ? undefined : tabHref(h);
};
