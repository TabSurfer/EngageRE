#!/usr/bin/env bash
# Applies the migrations to a scratch Postgres database and runs the rule and security tests.
# Usage: PGHOST=... PGPORT=... PGUSER=postgres ./run_tests.sh
set -euo pipefail
cd "$(dirname "$0")"
P="psql -v ON_ERROR_STOP=1 -q"
$P -d postgres -c "drop database if exists engagere_test" -c "create database engagere_test"
for f in tests/stub_supabase.sql migrations/*.sql seed.sql tests/rules.sql tests/counties.sql tests/opportunity_flow.sql tests/security.sql tests/accounting.sql tests/payments.sql; do
  echo "== $f"
  out=$($P -d engagere_test -f "$f" 2>&1) || { echo "$out"; echo "FAILED: $f"; exit 1; }
  echo "$out" | grep -E "ok$" || true
done
echo "all tests passed"
