# Player leaderboards

The Nuxt page reads a small public snapshot manifest and only downloads the selected
ranking page. Set `NUXT_PUBLIC_LEADERBOARD_BASE_URL` at build time to show the link
under Resources and allow connections to the snapshot origin. Configure CORS on the
R2 bucket for the site origins that serve the leaderboard. Profiles link to the
corresponding player page on Tarkov.dev.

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
coverage, with their saved stats available if the profile reappears. On an
upstream HTTP error other than a missing profile, the pull exits and reports
`Retry-After` if present. Schedule the next attempt accordingly.

For R2 publishing, install the AWS CLI and supply scoped credentials through the
runtime environment. Pass the S3-compatible account endpoint with `--r2-endpoint`
and the public snapshots bucket with `--r2-bucket`. Publish after each bounded batch
or on a schedule that fits the host's I/O budget. The publisher uploads each
snapshot's immutable pages in one recursive transfer before replacing the
short-lived manifest. On a shared host, set the AWS CLI S3
`max_concurrent_requests` to bound simultaneous uploads. Retain superseded
snapshot pages for the one-year immutable cache lifetime so an open tab can still
request a page from its original version. Store any SQLite backup in private storage.

The pilot publishes up to 1,000 entries per board, 100 per page. Ratio boards
require 50 raids. K/D also requires at least one death. Equal values are ordered
by player ID. Coverage counts profiles whose upstream data has been saved.

```sh
python3 -B -m unittest discover -s services/leaderboard -v
```

## Files

- `services/leaderboard/leaderboard.py` imports cached profiles and publishes snapshots.
- `services/leaderboard/test_leaderboard.py` covers index reconciliation, profile freshness, and publication failure.
- `app/pages/leaderboards.vue` and `app/features/leaderboards/` render the board and validate the manifest.
- `nuxt.config.ts` and `app/server/utils/serveProfileShell.ts` configure the snapshot origin for browser requests.

## Invariants

- An index replacement and its ETag commit together. Only currently indexed profiles contribute to coverage and rankings.
- An older cached profile never advances the stored version.
- Every referenced page must exist before its manifest is published. Earlier snapshot paths remain readable after publication.
- The public page reads published snapshots and uses the configured CDN origin from both app entry shells.
