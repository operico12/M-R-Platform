-- Which migrations has this database got? Paste into the Supabase SQL editor and run. One row per migration file, in order;
-- applied = false means that file's marker object is missing, so run that file (and any after it that show false).
-- Markers are one table, column or function each file creates; a file with no marker shows 'check by hand'.

select 1 as n, '20261026000001_core_schema.sql' as migration, to_regclass('public.tenants') is not null as applied, 'table tenants' as marker
union all
select 2, '20261028000001_app_api.sql', to_regclass('public.site_invites') is not null, 'table site_invites'
union all
select 3 as n, '20261028000002_tenants_rls.sql' as migration, exists(select 1 from pg_policies where policyname='tenants_read' and tablename='tenants') as applied, 'policy tenants_read' as marker
union all
select 4, '20261029000001_actions_rca.sql', to_regclass('public.improvement_actions') is not null, 'table improvement_actions'
union all
select 5, '20261029000002_projects.sql', to_regclass('public.projects') is not null, 'table projects'
union all
select 6, '20261029000003_work.sql', to_regclass('public.site_settings') is not null, 'table site_settings'
union all
select 7, '20261030000001_alerts.sql', to_regclass('public.alert_answers') is not null, 'table alert_answers'
union all
select 8, '20261030000002_audit_page.sql', exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='app_load_audit'), 'function app_load_audit'
union all
select 9, '20261030000003_approvals.sql', to_regclass('public.change_requests') is not null, 'table change_requests'
union all
select 10, '20261031000001_inspections.sql', to_regclass('public.inspection_forms') is not null, 'table inspection_forms'
union all
select 11, '20261101000001_saved_analyses.sql', to_regclass('public.saved_analyses') is not null, 'table saved_analyses'
union all
select 12, '20261102000001_saved_views.sql', to_regclass('public.saved_views') is not null, 'table saved_views'
union all
select 13, '20261103000001_components.sql', to_regclass('public.components') is not null, 'table components'
union all
select 14, '20261104000001_condition.sql', to_regclass('public.oil_samples') is not null, 'table oil_samples'
union all
select 15, '20261105000001_rcm.sql', to_regclass('public.rcm_modes') is not null, 'table rcm_modes'
union all
select 16 as n, '20261106000001_spares.sql' as migration, exists(select 1 from pg_proc where proname='can_write_setting' and prosrc ilike '%spares%') as applied, 'can_write_setting handles spares' as marker
union all
select 17 as n, '20261107000001_repairable.sql' as migration, exists(select 1 from pg_constraint where conname='saved_analyses_calculator_check' and pg_get_constraintdef(oid) like '%availability_sim%') as applied, 'availability_sim calculator allowed' as marker
union all
select 18 as n, '20261108000001_assist.sql' as migration, exists(select 1 from pg_proc where proname='can_write_setting' and prosrc ilike '%assist%') as applied, 'can_write_setting handles assist' as marker
union all
select 19, '20261109000001_assist_questions.sql', to_regclass('public.assist_questions') is not null, 'table assist_questions'
union all
select 20, '20261110000001_plant.sql', to_regclass('public.plant_nodes') is not null, 'table plant_nodes'
union all
select 21, '20261111000001_plant_part2.sql', to_regclass('public.rounds') is not null, 'table rounds'
union all
select 22, '20261112000001_multi_site.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='sites' and column_name='retire_reason'), 'column sites.retire_reason'
union all
select 23 as n, '20261113000001_import_source.sql' as migration, exists(select 1 from pg_policies where policyname='fleets_write' and tablename='fleets') as applied, 'policy fleets_write' as marker
union all
select 24, '20261114000001_public_api.sql', to_regclass('public.api_keys') is not null, 'table api_keys'
union all
select 25 as n, '20261115000001_security_hardening.sql' as migration, exists(select 1 from pg_policies where policyname='admin_codes_insert' and tablename='codes') as applied, 'policy admin_codes_insert' as marker
union all
select 26, '20261116000001_access.sql', to_regclass('public.access_requests') is not null, 'table access_requests'
union all
select 27, '20261117000001_rls_speed.sql', exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='my_site_ids'), 'function my_site_ids'
union all
select 28, '20261118000001_people.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='site_members' and column_name='job_title'), 'column site_members.job_title'
union all
select 29, '20261119000001_standby.sql', to_regclass('public.standby_flags') is not null, 'table standby_flags'
union all
select 30, '20261120000001_wait_tags.sql', to_regclass('public.wait_tags') is not null, 'table wait_tags'
union all
select 31, '20261121000001_admin_test_mode.sql', to_regclass('public.admin_test_roles') is not null, 'table admin_test_roles'
union all
select 32, '20261122000001_shop_lines.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='shop_lines' and column_name='retired_reason'), 'column shop_lines.retired_reason'
union all
select 33, '20261123000001_admin_full_control.sql', exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='admin_full'), 'function admin_full'
union all
select 34, '20261124000001_unit_screen.sql', to_regclass('public.unit_notes') is not null, 'table unit_notes'
union all
select 35, '20261202000001_lifecycle.sql', exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='app_set_lifecycle'), 'function app_set_lifecycle'
union all
select 36 as n, '20261203000001_assignment_times.sql' as migration, exists(select 1 from pg_proc where proname='flag_assignment_guard' and prosrc like '%coalesce(new.starts_at, now())%') as applied, 'assignment guard keeps the chosen start' as marker
union all
select 37, '20261204000001_places.sql', exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='app_save_places'), 'function app_save_places'
union all
select 38, '20261205000001_demo_sim.sql', exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='demo_tick'), 'function demo_tick'
union all
select 39, '20261205000002_demo_backfill.sql', exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='demo_backfill'), 'function demo_backfill'
union all
select 40, '20261205000003_demo_touch.sql', exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='demo_touch'), 'function demo_touch'
union all
select 41, '20261206000001_statement_timeout.sql', exists(select 1 from pg_db_role_setting r join pg_roles o on o.oid = r.setrole where o.rolname = 'authenticated' and r.setconfig::text like '%statement_timeout%'), 'authenticated statement_timeout'
union all
select 42, '20261207000001_demo_plant.sql', exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='demo_plant'), 'function demo_plant'
union all
select 43, '20261207000002_demo_perf.sql', exists(select 1 from pg_db_role_setting r join pg_roles o on o.oid = r.setrole where o.rolname = 'authenticated' and r.setconfig::text like '%statement_timeout%') and exists(select 1 from pg_stat_user_tables where relname = 'down_flags' and last_analyze is not null), 'statements analysed'
union all
select 44, '20261208000001_major_components.sql', to_regclass('public.major_components') is not null, 'table major_components'
union all
select 45, '20261209000001_demo_new_systems.sql', exists(select 1 from information_schema.columns where table_name = 'demo_sim_state' and column_name = 'downs_max'), 'demo_sim_state.downs_max'
union all
select 46, '20261209000002_demo_analyze.sql', pg_get_functiondef('public.demo_tick(uuid, interval)'::regprocedure) like '%analyze down_flags%', 'demo_tick analyses after a big run'
order by 1;
