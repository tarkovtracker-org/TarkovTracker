# Frontend runtime

Part of the [systems spec](./README.md): summary, flow, files, and invariants per system.

## Task undo

Task undo history belongs to the current signed-in owner and game mode. Account changes, logout,
and mode changes synchronously clear the shared history and close any inline undo notification.
Previously retained callbacks stay invalid even after returning to the original context. A late
completion cannot remove or restore actions belonging to the new context.

**Files:** `app/stores/useActionHistoryStore.ts`, `app/composables/useTaskNotification.ts`.

**Invariants:** Context invalidation replaces the history array, including when it is empty.
Ordinary undo mutations preserve that array so a failed undo keeps its inline retry. Current task
undo callbacks are synchronous. The store guards callback invocation and subsequent history/toast
bookkeeping; future asynchronous callbacks must independently guard their own writes after each
await against context invalidation.

## App bar

`app/shell/AppBar.vue` uses equal outer tracks on large screens to center search in the 56 px app bar.
When either side needs more than its equal share, search moves off center, then narrows, so the controls stay on screen.
The left groups the sidebar toggle with cloud or local save status and the unified EFT Live Sync
indicator (`AppBarLogSyncIndicator.vue`). It always shows both watcher icons, muted until linked.
The shared popover offers read-only folder setup where supported. When the browser doesn't provide
folder access (Brave disables it by default), the popover and Settings → Imports name both
missing features, automatic quest sync and screenshot-based map position. They suggest desktop Chrome or
another browser with folder access. They also offer manual log import and link to the
[TarkovMonitor guide](https://tarkovtracker.org/resources/tarkovmonitor) for quest sync only on Windows. A compact `Resume` label appears when either
linked folder needs permission.
The log section pairs **Sync now** with Live Auto-Sync and shows the detected raid map.
Routine checks leave the Live badge and toolbar indicator steady. The button shows progress
during a manual sync. When another tab is watching the logs, the button waits for a status
update and allows retry after eight seconds without a response. Screenshot position groups the screenshot watcher, centering, and map
auto-switch settings (`AppBarMapAutoSwitchSection.vue`, also in the map's own Screenshot position
panel). Auto-switch opens Tasks → Maps in the tab the player is looking at; a hidden
tab waits until it is visible, and nothing navigates while the setting is off. [Tasks](tasks.md)
covers which raid events open the map. Expand the screenshot folder name
to change or forget it. The right zone groups utility
controls (Discord, Activity for signed-in players, Help, and guest Preferences) to the left of a
divider, followed by Supporter and Account or Sign In. On narrow mobile viewports (below 440 px),
those utility controls collapse into a compact More menu so search, save status, Supporter, and
Account or Sign In remain accessible without overlap. GitHub lives in the footer's Project column
instead of the app bar. The Supporter button stays available as an icon on mobile, where the search
icon expands the search field. Account, Preferences, and Supporter popovers use the proportional
`font-ui` stack, leave the workspace in place, and opening one closes the other app-bar popovers.

The main navigation drawer shows **Admin** after it confirms admin access for the signed-in
account. This links to `/admin`, where route middleware independently checks access.

The profile card at the top of the drawer shows the active game mode, faction and level. Its first
row opens a menu that changes the mode or faction, and stays available in the collapsed drawer. The
expanded card also shows how long is left in the active season in every game mode, and hides the
countdown while `ACTIVE_SEASON.endsAt` is null. Navigation rows share `getDrawerRowClass`: a fill
marks the current page and only keyboard focus draws an outline.

## Language selection

The app bar shows native language names and marks the current language. The selector appears
in Account for signed-in players and in Appearance & Language for guests. The setting is also
available under Settings > Preferences > App Preferences. `useLocaleSwitch` shares pending, cooldown, and error feedback
across these controls. One shared cache watcher and countdown timer remain active until the last selector
unmounts. All menu entries are disabled during a switch.

A locale switch passes an `AbortSignal` through metadata loading to the Tarkov proxy requests.
A superseding programmatic selection aborts the prior load, and only the current selection may
commit success or restore the previous locale and reload its metadata after failure. Aborted responses cannot update
metadata or its cache.

An uncached language starts a ten-second cooldown. Other uncached languages stay disabled until it
expires; languages with a complete, fresh IndexedDB switch cache for the current game mode remain available.
The cooldown does not apply server-side or prevent direct calls to the public proxy.

## Promoted Twitch configuration

**Summary.** The promoted Twitch embed uses build-time public runtime config as a safe fallback, but
an administrator can change the active channel, display name, and enabled state without a frontend
redeploy. The override is stored in a service-role-only settings table. The public config route
advertises bounded browser/CDN cache TTLs and is explicitly invalidated after an admin update.
These headers do not by themselves bypass Pages Function invocations. Request volume is bounded
in the client; a mounted Twitch SDK player supplies status events without live API polling.

### Diagram

```mermaid
flowchart LR
    Admin[Admin page] -->|Bearer token| Write[POST /api/admin/twitch-config]
    Write --> Gate[Admin membership check]
    Gate --> Settings[(public.app_settings)]
    Write --> Audit[(admin_audit_log)]
    Write -->|immediate + delayed purge| Purge[Cloudflare Purge API<br/>promoted-twitch-config]
    Embed[PromotedTwitchEmbed] -->|mount + every 5m when stale| Read[GET /api/twitch/config]
    Read -.-> Headers[Cache headers, browser 5m / CDN 1h]
    Read --> Settings
    Read --> Fallback[Public runtime config fallback]
    Embed -->|every 5m without an active SDK player| Live[GET /api/twitch/live]
    Live --> LiveEdge[Per-isolate cache, 60s TTL]
    Embed --> Player[Twitch SDK player]
    Player -->|READY / OFFLINE events| Embed
```

### Flow

1. `AdminTwitchConfigCard` loads the effective public configuration with browser caching disabled,
   so a previously cached response cannot make a later save revert newer settings. It obtains the
   current Supabase access token before saving. After a successful save it also publishes the saved
   config to the shared `usePromotedTwitch` client state, so the embed in the same tab adopts the
   change immediately without waiting for a poll.
2. `POST /api/admin/twitch-config` requires authenticated admin membership and validates the Twitch
   channel, display name, and enabled flag. Validation and operational failures include a stable
   `data.code` for clients; the English `statusMessage` remains a non-localized fallback. It calls
   `update_promoted_twitch_config`, which updates the `promoted_twitch` JSON value, advances its
   shared version, and writes the admin audit row in one database transaction. A failure rolls back
   both writes.
3. Only after the transaction commits does the route invoke the `admin-cache-purge` edge function
   with `purgeType: 'twitch-config'`, which calls the Cloudflare Purge API with the
   `promoted-twitch-config` cache tag. If the tag purge fails, the edge function falls back
   to purging the `/api/twitch/config` URL (apex and `www` variants). After a successful immediate
   purge, `EdgeRuntime.waitUntil()` schedules the same purge six seconds later. That delay exceeds
   the config route's five-second Supabase timeout, so a request that read the previous version before
   the commit cannot refill the cache after both purges. If the immediate tag and URL purges both
   fail, the route returns the committed config with `cacheInvalidated: false`; the admin UI applies
   the saved value locally and shows an explicit warning instead of encouraging a duplicate database
   write. The edge function records Twitch-only invalidations as `twitch_config_cache_purge`, not the
   `cache_purge` action consumed by Tarkov game-data cache metadata. A delayed purge failure is logged
   without changing the already returned save result.
4. `GET /api/twitch/config` combines the build-time fallback with a validated database override. A
   missing table, missing row, malformed override, or unavailable database falls back safely instead
   of breaking the embed. The route reads the database whenever the Pages Function executes.
   Its response carries `Cache-Tag: promoted-twitch-config` with a browser TTL of
   five minutes (`max-age=300`) and a bounded Cloudflare edge TTL of one hour
   (`s-maxage=3600` / `cloudflare-cdn-cache-control: public, max-age=3600`). These are cache policy
   headers, not proof of a cache hit or an avoided Function request. The bounded TTL is a recovery path
   if invalidation fails, while the delayed second purge prevents a successful invalidation from
   being undone by an in-flight stale fill. When the database read fails, the fallback response is
   sent with `no-store` so a transient outage never pins the env-default fallback at the edge.
   Missing or invalid Supabase credentials are treated as the same uncacheable failure. Successful
   responses include the settings version.
   The admin read uses `?fresh=1`, which always reads Supabase and returns `no-store` for both
   browsers and Cloudflare. Query strings are excluded from the public cache rule.
5. `PromotedTwitchEmbed` fetches config on mount and at most once every five minutes while visible.
   Tab returns reuse fresh results instead of issuing extra requests. Shared client state still applies
   admin saves immediately; fetched configs older than the latest shared version are ignored.
6. Live discovery runs only while enabled, visible, and not dismissed, at most once every five minutes.
   A live result mounts `TwitchStreamPlayer`, which loads the official SDK once per page. Once the SDK
   emits `READY`, live API polling stops; `OFFLINE` removes the player and resumes discovery after
   five minutes. If the SDK fails to load, a direct iframe preserves playback with five-minute polling.
   A titled loading indicator covers pending SDK loads. SDK listeners and the player are destroyed
   on removal. Video requests go directly to Twitch.
7. Dismissal removes the player and stops live requests, including across remounts in the same tab.
   The reopen button remains available while the feature is enabled; reopening checks current status
   instead of displaying a stale player. Channel changes clear dismissal after initial config resolution
   and advance a request generation, so stale live results cannot apply after a channel cycles back.
   Hidden tabs stop both timers. Client requests have a ten-second timeout and no automatic retry;
   failed live requests back off from ten to thirty minutes, resetting after success.
8. The live route keeps up to 100 channels for 60 seconds in an isolate-local LRU cache and coalesces
   simultaneous checks for the same channel. Twitch requests time out after five seconds. Failures are
   not cached. This reduces upstream subrequests within an instance, not Function invocations or
   globally shared work across regions. Browser responses retain their 30-second freshness.

**Request budget.** Excluding initial loads, channel changes, and manual reopen actions, a continuously
visible tab makes 144 config requests over 12 hours. An active SDK player or dismissed stream adds no
periodic live requests; offline discovery or SDK fallback adds at most 144. Previously live polling
added 720 requests regardless of dismissal. Browser cache hits may reduce actual network requests.
These budgets are client call counts, not claims about the historical traffic spike or billing savings.
See [Cloudflare's cache execution order](https://developers.cloudflare.com/workers/reference/how-the-cache-works/)
and [Pages Function billing](https://developers.cloudflare.com/pages/functions/pricing/).

### Cloudflare cache rule

**Owner approval required.** In the `tarkovtracker.org` zone, inspect Caching → Cache Rules,
rule order and the current deployment first. Save the prior rules and version. Do not duplicate
an existing config rule or expand eligibility to `/api/*`. Verify that the Pages deployment
with the admin `?fresh=1` read is live. For **Twitch config**, use the default cache key
and set cache eligibility to **Eligible for cache**. For Edge TTL, use the origin cache-control
header and bypass caching when the header is missing. Leave Browser TTL governed by the origin.
Keep existing rules in place.

```text
(http.host in {"tarkovtracker.org" "www.tarkovtracker.org"}
 and http.request.uri.path eq "/api/twitch/config"
 and http.request.uri.query eq ""
 and (http.request.method eq "PURGE"
      or (http.request.method eq "GET"
          and not http.request.headers.truncated
          and not any(lower(http.request.headers.names[*])[*] in {
            "authorization" "cache-control" "origin" "forwarded" "x-forwarded-host"
            "x-forwarded-scheme" "x-host" "x-original-url" "x-rewrite-url"
            "x-http-method" "x-http-method-override" "x-method-override"
          }))))
```

After rollout, send two ordinary GETs from the same location and check for `CF-Cache-Status: HIT`
on the warm response. Check that `?fresh=1` returns the current version with `Cache-Control: no-store`
and never returns `HIT`. GETs carrying headers that vary the
[default cache key](https://developers.cloudflare.com/cache/how-to/cache-keys/) stay outside the rule
so that a URL-only purge can clear the cached variant.
The rule checks header names case-insensitively and skips GETs whose header list is truncated.
GETs carrying `Cache-Control` also stay outside the rule, including explicit bypass requests from
older admin tabs. The existing admin save purges the tag with a fallback to the two exact public URLs.
The separate `PURGE` branch supports the internal method used by
[Cloudflare's single-file purge API](https://developers.cloudflare.com/cache/how-to/purge-cache/purge-by-single-file/#cache-rules-that-match-on-request-properties).
Disable only a newly introduced rule or restore the prior version to roll back edge caching.

#### Twitch live candidate and verification

For **Twitch live**, propose a separate zone rule for the canonical client request. Use the
[Cache Rules settings](https://developers.cloudflare.com/cache/how-to/cache-rules/settings/)
above for both rules: **Eligible for cache**, Edge TTL **Use cache-control header if present,
bypass cache if not** (`bypass_by_default`), Browser TTL **Respect origin**, no status TTL
overrides. Keep the full query in the default key; never merge channels. Do not override
`no-store`, or include the admin endpoint. Confirm no later rule reverses these settings.

```text
(http.host eq "tarkovtracker.org" and ssl
 and http.request.method eq "GET"
 and http.request.uri.path eq "/api/twitch/live"
 and starts_with(http.request.uri.query, "channel=")
 and http.request.uri.query ne "channel="
 and not (http.request.uri.query contains "&")
 and not http.request.headers.truncated
 and not any(lower(http.request.headers.names[*])[*] in {
   "authorization" "cache-control" "origin" "forwarded" "x-forwarded-host"
   "x-forwarded-scheme" "x-host" "x-original-url" "x-rewrite-url"
   "x-http-method" "x-http-method-override" "x-method-override"
 }))
```

Use the expression editor and validate against the actual plan before activation. The handler
validates the channel; malformed values and upstream exceptions return HTTP 200 with `no-store`.
Config queries and failed override reads also return `no-store`. Test failures with mocks.
**Hold live activation:** an HTTP 200 Twitch GraphQL error without a stream currently looks
like a cacheable offline result. First distinguish errors and malformed envelopes from a valid
offline response in the handler, and prove they bypass both the LRU and CDN in tests.
Public successes set these headers:

| Route                | Cache-Control                        | Cloudflare-CDN-Cache-Control at source |
| -------------------- | ------------------------------------ | -------------------------------------- |
| config (no query)    | `public, max-age=300, s-maxage=3600` | `public, max-age=3600`                 |
| live (valid channel) | `public, max-age=30, s-maxage=60`    | `public, max-age=30`                   |

Record UTC time, response headers and colo before and after approval. Run ordinary GETs twice
within 30 seconds from the same colo, then once after expiry. Cloudflare may consume the CDN
header; verify it in handler tests. Do not send a bypass header when measuring warm traffic.

```sh
for path in config 'live?channel=honeyxxo' 'config?fresh=1' live; do
  for attempt in 1 2; do
    printf '%s #%s\n' "$path" "$attempt"
    curl -fsS --max-time 10 -o /dev/null -D - "https://tarkovtracker.org/api/twitch/$path" |
      grep -Ei '^(HTTP/|date:|cache-control:|cf-cache-status:|age:|cf-ray:)'
  done
done
```

Look for `HIT` and a nondecreasing `Age` on warm traffic, no `HIT` on the last two cases.
Verify distinct channel bodies with controlled online/offline fixtures in staging and config
purge with an approved staging edit. Stop and restore prior rules on stale or cross-channel data,
cached failures or a failed purge. If live remains `DYNAMIC`, check the effective rule and route;
do not force a TTL. [Workers execute before cache](https://developers.cloudflare.com/cache/interaction-cloudflare-products/workers/)
and a generated response need not traverse a cacheable origin fetch. Compare Pages invocations,
CPU and upstream calls per equal traffic window before claiming savings. A `HIT` alone is not
proof of fewer billable invocations.

### Files

- `app/features/admin/AdminTwitchConfigCard.vue` — admin form, authenticated save flow, and shared
  state publish.
- `app/server/api/admin/twitch-config.post.ts` — validation, admin authorization, upsert, audit, and
  post-commit cache purge.
- `app/server/api/twitch/config.get.ts` — public fallback/override resolution and edge-cache
  headers.
- `app/server/api/twitch/live.get.ts` — live-status check with bounded per-isolate caching.
- `app/components/TwitchStreamPlayer.vue` and `app/utils/twitchPlayer.ts` — SDK lifecycle and iframe fallback.
- `app/components/PromotedTwitchEmbed.vue` — bounded config refresh, live polling, and player state
  updates.
- `app/composables/usePromotedTwitch.ts` — shared client config state for cross-component
  propagation.
- `supabase/functions/admin-cache-purge/index.ts` — Cloudflare Purge API calls, including the
  immediate and delayed `twitch-config` tag purges with purge-by-URL fallbacks.
- `supabase/migrations/20260814120000_add_app_settings.sql` — service-role-only settings table and
  transactional update/audit RPC.

### Invariants

- `public.app_settings` grants no table access to `PUBLIC`, `anon`, or `authenticated`; all reads and
  writes go through server routes using the service role.
- The admin write route must authenticate the user and verify `user_system.is_admin` before reading
  the request body or changing settings.
- Twitch channels are normalized to lowercase and limited to Twitch-compatible letters, digits, and
  underscores with a maximum length of 25 characters. Display names are limited to 50 characters.
- The settings update, version increment, and audit insert are one database transaction; none may
  commit independently.
- Invalid or unavailable database overrides never make the public route fail; build-time runtime
  config remains the fallback.
- The build-time fallback is opt-in: `NUXT_PUBLIC_PROMOTED_TWITCH_ENABLED` must be exactly `true` to
  promote a stream without a database override or admin write. The admin-managed override can change
  the effective channel, display name, and enabled state. A missing or malformed build-time flag
  resolves to disabled.
- Successful config responses must carry the `promoted-twitch-config` cache tag and bounded browser/CDN
  TTLs. These headers do not guarantee an avoided Pages Function invocation; every execution reads
  the database. Failed database reads must return `no-store` so an outage cannot pin fallback config.
- The admin route must purge the `promoted-twitch-config` tag only after the database transaction
  commits, then schedule a second purge after a delay longer than the config read timeout so an
  in-flight stale fill cannot survive successful invalidation. If immediate invalidation fails, it
  must return the committed config with an explicit warning flag; the client must apply that config
  and visibly warn the admin without retrying the database write. The bounded TTL remains the final
  recovery path when invalidation fails.
- Mounted clients resolve config on mount, including hidden mounts, and refresh it periodically while
  visible with a five-minute freshness window. Tab returns reuse fresh results. Remote enable,
  disable, and channel changes must reach continuously open tabs. Hidden tabs stop polling timers;
  already dispatched requests may settle. Pending lifecycle work must not start timers after unmount.
  Older config versions and stale live-request generations must never overwrite the latest shared
  configuration or player state.
- Twitch-only invalidations use the `twitch_config_cache_purge` audit action. Successful `cache_purge`
  events for `all` and `tarkov-data` advance the browser invalidation timestamp in the service-role-only
  `app_settings` row keyed by `tarkov_cache_purge`. Failed or older events cannot replace it.
- The migration backfills the timestamp from the latest successful game-data purge before registering
  the daily 04:20 UTC `admin-audit-log-retention` job. Audit entries older than 90 days expire by
  `created_at`. The stored timestamp remains available after its original audit entry expires.

The `admin-cache-purge` Edge Function returns `{ error: code, code }` for failures while retaining
HTTP status and CORS headers. Authentication, authorization, method, purge-type, configuration, and
upstream failures have stable codes. `useEdgeFunctions` preserves the response envelope in error
`data`; `AdminCacheCard` maps recognized codes through `admin.error.*` and uses a generic localized
fallback for older or unknown errors. Upstream purge details remain in server logs.

If Cloudflare clears the cache and the audit insert fails, the function returns HTTP 200 with
`success: true` and `auditWriteFailed: true`. `AdminCacheCard` warns that the audit record is missing
and leaves the last recorded purge timestamp alone. The audit row drives browser and objective
Worker cache generation updates for Tarkov data.

## Boot-time asset-failure recovery

**Summary**: When a hashed chunk or the entry module fails to load — for example, a stale
`/_nuxt/*` URL returning HTTP 404 during a rolling deploy — the app recovers automatically.
Missing assets return a real 404 under the
[public document routing model](../architecture.md#public-rendering-and-discovery).
Recovery runs in two layers that
share one retry budget: a pre-boot inline script for entry-module failures (the bundle never
boots, so in-bundle code cannot run) and the in-app ChunkRecovery for lazy-chunk failures after
boot.

### Flow

```text
Page load
  → inline recovery script registers in <head> (before the entry module)
  → entry module fails? (error event on same-origin <script type="module">)
      → cooldown budget available? → record attempt → reload once with ?_tt_retry=<ts>
      → budget exhausted or storage write fails → stay on the broken page (manual refresh needed)
  → app boots → lazy chunk fails? (ChunkLoadError / blocked network request)
      → NuxtErrorBoundary / error handlers in app.vue → same budget check → hard reload once
      → still failing → friendly localized error page (errors.chunk_load_blocked /
        errors.network_access_denied)
```

### Step-by-step

1. `nuxt.config.ts` emits the inline recovery script from `app/utils/entryRecoveryScript.ts` via
   `app.head.script`, so it lands in `<head>` before the entry module script in the built
   `index.html`.
2. The script registers a capture-phase `error` listener. It ignores classic scripts and
   cross-origin scripts; for same-origin `type="module"` failures it checks the shared cooldown,
   writes the attempt timestamp to sessionStorage, and reloads with a `_tt_retry` cache-buster so
   the HTML request revalidates (`max-age=0, must-revalidate`) against the fresh deployment and
   boots with the new chunk names.
3. Once the app boots, `app/app.vue`'s ChunkRecovery handles lazy-chunk and network failures with
   the same budget key, then surfaces localized error messages when recovery cannot succeed.

### Files

- `app/utils/entryRecoveryScript.ts` — the pre-boot inline script string.
- `nuxt.config.ts` — `app.head.script` placement, before the entry module in `<head>`.
- `app/app.vue` — ChunkRecovery: error patterns, cooldown check, hard reload, error page copy.
- `app/locales/en.json` — `errors.chunk_load_blocked` / `errors.network_access_denied` keys.

### Invariants

- The inline script must not depend on the bundle and must execute before the entry module.
- Recovery only triggers for `type="module"` script elements whose `src` parses (via the URL
  constructor against the page) to exactly `window.location.origin`. No string-prefix checks —
  they admit deceptive hosts such as `https://app.test.evil.example.com` and cross-host
  protocol-relative URLs.
- Both layers share the `tt:auto-reload-on-asset-error` sessionStorage key and the 120000 ms
  cooldown: at most one recovery reload per 2 minutes per tab session, so a prolonged outage
  cannot produce a reload loop.
- A throwing sessionStorage write must abort the reload (return before `location.replace`),
  otherwise storage breakage produces an unbounded reload loop.
- The retry URL always carries `_tt_retry=<timestamp>` so the reload bypasses the browser's cached
  HTML and revalidates against the current deployment.

## Trader progress

The dashboard links to Traders. The selected trader's Overview shows editable loyalty and
reputation, with a separate preview of tier requirements. Fence shows Scav Karma. Locked
traders show unlock requirements instead of controls. Reputation commits on blur or Enter,
and Escape discards the draft. Manual reputation has a -10 floor and accepts up to 1000, so
players can record standing earned past max loyalty. Players can correct untracked rewards without disabling
future quest updates. See [trader standing](tasks.md) for calculation and override rules.

## Light/dark theme system

**Summary**: Dark is the default. The device-local appearance preference also supports Light
and Auto, which follows the system color scheme. The light theme flips the
neutral `surface` ladder plus companion text/state/border tokens under `[data-theme='light']` on
`<html>`, so every `surface-*` utility, Nuxt UI `neutral` alias, and the semantic
`--color-text*` tokens re-render on a warm paper scale. Gameplay accent palettes keep
their identity: accent _backgrounds_, rings, borders and gradient stops (steps 500-950) and the
pale tint steps (50-100) are byte-identical in both themes. Only the accent _foreground_ range
(steps 200-400, plus the bare Nuxt UI accent aliases) is re-pointed at the deep end of the same
hue under light, because those steps are authored as foregrounds for dark surfaces and would
otherwise land at 1.0-3.6:1 on paper. The preference
is device-local: a dedicated `tt_theme` localStorage key (not the user-scoped preferences store)
so the pre-paint boot script and the in-app `useTheme` composable read the same source.

Winter decorations are enabled by default, independently of the color scheme. The snowflake
row at the bottom of the navigation drawer and Settings > Preferences both update `useAppStore.winterEnabled`.
The forest is a backdrop behind the expanded drawer's logo row, so it never adds to the drawer's height.
The device remembers the choice in `tt_winter` across reloads and sign-ins. Reduced motion keeps
the static lights and logo artwork while hiding the snowfall. The task map view does the same,
because snow repaints the viewport every frame. Flakes fade out inside the `winter-snow` keyframes;
do not mask the snow layer, which multiplies that cost in Firefox.

### Flow

```text
First paint
  → THEME_BOOT_SCRIPT (inline <head> script in nuxt.config)
      reads tt_theme → resolves Auto against the system setting → sets <html data-theme> + colorScheme
      → pre-hydration skeleton style block matches the light canvas (no dark flash)
App boot
  → useTheme() restores the client-persisted mode and re-applies it idempotently
  → choose a mode (AppBar Account or Appearance & Language menu, or Settings > Preferences)
      → the app bar confirms an explicit switch to Light when the current theme resolves to Dark
      → setThemeMode persists tt_theme + sets data-theme + colorScheme atomically
```

### Step-by-step

1. `app/assets/css/tailwind.css` ends with `:root[data-theme='light'] { ... }`, which overrides
   only the neutral tokens (see the stylesheet for the list)
   plus the accent foreground range described above: for every accent family
   `200 → 950`, `300 → 900`, `400 → 800` (pvp/pve take one extra step because their ladders sit
   near the neutral end), and the bare `--ui-<accent>`
   aliases resolve to step 800/900 so
   `text-primary`, `bg-primary/10` and `ring-primary/25` stay legible together.
   `@custom-variant light` enables per-spot `light:` utilities where a specific component needs a
   different accent treatment (tone gradients, badges, brand buttons).
   Two consequences follow from the split and are load-bearing:
   - `text-<accent>-500` cannot be remapped at the token level (step 500 is the primary accent
     _background_), so those foregrounds carry explicit `light:text-<accent>-800/900` companions.
   - A dark accent plate paired with a light accent label (`bg-success-900` + `text-success-300`)
     would collapse to one colour once the label deepens, so those surfaces carry
     `light:bg-<accent>-100` companions that turn the plate pale instead.
2. `app/utils/theme.ts` owns `ThemeMode`, `normalizeThemeMode` (invalid/missing → dark), storage
   helpers, `applyThemeMode`, and `THEME_BOOT_SCRIPT`. Keeping the boot script next to the
   normalization it mirrors is deliberate; nuxt.config imports the same constant.
3. `nuxt.config.ts` inlines the boot script as the first `app.head.script` and extends the
   pre-hydration skeleton `<style>` with light surface fallbacks scoped to `[data-theme='light']`.
   It also pins `colorMode.preference/fallback` to `dark` so Nuxt UI's `.dark` alias block stays
   deterministic; those aliases resolve through the flipped `surface` palette.
4. `app/composables/useTheme.ts` exposes the singleton `themeMode` state and
   `setThemeMode`/`toggleThemeMode` used by the AppBar toggle and the App Preferences card.

### Invariants

- Dark is the default color scheme. The `:root[data-theme='light']` overrides
  are inert in dark mode and every component `light:` utility requires `data-theme='light'`.
- Color scheme state lives in `tt_theme` only; keep it out of the user-scoped preferences store so the
  boot script never depends on auth state. Account-level sync is a separate follow-up.
- `normalizeThemeMode` is the runtime validator (unknown values become dark). The synchronous
  inline `THEME_BOOT_SCRIPT` mirrors this accepted-value validation check identically before runtime
  modules load.
- Light-mode dimmed `surface-500` copy remains readable on shell chrome. Pale accent steps
  50–100 and translucent accent labels require explicit opaque light-mode ink companions when
  placed on paper surfaces; remapping the opaque accent ladder alone does not fix alpha contrast.
- Inline `hsl()` colors bypass the token ladder. The trader task progress bar reads
  `useTheme`'s `isLightTheme` and resolves its fill through `traderPercentageStyle.ts`.
  In light mode 26% lightness keeps the 0–120° hue ramp above the 3:1 non-text contrast threshold
  against the track. Dark mode uses 45% lightness.
  Hue gradients encode information; keep the hue, change only the lightness.
- New components should prefer `surface-*`/semantic tokens over hardcoded `white`/`black` so both
  themes work without `light:` overrides; reserve `light:` for accent-on-accent cases.
- Light mode must not be measurably worse than dark for text contrast. Both themes are audited
  per route by resolving computed colours (including `oklch()` and composited alpha) against the
  effective background and checking WCAG AA: 4.5:1 for body text, 3:1 for large text and non-text
  indicators such as the checkbox tick and focus ring. A change that leaves any route with more
  failures in light than in dark is a regression, even when the failing element is theme-agnostic.
- Fixed-dark item action overlays and map tiles retain light foregrounds in light mode instead
  of inheriting inverted neutral ink. Floating map toolbars use theme-aware surfaces, not the tile
  palette: enabled visibility toggles and open popover buttons share `MAP_BUTTON_ACTIVE_CLASS`
  with a dark light-mode foreground. The selected theme option has a contrasting inset ring;
  keyboard focus uses a separate offset outline so focusing never replaces the selection boundary.
- Interactive card content uses native controls: trader navigation lives on the named header
  button and skill editing on its labelled input, not redundant clickable containers. Objective
  rows ignore events from their nested controls, and their Space handler checks `.self` before
  preventing default so nested buttons retain keyboard activation.
- Checkbox light-mode plate and tick overrides stay paired by color: success uses a pale
  `success-100` plate with a dark `surface-50` tick; other colors retain their own plates and
  inherit Nuxt UI's inverted foreground. Never apply the dark tick globally to dark accent plates.
- Accent steps 500-950 and 50-100 are the stable contract. Deepening a light foreground by editing
  those steps would move accent backgrounds and pale tints (`light:hover:bg-pvp-100/70` and the
  `bg-<accent>-100` chip plates depend on 100 staying pale), so foreground fixes belong in the
  200-400 remap or in an explicit `light:text-*` companion.

### Files

- `app/assets/css/tailwind.css` — `@custom-variant light` and the `[data-theme='light']` token block
- `app/utils/theme.ts` — ThemeMode, normalization, storage, apply, `THEME_BOOT_SCRIPT`
- `app/composables/useTheme.ts` — singleton state + set/toggle
- `app/stores/useApp.ts` — device-local winter preference (`tt_winter`)
- `app/shell/WinterToggle.vue`, `WinterForest.vue`, and `WinterHat.vue` — drawer switch and artwork
- `app/shell/WinterLights.vue` and `WinterSnow.vue` — lights below the app bar and falling snow
- `app/features/settings/AppPreferencesCard.vue` — theme, language, Privacy Mode, wiki-link, and PWA install preference
- `app/shell/AppBarPreferences.vue` — app-bar theme and language preferences for both account states
- `nuxt.config.ts` — boot script, light skeleton fallbacks, pinned `colorMode`, PWA meta tags, and Service Worker version stamping

## Progressive Web App (PWA)

**Summary.** TarkovTracker is installable as a standalone PWA via `public/manifest.webmanifest`
and a zero-dependency, build-stamped Service Worker (`public/sw.js`) without installing third-party
PWA build plugins. Dynamic, authenticated, and large-asset routes always bypass the Service Worker,
and update reloads never run while unsaved in-memory progress exists (`CONTEXT.md`).

### Invariants

- `app/utils/pwaCachingPolicy.ts` defines the canonical request classification and cacheability rules
  mirrored in `public/sw.js`: non-GET requests, cross-origin requests (Supabase, Stripe, analytics),
  `/api/*`, `/auth/*`, `/oauth/*`, `/overlay/*`, `/profile/*`, `/@*`, `/_internal/*`,
  `/stash-scan/*`, `/raid-server/*`, `public/sw.js`, and `_tt_retry` entry-recovery navigations always
  bypass the Service Worker (`NetworkOnly`).
- `/_nuxt/*` uses cache-first with bounded entry pruning (with `/` entry `/_nuxt/*` assets
  precached during `install`); `/img/*`, `/icons/*`, `public/favicon.ico`,
  `public/apple-touch-icon.png`, and `public/manifest.webmanifest` use stale-while-revalidate;
  same-origin non-excluded navigations use network-first with a bounded shell cache that retains
  `/` as the app-shell fallback. Responses with `Cache-Control: no-store`, non-200 status, or
  non-`basic` type are never cached.
- `public/sw.js` never calls `skipWaiting()` during `install`. When an older worker still
  controls open clients, activation waits for an explicit `SKIP_WAITING` message from
  `app/composables/usePwa.ts` after `hasUnsavedProgressChanges()` confirms no unsaved in-memory
  progress would be discarded across reload (browsers may activate a waiting worker on next load
  after all controlled clients close).
- `scripts/nuxt/buildHooks.ts` (`stampServiceWorkerVersion`) stamps the Nitro-compiled `sw.js`
  cache version and `/` entry `/_nuxt/*` precache asset list on every production build and fails
  the build if either placeholder is missing.
- `public/_headers` serves `public/sw.js` with `Cache-Control: no-cache, no-store, must-revalidate`
  while preserving `frame-ancestors 'self'` on `/*`.

### Files

- `public/manifest.webmanifest` & `public/icons/` — installable manifest and `192x192`, `512x512`,
  and maskable icons
- `public/sw.js` & `app/utils/pwaCachingPolicy.ts` — Service Worker runtime and tested caching policy
- `public/_headers` & `app/utils/csp.ts` — SW no-store headers and `worker-src` / `manifest-src` CSP
- `scripts/nuxt/buildHooks.ts` — build-time Service Worker cache version stamping
- `app/composables/usePwa.ts` & `app/plugins/pwa.client.ts` — client install/update lifecycle
- `app/shell/PwaUpdateBanner.vue` & `app/layouts/default.vue` — update prompt guarded by save status
