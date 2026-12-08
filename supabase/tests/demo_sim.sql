-- Demo simulator test (docs/synthetic-fleet.md): only a synthetic site, nobody but the owner can run it,
-- and what it writes obeys the flag rules.
\set QUIET on
\o /dev/null
begin;
insert into tenants (id, name) values ('20000000-0000-0000-0000-000000000001', 'Sim tenant');
insert into sites (id, tenant_id, name, time_zone) values
  ('20000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'Sim mine (synthetic)', 'America/Vancouver'),
  ('20000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', 'Real mine', 'America/Vancouver');
insert into shops (id, tenant_id, site_id, name) values ('20000000-0000-0000-0000-0000000000a0', '20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'Shop');
insert into shop_lines (id, tenant_id, site_id, shop_id, number, line_type, capacity) values
  ('20000000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-0000000000a0', 1, 'general', 1),
  ('20000000-0000-0000-0000-0000000000b2', '20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-0000000000a0', 2, 'pm', 1),
  ('20000000-0000-0000-0000-0000000000b3', '20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-0000000000a0', 3, 'tyre', 1);
insert into field_locations (tenant_id, site_id, name, kind) values ('20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'Pit 1', 'pit');
insert into assets (id, tenant_id, site_id, unit_number)
  select ('20000000-0000-0000-0000-0000000001' || lpad(i::text, 2, '0'))::uuid, '20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'HT' || (100 + i) from generate_series(1, 40) i;
insert into asset_attributes (tenant_id, site_id, asset_id, model, lifecycle, effective_from)
  select tenant_id, site_id, id, '793F', 'active', now() - interval '400 days' from assets where site_id = '20000000-0000-0000-0000-000000000002';

-- Not a synthetic site: refused.
do $$ begin
  begin
    perform demo_simulate('20000000-0000-0000-0000-000000000003', now() - interval '1 day', now());
    raise exception 'ran on a real site';
  exception when insufficient_privilege then null; end;
end $$;

-- Eight days on the synthetic site.
select demo_simulate('20000000-0000-0000-0000-000000000002', now() - interval '8 days', now(), interval '15 minutes');
do $$ declare n int; begin
  select count(*) into n from down_flags where site_id = '20000000-0000-0000-0000-000000000002';
  if n < 5 then raise exception 'too few flags: %', n; end if;
  if not exists (select 1 from down_flags where flag_type = 'scheduled') then raise exception 'no PM'; end if;
  if not exists (select 1 from down_flags where flag_type = 'unscheduled' and state = 'released' and component is not null) then raise exception 'no coded release'; end if;
  if exists (select 1 from down_flags where state = 'open' and ends_at is not null) or exists (select 1 from down_flags where state = 'released' and ends_at is null) then raise exception 'flag ends wrong'; end if;
  if exists (select 1 from down_flags d where d.state = 'open' and (select count(*) from flag_stage_intervals s where s.flag_id = d.id and s.ends_at is null) <> 1) then raise exception 'open flag without one open stage'; end if;
  if exists (select 1 from down_flags d where d.state = 'open' and (select count(*) from flag_location_intervals s where s.flag_id = d.id and s.ends_at is null) <> 1) then raise exception 'open flag without one open place'; end if;
  if exists (select 1 from down_flags d where d.state = 'released' and exists (select 1 from flag_stage_intervals s where s.flag_id = d.id and s.ends_at is null)) then raise exception 'released flag with an open stage'; end if;
  if exists (select 1 from (select li.shop_line_id, count(*) c from flag_location_intervals li join down_flags d on d.id = li.flag_id where li.ends_at is null and d.state = 'open' and li.shop_line_id is not null group by 1) x
             where c > 1) then raise exception 'a bay holds more than its capacity'; end if;
  if (select count(*) from smu_readings where site_id = '20000000-0000-0000-0000-000000000002') < 12 then raise exception 'no SMU readings'; end if;
  if (select last_tick from demo_sim_state where site_id = '20000000-0000-0000-0000-000000000002') < now() - interval '20 minutes' then raise exception 'last tick not kept'; end if;
end $$;

-- 7 to 10 unscheduled downs a day: no full day goes over 10, and the days average close to the range on a 40-unit fleet; every system and component the
-- simulator uses has a major component in the structure.
do $$ declare mx int; av numeric; begin
  select max(c), avg(c) into mx, av from (
    select count(*) c from down_flags where site_id = '20000000-0000-0000-0000-000000000002' and flag_type = 'unscheduled'
      and starts_at >= date_trunc('day', now() at time zone 'America/Vancouver') at time zone 'America/Vancouver' - interval '7 days'
      and starts_at < date_trunc('day', now() at time zone 'America/Vancouver') at time zone 'America/Vancouver'
    group by (starts_at at time zone 'America/Vancouver')::date) d;
  if mx > 10 then raise exception 'a day had % downs, the most is 10', mx; end if;
  if av < 6 then raise exception 'the days average % downs, expected close to 7 to 10', av; end if;
  if exists (select 1 from demo_systems() s, unnest(s.components) c where not exists (select 1 from demo_structure() d where d.system = s.name and c = any(d.components))) then
    raise exception 'a simulator component has no major component';
  end if;
  if exists (select 1 from down_flags where site_id = '20000000-0000-0000-0000-000000000002' and flag_type = 'unscheduled' and state = 'released' and component is not null and major_component is null) then
    raise exception 'a released failure has no major component';
  end if;
end $$;

-- Bays and places: each change works when forced (a long step makes each chance certain), and never breaks the rules.
select demo_touch('20000000-0000-0000-0000-000000000002', now(), interval '100000 hours') from generate_series(1, 3);
do $$ begin
  if (select count(*) from shop_line_closures where site_id = '20000000-0000-0000-0000-000000000002') < 1 then raise exception 'no closure'; end if;
  if (select count(*) from field_locations where site_id = '20000000-0000-0000-0000-000000000002') < 2 then raise exception 'no new place'; end if;
  if (select count(*) from shop_lines where site_id = '20000000-0000-0000-0000-000000000002' and name like 'Extra bay %') < 1 then raise exception 'no extra bay'; end if;
end $$;

-- A tick carries on from the last one and does nothing wrong when called twice at once.
select demo_tick('20000000-0000-0000-0000-000000000002');
select demo_tick('20000000-0000-0000-0000-000000000002');

-- Demo plant: 16 nodes and 23 fixed-plant units placed under them, once only, never on a real site.
do $$ declare n int; begin
  n := demo_plant('20000000-0000-0000-0000-000000000002');
  if n <> 39 then raise exception 'demo_plant made % rows, expected 39', n; end if;
  if demo_plant('20000000-0000-0000-0000-000000000002') <> 0 then raise exception 'demo_plant ran twice'; end if;
  if (select count(*) from assets where site_id = '20000000-0000-0000-0000-000000000002' and asset_class = 'fixed_plant') <> 23 then raise exception 'wrong equipment count'; end if;
  if (select count(*) from plant_nodes where site_id = '20000000-0000-0000-0000-000000000002' and parent_id is null) <> 2 then raise exception 'expected two plants'; end if;
  begin
    perform demo_plant('20000000-0000-0000-0000-000000000003');
    raise exception 'plant made on a real site';
  exception when insufficient_privilege then null; end;
end $$;

-- Major components: seeded once on a synthetic site, every released failure with a component gets one, refused elsewhere.
do $$ declare n int; begin
  n := demo_major_components('20000000-0000-0000-0000-000000000002');
  if n <> (select count(*) from demo_structure()) then raise exception 'demo_major_components made %, expected %', n, (select count(*) from demo_structure()); end if;
  if demo_major_components('20000000-0000-0000-0000-000000000002') <> 0 then raise exception 'seeded twice'; end if;
  if exists (select 1 from down_flags where site_id = '20000000-0000-0000-0000-000000000002' and component is not null and major_component is null) then
    raise exception 'a failure with a component has no major component';
  end if;
  if not exists (select 1 from down_flags where site_id = '20000000-0000-0000-0000-000000000002' and major_component is not null) then
    raise exception 'no failure got a major component';
  end if;
  begin
    perform demo_major_components('20000000-0000-0000-0000-000000000003');
    raise exception 'seeded a real site';
  exception when insufficient_privilege then null; end;
end $$;

-- App users cannot run it.
set local role authenticated;
do $$ begin
  begin
    perform demo_tick();
    raise exception 'an app user ran the simulator';
  exception when insufficient_privilege then null; end;
end $$;
do $$ begin
  begin
    perform app_save_major_components('20000000-0000-0000-0000-000000000002', '[{"id":"20000000-0000-0000-0000-0000000000f1","system":"Engine","name":"Lube system"}]');
    raise exception 'an app user with no role changed the component structure';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
\o
\echo demo_sim: ok
