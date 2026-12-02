-- Park / return to service API test (docs/parked.md): who may, the dates, history kept, nothing deleted.
\set QUIET on
\o /dev/null
begin;
insert into tenants (id, name) values ('10000000-0000-0000-0000-000000000001', 'Test tenant');
insert into sites (id, tenant_id, name, time_zone) values ('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Test mine', 'America/Vancouver');
insert into assets (id, tenant_id, site_id, unit_number) values
  ('10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'HT101');
insert into asset_attributes (tenant_id, site_id, asset_id, model, lifecycle, effective_from) values
  ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000005', '793F', 'active', now() - interval '60 days');
insert into site_members (tenant_id, site_id, user_id, role, scope, name, email) values
  ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-00000000000b', 'supervisor', '{*}', 'Sam', 'sam@example.com'),
  ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-00000000000c', 'technician', '{*}', 'Tia', 'tia@example.com'),
  ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-00000000000d', 'viewer', '{*}', 'Vic', 'vic@example.com'),
  ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-00000000000a', 'admin', '{*}', 'Ada', 'ada@example.com');
create function pg_temp.as_user(p_id text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p_id, true), set_config('request.jwt.claims', json_build_object('sub', p_id)::text, true);
$$;
set local role authenticated;

-- A technician, a viewer and an admin (test mode off) cannot park.
do $$ declare u text; begin
  foreach u in array array['a0000000-0000-0000-0000-00000000000c', 'a0000000-0000-0000-0000-00000000000d', 'a0000000-0000-0000-0000-00000000000a'] loop
    perform pg_temp.as_user(u);
    begin
      perform app_set_lifecycle('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000005', 'parked');
      raise exception 'user % parked a unit', u;
    exception when insufficient_privilege then null; end;
  end loop;
end $$;

-- A supervisor parks it: the active row is closed and a parked row starts, with the same model.
select pg_temp.as_user('a0000000-0000-0000-0000-00000000000b');
select app_set_lifecycle('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000005', 'parked', now() - interval '2 days');
do $$ begin
  if (select count(*) from asset_attributes where asset_id = '10000000-0000-0000-0000-000000000005') <> 2 then raise exception 'expected two periods'; end if;
  if not exists (select 1 from asset_attributes where asset_id = '10000000-0000-0000-0000-000000000005' and lifecycle = 'parked' and effective_to is null and model = '793F') then raise exception 'no open parked row'; end if;
  if not exists (select 1 from asset_attributes where asset_id = '10000000-0000-0000-0000-000000000005' and lifecycle = 'active' and effective_to is not null) then raise exception 'active row not closed'; end if;
end $$;

-- Parking again changes nothing; a bad time is refused.
select app_set_lifecycle('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000005', 'parked');
do $$ begin
  if (select count(*) from asset_attributes where asset_id = '10000000-0000-0000-0000-000000000005') <> 2 then raise exception 'parking twice added a row'; end if;
  begin perform app_set_lifecycle('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000005', 'active', now() + interval '1 day'); raise exception 'future accepted';
  exception when check_violation then null; end;
  begin perform app_set_lifecycle('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000005', 'active', now() - interval '30 days'); raise exception 'old date accepted';
  exception when check_violation then null; end;
  begin perform app_set_lifecycle('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000005', 'decommissioned'); raise exception 'other status accepted';
  exception when check_violation then null; end;
  begin perform app_set_lifecycle('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-00000000dead', 'active'); raise exception 'unknown unit accepted';
  exception when no_data_found then null; end;
end $$;

-- Return to service: the parked row is closed, an active one starts. Three periods in all, nothing deleted.
select app_set_lifecycle('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000005', 'active');
do $$ begin
  if (select count(*) from asset_attributes where asset_id = '10000000-0000-0000-0000-000000000005') <> 3 then raise exception 'expected three periods'; end if;
  if (select count(*) from asset_attributes where asset_id = '10000000-0000-0000-0000-000000000005' and effective_to is null and lifecycle = 'active') <> 1 then raise exception 'no open active row'; end if;
  begin delete from asset_attributes where asset_id = '10000000-0000-0000-0000-000000000005'; raise exception 'delete worked';
  exception when others then if sqlerrm like 'delete worked' then raise; end if; end;
end $$;

-- Another site's unit cannot be changed from this site.
do $$ begin
  begin perform app_set_lifecycle('10000000-0000-0000-0000-000000000099', '10000000-0000-0000-0000-000000000005', 'parked'); raise exception 'wrong site accepted';
  exception when insufficient_privilege or no_data_found then null; end;
end $$;
rollback;
\o
\echo lifecycle_api: ok
