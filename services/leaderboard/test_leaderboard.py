from pathlib import Path
import json
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

import leaderboard as lb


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
        "pmcStats": {"eft": {"overAllCounters": {"Items": [
            {"Key": list(key), "Value": value} for key, value in counters.items()
        ]}}},
    }


class LeaderboardTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript(lb.SCHEMA)
        self.db.execute("INSERT INTO players (mode, id, indexed_at) VALUES ('pvp', 1, 10)")
        self.db.commit()

    def test_saved_profile_reopens_only_when_index_advances(self):
        lb.store_profile(self.db, "pvp", 1, 10, profile(), '"version1"')
        self.assertEqual(lb.next_profiles(self.db, 10), [])
        self.db.execute("UPDATE players SET indexed_at = 20 WHERE id = 1")
        self.assertEqual(lb.next_profiles(self.db, 10), [("pvp", 1, 20, '"version1"')])
        with self.assertRaisesRegex(ValueError, "not caught up"):
            lb.store_profile(self.db, "pvp", 1, 20, profile(19), '"stale"')
        self.assertEqual(tuple(lb.leaderboard_rows(self.db, "pvp", "pmc", "kd"))[0][2], 2.15)
        self.assertEqual(lb.next_profiles(self.db, 10), [("pvp", 1, 20, '"version1"')])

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
