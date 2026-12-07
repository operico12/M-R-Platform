// Level 2 of the failure hierarchy: the major component, picked from the Admin's list for the chosen system
// (docs/component-structure.md). With no list for the system (nothing set up yet) it stays a free text field.
import { majorNames } from '@mr/core';
import { useApp } from '../store';

export function MajorPick({ system, value, onChange, label = 'Major component' }: { system: string | undefined; value: string | undefined; onChange: (v: string | undefined) => void; label?: string }) {
  const app = useApp();
  const names = majorNames(app.ds.majorComponents, system);
  if (!names.length) {
    return <label className="field"><span>{label}</span><input value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} maxLength={200} /></label>;
  }
  return (
    <label className="field"><span>{label}</span>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">Choose…</option>
        {value && !names.includes(value) && <option value={value}>{value} (not on the list)</option>}
        {names.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
    </label>
  );
}
