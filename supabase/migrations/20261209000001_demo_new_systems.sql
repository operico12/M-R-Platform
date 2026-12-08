-- Demo simulator on the mobile equipment systems and major components (docs/synthetic-fleet.md, docs/component-structure.md).
-- 1. demo_structure(): the systems and major components the demo fails on (names exactly as in the mobile equipment list), with the
--    components usually seen under each. demo_release gives every failure its major component from this.
-- 2. demo_systems(): the 15 failure systems with their share, mean repair hours and modes; the components come from demo_structure().
-- 3. demo_step(): the fleet makes a random 7 to 10 unscheduled downs each day (downs_min, downs_max), whatever its size, and
--    repair times vary widely (about half are quick, some long, a few severe). PMs (scheduled flags) still fall due by model interval.
--    The system names in the stage rules follow the new systems.
-- 4. Schedules demo_tick every minute when pg_cron is on: it finishes any catch-up (25 seconds a run), then keeps the demo updating by itself.
-- Demo ("(synthetic)") sites only; synthetic data only.

-- Unscheduled downs a day: a random number between these two each day (site time).
alter table demo_sim_state add column if not exists downs_min int not null default 7 check (downs_min >= 0);
alter table demo_sim_state add column if not exists downs_max int not null default 10 check (downs_max >= downs_min and downs_max <= 200);

create or replace function demo_structure() returns table(system text, major text, ord int, components text[])
language sql immutable as $$
  select * from (values
    ('Engine', 'Cylinder heads and valve train', 1, array['Valve', 'Head gasket', 'Rocker arm']),
    ('Engine', 'Pistons and connecting rods', 2, array['Piston', 'Connecting rod bearing']),
    ('Engine', 'Oil pump and scavenge pump', 3, array['Engine oil pump']),
    ('Engine', 'Engine sensors', 4, array['Oil pressure sensor', 'Coolant temperature sensor']),
    ('Engine', 'Engine ECM', 5, array['Engine ECM']),
    ('Air inlet and exhaust', 'Turbochargers', 1, array['Turbocharger']),
    ('Air inlet and exhaust', 'Aftercooler', 2, array['Aftercooler core']),
    ('Air inlet and exhaust', 'Air cleaners and precleaners', 3, array['Air filter element', 'Precleaner']),
    ('Air inlet and exhaust', 'Exhaust piping and muffler', 4, array['Muffler', 'Exhaust pipe']),
    ('Fuel system', 'High-pressure pump, rail and injectors', 1, array['Injector', 'Fuel rail']),
    ('Fuel system', 'Fuel transfer and priming pumps', 2, array['Transfer pump']),
    ('Fuel system', 'Secondary fuel filters', 3, array['Fuel filter']),
    ('Fuel system', 'Fuel hoses and lines', 4, array['Fuel line']),
    ('Cooling system', 'Radiator and coolant tank / pressure cap', 1, array['Radiator', 'Pressure cap']),
    ('Cooling system', 'Water pump', 2, array['Water pump']),
    ('Cooling system', 'Fan and fan drive (hydraulic or belt)', 3, array['Fan drive', 'Fan belt']),
    ('Cooling system', 'Cooling hoses and lines', 4, array['Coolant hose']),
    ('Electrical and starting', 'Alternator / charging', 1, array['Alternator']),
    ('Electrical and starting', 'Starting motors / air start', 2, array['Starter']),
    ('Electrical and starting', 'Batteries and isolators', 3, array['Battery', 'Isolator']),
    ('Electrical and starting', 'Main / chassis harnesses, fuses, relays, breakers', 4, array['Harness', 'Relay', 'Fuse']),
    ('Electrical and starting', 'Lighting', 5, array['Headlight', 'Beacon']),
    ('Electrical and starting', 'Monitoring, cameras, object detection, telemetry', 6, array['Camera', 'Display']),
    ('Power train (mechanical)', 'Torque converter', 1, array['Torque converter']),
    ('Power train (mechanical)', 'Transmission and transmission controls', 2, array['Clutch pack', 'Transmission control valve']),
    ('Power train (mechanical)', 'Final drives (planetaries)', 3, array['Planetary', 'Final drive seal']),
    ('Power train (mechanical)', 'Axles, wheel groups and bearings', 4, array['Wheel bearing', 'Axle seal']),
    ('Power train (mechanical)', 'Drive shafts, U-joints and slip joints', 5, array['U-joint', 'Drive shaft']),
    ('Tires and rims', 'Tires, rims, TPMS', 1, array['Front tyre', 'Rear tyre', 'Rim', 'TPMS sensor']),
    ('Braking system', 'Service brakes (oil-cooled disc)', 1, array['Brake pack']),
    ('Braking system', 'Brake control valves and accumulators', 2, array['Brake valve', 'Accumulator']),
    ('Braking system', 'Parking / secondary brake', 3, array['Parking brake']),
    ('Braking system', 'Brake cooling', 4, array['Brake cooling pump']),
    ('Steering system', 'Steering pump', 1, array['Steering pump']),
    ('Steering system', 'Steering control / metering valve', 2, array['Steering valve']),
    ('Steering system', 'Steering cylinders and linkage', 3, array['Steering cylinder', 'Tie rod']),
    ('Hydraulic system', 'Cylinders (hoist, lift, tilt, boom, stick, bucket, ripper)', 1, array['Hoist cylinder', 'Tilt cylinder']),
    ('Hydraulic system', 'Hydraulic pumps', 2, array['Hydraulic pump']),
    ('Hydraulic system', 'Main and pilot control valves', 3, array['Main control valve', 'Pilot valve']),
    ('Hydraulic system', 'Hoses, lines and swivel', 4, array['Hose', 'Swivel']),
    ('Hydraulic system', 'Hydraulic motors (fan, swing, travel)', 5, array['Fan motor']),
    ('Frame and body', 'Main frame and hitch / articulation', 1, array['Frame rail', 'Hitch pin']),
    ('Frame and body', 'Dump body and body pads', 2, array['Body pad', 'Tray']),
    ('Frame and body', 'Suspension cylinders / struts and links', 3, array['Front strut', 'Rear strut']),
    ('Frame and body', 'Access: ladders, stairs, platforms, handrails', 4, array['Ladder']),
    ('Frame and body', 'Guards, hoods, fenders', 5, array['Hood']),
    ('Cabin (operator station)', 'HVAC: AC, heater, cab filters, pressurizer', 1, array['AC compressor', 'Cab filter']),
    ('Cabin (operator station)', 'Seat and seat belts', 2, array['Seat']),
    ('Cabin (operator station)', 'Cab, doors, windows, wipers', 3, array['Window', 'Wiper motor']),
    ('Cabin (operator station)', 'Controls, joysticks, pedals, displays', 4, array['Joystick', 'Pedal']),
    ('Machine lubrication', 'Auto lube: pump, reservoir, injectors, lines', 1, array['Lube pump', 'Lube injector']),
    ('Machine lubrication', 'Lube lines and hoses', 2, array['Lube line']),
    ('Implements and work tools', 'Ground engaging tools (teeth, adapters, edges, end bits)', 1, array['Tooth', 'Adapter', 'Cutting edge']),
    ('Implements and work tools', 'Buckets / dippers', 2, array['Bucket']),
    ('Implements and work tools', 'Linkage pins and bushings', 3, array['Pin', 'Bushing']),
    ('Undercarriage', 'Track chains, links and shoes', 1, array['Track link', 'Track shoe']),
    ('Undercarriage', 'Track and carrier rollers', 2, array['Track roller']),
    ('Undercarriage', 'Idlers and sprockets / segments', 3, array['Idler', 'Sprocket'])
  ) v(system, major, ord, components);
$$;

create or replace function demo_systems() returns table(name text, weight int, repair_h numeric, components text[], modes text[])
language sql immutable as $$
  select v.name, v.weight, v.repair_h, (select array_agg(c order by s.ord, c) from demo_structure() s, unnest(s.components) c where s.system = v.name), v.modes
  from (values
    ('Engine', 8, 7.0, array['Leak', 'Overheat', 'Low power', 'Knock']),
    ('Air inlet and exhaust', 6, 5.0, array['Leak', 'Restriction', 'Overheat']),
    ('Fuel system', 6, 3.5, array['Leak', 'Contamination', 'Low pressure']),
    ('Cooling system', 6, 4.0, array['Leak', 'Overheat', 'Blocked']),
    ('Electrical and starting', 14, 2.5, array['Open circuit', 'Short', 'Intermittent']),
    ('Power train (mechanical)', 8, 10.0, array['Slipping', 'No shift', 'Contamination', 'Leak']),
    ('Tires and rims', 14, 3.0, array['Cut', 'Low pressure', 'Separation']),
    ('Braking system', 8, 4.0, array['Worn', 'Leak', 'Fade']),
    ('Steering system', 5, 3.0, array['Leak', 'Play']),
    ('Hydraulic system', 16, 3.5, array['Leak', 'Burst', 'Low pressure']),
    ('Frame and body', 6, 9.0, array['Crack', 'Wear']),
    ('Cabin (operator station)', 5, 2.5, array['Broken', 'Leak', 'Electrical fault']),
    ('Machine lubrication', 3, 2.0, array['Blocked', 'Leak', 'No output']),
    ('Implements and work tools', 4, 5.0, array['Worn', 'Crack', 'Loose']),
    ('Undercarriage', 3, 8.0, array['Worn', 'Crack', 'Loose'])
  ) v(name, weight, repair_h, modes);
$$;

-- One step of the operation at time p_t, p_dt long (the 20261205000002 version with the failure rate by fleet and the new system names).
create or replace function demo_step(p_site uuid, p_t timestamptz, p_dt interval) returns void
language plpgsql set search_path = public as $$
declare
  v_tenant uuid; v_tz text; v_dt_h numeric := extract(epoch from p_dt) / 3600; v_started timestamptz; v_rate numeric;
  day_f numeric; u uuid; r record; p numeric; v_line uuid; v_place text; v_flag uuid; sys record; h int; mean_h numeric; hz numeric;
  field_first boolean; v_types text[]; v_quota int; v_today int; v_day0 timestamptz; v_left numeric; v_made int := 0; v_wup numeric; v_steps numeric; v_min int; v_max int;
begin
  select s.tenant_id, s.time_zone into v_tenant, v_tz from sites s where s.id = p_site;
  select started_at, rate, downs_min, downs_max into v_started, v_rate, v_min, v_max from demo_sim_state where site_id = p_site;

  -- A random number of unscheduled downs each day, between downs_min and downs_max; the fleet reaches it by the end of the day.
  v_quota := coalesce(v_min, 7) + abs(hashtext(p_site::text || 'q' || ((p_t at time zone v_tz)::date)::text)) % (coalesce(v_max, 10) - coalesce(v_min, 7) + 1);
  v_day0 := date_trunc('day', p_t at time zone v_tz) at time zone v_tz;
  select count(*) into v_today from down_flags where site_id = p_site and flag_type = 'unscheduled' and starts_at >= v_day0 and starts_at <= p_t;
  v_left := greatest(v_dt_h, 24 - extract(epoch from (p_t - v_day0)) / 3600);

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
      if r.stage = 'in_repair' and p_t >= r.starts_at + make_interval(secs => coalesce(r.planned_duration_hours, 8) * (0.7 + (h % 80) / 100.0) * 3600) then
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
      mean_h := case when demo_hash(r.id, 'fix') < (case when r.system in ('Tires and rims', 'Electrical and starting') then 55 else 25 end) then coalesce(sys.repair_h, 4) else 0.7 end;
    elsif r.stage = 'in_transit' then mean_h := 0.8;
    elsif r.stage = 'waiting_line' then mean_h := 0;
    elsif r.stage = 'in_repair' then mean_h := coalesce(sys.repair_h, 4) * case when demo_hash(r.id, 'parts') < 35 then 0.5 else 1 end;
    elsif r.stage = 'waiting_parts' then mean_h := 4;
    elsif r.stage = 'ready_for_release' then mean_h := 0.4;
    else mean_h := 1;
    end if;
    -- Varying hours down: about half are quick (x0.4), 30% usual (x1), 14% long (x3), 6% severe (x8).
    if r.stage in ('in_repair', 'waiting_parts') then
      mean_h := mean_h * (case when demo_hash(r.id, 'sev') < 50 then 0.4 when demo_hash(r.id, 'sev') < 80 then 1 when demo_hash(r.id, 'sev') < 94 then 3 else 8 end);
    end if;
    hz := case when mean_h = 0 then 1 else 1 - exp(-v_dt_h / mean_h) end;

    if r.stage = 'waiting_line' then
      v_types := case when r.system = 'Tires and rims' then array['tyre'] when r.system = 'Frame and body' then array['weld','general'] else array['general'] end;
      v_line := demo_free_line(p_site, r.model, v_types, p_t);
      if v_line is not null then
        perform demo_set_location(r.id, 'shop_line', p_t, v_line);
        perform demo_set_stage(r.id, 'in_repair', p_t);
      end if;
    elsif random() < hz then
      if r.stage = 'waiting_crew' then
        perform demo_set_stage(r.id, 'in_repair', p_t);
      elsif r.stage = 'in_repair' and r.loc_kind = 'field' then
        if demo_hash(r.id, 'fix') < (case when r.system in ('Tires and rims', 'Electrical and starting') then 55 else 25 end) then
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

  -- The failure weight of the units that can fail now (up, active, mobile), to share the day's remaining downs between them.
  select coalesce(sum((case when demo_hash(a.id, 'bad') < 12 then 2.5 else 1 end) * 0.85 / coalesce(m.mtbf, 130)), 0) into v_wup
  from assets a join lateral (select * from asset_attributes x where x.asset_id = a.id and x.effective_to is null) aa on true
  left join demo_models() m on m.model = aa.model
  where a.site_id = p_site and a.asset_class = 'mobile' and a.retired_at is null and aa.lifecycle = 'active'
    and not exists (select 1 from down_flags d where d.asset_id = a.id and (d.state = 'open' or d.ends_at > p_t));

  -- 2. New failures. Units that are up, active and mobile, in random order, share the day's remaining downs by their model's failure weight.
  for r in
    select a.id as asset_id, aa.model, coalesce(m.mtbf, 130) / 0.85 * (case when coalesce(m.haul, true) then 1 else 1 end)
             / (case when demo_hash(a.id, 'bad') < 12 then 2.5 else 1 end) as cal_mtbf_h
    from assets a
    join lateral (select * from asset_attributes x where x.asset_id = a.id and x.effective_to is null) aa on true
    left join demo_models() m on m.model = aa.model
    where a.site_id = p_site and a.asset_class = 'mobile' and a.retired_at is null and aa.lifecycle = 'active'
      and not exists (select 1 from down_flags d where d.asset_id = a.id and (d.state = 'open' or d.ends_at > p_t))
    order by random()
  loop
    continue when v_today + v_made >= v_quota;
    v_steps := greatest(1, round(v_left / v_dt_h));
    -- The remaining downs spread over the remaining steps of the day, by this unit's share of the failure weight; the last step makes up any missing.
    p := case when v_steps <= 1 then 1 else (v_quota - v_today - v_made)::numeric / v_steps * (1.0 / r.cal_mtbf_h) / nullif(v_wup, 0) end;
    continue when random() >= p;
    v_made := v_made + 1;
    select * into sys from demo_systems() order by random() * 1.0 / weight limit 1;
    v_flag := gen_random_uuid();
    h := demo_hash(v_flag, 'make');
    select name into v_place from field_locations where site_id = p_site and retired_at is null order by random() limit 1;
    field_first := h < 55 or sys.name = 'Tires and rims';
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

-- demo_touch: the same as 20261205000003, but the pool of new places is counted by rows (cardinality counted every cell, so a year of
-- history ran past the end of the list and tried to open a place with no name).
create or replace function demo_touch(p_site uuid, p_t timestamptz, p_dt interval) returns void
language plpgsql set search_path = public as $$
declare
  v_tenant uuid; v_h numeric := extract(epoch from p_dt) / 3600; l uuid; nm text; pl record; v_shop uuid; k int;
  pool text[][] := array[
    ['Pit 4 north', 'pit', 'North pit'], ['Bench 1390', 'bench', 'South pit'], ['Bench 1360', 'bench', 'South pit'], ['Bench 1570', 'bench', 'North pit'],
    ['Haul road junction 2', 'haul_road', 'Roads'], ['West haul road', 'haul_road', 'Roads'], ['Waste dump 5', 'dump', 'Dumps'],
    ['Park-up C', 'park_up', 'Services'], ['Laydown 2', 'yard', 'Services'], ['Tyre handler pad', 'yard', 'Services'],
    ['Pit 4 ramp', 'ramp', 'North pit'], ['Stockpile 7', 'dump', 'Dumps'], ['Pit 3 west', 'pit', 'South pit'], ['Service bay road', 'haul_road', 'Roads']];
  reasons text[] := array['Crane inspection', 'Floor repair', 'Lighting upgrade', 'Safety inspection', 'Jack stand check', 'Ventilation work'];
begin
  select tenant_id into v_tenant from sites where id = p_site;

  -- A bay closes for a few hours.
  if random() < v_h / 192 then
    select sl.id into l from shop_lines sl
    where sl.site_id = p_site and sl.retired_at is null
      and not exists (select 1 from shop_line_closures c where c.shop_line_id = sl.id and c.starts_at <= p_t + interval '1 day' and (c.ends_at is null or c.ends_at > p_t - interval '1 day'))
      and not exists (select 1 from flag_location_intervals li where li.shop_line_id = sl.id and li.starts_at <= p_t + interval '1 day' and (li.ends_at is null or li.ends_at > p_t - interval '1 hour'))
    order by random() limit 1;
    if l is not null then
      insert into shop_line_closures (tenant_id, site_id, shop_line_id, starts_at, ends_at, reason)
      values (v_tenant, p_site, l, p_t, p_t + make_interval(hours => 4 + floor(random() * 20)::int), reasons[1 + floor(random() * cardinality(reasons))::int]);
    end if;
  end if;

  -- A new place opens.
  if random() < v_h / 336 and (select count(*) from field_locations where site_id = p_site and retired_at is null) < 45 then
    for k in 1..array_length(pool, 1) loop
      nm := pool[k][1];
      if not exists (select 1 from field_locations where site_id = p_site and retired_at is null and lower(trim(name)) = lower(nm)) and random() < 0.4 then
        insert into field_locations (tenant_id, site_id, name, kind, area, description, created_at)
        values (v_tenant, p_site, nm, pool[k][2], pool[k][3], 'Opened during the demo', p_t);
        exit;
      end if;
    end loop;
  end if;

  -- A place it opened, not used for 2 weeks, with no unit there, is retired.
  if random() < v_h / 720 then
    select f.id, f.name into pl from field_locations f
    where f.site_id = p_site and f.retired_at is null and f.description = 'Opened during the demo' and f.created_at < p_t - interval '14 days'
      and not exists (select 1 from flag_location_intervals li where li.site_id = p_site and li.field_location = f.name
                      and (li.ends_at is null or li.ends_at > p_t - interval '14 days') and li.starts_at <= p_t)
    order by random() limit 1;
    if pl.id is not null then
      update field_locations set retired_at = p_t, retired_reason = 'Area closed' where id = pl.id;
    end if;
  end if;

  -- Rarely, an extra general bay in the first shop.
  if random() < v_h / 1440 and (select count(*) from shop_lines where site_id = p_site and name like 'Extra bay %') < 3 then
    select shop_id into v_shop from shop_lines where site_id = p_site and retired_at is null order by sort_order, created_at limit 1;
    if v_shop is not null then
      select count(*) + 1 into k from shop_lines where site_id = p_site and name like 'Extra bay %';
      insert into shop_lines (tenant_id, site_id, shop_id, name, line_type, capacity, fits, sort_order, created_at)
      values (v_tenant, p_site, v_shop, 'Extra bay ' || k, 'general', 1, '{}', 600 + k, p_t);
    end if;
  end if;
end $$;

revoke execute on function demo_structure, demo_systems, demo_step, demo_touch from public, anon, authenticated;

-- Keep the demo moving: demo_tick every minute (change to */5 once it has caught up). Needs the pg_cron extension (Database, Extensions); it is only scheduled when that is on.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('demo-tick', '* * * * *', 'select demo_tick()');
  else
    raise notice 'pg_cron is not on, so demo_tick is not scheduled. Enable it under Database, Extensions, then run: select cron.schedule(''demo-tick'', ''* * * * *'', ''select demo_tick()'');';
  end if;
end $$;
notify pgrst, 'reload schema';
