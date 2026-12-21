# Release-pinned catalogs and API rules

**READY for design review only.** No production routing, object publication, new bindings or
client changes. The owner must approve the hosting, access policy, retention and cost envelope
before any rollout. Keep [today's reader](systems/game-data.md#producer-and-reader) operational.

## What would change

Today `scripts/precompute/catalog-release.ts` verifies gzip objects then activates the KV pointer.
`app/server/utils/serveCatalog.ts` checks the manifest even when a compressed per-colo copy exists.
Its public snapshot responses deliberately use `no-store`. Caching the moving `/api/tarkov/*`
URLs wholesale could mix releases, freeze a stale fallback or break operator refreshes.

Instead, let `app/stores/useMetadata.ts` resolve one small release descriptor per refresh and
fetch public neutral objects directly from a CDN-backed R2 custom domain outside Pages Functions.
Keep existing routes for old clients and rollback. First measure request counts, per-route CPU,
KV reads, transfer, error rate and p95 cold/warm load times for a complete producer cycle. Count
R2 writes, reads, stored bytes and cache misses against the same traffic, not just the CDN hit ratio.
If the savings do not justify a second origin, keep KV.

## Proposed wire contract

| Resource                                         | Identity and policy                                                                                                                                                                                                                                     |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/tarkov/releases/current`               | Small validated pointer with `schema`, `releaseId`, `completedAt`, `overlaySha` and manifest digest. `no-store`; one per refresh, not per object. No arbitrary origin URL.                                                                              |
| `/catalog/v2/releases/<releaseId>/manifest.json` | Immutable descriptor. `releaseId` is SHA-256 of the canonical manifest bytes, excluding the ID itself. Contains the timestamp, overlay SHA, schema and full scope map.                                                                                  |
| `/catalog/v2/objects/<sha256>.json`              | Digest of the uncompressed UTF-8 JSON. Per-scope manifest entry contains digest and decoded byte length. Derive the URL from the fixed origin plus digest. Serve gzip as JSON with `Content-Encoding: gzip`; verify decoded bytes, not transport ETags. |

Only allowlisted public neutral scopes: 11 datasets × three modes, three objective count views
and 13 language bundles today. Derive the list and size bounds from `app/utils/catalogDatasets.ts`.
Do not include user data, internal rule inputs, private overlay sources, import-only payloads,
preview data, diagnostic routes, status endpoints or refresh requests. No user-specific query,
cookie or authorization key. Never let arbitrary paths select a bucket key.

- **Producer:** dual-publish from the same validated build into an isolated public-data bucket.
  Use create-only writes, verify existing objects on reuse, stream-read back, cap compressed and
  decoded lengths, verify digest, JSON schema and full scope coverage. Publish the manifest last,
  verify it through the intended delivery path, then advance the pointer with a serialized writer
  that rejects older releases. A failed upload or validation leaves the prior pointer intact.
  Keep the existing KV release independently usable; do not couple its activation to the trial.
- **Edge:** only the approved origin and immutable public paths get cache eligibility. Use
  `public, max-age=604800, immutable` for verified successful objects and manifests. Never cache
  missing objects, errors, redirects or partial responses as complete objects. Verify those
  policies on the actual R2/CDN route, including negative caching, before enabling clients.
  Allow only approved app origins for credential-free CORS and test warm variants. Keep preview
  separate. No public development endpoint or alternate bucket alias. Apply the same access and
  rate policy as the [clearance rollout](tarkov-clearance-rollout.md); stop if a separate host
  would bypass it or require unsupported credentials. Do not change existing Pages routes.
- **Client:** pin the descriptor for the entire refresh, including language switches and lazy
  loads. Require a known schema, bounded age (at most seven days), matching digest, expected
  scope and size. Verify before committing a complete generation to IndexedDB. Derive release
  and overlay identity from the manifest, not shared object headers. Never mix old strings,
  tasks and objectives. On failure retry the pointer once, then fall back as a whole to the
  existing reader or a compatible bounded last-good generation. Preserve current unavailable
  behavior when neither works. Leave explicit bypass, server projections and imports on KV.
- **Retention:** retain every object referenced by a live or rollback manifest. Keep retired
  releases for at least 14 days after last reference and through the rollback window, whichever
  is later. Audit reachability before any separately approved cleanup. Never overwrite a digest.

## API: replace two runtime dependencies separately

1. **Publish a private rules artifact per mode.** Build `rules/v1/<releaseId>/<mode>.json` from
   the same release, with a separately verified private manifest recording digests, sizes, schema,
   overlay, evaluator version and mode. Include normalized task references/requirements, objectives,
   rewards, hideout levels, edition exclusions, story and prestige dependencies. Preserve the
   API's existing IDs, ordering and defaults. Validate `pvp → regular`, `pve → pve` and
   `seasonal → pvp-season` independently. No progress, preferences or account identifiers belong
   in these objects. Do not expose the private manifest through the public bucket.
2. **Read in the API Worker.** Use a separately approved read-only delivery path. Pin one complete
   validated bundle per request, with bounded isolate reuse keyed by release, mode and schema.
   Replace `src/services/tarkov.ts` loads of `json.tarkov.dev` first. Retain the existing reader
   behind a rollback switch. Refresh catalog identities on release changes and keep task aliases
   as an independently versioned input. Invalidate conditional validators when either changes.
3. **Evaluate locally.** Extract the pure evaluation used by `app/server/utils/mapQuestAvailability.ts`
   and `app/utils/tasks/availability.ts` into a versioned shared contract, not a second hand-written
   rules engine. Precompute static indexes, not player-specific active IDs. Apply sanitized current
   progress, mode, edition, faction, level, prestige, traders, story, completions and manual state
   per request. Preserve `tasks_require_trader_levels` lookup/default semantics from the internal
   route; require a separately reviewed data contract if not already available. Do not assume a
   preference or reuse prior results when it changes. Preserve existing failure semantics.
4. **Prove parity before removal.** Compare ordered public response bytes, ETags, active task sets,
   errors and conditional responses on pinned fixtures across all modes, solo/team, missing data,
   season changes, aliases, hidden tasks, editions and both trader settings. Include stale, corrupt,
   truncated and mixed-release fixtures. Run `pnpm run check:progress-contracts` and
   `pnpm run verify:api-parity` against the reviewed API pin and the API suite including workerd.
   Shadow only on approved staging; report aggregate mismatch counts, never profiles. Require zero
   unexplained differences and no CPU or latency regression over a release transition.
5. **Retire last.** Switch `src/services/map-availability.ts` only after local evaluation passes.
   Demonstrate zero legacy requests over two full producer cycles and verify all deployed consumers,
   including rollback builds. Only then propose separate removal of `/_internal/map-quest-availability`,
   its routing/tests and service token. No token, binding or route changes in this design.

## Rollout and reversal

Use isolated staging first. Test two releases sharing an object, a failed publish, concurrent
activation, a pinned old tab, cold and warm reads, language/mode switches, a missing object,
CORS and policy parity on every hostname. Verify the CDN serves warm object hits without a Pages
invocation. Compare equal-volume windows across at least two producer cycles. Require lower total
cost, no cross-release reads and no regression in errors, p95 or freshness before expansion.

On a mismatch or cost regression, switch the API consumers back first, then the browser to the
existing reader. The normal publisher rejects older releases. To restore a previous verified
release, require separate operator authorization and serialize the rollback through the same
writer as activations. Pause new activations, drain pending publishes and verify the active
pointer still matches the release being rolled back. Abort on mismatch. Verify the restored
pointer through the delivery path before resuming publication. Keep prior objects reachable.
Do not purge shared immutable objects to roll back a pointer. Record releases and aggregate results
before considering another trial.
