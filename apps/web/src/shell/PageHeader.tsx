import type { ReactNode } from 'react';
import { Icon } from './icons';
import { useCountUp } from './motion';

/** One number with a round accent icon and a small label. Numbers count up; text is shown as is. */
export function StatChip({ icon, value, label, tone = 'accent', suffix = '' }: { icon: string; value: number | string; label: string; tone?: 'accent' | 'run' | 'sched' | 'down' | 'ink'; suffix?: string }) {
  const n = useCountUp(typeof value === 'number' ? value : 0, 800);
  const text = typeof value === 'number' ? `${Number.isInteger(value) ? Math.round(n) : n.toFixed(1)}${suffix}` : value;
  return (
    <div className="statchip">
      <span className={`sc-icon sc-${tone}`}><Icon name={icon} size={18} /></span>
      <span className="sc-num">{text}</span>
      <span className="sc-label">{label}</span>
    </div>
  );
}

/** Page title, stat chips, an aside (a gauge), the primary action as a red pill, and an optional third level of tabs. */
export function PageHeader({ title, meta, chips, aside, action, tabs }: { title: string; meta?: ReactNode; chips?: ReactNode; aside?: ReactNode; action?: ReactNode; tabs?: ReactNode }) {
  return (
    <header className="ph2">
      <div className="ph2-top"><h1>{title}{meta && <span className="ph2-meta">{meta}</span>}</h1>{action && <div className="ph2-action">{action}</div>}</div>
      {(chips || aside) && <div className="ph2-row">{chips && <div className="ph2-chips">{chips}</div>}{aside}</div>}
      {tabs && <div className="ph2-tabs">{tabs}</div>}
    </header>
  );
}
