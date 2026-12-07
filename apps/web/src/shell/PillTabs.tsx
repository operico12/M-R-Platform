// The sub-tab bar: a pill container with a solid black pill under the active tab. When another tab is chosen the pill
// slides to it (a measured transform, 300 ms, ease-out). With the liquid flag the pill is two blobs run through a
// gooey SVG filter, so it stretches toward the target and flows into it. Reduced motion: the pill just jumps.

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { liquidOn, useReducedMotion } from './motion';

export interface PillTab { id: string; label: ReactNode; href?: string }

export function PillTabs({ tabs, active, onPick, size = 'md', label, liquid, torch, rise }: {
  tabs: PillTab[]; active: string | undefined; onPick?: (id: string) => void; size?: 'md' | 'sm'; label: string; liquid?: boolean;
  /** A dark bar with a soft teal torch shining down from its top edge onto the active tab (slides, with a slight bounce). */
  torch?: boolean;
  /** The tabs rise in one after another when the bar is first drawn. */
  rise?: boolean;
}) {
  const reduced = useReducedMotion();
  const goo = !torch && !reduced && (liquid ?? liquidOn());
  const wrap = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ x: number; w: number } | null>(null);
  const [ready, setReady] = useState(false);
  const prev = useRef<{ x: number; w: number } | null>(null);

  const measure = () => {
    const el = wrap.current?.querySelector<HTMLElement>('[aria-current="page"], [aria-selected="true"]');
    if (!el) return setBox(null);
    setBox({ x: el.offsetLeft, w: el.offsetWidth });
  };
  useLayoutEffect(() => {
    measure();
    const t = requestAnimationFrame(() => setReady(true)); // no slide on the first draw
    return () => cancelAnimationFrame(t);
  }, [active, tabs.length]);
  // Liquid: the blob stretches from the old tab to cover the new one, then draws in to its width.
  useLayoutEffect(() => {
    const old = prev.current;
    prev.current = box;
    if (!goo || !ready || !old || !box || (old.x === box.x && old.w === box.w)) return;
    const right = box.x > old.x;
    const left = Math.min(old.x, box.x);
    const span = Math.max(old.x + old.w, box.x + box.w) - left;
    const tab = (x: number, w: number) => ({ transform: `translateX(${x}px)`, width: `${w}px` });
    const frames: Keyframe[] = [
      tab(old.x, old.w),
      right ? tab(old.x, span) : tab(left, span),
      tab(box.x, box.w),
    ];
    wrap.current?.querySelectorAll<HTMLElement>('.pt-blob').forEach((el, i) => {
      el.animate(frames, { duration: i === 0 ? 340 : 460, delay: i === 0 ? 0 : 50, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' });
    });
  }, [box, goo, ready]);
  useLayoutEffect(() => {
    const ro = new ResizeObserver(measure);
    if (wrap.current) ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);

  return (
    <div className={`pilltabs pt-${size}${torch ? ' pt-torchwrap' : ''}${rise && !reduced ? ' pt-rise' : ''}${ready && !reduced ? ' pt-anim' : ''}${goo ? ' pt-goo' : ''}`} ref={wrap} role="tablist" aria-label={label}>
      {goo && (
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
          <filter id="mr-goo"><feGaussianBlur in="SourceGraphic" stdDeviation="7" result="b" /><feColorMatrix in="b" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8" /></filter>
        </svg>
      )}
      {box && torch && <span className="pt-torch" aria-hidden="true" style={{ transform: `translateX(${box.x}px)`, width: box.w }} />}
      {box && !torch && (
        <span className="pt-blobs" aria-hidden="true">
          <span className="pt-blob pt-lead" style={{ transform: `translateX(${box.x}px)`, width: box.w }} />
          <span className="pt-blob pt-tail" style={{ transform: `translateX(${box.x}px)`, width: box.w }} />
        </span>
      )}
      {tabs.map((t, i) => {
        const on = t.id === active;
        const st = { '--i': i } as CSSProperties;
        const cls = `pt-tab${on ? ' on' : ''}`;
        return t.href
          ? <a key={t.id} style={st} role="tab" aria-selected={on} aria-current={on ? 'page' : undefined} className={cls} href={t.href}>{t.label}</a>
          : <button key={t.id} style={st} type="button" role="tab" aria-selected={on} className={cls} onClick={() => onPick?.(t.id)}>{t.label}</button>;
      })}
    </div>
  );
}
