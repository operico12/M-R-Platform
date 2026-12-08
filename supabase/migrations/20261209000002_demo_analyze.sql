-- The demo simulator refreshes the planner's statistics after it adds a lot of rows. A year of history is added in minutes; until
-- Postgres re-analyses the tables (autovacuum lags behind), the main site load can pick bad plans and time out
-- (measured locally: the main load for a year of data took 2.1 s with stale statistics and 0.75 s after ANALYZE).
-- demo_tick is the same as in 20261205000002, plus an ANALYZE when a run did 300 steps or more.

create or replace function demo_tick(p_site uuid default null, p_budget interval default interval '25 seconds') returns int
language plpgsql security definer set search_path = public as $$
declare s record; n int := 0; gap interval; t0 timestamptz := clock_timestamp();
begin
  if auth.uid() is not null then raise exception 'Only the database owner runs the simulator.' using errcode = 'insufficient_privilege'; end if;
  for s in select st.site_id, st.last_tick from demo_sim_state st join sites x on x.id = st.site_id
           where x.name like '%(synthetic)%' and (p_site is null or st.site_id = p_site) loop
    gap := now() - s.last_tick;
    n := n + demo_simulate(s.site_id, s.last_tick, now(), case when gap > interval '1 day' then interval '30 minutes' else interval '5 minutes' end,
                           greatest(interval '1 second', p_budget - (clock_timestamp() - t0)));
  end loop;
  if n >= 300 then
    analyze down_flags; analyze flag_stage_intervals; analyze flag_location_intervals; analyze flag_etas; analyze smu_readings; analyze work_orders;
  end if;
  return n;
end $$;

revoke execute on function demo_tick from public, anon, authenticated;

-- Once now, for the rebuilt history.
analyze down_flags; analyze flag_stage_intervals; analyze flag_location_intervals; analyze flag_etas; analyze smu_readings; analyze work_orders; analyze assets; analyze asset_attributes;
notify pgrst, 'reload schema';
