#!/usr/bin/env bash
set -euo pipefail
umask 077
database=pilot.sqlite
source_dir=$(dirname -- "${BASH_SOURCE[0]}")
endpoint=${LEADERBOARD_R2_ENDPOINT:?Set the R2 account endpoint}
rankings_bucket=${LEADERBOARD_RANKINGS_BUCKET:?Set the rankings bucket}
backup_bucket=${LEADERBOARD_BACKUP_BUCKET:?Set the private backup bucket}
credential_expiry=${LEADERBOARD_CREDENTIALS_EXPIRE_AT:?Set the credential expiry as Unix seconds}
[[ $credential_expiry =~ ^[1-9][0-9]{0,11}$ ]]
leaderboard() {
  python3 -B "$source_dir/leaderboard.py" --db "$database" "$@"
}
host_ready() {
  local result
  if leaderboard check-host; then
    return 0
  else
    result=$?
  fi
  if [[ $result -eq 75 ]]; then
    return 1
  fi
  exit "$result"
}
credentials_ready() {
  if [[ $(date -u +%s) -ge $credential_expiry ]]; then
    echo 'event=cycle_deferred reason=credentials_expired'
    return 1
  fi
}
exec 9>sync.lock
if ! flock -n 9; then
  echo 'event=cycle_deferred reason=lock_busy'
  exit 0
fi
credentials_ready || exit 0
echo 'event=cycle_started'
host_ready || exit 0
cycle_date=$(date -u +%F)
upstream_ready=true
if [[ ! -f index-day || $(<index-day) != "$cycle_date" ]]; then
  if leaderboard indexes; then
    printf '%s\n' "$cycle_date" > index-day
  elif [[ $? -eq 75 ]]; then
    upstream_ready=false
  else
    echo 'event=index_failed' >&2
    exit 1
  fi
fi
if "$upstream_ready"; then
  if leaderboard backfill --guard-host; then
    :
  elif [[ $? -ne 75 ]]; then
    echo 'event=backfill_failed' >&2
    exit 1
  fi
fi
read_epoch() {
  if [[ -f $1 && $(<"$1") =~ ^[1-9][0-9]{0,11}$ ]]; then
    cat -- "$1"
  else
    printf '0\n'
  fi
}
write_epoch() {
  date -u +%s > "$1.tmp"
  mv -f -- "$1.tmp" "$1"
}
now=$(date -u +%s)
last_publish=$(read_epoch publish-time)
publish_interval=43200
# Pending attempts have their own start time. A legacy empty marker uses the old
# publish-time value. A completion recorded before interruption takes precedence.
if [[ -f publish-pending ]]; then
  last_attempt=$(read_epoch publish-pending)
  if (( last_attempt == 0 || last_attempt > last_publish )); then
    publish_interval=3600
    if (( last_attempt > 0 )); then last_publish=$last_attempt; fi
  fi
fi
cycle_status=0
if (( now - last_publish >= publish_interval )); then
  host_ready || exit 0
  credentials_ready || exit 0
  write_epoch publish-pending
  prune_args=()
  if [[ ${LEADERBOARD_PRUNE_REMOTE:-0} == 1 ]]; then prune_args+=(--prune-remote); fi
  if leaderboard publish --output snapshot --r2-endpoint "$endpoint" --r2-bucket "$rankings_bucket" "${prune_args[@]}"; then
    write_epoch publish-time
    rm -f publish-pending
    echo 'event=publish_checked'
  else
    cycle_status=$?
    echo "event=publish_failed status=$cycle_status" >&2
  fi
fi
if [[ ! -f backup-day || $(<backup-day) != "$cycle_date" ]]; then
  host_ready || exit "$cycle_status"
  credentials_ready || exit "$cycle_status"
  python3 -B - "$database" <<'PY'
from contextlib import closing
import sqlite3
import sys

with closing(sqlite3.connect(sys.argv[1])) as source:
    with closing(sqlite3.connect("scheduled-backup.sqlite")) as backup:
        source.backup(backup)
        if backup.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise RuntimeError("Leaderboard backup failed SQLite quick_check")
PY
  credentials_ready || exit "$cycle_status"
  aws --endpoint-url "$endpoint" s3 cp scheduled-backup.sqlite \
    "s3://$backup_bucket/scheduled/$cycle_date.sqlite" --only-show-errors
  printf '%s\n' "$cycle_date" > backup-day
  echo 'event=backup_uploaded'
fi
if (( cycle_status != 0 )); then
  exit "$cycle_status"
fi
echo 'event=cycle_complete'
