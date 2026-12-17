# Refresh the browser raid server region index

| File                       | Purpose                                          | Run by                                      |
| -------------------------- | ------------------------------------------------ | ------------------------------------------- |
| `build-ip-region-index.py` | Derive a compressed IPv4 country/US region asset | Maintainer, manually with the command below |

The input is the [DB-IP IP to City Lite monthly CSV archive](https://db-ip.com/db/download/ip-to-city-lite),
licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the
[asset notice](../../public/licenses/raid-server-region.md) and the link displayed on Maps.
DB-IP's Lite data has reduced accuracy and coverage; none of this estimates ping.

The December 2026 input, `https://download.db-ip.com/free/dbip-city-lite-2026-12.csv.gz`,
has SHA-256 `2abbd3e236894e0ac2e4c618da9a9eb107409a9a672dc6cdb23537bb08882584`.
The vendor's published SHA-1 for the decompressed CSV is
`34c215775b442c5e292d0fcf30444ba6aa3b9046`. Check the vendor's digest before recording a new SHA-256.
The `.bin` suffix is deliberate: servers may automatically mark `.gz` as HTTP Content-Encoding,
which makes a browser unwrap the payload before the application's bounded decompression step.

```sh
python3 scripts/raid-server/build-ip-region-index.py \
  dbip-city-lite-2026-12.csv.gz \
  2abbd3e236894e0ac2e4c618da9a9eb107409a9a672dc6cdb23537bb08882584 \
  public/raid-server/db-ip-2026-12.v1.bin
```

The format is gzip-compressed, with an unsigned-varint length followed by UTF-8 JSON labels
(`[country, usRegionOrEmpty]`), then ordered unsigned-varint triples of
`[startMinusPreviousEndPlusOne, endMinusStart, labelIndex]` (the first previous end is -1).
The generator preserves IPv4 gaps and merges only adjacent rows with identical projected labels.

Check the dataset quarterly when maintaining Live Sync. To refresh, replace the immutable filename,
update the sole fixed URL in `app/features/maps/utils/eftRaidServerRegion.ts` and this notice/digest, run the
index tests and map privacy smoke check, then review the asset size budget before merging. Never add
a request whose URL, headers, or body depend on the user's endpoint. The build never downloads this
data; the reviewable refresh is done separately from CI.
