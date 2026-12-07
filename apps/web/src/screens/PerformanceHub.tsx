// Performance and Downtime as one page (docs/shell.md): the weekly picture first, then the same data cut by system,
// component and unit. Two views under one tab; the old #/analysis links keep working and open the second view.

import { PillTabs } from '../shell/PillTabs';
import { Analysis } from './Analysis';
import { Performance } from './Performance';

export function PerformanceHub({ view, query }: { view: 'overview' | 'downtime'; query: string }) {
  return (
    <div className="perf-hub stack">
      <div className="perf-hubhead">
        <h1>Performance</h1>
        <PillTabs size="sm" label="Performance views" active={view}
          tabs={[{ id: 'overview', label: 'Overview', href: '#/performance' }, { id: 'downtime', label: 'Downtime and reliability', href: '#/analysis' }]} />
      </div>
      {view === 'overview' ? <Performance /> : <Analysis query={query} />}
    </div>
  );
}
