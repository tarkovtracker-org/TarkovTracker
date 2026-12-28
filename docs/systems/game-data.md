# Game data

Part of the [systems spec](./README.md).

## Tarkov.dev data integration

Game catalogs come from `json.tarkov.dev` through Tracker's adapters and overlay.
The scheduled producer prepares language-neutral catalogs once per mode and a
single string bundle per selectable API language. Production `/api/tarkov/*`
readers stream those prepared objects from `TARKOV_DATA`. The browser loads neutral
catalogs by mode and resolves display strings from its selected language bundle.

The mode slugs are `regular`, `pve`, and `pvp-season`, corresponding to internal
`pvp`, `pve`, and `seasonal`. Invalid mode values default to `regular`. The strings
route defaults an unrecognized locale to `en`. The 14 UI locales map to 13 API
languages, with Ukrainian using the English game-data bundle. Both lists derive
from `SUPPORTED_LOCALES` and `LOCALE_TO_API_MAPPING`.

### Provisional season modifier catalog

`/api/tarkov/season-preview` reads a revision-pinned standalone UNTAR Control
catalog from the overlay repository for the Seasonal Modifiers planner. The
artifact mirrors Tarkov.dev's `season` and `season_en` envelopes and carries
Battlestate's provisional source link. It may also carry optional `season_<language>`
tables (for example `season_de`) with the same keys as `season_en`; the planner reads the
table for the active UI language (region variants use their base language) and falls back to
English per key, and the server drops unusable tables and entries instead of rejecting the
preview. The browser loads it from a noindex
client-rendered document. Point suggestions only balance the published preview values.
The read-only Season 1 tab loads `/api/tarkov/kord-breach`, a frozen English snapshot
of Tarkov.dev's `pvp-season/season` and `season_en` from 2026-12-26. Its costs and
exclusions never enter the Season 2 planner. Returning modifiers reuse Season 1
artwork by explicit ID mapping. The S1 badge marks only modifiers whose cost and effect are
both unchanged (`unchangedPoints` in `seasonTwo.ts`). Other returning modifiers get an
S1 · changed badge that shows their Season 1 cost and effect. The 28 new icons in `public/img/seasonal-modifiers/untar-control/`
are 88×88 extracts from the [official Japanese UNTAR Control poster](https://x.com/jp_tarkov/status/2123415190238896212)
(Battlestate Games, November 19, 2026). The [original sheet](https://pbs.twimg.com/media/HXfin6oaEAA8P5h.jpg?name=orig)
is 2514×3506. Column centers are 119, 917 and 1715 pixels. Row centers start at
485 (global), 809 (positive) and 2214 (negative), spaced 119 pixels apart.
Only the art comes from this poster. Values and text still come from the preview.
Material Design Icons are fallbacks for unavailable artwork.

Guest Season 2 modifier plans are saved in the current browser. Signed-in
plans follow the account across browsers. When the account has never saved a
plan, the planner can copy a previous browser plan. An explicitly cleared
account plan stays empty. The planner shows saved modifiers that are present in
the current catalog and offers a retry if it cannot save a change.
Collapsed modifier groups are a display preference saved only in the current browser.
Search and filters show matches from collapsed groups.
Empty exclusions leave compatibility unknown. The fetch uses the existing server-only,
read-only overlay credential and rejects redirects. The isolate shares a pending read
and retains the validated immutable catalog for reuse.
This preview remains separate from the active-season `seasonalPerks` in
`/api/tarkov/editions`. Preview identifiers and unconfirmed exclusions never
flow into live season metadata. Update the overlay revision in the route when
the official provisional values change.

### Market snapshot

`/api/tarkov/market` holds flea and trader prices, flea restrictions, barters and crafts for one
mode. Trader offers keep their native `price` and `currency` beside `priceRUB`. It contains no
translatable text, so it needs no strings bundle. Crafts are derived from the
corrected hideout catalog. It is produced with the other catalogs, so prices are as old as the last
successful precompute run (normally up to 12 hours). If its sources fail or are empty, the release is
published without that mode's market entry and the run fails, so the other catalogs stay current.
`scannedAt` records when upstream last saw
each item on the flea market. Acquisition checks use the same 24-hour window as the average price.
Missing, invalid, future or older scans leave the price unknown. The snapshot retains historical prices.

No startup path loads it. [`useMarketSnapshot`](../../app/composables/useMarketSnapshot.ts) loads it
where a view asks.

[`listAcquisitionOptions`](../../app/utils/marketAcquisition.ts) applies the acquisition rules. Only
`eligible` is a usable source:

- A Found in Raid requirement accepts crafts only. Flea, trader and barter items are not Found in
  Raid ([wiki](https://escapefromtarkov.fandom.com/wiki/Found_in_raid)).
- A `noFlea` item has no flea offer even when upstream reports a price. The flea level is the higher
  of the global and per-item levels. The snapshot omits flea prices for banned items.
- Traders often sell, barter or craft a weapon or armor only as its default preset. Those sources
  are listed for the base item and name the `preset`. Upstream gives a preset reward no base item, so
  the item's `defaultPreset` is the only link.
- Missing data gives `unknown`, which is neither an offer nor a confirmed restriction. A craft with
  no declared task unlock is `unknown`, matching the catalog's `unlockState`.
- A recipe with an unreadable or zero-count ingredient is left out of the snapshot. An unreadable
  edition or quest item list stays absent and gives `unknown`. A list that an overlay patch replaces
  counts as read.

Verdicts cover an option's own gates. They do not price a recipe or check that its inputs can be
obtained. When `globalMaxTraders` is true, purchases and barters use maximum loyalty. Task gates
still apply. Otherwise the caller supplies trader levels.

### Supported languages

`cs`, `de`, `en`, `es`, `fr`, `it`, `ja`, `ko`, `pl`, `pt`, `ru`, `tr`, `uk`, and `zh`.

### Endpoints

| Endpoint                           | Scope            | Content                                                  |
| ---------------------------------- | ---------------- | -------------------------------------------------------- |
| `/api/tarkov/bootstrap`            | mode             | Player levels                                            |
| `/api/tarkov/tasks-core`           | mode             | Tasks, maps (including boss spawns), traders             |
| `/api/tarkov/tasks-objectives`     | mode             | Task objectives                                          |
| `/api/tarkov/tasks-rewards`        | mode             | Task rewards                                             |
| `/api/tarkov/hideout`              | mode             | Stations and crafts                                      |
| `/api/tarkov/items-lite`           | mode             | Minimal item projection                                  |
| `/api/tarkov/items`                | mode             | Full items                                               |
| `/api/tarkov/prestige`             | mode             | Prestige levels                                          |
| `/api/tarkov/editions`             | mode             | Editions, story chapters, seasonal perks                 |
| `/api/tarkov/season-preview`       | provisional      | Standalone UNTAR Control modifier preview                |
| `/api/tarkov/kord-breach`          | frozen, English  | Read-only Season 1 modifier archive                      |
| `/api/tarkov/map-spawns`           | mode             | Map spawn points                                         |
| `/api/tarkov/achievements`         | mode             | In-game achievement text and artwork for player profiles |
| `/api/tarkov/market`               | mode             | [Market prices, barters and crafts](#market-snapshot)    |
| `/api/tarkov/strings`              | API language     | Referenced strings for every mode, with English fallback |
| `/api/tarkov/tasks-import`         | mode, English    | Whole validated EFT import catalog                       |
| `/api/tarkov/extract-requirements` | all modes        | Overlay extract rules and cues                           |
| `/api/tarkov/overlay-status`       | complete release | Activated catalog manifest                               |
| `/api/tarkov/cache-meta`           | operational      | Browser purge marker                                     |
| `/api/tarkov/access-check`         | operational      | Browser clearance probe                                  |

`/api/tarkov/cache-meta` reads the durable timestamp of the last successful game-data purge.
During rollout, it can read the legacy audit log when the settings row is absent.

The twelve neutral datasets accept `gameMode`; their release keys have no language
component. `strings?lang=` covers all modes in one response. Fresh production catalog and strings responses carry
`Cache-Control: no-store`, `X-Cache-Status: PRECOMPUTE`, and `X-Catalog-Release`.
A last-good response carries `X-Cache-Status: STALE`. The development builder
returns `X-Catalog-Release: development` without a production timestamp or cache status. Overlay-bearing scopes also include overlay identity
headers. Bootstrap, map-spawns, and achievements are upstream-only and have no `dataOverlay`.

With `NUXT_CACHE_BYPASS_ENABLED`, a request using `cacheBust=1` reads the active
manifest and its object directly from KV, skipping the per-colo last-good copy.
This also suppresses stale fallback if KV is unavailable. The scheduled producer
is responsible for refreshing the authoritative release.

Every GET endpoint has an explicit HEAD counterpart. Unknown `/api/tarkov/*`
paths return HTTP 404 JSON with `Cache-Control: no-store` and stay within the API
namespace. The compiled Worker regression checks GET and HEAD for every route.

Story objectives in the editions catalog may include pickup map IDs, finite coordinates, and
visibility prerequisites. Older snapshots without these fields still work; the catalog does not
store player progress.

### Producer and reader

For a proposed alternative to per-request manifest reads, see the
[release-pinned catalog and API rules design](../catalog-edge-delivery.md). It is not deployed.

```mermaid
flowchart LR
    Upstream["json.tarkov.dev base envelopes"] --> Producer["Neutral catalog builder"]
    Overlay["Versioned neutral overlay"] --> Producer
    Producer --> Objects["36 mode catalogs and 3 objective count views"]
    Dictionaries["Upstream dictionaries and overlay strings"] --> Strings["13 referenced-key language bundles"]
    Objects --> Manifest["Complete release manifest"]
    Strings --> Manifest
    Manifest --> Reader["Nitro KV stream reader"]
    Reader --> Client["Neutral browser cache and localized view"]
```

The producer adapts the base envelopes while keeping declared translatable fields
as references. It applies mode corrections and overlay additions once. It gathers
references from the final adapted catalogs, resolves requested-language and English
fallback values on the server, and publishes only referenced keys in each bundle.
Upstream references include their mode and endpoint because equal upstream keys
can have different values across those scopes. Entity IDs and object keys stay
unchanged even when an upstream objective ID is also its description's string key.
`@tt:link` references preserve URL validation, `@tt:template:hand-over` captures
generated multi-item objective descriptions, and `@tt:override` binds a locale
field correction to its mode-specific fallback.

The producer gzips each JSON object, stores it under
`neutral-catalog-v1/<scope>/<sha256-of-uncompressed-JSON>`, and reads it back before
activation. `neutral-catalog-v1-manifest` names all 36 mode catalogs, three objective count
views, and 13 language objects. The reader fetches that manifest and streams the selected object
through decompression. A successful active release can reuse its compressed per-colo Cache API copy.
During a KV failure, an eligible last-good copy is served with
`X-Cache-Status: STALE`. Without one, a missing manifest or object returns 503. Production catalog
requests have no live upstream fallback.

`tasks-import` remains a separate whole English snapshot per mode, validated for
scope, bounded age, objective structure, and overlay identity. Import consumers
never assemble it from independently refreshed UI catalogs. See the release
procedure in [Overlay and precompute](./overlay-and-precompute.md#precompute-workflow).

### Browser cache and translation

IndexedDB schema 9 stores neutral catalogs under `neutral-v1` mode scopes and
objectives under `neutral-v2` mode scopes. String tables use `strings-v1` language scopes.
Numeric bootstrap data retains its existing mode-scoped cache. A localized view is materialized
for consumers, so existing name-based search, sort, filters, and component labels
operate on resolved strings. The original neutral data remains available for a
later language switch.

With the active mode's catalogs cached, the first switch to an uncached language
loads one `strings` response. Returning to a fresh cached language loads no game-data
responses. A purge, expired entry, missing referenced key, or mode change can require
refreshes. Concurrent string requests share work within the active owner and
scope. Aborted or superseded work cannot replace the new localized view.

The browser checks the existing purge marker before accepting hydrated metadata.
Purges invalidate string tables together with neutral data. A newly published
catalog whose references exceed an older cached table triggers a string refresh.
Startup and background work retain scope checks before applying results.

### Data layers and contracts

Game data passes through four layers; each consumer should state which one it reads.

- **Raw** — the upstream `json.tarkov.dev` payload, fetched by `app/server/utils/tarkov-json.ts`.
  Overlay task patches keep this shape for trader requirements (see
  [Overlay](./overlay-and-precompute.md#behavior-details)).
- **Adapted** — the client shapes in `app/types/tarkov.ts`, produced by the adapters in
  `app/server/tarkov-json/adapters/*.ts` (`app/server/utils/__tests__/tarkov-json.test.ts`).
- **Overlay-corrected** — adapted data after `applyOverlay()` (`app/server/utils/overlay.ts`,
  `app/server/utils/__tests__/overlay.test.ts`); this is what `/api/tarkov/*` serves for overlay
  endpoints.
- **Application-derived** — fields TarkovTracker computes after loading, not served by upstream.
  Task `alternatives` is one: upstream removed the field, and
  `app/utils/graphBuilder.ts` derives it from completion-triggered `failConditions`
  (`app/utils/__tests__/graphBuilder.test.ts`). The API gateway reads tasks without this
  derivation. See the [roadmap](../roadmap.md#data-and-progress) for the remaining cutover.

The `/api/tarkov/*` routes serve the app's game catalogs. The public progress API
on `api.tarkovtracker.org` has a separately owned contract defined by
[TarkovTracker-API/src/openapi.ts](https://github.com/tarkovtracker-org/TarkovTracker-API/blob/v0.2.0/src/openapi.ts) and described in [API](../api.md).

## Upstream fetching and translation

`app/server/utils/tarkov-json.ts` is the public entry point for upstream envelope fetching,
adaptation, timeouts, retries, and in-flight request deduplication. It re-exports the
implementation: `app/server/tarkov-json/client.ts` (URLs, envelope validation, retries,
deduplication), `app/server/tarkov-json/localize.ts` (translation paths),
`app/server/tarkov-json/fetchers.ts` (endpoint fetchers) and
`app/server/tarkov-json/adapters/*.ts` (schema adapters). The producer's neutral
path fetches base envelopes without their language dictionaries. String building
loads dictionaries separately and resolves every referenced key before publication.
The legacy localized path remains available to explicit English import and
server-rendered consumers during the migration.

- `DEFAULT_TIMEOUT_MS` is 12,000 per attempt and `DEFAULT_MAX_RETRIES` is 2.
- Backoff is bounded and concurrent identical URLs share their in-flight request.
- Translation JSONPaths are parsed as a limited grammar without evaluating code.
  Unsupported paths are reported. Neutral publication rejects unresolved references.
- Requested-language values take precedence over English fallback. Missing values
  cannot enter an activated strings bundle.
- Items-lite omits declared translations only for fields removed by its projection.
  Retained names and properties keep their declared references. Earlier projection reduces cold
  CPU while preserving localized response bytes, URL validation, fallback and full-catalog behavior.
- Upstream and localized overlay links pass `toTrustedGameLinkUrl` before rendering.
  Client link helpers check the same HTTPS host allowlist and use ID-derived
  tarkov.dev links when necessary.

The public item checklist and hideout requirements pages use one English table
per prerendered projection to resolve all referenced item, task, and station names.
The public projections and streamer Kappa response verify that catalogs and
strings come from the same release, then retry the whole bundle once on a mismatch.
Kappa reads the shared profile with the original viewer request, including its IP and authorization,
before accessing the neutral task, objective and edition snapshots. It reads English strings only
when the canonical Collector ID is missing, to identify Fence's Collector by name. Cached fallback
results also match the English manifest entry's key and size. The manifest is
reread on each authorized request. Each mode retains at most one prepared release (up to 6 MiB of
uncompressed source inputs), with only two edition/faction graphs per snapshot. Neither the English
table nor viewer progress is retained in this catalog cache. Stale fallback results are not admitted.
A persistent mismatch or unavailable edition catalog produces an unavailable response. During the first deployment,
prerender can also consume the preceding release's fully localized plaintext data.
Profile consumers resolve their catalogs before rendering.
After an admin purge, objective hydration accepts a response from the active
precomputed release when the request started in the current purge generation.
An older in-flight request or a stale fallback cannot repopulate that generation.
The public progress API is owned by TarkovTracker-API and has its own upstream
catalog cache and contracts.

## Local development and previews

A Nuxt development server without a KV binding uses `devCatalog` to run the same
neutral builders locally. Its strings request inventories every dataset and mode
concurrently so the builds share upstream downloads, but it still takes longer than
a production KV read. See [development setup](../contributing.md#development-setup) for using public
data or opting into overlay corrections.

Deployed previews use their dedicated `TARKOV_DATA` namespace. Seed a complete
neutral release and the three English import snapshots there with a reviewed
producer before testing catalog-dependent UI. Preview reads fail closed when
snapshots are missing. Production data bindings and credentials stay outside the
preview. See [preview data setup](./previews.md).

## Files and invariants

- `app/utils/catalogDatasets.ts` defines the dataset/language scope and manifest.
- `app/server/utils/neutralCatalog.ts` builds corrected neutral catalogs and strings.
- `app/server/utils/neutralOverlay.ts` verifies the sidecar and binds locale targets.
- `app/server/utils/serveCatalog.ts` serves the activated release.
- `app/utils/gameDataStrings.ts` collects and resolves value references.
- `app/utils/metadataLocalization.ts` shares language loads and creates localized views.
- `app/stores/useMetadata.ts` owns mode-scoped browser metadata and hydration.
- `scripts/precompute/catalog-release.ts` publishes verified immutable objects.
- `scripts/precompute/check-overlay.ts` certifies the complete served release and imports.

All browser game-data requests use `/api/tarkov/*`. The retired GraphQL API is outside
this data path. Production catalog handlers read prepared snapshots, and upstream
work stays in reviewed producers. The manifest is activated only after every
required scope passes its storage and provenance checks; the market scopes are
optional. The verifier requires all 52 scopes to be current and preserves failure
evidence for each import mode.
See the [task objectives API](../api.md#get-apitarkovtasks-objectives) for the counts view.
