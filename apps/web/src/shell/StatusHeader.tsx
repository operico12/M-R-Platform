// Page header for the Status board in the new layout: title, four stat chips, the operational gauge and the TV wall action.
// Uses the same helpers as the board, so its numbers match the board's tiles.

import { boardPlace, currentStandby, shiftSummary } from '@mr/core';
import { useMemo } from 'react';
import { fmtPct, unitStatus } from '../format';
import { useApp } from '../store';
import { Gauge } from './Gauge';
import { PageHeader, StatChip } from './PageHeader';

export function StatusHeader() {
  const app = useApp();
  const c = useMemo(() => {
    let up = 0; let sched = 0; let unsched = 0;
    for (const a of app.ds.assets) {
      const u = unitStatus(a.id, app.flags, app.ds, app.now);
      const sb = !u.flag && u.status !== 'parked' ? currentStandby(a.id, app.standby) : undefined;
      const g = boardPlace(u.flag, sb, u.status === 'parked').group;
      if (g === 'operational') up++; else if (g === 'sched') sched++; else unsched++;
    }
    return { up, sched, unsched, total: app.ds.assets.length };
  }, [app.ds, app.flags, app.now, app.standby]);
  const pa = useMemo(
    () => shiftSummary({ assets: app.ds.assets, flags: app.flags, smu: app.ds.smu, lifecycle: app.ds.lifecycle, rules: app.rules, now: app.now, standby: app.standby, calendar: app.ds.calendar, timeZone: app.ds.site.timeZone }).paToday,
    [app.ds, app.flags, app.now, app.rules, app.standby],
  );
  const openActions = app.actions.filter((a) => a.status === 'open' || a.status === 'in_progress').length;
  const down = c.sched + c.unsched;
  return (
    <PageHeader
      title="Status board"
      action={<a className="pill-red" href="#/tv">TV wall</a>}
      chips={(
        <>
          <StatChip icon="up" tone="run" value={c.up} label="Units up" />
          <StatChip icon="down" tone="down" value={down} label={`Units down (${c.unsched} unscheduled)`} />
          <StatChip icon="gauge" tone="ink" value={fmtPct(pa)} label="PA today" />
          <StatChip icon="tasks" tone="accent" value={openActions} label="Open actions" />
        </>
      )}
      aside={<Gauge size={132} value={c.total ? c.up / c.total : 0} label="Units operational" sub={`${c.up} of ${c.total}`} />}
    />
  );
}
