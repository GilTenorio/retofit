#!/usr/bin/env bash
# Recrea una base local, aplica stubs de Supabase, migraciones y semillas, y corre las pruebas SQL.
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
PSQL="psql -X -q -t -v ON_ERROR_STOP=1 -h ${PGHOST:-/tmp/pg} -p ${PGPORT:-5544} -U ${PGUSER:-postgres}"
$PSQL -d postgres -c "drop database if exists retofit_test" -c "create database retofit_test"
$PSQL -d retofit_test -f "$DIR/local/supabase_stubs.sql"
for f in "$DIR"/migrations/*.sql; do
  echo "→ $(basename "$f")"
  $PSQL -d retofit_test -f "$f"
done
if [[ -f "$DIR/seed.sql" ]]; then
  echo "→ seed.sql"
  $PSQL -d retofit_test -f "$DIR/seed.sql"
fi
for f in "$DIR"/tests/*.test.sql; do
  echo "→ test $(basename "$f")"
  $PSQL -d retofit_test -f "$f"
done
echo "OK"
