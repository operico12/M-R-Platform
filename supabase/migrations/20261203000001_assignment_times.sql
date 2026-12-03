-- Assignment times can be set (Ope, 3 Dec 2026: "where now should be changeable"). A technician can be put on a stop from an
-- earlier time than "now", so the hours each person spent are right. The start must be inside the stop (not before the flag
-- began) and not in the future. The end was already taken from the app; it still cannot be in the future.

create or replace function flag_assignment_guard() returns trigger
language plpgsql set search_path = public as $$
declare f down_flags; v_start timestamptz;
begin
  if not is_client() then return new; end if;
  if tg_op = 'INSERT' then
    select * into f from down_flags where id = new.down_flag_id;
    if f.id is null or f.asset_id <> new.asset_id or f.site_id <> new.site_id or f.tenant_id <> new.tenant_id or f.state <> 'open' then
      raise exception 'People are assigned to a unit with an open down flag.' using errcode = 'check_violation';
    end if;
    if not exists (select 1 from site_members m where m.site_id = new.site_id and m.user_id = new.user_id and m.retired_at is null
                   and (m.access_until is null or m.access_until > now())) then
      raise exception 'That person is not on this site.' using errcode = 'check_violation';
    end if;
    v_start := coalesce(new.starts_at, now());
    if v_start > now() + interval '1 minute' then raise exception 'The start cannot be in the future.' using errcode = 'check_violation'; end if;
    if v_start < f.starts_at then raise exception 'The start cannot be before the stop began.' using errcode = 'check_violation'; end if;
    new.starts_at := v_start; new.ends_at := null; new.state := 'open';
    new.set_by := auth.uid(); new.entered_at := now();
    new.ended_by := null; new.voided_at := null; new.void_reason := null;
    return new;
  end if;
  if old.state <> 'open' then raise exception 'This assignment has already ended.' using errcode = 'insufficient_privilege'; end if;
  if (to_jsonb(new) - array['ends_at', 'state', 'ended_by', 'voided_at', 'void_reason'])
     is distinct from (to_jsonb(old) - array['ends_at', 'state', 'ended_by', 'voided_at', 'void_reason']) then
    raise exception 'An assignment cannot be changed. End it or void it.' using errcode = 'insufficient_privilege';
  end if;
  if new.state = 'open' then raise exception 'End or void the assignment.' using errcode = 'check_violation'; end if;
  if new.ends_at > now() + interval '5 minutes' then raise exception 'The end cannot be in the future.' using errcode = 'check_violation'; end if;
  if new.state = 'ended' then new.ended_by := auth.uid(); end if;
  if new.state = 'voided' then new.voided_at := now(); end if;
  return new;
end $$;

create or replace function app_save_assignments(p_site uuid, p_rows jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare r jsonb;
begin
  for r in select e from jsonb_array_elements(p_rows) e loop
    insert into flag_assignments (id, tenant_id, site_id, asset_id, down_flag_id, user_id, starts_at, ends_at, state, void_reason)
    select (r->>'id')::uuid, s.tenant_id, p_site, (r->>'unitId')::uuid, (r->>'downFlagId')::uuid, (r->>'userId')::uuid,
      coalesce((r->>'start')::timestamptz, now()), null, 'open', null
    from sites s where s.id = p_site and r->>'state' = 'open'
    on conflict (id) do nothing;
    update flag_assignments set state = r->>'state', ends_at = case when r->>'state' = 'ended' then (r->>'end')::timestamptz else ends_at end,
      void_reason = nullif(trim(r->>'voidReason'), '')
    where id = (r->>'id')::uuid and site_id = p_site and state = 'open' and r->>'state' in ('ended', 'voided');
  end loop;
end $$;
