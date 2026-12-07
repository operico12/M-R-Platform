-- Demo plant structure: the same synthetic concentrator as the file demo (packages/core/src/synth/plant.ts):
-- two plants, areas, circuits, redundancy groups and 23 pieces of fixed plant placed by functional location.
-- Structure and equipment only; no history. Runs once per synthetic site (it does nothing if the site already has
-- plant nodes) and never on a real site. Run it now for every synthetic site at the end of this file.

create or replace function demo_plant(p_site uuid) returns int
language plpgsql set search_path = public as $$
declare
  v_tenant uuid; v_fleet uuid; r record; v_parent uuid; n int := 0; v_id uuid;
  -- kind, name, functional location, parent functional location, sort, needed, planned rate
  nodes text[][] := array[
    ['plant', 'Crushing plant', 'CRP', '', '1', '', '1300'],
    ['circuit', 'Primary crushing', 'CRP-CRU', 'CRP', '1', '', '1300'],
    ['plant', 'Concentrator', 'CON', '', '2', '', '1200'],
    ['area', 'Milling', 'CON-MIL', 'CON', '1', '', ''],
    ['area', 'Flotation and dewatering', 'CON-FLD', 'CON', '2', '', ''],
    ['circuit', 'Stockpile reclaim', 'CON-MIL-RCL', 'CON-MIL', '1', '', '1200'],
    ['group', 'Reclaim feeders', 'CON-MIL-RCL-RF', 'CON-MIL-RCL', '1', '2', ''],
    ['circuit', 'Grinding', 'CON-MIL-GRD', 'CON-MIL', '2', '', '1200'],
    ['group', 'Cyclone feed pumps', 'CON-MIL-GRD-CFP', 'CON-MIL-GRD', '1', '1', ''],
    ['circuit', 'Flotation', 'CON-FLD-FLT', 'CON-FLD', '1', '', '1200'],
    ['group', 'Rougher cells', 'CON-FLD-FLT-RC', 'CON-FLD-FLT', '1', '3', ''],
    ['group', 'Concentrate pumps', 'CON-FLD-FLT-CP', 'CON-FLD-FLT', '2', '1', ''],
    ['circuit', 'Concentrate thickening and filtration', 'CON-FLD-CTF', 'CON-FLD', '2', '', '60'],
    ['group', 'Concentrate filters', 'CON-FLD-CTF-FP', 'CON-FLD-CTF', '1', '1', ''],
    ['circuit', 'Tailings', 'CON-FLD-TLS', 'CON-FLD', '3', '', '1140'],
    ['group', 'Tailings pumps', 'CON-FLD-TLS-TP', 'CON-FLD-TLS', '1', '1', '']];
  -- unit, model, functional location
  eqs text[][] := array[
    ['CR01', 'Gyratory crusher', 'CRP-CRU-CR01'], ['CV01', 'Conveyor', 'CRP-CRU-CV01'],
    ['RF01', 'Apron feeder', 'CON-MIL-RCL-RF-RF01'], ['RF02', 'Apron feeder', 'CON-MIL-RCL-RF-RF02'], ['RF03', 'Apron feeder', 'CON-MIL-RCL-RF-RF03'],
    ['CV02', 'Conveyor', 'CON-MIL-RCL-CV02'], ['SAG01', 'SAG mill', 'CON-MIL-GRD-SAG01'], ['BM01', 'Ball mill', 'CON-MIL-GRD-BM01'],
    ['PP01', 'Slurry pump', 'CON-MIL-GRD-CFP-PP01'], ['PP02', 'Slurry pump', 'CON-MIL-GRD-CFP-PP02'],
    ['FC01', 'Flotation cell', 'CON-FLD-FLT-RC-FC01'], ['FC02', 'Flotation cell', 'CON-FLD-FLT-RC-FC02'],
    ['FC03', 'Flotation cell', 'CON-FLD-FLT-RC-FC03'], ['FC04', 'Flotation cell', 'CON-FLD-FLT-RC-FC04'],
    ['RG01', 'Regrind mill', 'CON-FLD-FLT-RG01'], ['PP03', 'Slurry pump', 'CON-FLD-FLT-CP-PP03'], ['PP04', 'Slurry pump', 'CON-FLD-FLT-CP-PP04'],
    ['TH01', 'Thickener', 'CON-FLD-CTF-TH01'], ['FP01', 'Filter press', 'CON-FLD-CTF-FP-FP01'], ['FP02', 'Filter press', 'CON-FLD-CTF-FP-FP02'],
    ['TH02', 'Thickener', 'CON-FLD-TLS-TH02'], ['PP05', 'Slurry pump', 'CON-FLD-TLS-TP-PP05'], ['PP06', 'Slurry pump', 'CON-FLD-TLS-TP-PP06']];
begin
  select tenant_id into v_tenant from sites where id = p_site and name like '%(synthetic)%';
  if v_tenant is null then raise exception 'The demo plant only goes on a synthetic demo site.' using errcode = 'insufficient_privilege'; end if;
  if exists (select 1 from plant_nodes where site_id = p_site) then return 0; end if;

  for i in 1 .. array_length(nodes, 1) loop
    v_parent := null;
    if nodes[i][4] <> '' then select id into v_parent from plant_nodes where site_id = p_site and functional_location = nodes[i][4]; end if;
    insert into plant_nodes (id, tenant_id, site_id, kind, name, parent_id, sort, needed, functional_location, planned_rate_tph)
    values (gen_random_uuid(), v_tenant, p_site, nodes[i][1], nodes[i][2], v_parent, nodes[i][5]::int,
            nullif(nodes[i][6], '')::int, nodes[i][3], nullif(nodes[i][7], '')::numeric);
    n := n + 1;
  end loop;

  insert into fleets (tenant_id, site_id, name) values (v_tenant, p_site, 'Concentrator') on conflict (site_id, name) do nothing;
  select id into v_fleet from fleets where site_id = p_site and name = 'Concentrator';
  for i in 1 .. array_length(eqs, 1) loop
    insert into assets (tenant_id, site_id, unit_number, asset_class, serial, external_asset_id, functional_location, source_system)
    values (v_tenant, p_site, eqs[i][1], 'fixed_plant', 'PL' || lpad((10000 + i * 137)::text, 5, '0'), eqs[i][3], eqs[i][3], 'demo')
    on conflict (site_id, unit_number) do nothing
    returning id into v_id;
    if v_id is not null then
      insert into asset_attributes (tenant_id, site_id, asset_id, fleet_id, model, effective_from)
      values (v_tenant, p_site, v_id, v_fleet, eqs[i][2], now() - interval '1 year');
      n := n + 1;
    end if;
    v_id := null;
  end loop;
  return n;
end $$;

revoke execute on function demo_plant from public, anon, authenticated;

select demo_plant(id) from sites where name like '%(synthetic)%';
notify pgrst, 'reload schema';
