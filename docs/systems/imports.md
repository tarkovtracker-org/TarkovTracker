# Progress imports

Part of the [systems spec](./README.md): summary, flow, files, and invariants per system.

## Guided progress setup

The Dashboard Getting Started card (for accounts without substantial tracked progress) and the Help
menu link to `/setup`. Setup uses the same import controls and confirmation rules as Settings,
reusing `DataManagementCard` with restore-only mode.

Players choose between **Quick import** (starting with Tarkov.dev profile import, which detects
the game mode from the profile URL and imports level, faction, edition, prestige, skills, and earned achievements,
followed by optional EFT game logs), **Set up manually / Fresh wipe** (mode selection, account-wide
game edition, and per-mode faction, level, and PvP/PvE prestige), or **Restore a backup** (which
jumps straight to the ready summary after restore). If Tarkov.dev is skipped on the import path,
setup automatically falls back to the manual profile step. The browser remembers the active path,
step, imported modes, and outcomes per account on that device. Import files, previews, and unsaved
catch-up selections stay in memory. Setup warns before leaving the route, closing the tab, or
reloading with an unsaved catch-up selection. After a backup restore, opening an import from the ready
summary continues through that import's setup steps.

Profile changes stay open for retry if the selected primary mode fails to load or the save is
unconfirmed. Retrying a stale Tarkov.dev profile uses the game mode selected for the original request.

Optional quick catch-up organizes manual edits into **Quests**, **Traders**, and **Hideout** tabs.
Quest search filters to the active mode's PMC faction, supports trader filters and direct Active or
Completed actions, and suggests explicit completion-only prerequisite chains without crossing story
routes. Choosing a hideout station level adds missing lower tiers; setup previews enabled hideout
prerequisites via `describeBlockedHideoutTiers` (including planned quest skill rewards and trader
loyalty drafts), displays the exact unmet station, trader, or skill requirements, and offers a
one-click helper to include missing prerequisite stations. Setup waits for task objectives and
rewards before saving completed quests or hideout tiers. If a manual save fails, the player can
retry or confirm continuing to the summary, which reports an unconfirmed cloud save when applicable.
The ready summary shows configured progress,
offers optional cloud sign-in for guests, and links to Dashboard, Tasks, Needed Items, and
TarkovMonitor.

Hideout and Trader Overview use the same effective standing for the active mode. Setup
evaluates planned quest reputation and manual loyalty together without saving the draft.
Saved upgrades are not removed based on unresolved automatic standing during catalog loading.

## Stash screenshot import

Needed Items → Import items from a screenshot reads one PNG, JPEG, or WebP on the device. Players
drop, paste (Ctrl+V or the clipboard button) or choose the image, check the detected items, then
pick how to save them. A dedicated worker decodes bounded pixels, detects grid regions, and
calls RatEye-TS to match item artwork and short names against static, hashed catalog shards. Screenshots,
pixel features, and corrections are neither uploaded nor persisted. The save contains
reviewed requirement counts, an image fingerprint, and an idempotency key.

**Try demo screenshot** loads the bundled, user-supplied 2560×1440 screenshot through the same
worker and review/preview flow. Demo counts cannot be saved. Choosing a personal screenshot
leaves demo mode; a late or cancelled demo download cannot replace that selection. The original
PNG is at `public/img/demos/stash-1440p.png` and is also the offline regression fixture.

### Read-only window capture

**Scan stash window** opens a separate read-only review in browsers that can identify a shared window.
Screenshot import is available regardless of window capture support.
The player selects the Tarkov window in the browser picker. The dialog previews it locally
without audio. **Scan current view** freezes one frame and sends it through the screenshot
recognition worker. Players can confirm or correct detections and see the same sell advice.
**Scan another view** clears that review and returns to the live preview using the same share.
Stopping the share releases the capture while preserving any open review. Closing the dialog
releases both. Window scans have no progress save step, so rescanning overlapping views
cannot add duplicate counts.

### Read-only item-use summary

The scan review shows **No tracked requirements** under the screenshot: confirmed items with no
remaining use. The list starts collapsed for screenshot import. It is scoped to the selected mode,
visible screenshot and the loaded task and hideout catalog. Story chapters and Seasonal perks
have their own requirements and are outside this view.
It reads the full metadata catalog rather than the filtered Needed Items/import target set.
Unfinished tasks protect accepted alternatives, later/conditional quests, required keys,
weapon-build components, item categories and equipment. Unfinished hideout modules protect
their requirements.
Collected counts never establish a physical surplus. No surplus recommendations are made.

Only settled identities and valid known unit counts can appear. Excluded/empty, unknown,
overlapping or duplicate-key observations do not contribute; distinct observations of one item
are grouped once. An item referenced by any remaining requirement stays protected regardless
of its FIR status or observed amount. A completed task/objective or built hideout module may
release its cataloged use; merely filling its count does not. Missing/changing requirement data
withholds the answer. Unfinished tasks with empty objectives, untyped objectives or unmapped
item objectives are reported by quest name. Changing the game mode withholds the sell view
until the importer is reopened. If a pending weapon build requires an item category, only items
with known categories outside all such requirements are eligible for advice. A quest objective
marked quest-inventory-only can stand without an exact item template. Ordinary item, equipment, key and craft-input references still protect stash items.

The panel only reads state: it does not plan, allocate, fetch prices, save counts, or upload
screenshots. The normal review, selected-target preview and explicit save are unchanged.

### Review and allocation

- Recognition scores route review attention; they are not probabilities. Uncertain identities
  and unread stack counts need correction. Quantities are units, never durability or remaining
  uses.
  FIR comes from the found-in-raid checkmark: each region's bottom-right corner, including the
  spot above a stack or uses count, is correlated with the measured mark (`firMark.ts`). Only a
  clear mark sets FIR. Every other region starts as FIR unknown, including items without the
  mark, covered marks and slots under 40 px; unknown FIR can fill only non-FIR requirements.
  The review shows unknown as Not FIR; players can choose FIR or Not FIR for any row.
  Totals above 1,000,000 units per item block Preview until quantities are corrected.
- Grid detection also accepts a grey border beside a brighter coloured item frame (newer
  clients at 1440p) and a ridge up to `pitch / 40` pixels off its lattice line (JPEG blur).
  Short-name text is compared both as captured and two template rows lower, where in-game
  labels sit relative to Tarkov.dev icons.
- A suggestion is confident on its combined score, or on one decisive signal when the other is
  spoiled: art of at least 0.97 that leads every other candidate's art by 0.3 (a label the game
  renders differently), or a label of at least 0.93 that leads by 0.12 (a tinted or modded
  weapon). Items that share an icon or a short name tie on that signal and stay uncertain.
- Stack counts are read from the bottom-right corner (`stackCount.ts`): right-aligned digits
  across the full inner width of the item, matched against digit shapes averaged from catalog
  labels. A clear corner, or a FIR mark in the corner itself, means one item. Look-alike digits
  (0, 5, 6, 8 often), slashes as in `10/10`, other ink near the count, another digit on its
  baseline (a spaced thousands group), a count within 3 template px of the cell's left edge,
  and slots under 48 px leave the amount for the player. A count above the item's stack size
  is ignored, and a plain number other than 1 on an item that cannot stack sends the row to
  review.
- Every uncertain or unidentified item blocks Continue, even when none of its suggestions is
  needed. A top-five shortlist cannot establish that an item is irrelevant. Unread or invalid
  quantities also block, including an impossible count on an otherwise confident suggestion.
  Settled items without a current requirement appear under "Not needed" and stay out of the
  totals. The one unconfirmed case that also does is described under printed-name omission below.
  Confirming the item and amount or explicitly excluding the region settles review.
- The review filters rows into To check, Confirmed, Not needed and All. Suggestions are limited
  to candidates scoring at least 0.5 and within 0.08 of the best, and drops one that trails the best
  by 0.05 on both art and label (`app/utils/stashScan/suggestions.ts`); on a blue background that
  changed the evidence, conflicting tints are hidden. Search still covers the whole catalog, and
  suggestions never decide whether a row needs review.
- The two Black Division gear crates share art and label. They settle as one reading when
  neither is importable (`app/utils/stashScan/visualGroups.ts`), and stay separate choices otherwise.
- Users can search the indexed catalog, exclude regions, split merged detections, and draw a
  manually sized item region when detection fails. Keyboard users can enter region coordinates
  and slot dimensions. Regions and split parts must be at least 8 pixels wide and high.
  Redrawing replaces overlapping regions; quantity corrections preserve requirement selections.
  Redrawn or split rows get fresh review state even when their bounds stay the same; untouched
  rows retain their corrections.
- Each import updates explicitly selected requirements using the existing Smart Fill
  priority/allocation policy, in one of two player-chosen modes:
  - **Set counts from screenshot** (default) replaces each selected requirement's count with its
    allocation from the screenshot. Re-running it with the same totals is idempotent. Decreases
    require confirmation.
  - **Add to current counts** fills only each requirement's missing units on top of its current
    count (`distributeItems(..., { additive: true })`). Counts never decrease. Repeating it with
    another screenshot of the same items adds again; the identical-file receipt check below is
    the only duplicate protection.
- Both modes allocate physical observations once across the selection. A hideout part ticked
  complete without a stored count counts as full, as on the Hideout page, so add mode skips it
  and set mode shows any lower count as a decrease. The save step shows the live
  per-requirement before/after counts for the chosen mode. Save snapshots those numbers before
  reading the cloud baseline and refuses to send anything different. Any change to the
  decreasing requirements clears the decrease acknowledgement.
- Unobserved items and unselected requirements remain unchanged. Completed tasks/modules,
  teammate-only needs, weapon builds, alternative-item objectives, and non-handover task
  objectives are excluded. Closed containers and off-screen inventory cannot be inferred.
- Scanning is available to guests, but saving requires a signed-in, synchronized account.
  Saving fixes the owner, game mode, active season, import mode, selected targets, and progress
  snapshot. If another device changed progress first (`baseline_changed`), the dialog
  reconciles, refreshes the shown counts and asks the player to save again. A screenshot
  imported before a progress reset (`progress_reset`) cannot be saved again while its receipt is
  retained (100 imports, 90 days), so the dialog explains that and disables Save instead of
  looping. That block survives failed refreshes and later recovery retries. Other conflict reasons
  reconcile and allow a fresh save with a new import ID.

### Persistence

`commit_stash_item_import` locks the owner's account and destination mode, checks the full
expected JSON snapshot, validates bounded count updates, and saves counts and receipt in one
transaction. A changed destination rejects the preview. Replayed import IDs return the live
progress snapshot; identical pixel fingerprints are recognized within the same mode/season
and reset epoch. Receipts retain the latest 100 imports per account. They are usable for 90
days; expired rows are pruned lazily on a later import call and may remain stored until then.
Set-counts mode does not inflate counts even after receipt expiry or a differently compressed screenshot.
The RPC always writes absolute counts; add mode computes them in the browser from the
snapshot the RPC checks, so a stale baseline is rejected rather than added to.
Commit and receipt lookup share an owner-scoped limit of 60 calls per minute, enforced before
request hashing and owner locks. Replays, duplicates, and conflicts also consume this budget.

The migration also rejects an exact pre-import objective record arriving through stale
ordinary sync while its receipt remains retained. New timestamped manual edits and explicit
reset epochs remain valid. This guard is intentionally import-specific, not a replacement
for the general sync merge policy. It hashes only changed objective keys and uses indexed
receipt containment, preserving protection from older retained imports. Receipt lookup is
owner-only; raw receipts are private.

While reconciliation is required, ordinary sync rejects detached imperative snapshots with
`null` and a warning; callers must merge changes into the store and retry after reconciliation.
It never silently substitutes the store for a caller-supplied detached snapshot.

### Files and validation

- `app/features/stash-import/` — review, selection, preview, and save adapter.
- `app/workers/stashScan.worker.ts`, `app/utils/stashScan/` — local decoding, catalog loading, and worker integration.
- [RatEye-TS](https://github.com/tarkovtracker-org/RatEye-TS/tree/v0.2.0) — browser recognition for grids, items, FIR badges, and stack counts.
- `scripts/stash-scan/build-index.ts`, `public/stash-scan/` — offline catalog build and assets.
- `supabase/migrations/20261115033731_commit_stash_item_import.sql` — atomic save and receipts.
- `supabase/tests/database/stash_item_import.test.sql` and
  `scripts/checks/stash-item-import-concurrency.mjs` — transaction and real-lock regressions.

Modified weapons occupy a different number of slots than their catalog picture, so their
shard is the wrong size. For cells that would stay in review, the worker fetches one
content-addressed `labels-*.bin` asset (short-name vectors of the upstream Weapon category,
built from the shard templates) and compares the visible short name across widths. It applies
only when that reading beats every same-size text score. Such cells always require review, keep
every exact ID that shares the label, and preselect nothing when more than one does. The reader
abstains on close competing labels, covered or blurred text, and unusual screenshot scales. Grid
detection is unchanged by this reader, so an undetected cell still needs a drawn region. The labels
asset is optional: if it cannot be loaded or validated, the scan keeps its matched cells for review.

The worker passes `lockOverlay: true`, so striped, padlocked cells are corrected before matching.
It also passes catalog background colors: a blue tint can rank a blue item above a yellow one, and
such rows always require review. Promo containers are left out of matching
(`app/utils/stashScan/stashCategories.ts`) but remain searchable.

An unconfirmed cell is left out of review and of the import only when the label-only reader
accepted its printed name, its slots are at least 62 px (1080p or larger), and
nothing required prints that name, a named variant of it, or a name one character away
(`app/utils/stashScan/omission.ts`). "Required" covers the items of unfinished hideout levels and
task objectives, including find, plant, mark and use items, weapon-build bases, parts and part
categories, and keys, plus everything the import can write. It excludes multi-item sale pools and
weapons or gear that only qualify a kill or an extract. Nothing is omitted while task or hideout
data is incomplete, or after the game mode changes. When a requirement names item categories, the
full item catalog is loaded first and nothing is omitted until it arrives. Required names come from both the offline
catalog and live item data. Confirming or choosing an item overrides the omission.
Only weapons have label templates, so other ambiguous items stay in review.

Rebuild assets with `pnpm stash-scan:build-index` using the current `json.tarkov.dev` regular
item catalog and English names. Remote grid images come only from `assets.tarkov.dev`. A pinned
local supplement for Pile of meds is also indexed, retaining the original upstream template.
It uses the same artwork with current cache framing and a separately rendered label, avoiding
bright art strokes contaminating the old label features. Provenance and reproduction are in
[`scripts/stash-scan/references/README.md`](../../scripts/stash-scan/references/README.md); the
builder verifies the supplement's hash before decoding it. No game files or fonts are read at
runtime. The manifest lists items with unusable templates; they remain available for manual correction.
The manifest lists one item, missing ID and shard per line, so rebuilds diff by entry; it is
listed in `.prettierignore` to stay that way.
Each shard is written to a temporary file and atomically replaced; the manifest is replaced last,
so an interrupted build preserves the last complete index. Successful publication prunes only
obsolete content-addressed shard files; icon downloads are streamed with a 4 MB limit.
Cached images and ETags are replaced atomically, with the complete image published first.
An exclusive `public/stash-scan/.build-lock` directory covers the whole build, including cache
writes and shard pruning. A second builder fails with `EEXIST`. The lock's `owner.json` records
the hostname, PID and acquisition time for recovery after an interrupted process. Locks never
expire automatically: elapsed time or PID reuse must not let a second build steal an active lock.
For recovery, inspect `owner.json` inside that lock directory on its recorded host, verify
the owning process has exited and no other catalog builder is using this output, then delete
only `owner.json` and the now-empty `.build-lock` directory. If the owner file is missing or
incomplete, establish that all builders using this output have stopped before removing it.
When ownership cannot be verified, leave the lock intact. Do not recursively remove the output.
Feature version 2 recenters cropped rotated-label templates.
Catalog files are content-addressed and loaded by detected slot size. This first catalog is
English and regular-mode based; mode-exclusive items absent from it cannot be identified.
Accuracy across languages, game updates, compression, UI scaling, and tooltips must be
measured with representative labeled screenshots. Synthetic parity does not prove it.
`scripts/stash-scan/screenshot.test.ts` detects the full grid in the unmodified demo PNG, then
uses the real catalog shards to match and count the five documents at their detected cells.
It also checks current meds matching, the old-reference skip regression, flash-drive ambiguity,
and scaled/JPEG copies. The PNG is a calibration fixture, not held-out accuracy evidence. The
checked-in original is never recompressed by the test.

### Recognition comparison with native RatEye

TarkovTracker keeps the same review and persistence workflow with RatEye-TS. The checked-in
screenshot tests exercise the released package. Native RatEye uses OpenCV inventory and
template processing, can use the cursor and hover geometry for single-item scans, and can
verify an exact catalog short name with Tesseract. RatEye-TS finds grid regions across the
frame and compares artwork and rendered label features against catalog templates. It reports
candidate rankings, Found in Raid (FIR) evidence, and stack counts for review. The two engines
have different geometry, identity, and abstention rules. Report a capability as unsupported
when the tested native revision cannot produce it.

Compare pinned engine revisions on the same captures with a frozen catalog and template
bundle for each engine. Run whole-frame detection separately from identity recognition on
supplied rectangles. Label item IDs, bounds, empty cells, visible FIR badges, and rendered
stack counts. Include ambiguous artwork, rotated icons, wishlist and hover tints, raised and
obscured badges, different scales and languages, and JPEG compression. Keep captures and
labels local and share aggregate results by category. Reserve a set of entire captures for
held-out evaluation so crops of one screenshot cannot enter both calibration and evaluation.

For every revision, report matched-region precision and recall, exact top-1 ID among
auto-accepted items, top-5 recall, the wrong auto-accept rate and review rate, separate FIR
precision and recall on visible badges, and exact stack-count accuracy and abstentions.
Report sample counts and p50 and p95 cold and warm browser timings on the same machine.
Start with exact-label verification on the ambiguous-item cases where native RatEye resolves
the correct item. Adopt a candidate only when held-out exact-ID accuracy improves at the
same or lower wrong auto-accept rate, the known ambiguous controls still prompt review, and
FIR false positives, stack-count errors, and p95 browser time stay within the baseline noise
measured on repeated runs. Consider rotated or tinted template changes using the same
protocol when the category breakdown shows a remaining gap.

### Rollout and rollback

Apply the additive migration before deploying the importing frontend. To roll back the feature,
restore the previous frontend and retain receipts and the stale-sync guard so older queued writes
cannot undo completed imports. No data backfill or destructive down migration is required.

If the RPCs must also be disabled, ship this as a reviewed forward migration through the normal
deployment pipeline. Revoke both public wrappers and private implementations; do not drop the
trigger or receipt table. The database regression suite rehearses denied calls, preserved progress,
and restoring the grants by rolling back the rehearsal transaction.

```sql
BEGIN;
REVOKE EXECUTE ON FUNCTION
  public.commit_stash_item_import(text, integer, uuid, text, jsonb, jsonb),
  private.commit_stash_item_import(text, integer, uuid, text, jsonb, jsonb),
  public.get_stash_item_import(text, integer, uuid),
  private.get_stash_item_import(text, integer, uuid)
FROM authenticated, service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
```

## Tarkov.dev profile import

**Summary.** Settings → Data Management lets a user import their in-game profile (level derived
from cumulative XP, skills, faction, prestige, edition guess, and earned achievements) from
tarkov.dev's player-profile snapshots on the players.tarkov.dev host (the `profile/{aid}` path for
PvP, `pve/{aid}` for PvE, and `pvp-season/{aid}` for Seasonal, each with a JSON suffix). Profile
URLs fix the target mode, so Seasonal snapshots write only into active Seasonal progress.
Achievement imports add earned achievements to the selected mode's checklist after confirmation.
Missing or empty achievement data leaves existing checklist progress intact. Opening the matching
player page on tarkov.dev is the documented refresh workflow (Turnstile-guarded there). Refetching
here retrieves the saved snapshot, which can lag behind live in-game progress. Snapshot freshness is checked independently, and propagation
timing is not guaranteed.
The upstream sends no CORS headers, so the browser cannot fetch it directly — everything goes
through the Nitro proxy `/api/tarkov-dev/profile`, which layers cost and abuse controls.

### Flow

1. Client (`useTarkovDevImport.parseProfileUrl` or `parseProfileModes`) resolves the pasted URL
   (and optional comma-separated `modes=pvp,pve,seasonal` list for the same `tarkovUid`) to the
   upstream JSON URL(s), checks the per-profile client cooldown (localStorage, default 60 min after
   a confirmed import, `NUXT_PUBLIC_TARKOV_DEV_IMPORT_COOLDOWN_MINUTES`), obtains a Turnstile token
   when a sitekey is configured, and calls the proxy with `retry: 0`. Multi-mode requests share one
   Turnstile verification and rate-limit check, returning per-mode `ok`, `stale`, `not_found`, or
   `error` entries using the exact same per-mode cache, validation, and freshness checks.
2. The proxy enforces, in order: a pre-verification per-IP rate limit when Turnstile is configured,
   Turnstile verification (production requires `NUXT_PUBLIC_TURNSTILE_SITE_KEY` and
   `NUXT_TURNSTILE_SECRET_KEY` to be paired; siteverify availability failures fail open), then the
   hourly per-IP limit. Without Turnstile, the normal minute limit runs in the first position. The
   separate `tarkov-dev-profile-verification-rate`, `tarkov-dev-profile-rate`, and
   `tarkov-dev-profile-hourly-rate` buckets use the DO binding when available. The shared edge cache
   follows (`tarkov-dev-profile` prefix,
   default TTL 15 min, `NUXT_TARKOV_DEV_PROFILE_CACHE_TTL_MS`; upstream 404s are negative-cached
   for 60 s).
3. On cache miss it fetches upstream with the shared User-Agent, which identifies the deployment
   using the origin from `APP_URL` (or `CF_PAGES_URL`). Missing, malformed, and local addresses
   retain the upstream `https://tarkovtracker.org` identity. With `?fresh=1` (sent by the
   client for explicit refetches and automatically after a stale rejection), serving from cache is
   skipped; the cache is still read to obtain the ETag for conditional `If-None-Match` revalidation.
   A `304` re-stamps a fresh cached entry without extending a payload that fails the freshness gate.
4. The freshness gate rejects payloads whose `updated` field is older than
   `NUXT_TARKOV_DEV_PROFILE_MAX_UPDATED_AGE_DAYS` (default 7, `0` disables) with a structured
   `422 profile_stale` error unless the user explicitly opts in with `?allowStale=1` after seeing
   the stale-profile recovery prompt. Ordinary successful responses get
   `Cache-Control: private, max-age=<ttl>` so repeat clicks are served from the browser cache;
   explicit `fresh=1`, `allowStale=1`, and all error paths stay `no-store`.
5. The client parser surfaces `updated` as `updatedAt`; the preview UI shows the snapshot date and
   warns when it is 2+ days old. Structured error codes (`profile_stale`, `profile_not_generated`,
   `rate_limited`, `cooldown_active`, `turnstile_failed`) map to localized, actionable messages.
6. When a PvP/PvE profile reports a higher prestige than that mode's tracker level, the preview
   (`TarkovDevPrestigeChoice`) stops and asks. **Archive** (signed in only, typed `PRESTIGE`
   confirmation) archives the current run straight to the profile's level, which stamps
   `prestigeStartedAt` with the archive time (the copy tells players to move it earlier if they
   prestiged earlier), and then applies the profile to the fresh run. If the import fails after
   that mode's archive committed, the error code `archived_import_failed` says so; a retry does
   not archive again because the levels now match. A batch tracks archives per mode, so a mode
   that archived and saved does not turn a later mode's failure into `archived_import_failed`.
   If the tracker's prestige level changes during the confirm (another device), the import
   stops before applying the affected mode and reports `prestige_changed` (or
   `archived_import_failed` when that mode's archive already committed). Modes an earlier step of
   a batch already applied stay applied. **Update the number** keeps current progress and
   clears the stored start time, since it described the previous level. The composable refuses
   single and batch confirms until every mismatched mode has an answer. A lower in-game prestige
   shows a warning and keeps the previous lowering behavior.

### Files

- `app/server/api/tarkov-dev/profile.get.ts` — proxy: limits, Turnstile, cache, freshness gate
- `app/server/utils/turnstile.ts` — siteverify wrapper (fail-open on availability errors)
- `app/utils/tarkovDevProfileSource.ts`, `app/utils/tarkovDevProfileParser.ts` — URL resolution and
  profile link generation, payload parsing (`updatedAt`), and localStorage cooldown bookkeeping
- `app/features/settings/useTarkovDevImport.ts` — client flow, cooldown check, error-code mapping,
  automatic `fresh=1` retry after a stale rejection
- `app/composables/useTurnstile.ts`, `app/utils/turnstileKeys.ts` — widget lifecycle + test keys
- `app/features/settings/TarkovDevImportCard.vue` — import UI, snapshot age, cooldown countdown,
  rendered by `app/features/settings/DataManagementCard.vue`
- `docs/rate-limiting.md` — limiter ownership for this route

### Invariants

- The browser never fetches `players.tarkov.dev` directly (no upstream CORS); the proxy is the only
  path, and it never talks to the api-gateway Worker or its daily token quotas — the rate-limit
  buckets are route-specific.
- The shared outbound User-Agent identifies this deployment using the origin from `APP_URL` or
  `CF_PAGES_URL`; missing, malformed, and local values retain the upstream
  `https://tarkovtracker.org` identity.
- A minute-scale limiter always runs before siteverify or any cache/upstream access. When Turnstile
  is enabled it uses the verification bucket, so invalid tokens cannot hammer siteverify while the
  hourly admitted-request quota remains reserved for verified traffic.
- Turnstile enforcement is keyed on the server secret being configured; production config requires
  the public sitekey and private secret together, so the client cannot submit before its widget is
  ready. Without the pair the route behaves as before (no token required). Siteverify availability
  failures allow the request; explicit verification failures reject it with `403 turnstile_failed`.
- Siteverify responses are pinned to the canonical `APP_URL` hostname, so a token minted on another
  origin is rejected with `hostname-mismatch`. Cloudflare's test secret is exempt because it
  reports `example.com` for every origin; it only validates test-key tokens, never production ones.
- Cached and upstream `200` payloads must pass the import profile schema before use. Cumulative
  `info.experience` must be a nonnegative safe integer (zero is valid); negative, fractional,
  non-finite, or imprecisely represented XP is rejected before deriving level or applying progress.
  Invalid cached entries are treated as misses, and invalid upstream payloads fail without
  entering shared cache.
- Cached payloads are re-checked against the freshness gate on every serve, so a stale snapshot can
  never be imported from cache either.
- Profile page modes use the centralized upstream slugs `regular`, `pve`, and `pvp-season`; the
  `pvp-season` profile is imported into the stable internal `seasonal` progress mode.
- A `fresh=1` request bypasses serving from cache but not the cache lookup or rate limits, and
  revalidates with `If-None-Match` when a cached ETag exists — "I just refreshed on tarkov.dev"
  costs at most one conditional upstream request.
- The client cooldown is UX only (localStorage); the server-side cache + rate limits are the actual
  cost protection, per the design principle in `docs/rate-limiting.md`.
- Ordinary success responses are browser-cacheable (`private`); explicit `fresh=1` responses and
  error responses never are.
- The client accepts the verified Tarkov.dev `pvp-season` profile source for Seasonal progress.
- A Seasonal profile, from a URL or a file, is importable only when its `updated` time falls inside
  the `ACTIVE_SEASON` window. An earlier, later or missing time returns `profile_other_season`, is
  checked again at confirmation, and is not overridable with `allowStale`. A stale response is
  classified the same way from its `updatedAt`, so another season's profile offers a fresh recheck
  but never the stale override. `updated` records when Tarkov.dev refreshed the profile, so it is
  the best available evidence rather than proof of season.
  PvP and PvE imports ignore the window.
  Seasonal EFT-log imports use the event and active-season safeguards specified in [EFT log import](#eft-log-import).

### Seasonal modifiers

A Seasonal snapshot lists the player's modifiers in `selectedSeasonalPerkIds`, mixed with the
season's rules for everyone. It holds one season only: once Tarkov.dev refreshes the profile in a
new season, the earlier picks are gone from it. `app/utils/seasonPicks.ts` removes the rules and
finds the season from them, because each season had rules the other did not. Without such a rule,
the snapshot's `updated` time must fall inside the active season, or nothing is imported.

- After a Seasonal import saves, its picks are saved separately. A failure there is reported beside
  the import and never fails or delays it. A profile without personal picks changes nothing.
- A profile from another season still offers **Import modifiers only**, which fetches the snapshot
  with `allowStale`. It never touches progress, and it is how Season 1 picks are imported.
- Importing a season again replaces that season's imported picks.
- Season 2 picks also fill the planner's saved build when that build is empty. A different saved
  build is kept until the player chooses **Replace my build**. For accounts, inserts ignore
  conflicts and updates require an empty plan at write time, so another tab's saved build
  survives the import. Season 1 picks never enter the planner.

## EFT log import

EFT log import restores explicit quest notification states in PvP, PvE, and active Seasonal
PvP. Message types 10/11/12 identify started/failed/completed tasks; rewards, backend requests,
diagnostics, and group-member snapshots do not establish additional player progress. See
[TarkovMonitor's message type contract](https://github.com/the-hideout/TarkovMonitor/blob/master/TarkovMonitor/GameWatcher.cs).
The importer accepts legacy/rotated notification and backend filenames, and application/output
context, in folders, individual files, and ZIPs. Explicit `output|notifications|` and
`output|push-notifications|` mirrors are another source of the same quest evidence; their
application/backend source prefixes are also unwrapped for routing. Generic output chatter is
not a notification. Dedicated and mirrored deliveries share identity/time deduplication.
Folder files and ZIP members are read incrementally under the [selection-wide budgets](#eft-log-import-resource-budgets).
Raw reads and decoded batches use 256 KiB buffers; compressed ZIP inflation uses 1 KiB slices.
These buffer sizes are separate from the import budgets.
Supported members are consumed immediately; unsupported members use a discard decoder so
fflate cannot retain deferred compressed contents. Declared ZIP sizes never drive allocation;
synchronous decoders reject incomplete streams on final input; supported entries must match
their declared expanded size when present. A bounded
ZIP-tail read validates the end record and comment length before streaming, rejecting empty or
truncated input while accepting valid empty archives.
UTF-8 decoding and timestamp-delimited record framing preserve split characters, headers,
multiline JSON, and final records without a trailing newline. An individual unfinished record
is limited to 8 Mi characters to reject malformed/unbounded records; this fails the selection
explicitly instead of silently skipping history. No progress is applied on reading errors.
Completed text is discarded after extracting quest events and mode signals. Version selection
rebuilds previews from that evidence without rereading files. Mode, quest-state, and history
selection also reuse that evidence. Memory still scales with meaningful
events, mode evidence, and selected-file metadata, not total source bytes; browser resources and
processing time remain practical limits. Progress reports selected source bytes (compressed bytes
for ZIPs). Cancel or reselection aborts between slices and invalidates pending catalog/preview
work; stale requests cannot update progress or restore cancelled results.
Arena is excluded. Multiline JSON is bounded
by log records so a truncated event cannot consume the next notification.
Mode routing uses preceding explicit session declarations or gateway/WebSocket connections;
legacy prod backend requests remain a fallback when explicit PvP/Seasonal routing is absent.
Unparseable signal timestamps are discarded. Delayed responses and shared mode/locale routes
and URLs inside notification payloads are not switches. Conflicting simultaneous
signals and events before the first signal remain unresolved and require a destination choice.
Original notification message times (`dt`) order replayed history when present; record timestamps
still locate the mode signal. Without `dt`, record time is the fallback.
Stable server event/message identities are deduplicated across modes before progress is
applied; routing follows the earliest receipt, regardless of file order or replay receipt mode.
Sparse fallback identities stay mode-scoped, using receipt time when no original time exists.
Conflicting or unresolved simultaneous deliveries remain unresolved: unknown may represent
contradictory signals, not just absent context, so a partial copy cannot override it. States are
then reconciled per mode and quest after unresolved-mode routing; tied timestamps prefer completed, failed, then started.
Explicit failure notifications use the persistent manual-failure flag so automatic repair cannot
discard them when a triggering quest is missing from the logs. Existing completed tracker tasks
are preserved. Inferred prerequisite completions only write task IDs present in the destination
catalog; explicit imported completion states remain authoritative. Catalogs share metadata hydration's task-qualified duplicate-objective IDs.
Recovered quest completions contribute signed quest reputation. Inferred prerequisites use the
dated completion that proves them as their latest possible completion time, including direct
requirements already marked complete. The import does not persist player level or trader standing
inferred from a quest's starting requirements.
All destination catalogs are loaded before mutations, without changing the active metadata store.
An explicit completion notification can also recover a catalog-missing task whose exact ID is
configured to unlock a trader in that destination mode. This completion-only allowlist comes from
`TRADER_UNLOCK_TASKS`; Ref uses its mode-specific ID. Recovery writes only that task's completion
through the existing progress store, without fabricating task metadata or inferring objectives,
prerequisites, player level, trader standing or story progress. Arbitrary missing IDs and missing-task
start/failure events remain ineligible. Later failures/restarts still supersede older completions
before eligibility/state filtering. Account/version selection, reset cutoffs, Seasonal history,
explicit unresolved-mode routing and whole-catalog validation apply unchanged; a failed destination
catalog load still prevents all writes. The log is user-selected evidence for their own progress,
not an authenticated game-server attestation. There is no new cross-account or API write authority.
`/api/tarkov/tasks-import` reads one English precomputed snapshot for each requested upstream mode.
The producer combines core fields, objectives and fail conditions from one raw task set, then applies
the private overlay once. Import never joins the independently cached UI core/objective projections.
Snapshot validation follows the [producer contract](./overlay-and-precompute.md#key-and-activation-contract). Missing provenance,
duplicate task/objective IDs, invalid counts, wrong scope, corrupt data or a
snapshot older than seven days rejects the preview before any progress or mode change. Failed
refreshes retain each mode's last-good entry. Runtime use of a whole last-good snapshot does not
require its global overlay SHA to match the separately cached UI release; a non-task overlay change
cannot cause an import outage by itself. The snapshot route and request are `no-store`, and the
route never runs upstream adaptation on a Worker request. Seed the three import keys from the
reviewed app revision before promoting it (see [overlay and precompute](./overlay-and-precompute.md)).
The browser objective cache uses `TASK_OBJECTIVES_CACHE_VERSION` (`neutral-v2`) to retire
earlier cached references. The endpoint serves objectives from the activated neutral release.
Destination catalogs determine task eligibility and objective counts, and the original progress
mode is restored. Application is not transactional across modes:
failures explicitly warn that some progress may remain applied. Users can select the same logs
to retry; state-setting operations preserve successful completions.
Season 1 ended at 12:00 UTC on December 7, 2026, per [Battlestate’s shutdown announcement](https://t.me/escapefromtarkovEN/7033).
The Season 2 window starts at 07:00 UTC on December 26, 2026, when [Battlestate took the servers down for 1.4.0.0](https://t.me/escapefromtarkovEN/7079).
The exact opening hour was not announced; no Seasonal play was possible between those two times, so
this cutoff rejects all Season 1 history without dropping Season 2 events. Do not use `start` from
the json.tarkov.dev `pvp-season/season` payload: it predates the end of Season 1.
The currently scheduled window ends at 09:00 UTC on June 30, 2027. This matches the
[Season 2 API end timestamp](https://json.tarkov.dev/pvp-season/season) (`1814346000000`)
and the [reported in-game countdown](https://outputlag.com/guides/tarkov-wipe-date/), checked
December 27, 2026. The end is not a separate BSG announcement and may change; use the
[active-season end correction procedure](../runbook.md#correcting-an-end-time-within-the-active-season)
if the schedule changes. Do not derive the start from this API response.
Seasonal events outside the active season are skipped; assigning unresolved out-of-season
events to Seasonal is blocked. Preview counts exclude those events and the shared confirmation
guard shows the date warning and disables confirmation immediately for an invalid selection.
The guard examines only selected history/states; excluded unidentified events cannot block an
otherwise valid import.
Malformed/skipped records are reported in the preview.
Accounts are separated by the `AccountId` on `SelectProfile`, `PrepareSelectedProfileLocally`,
and `CompleteSelectedProfile` lines in the `application` and `output` channels (`ProfileId`
differs per mode, so it is never the key). Each event belongs to the latest preceding selection
in its session (an event at the same millisecond as a selection stays unidentified),
so an account switch inside one session splits correctly. Quest-event counts cover only the selected account. The preview defaults
to the most recently played account and imports one account at a time (`account: null` selects
every account and is used only to discover destination modes). Events before a session's first
retained selection also remain available in the `unidentified` bucket, alongside sessions with
no recorded selection: it joins the only identified account, but stays
separate when two or more accounts exist. Account IDs stay in memory and are shown only as a
four-character suffix. Switching accounts resets version and data selection to that account's defaults.

### EFT log import resource budgets

`app/utils/eft-logs/sources.ts` caps a selection at 1 GiB supported input, 1 GiB actual expanded bytes, 100,000 evidence items, 16 Mi UTF-16 evidence characters, 8,192 files and archive entries, and 1 Mi UTF-16 characters in aggregate names. Count ignored entries and duplicate events and mode signals before retention. For loose-file selections, finish each session before reading the next, then reclaim evidence slots by keeping only mode transitions after combining all of its log channels. Keep the original source order for review. Archive and mixed selections retain the existing shared evidence accounting because later archive entries can add context to any session. Charge expanded bytes before decoding and copy retained strings to release decoded batches.

Filesystem reads and decoded batches are 256 KiB, with 1 KiB compressed inflation slices and an independent 8 Mi-character unfinished-record ceiling. Yield after expanded batches and check cancellation between slices. Ignore unsupported entries without inflating them. An exceeded budget aborts the whole selection without a partial preview or progress write. Retry with fewer sessions or only relevant files.

Use privacy-normalized fixtures. Never commit raw logs. An October 2026 sample through build `1.2.0.0.47965` verified started and completed notifications, with mirrored output as a recovery source. Failure coverage comes from fixtures. No usable self-XP, prestige reset, partial handover, or hideout completion evidence was established.

### Preview selection and reset history

- Users can include/exclude detected PvP, PvE, Seasonal, and unidentified-mode evidence, and
  completed, started/active, or failed quest states. Known modes default on. Unidentified events
  default off when eligible known-mode evidence exists; all selected unidentified histories require an
  explicit destination choice, including mixed logs. The destination must remain included;
  excluded modes are never switched into or mutated.
- Saved cutoffs remain editable when a version filter removes that mode's events.
- A per-destination **import since** time is an inclusive lower bound, entered in browser-local
  time. It applies to the original notification time (`dt`) when available, otherwise the receipt
  timestamp; undated evidence is excluded when a cutoff exists, and the skipped list labels it
  `Unknown time`. Unidentified evidence uses its
  chosen destination's cutoff. Clearing a cutoff includes all selected history for that mode.
- **Prestige cutoffs.** Each persistent mode's stored `prestigeStartedAt` (set when a run is
  archived (the Settings → Prestige archive dialog asks for the in-game prestige time; a Tarkov.dev
  import archive uses now), or edited in Settings → Prestige) seeds that mode's import-since cutoff when a preview
  opens, so re-importing a Logs folder skips the previous prestige run by default. The preview
  (`EftLogImportPrestigeCutoff`) lists the quests the cutoff skips with their event times, warns
  when a prestige cutoff is cleared or when a mode at prestige 1+ has no start time, and offers to
  save an edited cutoff as the start time for prestige 1 and above. Live sync applies the same
  stored cutoffs, because the game replays old notifications on login. Live sync checkpoints
  skipped events, so after moving a start time earlier, run a manual import or Full Re-scan to
  pick up the quests it skipped. Prestige 0 and unset start times apply no cutoff.
- Mode/history filters run before destination reconciliation. State filters run **after** choosing
  each quest's latest state, so excluding a later failure/restart cannot resurrect an earlier
  completion. Preview totals and confirmation use the same selection helper. Empty selections
  disable confirmation and the composable rejects them before any progress/mode mutation.
- Selections are transient and locked during application. Cutoffs do not reset saved progress or
  change prestige; existing completed tasks remain preserved. Reset existing tracker progress
  separately if restoring a new character generation.
- Version filters are compatibility filters, not wipe/prestige boundaries. No verified
  self-prestige/reset event was established by the corpus: `/client/prestige/list` is a catalogue
  request; `PrestigeLevel` in friend/group snapshots may describe other players. Neither clears
  quests nor assigns the importing user's prestige. Do not infer reset boundaries from build
  versions or a profile ID changing between modes. A future prestige-request detector may only
  suggest a start time from verified, privacy-normalized log evidence; it must never apply one.

Completed-task imports restore objectives and may infer prerequisite states and story gates.
They do not provide exact self XP, skill snapshots, partial objective handovers, or hideout
progress. Missing history remains missing. If combining log and profile
imports, apply the selected logs first, then a refreshed matching profile to align level/skills to
that snapshot. The profile importer derives and saves the level from cumulative profile XP.

### Remembered Logs folder, 1-click sync, account names, and delta preview

- **Remembered folder handle (`useRememberedEftLogsFolder`)**: On browsers supporting
  `window.showDirectoryPicker`, players can link their EFT `Logs` folder once and persist the
  read-only `FileSystemDirectoryHandle` in IndexedDB (`tarkovtracker-eft-logs`). On revisit,
  `queryPermission({ mode: 'read' })` checks whether persistent access (_"Allow on every visit"_)
  is already active without prompting; otherwise `requestPermission` prompts once on **Sync Logs**.
  Firefox and Brave with default settings lack this access. In an unsupported browser,
  **Import Logs Once** in Live Sync opens Settings → Imports for a one-time folder or file
  selection (`<input webkitdirectory>`, drag-and-drop, or `.log`/`.zip`).
- **Direct incremental reader (`eftLogDirectoryReader`)**: Directory handle scans skip `log_arena_*`
  directories and non-import files before opening `File` handles. Subsequent **Sync Logs** runs
  pass `lastSyncedAt` (recorded per user/guest via `userScopedStorage`) and skip session folders
  older than a 24-hour overlap window while always including the newest session and offering a
  **Full Re-scan** option. If an incremental scan skips older sessions and finds no new quest
  events, the UI shows an **All caught up** summary instead of an error.
- **Account nicknames & pinning (`useEftLogAccountNames`, `/api/tarkov-dev/account-names`)**:
  Detected numeric `AccountId`s are resolved client-side in three tiers—local user-defined alias
  (`accountAliases`), linked TarkovTracker profile (`tarkovUid` + `displayName`), or a cached,
  rate-limited public lookup against `players.tarkov.dev` returning only `nickname`. Full numeric
  `AccountId`s are never rendered in the DOM (only the four-character suffix alongside the resolved
  name and detected game modes). Confirming an import pins the selected account per user/guest so
  future syncs pre-select it automatically.
- **Delta preview (`eftLogImportDelta`)**: Compares selected log events read-only against the
  tracker's stored per-mode `taskCompletions` without switching modes, highlighting new
  completed, active, failed, and already-up-to-date counts alongside changing quest titles while
  tucking raw scan counters under **Scan details**.

### Live Auto-Sync (in-browser TarkovMonitor mode)

- **App-scoped store & shell indicator (`useEftLogLiveSyncStore`, `AppBarLogSyncIndicator.vue`)**:
  Live log watching lives in an app-scoped Pinia store hydrated during startup and auth session
  transitions (`useAppInitialization`), keeping folder tailing active across SPA navigation while
  serving both guest sessions and signed-in accounts.
- **Incremental byte-offset tailing (`eftLogLiveTailer`, `eftLogRecordReader.peekPending`, `createEftLogFileParser.snapshot`)**:
  Live sync starts with the newest non-Arena session and drains unread bytes from the previous
  session before advancing. Files are read in bounded slices from their last offset. Routing
  waits for a complete record. When a session ends with unresolved routing or mode evidence, its
  original logs remain available through a full rescan, and live sync can continue on new sessions. An
  account mismatch in a retired session likewise leaves that history for manual review and allows
  a newer session for the pinned account to sync.
- **Zero-click reload recovery & 1-click fallback**: When `queryPermission({ mode: 'read' })` is
  already `'granted'` (_"Allow on every visit"_), live watching resumes automatically on load with
  zero clicks. When permission is `'prompt'`, the status transitions to `needs_permission` with a
  1-click **Resume Live Sync** action in the top bar indicator and Settings dropzone.
- **Change detection & cross-tab coordination**: Uses `FileSystemObserver` when supported alongside
  4-second polling in the elected tab and `visibilitychange`/`focus` catch-up ticks. Multiple open tabs
  use Web Locks (`tt-eft-live-log-sync`) to hand off the active watcher. Follower tabs send
  pause, pin, and Sync Now changes via `BroadcastChannel` (`tarkovtracker-eft-log-sync`).
- **Session and save guards**: A batch waits for review when its detected profiles exclude the
  pin, when multiple accounts need a pin, or when its game mode is unknown. Account changes stop
  the watcher before progress initialization. A confirmed manual mode choice acknowledges the
  corresponding live events while keeping the live event-time cutoff. Live sync retains failed batches for retry and
  records an event-time checkpoint after a confirmed save or a no-op batch with no pending save.
  The manual folder scan keeps its own cutoff. Successful quest changes record history and surface summary toasts.
