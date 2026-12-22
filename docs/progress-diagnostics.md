# Aggregate progress diagnostic collector

Operational runbook for [#960](https://github.com/tarkovtracker-org/TarkovTracker/issues/960).
Production configuration enables the dedicated `/api/logs/progress` sink. Root/local
and preview collection remain disabled, and the general client logger stays disabled
in every environment. The [approved rollout evidence](https://github.com/tarkovtracker-org/TarkovTracker/issues/960#issuecomment-6908809905)
records the hosted synthetic gates and pre-activation PostgreSQL baseline;
repeat the gates below before reactivating collection after a suspension.

## Boundaries

The existing opt-in client body goes to `POST /api/logs/progress` on the canonical
`APP_URL` host. Only the exact raw pathname `/api/logs/progress` is accepted
(query strings are allowed); encoded, case-changed, double-slash and trailing-slash
aliases cannot deliver. Pages accepts no forwarded-host override and quietly drops requests
to production `pages.dev` aliases. The production-only `PROGRESS_DIAGNOSTICS` service
binding calls `tarkovtracker-progress-diagnostics`; root/local and preview have no binding.
Pages environment overrides repeat the existing DO, KV and variables because overriding
one non-inheritable key requires all the others. The configuration test checks the
installed Wrangler's resolved values, including the isolated preview KV.

Before Nitro buffers the upload, the existing Pages entry boundary caps actual streamed
bytes at 128 KiB, regardless of `Content-Length`. The endpoint applies the same bound
and rejects excessive JSON depth using an iterative walk. The private Worker repeats
the byte, depth and schema checks. Valid diagnostics are much smaller than this bound.

The endpoint requires the existing `API_GATEWAY_LIMITER` distributed binding, with a
separate 10 requests/IP/minute namespace. Missing bindings, limiter failures (including
fallback), invalid bodies and delivery failures quietly return 204. IP is used only for
the existing limiter key; it is never included in collector payloads or application logs.
The IP limiter does not replace an edge/WAF rule: it runs after the pre-Nitro body bound.

The original payload diagnostic reconstructs only these fields:

- Constant `event = progress_sync_payload`; build commit (40 lowercase hexadecimal
  characters, or empty when the build did not provide a commit).
- Nonnegative safe-integer aggregate and request wire bytes; per-mode wire bytes.
- Known modes `pvp`, `pve`, `seasonal`, and a unique nonempty batch subset of those modes.
- Known outcomes `accepted`, `failed`, `superseded`, `payload_too_large`.
- Fixed numeric counts for `taskCompletions`, `taskObjectives`, `taskAvailability`,
  `hideoutParts`, `hideoutModules`, `traders`, `skills`, `skillOffsets`, `storyChapters`,
  `apiUpdateHistory`, and `manualActivityHistory`.

Unknown fields are discarded by reconstruction; unknown modes and invalid known fields
reject the event. No raw values, profile map keys, user IDs, credentials, browser timestamps,
location, referrer, arbitrary errors or client headers are forwarded. The service call uses
a fresh constant URL and headers, not the incoming browser Request or its `cf` context.
Pages awaits the private fetch before its invocation ends.
The Worker emits one JSON-encoded aggregate, preserving all numeric values and fixed
counts in the captured message. The workerd test parses that message and compares the
complete aggregate with its independent fixture, alongside the private-field omission check.
Cloudflare documents this JSON-string logging pattern as searchable/filterable
[structured logging](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/#enable-workers-logs-and-traces).
Hosted field extraction and the stored envelope still require the synthetic query gate below.

The collector has `workers_dev = false`, `preview_urls = false` and no routes. Only
validated custom logs persist: invocation logs and traces are explicitly disabled.
Cloudflare still manages platform metadata (for example event time, Worker/version and
request correlation). Verify the stored event envelope as well as the custom fields
before enabling browser traffic; do not claim the platform stores no metadata.

## Optional runtime counters

The payload rollout does **not** authorize runtime collection. Both the browser and Pages
require `NUXT_PUBLIC_RUNTIME_DIAGNOSTICS=true` and the exact existing sink `/api/logs/progress`.
Leave the switch unset by default. Never enable the general client logger for this purpose.

`runtime_counts` contains only `event`, the same `buildCommit` and `counts`. All seven
counters are required integers from 0 to 1,000: `vue`, `window`, `unhandled_rejection`,
`accepted`, `failed`, `superseded`, `payload_too_large`. A pending batch flushes after 30 seconds
or on `pagehide`, up to 30 batches per plugin installation. Delivery is best effort, shares
the endpoint limiter and omits credentials and referrer. Sync counters include small reported
batches and retries, not just sampled payloads. They are not final acknowledgements or unique
users. Browser error sources may overlap. Never add the large-payload samples to these totals.

Before activation, check the retention and cost gates below against expected additional volume.
Deploy the private Worker first, then Pages with the switch off. Verify both schemas with
`pnpm run test:progress-diagnostics`. Check that a synthetic runtime envelope is silently
dropped while disabled. After approval, enable only in production at build and runtime and
verify hosted field extraction using `args: ['runtime_counts', { buildCommit, counts }]`
with synthetic numbers and a distinct synthetic commit. Check the stored envelope, not just
HTTP 204. Confirm the original payload stream still arrives and verify the
[alert rules](runbook.md#production-signals). To stop runtime collection, unset the switch
and redeploy Pages; its gate also rejects late batches from old tabs. Keep the payload sink intact.

## Retention and query destination

The collector uses the existing Workers Logs destination. Before reactivation, verify the
account plan, current retention, quotas, usage and pricing with the owner. Throughout verification and
reactivation, do not upgrade the plan, enable paid add-ons or add an external service,
Logpush destination, queue or database.

Sources: [Workers Logs retention, limits and pricing](https://developers.cloudflare.com/workers/observability/logs/workers-logs/#pricing),
[invocation logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/#invocation-logs),
[Pages environment configuration](https://developers.cloudflare.com/pages/functions/wrangler-configuration/#non-inheritable-keys),
[Pages service bindings](https://developers.cloudflare.com/pages/functions/bindings/#service-bindings).
The collector pins compatibility date `2026-10-26`, which must remain compatible with
the installed workerd binary. Recheck the pin when upgrading Wrangler. `pnpm run test:progress-diagnostics`
checks the Worker in workerd and fails on startup or privacy regressions.
The installed Wrangler schema also defines `observability.logs.persist`,
`observability.logs.invocation_logs`, and `observability.traces.enabled/persist`.

## Reactivation and verification

1. Agree the exact destination/account, quota budget and retention with the rollout owner.
   Verify a blocking edge/WAF rate-limit rule protects the canonical hostname and
   `/api/logs/progress`, including normalized/encoded/trailing-slash variants accepted by
   routing. Test the rule and inspect its configured action/window before activation.
   Do not infer protection from application rate limiting or a 204 response. Preview and
   `pages.dev` aliases must never deliver to the production collector.
2. Validate locally: `pnpm exec tsc -p workers/progress-diagnostics/tsconfig.json`,
   `pnpm exec wrangler deploy --config workers/progress-diagnostics/wrangler.jsonc --dry-run`,
   `pnpm run test:progress-diagnostics`, and the targeted tests under `workers/progress-diagnostics/src`,
   `app/server/api/logs/__tests__/progress.post.test.ts`, and
   `app/server/utils/__tests__/clientLogBody.test.ts`.
3. After reactivation approval, deploy the private collector first:
   `pnpm exec wrangler deploy --config workers/progress-diagnostics/wrangler.jsonc`.
   Verify the deployed settings: no routes, workers.dev or preview URL; persisted custom
   logs enabled, invocation logs and traces disabled. Do not enable tail/Logpush exports.
4. Deploy Pages through its trusted production pipeline with the production-only service
   binding and unchanged limiter/KV/variables. Keep both sink settings empty. Verify the
   live service target, canonical `APP_URL`, limiter binding and served commit. Inspect the
   actual deployed effective `apiProtection.publicRoutes`, including every environment's
   `API_PUBLIC_ROUTES` override. Every override used for activation must explicitly include
   the exact `/api/logs/progress` route: overrides replace the default list and retain their
   authority; this route is not an invariant silently added to them.
5. Send one **unauthenticated synthetic** valid body shaped like `clientDiagnosticBody()` in
   `scripts/checks/progress-diagnostic-fixture.ts` to the canonical endpoint. No production profile
   contents or identifiers are needed. A 204 does not establish delivery: in Cloudflare
   dashboard → Workers & Pages → `tarkovtracker-progress-diagnostics` → Logs, filter custom
   logs by `event = progress_sync_payload`, synthetic `buildCommit`, outcome, and a narrow
   UTC window. Confirm the exact fixed counts and wire bytes and inspect the complete
   stored envelope for identifying request context. Check malformed, deep, oversized,
   rate-limited and forged-forwarded-host requests produce no collector event. Record
   only aggregate results and the deployment/configuration revisions in #960.
6. Before activation, collect a **fresh, immediately preceding 24-hour PostgreSQL baseline**.
   Record exact UTC start/end, total PostgreSQL log entries, and occurrences of the exact
   `p_modes exceeds the maximum payload size` error; generic `P0001` errors are not size
   rejections. Record the application commit, deployed RPC/migration revision, collector
   version and effective configuration alongside these counts. Historical baseline or
   short smoke snapshots in #960 are context, not a substitute for this fresh baseline.
   Only after the unauthenticated delivery/privacy gate and fresh baseline pass, set **only**
   `NUXT_PUBLIC_PROGRESS_DIAGNOSTIC_SINK_URL=/api/logs/progress` at production build time,
   rebuild and deploy. Keep `NUXT_PUBLIC_CLIENT_LOG_SINK_URL` empty. Verify the served
   public setting and revision, then query the first real aggregate samples.
7. Observe at least 24 hours after verified collection begins. Use the first complete
   24-hour post-activation window for comparison with the 24-hour pre-activation baseline;
   report longer follow-up observations separately. Record exact UTC bounds,
   sample count, aggregate/per-mode wire sizes and counts, outcomes, and build commit.
   Compare PostgreSQL log entry count and the exact
   `p_modes exceeds the maximum payload size` occurrences with the fresh pre-activation baseline recorded in #960; generic
   `P0001` errors are not size rejections. A low-volume zero-error window is inconclusive.
   Do not equate wire bytes with PostgreSQL JSONB size. Record the closure decision and
   any supported-profile failures in #960 before closing it.

To stop collection, clear the progress sink setting and rebuild/redeploy Pages; remove
the production service binding if immediate server-side suspension is needed. Never
enable the general client logger as a fallback. Retained events expire on the platform's
plan-specific schedule; disabling the sink does not delete existing logs.

## Retire collection after verification

[#960 closed on 2026-12-03](https://github.com/tarkovtracker-org/TarkovTracker/issues/960#issuecomment-7379528575).
The final 24-hour window showed 138 aggregate events (134 accepted, four superseded) and zero
exact size errors among 2,374 PostgreSQL log entries. Closure did not disable collection.

- [ ] Check `NUXT_PUBLIC_RUNTIME_DIAGNOSTICS` at build and runtime. Clearing the shared sink also
      stops runtime counters. Defer retirement if their owners still depend on them.
- [ ] Confirm no current investigation or alert still needs the sink. Record the current build,
      aggregate event volume and exact size errors for a comparable 24-hour UTC window. Get
      explicit owner approval for a production configuration PR; do not reopen the issue just
      to repeat the completed rollout.
- [ ] Clear only `NUXT_PUBLIC_PROGRESS_DIAGNOSTIC_SINK_URL` in `wrangler.toml` production vars
      and any corresponding build override. In that same PR, change the production expectation in
      `workers/progress-diagnostics/src/configuration.test.ts` to the empty string and run the
      test. Keep the preview assertion unchanged and preview, local and general client logging off.
      Leave the database guards, recovery UI, collector, shared rate limits and binding in place.
- [ ] After approved Pages rebuild and deploy, check the served commit and both empty public
      settings. Exercise a supported large save in an isolated fixture: no diagnostic POST,
      progress still acknowledged. Check collector aggregates by build after 24 hours, separating
      old tabs from the new build. Track exact size errors independently of collector silence.
- [ ] Record results and owner decision. Retire an unused binding or collector only in a separate
      approved change after old clients drain. To resume, recheck the protection and privacy gates
      above before restoring the dedicated URL and rebuilding. Never enable general client logs.
