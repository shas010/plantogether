#!/bin/sh
# Applies the migrations to a scratch database and runs the permission tests.
# Needs a local Postgres and a superuser connection (PGHOST/PGUSER/...).
set -e
cd "$(dirname "$0")/.."
psql -q -d postgres -c 'drop database if exists pt_test' -c 'create database pt_test' -c 'drop role if exists anon' -c 'drop role if exists authenticated'
psql -q -v ON_ERROR_STOP=1 -d pt_test -f tests/supabase_stub.sql -f supabase/migrations/001_schema.sql -f supabase/migrations/002_security.sql -f supabase/migrations/003_functions.sql
psql -q -d pt_test -f tests/rls.sql
