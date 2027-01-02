# Player leaderboards

## Page behavior

The board selection lives in the URL (`?mode=&side=&stat=&order=&freshness=&page=&q=`), so a
link reproduces the exact board, page, and search a reader shared, and browser
back and forward move between boards. `app/features/leaderboards/boards.ts`
reads which scopes, metrics, and orders the manifest actually publishes: a link
naming a board the current snapshot dropped falls back to the closest published
board where available. A PMC or Scav scope with zero published pages shows
an empty state. The combined PMC + Scav scope remains disabled until the
manifest lists at least one page for one of its metrics.

The page downloads one ranking page and swaps in skeleton rows, never a collapsed
layout. Ranks after the top 1,000 come from the [full rankings](#full-rankings). After a
300 ms pause in typing, player search loads the board's JSON pages and looks the
player up in the full rankings. It matches any part of a nickname within the top
1,000, and an exact player ID or the start of a nickname across every loaded
profile, ignoring case. It resolves at most 20 players from the full rankings and
keeps the rank for the selected order. When no match
has a rank on the selected board, the empty state names the first one. Snapshot pages are
immutable, so `app/pages/leaderboards.vue` caches them per manifest version and
only the current request is in flight. The signed-in player's own row is
highlighted, and **Find my rank** searches the board for their linked Tarkov ID.

The production Cloudflare Pages build uses the feed configured in
`app/utils/runtimeConfig.ts`. For preview or local builds, set
`NUXT_PUBLIC_LEADERBOARD_BASE_URL` at build time to opt in to a feed. This also
shows the Leaderboards link under Resources and allows the browser to connect to
the data origin. Configure R2 CORS for the site origins that serve the
leaderboard. Profiles link to the corresponding player page on Tarkov.dev.

## Profile freshness

The picker defaults to profiles updated in the last 30 days when the feed
publishes recent boards. Other ranges cover 90, 180, and 365 days. Only profiles
whose cached source has updated in the last year are eligible for public rankings
and player search. Older profiles remain privately stored. This filters the cached source profile timestamp, not the
last time a player played; ranked stats remain cumulative. Each range is
filtered before ranking and pagination. Old feeds hide the picker.

Range boards use `fresh/{30d|3mo|6mo}/` before the existing board path.
The base path serves the last year. The optional `maxProfileAgeDays: 365` manifest
field distinguishes it from legacy all-profile feeds. Older clients continue to use
the base path.
Profiles must still be present in the source timestamp index. Missing profiles
and unusually large counters do not prove a ban. The publisher excludes a scope
if kills or PMC kills exceed 1,000 per raid; Total requires both contributing
scopes to pass. The filter does not delete cached profiles or stats.

## Twitch links

Curated Twitch links appear beside the player name wherever the player ranks.
The leaderboard reads `twitch-channels.json` from the same public R2 bucket as
`manifest.json`. Use the Tarkov player ID as the key and the Twitch channel name
as the value. This keeps links attached to the player across game modes and
nickname changes.

Cloudflare R2 is the sole source for these links. In production, the
`tarkovtracker-leaderboard` bucket serves the public object at
[live Twitch mapping](https://leaderboards-data.tarkovtracker.org/twitch-channels.json).
To change it, download the current object, edit it, and upload the replacement
at the bucket root as `twitch-channels.json`. Each upload replaces the entire
mapping. Remove a key to remove one link, or upload `{}` to clear all links.
If the object is missing, unreachable, or invalid, rankings still render
without Twitch links.

Upload through the Cloudflare R2 dashboard or use the same scoped S3 credentials as
the snapshot publisher. To use the command below, save the JSON as `twitch-channels.json`
in your current directory. Set a short cache lifetime so edits reach visitors quickly.
Visitors pick up changes when they reopen or reload the leaderboard after the cache
expires. These updates require no app build, PR, or snapshot publication.

```sh
aws --endpoint-url "$LEADERBOARD_R2_ENDPOINT" s3 cp twitch-channels.json \
  "s3://$LEADERBOARD_RANKINGS_BUCKET/twitch-channels.json" \
  --content-type application/json --cache-control 'public, max-age=60'
```

## Sync and publish

Run the service with Python 3.11 or later. The SQLite file and output directory must
be persistent and writable by the service. Keep one job active at a time. A bounded
Seasonal pilot can run with these commands:

```sh
python3 services/leaderboard/leaderboard.py --db ./leaderboard.sqlite indexes --mode seasonal
python3 services/leaderboard/leaderboard.py --db ./leaderboard.sqlite pull --mode seasonal --limit 5 --rate 1
python3 services/leaderboard/leaderboard.py --db ./leaderboard.sqlite publish --output ./leaderboard-public
```

Omit `--mode` to process all three modes. Check the indexes once a day. A pull selects
the newest outstanding profile versions first. It keeps previous stats when the
profile has yet to catch up to the index and skips versions already saved.
Profiles removed from the timestamp index drop out of the current rankings and
coverage, with their saved stats available if the profile reappears.

## Staging backfill

Keep `sync-cycle.sh`, `leaderboard.py`, and `full_rankings.py` together and run the script from the
persistent service directory containing `pilot.sqlite`. Supply the AWS CLI environment and
`LEADERBOARD_R2_ENDPOINT`, `LEADERBOARD_RANKINGS_BUCKET`,
`LEADERBOARD_BACKUP_BUCKET`, and `LEADERBOARD_CREDENTIALS_EXPIRE_AT` in the
service environment. Set the expiry in Unix seconds.

Use this systemd timer schedule for the staging service:

```ini
[Timer]
OnCalendar=*-*-* *:00/15:00
RandomizedDelaySec=1min
Persistent=true
```

The cycle takes one lock and checks the upstream indexes once a day. Only profiles indexed within the last 365 days are eligible for backfill; older cached profiles and index entries remain stored. Explicit manual pulls are unrestricted. Each backfill
attempts up to 600 cached profiles in batches of at most 200, at two profile
requests per second across all modes. Each mode gets a pass, then unused
attempts roll over to PvP first. The host must have at least 30 GiB free and
five-minute full I/O pressure below 20 percent before each batch and before
publishing or backing up.

An upstream HTTP 429 or 503 pauses all index and profile requests using a
deadline stored in SQLite. The importer honors the delay or HTTP date in
`Retry-After`, with a 15-minute fallback when the header is missing or invalid.
The commands return 75 while upstream work is deferred. Other unexpected HTTP
errors fail the job. After a successful publication, wait at least twelve hours from
completion to limit R2 writes, because each changed snapshot uploads every page. A failed or
interrupted publication retries one hour after it started; `publish-pending` stores the attempt
time, and `publish-time` stores the last successful completion. Both timestamps are atomically
replaced. A failed publication still allows the daily private backup and leaves the cycle failed
in systemd.

Check the timer and follow import counts, deferrals, rate limits, publication,
and failures in the journal:

```sh
systemctl --user list-timers tarkovtracker-leaderboard-staging.timer
journalctl --user -u tarkovtracker-leaderboard-staging.service -f
```

`event=profile_pull` includes the mode and counts for attempts, saves, and
deferred profiles, and `near_index` counts accepted profiles whose source timestamp trails the index within the tolerance. `event=upstream_cooldown` includes the HTTP status and retry
deadline as Unix seconds. `event=host_deferred` records the disk and I/O readings.

## Snapshot storage

For R2 publishing, install the AWS CLI and supply scoped credentials through the
runtime environment. Pass the S3-compatible account endpoint with `--r2-endpoint`
and the public snapshots bucket with `--r2-bucket`. The scheduled collector checks
for a changed snapshot every 12 hours after a successful publication. The publisher uploads each
snapshot's immutable pages in one recursive transfer before replacing the
short-lived manifest. On a shared host, set the AWS CLI S3
`max_concurrent_requests` to bound simultaneous uploads. The publisher
keeps the JSON pages of the current and previous successful snapshots on the local
disk, and removes local packs after their upload. Older public
pages and packs stay in R2 unless remote pruning is enabled; it then removes them
together after the new manifest is committed. Retrying a missing page reloads the
manifest. Store any SQLite backup in private storage.

JSON pages hold up to 1,000 entries per board, 100 per page. Keep the web
manifest's ten-page limit synchronized with the publisher. Lower ranks are in the
[full rankings](#full-rankings). Descending boards
start with the highest eligible values. Ascending boards start with the lowest
eligible values and use an `/asc` suffix in the manifest and page paths. Ranks
start at 1 for each order. Ties are ordered by player ID on descending boards and
in reverse on ascending ones, so each ascending board is an exact reversal. The page exposes the
new order and K/D options when the manifest includes their boards.

K/D divides all kills by deaths. PMC K/D divides PMC kills by the same deaths.
Both are available for PMC raids, Scav raids, and the combined Total scope. Total
sums the raw counters across both sides before calculating K/D. Ratio boards
require 50 raids in the selected scope. K/D also requires at least one death.
New imports use the KIA counter when available. Previously saved stats keep
their stored death counts until the next profile update. Coverage counts profiles
whose upstream data has been saved.

### Full rankings

`full_rankings.py` packs every eligible profile into files under
`full/{version}/`, one per board and freshness range, plus two player indexes per
mode (by ID and by lowercase nickname). One object per 100 rows would need
millions of R2 writes per publish; packs need one object per board plus the parts
of large multipart uploads.

Each pack holds gzip blocks of 1,000 rows, then a gzip index with the first sort
key and byte offset of every block. The manifest's optional `full` section lists
the block size, the value columns, and each pack's row count and index offset.
`fullRankings.ts` reads the index and only the blocks it needs with single-range
requests. The reader requires HTTP 206 and bounds response sizes before decompression. Browsers treat those as CORS-safelisted, so the bucket needs no extra
allowed header. Ascending boards read the same pack backwards. The version fingerprint includes each profile’s membership in freshness windows, so entries aging out below the top pages still trigger a new snapshot. Older clients
ignore `full`, and the page keeps its JSON-page behavior when it is absent.

The publisher reads the current manifest directly from R2 before recording a
new attempt. If it was interrupted after committing the remote manifest, this
read protects the just-published version even when the local marker is stale.
The retention ledger is written durably before upload and keeps the current and
previous successful versions. A manifest read error other than a missing key
stops publication.

Remote pruning is opt-in. After approval, set `LEADERBOARD_PRUNE_REMOTE=1` in
the collector, or pass `--prune-remote` to a manual publication. With scoped
delete access, the publisher removes only recorded `full/<version>/` and
`snapshots/<version>/` prefixes with exact 24-character lowercase hex versions.
Cleanup follows manifest commit, logs `event=full_prune_failed` on error, and
retries on the next check. An open tab whose snapshot was removed can retry
against the current manifest.

Unrecorded legacy JSON needs separate approval. First inventory only
`snapshots/<24-hex>/` using read-only access and record object counts and bytes.
Verify the current and previous successful versions against the authoritative
manifest and successful publication records. Exclude both and any versions
with uncertain status. Obtain approval for the exact remaining prefixes, then
recheck the manifest and protected versions with publication paused before any
deletion. Keep the inventory and compare it with the post-cleanup listing.
Keep the manifest and private backup paths outside the cleanup scope.

```sh
python3 -B -m unittest discover -s services/leaderboard -v
```

## Files

- `services/leaderboard/leaderboard.py` imports cached profiles and publishes snapshots.
- `services/leaderboard/full_rankings.py` packs every ranked profile and the player lookup indexes.
- `services/leaderboard/sync-cycle.sh` coordinates the scheduled import, publication, and backup.
- `services/leaderboard/test_leaderboard.py` covers backfill budgeting, upstream cooldown, index reconciliation, profile freshness, and publication failure.
- `app/pages/leaderboards.vue` and `app/features/leaderboards/` render the board and validate the manifest.
- `app/features/leaderboards/fullRankings.ts` reads deep pages and player lookups from the packs.
- `app/features/leaderboards/boards.ts` resolves which scopes, metrics, and orders the manifest publishes.
- `app/features/leaderboards/LeaderboardTable.vue` renders ranks, the raid count, the ranked value, and the sync date, including the loading, empty, and failure rows.
- `nuxt.config.ts` and `app/server/utils/serveProfileShell.ts` configure the snapshot origin for browser requests.

## Invariants

- An index replacement and its ETag commit together. Only currently indexed profiles contribute to coverage and rankings.
- A profile up to two seconds behind the timestamp index may be accepted to account for observed upstream timestamp skew. The actual source timestamp is preserved, and the checked index version is stored separately; a newer index version triggers another fetch. A profile older than the already stored source version, or an unchanged source version behind a new index version, is rejected.
- Every referenced page must exist before its manifest is published. The current and previous snapshots, pages and packs alike, remain readable after publication; older ones last until remote pruning removes them.
- The public page reads published snapshots and uses the configured CDN origin from both app entry shells.
