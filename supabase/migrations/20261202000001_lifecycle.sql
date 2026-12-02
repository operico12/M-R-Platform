-- Park a unit, or return it to service (docs/parked.md). Lifecycle lives on the effective-dated
-- asset_attributes rows (plan 6.4). A change closes the open row at the given time and starts a copy of it
-- with the new status, so history keeps every period and nothing is deleted. The table's own write rule is
-- Admin-only (imports use it), so this function does the role check: supervisor, reliability engineer,
-- superintendent, or an Admin in test mode (admin_full).

create or replace function app_set_lifecycle(p_site uuid, p_asset uuid, p_status asset_lifecycle, p_at timestamptz default now())
returns void
language plpgsql security definer set search_path = public as $$
declare cur asset_attributes%rowtype;
begin
  if auth.uid() is null or not (admin_full(p_site) or site_role(p_site) in ('supervisor', 'reliability_engineer', 'superintendent')) then
    raise exception 'Your role cannot park a unit or return it to service.' using errcode = 'insufficient_privilege';
  end if;
  if p_status not in ('active', 'parked') then
    raise exception 'Only active or parked can be set here.' using errcode = 'check_violation';
  end if;
  if p_at > now() + interval '1 minute' or p_at < now() - interval '7 days' then
    raise exception 'The time must be within the last 7 days and not in the future.' using errcode = 'check_violation';
  end if;
  select * into cur from asset_attributes t where t.asset_id = p_asset and t.site_id = p_site and t.effective_to is null;
  if not found then
    raise exception 'That unit is not in this site.' using errcode = 'no_data_found';
  end if;
  if cur.lifecycle = p_status then return; end if;
  if p_at <= cur.effective_from then
    raise exception 'The time must be after the current period started.' using errcode = 'check_violation';
  end if;
  update asset_attributes set effective_to = p_at where id = cur.id;
  insert into asset_attributes (tenant_id, site_id, asset_id, fleet_id, model, area, lifecycle, effective_from, created_by)
  values (cur.tenant_id, cur.site_id, cur.asset_id, cur.fleet_id, cur.model, cur.area, p_status, p_at, auth.uid());
end $$;

revoke execute on function app_set_lifecycle from public, anon;
grant execute on function app_set_lifecycle to authenticated;
