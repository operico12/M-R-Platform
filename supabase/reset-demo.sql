-- Reset the synthetic demo site(s): removes their units, flags, lines, places, readings, work, actions and so on,
-- so a fresh seed can be loaded. Only sites whose name contains "(synthetic)". Real sites are not touched.
-- Kept: the site, its people (members, invites, access), settings, shift calendar, flag rules, codes, targets,
-- API keys and the audit log. Run this, then the seed (pnpm seed:sql ... --realistic --lean).
-- Demo data only: this really deletes rows (the app never does).
do $$
declare
  keep text[] := array['sites', 'tenants', 'site_members', 'site_invites', 'access_requests', 'admin_test_roles', 'site_settings',
    'shift_calendars', 'flag_rules', 'codes', 'targets', 'api_keys', 'api_calls', 'audit_log', 'change_requests'];
  s uuid; t text; todo text[]; left_over text[]; pass int; n bigint; total bigint := 0;
begin
  select array_agg(distinct c.table_name::text) into todo from information_schema.columns c
    join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name and x.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'site_id' and c.table_name <> all (keep);
  foreach t in array todo loop execute format('alter table %I disable trigger user', t); end loop;
  for s in select id from sites where name like '%(synthetic)%' loop
    left_over := todo;
    for pass in 1..30 loop
      exit when coalesce(cardinality(left_over), 0) = 0;
      declare next_left text[] := '{}';
      begin
        foreach t in array left_over loop
          begin
            execute format('delete from %I where site_id = $1', t) using s;
            get diagnostics n = row_count; total := total + n;
          exception when foreign_key_violation then next_left := next_left || t;
          end;
        end loop;
        left_over := next_left;
      end;
    end loop;
    if coalesce(cardinality(left_over), 0) > 0 then
      foreach t in array todo loop execute format('alter table %I enable trigger user', t); end loop;
      raise exception 'Could not clear: %', left_over;
    end if;
  end loop;
  foreach t in array todo loop execute format('alter table %I enable trigger user', t); end loop;
  raise notice 'Demo reset: % rows removed.', total;
end $$;
