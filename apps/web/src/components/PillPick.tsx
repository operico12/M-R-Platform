// A filter as a dropdown pill with a checklist (the Analysis filter bar style). Nothing ticked means "all".
// The pill says what is chosen: the name when none, the choice when one, "Name: 2" when several.

import { useEffect, useRef } from 'react';

export interface PillOption { value: string; label: string }

export function PillPick({ label, options, value, onChange }: { label: string; options: PillOption[]; value: string[]; onChange: (v: string[]) => void }) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) box.current.removeAttribute('open'); };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);
  const chosen = value.filter((v) => options.some((o) => o.value === v));
  const text = chosen.length === 0 ? label : chosen.length === 1 ? options.find((o) => o.value === chosen[0])!.label : `${label}: ${chosen.length}`;
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <details ref={box}>
      <summary className={chosen.length ? 'on' : ''} aria-label={`${label} filter`}>{text} ▾</summary>
      <div className="pop">
        {options.map((o) => <label key={o.value}><input type="checkbox" checked={value.includes(o.value)} onChange={() => toggle(o.value)} /> {o.label}</label>)}
        {chosen.length > 0 && <button type="button" className="linkish small" style={{ margin: '4px 4px 0' }} onClick={() => onChange([])}>Clear {label.toLowerCase()}</button>}
      </div>
    </details>
  );
}
