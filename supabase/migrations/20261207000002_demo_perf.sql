-- Demo speed. The simulator and the backfill add many rows at once; until Postgres has fresh statistics it can pick
-- slow plans for the site load. Refresh them, and keep the 30 s limit for signed-in users (migration 41; safe to repeat).

alter role authenticated set statement_timeout = '30s';
analyze down_flags;
analyze flag_stage_intervals;
analyze flag_location_intervals;
analyze flag_etas;
analyze flag_work_orders;
analyze smu_readings;
analyze assets;
analyze asset_attributes;
notify pgrst, 'reload config';
