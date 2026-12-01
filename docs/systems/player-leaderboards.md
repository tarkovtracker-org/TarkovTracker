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
or on a schedule that fits the host's I/O budget. The publisher uploads immutable
pages before replacing the short-lived manifest. Keep old pages available until
their manifests have expired. Store any SQLite backup in private storage.

The pilot publishes up to 1,000 entries per board, 100 per page. Ratio boards
require 50 raids. K/D also requires at least one death. Equal values are ordered
by player ID. Coverage counts profiles whose upstream data has been saved.

```sh
python3 -B -m unittest discover -s services/leaderboard -v
```
