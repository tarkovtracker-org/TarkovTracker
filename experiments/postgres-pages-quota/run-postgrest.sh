#!/usr/bin/env bash
set -euo pipefail

here="$(cd -- "$(dirname -- "$0")" && pwd)"
repo="$(cd -- "$here/../.." && pwd)"
name="pages-quota-lab-$(date +%s)-$$"
db="$name-db"
rest="$name-rest"
cleanup() {
  docker rm -f -v "$rest" "$db" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
}
trap cleanup EXIT
docker network create "$name" >/dev/null
docker run --pull never -d --name "$db" --network "$name" --network-alias pages-db \
  -e POSTGRES_PASSWORD=pages-quota-lab-only postgres:16 >/dev/null

ready=0
for ((i=0; i<60; i++)); do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres -q; then ready=1; break; fi
  sleep 1
done
[[ "$ready" == 1 ]] || { echo "Postgres startup failed" >&2; exit 1; }
docker exec -i "$db" psql -X -v ON_ERROR_STOP=1 -U postgres < "$here/quota.sql"
docker exec -i "$db" psql -X -v ON_ERROR_STOP=1 -U postgres < "$here/postgrest-fixture.sql"

fixture_secret="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
docker run --pull never -d --name "$rest" --network "$name" -p 127.0.0.1::3000 \
  -e PGRST_DB_URI=postgres://authenticator:pages-quota-lab-only@pages-db:5432/postgres \
  -e PGRST_DB_SCHEMAS=pages_quota_lab -e PGRST_DB_ANON_ROLE=pages_lab_anon \
  -e "PGRST_JWT_SECRET=$fixture_secret" postgrest/postgrest:v16.5 >/dev/null
base="http://$(docker port "$rest" 3000/tcp)"
ready=0
for ((i=0; i<60; i++)); do
  if curl -fsS "$base/" >/dev/null 2>&1; then ready=1; break; fi
  sleep 1
done
[[ "$ready" == 1 ]] || { echo "PostgREST startup failed" >&2; exit 1; }
cd -- "$repo"
PAGES_LAB_ORIGIN="$base" PAGES_LAB_FIXTURE_SECRET="$fixture_secret" node "$here/real-postgrest.mjs"
