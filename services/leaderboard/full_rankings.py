"""Pack every ranked profile into a few files that browsers read in byte ranges.

A board with millions of rows would need one object per page. Each pack instead
holds gzip blocks of BLOCK_ROWS rows followed by a gzip index of
``[*sort key, byte offset]`` entries, one per block. The manifest stores the row
count and the offset of that index, so a reader needs two small range requests.
"""

import gzip
import json


BLOCK_ROWS = 1000
# Level 6 halves the build speed to save about 6 percent.
GZIP_LEVEL = 4


def encode(value):
    return json.dumps(value, separators=(",", ":"), ensure_ascii=False).encode()


class Pack:
    def __init__(self, path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.file = path.open("wb")
        self.block = []
        self.index = []
        self.rows = 0

    def add(self, key, row):
        if not self.block:
            self.index.append([*key, self.file.tell()])
        self.block.append(row)
        self.rows += 1
        if len(self.block) == BLOCK_ROWS:
            self.flush()

    def flush(self):
        if self.block:
            self.file.write(gzip.compress(encode(self.block), GZIP_LEVEL, mtime=0))
            self.block = []

    def finish(self):
        self.flush()
        offset = self.file.tell()
        self.file.write(gzip.compress(encode(self.index), GZIP_LEVEL, mtime=0))
        self.file.close()
        return [self.rows, offset]


def side_query(source, where, columns):
    fields = ", ".join(f"{expression} AS {metric}_value" for metric, expression in columns.items())
    return f"(SELECT id, raids AS raid_count, {fields} FROM {source} AS stats WHERE {where})"


def load_players(db, mode, sides, total_source, params):
    """Flatten one mode to a row per player so each board needs a single sort."""
    joins = []
    fields = []
    for side, columns in sides.items():
        if side == "total":
            query = side_query(total_source, "1", columns)
        else:
            query = side_query(
                "stats", f"""mode = :mode AND side = '{side}'
                    AND coalesce(kills, 0) <= raids * :kill_limit
                    AND coalesce(pmc_kills, 0) <= raids * :kill_limit""", columns)
        joins.append(f"LEFT JOIN {query} AS {side} ON {side}.id = players.id")
        fields.append(f"{side}.raid_count AS {side}_raid_count")
        fields.extend(f"{side}.{metric}_value AS {side}_{metric}" for metric in columns)
    db.execute("DROP TABLE IF EXISTS temp.full_players")
    db.execute(
        f"""CREATE TEMP TABLE full_players AS
            SELECT players.id AS id, coalesce(players.name, CAST(players.id AS TEXT)) AS name,
                   coalesce(players.source_at, 0) AS updated, {", ".join(fields)}
            FROM players {" ".join(joins)}
            WHERE players.mode = :mode AND players.indexed_at IS NOT NULL
                  AND coalesce({", ".join(f"{side}.raid_count" for side in sides)}) IS NOT NULL
            ORDER BY players.id""",
        {"mode": mode, **params},
    )


def pack_board(db, root, mode, side, metric, cutoffs):
    packs = {}
    column = f"{side}_{metric}"
    rows = db.execute(
        f"""SELECT id, name, {column}, {side}_raid_count, updated FROM full_players
            WHERE {column} IS NOT NULL ORDER BY {column} DESC, id"""
    )
    for player_id, name, value, raids, updated in rows:
        row = [player_id, name, value, raids, updated // 1000]
        for prefix, cutoff in cutoffs.items():
            if cutoff is not None and updated < cutoff:
                continue
            key = f"{prefix}{mode}/{side}/{metric}"
            if key not in packs:
                packs[key] = Pack(root / f"{key}.bin")
            packs[key].add((value, player_id), row)
    return {key: pack.finish() for key, pack in packs.items()}


def pack_players(db, root, mode, sides):
    """Index players by ID and by lowercase name, each with its value on every board."""
    db.create_function("folded", 1, str.lower, deterministic=True)
    fields = [f"{side}_{metric}" for side, columns in sides.items() for metric in columns]
    files = {}
    for kind, sort in (("id", "id"), ("name", "folded(name), id")):
        pack = None
        for player_id, name, *values in db.execute(
            f"SELECT id, name, {', '.join(fields)} FROM full_players ORDER BY {sort}"
        ):
            pack = pack or Pack(root / f"players/{mode}/{kind}.bin")
            pack.add((player_id,) if kind == "id" else (name.lower(), player_id),
                     [player_id, name, *values])
        if pack:
            files[f"players/{mode}/{kind}"] = pack.finish()
    return files


def write_full_rankings(db, root, modes, sides, total_source, cutoffs, params):
    """Write every pack under root and return the manifest section describing them."""
    files = {}
    for mode in modes:
        load_players(db, mode, sides, total_source, params)
        for side, columns in sides.items():
            for metric in columns:
                files.update(pack_board(db, root, mode, side, metric, cutoffs))
        files.update(pack_players(db, root, mode, sides))
        db.execute("DROP TABLE temp.full_players")
    return {
        "block": BLOCK_ROWS,
        "columns": [f"{side}/{metric}" for side, columns in sides.items() for metric in columns],
        "files": files,
    }
