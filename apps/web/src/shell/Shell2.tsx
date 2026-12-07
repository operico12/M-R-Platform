// The icon-rail layout (docs/shell.md): a floating dark rail of main areas, a centred pill bar with the area's pages,
// the logo and header cluster, and the page. Screens are not changed: they render inside, as before.
// Reusable: it knows the menu data from @mr/core and nothing about any one screen.

import { SHELL_AREAS, activeTab, areaForRoute, searchPages, tabsForArea, type ShellAreaId } from '@mr/core';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from './icons';
import { PageTransition, setShell, themeReveal } from './motion';
import { PillTabs } from './PillTabs';
import './shell2.css';

export interface StatusChipProps { label: string; tone: 'ok' | 'stale'; title?: string; sites?: Array<{ id: string; name: string }>; siteId?: string; onSite?: (id: string) => void }

export interface Shell2Props {
  hash: string;
  /** Pages with nothing to show yet; left out of the tab bar (search still finds them). */
  hidden?: string[];
  alertCount: number;
  status: StatusChipProps;
  user: { name: string };
  /** Who is signed in, the demo role picker and sign out: shown in the avatar panel. */
  account: ReactNode;
  theme: 'light' | 'dark';
  onTheme: (t: 'light' | 'dark') => void;
  /** Page title, chips and gauge for pages that have been moved over; other pages show their own heading. */
  header?: ReactNode;
  children: ReactNode;
}

const SHORT: Partial<Record<ShellAreaId, string>> = { board: 'Board' };
const initials = (n: string) => n.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join('') || '?';

function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  return { open, setOpen, ref };
}

function RailSearch() {
  const { open, setOpen, ref } = usePopover();
  const [q, setQ] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const results = useMemo(() => searchPages(q).slice(0, 8), [q]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(true); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [setOpen]);
  useEffect(() => { if (open) { setQ(''); setTimeout(() => input.current?.focus(), 0); } }, [open]);
  const go = (href: string) => { window.location.hash = href; setOpen(false); };
  return (
    <div className="rail-pop" ref={ref}>
      <button type="button" className="rail-btn" data-tip="Search pages (Ctrl K)" aria-label="Search pages" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="search" /><span className="rail-lbl">Search</span></button>
      {open && (
        <div className="popover pop-search" role="dialog" aria-label="Search pages">
          <input ref={input} type="search" value={q} placeholder="Find a page" aria-label="Find a page" onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) go(results[0].href); }} />
          <ul>
            {results.map((p) => <li key={p.href}><a href={p.href} onClick={() => setOpen(false)}>{p.label}<span>{areaForRoute(p.href).label}</span></a></li>)}
            {q.trim() && !results.length && <li className="none">No page matches.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

export function Shell2({ hash, hidden = [], alertCount, status, user, account, theme, onTheme, header, children }: Shell2Props) {
  const area = areaForRoute(hash);
  const tabs = tabsForArea(area, hidden);
  const lit = activeTab(hash);
  const pageKey = hash.replace(/^#\//, '').split(/[/?]/)[0] || 'board';
  const account$ = usePopover();

  // Pressing an area opens the page you last had open in it, else its first page.
  const last = useRef<Partial<Record<ShellAreaId, string>>>({});
  if (lit) last.current[area.id] = lit;
  const hrefFor = (id: ShellAreaId) => {
    const a = SHELL_AREAS.find((x) => x.id === id)!;
    const t = tabsForArea(a, hidden);
    return t.find((x) => x.href === last.current[id])?.href ?? t[0]?.href ?? '#/board';
  };

  // The torch: one light that slides to the pressed area (measured, so it follows the layout).
  const rail = useRef<HTMLElement>(null);
  const [torchY, setTorchY] = useState<number | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  useLayoutEffect(() => {
    const el = rail.current?.querySelector<HTMLElement>('.rail-btn.on');
    setTorchY(el ? el.offsetTop : null);
    const t = requestAnimationFrame(() => setTorchOn(true));
    return () => cancelAnimationFrame(t);
  }, [area.id]);

  const toggleTheme = () => themeReveal(() => onTheme(theme === 'dark' ? 'light' : 'dark'));

  return (
    <div className="shell2">
      <nav className={`rail${torchOn ? ' rail-anim' : ''}`} aria-label="Main areas" ref={rail}>
        {torchY !== null && <span className="rail-torch" aria-hidden="true" style={{ transform: `translateY(${torchY}px)` }} />}
        <RailSearch />
        <span className="rail-sep" aria-hidden="true" />
        {SHELL_AREAS.map((a) => (
          <a key={a.id} href={hrefFor(a.id)} className={`rail-btn${a.id === area.id ? ' on' : ''}`} data-tip={a.label} aria-label={a.label} aria-current={a.id === area.id ? 'page' : undefined}>
            <Icon name={a.id} /><span className="rail-lbl">{SHORT[a.id] ?? a.label}</span>
            {a.id === 'today' && alertCount > 0 && <span className="dot" aria-label={`${alertCount} open alerts`} />}
          </a>
        ))}
      </nav>

      <div className="s2-main">
        <div className="s2-top">
          <a className="s2-logo" href="#/board" aria-label="M&R Platform, Status board"><span className="mark">M&amp;R</span><span className="word">Platform</span></a>
          <div className="s2-tabs">
            <PillTabs key={area.id} torch rise label={`${area.label} pages`} active={lit} tabs={tabs.map((t) => ({ id: t.href, label: t.label, href: t.href }))} />
          </div>
          <div className="s2-cluster">
            <span className={`status-chip sc-${status.tone}`} title={status.title}>
              <span className="sdot" aria-hidden="true" />
              {status.sites && status.sites.length > 1
                ? <select aria-label="Site" value={status.siteId} onChange={(e) => status.onSite?.(e.target.value)}>{status.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                : <span>{status.label}</span>}
            </span>
            <button type="button" className="icon-btn" aria-label={theme === 'dark' ? 'Switch to the light theme' : 'Switch to the dark theme'} title={theme === 'dark' ? 'Light theme' : 'Dark theme'} onClick={toggleTheme}><Icon name={theme === 'dark' ? 'sun' : 'moon'} size={20} /></button>
            <a className="icon-btn" href="#/alerts" aria-label={alertCount ? `${alertCount} open alerts` : 'Alerts'} title="Alerts"><Icon name="bell" size={20} />{alertCount > 0 && <span className="dot" />}</a>
            <div className="rail-pop" ref={account$.ref}>
              <button type="button" className="avatar" aria-label="Account" aria-expanded={account$.open} onClick={() => account$.setOpen(!account$.open)}>{initials(user.name)}</button>
              {account$.open && (
                <div className="popover pop-account" role="dialog" aria-label="Account">
                  {account}
                  <button type="button" className="linkish small" onClick={() => setShell('classic')}>Back to the classic layout</button>
                </div>
              )}
            </div>
          </div>
        </div>

        <main className="s2-page">
          <PageTransition pageKey={pageKey}>
            {header}
            {children}
          </PageTransition>
        </main>
      </div>
    </div>
  );
}
