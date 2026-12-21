#!/usr/bin/env bash
# Rejoue toutes les migrations + les tests sur un PostgreSQL local (avec PostGIS).
# Usage : PGHOST=/tmp PGPORT=5433 PGUSER=postgres ./supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
P="psql -v ON_ERROR_STOP=1 -q -t"
$P -d postgres -c "drop database if exists yiri_test" -c "create database yiri_test" > /dev/null
$P -d yiri_test -f tests/00_supabase_stub.sql > /dev/null
$P -d yiri_test -f migrations/0001_schema_v1.sql 2> /dev/null
$P -d yiri_test -f seed.sql > /dev/null
for m in migrations/0*.sql; do
  [ "$m" = "migrations/0001_schema_v1.sql" ] && continue
  $P -d yiri_test -f "$m" > /dev/null
done
for t in tests/0[1-9]_*.sql; do
  $P -d yiri_test -f "$t" 2>&1 | grep -oE "(OK|FAIL): .*|Tous les tests.*|ERROR: .*|ERREUR.*"
done
