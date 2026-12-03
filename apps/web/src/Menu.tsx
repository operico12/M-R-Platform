// Main menu (docs/menu.md): an icon bar of groups, the chosen group's pages beside it,
// pinned and recent pages, and a page search. Pins and recents are kept per person and site
// on this device; they are a convenience, not records.

import {
  MENU_GROUPS, MENU_LIMITS, MENU_PAGES, addRecent, cleanPins, menuPage, pageForRoute, recentToShow, searchPages, togglePin,
  type MenuGroupId, type MenuPage,
} from '@mr/core';
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';

type View = 'pinned' | 'account' | MenuGroupId;

const ICONS: Record<View, ReactNode> = {
  pinned: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />,
  today: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  assets: <path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10" />,
  analyse: <path d="M4 20V10M10 20V4M16 20v-7M2 20h20" />,
  improve: <path d="M9 12l2 2 4-4M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />,
  data: <path d="M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />,
  account: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" /></>,
  admin: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1" /></>,
};

const Svg = ({ children }: { children: ReactNode }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const Icon = ({ v }: { v: View }) => <Svg>{ICONS[v]}</Svg>;
const SEARCH = <><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>;
const SUN = <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>;
const MOON = <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />;

const Star = ({ on }: { on: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">{ICONS.pinned}</svg>
);

function useStored<T>(key: string, read: (v: unknown) => T): [T, (v: T) => void] {
  const load = () => { try { const s = localStorage.getItem(key); return read(s === null ? null : JSON.parse(s)); } catch { return read(null); } };
  const [v, setV] = useState<T>(load);
  useEffect(() => { setV(load()); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (next: T) => { setV(next); try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage can be unavailable */ } };
  return [v, save];
}

const readRecent = (v: unknown) => (Array.isArray(v) ? v.filter((h): h is string => typeof h === 'string' && !!menuPage(h)).slice(0, MENU_LIMITS.recent) : []);

export interface MenuProps {
  hash: string;
  storeKey: string;
  counts: Partial<Record<string, number>>;
  countLabel: (href: string, n: number) => string;
  top: ReactNode;
  /** Who is signed in, sign out, and the demo role picker: shown under the account button. */
  account: ReactNode;
  /** Pages with nothing to show yet (an empty plant) are left out of the lists; search still finds them. */
  hidden?: string[];
  theme: 'light' | 'dark';
  onTheme: (t: 'light' | 'dark') => void;
}


const PAGE_ICONS: Record<string, ReactNode> = {
  '#/board': <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />,
  '#/lines': <path d="M3 5h18v14H3zM3 10h18M9 5v14M15 5v14" />,
  '#/plant': <path d="M3 21V10l6 4v-4l6 4V6h3v15zM3 21h18" />,
  '#/alerts': <path d="M6 9a6 6 0 1 1 12 0c0 6 2 7 2 7H4s2-1 2-7zM10 20a2 2 0 0 0 4 0" />,
  '#/units': <path d="M2 15V9h11v6M13 11h5l3 3v1M2 15h19M7 18a2 2 0 1 0 0-.1M17 18a2 2 0 1 0 0-.1" />,
  '#/history': <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 8v5l3 2" />,
  '#/components': <><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /></>,
  '#/condition': <path d="M4 17a8 8 0 1 1 16 0M12 17l4-5M6 17h.01M18 17h.01" />,
  '#/spares': <path d="M3 8l9-5 9 5-9 5zM3 8v8l9 5 9-5V8M12 13v8" />,
  '#/inspections': <path d="M9 4h6v3H9zM6 5H5v16h14V5h-1M9 13l2 2 4-4" />,
  '#/performance': <path d="M3 12h4l3-8 4 16 3-8h4" />,
  '#/analysis': <path d="M4 20V10M10 20V4M16 20v-7M2 20h20" />,
  '#/explore': <><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>,
  '#/rcm': <path d="M12 3v5M5 21v-5h14v5M12 8v8M5 16V11h14v5M9 3h6v5H9z" />,
  '#/calc': <path d="M5 3h14v18H5zM8 7h8M8 12h2M12 12h2M8 16h2M12 16h2M16 12v4" />,
  '#/assist': <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />,
  '#/actions': <path d="M9 12l2 2 4-4M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />,
  '#/rca': <path d="M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l5 5M8.5 9.5h3M10 8v3" />,
  '#/projects': <path d="M3 8h18v12H3zM9 8V5h6v3M3 13h18" />,
  '#/work': <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.4 2.4-2.6-.6-.6-2.6z" />,
  '#/pack': <path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7" />,
  '#/import': <path d="M12 3v12M7 10l5 5 5-5M4 19h16" />,
  '#/quality': <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4" />,
  '#/console': <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1" /></>,
  '#/sites': <path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" />,
  '#/api': <path d="M14 10a4 4 0 1 0-3.5 4L11 17h2v2h2v2h3v-3l-5.6-5.6A4 4 0 0 0 14 10zM8 9h.01" />,
  '#/account': <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" /></>,
};
const BELL = <path d="M6 9a6 6 0 1 1 12 0c0 6 2 7 2 7H4s2-1 2-7zM10 20a2 2 0 0 0 4 0" />;
const CHEV = <path d="M6 9l6 6 6-6" />;
const MENU_ICON = <path d="M4 6h16M4 12h16M4 18h16" />;
const PageIcon = ({ p }: { p: MenuPage }) => <svg className="sb-ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PAGE_ICONS[p.href] ?? ICONS[p.group as View]}</svg>;

export function Menu({ hash, storeKey, counts, countLabel, top, account, theme, onTheme, hidden = [] }: MenuProps) {
  const current = pageForRoute(hash);
  const [pins, setPins] = useStored(`mr.pins.${storeKey}`, cleanPins);
  const [recent, setRecent] = useStored(`mr.recent.${storeKey}`, readRecent);
  const [shut, setShut] = useStored<string[]>('mr.menu.shut', (v) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []));
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [you, setYou] = useState(false);
  const search = useRef<HTMLInputElement>(null);

  // Follow the page: remember it as recent, close the phone drawer.
  useEffect(() => {
    if (!current) return;
    if (current.href !== '#/tv') setRecent(addRecent(recent, current.href));
    setDrawer(false);
  }, [current?.href]); // eslint-disable-line react-hooks/exhaustive-deps

  // "/" and Ctrl or Cmd + K jump to the search, unless someone is typing (the calculator finder moved to Ctrl + Shift + K).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      const slash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !typing;
      const k = (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k';
      if (!slash && !k) return;
      e.preventDefault();
      setDrawer(true);
      window.setTimeout(() => search.current?.focus(), 0);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const pin = (href: string) => {
    const r = togglePin(pins, href);
    if (r.ok) { setPins(r.pins); setMsg(null); } else setMsg(r.error);
  };
  const results = useMemo(() => searchPages(q), [q]);
  const go = (href: string) => { window.location.hash = href; setQ(''); setDrawer(false); };
  const toggle = (id: string) => setShut(shut.includes(id) ? shut.filter((x) => x !== id) : [...shut, id]);

  const row = (p: MenuPage, showGroup = false) => {
    const n = counts[p.href] ?? 0;
    const on = pins.includes(p.href);
    return (
      <li key={p.href} className="sb-row">
        <a href={p.href} aria-current={current?.href === p.href ? 'page' : undefined} onClick={() => { setQ(''); setDrawer(false); }}>
          <PageIcon p={p} />
          <span className="sb-label">{p.label}{showGroup && <small> · {MENU_GROUPS.find((g) => g.id === p.group)?.label}</small>}</span>
          {n > 0 && <span className="nav-count" aria-label={countLabel(p.href, n)}>{n}</span>}
        </a>
        <button type="button" className="sb-pin" aria-pressed={on} aria-label={`${on ? 'Unpin' : 'Pin'} ${p.label}`} title={on ? 'Unpin' : 'Pin'} onClick={() => pin(p.href)}><Star on={on} /></button>
      </li>
    );
  };

  const pinned = pins.map(menuPage).filter((p): p is MenuPage => !!p);
  const recents = recentToShow(recent, pins).map(menuPage).filter((p): p is MenuPage => !!p);
  const alerts = counts['#/alerts'] ?? 0;

  return (
    <nav className={`menu${drawer ? ' menu--open' : ''}`} aria-label="Main">
      <div className="sb-bar">
        <button type="button" className="sb-burger" aria-expanded={drawer} aria-label="Menu" onClick={() => setDrawer(!drawer)}><Svg>{MENU_ICON}</Svg></button>
        <span className="sb-mark">M&amp;R</span>
      </div>
      <div className="sb-body">
        <div className="sb-top">{top}</div>
        <div className="sb-find">
          <label className="menu-search">
            <Svg>{SEARCH}</Svg>
            <span className="sr-only">Search pages</span>
            <input ref={search} type="search" value={q} placeholder="Search…" aria-keyshortcuts="/ Control+K"
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) go(results[0].href); else if (e.key === 'Escape') { setQ(''); search.current?.blur(); } }} />
            <kbd aria-hidden="true">Ctrl K</kbd>
          </label>
          <a className="sb-bell" href="#/alerts" aria-label={alerts ? `Alerts, ${alerts} open` : 'Alerts'} title="Alerts"><Svg>{BELL}</Svg>{alerts > 0 && <span className="sb-bell-dot" />}</a>
        </div>
        <div className="sb-scroll">
          {q ? (
            <>
              <h2 className="menu-head">Pages</h2>
              {results.length ? <ul className="menu-list">{results.map((p) => row(p, true))}</ul> : <p className="menu-empty">No page matches “{q}”.</p>}
            </>
          ) : (
            <>
              {pinned.length > 0 && (<><h2 className="menu-head">Pinned</h2><ul className="menu-list">{pinned.map((p) => row(p))}</ul></>)}
              {recents.length > 0 && (<><h2 className="menu-head">Recent</h2><ul className="menu-list">{recents.map((p) => row(p))}</ul></>)}
              {MENU_GROUPS.map((g) => {
                const pages = MENU_PAGES.filter((p) => p.group === g.id && !hidden.includes(p.href));
                if (!pages.length) return null;
                const isShut = shut.includes(g.id);
                const waiting = pages.reduce((n, p) => n + (counts[p.href] ?? 0), 0);
                return (
                  <section key={g.id}>
                    <h2 className="menu-head"><button type="button" className="sb-head" aria-expanded={!isShut} onClick={() => toggle(g.id)}>
                      <span>{g.label}</span>{isShut && waiting > 0 && <span className="menu-dot" aria-label={`${waiting} waiting`} />}<Svg>{isShut ? <path d="M9 6l6 6-6 6" /> : CHEV}</Svg>
                    </button></h2>
                    {!isShut && <ul className="menu-list">{pages.map((p) => row(p))}</ul>}
                  </section>
                );
              })}
            </>
          )}
          {msg && <p className="menu-msg" role="status">{msg}</p>}
        </div>
        <div className="sb-foot">
          {you && <div className="sb-you">{account}</div>}
          <div className="row" style={{ gap: 4 }}>
            <button type="button" className="sb-btn" aria-expanded={you} onClick={() => setYou(!you)}><Svg>{ICONS.account}</Svg><span>You</span></button>
            <button type="button" className="sb-btn sb-theme" aria-label={theme === 'dark' ? 'Switch to day mode' : 'Switch to night mode'} title={theme === 'dark' ? 'Night mode is on' : 'Day mode is on'}
              onClick={() => onTheme(theme === 'dark' ? 'light' : 'dark')}><Svg>{theme === 'dark' ? MOON : SUN}</Svg></button>
          </div>
        </div>
      </div>
    </nav>
  );
}
