"""Read the Tarkov.dev profile cache and publish TarkovTracker ranking snapshots."""

import argparse
from contextlib import closing
from email.utils import parsedate_to_datetime
import gzip
from hashlib import sha256
from http import HTTPStatus
from itertools import product
import json
from math import ceil
import os
from pathlib import Path
from shutil import disk_usage, rmtree
import sqlite3
import subprocess
from tempfile import TemporaryDirectory
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from full_rankings import write_full_rankings


ORIGIN = "https://players.tarkov.dev"
USER_AGENT = "TarkovTracker/1.0 (+https://tarkovtracker.org)"
MODES = {"pvp": "profile", "pve": "pve", "seasonal": "pvp-season"}
SIDES = {"pmc": ("pmcStats", "Pmc"), "scav": ("scavStats", "Scav")}
METRICS = {
    "kd": "kd",
    "pmc_kd": "CASE WHEN raids >= 50 AND deaths > 0 THEN CAST(pmc_kills AS REAL) / deaths END",
    "raids": "raids",
    "kills": "kills",
    "pmc_kills": "pmc_kills",
    "deaths": "deaths",
    "extracts": "extracts",
    "survival": "survival",
    "streak": "streak",
    "xp": "xp",
    "play_time": "play_time",
}
BOARD_METRICS = {
    "pmc": METRICS,
    "scav": METRICS.keys() - {"xp", "play_time"},
    "total": ("kd", "pmc_kd"),
}
# Ascending boards are the exact reverse of descending ones, ties included.
SORT_ORDERS = {"desc": ("DESC", "ASC"), "asc": ("ASC", "DESC")}
IMMUTABLE = "public, max-age=31536000, immutable"
# Full rankings are large, so only the latest few stay available to open tabs.
FULL_VERSIONS = 2
TOP = 1000
PAGE_SIZE = 100
DAY_MS = 86_400_000
MAX_PROFILE_AGE_DAYS = 365
FRESHNESS_DAYS = {"30d": 30, "3mo": 90, "6mo": 180}
# A deliberately generous integrity ceiling, not an anti-cheat decision.
MAX_KILLS_PER_RAID = 1000
MAX_INDEX_BYTES = 160 * 1024 * 1024
MAX_PROFILE_BYTES = 2 * 1024 * 1024
BACKFILL_BATCH = 200
BACKFILL_RATE = 2
INDEX_TIMESTAMP_TOLERANCE_MS = 2000
MAX_PROFILE_AGE_MS = MAX_PROFILE_AGE_DAYS * DAY_MS
RETRY_LATER = 75

SCHEMA = """
CREATE TABLE IF NOT EXISTS indexes (
  path TEXT PRIMARY KEY, etag TEXT
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS upstream_cooldown (
  id INTEGER PRIMARY KEY CHECK (id = 1), retry_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS players (
  mode TEXT NOT NULL, id INTEGER NOT NULL, name TEXT, indexed_at INTEGER,
  source_at INTEGER, etag TEXT, retry_at INTEGER NOT NULL DEFAULT 0,
  checked_index_at INTEGER,
  PRIMARY KEY (mode, id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS stats (
  mode TEXT NOT NULL, id INTEGER NOT NULL, side TEXT NOT NULL,
  raids INTEGER, kills INTEGER, pmc_kills INTEGER, deaths INTEGER,
  extracts INTEGER, streak INTEGER, xp INTEGER, play_time INTEGER,
  kd REAL, survival REAL,
  PRIMARY KEY (mode, id, side)
) WITHOUT ROWID;
"""

PENDING_PROFILE_CONDITION = "indexed_at > coalesce(source_at, 0) AND indexed_at IS NOT checked_index_at"


def initialize_schema(db):
    db.executescript(SCHEMA)
    indexes = {row[1] for row in db.execute("PRAGMA index_list(players)")}
    if "pending_profiles_checked" in indexes and "pending_profiles" not in indexes:
        return
    with db:
        db.execute("BEGIN IMMEDIATE")
        columns = {row[1] for row in db.execute("PRAGMA table_info(players)")}
        if "checked_index_at" not in columns:
            db.execute("ALTER TABLE players ADD COLUMN checked_index_at INTEGER")
        db.execute(
            f"""CREATE INDEX IF NOT EXISTS pending_profiles_checked ON players (
                indexed_at DESC, mode, id, retry_at
            ) WHERE {PENDING_PROFILE_CONDITION}"""
        )
        db.execute("DROP INDEX IF EXISTS pending_profiles")


TOTAL_STATS = """(
    SELECT mode, id, raids, kills, pmc_kills, deaths,
           CASE WHEN raids >= 50 AND deaths > 0 THEN CAST(kills AS REAL) / deaths END AS kd
    FROM (
        SELECT mode, id, sum(raids) AS raids,
               CASE WHEN count(kills) = count(*) THEN sum(kills) END AS kills,
               CASE WHEN count(pmc_kills) = count(*) THEN sum(pmc_kills) END AS pmc_kills,
               CASE WHEN count(deaths) = count(*) THEN sum(deaths) END AS deaths
        FROM stats WHERE mode = :mode GROUP BY mode, id
        HAVING max(coalesce(kills, 0) > raids * :kill_limit
                   OR coalesce(pmc_kills, 0) > raids * :kill_limit) = 0
    )
)"""


def get_json(path, limit, etag=None):
    headers = {"User-Agent": USER_AGENT, "Accept-Encoding": "gzip"}
    if etag:
        headers["If-None-Match"] = etag
    try:
        with urlopen(Request(f"{ORIGIN}/{path}", headers=headers), timeout=30) as response:
            if response.headers.get("Content-Encoding") == "gzip":
                with gzip.GzipFile(fileobj=response) as stream:
                    payload = stream.read(limit + 1)
            else:
                payload = response.read(limit + 1)
            if len(payload) > limit:
                raise ValueError(f"{path} exceeded the response size limit")
            return json.loads(payload), response.headers.get("ETag")
    except HTTPError as error:
        if error.code == HTTPStatus.NOT_MODIFIED:
            return None, etag
        raise


def retry_deadline(header, now):
    header = (header or "").strip()
    if header.isascii() and header.isdecimal():
        try:
            deadline = now + max(1, int(header))
            if deadline < 2**63:
                return deadline
        except ValueError:
            pass
    try:
        value = parsedate_to_datetime(header)
        if value.tzinfo is not None:
            return max(now + 1, ceil(value.timestamp()))
    except (ValueError, OverflowError, OSError):
        pass
    return now + 900


def run_upstream(db, operation):
    row = db.execute("SELECT retry_at FROM upstream_cooldown WHERE id = 1").fetchone()
    if row and row[0] > time.time():
        print(f"event=upstream_deferred retry_at={row[0]}", flush=True)
        return RETRY_LATER
    try:
        operation()
    except HTTPError as error:
        if error.code not in (HTTPStatus.TOO_MANY_REQUESTS, HTTPStatus.SERVICE_UNAVAILABLE):
            raise
        deadline = retry_deadline(error.headers.get("Retry-After"), ceil(time.time()))
        with db:
            db.execute("INSERT OR REPLACE INTO upstream_cooldown VALUES (1, ?)", (deadline,))
        print(f"event=upstream_cooldown status={error.code} retry_at={deadline}", flush=True)
        return RETRY_LATER
    return 0


def host_ready(database):
    free_gib = disk_usage(database.parent).free / 2**30
    try:
        with Path("/proc/pressure/io").open() as pressure:
            full = next(line.split() for line in pressure if line.startswith("full "))
            avg300 = next(value for value in full[1:] if value.startswith("avg300="))
            stalled = float(avg300.removeprefix("avg300="))
    except (OSError, StopIteration, ValueError):
        print(f"event=host_deferred free_gib={free_gib:.1f} io_full_avg300=unavailable", flush=True)
        return False
    ready = free_gib >= 30 and 0 <= stalled < 20
    event = "host_ready" if ready else "host_deferred"
    print(f"event={event} free_gib={free_gib:.1f} io_full_avg300={stalled}", flush=True)
    return ready


def positive_int(value):
    return type(value) is int and 0 < value < 2**53


def indexed_rows(mode, data, field):
    for key, value in data.items():
        if not (key.isascii() and key.isdecimal() and 0 < int(key) < 2**53):
            raise ValueError("Invalid player ID in index")
        if field == "indexed_at" and not positive_int(value):
            raise ValueError("Invalid profile timestamp in index")
        if field == "name" and not isinstance(value, str):
            raise ValueError("Invalid player name in index")
        yield mode, int(key), value


def replace_timestamp_membership(db, mode, rows):
    db.execute(
        """CREATE TEMP TABLE IF NOT EXISTS timestamp_members (
           mode TEXT NOT NULL, id INTEGER PRIMARY KEY, indexed_at INTEGER NOT NULL
        ) WITHOUT ROWID"""
    )
    db.execute("DELETE FROM timestamp_members")
    db.executemany("INSERT INTO timestamp_members VALUES (?, ?, ?)", rows)
    db.execute(
        """INSERT INTO players (mode, id, indexed_at)
           SELECT mode, id, indexed_at FROM timestamp_members WHERE 1
           ON CONFLICT (mode, id) DO UPDATE SET indexed_at = excluded.indexed_at
           WHERE players.indexed_at IS NOT excluded.indexed_at"""
    )
    db.execute(
        """UPDATE players SET indexed_at = NULL, retry_at = 0
           WHERE mode = ? AND indexed_at IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM timestamp_members WHERE timestamp_members.id = players.id)""",
        (mode,),
    )
    db.execute("DELETE FROM timestamp_members")


def sync_index(db, mode, filename, field):
    path = f"{MODES[mode]}/{filename}"
    previous = db.execute("SELECT etag FROM indexes WHERE path = ?", (path,)).fetchone()
    data, etag = get_json(path, MAX_INDEX_BYTES, previous[0] if previous else None)
    if data is None:
        return
    if not isinstance(data, dict):
        raise ValueError(f"Invalid index: {path}")
    with db:
        rows = indexed_rows(mode, data, field)
        if field == "indexed_at":
            replace_timestamp_membership(db, mode, rows)
        else:
            db.executemany(
                """INSERT INTO players (mode, id, name) VALUES (?, ?, ?)
                   ON CONFLICT (mode, id) DO UPDATE SET name = excluded.name
                   WHERE players.name IS NOT excluded.name""",
                rows,
            )
        db.execute("INSERT OR REPLACE INTO indexes VALUES (?, ?)", (path, etag))
    print(f"{path}: {len(data):,} entries", flush=True)


def sync_indexes(db, modes):
    for mode in modes:
        sync_index(db, mode, "index.json", "name")
        sync_index(db, mode, "updated.json", "indexed_at")


def nonnegative(value):
    return value if type(value) is int and 0 <= value < 2**53 else None


def counter_map(items):
    return {tuple(item["Key"]): nonnegative(item["Value"]) for item in items}


def read_side(profile, side):
    block, label = SIDES[side]
    eft = profile.get(block, {}).get("eft", {})
    items = eft.get("overAllCounters", {}).get("Items", [])
    if not items:
        return None
    counters = counter_map(items)
    raids = counters.get(("Sessions", label))
    if not raids:
        return None
    kills = counters.get(("Kills",), 0)
    kia = counters.get(("ExitStatus", "Killed", label))
    deaths = kia if kia is not None else counters.get(("Deaths",), 0)
    extracts = counters.get(("ExitStatus", "Survived", label), 0)
    return (
        raids, kills, counters.get(("KilledPmc",), 0), deaths, extracts,
        counters.get(("LongestWinStreak", label), 0),
        nonnegative(profile.get("info", {}).get("experience")) if side == "pmc" else None,
        nonnegative(eft.get("totalInGameTime")) if side == "pmc" else None,
        kills / deaths if raids >= 50 and kills is not None and deaths else None,
        extracts / raids if raids >= 50 and extracts is not None and extracts <= raids else None,
    )


def store_profile(db, mode, player_id, expected, profile, etag):
    if not isinstance(profile, dict) or profile.get("aid") != player_id:
        raise ValueError("Profile ID does not match the request")
    updated = profile.get("updated")
    if not positive_int(updated) or updated < expected - INDEX_TIMESTAMP_TOLERANCE_MS:
        raise ValueError("Profile has not caught up to the timestamp index")
    previous = db.execute(
        "SELECT source_at FROM players WHERE mode = ? AND id = ?", (mode, player_id)
    ).fetchone()
    if previous and previous[0] is not None:
        if updated < previous[0]:
            raise ValueError("Profile is older than the stored source version")
        if updated == previous[0] and updated < expected:
            raise ValueError("Profile has not advanced to the new index version")
    rows = [(mode, player_id, side, *values) for side in SIDES if (values := read_side(profile, side))]
    with db:
        db.execute("DELETE FROM stats WHERE mode = ? AND id = ?", (mode, player_id))
        db.executemany("INSERT INTO stats VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", rows)
        db.execute(
            """UPDATE players SET source_at = ?, checked_index_at = ?, etag = ?, retry_at = 0,
               name = coalesce(name, ?) WHERE mode = ? AND id = ?""",
            (updated, expected, etag, profile.get("info", {}).get("nickname"), mode, player_id),
        )
    return updated < expected


def next_profiles(db, limit, mode=None, *, min_indexed_at=0):
    return db.execute(
        f"""SELECT mode, id, indexed_at, etag FROM players
           WHERE retry_at <= ? AND {PENDING_PROFILE_CONDITION}
           AND indexed_at >= ? AND (? IS NULL OR mode = ?)
           ORDER BY indexed_at DESC, mode, id LIMIT ?""",
        (int(time.time()), min_indexed_at, mode, mode, limit),
    ).fetchall()


def defer_profile(db, mode, player_id, delay):
    with db:
        db.execute(
            "UPDATE players SET retry_at = ? WHERE mode = ? AND id = ?",
            (int(time.time()) + delay, mode, player_id),
        )


def sync_profiles(db, limit, rate, selected_mode, *, min_indexed_at=0):
    saved = 0
    near_index = 0
    attempted = 0
    for mode, player_id, expected, etag in next_profiles(db, limit, selected_mode, min_indexed_at=min_indexed_at):
        attempted += 1
        start = time.monotonic()
        try:
            profile, tag = get_json(f"{MODES[mode]}/{player_id}.json", MAX_PROFILE_BYTES, etag)
            near_index += int(store_profile(db, mode, player_id, expected, profile, tag))
            saved += 1
        except HTTPError as error:
            if error.code != HTTPStatus.NOT_FOUND:
                print(f"event=profile_pull_interrupted mode={mode} attempted={attempted} "
                      f"saved={saved} near_index={near_index} status={error.code}", flush=True)
                raise
            defer_profile(db, mode, player_id, 86400)
        except (ValueError, TypeError, AttributeError, KeyError, URLError, TimeoutError, EOFError):
            defer_profile(db, mode, player_id, 3600)
        time.sleep(max(0, 1 / rate - (time.monotonic() - start)))
    print(f"event=profile_pull mode={selected_mode or 'all'} attempted={attempted} saved={saved} "
          f"deferred={attempted - saved} near_index={near_index}", flush=True)
    return attempted


def backfill_profiles(db, ready):
    cutoff = max(0, int(time.time() * 1000) - MAX_PROFILE_AGE_MS)
    remaining = BACKFILL_BATCH * len(MODES)
    eligible = []
    for mode in MODES:
        if not ready():
            return
        attempted = sync_profiles(db, BACKFILL_BATCH, BACKFILL_RATE, mode, min_indexed_at=cutoff)
        remaining -= attempted
        if attempted == BACKFILL_BATCH:
            eligible.append(mode)

    for mode in eligible:
        while remaining:
            if not ready():
                return
            batch = min(remaining, BACKFILL_BATCH)
            attempted = sync_profiles(db, batch, BACKFILL_RATE, mode, min_indexed_at=cutoff)
            remaining -= attempted
            if attempted < batch:
                break


def leaderboard_rows(db, mode, side, metric, order="desc", min_updated=None):
    column = METRICS[metric]
    source = TOTAL_STATS if side == "total" else "stats"
    value_order, tie_order = SORT_ORDERS[order]
    side_filter = "" if side == "total" else "AND stats.side = :side"
    return db.execute(
        f"""SELECT stats.id, coalesce(players.name, CAST(stats.id AS TEXT)), {column},
                   stats.raids, players.source_at
            FROM {source} AS stats JOIN players USING (mode, id)
            WHERE stats.mode = :mode {side_filter}
                  AND ({column}) IS NOT NULL AND players.indexed_at IS NOT NULL
                  AND (:min_updated IS NULL OR players.source_at >= :min_updated)
                  AND coalesce(stats.kills, 0) <= stats.raids * :kill_limit
                  AND coalesce(stats.pmc_kills, 0) <= stats.raids * :kill_limit
            ORDER BY {column} {value_order}, stats.id {tie_order} LIMIT :limit""",
        {"mode": mode, "side": side, "limit": TOP,
         "min_updated": min_updated, "kill_limit": MAX_KILLS_PER_RAID},
    )


def ranked_board(db, mode, side, metric, order, min_updated):
    records = leaderboard_rows(db, mode, side, metric, order, min_updated)
    return [
        {"id": row[0], "name": row[1], "value": row[2], "raids": row[3],
         "updated": row[4], "rank": rank}
        for rank, row in enumerate(records, 1)
    ]


def freshness_cutoffs(now_ms):
    return {"": max(0, now_ms - MAX_PROFILE_AGE_MS), **{
        f"fresh/{key}/": max(0, now_ms - days * DAY_MS)
        for key, days in FRESHNESS_DAYS.items()
    }}


def mode_boards(db, mode, cutoffs):
    boards = {}
    for side, metrics in BOARD_METRICS.items():
        for metric, order in product(metrics, SORT_ORDERS):
            suffix = "/asc" if order == "asc" else ""
            for prefix, cutoff in cutoffs.items():
                boards[f"{prefix}{mode}/{side}/{metric}{suffix}"] = ranked_board(
                    db, mode, side, metric, order, cutoff
                )
    return boards


def build_snapshot(db, now_ms=None):
    if now_ms is None:
        now_ms = int(time.time() * 1000)
    cutoffs = freshness_cutoffs(now_ms)
    boards = {}
    totals = {}
    for mode in MODES:
        totals[mode] = dict(db.execute(
            """SELECT 'indexed', count(*) FROM players WHERE mode = :mode
                   AND indexed_at IS NOT NULL AND (indexed_at >= :cutoff OR source_at >= :cutoff)
               UNION ALL SELECT 'ingested', count(*) FROM players WHERE mode = :mode
                   AND indexed_at IS NOT NULL AND source_at >= :cutoff""",
            {"mode": mode, "cutoff": cutoffs[""]},
        ))
        boards.update(mode_boards(db, mode, cutoffs))
    return boards, totals


def create_ranking_indexes(db):
    for metric, column in METRICS.items():
        db.execute(
            f"""CREATE INDEX IF NOT EXISTS rank_{metric}
                ON stats (mode, side, {column} DESC, id) WHERE ({column}) IS NOT NULL"""
        )


def encode(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":")).encode()


def write_file(directory, key, payload, *, durable=False):
    destination = directory / key
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_suffix(".tmp")
    try:
        with temporary.open("wb") as stream:
            stream.write(encode(payload))
            if durable:
                stream.flush()
                os.fsync(stream.fileno())
        temporary.replace(destination)
        if durable:
            descriptor = os.open(destination.parent, os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.fsync(descriptor)
            finally:
                os.close(descriptor)
    finally:
        temporary.unlink(missing_ok=True)


def profile_state(db, now_ms):
    """Fingerprint every loaded profile and its membership in moving freshness windows."""
    state = sha256()
    cutoffs = tuple(cutoff for cutoff in freshness_cutoffs(now_ms).values() if cutoff is not None)
    for row in db.execute(
        """SELECT mode, id, name, source_at FROM players
           WHERE indexed_at IS NOT NULL AND source_at >= ? ORDER BY mode, id""",
        (freshness_cutoffs(now_ms)[""],),
    ):
        membership = tuple(row[3] >= cutoff for cutoff in cutoffs)
        state.update(encode([row, membership]))
    return state.hexdigest()


def build_full_rankings(db, root, now_ms):
    sides = {side: {metric: METRICS[metric] for metric in METRICS if metric in metrics}
             for side, metrics in BOARD_METRICS.items()}
    return write_full_rankings(db, root, MODES, sides, TOTAL_STATS, freshness_cutoffs(now_ms),
                               {"kill_limit": MAX_KILLS_PER_RAID})


def valid_snapshot_version(version):
    return isinstance(version, str) and len(version) == 24 and all(c in "0123456789abcdef" for c in version)


def snapshot_ledger(ledger):
    if not ledger.exists():
        return {"attempts": [], "published": []}
    state = json.loads(ledger.read_bytes())
    # Earlier draft versions used a list of attempts, not a reliable publication history.
    if isinstance(state, list):
        state = {"attempts": state, "published": []}
    if not isinstance(state, dict) or any(
        not isinstance(state.get(key), list) or not all(map(valid_snapshot_version, state[key]))
        for key in ("attempts", "published")
    ):
        raise ValueError("Invalid leaderboard snapshot retention ledger")
    return state


def record_snapshot_attempt(ledger, version, previous):
    state = snapshot_ledger(ledger)
    if valid_snapshot_version(previous):
        state["published"] = [v for v in state["published"] if v != previous] + [previous]
        if previous not in state["attempts"]:
            state["attempts"].append(previous)
    if version not in state["attempts"]:
        state["attempts"].append(version)
    write_file(ledger.parent, ledger.name, state, durable=True)


def record_snapshot_success(ledger, version):
    state = snapshot_ledger(ledger)
    state["published"] = ([v for v in state["published"] if v != version] + [version])[-FULL_VERSIONS:]
    write_file(ledger.parent, ledger.name, state, durable=True)


def prune_snapshot_versions(ledger, delete=None):
    """Remove superseded local copies, and remote ones when given a delete callback.

    Without the callback, versions stay in the ledger so a later remote prune finds them.
    """
    state = snapshot_ledger(ledger)
    for version in state["attempts"][:]:
        if version in state["published"]:
            continue
        for prefix in ("full", "snapshots"):
            rmtree(ledger.parent / prefix / version, ignore_errors=True)
        if not delete:
            continue
        try:
            for prefix in ("full", "snapshots"):
                delete(f"{prefix}/{version}/")
        except (OSError, subprocess.CalledProcessError) as error:
            print(f"event=full_prune_failed version={version} error={type(error).__name__}", flush=True)
            return
        state["attempts"].remove(version)
        write_file(ledger.parent, ledger.name, state, durable=True)


def publish_snapshot(db, directory, upload=None, remote_marker=None, delete=None, *, read_current=None):
    now_ms = int(time.time() * 1000)
    boards, totals = build_snapshot(db, now_ms)
    version = sha256(encode([boards, totals, profile_state(db, now_ms)])).hexdigest()[:24]
    manifest_path = directory / "manifest.json"
    marker = remote_marker or manifest_path
    ledger = directory / (f"{remote_marker.stem}-full.json" if remote_marker else "full-versions.json")
    if not upload:
        def delete(prefix):
            rmtree(directory / prefix, ignore_errors=True)
    if read_current:
        previous = read_current()
    else:
        previous = json.loads(marker.read_bytes())["version"] if marker.exists() else None
    if previous is not None and not valid_snapshot_version(previous):
        raise ValueError("Invalid current leaderboard manifest version")
    if previous == version:
        # Recover when the manifest was successfully committed before an interruption.
        record_snapshot_attempt(ledger, version, previous)
        record_snapshot_success(ledger, version)
        prune_snapshot_versions(ledger, delete)
        return
    record_snapshot_attempt(ledger, version, previous)
    page_counts = {}
    for name, rows in boards.items():
        page_counts[name] = (len(rows) + PAGE_SIZE - 1) // PAGE_SIZE
        for index in range(0, len(rows), PAGE_SIZE):
            key = f"snapshots/{version}/{name}/{index // PAGE_SIZE + 1}.json"
            write_file(directory, key, rows[index:index + PAGE_SIZE])
    full_prefix = f"full/{version}/"
    full_root = directory / full_prefix
    rmtree(full_root, ignore_errors=True)
    full = build_full_rankings(db, full_root, now_ms)
    manifest = {"schema": 1, "version": version, "published": now_ms,
                "totals": totals, "pages": page_counts, "full": full,
                "maxProfileAgeDays": MAX_PROFILE_AGE_DAYS}
    if upload:
        if any(page_counts.values()):
            prefix = f"snapshots/{version}/"
            upload(directory / prefix, prefix, IMMUTABLE, recursive=True)
        if full["files"]:
            try:
                upload(full_root, full_prefix, IMMUTABLE, recursive=True,
                       content_type="application/octet-stream")
            finally:
                rmtree(full_root, ignore_errors=True)
        write_file(directory, "manifest.next.json", manifest)
        upload(directory / "manifest.next.json", "manifest.json", "public, max-age=60")
    if remote_marker:
        write_file(directory, remote_marker.name, {"version": version})
    write_file(directory, "manifest.json", manifest)
    record_snapshot_success(ledger, version)
    prune_snapshot_versions(ledger, delete)


def check_r2_target(endpoint, bucket):
    if urlsplit(endpoint).scheme != "https" or not bucket.replace("-", "").isalnum():
        raise ValueError("Provide an HTTPS R2 endpoint and a bucket name")


def r2_current_version(endpoint, bucket):
    check_r2_target(endpoint, bucket)
    with TemporaryDirectory(prefix="leaderboard-manifest-") as directory:
        target = Path(directory) / "manifest.json"
        result = subprocess.run(
            ["aws", "--endpoint-url", endpoint, "s3api", "get-object", "--bucket", bucket,
             "--key", "manifest.json", str(target)], capture_output=True, check=False,
        )
        if result.returncode and b"(NoSuchKey)" in result.stderr:
            return None
        result.check_returncode()
        return json.loads(target.read_bytes())["version"]


def r2_delete(endpoint, bucket):
    check_r2_target(endpoint, bucket)

    def delete(prefix):
        subprocess.run(["aws", "--endpoint-url", endpoint, "s3", "rm", f"s3://{bucket}/{prefix}",
                        "--recursive", "--only-show-errors"], check=True)

    return delete


def r2_upload(endpoint, bucket):
    check_r2_target(endpoint, bucket)

    def upload(source, key, cache, *, recursive=False, content_type="application/json"):
        command = [
            "aws", "--endpoint-url", endpoint, "s3", "cp", str(source), f"s3://{bucket}/{key}",
            "--content-type", content_type, "--cache-control", cache, "--only-show-errors",
        ]
        if recursive:
            command.append("--recursive")
        subprocess.run(command, check=True)

    return upload


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, required=True)
    sub = parser.add_subparsers(dest="command", required=True)
    indexes = sub.add_parser("indexes")
    indexes.add_argument("--mode", choices=MODES)
    pull = sub.add_parser("pull")
    pull.add_argument("--mode", choices=MODES)
    pull.add_argument("--limit", type=int, required=True)
    pull.add_argument("--rate", type=float, default=1)
    backfill = sub.add_parser("backfill")
    backfill.add_argument("--guard-host", action="store_true")
    sub.add_parser("check-host")
    publish = sub.add_parser("publish")
    publish.add_argument("--output", type=Path, required=True)
    publish.add_argument("--r2-endpoint")
    publish.add_argument("--r2-bucket")
    publish.add_argument("--prune-remote", action="store_true")
    args = parser.parse_args()
    if args.command == "pull" and not (1 <= args.limit <= 100_000 and 0 < args.rate <= 5):
        parser.error("pull requires --limit 1 through 100000 and --rate above 0 through 5")
    if args.command == "publish" and bool(args.r2_endpoint) != bool(args.r2_bucket):
        parser.error("provide both --r2-endpoint and --r2-bucket")
    if args.command == "publish" and args.prune_remote and not args.r2_bucket:
        parser.error("--prune-remote requires R2 publication")
    if args.command == "check-host":
        return 0 if host_ready(args.db) else RETRY_LATER
    with closing(sqlite3.connect(args.db)) as db:
        db.execute("PRAGMA journal_mode = WAL")
        db.execute("PRAGMA synchronous = NORMAL")
        initialize_schema(db)
        create_ranking_indexes(db)
        if args.command == "indexes":
            return run_upstream(db, lambda: sync_indexes(db, [args.mode] if args.mode else MODES))
        elif args.command == "pull":
            return run_upstream(db, lambda: sync_profiles(db, args.limit, args.rate, args.mode))
        elif args.command == "backfill":
            def ready():
                return not args.guard_host or host_ready(args.db)

            return run_upstream(db, lambda: backfill_profiles(db, ready))
        else:
            if args.r2_endpoint:
                upload = r2_upload(args.r2_endpoint, args.r2_bucket)
                target = sha256(encode([args.r2_endpoint, args.r2_bucket])).hexdigest()[:16]
                marker = args.output / f".r2-{target}.json"
                delete = r2_delete(args.r2_endpoint, args.r2_bucket) if args.prune_remote else None
                publish_snapshot(db, args.output, upload, marker, delete,
                                 read_current=lambda: r2_current_version(args.r2_endpoint, args.r2_bucket))
            else:
                publish_snapshot(db, args.output)


if __name__ == "__main__":
    raise SystemExit(main())
