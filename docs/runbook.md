# Production Runbook

## Required Environment Variables

Canonical variable map (owner): [`architecture.md` §Environment Variables](./architecture.md#environment-variables).
Naming: `NUXT_*` = Nuxt private (server-only), `NUXT_PUBLIC_*` = Nuxt public (browser-exposed).

**Nuxt app (Cloudflare Pages):** see the canonical map for `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
`NUXT_SUPABASE_SERVICE_KEY`, `APP_URL`, `API_ALLOWED_HOSTS`, and `API_TRUST_PROXY`. Plaintext
variables stay in `wrangler.toml`; encrypted secrets stay in the Pages dashboard. Previews use
`CF_PAGES_URL`. Forwarded headers are trusted only when `API_TRUST_PROXY=true` or `NITRO_PRESET`
is explicitly set to a `cloudflare*` preset.

### Stripe checkout (Nuxt server)

See the canonical map for `STRIPE_SECRET_KEY` and the nine `STRIPE_PRICE_*` IDs used by the Nuxt
`/api/stripe/checkout` route to create Checkout Sessions.

When changing prices for new signups, create replacement recurring Prices on the existing Stripe
products and set the `tarkovtracker_supporter_tier` metadata on each new Price to `scav`, `timmy`, or
`chad`. Update the checkout IDs in `[env.production.vars]` in `wrangler.toml` and match the prices
shown on the supporter page. Keep the original Prices available for existing subscriptions and leave
those subscriptions on their current Prices.

Prepare a Stripe Customer Portal configuration that offers the same prices as Checkout for voluntary
plan switches. Set `STRIPE_PORTAL_CONFIGURATION_ID` in `[env.production.vars]` alongside the new
Checkout IDs so the site switches both together. Keep the current live portal configuration in use
while preparing its replacement. An existing subscription stays on its current Price until the
supporter chooses a different plan.

The supporter page allows one Checkout request at a time across all tiers and the one-time form.
For up to 24 hours, retrying a failed request with the same selection in the same page uses the
same attempt ID. The route scopes that ID to the signed-in user before passing it to Stripe as
an idempotency key. Clients served before this change can still omit the ID.

#### Supporter funnel reporting

In GA4 Explore, create a closed funnel starting with `page_view` on the `/supporter` page
(`Page path and screen class` equals `/supporter`). Follow with `support_offer_click`,
`support_checkout_request`, and `support_checkout_created`. Use indirectly followed steps
within one day and break down by device category. For the dashboard entry path, start with
`support_banner_impression`, then `support_banner_click`, then the support page.

For the sign-in step, create a separate funnel from `support_offer_click` with
`login_required = yes` to `support_login_complete` and then `support_checkout_request`.
Register event-scoped custom dimensions for `login_required`, `offer_type`, `tier`, and
`billing_interval` before collecting the baseline. Review `support_checkout_error` alongside
the handoff rate. GA4 measures the opted-in audience on browsers where its tag loads. A GA4
handoff means Checkout returned a redirect URL.

For paid, expired, open, and completed-unpaid Checkout Sessions, run the aggregate Stripe report
with the live TarkovTracker account's restricted key (Checkout Sessions read access only).
Inject `STRIPE_REPORTING_KEY` from the operator's secret store. The key stays out of app and CI
configuration.

```sh
node scripts/ops/supporter-checkout-funnel.mjs YYYY-MM-DD YYYY-MM-DD
```

The report uses UTC session creation dates, with an exclusive end. Use weekly cohorts and a
rolling 90-day view ending at least a week ago so payment outcomes have time to settle. Divide
paid sessions by created sessions for that cohort. A session can expire without a payment
attempt, and a completed-unpaid session can still settle. The report counts sessions, including
repeat tips and new subscription checkouts. Renewals, refunds and disputes are tracked in Stripe
Billing and Payments. Use each system's own denominator because Stripe includes payments from
people who declined GA4 consent and people who never returned from Checkout.

### Stripe webhook (Supabase Edge Function `stripe-webhook`)

Receipt completion, fenced retries, migration-before-handler rollout and historical receipt
disposition: [Stripe webhook recovery](./stripe-webhook-recovery.md).

Set these in Supabase Dashboard → Project Settings → Edge Functions (canonical definitions in
[`architecture.md` §Environment Variables](./architecture.md#environment-variables) and
`supabase/functions/.env.example`):

- `STRIPE_WEBHOOK_SECRET` (Stripe Dashboard → Webhooks → Signing secret)
- `STRIPE_SECRET_KEY` (Stripe Dashboard → Developers → API keys); required so refund and
  dispute events can correlate the charge back to its subscription/customer before revoking
  supporter access. The function refuses to start without it.
- Keep the original nine `STRIPE_PRICE_*` IDs in Supabase. The webhook recognizes these IDs for
  grandfathered subscriptions. It reads `tarkovtracker_supporter_tier` from replacement Stripe
  Prices so a voluntary plan change follows the current Price's tier.
- `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_URL` (auto-injected in hosted Supabase)
- `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`, `DISCORD_SUPPORTER_ROLE_ID` for role sync. The
  per-tier role IDs `DISCORD_SCAV_ROLE_ID` / `DISCORD_TIMMY_ROLE_ID` / `DISCORD_CHAD_ROLE_ID` are
  optional for local and preview deployments (role sync skips the tier role when one is unset), but
  production must set all three because the supporter page and Terms advertise tier roles for
  recurring supporter subscriptions as a live perk (no "coming soon" qualifier).
- `DISCORD_LINKED_ROLE_ID` for the role applied after a user links Discord from Settings.
- `APP_URL` for `admin-cache-purge` cache-key construction.

Configure the Stripe webhook endpoint to send:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.paid`
- `invoice.payment_failed`
- `charge.refunded`
- `charge.dispute.created`

Checkout is only for the first subscription. Existing active or past-due subscribers change tiers,
cancel, and update payment methods through Stripe Customer Portal. A partial refund does not revoke
access; full refunds and chargebacks follow the revocation policy in the webhook.
Configure one Stripe product per tier (Scav, Timmy, and Chad), with that tier's monthly, six-month,
and yearly prices. Enable Customer Portal subscription updates across those three products, with
`price` as an allowed update and immediate invoicing for prorations. Stripe rejects a portal product
that contains multiple prices with the same billing interval, so do not collapse tiers into one
product.

### Account IP audit

- `NUXT_ACCOUNT_IP_HASH_SECRET` (canonical map) for the Nuxt `/api/account/activity` route. It
  stores an HMAC digest of each authenticated user's IP address, never the raw address. Use a
  unique, long random value and retain it while historical hashes need to remain comparable.

## Optional Environment Variables

See the canonical map for `NUXT_LOG_SINK_URL`, `NUXT_PUBLIC_CLIENT_LOG_SINK_URL`,
`NUXT_PUBLIC_PROGRESS_DIAGNOSTIC_SINK_URL`, `NUXT_PUBLIC_LOG_LEVEL`, `NUXT_TEAM_MEMBERS_RATE_LIMIT_PER_MINUTE`,
`NUXT_TEAM_MEMBERS_CACHE_TTL_MS`, `NUXT_SHARED_PROFILE_RATE_LIMIT_PER_MINUTE`, and
`NUXT_SHARED_PROFILE_CACHE_TTL_MS`. Operational note: set the browser log sink at build time to
`/api/logs/client` only when the edge/WAF rate limit for that path is enabled, or use an external
collector URL. `NUXT_PUBLIC_PROGRESS_DIAGNOSTIC_SINK_URL` separately enables only aggregate progress
metrics; when targeting `/api/logs/client`, it has the same edge-protection prerequisite. Keep general
browser log forwarding disabled when enabling these metrics alone. Verify delivery to the approved
retention/query destination after rebuilding the application.

The production `/api/logs/progress` collector, production-only service binding,
protection prerequisites, retention and staged verification are documented in
[Aggregate progress diagnostics](progress-diagnostics.md). Production enables only
the aggregate progress sink; general, root/local and preview logging stay disabled.
The [approved rollout evidence](https://github.com/tarkovtracker-org/TarkovTracker/issues/960#issuecomment-6908809905)
records the synthetic delivery/privacy checks and pre-activation PostgreSQL baseline.

## Search and OAuth analytics

App page views omit the `q` search parameter from page paths, locations, and internal referrers.
Changing or clearing only `q` does not emit a page view. Keep the production web stream's enhanced
measurement for browser-history page changes and site search disabled. The application sends
its own page views.

Compare `login_start` with `login_callback` and `login_callback_success` in an ordered funnel.
Use `login_error` for failures starting OAuth. Callback failures are reported as
`login_callback_provider_denied`, `login_callback_provider_error`,
`login_callback_session_timeout`, and `login_callback_session_error`. Callback events carry only
the known OAuth method (or `unknown`). A start without a callback may reflect abandonment or
unavailable analytics.

## Guided setup and import analytics

Use `setup_step_view` for the seven guided setup screens. The event carries `setup_step` and,
after the start screen, `setup_path` (import, manual, or backup). Returning to a step is another
view. `setup_save_result` reports whether profile or manual catch-up saves were confirmed.

Use `progress_import_started`, `progress_import_preview`, `progress_import_apply`, and
`progress_import_finished` to measure import attempts. Break down by `import_source`
(backup, eft_logs, or tarkov_dev) and `import_surface` (guided_setup or settings). On
`progress_import_finished`, `save_result` is `cloud_confirmed`, `applied`, or `failed`.
Backup imports and local-only log/profile imports report `applied` when the in-app update
succeeds without a cloud acknowledgement. A multi-mode Tarkov.dev import emits one save result
per successfully applied mode, even if a later mode fails. Failures include a bounded
`failure_reason`. Superseded-progress archives report `recovery_copies_available` when all
copies are available for review, including copies the browser already had. That flow skips
preview and apply events. GA4 receives only the categorical values described here.

Register `setup_step`, `setup_path`, `import_source`, `import_surface`, `save_result`,
and `failure_reason` as event-scoped custom dimensions for GA4 reports.

## Pre-Deploy Validation

1. `pnpm run format:check`
2. `pnpm run lint`
3. `pnpm run typecheck`
4. `pnpm run test`
5. `pnpm run supabase:check`
6. `pnpm run build`
7. `pnpm run audit:dependencies`

## Seasonal Rollover

Seasonal progress is reset by advancing the active season number, not by deleting rows. The new
number selects a fresh `(user_id, seasonal, season_number)` row for every account; historical rows
remain available for rollback and audit but are excluded from active progress, teams, profiles,
backups, prestige, realtime, and public API reads.

Stage and verify each rollover during the no-write gap between seasons:

1. Prepare the next `ACTIVE_SEASON` values, matching database functions, metadata assertions, and
   displayed season copy on separate application and database branches. Set `startsAt` to the
   exact announced UTC instant and leave `endsAt` as `null` until an end is announced; never
   estimate one. Run the normal pre-deploy validation plus the Supabase DB and API gateway suites
   for both final states.
2. At the cutoff, close the write gate with a forward migration that makes
   `private.seasonal_tracking_open()` return `false`. Verify that legacy writes are blocked, then
   remove Seasonal from the app's `TRACKING_GAME_MODES`. The sidebar's profile menu keeps Seasonal visible but
   disabled; other mode selectors hide it. Handle any approved data retention cleanup
   separately while writes are paused.
3. With the gate still closed, deploy the database migration that replaces
   `private.active_season_number()`, `private.active_season_starts_on()`, and
   `private.active_season_ends_at()` with the next season's values. Verify all three functions.
4. When the new catalog and the application release are ready, reopen the database gate in a
   forward migration that replaces `private.seasonal_tracking_open()` to return `true`. Verify
   the active season and open gate in production before deploying the app that updates
   `ACTIVE_SEASON` and adds Seasonal back to `TRACKING_GAME_MODES` in `app/utils/constants.ts`.
   Use separate merges because the database and app deployment order is uncontrolled.
5. Verify the app countdown and selector, the new-season `/progress` row, and a Seasonal write.
   Verify that an app client stamped with the previous season still syncs PvP and PvE while its
   Seasonal entry is skipped. Confirm that Seasonal API clients are ready to send new-season
   progress before announcing the opening.

### Correcting an end time within the active season

The end of the current season lives in three places. Change all of them for one correction:

1. `ACTIVE_SEASON.endsAt` in `app/utils/constants.ts`, which drives the countdown and log import.
2. `private.active_season_ends_at()`, replaced in a forward migration.
3. `ends_at` for that season in `public.season_supporter_pass_windows`, when the season sells a pass.
   Set it to `private.active_season_ends_at()` in the same or a later migration. Match the prior
   value in the `WHERE` clause so a rerun or a date that an operator already changed is left alone.

The database selects writable Seasonal rows by season number, so the app and database changes can
deploy in either order. The pass end is different: it closes new sales and changes when existing
passes expire, subject to the 90-day minimum and any 365-day ceiling. Changing it notifies buyers'
open tabs and queues a Discord role sync for linked accounts.

After both deploy, verify the displayed cutoff, the active season number, and the two database
timestamps. This query should return equal timestamps:

```sql
SELECT private.active_season_ends_at() AS season_end, w.starts_at, w.ends_at
FROM public.season_supporter_pass_windows w
WHERE w.season = private.active_season_number();
```

After a pass end changes, also confirm that overdue jobs in `private.season_pass_discord_jobs` do
not grow.

If the same season is still active and the correction must be reverted, restore the prior app
timestamp and use a separately reviewed forward migration to restore the prior database timestamp
and pass end. Restore `NULL` only when no end was recorded before. That reopens sales with no closing
time, and capped passes fall back to their 365-day ceiling. Repeat those checks after both reversions
deploy.

## Deployment

### Internal game-data browser verification

Application support is disabled by default and does not itself enforce CDN access.
Use the [browser-clearance rollout and rollback procedure](./tarkov-clearance-rollout.md)
for staging, alias closure, Access-protected automation, exact production approval and
readback evidence. **Disable the edge challenge rule before removing frontend recovery.**
Production deployment, Cloudflare mutations and merge require separate approval.

Tracker merges deploy Pages and Supabase through their integrations. The API Worker builds
independently from API-repository merges matching its watch paths; none of these deploys are
GitHub Actions deployments. Checks appear on the corresponding source repository's commit:

| What                                  | Mechanism                    | Check on the source commit    |
| ------------------------------------- | ---------------------------- | ----------------------------- |
| Frontend                              | Cloudflare Pages Git build   | `Cloudflare Pages`            |
| `api-gateway` Worker (API repository) | Cloudflare Workers Git build | `Workers Builds: api-gateway` |
| DB migrations **and** Edge Functions  | Supabase GitHub integration  | `Supabase Preview`            |

The existing `api-gateway` Worker deploys only from `tarkovtracker-org/TarkovTracker-API/main`,
root `/`, with empty build command and deploy command `pnpm run deploy`. That command prepares
the generated workspace contracts before Wrangler bundles the Worker. The old Tracker source
trigger is disconnected. Build caching remains enabled and preview builds remain disabled.

Its watched API-repository inputs are `src/**`, `progress-contracts/**`,
`scripts/prepare-contracts.mjs`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`,
`tsconfig.json`, `worker-configuration.d.ts`, `wrangler.toml`, `.nvmrc` and `.npmrc`, with no
exclusions. Tracker-only merges do not deploy the API Worker. For API deployment, secrets and
rollback, use [API operations](https://github.com/tarkovtracker-org/TarkovTracker-API/blob/main/docs/operations.md).
Consumer source/tag pins, compiled contracts and all-mode integration tests remain here:
[API ownership](api-ownership.md). `/health` reports a fixed version; verify build SHA to active
Worker version through Workers Builds and the deployment record.

The Supabase check keeps the name `Supabase Preview` on `main`, where it targets the **production**
project rather than a preview branch. Per-PR preview deploys are intentionally disabled to avoid
per-preview billing, which is why the same check reports `skipping` on pull requests.

Two things need operator attention beyond the automated integrations.

First, ship the frontend and both Supabase migrations as one release. The migrations remove the
client broadcast permission and the direct write grants that older bundles rely on, and deployment
order across the three integrations is uncontrolled. After the release, reload or close stale tabs:
a tab still running the previous bundle keeps a channel and write path that no longer exist and will
stop receiving team updates until it reloads.

Second, apply `20270101043000_private_listener_topics.sql` before rolling out the private
listener bundle. Check both deployments. If the frontend arrives first, private joins can fail
until the policies are installed. Verify signed-in progress, supporter status, membership and
system updates after a reload and reconnect. For a signed-in team member, also confirm that
`public:teams:id=eq.<team-id>` reaches `SUBSCRIBED` after both steps and that the initial
team metadata loads. Verify the join directly because the Realtime publication omits `teams`,
so a metadata edit will not send a row event. The new policies allow authenticated callers to
join their own topics and team members to join the team row topic. Neither grants client writes.
The `public:` prefix on row listeners names the table schema. All app channels set `private: true`.

Keep **Allow public access** enabled during rollout so older tabs can still join. After those
clients have refreshed, schedule a separate approved settings change to disable public access.
Saving Realtime settings disconnects all clients. Verify reconnects and live updates again.
If older clients still need public joins, restore the setting and reload affected tabs.

With the setting enabled, anyone holding the public API key can join a public topic named
`team:<id>`. Realtime treats it as a separate channel from the private one and passes no messages
between them, so that client neither receives the private channel's broadcasts nor reaches its
members. The `realtime.messages` policies decide only who may join a private topic and use Broadcast
or Presence on it. They do not cover public topics or Postgres Changes rows: on either kind of
channel, table RLS decides who receives inserts and updates. `DELETE` events skip RLS. On a table with
RLS enabled, as every table the migrations publish has, they carry only the primary key. Without RLS,
the table's replica identity decides what they carry, and `FULL` sends the whole old row.

See [settings](https://supabase.com/docs/guides/realtime/settings),
[channels](https://supabase.com/docs/guides/realtime/concepts#channels) and
[authorization](https://supabase.com/docs/guides/realtime/authorization).

The `realtime.messages` policy for the private `team:<id>` topic comes from
`20260830120000_secure_team_realtime_channels.sql`. The migration deliberately
leaves no client INSERT policy for `team:<id>`, so no team member can publish broadcasts there. The
only topic members can publish to is `team-map:<id>:<roster hash>`, added by
`20261231200000_team_map_positions.sql` for [team positions](./systems/tasks.md#team-positions).

The steps below are therefore mostly verification. The manual commands are a fallback for when an
integration fails or is unavailable, not the normal path.

1. Merge to `main` and verify CI workflow `Validate`, `Supabase DB`, and `Workers` jobs are green.
2. Confirm the Pages project remains **fail open** so prerendered public documents and finite
   client documents still serve if the Functions daily quota is exhausted. Dynamic `/profile/*`,
   `/api/*`, and `/overlay/*` paths require available Functions capacity; missing static paths must
   return HTTP 404. Verify the document inventory and routing described in
   [Public rendering and discovery](architecture.md#public-rendering-and-discovery).
3. **Verify DB migrations applied.** The Supabase integration applies pending migrations on merge.
   Confirm rather than assume:

   ```bash
   supabase migration list --linked   # any row with a blank REMOTE column is still pending
   ```

   If a migration is still pending, apply it manually:

   ```bash
   supabase db push --linked
   ```

   `db push` is safe to run when nothing is pending — it reports `Remote database is up to date`.
   Verify the object itself landed, not just the version row; for a constraint, check
   `pg_constraint` (`convalidated = false` is expected for `NOT VALID`).

   **Deployment ordering:** the [Supabase GitHub integration](https://supabase.com/docs/guides/deployment/branching/github-integration#what-runs-on-each-push)
   applies config, migrations, seed, then Edge Functions. The old deployed function remains
   active while migrations run, so migrations must be compatible with that old handler until
   the new function version is active. Workers deploy independently and can reach a new DB
   object before its migration; land required objects in an earlier release when that dependency
   matters. Adding backward-compatible DB objects ahead of callers can be safe; constraints
   and behavior changes may require staged compatible callers first.

   **Constraint/validation ordering:** the same applies when a migration adds a CHECK constraint
   that an Edge Function also enforces in application code (e.g.
   `api_tokens_token_value_game_mode_match` and the `tokenValue` guards in `token-create`). If the
   constraint lands first, the still-unvalidated function can attempt a write the constraint
   rejects, and the resulting Postgres `23514` (`check_violation`) surfaces as whatever that
   function maps `23514` to — `token-create` reports it as `409 Token limit reached (3 active)`,
   which sends debugging the wrong way. Ship the function validation in an earlier release than the
   constraint when that distinction matters.

4. **Pre-deploy secret check (api-gateway Worker):** before merging a change that relies on
   `IP_HASH_SECRET` (e.g. any change to abuse-gate logs that emit `ip_hash`), confirm the secret is
   already provisioned on the production `api-gateway` Worker. Run these commands only from
   the TarkovTracker-API checkout; Tracker's root Wrangler config is for Pages:

   ```bash
   pnpm exec wrangler secret list --config wrangler.toml
   # If absent, provision it only with explicit secret-change authorization:
   pnpm exec wrangler secret put IP_HASH_SECRET --config wrangler.toml
   ```

   The api-gateway Worker auto-deploys from the API repository's `main` on merge. If `IP_HASH_SECRET` is absent at
   deploy time, `abuse_gate_429` and `abuse_gate_unavailable` log lines emit `ip_hash: null`,
   defeating the IP-level abuse observability the change introduced. Provision the secret **before**
   merging so the first post-merge request already has a non-null HMAC identifier.
   Do not commit the value.

5. Confirm the `Cloudflare Pages` and `Supabase Preview` checks succeeded on the merge commit. If
   an API-repository merge matches the Worker watch paths (or matching is bypassed by Cloudflare),
   also confirm its `Workers Builds: api-gateway` check and exact active version there. Unwatched
   docs-only changes normally create no Worker build/check. Tracker merges do not deploy the API.
   `/health` reports a fixed version, so it identifies no build.
6. **Verify Edge Functions deployed.** The Supabase integration deploys every function under
   `supabase/functions/` on merge; confirm each changed function reports a new version in the
   Supabase dashboard. Manual fallback:

   ```bash
   supabase functions deploy --use-api
   ```

   Deploy **all** functions, not one. A scoped `supabase functions deploy <name>` omits
   `supabase/functions/deno.json`, so the bare specifiers it maps (`shared/auth`) fail to resolve
   and the deploy is rejected with a `Relative import path ... not prefixed with / or ./ or ../`
   bundling error. `--use-api` applies the per-function `verify_jwt` settings from
   `supabase/config.toml`.

7. Confirm workers are serving the expected revision:
   - `api-gateway` from the API repository
8. Smoke test:
   - `https://tarkovtracker.org`
   - `https://api.tarkovtracker.org/health`

Older manual backups can contain imported tarkov.dev profile snapshots until regenerated.

### Admin audit retention

Check the latest `admin-audit-log-retention` result in Supabase Cron. Compare the
`tarkov_cache_purge` setting through an authorized server connection with
`data.lastPurgeAt` from `/api/tarkov/cache-meta`. The endpoint should report the same
timestamp or a newer successful purge, even after older audit rows expire. For deployment order
and pre-deploy checks, see the [original retention rollout](https://github.com/tarkovtracker-org/TarkovTracker/blob/cc17517efef063c8970308a0cbc38fbcb45064f2/docs/runbook.md#admin-audit-retention-rollout).

### Account deletion recovery

If deletion fails, inspect pending and in-progress jobs and the latest
`account-deletion-retry` and `inactive-account-cleanup` runs. The HTTP maintenance gate
does not pause cron. The database jobs roll back team changes if the Auth billing guard
raises `23514`. A concurrent job change or an error while recording a retry failure can leave the
job row unchanged. Cron status alone cannot confirm each deletion. Check available database
warnings and current account and job state before intervening.

Never restore the old team-first handler after the billing guard migration. If the billing-safe
handler cannot run, keep or redeploy the maintenance gate under the
[original cutover safeguards](https://github.com/tarkovtracker-org/TarkovTracker/blob/cc17517efef063c8970308a0cbc38fbcb45064f2/docs/runbook.md#billing-deletion-cutover).
Verify the active function revision and test both refusal and eligible deletion with disposable
accounts before restoring service.

### Discord linking and role sync

The Settings Discord card reads the unique username from the matching Discord auth identity, not
the display name or cached `discord_username` (which may contain a numeric ID or display name).
If the username is unavailable, the card shows "Discord account linked" and keeps role sync and
unlink available.
The same provider-and-ID lookup selects the identity to unlink; if it is missing, the link stays
active and no roles are revoked.

Discord identity linking returns to `/settings?discord_linked=1#account`. Supabase readiness
exchanges its PKCE `code` before the card loads the link or synchronizes roles, then removes
`code` and `sb_flow_id` while preserving the link marker and account tab. Other Settings or team
invite `code` parameters are not OAuth callbacks.
While a code is pending, the app hides any stored session from the Supabase client, because the
client refreshes an expired session before it exchanges a code. A stalled or rejected refresh
therefore cannot block the sign-in. The stored session becomes readable again if the exchange fails.
If session readiness fails, the card keeps the complete callback URL for a reload/retry and
does not load the link or synchronize roles with a stale session.
Callback readiness rejects after its time budget while the code exchange is still pending.
An exchange failure remains visible to subsequent readiness callers until a page reload; a
slow exchange that later succeeds can satisfy a later readiness call without exchanging twice.
The normal `/auth/callback` page retains its five-second session-settle allowance after a
pending readiness timeout, awaiting confirmed callback readiness before reporting success.
A restored session alone does not complete the callback or count as a successful login.
Navigating to an authenticated or admin route while the callback is pending cancels that
navigation without clearing the existing session or discarding the callback URL. Access to
the protected route remains blocked until readiness succeeds.

When a user unlinks their Discord identity, the `discord-unlink` Edge Function first revokes all
managed roles from that Discord account, then the client removes the identity and the database
trigger deletes the corresponding `discord_account_links` row and clears the denormalized supporter
Discord ID. Eligible lifetime and active-subscription roles are restored when an identity is linked
again. Manual role sync removes stale tier roles, preserves the base Supporter role for users with
paid support history, and reports a join-server warning when the Discord account is not a member of
the configured guild.

## Reusable production QA accounts

Two ordinary test identities in production project `knptqelvsodccnoehmbj` are retained between
authorized smoke tests:

- **Owner:** `production-smoke-owner@tests.tarkovtracker.invalid`, user ID
  `663b3094-f3bd-41aa-81c7-b50a801d2ba1`.
- **Member:** `production-smoke-member@tests.tarkovtracker.invalid`, user ID
  `d5004745-9d38-4b5f-8da4-1f3abca83907`.

Their trusted Auth `app_metadata` has `production_smoke: true`,
`production_smoke_label: "owner"` or `"member"`, and
`production_smoke_project: "knptqelvsodccnoehmbj"`. Verify the project, exact user IDs, emails,
markers, ordinary `authenticated` role, and absence of super-admin status before issuing a session.
These markers identify fixtures; they grant no application privileges or billing benefits.

Generated credentials are encrypted in the Supabase Vault secret
`tarkovtracker.production-smoke.accounts`. Access it only through an already authorized operational
connection. Do not print decrypted values or put them in Git, tool output, process arguments, or
browser storage. Verify `anon` and `authenticated` have neither Vault schema usage nor SELECT on
`vault.secrets` or `vault.decrypted_secrets`; never grant browser access to the secret.

Production email/password sign-in is disabled. To test the existing OAuth-only application without
changing Auth providers or sending email, an authorized server-side Auth administrator can issue
`auth.admin.generateLink({ type: 'magiclink', email })` for the verified fixture, then exchange the
returned `properties.hashed_token` with `auth.verifyOtp({ token_hash, type: 'magiclink' })`. Verify
the returned user's ID, trusted markers, and role again. Keep generated links and OTP material
private and short-lived. Only the resulting ordinary user session belongs in an isolated test
browser; privileged keys stay outside the browser. See the official
[generateLink](https://supabase.com/docs/reference/javascript/auth-admin-generatelink) and
[verifyOtp](https://supabase.com/docs/reference/javascript/auth-verifyotp) contracts.

Run saves, reloads, disconnected edits, imports, team/profile reads, and API checks against these
identities through normal application, RPC, and Edge Function paths. Use temporary teams and API
tokens; after testing, leave as the member, disband as the owner, revoke every test token, restore
private profile visibility, sign out test sessions, and remove local session/credential files.
Retain both accounts and the encrypted Vault record. This fixture does not authorize deployments,
migrations, or writes to other accounts.

The accounts follow the ordinary [inactivity policy](./account-retention.md). Successful sign-in
and authenticated testing renew their activity; keeping the fixture does not exempt it from
inactivity cleanup. Follow that policy when scheduling fixture reuse; do not grant supporter,
Storage, or administrator privileges to bypass retention. Credentials can be rotated through an
authorized operation without changing account IDs.

## Known Benign Database Signals

These show up in Supabase logs / query performance and are expected. Do not treat as incidents.

1. `database "supabase_admin" does not exist` (SQLSTATE `3D000`, FATAL)
   - Source: Supabase platform-internal process on the DB host. The log event shows
     `parsed.connection_from: ::1` (loopback), `parsed.user_name: supabase_admin`,
     `parsed.command_tag: startup`. A local health/liveness probe authenticates as the
     `supabase_admin` role without specifying a database, so libpq defaults the db name to the
     role name, which doesn't exist.
   - Not us: no repo, edge function, CI, or app connection uses the `supabase_admin` Postgres
     role (app + functions use `@supabase/supabase-js` over HTTPS). Not fixable from our account.
   - Handling: suppress in log views / drains by excluding `sql_state_code = '3D000'` with
     `user_name = 'supabase_admin'`. Safe because our app never connects as `supabase_admin`.

2. `realtime.list_changes(...)` as the top query by total time (role `supabase_admin`)
   - Source: Supabase Realtime's continuous WAL poller. Tops the chart by call volume, not
     latency (low mean time, ~99.9999% cache hit). Expected for an always-on poller.
   - Health checks: replication slots are `active`/`streaming` with `0 GB` lag, and the
     `supabase_realtime` publication is explicitly scoped to a named table list (not
     `FOR ALL TABLES`). This is the desired configuration. The current list is
     `public.user_progress` (added by `20251205120619`), `public.user_system` (added by
     `20260830120000`), `public.supporters` (added by `20260714065213`), and
     `public.user_game_mode_progress` plus `public.team_memberships` (both added by
     `20260804043342`). Verify with
     `SELECT tablename FROM pg_publication_tables WHERE pubname = 'supabase_realtime';` and update
     this list whenever a migration adds or removes a table.
   - Watch for: occasional high max-time correlates with an inactive/lagging replication slot.
     Verify with `supabase inspect db replication-slots --linked` (lag should stay ~0).

3. Duplicate realtime-enable migrations (benign)
   - `20251205120619_enable_realtime_user_progress.sql` plus `_dup_1` (`20251205171031`) and
     `_dup_2` (`20251205171557`) all run the same idempotent
     `ALTER PUBLICATION supabase_realtime ADD TABLE public.user_progress` (guarded by a
     `WHERE pubname...` existence check). Already applied to production; do not delete (would
     desync migration history). Avoid this duplicate-add pattern in future migrations.

## Progress sync database timing

The `snapshot-progress-sync-timing` Supabase Cron job runs at minute 07 of each hour. It
retains 30 days of cumulative Postgres call counts and execution time for the authenticated
PostgREST `sync_user_game_mode_progress` statement. The private table stores timestamps,
query IDs, and counters only. Query logging is independent of this job.

Use the Supabase SQL editor with an operator role to inspect
`private.progress_sync_timing_snapshots`. Check the job's run history under Integrations → Cron
if an expected hour is missing. The first measurement requires a real sync call, and a full
24-hour baseline needs two snapshots 24 hours apart.

For each query ID, compare snapshots with matching `stats_since` and `stats_reset`
(treat two null reset timestamps as equal) and nondecreasing counters. Use `captured_at` for
the actual endpoints. Divide the change in `total_exec_time_ms` by the change in `calls`.
If more than one query ID has valid endpoints, sum the elapsed-time deltas and call deltas
before dividing. If the combined call delta is zero, report that the interval had no calls.
Report gaps or changed query IDs as incomplete coverage. If deployment falls
between sampling times, use windows wholly on each side of the cutover and report their
actual boundaries. Gateway logs supply request-size cohorts separately.

### Progress sync timing by payload size

`private.progress_sync_payload_timing` records one row per successful authenticated
PostgREST sync with a valid HTTP `Content-Length`. It records wire bytes, the gateway request
UUID when available, and three elapsed durations in microseconds:

- `through_account_lock_us` includes validation, rate limiting, and acquiring the account row lock.
- `read_merge_us` includes reading and locking mode rows and merging the incoming progress.
- `persist_us` includes sanitization, mode and metadata writes, and building the RPC result.

The three phases measure the RPC body through result construction. The remaining time includes
collector overhead, gateway and PostgREST work, database connection acquisition, transaction commit
and response serialization. The collector stores no progress, account identifiers or query text.
It adds a private append-only write. Ordinary capture errors are isolated from the progress write,
and PostgreSQL's existing statement timeout and cancellation behavior still applies. The
`prune-progress-sync-payload-timing` Cron job retains the most recent 72 hours. PostgreSQL
query logging settings are independent of this collector.

For rollout verification, choose the first 24 complete UTC hours after the migration and
query both sources within the retention window. In Supabase API Gateway logs, use successful
timed POSTs to `/rest/v1/rpc/sync_user_game_mode_progress` with a valid
`request.headers.content_length`. In the timing table, use `started_at`. Group by UTC hour
and the same wire size bands, including 4–<6, 6–<8, 8–<10, 10–<12, 12–<14 and 14–<16 KiB.
Use the gateway event time for the final window and fetch a slightly wider database interval
when matching IDs near its boundaries.

1. Verify collection for all 24 hours and count unmatched gateway and database records.
   Treat a missing hour with gateway traffic as a collection gap. Check for duplicate IDs
   or mismatched byte counts before treating a match as valid.
2. Match timings by gateway `request_id` where available. For each matched request, subtract
   the sum of the three phase timings from `response.headers.x_envoy_upstream_service_time`
   after converting the phase timings to milliseconds. Report match coverage with the
   mean and p95 for each phase and the residual. The residual includes time outside the RPC
   body and cannot isolate specific upstream components.
3. If request IDs are unavailable, report the two sources by hour and size along with
   their counts. Keep their percentiles separate, because subtracting independent
   percentiles does not give a percentile of the residual.

## Database Migrations

### Immutable history and remote synchronization

Treat every migration on `main` as applied until verified otherwise. Applied/shared files are
immutable. Iterate on an unmerged migration only if no shared environment applied it.
Use a forward migration for schema, security or permission fixes. Keep compatibility phases,
heavy data work and separately authorized backfills distinct. Keep documentation and unrelated
formatting out of migration history.

1. Fetch main and run `git diff --name-status origin/main...HEAD -- supabase/migrations`. Stop on
   unexpected modifications, deletes or renames. Replay on an isolated local database with
   `pnpm run supabase:check`. Inspect affected functions, policies, triggers, grants and indexes.
2. Record Git SHA, CLI version, UTC capture time and verified project ref. Compare the remote ref
   against `ref` in the gitignored `supabase/.temp/linked-project.json`; `project_id` in `supabase/config.toml` is
   local. Check the pending version set and reviewed SQL.

   ```sh
   git rev-parse HEAD
   pnpm exec supabase --version
   pnpm exec supabase projects list
   pnpm exec supabase migration list --linked
   pnpm exec supabase db push --linked --dry-run --skip-vault
   ```

3. Use the [read-only observer](#production-database-observer) for history, preflight, locks and
   schema. When linked access is unavailable, match authenticated MCP project identity to the
   observer's `project_ref`; use the dedicated observer URL with `--db-url` for equivalent list
   and dry-run commands. Use bounded catalog-only MCP SELECTs for definitions, dependencies,
   ACLs and triggers missing from observer reports. Record the transport and any evidence gap.
   Keep TLS validation on, passwords in `PGPASSFILE`, and privileged credentials outside the
   observer. Avoid application rows, mutation routines, production debug logs and Vault updates.
4. A local-only version is pending. A remote-only version is missing from the checkout.
   Reconcile surprises before deployment. The history list compares timestamps, and a dry-run
   checks planning. Compare historical files with the deployed revision and verify SQL execution
   locally and affected remote objects separately.
5. Deploy the reviewed merged revision through the Supabase GitHub integration. PR preview
   databases are disabled. Check `Supabase Preview` on main, then repeat identity, expected
   history, dry-run, and affected catalog checks. A manual push requires explicit authorization.
   A version applied out of band must land as the exact deployed file with hashes and deployment
   evidence. Never mark it reverted to make the list match.

`migration repair` changes recorded history and `db pull` can update it. Remote repair, reset and
squash require separate authorization and recovery evidence. The legacy
`20260630075121_reconcile_prod_schema_drift` SQL reproduces manually applied production changes
on fresh databases. Stop if it appears pending against that production project and verify the
ledger before any authorized history reconciliation. Never replay it against the live schema.

### Execution and deployment safety

Read [Supabase agent rules](../supabase/AGENTS.md) before authoring a migration. Use bounded
transactions, explicit lock and statement deadlines, least privilege, and schema-first rollout
when frontend/backend deploy independently. Inspect blockers, long transactions, write rate,
table size, replication and dependencies before the write. Match migration steps to compatibility
requirements and use a forward repair if a deployed change needs correction. Inspect the ledger,
affected grants, RLS, triggers, jobs and feature behavior afterward. Supabase-managed extensions
can differ between local and production; compare affected catalogs instead of raw dump ordering.

For app progress freshness, use [progress sync](systems/progress-sync.md) for missing-column
fallback and independent clocks. Check two signed-in tabs, clears, 60-second hidden/reconnect,
offline edits, teammate refresh and reload before sign-off. Never backfill mode freshness from
account or visibility timestamps.

### Platform-owned public relation defaults

New application tables and views require explicit grants, RLS where relevant, and preserved
service-role privileges. For platform-created objects, the `postgres` migration role lacks
authority over `supabase_admin` defaults. Privileged extension creation can run as
`supabase_admin`; review the target schema and creating role. Prefer unexposed schemas where
supported. Recheck after extension changes, platform upgrades, restores, or new platform-owned
relations. Stop the related rollout on unexpected client access, verify effective/inherited/PUBLIC
and column grants, RLS and view settings, and escalate reserved-role fixes to Supabase Support.
Never grant reserved-role membership or add a privileged hook as a shortcut. Recheck service-role
DML and feature behavior after authorized remediation.

Preserve the distinction between `postgres` table/view defaults, provider-owned defaults and
sequence ACLs. The table/view hardening did not change sequence defaults. Default ACLs apply
only to new objects, and schema defaults add to global grants. Confirm the target and use
catalog-only SELECTs for the checks below.

Confirm the role boundary and extension delegation:

```sql
SELECT current_timestamp AS captured_at, current_database() AS database_name,
       current_user AS execution_role, r.rolsuper AS postgres_superuser,
       pg_has_role('postgres', 'supabase_admin', 'MEMBER') AS postgres_member_of_supabase_admin,
       pg_has_role('postgres', 'supabase_admin', 'SET') AS postgres_can_set_supabase_admin,
       current_setting('supautils.privileged_extensions_superuser', true) AS extension_creating_role
FROM pg_catalog.pg_roles r
WHERE r.rolname = 'postgres';
```

Inventory table/view and sequence defaults for **every creating role**, both global and `public`
scopes. Keep the object types separate: sequence privileges differ from table privileges.
Schema defaults add to global defaults; a schema-only revoke cannot cancel a global grant.
[PostgreSQL default privileges](https://www.postgresql.org/docs/17/sql-alterdefaultprivileges.html)
apply when objects are created, not retrospectively. An absent `pg_default_acl` entry means
PostgreSQL's built-in defaults, not missing owner privileges; for tables these do not grant client
access. Check grants to `PUBLIC` and roles inherited by the client roles as well as direct grants.

```sql
SELECT pg_get_userbyid(d.defaclrole) AS creating_role,
       CASE d.defaclobjtype WHEN 'r' THEN 'table/view' WHEN 'S' THEN 'sequence' END AS object_type,
       CASE WHEN d.defaclnamespace = 0 THEN '(global)' ELSE n.nspname END AS scope,
       CASE WHEN a.grantee IS NULL THEN '(empty ACL)'
            WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
       coalesce(array_agg(a.privilege_type ORDER BY a.privilege_type)
         FILTER (WHERE a.privilege_type IS NOT NULL), ARRAY[]::text[]) AS privileges,
       coalesce(bool_or(a.is_grantable), false) AS has_grant_option
FROM pg_catalog.pg_default_acl d
LEFT JOIN pg_catalog.pg_namespace n ON n.oid = d.defaclnamespace
LEFT JOIN LATERAL pg_catalog.aclexplode(nullif(d.defaclacl, '{}'::aclitem[])) a ON true
WHERE d.defaclobjtype IN ('r', 'S')
  AND (d.defaclnamespace = 0 OR n.nspname = 'public')
GROUP BY d.defaclrole, d.defaclobjtype, d.defaclnamespace, n.nspname, a.grantee
ORDER BY creating_role, object_type, scope, grantee;
```

Inventory public tables, partitions, views, materialized views, foreign tables and sequences,
including extension membership and effective relation-level access (schema USAGE included).
This complements rather than replaces the observer's column-grant report.

```sql
SELECT c.relname AS relation, c.relkind AS kind,
       pg_get_userbyid(c.relowner) AS owner, e.extname AS extension,
       c.relrowsecurity AS rls_enabled,
       (SELECT jsonb_object_agg(r.rolname, ARRAY(
          SELECT p.privilege
          FROM unnest(CASE WHEN c.relkind = 'S'
            THEN ARRAY['SELECT', 'USAGE', 'UPDATE']
            ELSE ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE',
                       'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN']
          END) AS p(privilege)
          WHERE pg_catalog.has_schema_privilege(r.oid, n.oid, 'USAGE')
            AND CASE WHEN c.relkind = 'S'
              THEN pg_catalog.has_sequence_privilege(r.oid, c.oid, p.privilege)
              ELSE pg_catalog.has_table_privilege(r.oid, c.oid, p.privilege)
            END
          ORDER BY p.privilege
        ))
        FROM pg_catalog.pg_roles r
        WHERE r.rolname IN ('anon', 'authenticated', 'service_role')
       ) AS effective_relation_privileges
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_catalog.pg_depend dep
  ON dep.classid = 'pg_catalog.pg_class'::regclass AND dep.objid = c.oid
 AND dep.objsubid = 0 AND dep.refclassid = 'pg_catalog.pg_extension'::regclass
 AND dep.deptype = 'e'
LEFT JOIN pg_catalog.pg_extension e ON e.oid = dep.refobjid
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
ORDER BY owner, relation;
```

### Function EXECUTE defaults

`20261022090000_revoke_postgres_client_function_defaults.sql` makes new `postgres`-created
functions closed by default. PostgreSQL grants function EXECUTE to `PUBLIC` globally, and a
schema-scoped revoke cannot cancel a global default, so the migration revokes `PUBLIC` globally
for `postgres` (every schema, including `private` and `pg_temp`) and revokes Supabase's
`anon`/`authenticated` grants in `public`. `service_role` keeps its `public` default. Existing
function ACLs are unchanged; `supabase_admin` defaults are platform-owned and unchanged.

Every role that calls a new function must be granted EXECUTE explicitly in its migration:
client roles, `service_role` outside `public`, and the roles whose RLS policies call it.
Readback after rollout: the global `postgres` entry must omit `PUBLIC`, and its `public` entry
must omit `anon` and `authenticated`. Supabase's `storage` entry keeps client grants; the repo
creates no `storage` functions.

```sql
SELECT CASE WHEN d.defaclnamespace = 0 THEN '(global)' ELSE n.nspname END AS scope,
       d.defaclacl
FROM pg_catalog.pg_default_acl d
LEFT JOIN pg_catalog.pg_namespace n ON n.oid = d.defaclnamespace
WHERE d.defaclobjtype = 'f' AND d.defaclrole = 'postgres'::regrole
ORDER BY scope;
```

### Legacy PvP/PvE storage retirement

The normalized readers are authoritative. Frozen legacy JSON must never reseed progress.
The drop migration `20261018203633_drop_legacy_progress_columns.sql` targets only
`public.user_progress.pvp_data` and `pve_data` plus retired dependencies. It preserves account
metadata, normalized rows, Seasonal history, archives, preferences and team data. Older clients
that still ask for the retired columns or RPCs must update. Keep compatibility account timestamps
and Realtime for normalized readers within the supported boundary.

Verify the migration ledger, normalized reads and saves, team progress, prestige and backup imports.
The [original drop procedure](https://github.com/tarkovtracker-org/TarkovTracker/blob/cc17517efef063c8970308a0cbc38fbcb45064f2/docs/runbook.md#legacy-pvppve-storage-retirement)
records the authorization, isolated restore and lock requirements. Physical reclamation still
requires separate low-traffic maintenance authorization, headroom and a lock/outage plan.

### Durable leave and kick cooldown rollout (#1031)

Verify the migration ledger, preservation triggers, private-table RLS/client denial and unchanged
RPC signatures and service-role grants. Confirm leave/disband/rejoin and kick/disband/recreate
still return 429 during the same-mode window, a missing target returns 404 without spending it,
and the other mode is independent. A failed transaction leaves the old schema intact. Recover
with a reviewed forward migration that preserves existing cooldown rows and permissions.
See [team cooldown invariants](systems/teams.md).

## Owner-only team expiry rollout

See [team invariants](systems/teams.md) for the hourly job, eligibility, 100-team atomic batches and
168-hour warnings. Treat both gates as off until observed. Use isolated QA to test owner warning
dates across devices/modes, join cancellation, a new clock after the last member leaves, and
disband fallback with other-mode teams and personal progress intact.

1. Verify the warning UI is live first. With separate grant approval, give the observer only
   `USAGE` on `private` and `SELECT` on `private.owner_only_team_cleanup_status`.
   Run `scripts/ops/prod-db canary` and `scripts/ops/prod-db owner-only-teams`; check both gates,
   aggregate receipts, runtime and errors. The telemetry canary alone cannot verify this view.
2. With explicit approval, call `private.begin_owner_only_team_warnings()` while deletion remains
   disabled. Confirm activation, job state and initialization receipts. Each existing solo team
   gets its own full warning clock when initialized.
3. After a full 168 hours of verified warning availability, repeat acceptance and inspect
   `cron.job_run_details` and batch receipts. Enabling `deletion_enabled` requires separate
   approval. Both the team deadline and the global warning floor must pass. Investigate
   inconsistent teams and repeated failed batches. The 100-row mutation cap does not cap scans.
4. Disable deletion to stop future disbands, or unschedule the job to pause all batches. The
   settings lock lets an in-flight batch finish atomically. A failed batch has no receipt.
   Preserve clocks. After interrupted warning availability, restore the UI and get approval
   to restart only the global clock. Wait another 168 hours before re-enabling deletion.

A flag cannot restore expired team rows/events. Use approved recovery if needed. Preserve the
account-deletion whole-transaction retry behavior for `55P03`.

## Production signals

Log markers do not send notifications. Configure the following starting rules in the approved
monitoring destination and route to the production on-call owner, including billing operations
for receipt failures. Send only signal, window, count and build if known; never forward raw
logs. Group repeats by signal and build. Verify receipt and recovery with a synthetic test
notification before relying on a rule. Do not trigger live billing failures to test delivery.

- **Availability:** Notify on failed `production-health.yml` runs or no completed run for two
  hours. This hourly guest browser test exercises rendered startup, not signed-in saves.
- **Pages:** Investigate five `[monitor] pages_5xx` entries in five minutes. These cover Nitro
  responses only. Check platform exceptions and edge status metrics separately. The optional
  `NUXT_LOG_SINK_URL` receives existing server logger calls via request `waitUntil` with a
  five-second transport timeout, not console markers. Review its data policy before enabling.
- **Browser:** In the private Worker logs filter `event = runtime_counts`, group by build and
  sum each counter over 15 minutes. Investigate ten combined Vue, window or rejection signals,
  any `payload_too_large`, or `failed / (accepted + failed)` above 5% with at least 20 such
  outcomes. Exclude superseded attempts. [Counters](progress-diagnostics.md#optional-runtime-counters)
  are opt-in, lossy and client supplied; corroborate before escalating. Silence is not health.
- **Billing:** Check Stripe Edge Function logs for `[monitor] billing_failed:terminal` immediately
  or three `[monitor] billing_failed:retryable` in ten minutes. On any nonzero `retryable`,
  `expired` or `terminal` in Postgres `[monitor] operational_counts`, follow
  [receipt recovery](stripe-webhook-recovery.md#receipt-monitoring). Deduplicate ongoing incidents.
- **Database:** Check any nonzero `lock_waits` with the observer below. This samples current
  database lock waits of at least 30 seconds every ten minutes, not all blocking incidents.
  Alert if neither `[monitor] operational_ok` nor `[monitor] operational_counts` appears for
  25 minutes. Verify LOG and WARNING visibility, the `operational-signals` cron owner and run
  history after migration. Check job failures and log ingestion before assuming a clean run.
  To suspend a costly monitor, have the database owner pause only this job via an approved
  forward change and mute its missing-heartbeat rule for the maintenance window.

## Production database observer

Use `scripts/ops/prod-db` for sanitized, read-only diagnostics. The
[observer spec](systems/prod-db-observer.md) owns credential isolation, TLS, target checks,
permissions, timeouts and the output contract. Keep the role free of writes, DDL, privileged role
inheritance and reachable large-object creation. A read-only transaction default is not the
permission boundary. Provision only separately authorized grants. The migration-history check
needs `USAGE` on `supabase_migrations` and column-level `SELECT (version)` on its ledger only.

```sh
PROD_DB_TARGET=local scripts/ops/prod-db health
scripts/ops/prod-db canary
scripts/ops/prod-db table-stats
scripts/ops/prod-db migration-history
scripts/ops/prod-db preflight --migration <reviewed-migration-path>
```

Use a verified direct/session connection with `sslmode=verify-full`, a mode-`0600` gitignored
env file, and explicit `PROD_DB_ENV_FILE` in the shell when overriding it. Keep credentials out
of command history and logs. Verify the canary after provisioning before enabling automation.
Do not automate production role provisioning or the production canary in migrations.

## Incident Triage

1. Check Cloudflare Pages / Workers deployment logs for failed builds, missing variables, or failed Git sync.
2. Check Supabase:
   - Auth service health
   - Edge Function logs
   - `admin_audit_log` for cache purge events
3. Check API protection failures:
   - verify `API_ALLOWED_HOSTS`
   - verify `API_PUBLIC_ROUTES`
   - verify proxy headers (`CF-Connecting-IP`, `X-Forwarded-For`) are present
4. Check log sink:
   - `/api/logs/client` ingest volume
   - external sink delivery status (`NUXT_LOG_SINK_URL`)

## Recovery Actions

1. If Supabase is degraded, temporarily raise cache TTLs:
   - `NUXT_TEAM_MEMBERS_CACHE_TTL_MS`
   - `NUXT_SHARED_PROFILE_CACHE_TTL_MS`
2. If profile/team endpoints are under abuse, lower rate limits:
   - `NUXT_TEAM_MEMBERS_RATE_LIMIT_PER_MINUTE`
   - `NUXT_SHARED_PROFILE_RATE_LIMIT_PER_MINUTE`
   - For `/api/tarkov-dev/profile`, add or tighten a Cloudflare rule; the app route also has a fixed per-IP limiter.
   - Cache API-backed shared rate limits are best-effort under concurrent bursts; use Cloudflare or Durable Objects for hard enforcement.
   - Full ownership map (Worker DO vs Edge mutation limits vs Pages vs Auth): [`rate-limiting.md`](./rate-limiting.md).
3. If API protection blocks valid traffic, update `API_ALLOWED_HOSTS` and redeploy.

### Browser progress authority rollback

After this release, IndexedDB `tarkovtracker-active-progress-v1` owns browser progress. The
`v2_progress` localStorage copy is imported once and then only observed, so it is stale after the
first edit. See [browser progress authority](systems/progress-storage.md#browser-progress-authority).

- Fix forward. Prefer a repair release that still reads IndexedDB; revert later changes, not this
  reader.
- Do not redeploy a pre-#1092 frontend as routine rollback. It reads the stale localStorage copy:
  guest edits made since the release disappear, and signed-in tabs can sync stale local state.
- If an old-code rollback is unavoidable, first announce that users should open Settings →
  Backup & Restore and use "Export locally saved device data and recovery copies". After the
  IndexedDB release returns, edits made by old code appear only as older-tab recovery copies in
  that card; users restore them from there.
- Verify a release by editing in two tabs, reloading both and confirming the edit persists with
  no recovery warning.

### Language-neutral catalog verification

The production release contains 52 neutral objects across 36 mode catalogs, 3 counts views, and 13 language bundles,
plus three independently validated whole English import snapshots. Follow the
[producer-before-consumer order](./systems/overlay-and-precompute.md#release-order).

1. Release the overlay's `overlay-neutral.json` sidecar alongside `overlay.json`.
   Verify both digests and that the sidecar's `$source` names the legacy artifact.
2. Verify the reviewed producer is deployed before changing the consumer.
3. Read the intended published overlay's `$meta.sha256`, then dispatch
   `precompute-tarkov-data.yml` on `main` with that `expectedOverlaySha` and both
   `lang` and `gameMode` empty. The production-precompute environment owns the KV
   edit and private overlay read credentials. A changed published SHA requires a
   new approved full run before promotion.
4. Require successful storage/readback for every immutable object, the exact 52
   scopes in `catalogRelease`, its matching `overlaySha`, and successful results
   for all three English imports. Retain the workflow run and diagnostic artifact.
   A filtered run, preview namespace, or older localized manifest cannot satisfy
   this gate.
5. Promote the consumer after the complete production manifest is available.
   Supply the private overlay read token through the `OVERLAY_TOKEN` process
   environment or a secret store. `pnpm run verify:overlay` must report all 52 scopes current and three current
   imports. It checks raw response digest/length, release timestamp, precompute
   source, cache policy, and overlay identity, retrying one concurrent release
   change. A `STALE` fallback does not certify the active release.
6. Wait at least 90 seconds after the successful producer readback, then confirm
   the same release is still active. If it changed, verify the new release and
   restart the wait. Purge browser metadata with **Purge Game Data**, then
   measure the uncached language switch and return to a fresh cached language.
   Require one `strings` request and zero game-data requests respectively. Check
   mode-specific objective translations with stable task/objective IDs. Retain
   production evidence before closing the issue.
7. Preserve the whole English import producer. Roll back only with a compatible reviewed
   application and complete snapshots within their seven-day retention window. Never pair
   a legacy localized writer with the current snapshot namespace.

### EFT import snapshot rollout (#1161)

The retained import contract serves only
`tasks-import-json-v1-en-{regular,pve,pvp-season}`. Each envelope uses format 2,
contains a complete English task catalog with its own mode, and includes overlay
identity and `storedAt`. The endpoint validates progress-critical task/objective
shape, scope, and bounded age before serving it. Missing, corrupt, wrong-mode, or
expired snapshots return 503.

For an incompatible import contract, land its reviewed producer before promoting
the consumer. Verify all three target envelopes in the selected namespace, their
expected overlay SHA, fresh storage time, and whole catalog shape. A current
neutral manifest alone cannot establish import readiness. An English-only
maintenance refresh can update imports, but leaves the neutral manifest unchanged.
Use the unfiltered run for the combined language-neutral release so the 52 neutral
scopes and all imports carry the intended source-overlay identity.

After deployment, all three `tasks-import?gameMode=` requests must return 200 and
`pnpm run verify:overlay` must certify their whole-catalog scope, provenance, and
response headers. Supply `OVERLAY_TOKEN` through the environment or secret store.
The previous #1161 rollout's `json-v3` objective fallback described an older
application. Current rollback decisions require the actual compatible reader and
retained snapshot contract rather than those retired request-path assumptions.

### Retired automatic-level cleanup

The automatic-level removal migration is schema only. New clients and database writes discard
`xpOffset` while keeping each mode's saved level. Cached automatic clients cannot overwrite an
existing level until refresh, except through an intentional newer reset epoch. Refresh clients
before validating manual level editing. See [manual player levels](systems/progress-storage.md#manual-player-levels).

[Cleanup #1168](https://github.com/tarkovtracker-org/TarkovTracker/issues/1168) removed stored offsets.
Do not roll back to automatic-level clients or rerun the retired maintenance script.

### Season 2 Supporter Pass rollout

The $20.00 USD pass does not create a subscription, modify a current plan, or add
donation credit. Access starts at confirmed payment. The original Stripe price
and open checkouts keep the later of 90 days and the official season end, including
open coverage while that end is unknown. New offers have a 365-day ceiling,
even with no known end. Record the confirmed UTC end promptly, following
[the season end correction](#correcting-an-end-time-within-the-active-season), and disable sales at
wipe end.
The pass grants no in-game items or Battle Pass access.

Create a separate one-time $20 Stripe product and price with the new wording.
Never register the original price. After applying the ceiling migration, insert
the new price ID in `public.capped_pass_prices(price_id)` with a privileged connection.
Set `NUXT_STRIPE_CAPPED_PASS_PRICE` to that ID. Reservations fail closed if the
price is unregistered. A failed payment that restarts checkout gets current terms.

The admin page alerts staff after nine months when the cap limits effective access.
Admins can raise the ceiling by 1–365 days per audited action before expiry.
Confirm the new date and enter a reason. Stale submissions cannot double-extend
a pass. A confirmed earlier wipe end still applies. The app warns buyers at eleven
months or 30 days before a revised ceiling. Notices clear on expiry or revocation.

During December UTC, after the pass migrations, run `scripts/ops/christmas-2026-members.sql`
once to recognize existing active paid members. The trigger records subsequent active
subscriptions and one-time support through December 31 UTC. Check members whose
access ended before rollout separately against verified payment history. December
Season 2 purchases qualify from paid receipts and lose the award on revocation.
The badge follows public profile consent and Streamer Mode.
For the separate cosmetic Founder badge, set the server-only
`NUXT_PROFILE_CHRISTMAS_FOUNDER_USER_ID` to the approved account UUID in the production Pages
environment. Leave it blank in other environments unless explicitly testing. The Founder badge
uses the same artwork and visibility rules, but does not grant the paid award, access, or perks.

Sales are off by default. Deploy the additive database migration and Stripe webhook
before enabling the UI. In an isolated Stripe sandbox, create a dedicated active
one-time USD Price of 2,000 cents, configure `NUXT_STRIPE_CAPPED_PASS_PRICE`, and keep the
webhook signing secret and API key in that environment's secret store. Ensure
`checkout.session.completed`, `checkout.session.async_payment_succeeded`,
`checkout.session.async_payment_failed`, `checkout.session.expired`,
`charge.refunded` and `charge.dispute.created` are delivered. Enable
`NUXT_PUBLIC_SEASON_PASS_ENABLED` only in the test deployment after setting up
a test season window. Use a fake account and Stripe test payment instruments to
verify cross-tab checkout reuse, successful and delayed payment, a refund, and
expiry with and without an underlying subscription.

For early sales, use the actual checkout opening time as starts_at. Access begins
on payment. Leave ends_at null until the official end is confirmed. Checkout refuses new purchases
once ends_at passes, but a session that is already open can still settle. Create
a separate active one-time USD Price of 2,000 cents in live Stripe and configure its live
ID as NUXT_STRIPE_CAPPED_PASS_PRICE. Never use the sandbox Price in production.
Deploy `season-pass-discord-reconcile` and configure an authenticated runner to
POST every minute using the service role secret from the runtime secret store.
Set `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID` and distinct numeric role IDs for
`DISCORD_SUPPORTER_ROLE_ID`, `DISCORD_SCAV_ROLE_ID`, `DISCORD_TIMMY_ROLE_ID` and
`DISCORD_CHAD_ROLE_ID`. Incomplete configuration returns 503 before claiming jobs.
See the [worker](../supabase/functions/_shared/seasonPassDiscord.ts) for batch
and concurrency limits. For lease recovery, retry timing and role corrections,
inspect `public.claim_season_pass_discord()` and `public.finish_season_pass_discord(jsonb)`
in the target database using the [read-only schema checks](#database-migrations).
On `more: true`, run again after the current call. Alert on persistent 503s or
growing overdue counts in `private.season_pass_discord_jobs`.
Verify a grant, unlink during sync, refund,
expiry and a late season extension in a test guild. Verify that a delayed
payment updates an open tab through `season_pass_notifications`. Confirm Checkout
disclosures before enabling the flag. Do not use payment links
in place of the authenticated checkout. Stripe session funnel reporting tags this
offer as `season_pass`.

To stop new sales, turn the flag off and expire open pass Checkout Sessions in
Stripe if they must not settle. Keep the webhook and Discord worker running for
existing passes and pending settlements. Checkout stops creating Sessions after
23 hours and searches Stripe for the original attempt. After 24 hours only a
complete negative lookup in the original Stripe account can release an unbound
reservation. Investigate ambiguous matches or incomplete scans in Stripe before
allowing a replacement. A full pass refund revokes only that pass. A dispute
applies the account-wide [chargeback rule](account-retention.md).

The pass entitlement ends when its account is removed. A detached payment
receipt retains no account ID and cannot grant access. Billing operators should
monitor the service-only `public.detached_season_pass_receipts` queue. Reconcile
the PaymentIntent in Stripe and record the disposition before setting
`reviewed_at` on that attempt in `public.season_supporter_passes`. Verify the
queue with sandbox payments before launch. The local database suite races
settlement and deletion in both orders using separate transactions. The ledger retains the
season, attempt and Stripe references, state, and timestamps, but no account ID.
Treat Stripe references as billing data: they still link to Stripe records.
There is no automatic receipt deletion in this rollout. Before live sales, the billing and
privacy owners must document how long resolved detached receipts may be kept,
who can access them, and how they are deleted. Keep unresolved receipts through
settlement, refund, or dispute review; never delete them as part of application
rollback. Schema retirement requires a separate forward migration after any
outstanding settlements, refunds, and retention obligations have been reviewed.
