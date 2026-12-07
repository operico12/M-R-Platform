-- Major components: level 2 of the failure hierarchy (system > major component > component), built by the Admin
-- (docs/component-structure.md). People pick a major component from this list when they record a failure; the
-- component under it is typed in. Nothing is deleted: a major component is retired with a reason.

create table if not exists major_components (
  id uuid primary key,
  tenant_id uuid not null references tenants(id) on delete restrict,
  site_id uuid not null references sites(id) on delete restrict,
  system text not null check (length(trim(system)) between 1 and 60),
  name text not null check (length(trim(name)) between 1 and 60),
  sort int not null default 0,
  created_at timestamptz not null default now(), created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(), updated_by uuid,
  retired_at timestamptz,
  retired_reason text,
  check ((retired_at is null) = (retired_reason is null))
);
create index if not exists major_components_site on major_components (site_id);
create unique index if not exists major_components_open_name on major_components (site_id, lower(trim(system)), lower(trim(name))) where retired_at is null;

alter table major_components enable row level security;
drop policy if exists major_components_read on major_components;
create policy major_components_read on major_components for select using (site_id in (select my_site_ids()));

drop trigger if exists major_components_no_delete on major_components;
create trigger major_components_no_delete before delete on major_components for each row execute function refuse_delete();
drop trigger if exists major_components_audit on major_components;
create trigger major_components_audit after insert or update on major_components for each row execute function audit_row();

create or replace function app_save_major_components(p_site uuid, p_rows jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r jsonb; v_tenant uuid;
begin
  if auth.uid() is null or not (admin_full(p_site) or site_role(p_site) = 'admin') then
    raise exception 'Only the site''s Admin builds the component structure.' using errcode = 'insufficient_privilege';
  end if;
  select tenant_id into v_tenant from sites where id = p_site;
  for r in select e from jsonb_array_elements(p_rows) e loop
    if exists (select 1 from major_components m where m.id = (r->>'id')::uuid and m.site_id <> p_site) then
      raise exception 'That major component belongs to another site.' using errcode = 'insufficient_privilege';
    end if;
    insert into major_components (id, tenant_id, site_id, system, name, sort, retired_at, retired_reason, created_by, updated_by)
    values ((r->>'id')::uuid, v_tenant, p_site, trim(r->>'system'), trim(r->>'name'), coalesce((r->>'order')::int, 0),
      (r->>'retiredAt')::timestamptz, nullif(trim(r->>'retiredReason'), ''), auth.uid(), auth.uid())
    on conflict (id) do update set name = excluded.name, sort = excluded.sort,
      retired_at = coalesce(major_components.retired_at, excluded.retired_at),
      retired_reason = coalesce(major_components.retired_reason, excluded.retired_reason),
      updated_at = now(), updated_by = auth.uid()
    where major_components.site_id = p_site and major_components.retired_at is null;
  end loop;
end $$;

create or replace function app_load_major_components(p_site uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id', m.id, 'siteId', m.site_id, 'system', m.system, 'name', m.name, 'order', m.sort,
    'retiredAt', m.retired_at, 'retiredReason', m.retired_reason)) order by m.system, m.sort, m.name), '[]')
  from major_components m where m.site_id = p_site;
$$;

revoke execute on function app_save_major_components, app_load_major_components from public, anon;
grant execute on function app_save_major_components, app_load_major_components to authenticated;

-- ---------- demo: the same structure as the file demo, and every demo failure gets a major component ----------

create or replace function demo_structure() returns table(system text, major text, ord int, components text[])
language sql immutable as $$
  select * from (values
    ('Engine', 'Air system', 1, array['Turbocharger','Aftercooler']), ('Engine', 'Fuel system', 2, array['Fuel pump','Injector']),
    ('Transmission', 'Torque converter', 1, array['Torque converter']), ('Transmission', 'Gearbox', 2, array['Clutch pack','Control valve']),
    ('Hydraulics', 'Hoist circuit', 1, array['Hoist cylinder','Hose']), ('Hydraulics', 'Pumps and valves', 2, array['Hydraulic pump','Steering valve']),
    ('Brakes', 'Service brakes', 1, array['Brake pack','Brake valve']), ('Brakes', 'Brake control', 2, array['Accumulator']),
    ('Suspension', 'Struts', 1, array['Front strut','Rear strut']), ('Suspension', 'Linkage', 2, array['A-frame']),
    ('Electrical', 'Charging and starting', 1, array['Alternator','Starter']), ('Electrical', 'Wiring and sensing', 2, array['Harness','Sensor']),
    ('Tyres', 'Tyres', 1, array['Front tyre','Rear tyre']), ('Tyres', 'Wheel', 2, array['Rim']),
    ('Cooling', 'Radiator system', 1, array['Radiator','Fan drive']), ('Cooling', 'Water circuit', 2, array['Water pump']),
    ('Frame and body', 'Frame', 1, array['Frame rail']), ('Frame and body', 'Body', 2, array['Body pad','Tray']),
    ('Final drives', 'Planetary drive', 1, array['Planetary','Seal']), ('Final drives', 'Wheel end', 2, array['Wheel bearing']),
    ('Steering', 'Steering circuit', 1, array['Steering cylinder','Pump']), ('Steering', 'Linkage', 2, array['Tie rod'])
  ) v(system, major, ord, components);
$$;

-- The simulator now gives every failure it releases a major component too.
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
      major_component = (select d.major from demo_structure() d where d.system = f.system and comp = any(d.components) limit 1),
      repair_summary = 'Repaired ' || lower(f.system),
      cause_code = (array['Wear','Contamination','Fatigue','Installation error','Operator damage','Design','Lubrication'])[1 + (h / 7) % 7],
      detection_method = (array['operator','operator','inspection','alarm','pm'])[1 + h % 5]::detection_method
    where id = p_flag;
  end if;
end $$;

-- Seed the structure on a synthetic site (once) and fill in the major component of every failure that has a component but none.
create or replace function demo_major_components(p_site uuid) returns int
language plpgsql set search_path = public as $$
declare v_tenant uuid; n int := 0;
begin
  select tenant_id into v_tenant from sites where id = p_site and name like '%(synthetic)%';
  if v_tenant is null then raise exception 'The demo structure only goes on a synthetic demo site.' using errcode = 'insufficient_privilege'; end if;
  if not exists (select 1 from major_components where site_id = p_site) then
    insert into major_components (id, tenant_id, site_id, system, name, sort)
    select gen_random_uuid(), v_tenant, p_site, d.system, d.major, d.ord from demo_structure() d;
    get diagnostics n = row_count;
  end if;
  update down_flags f set major_component = d.major
  from demo_structure() d
  where f.site_id = p_site and f.major_component is null and f.component is not null and d.system = f.system and f.component = any(d.components);
  return n;
end $$;

revoke execute on function demo_structure, demo_release, demo_major_components from public, anon, authenticated;

select demo_major_components(id) from sites where name like '%(synthetic)%';
notify pgrst, 'reload schema';
