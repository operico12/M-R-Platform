// Radial gauge: 54 ticks round a 270 degree arc. The ticks fill as the number counts up (green = share that is up,
// accent = the rest). The label says what it measures; the number is always printed, never colour alone.

import { useCountUp } from './motion';

const N = 54;
export function Gauge({ value, label, sub, size = 148 }: { value: number; label: string; sub?: string; size?: number }) {
  const v = Math.max(0, Math.min(1, value));
  const shown = useCountUp(v);
  const c = size / 2; const r1 = c - 4; const r0 = r1 - 11;
  return (
    <figure className="gauge" style={{ width: size }} aria-label={`${label}: ${Math.round(v * 100)}%${sub ? `, ${sub}` : ''}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {Array.from({ length: N }, (_, i) => {
          const a = (135 + (270 * i) / (N - 1)) * (Math.PI / 180);
          const on = (i + 0.5) / N <= shown;
          return <line key={i} x1={c + r0 * Math.cos(a)} y1={c + r0 * Math.sin(a)} x2={c + r1 * Math.cos(a)} y2={c + r1 * Math.sin(a)} className={on ? 'g-on' : 'g-off'} strokeWidth="3" strokeLinecap="round" />;
        })}
      </svg>
      <figcaption>
        <strong>{Math.round(shown * 100)}<small>%</small></strong>
        <span>{label}</span>
        {sub && <em>{sub}</em>}
      </figcaption>
    </figure>
  );
}
