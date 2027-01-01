from contextlib import closing
from email.message import Message
from email.utils import formatdate
from pathlib import Path
import json
import os
import shutil
import sqlite3
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, call, patch
from urllib.error import HTTPError

import leaderboard as lb


def raid_stats(counters):
    return {"eft": {"overAllCounters": {"Items": [
        {"Key": list(key), "Value": value} for key, value in counters.items()
    ]}}}


def profile(updated=10):
    counters = {
        ("Sessions", "Pmc"): 100,
        ("Kills",): 86,
        ("KilledPmc",): 12,
        ("Deaths",): 40,
        ("ExitStatus", "Survived", "Pmc"): 50,
    }
    return {
        "aid": 1,
        "updated": updated,
        "info": {"nickname": "TestPlayer", "experience": 100},
        "pmcStats": raid_stats(counters),
    }


@unittest.skipUnless(os.name == "posix" and shutil.which("flock"), "Requires Linux flock")
class SyncCycleTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.directory = Path(directory.name)
        bin_dir = self.directory / "bin"
        bin_dir.mkdir()
        self.env = dict(
            os.environ, PATH=f"{bin_dir}:{os.environ['PATH']}",
            LEADERBOARD_R2_ENDPOINT="https://example.com",
            LEADERBOARD_RANKINGS_BUCKET="rankings",
            LEADERBOARD_BACKUP_BUCKET="backups",
            LEADERBOARD_CREDENTIALS_EXPIRE_AT="110000",
        )
        (self.directory / "now").write_text("105000\n")
        programs = {
            "date": 'if [[ $2 == +%s ]]; then cat now; else echo 2026-12-01; fi',
            "python3": '''
                if [[ $2 == - ]]; then
                    echo backup >> calls
                    if [[ ${EXPIRE_DURING_BACKUP:-0} == 1 ]]; then echo 110000 > now; fi
                    cat >/dev/null
                else
                    echo "$5" >> calls
                    case "$5" in
                      backfill) if [[ ${EXPIRE_DURING_BACKFILL:-0} == 1 ]]; then echo 110000 > now; fi ;;
                      publish)
                        if [[ -n ${PUBLISH_END_TIME:-} ]]; then echo "$PUBLISH_END_TIME" > now; fi
                        exit "${PUBLISH_STATUS:-19}" ;;
                    esac
                fi
            ''',
            "aws": 'echo aws >> calls',
        }
        for name, source in programs.items():
            path = bin_dir / name
            path.write_text(f"#!/bin/bash\n{source}\n")
            path.chmod(0o700)

    def run_cycle(self):
        return subprocess.run(
            ["bash", str(Path(lb.__file__).with_name("sync-cycle.sh"))],
            cwd=self.directory, env=self.env, capture_output=True, text=True, check=False,
        )

    def test_failed_publication_allows_backup_and_waits_before_retry(self):
        failure = self.run_cycle()
        self.assertEqual(failure.returncode, 19, failure.stderr)
        self.assertIn("event=publish_failed status=19", failure.stderr)
        self.assertIn("event=backup_uploaded", failure.stdout)
        self.assertEqual((self.directory / "publish-pending").read_text().strip(), "105000")
        self.assertFalse((self.directory / "publish-time").exists())
        (self.directory / "now").write_text("105900\n")
        retry = self.run_cycle()
        self.assertEqual(retry.returncode, 0, retry.stderr)
        calls = (self.directory / "calls").read_text().splitlines()
        self.assertEqual(calls.count("publish"), 1)
        self.assertEqual(calls.count("aws"), 1)
        self.assertEqual(self.publications_at(108599), 1)
        self.assertEqual(self.publications_at(108600, status=19), 2)

    def publications_at(self, now, status=0):
        (self.directory / "now").write_text(f"{now}\n")
        result = self.run_cycle()
        self.assertEqual(result.returncode, status, result.stderr)
        return (self.directory / "calls").read_text().splitlines().count("publish")

    def test_successful_publication_waits_six_hours(self):
        self.env.update(PUBLISH_STATUS="0", LEADERBOARD_CREDENTIALS_EXPIRE_AT="200000")
        self.assertEqual(self.publications_at(105000), 1)
        self.assertEqual(self.publications_at(126599), 1)
        self.assertEqual(self.publications_at(126600), 2)

    def test_long_publication_waits_six_hours_from_completion(self):
        self.env.update(PUBLISH_STATUS="0", PUBLISH_END_TIME="106800",
                        LEADERBOARD_CREDENTIALS_EXPIRE_AT="200000")
        self.assertEqual(self.publications_at(105000), 1)
        self.assertEqual((self.directory / "publish-time").read_text().strip(), "106800")
        self.assertFalse((self.directory / "publish-pending").exists())
        del self.env["PUBLISH_END_TIME"]
        self.assertEqual(self.publications_at(126600), 1)
        self.assertEqual(self.publications_at(128399), 1)
        self.assertEqual(self.publications_at(128400), 2)

    def test_legacy_empty_pending_marker_uses_previous_attempt_timestamp(self):
        self.env.update(PUBLISH_STATUS="0", LEADERBOARD_CREDENTIALS_EXPIRE_AT="200000")
        (self.directory / "publish-time").write_text("105000\n")
        (self.directory / "publish-pending").touch()
        (self.directory / "calls").write_text("")
        self.assertEqual(self.publications_at(108599), 0)
        self.assertEqual(self.publications_at(108600), 1)

    def test_durable_completion_takes_precedence_over_leftover_marker(self):
        self.env.update(PUBLISH_STATUS="0", LEADERBOARD_CREDENTIALS_EXPIRE_AT="200000")
        (self.directory / "publish-time").write_text("106800\n")
        (self.directory / "publish-pending").write_text("105000\n")
        (self.directory / "calls").write_text("")
        self.assertEqual(self.publications_at(108600), 0)
        self.assertEqual(self.publications_at(128400), 1)

    def test_success_after_a_retry_restores_the_six_hour_wait(self):
        self.env["LEADERBOARD_CREDENTIALS_EXPIRE_AT"] = "200000"
        self.assertEqual(self.publications_at(105000, status=19), 1)
        self.env["PUBLISH_STATUS"] = "0"
        self.assertEqual(self.publications_at(108600), 2)
        self.assertEqual(self.publications_at(112200), 2)
        self.assertEqual(self.publications_at(130200), 3)

    def test_expiry_during_backfill_prevents_r2_operations(self):
        self.env["EXPIRE_DURING_BACKFILL"] = "1"
        result = self.run_cycle()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("reason=credentials_expired", result.stdout)
        calls = (self.directory / "calls").read_text().splitlines()
        self.assertIn("backfill", calls)
        self.assertNotIn("publish", calls)
        self.assertNotIn("aws", calls)

    def test_expiry_during_local_backup_prevents_upload(self):
        (self.directory / "publish-time").write_text("105000\n")
        self.env["EXPIRE_DURING_BACKUP"] = "1"
        result = self.run_cycle()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("reason=credentials_expired", result.stdout)
        calls = (self.directory / "calls").read_text().splitlines()
        self.assertIn("backup", calls)
        self.assertNotIn("aws", calls)
        self.assertFalse((self.directory / "backup-day").exists())


class LeaderboardTests(unittest.TestCase):
    def test_freshness_ranks_before_limit_and_preserves_all_time(self):
        now = 2_000_000_000_000
        for player_id, days, kills in [(1, 31, 9000), (2, 30, 30), (3, 1, 20),
                                       (4, 91, 10000), (5, 181, 11000), (6, 366, 12000)]:
            updated = now - days * lb.DAY_MS
            self.db.execute(
                "INSERT OR REPLACE INTO players (mode,id,indexed_at,source_at) VALUES ('pvp',?,?,?)",
                (player_id, now, updated),
            )
            self.db.execute(
                "INSERT INTO stats (mode,id,side,raids,kills) VALUES ('pvp',?,'pmc',100,?)",
                (player_id, kills),
            )
        with patch.object(lb, "TOP", 2):
            boards, _ = lb.build_snapshot(self.db, now)

        def ranked(path):
            return [(row["id"], row["rank"]) for row in boards[path]]

        self.assertEqual(ranked("pvp/pmc/kills"), [(6, 1), (5, 2)])
        self.assertEqual(ranked("fresh/30d/pvp/pmc/kills"), [(2, 1), (3, 2)])
        self.assertEqual(ranked("fresh/30d/pvp/pmc/kills/asc"), [(3, 1), (2, 2)])
        self.assertEqual(ranked("fresh/3mo/pvp/pmc/kills"), [(1, 1), (2, 2)])
        self.assertEqual(ranked("fresh/6mo/pvp/pmc/kills"), [(4, 1), (1, 2)])
        self.assertEqual(ranked("fresh/1y/pvp/pmc/kills"), [(5, 1), (4, 2)])

    def test_outlier_counters_are_excluded_without_removing_the_account(self):
        self.db.execute("INSERT OR REPLACE INTO players (mode,id,indexed_at,source_at) VALUES ('pvp',1,10,10)")
        self.db.executemany(
            "INSERT INTO stats (mode,id,side,raids,kills,pmc_kills,deaths) VALUES ('pvp',1,?,?,?,?,1)",
            [("pmc", 1, 2_147_483_650, 0), ("scav", 9_593, 72_865, 0)],
        )
        self.assertEqual(list(lb.leaderboard_rows(self.db, "pvp", "pmc", "kills")), [])
        self.assertEqual(list(lb.leaderboard_rows(self.db, "pvp", "total", "kd")), [])
        self.assertEqual(len(list(lb.leaderboard_rows(self.db, "pvp", "scav", "kills"))), 1)
        self.assertEqual(self.db.execute("SELECT count(*) FROM stats").fetchone(), (2,))

    def test_snapshot_manifest_keeps_existing_paths_and_publishes_recent_pages(self):
        now = 2_000_000_000_000
        self.db.execute(
            "INSERT OR REPLACE INTO players (mode,id,indexed_at,source_at) VALUES ('pvp',1,?,?)", (now, now)
        )
        self.db.execute("INSERT INTO stats (mode,id,side,raids,kills) VALUES ('pvp',1,'pmc',1,2)")
        with tempfile.TemporaryDirectory() as tmp, patch.object(lb.time, "time", return_value=now / 1000):
            root = Path(tmp)
            lb.publish_snapshot(self.db, root)
            manifest = json.loads((root / "manifest.json").read_bytes())
            for key in ("pvp/pmc/kills", "fresh/30d/pvp/pmc/kills"):
                self.assertEqual(manifest["pages"][key], 1)
                page = root / "snapshots" / manifest["version"] / key / "1.json"
                self.assertEqual(json.loads(page.read_bytes())[0]["id"], 1)

    def setUp(self):
        clock = patch.object(lb.time, "time", return_value=1000)
        clock.start()
        self.addCleanup(clock.stop)
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        lb.initialize_schema(self.db)
        self.db.execute("INSERT INTO players (mode, id, indexed_at) VALUES ('pvp', 1, 10)")
        self.db.commit()

    def test_saved_profile_reopens_only_when_index_advances(self):
        lb.store_profile(self.db, "pvp", 1, 10, profile(), '"version1"')
        self.assertEqual(lb.next_profiles(self.db, 10), [])
        self.db.execute("UPDATE players SET indexed_at = 5000 WHERE id = 1")
        self.assertEqual(lb.next_profiles(self.db, 10), [("pvp", 1, 5000, '"version1"')])
        with self.assertRaisesRegex(ValueError, "not caught up"):
            lb.store_profile(self.db, "pvp", 1, 5000, profile(2999), '"stale"')
        self.assertEqual(tuple(lb.leaderboard_rows(self.db, "pvp", "pmc", "kd"))[0][2], 2.15)
        self.assertEqual(lb.next_profiles(self.db, 10), [("pvp", 1, 5000, '"version1"')])

    def test_near_index_timestamp_is_saved_and_only_new_versions_reopen(self):
        self.db.execute("UPDATE players SET indexed_at = 5000 WHERE id = 1")
        lb.store_profile(self.db, "pvp", 1, 5000, profile(3000), '"near"')
        self.assertEqual(self.db.execute(
            "SELECT source_at, checked_index_at FROM players WHERE id = 1"
        ).fetchone(), (3000, 5000))
        self.assertEqual(lb.next_profiles(self.db, 10), [])
        self.db.execute("UPDATE players SET indexed_at = 4999 WHERE id = 1")
        self.assertEqual(lb.next_profiles(self.db, 10), [("pvp", 1, 4999, '"near"')])
        self.db.execute("UPDATE players SET indexed_at = 5001 WHERE id = 1")
        self.assertEqual(lb.next_profiles(self.db, 10), [("pvp", 1, 5001, '"near"')])
        lb.store_profile(self.db, "pvp", 1, 5001, profile(4000), '"updated"')
        self.assertEqual(lb.next_profiles(self.db, 10), [])
        self.db.execute("UPDATE players SET indexed_at = 5100 WHERE id = 1")
        with self.assertRaisesRegex(ValueError, "not advanced"):
            lb.store_profile(self.db, "pvp", 1, 5100, profile(4000), '"unchanged"')
        with self.assertRaisesRegex(ValueError, "older than"):
            lb.store_profile(self.db, "pvp", 1, 5100, profile(3999), '"regression"')
        self.assertEqual(self.db.execute(
            "SELECT source_at, checked_index_at, etag FROM players WHERE id = 1"
        ).fetchone(), (4000, 5001, '"updated"'))

    def test_backfill_only_requests_profiles_indexed_within_one_year(self):
        now = 2_000_000_000_000
        cutoff = now - lb.MAX_PROFILE_AGE_MS
        self.db.executemany(
            "INSERT OR REPLACE INTO players (mode,id,indexed_at) VALUES ('pvp',?,?)",
            [(1, cutoff - 1), (2, cutoff), (3, now)],
        )
        with patch.object(lb.time, "time", return_value=now / 1000):
            self.assertEqual([row[1] for row in lb.next_profiles(self.db, 10)], [3, 2, 1])
            self.assertEqual([row[1] for row in lb.next_profiles(self.db, 10, min_indexed_at=cutoff)], [3, 2])
            self.db.execute("UPDATE players SET indexed_at=? WHERE id=1", (now+1,))
            self.assertEqual([row[1] for row in lb.next_profiles(self.db, 10, min_indexed_at=cutoff)], [1, 3, 2])
        self.assertEqual(self.db.execute("SELECT count(*) FROM players").fetchone()[0], 3)

    def test_legacy_schema_migration_preserves_data_and_pending_index(self):
        with closing(sqlite3.connect(":memory:")) as db:
            db.executescript("""
                CREATE TABLE players (
                    mode TEXT NOT NULL, id INTEGER NOT NULL, name TEXT, indexed_at INTEGER,
                    source_at INTEGER, etag TEXT, retry_at INTEGER NOT NULL DEFAULT 0,
                    PRIMARY KEY (mode, id)
                ) WITHOUT ROWID;
                CREATE INDEX pending_profiles ON players (indexed_at DESC, mode, id, retry_at)
                    WHERE indexed_at > coalesce(source_at, 0);
                INSERT INTO players (mode,id,indexed_at,source_at,etag) VALUES
                    ('pvp',1,5000,4000,'old'), ('pvp',2,5000,5000,'current');
            """)
            lb.initialize_schema(db)
            lb.initialize_schema(db)
            self.assertEqual(lb.next_profiles(db, 10), [("pvp", 1, 5000, "old")])
            self.assertEqual(db.execute(
                "SELECT source_at, checked_index_at FROM players ORDER BY id"
            ).fetchall(), [(4000, None), (5000, None)])
            plan = db.execute(
                f"EXPLAIN QUERY PLAN SELECT id FROM players WHERE {lb.PENDING_PROFILE_CONDITION}"
                " ORDER BY indexed_at DESC, mode, id"
            ).fetchall()
            self.assertTrue(any("pending_profiles_checked" in row[3] for row in plan))

    def test_kd_uses_kia_and_combines_raw_counters_before_applying_the_raid_minimum(self):
        data = profile()
        data["pmcStats"] = raid_stats({
            ("Sessions", "Pmc"): 673, ("Kills",): 2712, ("KilledPmc",): 2384,
            ("ExitStatus", "Killed", "Pmc"): 33, ("Deaths",): 40,
        })
        data["scavStats"] = raid_stats({
            ("Sessions", "Scav"): 6, ("Kills",): 6, ("KilledPmc",): 1,
            ("ExitStatus", "Killed", "Scav"): 3,
        })
        lb.store_profile(self.db, "pvp", 1, 10, data, None)
        boards, _ = lb.build_snapshot(self.db)

        self.assertEqual(round(boards["pvp/pmc/kd"][0]["value"], 2), 82.18)
        self.assertEqual(round(boards["pvp/pmc/pmc_kd"][0]["value"], 2), 72.24)
        self.assertEqual(boards["pvp/scav/kd"], [])
        self.assertEqual(boards["pvp/scav/pmc_kd"], [])
        self.assertEqual(boards["pvp/total/kd"][0]["value"], 75.5)
        self.assertEqual(boards["pvp/total/pmc_kd"][0]["value"], 66.25)
        self.assertEqual(boards["pvp/total/pmc_kd"][0]["raids"], 679)

    def test_kd_excludes_zero_deaths_and_accepts_zero_pmc_kills(self):
        self.db.executemany("INSERT INTO players (mode, id, indexed_at) VALUES ('pvp', ?, 10)",
                            [(2,), (3,)])
        self.db.executemany(
            "INSERT INTO stats (mode, id, side, raids, kills, pmc_kills, deaths, kd) "
            "VALUES ('pvp', ?, 'pmc', 50, 10, ?, ?, ?)",
            [(1, 0, 1, 10), (2, 5, 0, None), (3, 5, None, None)],
        )
        lb.create_ranking_indexes(self.db)

        for side in ("pmc", "total"):
            records = lb.leaderboard_rows(self.db, "pvp", side, "pmc_kd", "asc")
            self.assertEqual([(row[0], row[2]) for row in records], [(1, 0)])

    def test_invalid_kia_falls_back_to_deaths_but_zero_kia_stays_zero(self):
        data = profile()
        kia = {"Key": ["ExitStatus", "Killed", "Pmc"], "Value": -1}
        data["pmcStats"]["eft"]["overAllCounters"]["Items"].append(kia)
        lb.store_profile(self.db, "pvp", 1, 10, data, None)
        self.assertEqual([(row[0], row[2]) for row in lb.leaderboard_rows(
            self.db, "pvp", "pmc", "pmc_kd"
        )], [(1, 0.3)])

        kia["Value"] = 0
        lb.store_profile(self.db, "pvp", 1, 10, data, None)
        self.assertEqual(list(lb.leaderboard_rows(self.db, "pvp", "pmc", "pmc_kd")), [])

    def test_ascending_snapshot_starts_at_lowest_eligible_values_before_the_limit(self):
        self.db.executemany(
            "INSERT INTO players (mode, id, indexed_at) VALUES ('pvp', ?, 10)",
            [(2,), (3,), (4,), (5,)],
        )
        self.db.executemany("INSERT INTO stats (mode, id, side, raids, kills) VALUES ('pvp', ?, 'scav', 1, ?)",
                            [(1, 10), (2, 20), (3, 20), (4, 30), (5, 40)])
        with tempfile.TemporaryDirectory() as output, patch.multiple(lb, TOP=3, PAGE_SIZE=2):
            directory = Path(output)
            lb.publish_snapshot(self.db, directory)
            manifest = json.loads((directory / "manifest.json").read_bytes())
            snapshots = directory / "snapshots" / manifest["version"]
            for board, ids in {"pvp/scav/kills": [5, 4, 2], "pvp/scav/kills/asc": [1, 2, 3]}.items():
                self.assertEqual(manifest["pages"][board], 2)
                rows = []
                for page in (1, 2):
                    rows.extend(json.loads((snapshots / board / f"{page}.json").read_bytes()))
                self.assertEqual([row["id"] for row in rows], ids)
                self.assertEqual([row["rank"] for row in rows], [1, 2, 3])

    def test_backfill_uses_spare_attempts_without_raising_the_rate(self):
        with patch.object(lb, "sync_profiles", side_effect=[200, 0, 10, 200, 190]) as pull:
            lb.backfill_profiles(self.db, lambda: True)
        self.assertEqual(pull.call_args_list, [
            call(self.db, 200, 2, "pvp", min_indexed_at=0),
            call(self.db, 200, 2, "pve", min_indexed_at=0),
            call(self.db, 200, 2, "seasonal", min_indexed_at=0),
            call(self.db, 200, 2, "pvp", min_indexed_at=0),
            call(self.db, 190, 2, "pvp", min_indexed_at=0),
        ])

    def test_scheduled_backfill_forwards_cutoff_to_every_batch(self):
        now = 2_000_000_000_000
        with patch.object(lb.time, "time", return_value=now / 1000):
            with patch.object(lb, "sync_profiles", side_effect=[200, 0, 0, 200, 200]) as pull:
                lb.backfill_profiles(self.db, lambda: True)
        self.assertEqual(len(pull.call_args_list), 5)
        self.assertTrue(all(
            item.kwargs["min_indexed_at"] == now - lb.MAX_PROFILE_AGE_MS
            for item in pull.call_args_list
        ))

    def test_backfill_stops_before_next_batch_when_host_pressure_rises(self):
        ready = Mock(side_effect=[True, False])
        with patch.object(lb, "sync_profiles", return_value=200) as pull:
            lb.backfill_profiles(self.db, ready)
        pull.assert_called_once_with(self.db, 200, 2, "pvp", min_indexed_at=0)

    def test_rate_limit_stops_all_mode_pulls_and_persists_across_connections(self):
        with tempfile.TemporaryDirectory() as output:
            path = Path(output) / "cooldown.sqlite"
            headers = Message()
            headers["Retry-After"] = "120"
            limit = HTTPError("https://example.com", 429, "Too Many Requests", headers, None)
            with closing(sqlite3.connect(path)) as db:
                lb.initialize_schema(db)
                db.execute("INSERT INTO players (mode, id, indexed_at) VALUES ('pvp', 1, 10)")
                db.commit()
                with patch.object(lb.time, "time", return_value=1000):
                    with patch.object(lb, "get_json", side_effect=limit) as get:
                        result = lb.run_upstream(db, lambda: lb.backfill_profiles(db, lambda: True))
                self.assertEqual(result, 75)
                get.assert_called_once_with("profile/1.json", lb.MAX_PROFILE_BYTES, None)
            with closing(sqlite3.connect(path)) as restarted:
                operation = Mock()
                with patch.object(lb.time, "time", return_value=1119):
                    self.assertEqual(lb.run_upstream(restarted, operation), 75)
                    operation.assert_not_called()
                with patch.object(lb.time, "time", return_value=1120):
                    self.assertEqual(lb.run_upstream(restarted, operation), 0)
                    operation.assert_called_once()

    def test_retry_after_http_date_and_fallback(self):
        self.assertEqual(lb.retry_deadline(formatdate(1120, usegmt=True), 1000), 1120)
        self.assertEqual(lb.retry_deadline("invalid", 1000), 1900)

    def test_index_etag_remains_on_invalid_responses(self):
        self.db.execute("INSERT INTO indexes VALUES ('profile/updated.json', 'old')")
        self.db.commit()
        with patch.object(lb, "get_json", return_value=({"1": 20, "bad": 30}, "new")):
            with self.assertRaises(ValueError):
                lb.sync_index(self.db, "pvp", "updated.json", "indexed_at")
        self.assertEqual(self.db.execute("SELECT indexed_at FROM players").fetchone(), (10,))
        self.assertEqual(self.db.execute("SELECT etag FROM indexes").fetchone(), ("old",))

    def test_timestamp_index_removes_profiles_from_rankings_and_counts(self):
        lb.store_profile(self.db, "pvp", 1, 10, profile(), '"version1"')
        with patch.object(lb, "get_json", return_value=({"2": 20}, "replacement")):
            lb.sync_index(self.db, "pvp", "updated.json", "indexed_at")
        boards, totals = lb.build_snapshot(self.db)
        self.assertEqual(boards["pvp/pmc/kd"], [])
        self.assertEqual(totals["pvp"], {"indexed": 1, "ingested": 0})
        self.assertEqual(lb.next_profiles(self.db, 10), [("pvp", 2, 20, None)])

        with patch.object(lb, "get_json", return_value=({"1": 10}, "restored")):
            lb.sync_index(self.db, "pvp", "updated.json", "indexed_at")
        boards, totals = lb.build_snapshot(self.db)
        self.assertEqual([row["id"] for row in boards["pvp/pmc/kd"]], [1])
        self.assertEqual(totals["pvp"], {"indexed": 1, "ingested": 1})
        self.assertEqual(lb.next_profiles(self.db, 10), [])

        with patch.object(lb, "get_json", return_value=({}, "empty")):
            lb.sync_index(self.db, "pvp", "updated.json", "indexed_at")
        boards, totals = lb.build_snapshot(self.db)
        self.assertEqual(boards["pvp/pmc/kd"], [])
        self.assertEqual(totals["pvp"], {"indexed": 0, "ingested": 0})

    def test_publish_manifest_after_pages_and_preserve_it_on_failure(self):
        lb.store_profile(self.db, "pvp", 1, 10, profile(), '"version1"')
        with tempfile.TemporaryDirectory() as output:
            directory = Path(output)
            marker = directory / ".r2.json"
            uploads = []

            def upload(source, key, cache, *, recursive=False):
                files = sorted(file.relative_to(source).as_posix()
                               for file in source.rglob("*") if file.is_file()) if recursive else []
                uploads.append((key, recursive, cache, files))

            lb.publish_snapshot(self.db, directory)
            local_manifest = json.loads((directory / "manifest.json").read_bytes())
            lb.publish_snapshot(self.db, directory, upload, marker)
            self.assertEqual(uploads, [
                (f"snapshots/{local_manifest['version']}/", True,
                 "public, max-age=31536000, immutable",
                 sorted(f"{name}/{page}.json" for name, count in local_manifest["pages"].items()
                        for page in range(1, count + 1))),
                ("manifest.json", False, "public, max-age=60", []),
            ])
            self.assertEqual(local_manifest["version"], json.loads(marker.read_bytes())["version"])
            uploads.clear()
            lb.publish_snapshot(self.db, directory, upload, marker)
            self.assertEqual(uploads, [])

            lb.store_profile(self.db, "pvp", 1, 20, profile(20), '"version2"')
            published = (directory / "manifest.json").read_bytes()
            with self.assertRaises(OSError):
                lb.publish_snapshot(self.db, directory, self.fail_upload, marker)
            self.assertEqual((directory / "manifest.json").read_bytes(), published)
            self.assertEqual(local_manifest["version"], json.loads(marker.read_bytes())["version"])

    @staticmethod
    def fail_upload(*_, **__):
        raise OSError("upload failed")

    def test_empty_snapshot_uploads_only_the_manifest(self):
        with tempfile.TemporaryDirectory() as output:
            directory = Path(output)
            with patch.object(lb.subprocess, "run") as run:
                upload = lb.r2_upload("https://example.com", "rankings")
                lb.publish_snapshot(self.db, directory, upload)
            run.assert_called_once_with(
                ["aws", "--endpoint-url", "https://example.com", "s3", "cp",
                 str(directory / "manifest.next.json"), "s3://rankings/manifest.json",
                 "--content-type", "application/json", "--cache-control",
                 "public, max-age=60", "--only-show-errors"],
                check=True,
            )

    def test_failed_atomic_write_cleans_up_temporary_file(self):
        with tempfile.TemporaryDirectory() as output:
            directory = Path(output)
            manifest = directory / "manifest.json"
            manifest.write_text("old", encoding="utf-8")
            with patch.object(Path, "replace", side_effect=OSError("rename failed")):
                with self.assertRaisesRegex(OSError, "rename failed"):
                    lb.write_file(directory, "manifest.json", {"version": "new"})
            self.assertEqual(manifest.read_text(encoding="utf-8"), "old")
            self.assertEqual(list(directory.iterdir()), [manifest])
