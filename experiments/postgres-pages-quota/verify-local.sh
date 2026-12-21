#!/usr/bin/env bash
# Local only. The temporary PostgreSQL server accepts no TCP connections.
cd -- "$(dirname -- "$0")"
set -eu
bindir=/usr/lib/postgresql/16/bin
tmp=$(mktemp -d /tmp/tt-pages-quota.XXXXXXXX)
cleanup() {
  "$bindir/pg_ctl" -D "$tmp/data" -m fast stop >/dev/null 2>&1 || true
  case "$tmp" in
    /tmp/tt-pages-quota.????????) rm -rf -- "$tmp" ;;
  esac
}
trap cleanup EXIT
"$bindir/initdb" -D "$tmp/data" -A trust --no-locale >/dev/null
"$bindir/pg_ctl" -D "$tmp/data" -l "$tmp/server.log" -o "-h '' -k $tmp" -w start >/dev/null
export PGHOST="$tmp"
export PGDATABASE=postgres
psql -X -v ON_ERROR_STOP=1 -f quota.sql -f verify.sql
psql -X -v ON_ERROR_STOP=1 -c 'CREATE UNLOGGED TABLE pages_quota_lab.bench_outcomes (allowed boolean, remaining integer, reset_at timestamptz)'
"$bindir/pgbench" -n -c 10 -j 5 -t 50 -f hot.pgbench.sql
psql -X -v ON_ERROR_STOP=1 -f hot-verify.sql
