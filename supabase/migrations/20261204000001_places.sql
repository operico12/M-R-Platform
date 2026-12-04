-- Places: the managed list of field locations (docs/places.md).
-- field_locations already exists (name, kind). Add what the Places page needs, keep names unique among open
-- places, and give the app a save and a load call. Nothing is deleted: a retired place keeps its row.

alter table field_locations add column if not exists area text;
alter table field_locations add column if not exists description text;
alter table field_locations add column if not exists retired_reason text;

-- Older rows had no kind. The page needs one.
update field_locations set kind = 'other' where kind is null or kind not in
  ('pit', 'bench', 'ramp', 'haul_road', 'dump', 'rom_pad', 'crusher', 'fuel', 'wash', 'park_up', 'yard', 'other');
alter table field_locations alter column kind set default 'other';
alter table field_locations alter column kind set not null;

do $$ begin
  alter table field_locations add constraint field_locations_kind_chk check (kind in
    ('pit', 'bench', 'ramp', 'haul_road', 'dump', 'rom_pad', 'crusher', 'fuel', 'wash', 'park_up', 'yard', 'other'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table field_locations add constraint field_locations_name_chk check (length(trim(name)) between 1 and 60);
exception when duplicate_object then null; end $$;

-- One open place per name per site (case does not matter). A retired place's name can be used again.
create unique index if not exists field_locations_open_name_uq on field_locations (site_id, lower(trim(name))) where retired_at is null;

-- Places as the core commands return them: new ones are inserted, known ones are changed; a retired place stays retired.
create or replace function app_save_places(p_site uuid, p_rows jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r jsonb; v_tenant uuid;
begin
  if auth.uid() is null or not (admin_full(p_site) or site_role(p_site) in ('superintendent', 'admin')) then
    raise exception 'Only the superintendent or the site''s Admin adds or changes places.' using errcode = 'insufficient_privilege';
  end if;
  select tenant_id into v_tenant from sites where id = p_site;
  for r in select e from jsonb_array_elements(p_rows) e loop
    if exists (select 1 from field_locations f where f.id = (r->>'id')::uuid and f.site_id <> p_site) then
      raise exception 'That place belongs to another site.' using errcode = 'insufficient_privilege';
    end if;
    insert into field_locations (id, tenant_id, site_id, name, kind, area, description, retired_at, retired_reason, created_by, updated_by)
    values ((r->>'id')::uuid, v_tenant, p_site, trim(r->>'name'), r->>'kind', nullif(trim(r->>'area'), ''), nullif(trim(r->>'description'), ''),
      (r->>'retiredAt')::timestamptz, nullif(trim(r->>'retiredReason'), ''), auth.uid(), auth.uid())
    on conflict (id) do update set name = excluded.name, kind = excluded.kind, area = excluded.area, description = excluded.description,
      retired_at = coalesce(field_locations.retired_at, excluded.retired_at),
      retired_reason = coalesce(field_locations.retired_reason, excluded.retired_reason),
      updated_at = now(), updated_by = auth.uid()
    where field_locations.site_id = p_site and field_locations.retired_at is null;
  end loop;
end $$;

create or replace function app_load_places(p_site uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id', f.id, 'siteId', f.site_id, 'name', f.name, 'kind', f.kind, 'area', f.area, 'description', f.description,
    'retiredAt', f.retired_at, 'retiredReason', f.retired_reason)) order by f.retired_at nulls first, f.area nulls last, f.name), '[]')
  from field_locations f where f.site_id = p_site;
$$;

revoke execute on function app_save_places, app_load_places from public, anon;
grant execute on function app_save_places, app_load_places to authenticated;

notify pgrst, 'reload schema';
