"""Build the fixed browser-only IPv4 region asset from an explicit DB-IP City Lite CSV.gz."""
import argparse
import csv
import gzip
import hashlib
import io
import ipaddress
import json
import tempfile
from pathlib import Path

REGION_STATES = {
    # https://www2.census.gov/geo/pdfs/maps-data/maps/reference/us_regdiv.pdf
    "west": "Alaska|Arizona|California|Colorado|Hawaii|Idaho|Montana|Nevada|New Mexico|Oregon|Utah|Washington|Wyoming",
    "midwest": "Illinois|Indiana|Iowa|Kansas|Michigan|Minnesota|Missouri|Nebraska|North Dakota|Ohio|South Dakota|Wisconsin",
    "south": "Alabama|Arkansas|Delaware|District of Columbia|Florida|Georgia|Kentucky|Louisiana|Maryland|Mississippi|North Carolina|Oklahoma|South Carolina|Tennessee|Texas|Virginia|West Virginia",
    "northeast": "Connecticut|Maine|Massachusetts|New Hampshire|New Jersey|New York|Pennsylvania|Rhode Island|Vermont",
}
US_STATE_TO_REGION = {
    state: region for region, states in REGION_STATES.items() for state in states.split("|")
}


def varint(value):
    output = bytearray()
    while value >= 128:
        output.append(value % 128 + 128)
        value //= 128
    output.append(value)
    return output


def ranges(source):
    pending = None
    for start, end, _, country, state, *_ in csv.reader(source):
        if ":" in start or country == "ZZ":
            continue
        lower, upper = (int(ipaddress.IPv4Address(value)) for value in (start, end))
        label = [country, US_STATE_TO_REGION.get(state, "") if country == "US" else ""]
        if pending and lower <= pending[1]:
            raise ValueError("Ranges are not ordered")
        if pending and pending[1] + 1 == lower and pending[2] == label:
            pending = (pending[0], upper, label)
            continue
        if pending:
            yield pending
        pending = (lower, upper, label)
    if pending:
        yield pending


def encode(source):
    labels = []
    indexes = {}
    body = bytearray()
    previous = 0
    with gzip.open(source, "rt", encoding="utf-8", newline="") as rows:
        for lower, upper, label in ranges(rows):
            key = tuple(label)
            if key not in indexes:
                indexes[key] = len(labels)
                labels.append(label)
            body.extend(varint(lower - previous) + varint(upper - lower) + varint(indexes[key]))
            previous = upper + 1
    header = json.dumps(labels, separators=(",", ":")).encode("ascii")
    return varint(len(header)) + header + body


def write_atomically(destination, content):
    output = tempfile.NamedTemporaryFile(dir=destination.parent, prefix=".region-", delete=False)
    temporary = Path(output.name)
    try:
        with output:
            output.write(content)
        temporary.replace(destination)
    finally:
        temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("sha256")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    with args.source.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != args.sha256:
            parser.error("Unexpected source digest")
    payload = encode(args.source)
    result = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=result, compresslevel=9, mtime=0) as output:
        output.write(payload)
    compressed = result.getvalue()
    if len(compressed) > 1024 * 1024 or len(payload) > 3 * 1024 * 1024:
        parser.error("Index exceeds the browser download/decode budget")
    write_atomically(args.output, compressed)
    print(f"{len(compressed):,} compressed / {len(payload):,} raw bytes")


if __name__ == "__main__":
    main()
