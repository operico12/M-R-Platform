#!/usr/bin/env bash
# Apply every migration to a scratch database and run the schema smoke test.
# Needs a running Postgres; set PGHOST/PGPORT/PGUSER as usual.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=${MR_TEST_DB:-mr_test}
psql -v ON_ERROR_STOP=1 -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/auth_stub.sql
for f in migrations/*.sql; do psql -v ON_ERROR_STOP=1 -q -d "$DB" -f "$f"; done
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/schema_smoke.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/app_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/improve_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/projects_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/work_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/alerts_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/audit_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/approvals_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/inspections_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/analyses_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/views_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/components_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/condition_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/rcm_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/spares_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/plant_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/plant2_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/multisite_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/import_source_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/public_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/access_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/people_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/security_audit.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/assist_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/assist_questions_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/standby_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/wait_tags_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/admin_test_mode_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/shop_lines_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/admin_full_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/unit_screen_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/lifecycle_api.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/demo_sim.sql
