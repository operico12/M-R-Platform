-- Demo simulator: now and then it changes bays and places too, at a low rate, like a real site:
-- a bay is closed for a few hours (about one closure every 8 days), a new place opens (about one every 2 weeks),
-- a place it opened earlier and nobody has used for 2 weeks is retired (about one a month), and, rarely, an extra bay is added
-- (up to 3). It never touches units, and never retires a place or closes a bay that has a unit in it.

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
    for k in 1..cardinality(pool) loop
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

-- The step loop now also calls demo_touch. Same function as before otherwise.
create or replace function demo_simulate(p_site uuid, p_from timestamptz, p_to timestamptz, p_step interval default interval '15 minutes', p_budget interval default null) returns int
language plpgsql security definer set search_path = public as $$
declare t timestamptz; n int := 0; t0 timestamptz := clock_timestamp();
begin
  if auth.uid() is not null then raise exception 'Only the database owner runs the simulator.' using errcode = 'insufficient_privilege'; end if;
  if not exists (select 1 from sites where id = p_site and name like '%(synthetic)%') then
    raise exception 'The simulator only runs on a synthetic demo site.' using errcode = 'insufficient_privilege';
  end if;
  insert into demo_sim_state (tenant_id, site_id, started_at, last_tick) select tenant_id, id, p_from, p_from from sites where id = p_site on conflict (site_id) do nothing;
  t := p_from;
  while t + p_step <= p_to loop
    exit when p_budget is not null and clock_timestamp() - t0 > p_budget;
    t := t + p_step;
    perform demo_step(p_site, t, p_step);
    perform demo_touch(p_site, t, p_step);
    n := n + 1;
  end loop;
  update demo_sim_state set last_tick = t where site_id = p_site and last_tick < t;
  return n;
end $$;

revoke execute on function demo_touch, demo_simulate from public, anon, authenticated;
notify pgrst, 'reload schema';
