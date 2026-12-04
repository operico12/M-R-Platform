-- Demo operation simulator (docs/synthetic-fleet.md). For a site whose name says "(synthetic)" only: it adds
-- failures, PMs, stage and location moves, releases and SMU readings over time, with quiet and busy days, so the
-- demo moves like a real operation. demo_simulate() backfills history; demo_tick() carries on from the last tick
-- and is meant to be run every few minutes by pg_cron (see the end of this file). Synthetic data only.
-- It writes straight to the tables as the database owner; the guards let it through (they only stop app users).

create table if not exists demo_sim_state (
  tenant_id uuid not null references tenants(id) on delete restrict,
  site_id uuid primary key references sites(id) on delete restrict,
  started_at timestamptz not null,
  last_tick timestamptz not null,
  -- 1 is a normal operation; 2 gives twice as many failures.
  rate numeric not null default 1 check (rate > 0 and rate <= 10)
);
alter table demo_sim_state enable row level security;
revoke all on demo_sim_state from public, anon, authenticated;

-- Failure systems: share of failures, mean repair hours, components and modes (same table as the TypeScript generator).
create or replace function demo_systems() returns table(name text, weight int, repair_h numeric, components text[], modes text[])
language sql immutable as $$
  select * from (values
    ('Engine', 12, 7.0, array['Turbocharger','Injector','Fuel pump','Aftercooler'], array['Leak','Overheat','Low power']),
    ('Transmission', 6, 10.0, array['Clutch pack','Control valve','Torque converter'], array['Slipping','No shift','Contamination']),
    ('Hydraulics', 18, 3.5, array['Hoist cylinder','Hose','Hydraulic pump','Steering valve'], array['Leak','Burst','Low pressure']),
    ('Brakes', 8, 4.0, array['Brake pack','Brake valve','Accumulator'], array['Worn','Leak','Fade']),
    ('Suspension', 7, 5.0, array['Front strut','Rear strut','A-frame'], array['Low charge','Leak','Crack']),
    ('Electrical', 15, 2.5, array['Alternator','Harness','Starter','Sensor'], array['Open circuit','Short','Intermittent']),
    ('Tyres', 14, 3.0, array['Front tyre','Rear tyre','Rim'], array['Cut','Low pressure','Separation']),
    ('Cooling', 6, 4.0, array['Radiator','Fan drive','Water pump'], array['Leak','Overheat','Blocked']),
    ('Frame and body', 4, 9.0, array['Frame rail','Body pad','Tray'], array['Crack','Wear']),
    ('Final drives', 4, 12.0, array['Planetary','Wheel bearing','Seal'], array['Leak','Noise','Metal in oil']),
    ('Steering', 4, 3.0, array['Steering cylinder','Pump','Tie rod'], array['Leak','Play'])
  ) v(name, weight, repair_h, components, modes);
$$;

-- Operating hours between failures, PM length and PM interval by model. Unknown models use the first row.
create or replace function demo_models() returns table(model text, mtbf numeric, pm_h numeric, pm_days int, haul boolean)
language sql immutable as $$
  select * from (values
    ('793F', 130, 8, 13, true), ('797F', 110, 10, 13, true), ('789D', 125, 7, 13, true),
    ('994K', 142, 9, 14, false), ('992K', 158, 7, 14, false), ('PC5500', 135, 10, 15, false), ('EX3600', 150, 8, 15, false),
    ('D10T', 150, 6, 14, false), ('D11T', 172, 7, 14, false), ('24M', 240, 4, 21, false), ('777G', 225, 4, 21, false), ('PV-271', 135, 8, 14, false)
  ) v(model, mtbf, pm_h, pm_days, haul);
$$;

create or replace function demo_hash(p_id uuid, p_salt text) returns int
language sql immutable as $$ select abs(hashtext(p_id::text || p_salt)) % 100 $$;

-- Close the open stage and open the next one.
create or replace function demo_set_stage(p_flag uuid, p_stage repair_stage, p_t timestamptz, p_reason text default null) returns void
language plpgsql set search_path = public as $$
declare f down_flags%rowtype;
begin
  select * into f from down_flags where id = p_flag;
  update flag_stage_intervals set ends_at = p_t where flag_id = p_flag and ends_at is null;
  insert into flag_stage_intervals (tenant_id, site_id, flag_id, seq, stage, starts_at, reason, entered_at)
  select f.tenant_id, f.site_id, p_flag, coalesce(max(seq), -1) + 1, p_stage, p_t, p_reason, p_t from flag_stage_intervals where flag_id = p_flag;
end $$;

create or replace function demo_set_location(p_flag uuid, p_kind location_kind, p_t timestamptz, p_line uuid default null, p_place text default null) returns void
language plpgsql set search_path = public as $$
declare f down_flags%rowtype;
begin
  select * into f from down_flags where id = p_flag;
  update flag_location_intervals set ends_at = p_t where flag_id = p_flag and ends_at is null;
  insert into flag_location_intervals (tenant_id, site_id, flag_id, seq, kind, shop_line_id, field_location, starts_at, entered_at)
  select f.tenant_id, f.site_id, p_flag, coalesce(max(seq), -1) + 1, p_kind, p_line, p_place, p_t, p_t from flag_location_intervals where flag_id = p_flag;
end $$;

-- A free bay that fits the model, by line type in order of preference. Null when none is free at p_t.
create or replace function demo_free_line(p_site uuid, p_model text, p_types text[], p_t timestamptz) returns uuid
language plpgsql stable set search_path = public as $$
declare ty text; l uuid;
begin
  foreach ty in array p_types loop
    select sl.id into l from shop_lines sl
    where sl.site_id = p_site and sl.retired_at is null and sl.line_type = ty
      and (cardinality(coalesce(sl.fits, '{}')) = 0 or p_model = any (sl.fits))
      and not exists (select 1 from shop_line_closures c where c.shop_line_id = sl.id and c.starts_at <= p_t and (c.ends_at is null or c.ends_at > p_t))
      and (select count(*) from flag_location_intervals li join down_flags d on d.id = li.flag_id
           where li.shop_line_id = sl.id and li.ends_at is null and d.state = 'open') < sl.capacity
    order by random() limit 1;
    if l is not null then return l; end if;
  end loop;
  return null;
end $$;

create or replace function demo_release(p_flag uuid, p_t timestamptz) returns void
language plpgsql set search_path = public as $$
declare f down_flags%rowtype; s record; comp text; modes text[]; h int;
begin
  select * into f from down_flags where id = p_flag;
  h := demo_hash(p_flag, 'rel');
  update flag_stage_intervals set ends_at = p_t where flag_id = p_flag and ends_at is null;
  update flag_location_intervals set ends_at = p_t where flag_id = p_flag and ends_at is null;
  if f.flag_type = 'scheduled' then
    update down_flags set state = 'released', ends_at = p_t, repair_summary = '250 h service completed',
      findings = case when h < 30 then 'Minor leaks noted, follow-up raised' else 'None' end, detection_method = 'pm', entered_at = least(entered_at, p_t)
    where id = p_flag;
  else
    select * into s from demo_systems() where name = f.system;
    comp := s.components[1 + h % cardinality(s.components)];
    modes := array[s.modes[1 + (h / 3) % cardinality(s.modes)]];
    update down_flags set state = 'released', ends_at = p_t, component = comp, failure_modes = modes,
      repair_summary = 'Repaired ' || lower(f.system),
      cause_code = (array['Wear','Contamination','Fatigue','Installation error','Operator damage','Design','Lubrication'])[1 + (h / 7) % 7],
      detection_method = (array['operator','operator','inspection','alarm','pm'])[1 + h % 5]::detection_method
    where id = p_flag;
  end if;
end $$;

-- One step of the operation at time p_t, p_dt long.
create or replace function demo_step(p_site uuid, p_t timestamptz, p_dt interval) returns void
language plpgsql set search_path = public as $$
declare
  v_tenant uuid; v_tz text; v_dt_h numeric := extract(epoch from p_dt) / 3600; v_started timestamptz; v_rate numeric;
  day_f numeric; u uuid; r record; p numeric; v_line uuid; v_place text; v_flag uuid; sys record; h int; mean_h numeric; hz numeric;
  field_first boolean; v_types text[];
begin
  select s.tenant_id, s.time_zone into v_tenant, v_tz from sites s where s.id = p_site;
  select started_at, rate into v_started, v_rate from demo_sim_state where site_id = p_site;

  -- A different number of failures each day: about 15% quiet days, 15% busy, the rest normal (mean 1.095).
  declare dayn int := floor(extract(epoch from ((p_t at time zone v_tz)::date)::timestamp) / 86400); dh numeric := (abs(hashtext(p_site::text || dayn::text)) % 1000) / 1000.0;
  begin
    day_f := case when dh < 0.15 then 0.3 when dh > 0.85 then 1.8 + ((dh - 0.85) / 0.15) * 0.6 else 0.8 + ((dh - 0.15) / 0.70) * 0.5 end;
  end;

  -- 1. Move the open flags along.
  for r in
    select d.id, d.flag_type, d.system, d.starts_at, d.planned_duration_hours, a.model,
           st.stage, st.starts_at as stage_start, lo.kind as loc_kind, lo.shop_line_id,
           exists (select 1 from flag_stage_intervals x where x.flag_id = d.id and x.stage = 'waiting_parts') as had_parts
    from down_flags d
    join lateral (select * from flag_stage_intervals x where x.flag_id = d.id and x.ends_at is null) st on true
    join lateral (select * from flag_location_intervals x where x.flag_id = d.id and x.ends_at is null) lo on true
    join lateral (select model from asset_attributes aa where aa.asset_id = d.asset_id and aa.effective_to is null limit 1) a on true
    where d.site_id = p_site and d.state = 'open' and d.starts_at < p_t
    order by st.starts_at
  loop
    h := demo_hash(r.id, 'go');
    select * into sys from demo_systems() where name = r.system;
    if r.flag_type = 'scheduled' then
      -- A PM runs for its planned time, a little over or under, then a short ready-for-release.
      if r.stage = 'in_repair' and p_t >= r.starts_at + make_interval(secs => coalesce(r.planned_duration_hours, 8) * (0.8 + (h % 36) / 100.0) * 3600) then
        perform demo_set_stage(r.id, 'ready_for_release', p_t);
      elsif r.stage = 'ready_for_release' and p_t >= r.stage_start + interval '15 minutes' then
        perform demo_release(r.id, p_t);
      end if;
      continue;
    end if;
    mean_h := null;
    if demo_hash(r.id, 'minor') < 6 and r.stage = 'in_repair' and r.loc_kind = 'field' and r.starts_at = r.stage_start then
      perform demo_release(r.id, p_t); continue;  -- a stop under 15 minutes, fixed on the spot
    end if;
    if r.stage = 'waiting_crew' then mean_h := 0.6;
    elsif r.stage = 'in_repair' and r.loc_kind = 'field' then
      mean_h := case when demo_hash(r.id, 'fix') < (case when r.system in ('Tyres', 'Electrical') then 55 else 25 end) then coalesce(sys.repair_h, 4) else 0.7 end;
    elsif r.stage = 'in_transit' then mean_h := 0.8;
    elsif r.stage = 'waiting_line' then mean_h := 0;
    elsif r.stage = 'in_repair' then mean_h := coalesce(sys.repair_h, 4) * case when demo_hash(r.id, 'parts') < 35 then 0.5 else 1 end;
    elsif r.stage = 'waiting_parts' then mean_h := 4;
    elsif r.stage = 'ready_for_release' then mean_h := 0.4;
    else mean_h := 1;
    end if;
    hz := case when mean_h = 0 then 1 else 1 - exp(-v_dt_h / mean_h) end;

    if r.stage = 'waiting_line' then
      v_types := case when r.system = 'Tyres' then array['tyre'] when r.system = 'Frame and body' then array['weld','general'] else array['general'] end;
      v_line := demo_free_line(p_site, r.model, v_types, p_t);
      if v_line is not null then
        perform demo_set_location(r.id, 'shop_line', p_t, v_line);
        perform demo_set_stage(r.id, 'in_repair', p_t);
      end if;
    elsif random() < hz then
      if r.stage = 'waiting_crew' then
        perform demo_set_stage(r.id, 'in_repair', p_t);
      elsif r.stage = 'in_repair' and r.loc_kind = 'field' then
        if demo_hash(r.id, 'fix') < (case when r.system in ('Tyres', 'Electrical') then 55 else 25 end) then
          perform demo_set_stage(r.id, 'ready_for_release', p_t);
        else
          perform demo_set_stage(r.id, 'in_transit', p_t);
          perform demo_set_location(r.id, 'towing', p_t);
        end if;
      elsif r.stage = 'in_transit' then
        perform demo_set_location(r.id, 'shop_yard', p_t);
        perform demo_set_stage(r.id, 'waiting_line', p_t);
      elsif r.stage = 'in_repair' then
        if demo_hash(r.id, 'parts') < 35 and not r.had_parts then perform demo_set_stage(r.id, 'waiting_parts', p_t, null);
        else perform demo_set_stage(r.id, 'ready_for_release', p_t); end if;
      elsif r.stage = 'waiting_parts' then
        perform demo_set_stage(r.id, 'in_repair', p_t);
      elsif r.stage = 'ready_for_release' then
        perform demo_release(r.id, p_t);
      end if;
    end if;
  end loop;

  -- 2. New failures. Units that are up, active and mobile fail at their model's rate, scaled by the day.
  for r in
    select a.id as asset_id, aa.model, coalesce(m.mtbf, 130) / 0.85 * (case when coalesce(m.haul, true) then 1 else 1 end)
             / (case when demo_hash(a.id, 'bad') < 12 then 2.5 else 1 end) as cal_mtbf_h
    from assets a
    join lateral (select * from asset_attributes x where x.asset_id = a.id and x.effective_to is null) aa on true
    left join demo_models() m on m.model = aa.model
    where a.site_id = p_site and a.asset_class = 'mobile' and a.retired_at is null and aa.lifecycle = 'active'
      and not exists (select 1 from down_flags d where d.asset_id = a.id and (d.state = 'open' or d.ends_at > p_t))
  loop
    p := v_dt_h / r.cal_mtbf_h * day_f / 1.095 * coalesce(v_rate, 1);
    continue when random() >= p;
    select * into sys from demo_systems() order by random() * 1.0 / weight limit 1;
    v_flag := gen_random_uuid();
    h := demo_hash(v_flag, 'make');
    select name into v_place from field_locations where site_id = p_site and retired_at is null order by random() limit 1;
    field_first := h < 55 or sys.name = 'Tyres';
    insert into down_flags (id, tenant_id, site_id, asset_id, flag_type, state, reason_code, system, starts_at, source, entered_at)
    values (v_flag, v_tenant, p_site, r.asset_id, 'unscheduled', 'open', sys.name, sys.name, p_t, 'app', p_t);
    if field_first then
      perform demo_set_location(v_flag, 'field', p_t, null, v_place);
      perform demo_set_stage(v_flag, case when demo_hash(v_flag, 'minor') < 6 then 'in_repair' else 'waiting_crew' end::repair_stage, p_t);
    else
      v_types := case when sys.name = 'Frame and body' then array['weld','general'] else array['general'] end;
      v_line := demo_free_line(p_site, r.model, v_types, p_t);
      if v_line is not null then
        perform demo_set_location(v_flag, 'shop_line', p_t, v_line); perform demo_set_stage(v_flag, 'in_repair', p_t);
      else
        perform demo_set_location(v_flag, 'shop_yard', p_t); perform demo_set_stage(v_flag, 'waiting_line', p_t);
      end if;
    end if;
    insert into flag_etas (tenant_id, site_id, flag_id, seq, eta, set_at) values (v_tenant, p_site, v_flag, 0, p_t + make_interval(secs => sys.repair_h * 1.6 * 3600), p_t);
  end loop;

  -- 3. PMs fall due: a unit that is up and has not had a PM for its interval goes onto the PM bay, or a general one.
  for r in
    select a.id as asset_id, aa.model, coalesce(m.pm_h, 8) as pm_h
    from assets a
    join lateral (select * from asset_attributes x where x.asset_id = a.id and x.effective_to is null) aa on true
    left join demo_models() m on m.model = aa.model
    where a.site_id = p_site and a.asset_class = 'mobile' and a.retired_at is null and aa.lifecycle = 'active'
      and not exists (select 1 from down_flags d where d.asset_id = a.id and (d.state = 'open' or d.ends_at > p_t))
      and coalesce((select max(d.ends_at) from down_flags d where d.asset_id = a.id and d.flag_type = 'scheduled' and d.state = 'released'),
                   v_started - make_interval(days => demo_hash(a.id, 'pm0') % greatest(1, coalesce(m.pm_days, 14))))
          + make_interval(days => coalesce(m.pm_days, 14)) <= p_t
  loop
    v_line := demo_free_line(p_site, r.model, array['pm', 'general'], p_t);
    continue when v_line is null;
    v_flag := gen_random_uuid();
    insert into down_flags (id, tenant_id, site_id, asset_id, flag_type, state, reason_code, system, starts_at, planned_duration_hours, source, entered_at)
    values (v_flag, v_tenant, p_site, r.asset_id, 'scheduled', 'open', 'PM 250', 'PM', p_t, r.pm_h, 'app', p_t);
    perform demo_set_location(v_flag, 'shop_line', p_t, v_line);
    perform demo_set_stage(v_flag, 'in_repair', p_t);
    insert into flag_etas (tenant_id, site_id, flag_id, seq, eta, set_at) values (v_tenant, p_site, v_flag, 0, p_t + make_interval(secs => r.pm_h * 3600), p_t);
  end loop;

  -- 4. SMU readings at each shift change (06:00 and 18:00 site time): operating hours accrue while the unit is up.
  if floor(extract(epoch from ((p_t at time zone v_tz) - interval '6 hours')) / 43200) <> floor(extract(epoch from (((p_t - p_dt) at time zone v_tz) - interval '6 hours')) / 43200) then
    insert into smu_readings (tenant_id, site_id, asset_id, read_at, hours, source)
    select v_tenant, p_site, a.id, p_t,
      round((coalesce((select s.hours from smu_readings s where s.asset_id = a.id and s.read_at < p_t order by s.read_at desc limit 1), 8000 + demo_hash(a.id, 'smu0') * 400)
        + 12 * (0.8 + demo_hash(a.id, 'util') / 700.0)
          * greatest(0, 1 - coalesce((select sum(extract(epoch from least(coalesce(d.ends_at, p_t), p_t) - greatest(d.starts_at, p_t - interval '12 hours'))) / 43200
              from down_flags d where d.asset_id = a.id and d.state in ('open', 'released') and d.starts_at < p_t and coalesce(d.ends_at, p_t) > p_t - interval '12 hours'), 0)))::numeric, 1),
      'synthetic'
    from assets a join lateral (select * from asset_attributes x where x.asset_id = a.id and x.effective_to is null) aa on true
    where a.site_id = p_site and a.asset_class = 'mobile' and a.retired_at is null and aa.lifecycle = 'active'
      -- Readings that are already there (the units' own history) are left alone.
      and not exists (select 1 from smu_readings s where s.asset_id = a.id and s.read_at between p_t - interval '6 hours' and p_t + interval '6 hours')
    on conflict do nothing;
  end if;
end $$;

-- Backfill or catch up: steps from p_from to p_to. Demo sites only.
create or replace function demo_simulate(p_site uuid, p_from timestamptz, p_to timestamptz, p_step interval default interval '15 minutes') returns int
language plpgsql security definer set search_path = public as $$
declare t timestamptz := p_from; n int := 0;
begin
  if auth.uid() is not null then raise exception 'Only the database owner runs the simulator.' using errcode = 'insufficient_privilege'; end if;
  if not exists (select 1 from sites where id = p_site and name like '%(synthetic)%') then
    raise exception 'The simulator only runs on a synthetic demo site.' using errcode = 'insufficient_privilege';
  end if;
  insert into demo_sim_state (tenant_id, site_id, started_at, last_tick) select tenant_id, id, p_from, p_from from sites where id = p_site on conflict (site_id) do nothing;
  while t + p_step <= p_to loop
    t := t + p_step;
    perform demo_step(p_site, t, p_step);
    n := n + 1;
  end loop;
  update demo_sim_state set last_tick = t where site_id = p_site and last_tick < t;
  return n;
end $$;

-- The steady update: carries on from the last tick to now. A long gap (a paused project) is caught up in bigger steps.
create or replace function demo_tick(p_site uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare s record; n int := 0; gap interval;
begin
  if auth.uid() is not null then raise exception 'Only the database owner runs the simulator.' using errcode = 'insufficient_privilege'; end if;
  for s in select st.site_id, st.last_tick from demo_sim_state st join sites x on x.id = st.site_id
           where x.name like '%(synthetic)%' and (p_site is null or st.site_id = p_site) loop
    gap := now() - s.last_tick;
    n := n + demo_simulate(s.site_id, s.last_tick, now(), case when gap > interval '3 days' then interval '1 hour' else interval '5 minutes' end);
  end loop;
  return n;
end $$;

revoke execute on function demo_set_stage, demo_set_location, demo_free_line, demo_release, demo_step, demo_simulate, demo_tick, demo_systems, demo_models, demo_hash from public, anon, authenticated;

-- To run it every 5 minutes: Database, Extensions, enable pg_cron, then run once:
--   select cron.schedule('demo-tick', '*/5 * * * *', 'select demo_tick()');
notify pgrst, 'reload schema';
