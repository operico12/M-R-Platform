// Small motion utilities for the icon-rail layout (docs/shell.md): reduced-motion, the count-up, the page
// transition with staggered entrance, the liquid-pill flag and the theme reveal. No animation library:
// CSS does the moving, a few lines of script measure and sequence it. Everything here is skipped when the
// person asks for reduced motion.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

const REDUCED = '(prefers-reduced-motion: reduce)';

export function useReducedMotion(): boolean {
  const [r, setR] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(REDUCED).matches);
  useEffect(() => {
    const m = window.matchMedia?.(REDUCED);
    if (!m) return;
    const f = () => setR(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return r;
}

/** Flags kept on this device: `?shell=new` / `?shell=classic` picks the layout, `?liquid=1` / `?liquid=0` the liquid pill. */
const FLAG_KEYS = { shell: 'mr.shell', liquid: 'mr.liquid' } as const;
export function readFlag(name: keyof typeof FLAG_KEYS): string | null {
  try {
    const q = new URLSearchParams(window.location.search).get(name);
    if (q !== null) localStorage.setItem(FLAG_KEYS[name], q);
    return localStorage.getItem(FLAG_KEYS[name]);
  } catch { return new URLSearchParams(window.location.search).get(name); }
}
/** `?demo=1` opens the built-in synthetic demo with no sign-in, even where a database is configured (kept for this tab; `?demo=0` ends it). */
export function demoLink(): boolean {
  try {
    const q = new URLSearchParams(window.location.search).get('demo');
    if (q === '1') sessionStorage.setItem('mr.demo', '1');
    if (q === '0') sessionStorage.removeItem('mr.demo');
    return sessionStorage.getItem('mr.demo') === '1';
  } catch { return new URLSearchParams(window.location.search).get('demo') === '1'; }
}
/** The new layout is on when asked for, and by default in the no-sign-in demo. */
export const newShellOn = () => { const f = readFlag('shell'); return f === 'new' || (f === null && demoLink()); };
export const liquidOn = () => readFlag('liquid') === '1';
export function setShell(v: 'new' | 'classic') {
  try { localStorage.setItem(FLAG_KEYS.shell, v); } catch { /* storage can be unavailable */ }
  const u = new URL(window.location.href);
  if (u.searchParams.has('shell')) { u.searchParams.delete('shell'); window.location.href = u.toString(); } else window.location.reload();
}

/** A number that counts up to its target (easing out). Starts again when the target changes. */
export function useCountUp(target: number, ms = 900): number {
  const reduced = useReducedMotion();
  const [v, setV] = useState(reduced ? target : 0);
  const from = useRef(0);
  useEffect(() => {
    if (reduced) { setV(target); return; }
    const start = performance.now(); const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      const x = a + (target - a) * e;
      from.current = x; setV(x);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms, reduced]);
  return v;
}

/** What rises in, one after another, when a page opens: the top-level cards, tiles and tables. */
const RISERS = '.card, .bstat, .kpi, .table-wrap, .fleetbar, .bmodels, .count, .tile, .ph2';
export function stagger(root: HTMLElement) {
  const found = [...root.querySelectorAll<HTMLElement>(RISERS)].filter((el) => !el.parentElement?.closest(RISERS) || !root.contains(el.parentElement.closest(RISERS)));
  found.forEach((el, i) => { el.style.setProperty('--i', String(i)); el.classList.add('rise'); });
}

/** The old page fades and blurs out (150 ms), the new one fades in and its cards rise one after another. */
export function PageTransition({ pageKey, children }: { pageKey: string; children: ReactNode }) {
  const reduced = useReducedMotion();
  const [shownKey, setShownKey] = useState(pageKey);
  const [leaving, setLeaving] = useState(false);
  const last = useRef<ReactNode>(children);
  const box = useRef<HTMLDivElement>(null);
  if (pageKey === shownKey) last.current = children;

  useEffect(() => {
    if (pageKey === shownKey) return;
    if (reduced) { setShownKey(pageKey); return; }
    setLeaving(true);
    const t = window.setTimeout(() => { setShownKey(pageKey); setLeaving(false); }, 150);
    return () => window.clearTimeout(t);
  }, [pageKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    if (!reduced && box.current) stagger(box.current);
  }, [shownKey, reduced]);

  return (
    <div ref={box} key={shownKey} className={`page-swap${leaving ? ' leaving' : ' entering'}`}>
      {pageKey === shownKey ? children : last.current}
    </div>
  );
}

/** Changes the theme with a dark circle that grows from the bottom-left corner (View Transitions API; plain change where it is missing). */
export function themeReveal(apply: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
  if (!doc.startViewTransition || window.matchMedia?.(REDUCED).matches) { apply(); return; }
  const t = doc.startViewTransition(() => { flushSync(apply); });
  void t.ready.then(() => {
    const r = Math.hypot(window.innerWidth, window.innerHeight);
    document.documentElement.animate(
      { clipPath: [`circle(0px at 0% 100%)`, `circle(${r}px at 0% 100%)`] },
      { duration: 650, easing: 'cubic-bezier(.22,1,.36,1)', pseudoElement: '::view-transition-new(root)' },
    );
  }).catch(() => undefined);
}
