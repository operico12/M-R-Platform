// Performance and the downtime summary as one page (docs/shell.md): the weekly picture first, then the same data cut by
// system, component and unit under it. Reliability is its own page. Old #/analysis links open this page.

import { Analysis } from './Analysis';
import { Performance } from './Performance';

export function PerformanceHub({ query }: { query: string }) {
  return (
    <div className="perf-hub stack">
      <div className="perf-hubhead"><h1>Performance</h1></div>
      <Performance />
      <h2 className="perf-sub">Downtime detail</h2>
      <Analysis only="summary" base="#/performance" query={query} />
    </div>
  );
}
