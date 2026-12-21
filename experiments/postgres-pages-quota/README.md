# Portable Pages quota proof

Disposable SQL proof only. Nothing in this directory is installed by an app,
migration, release job, or worker. It has no credentials or production grants.

`consume` models first request + window length, not wall-clock minute/hour
buckets. It preserves a current window when only the limit changes. A
concurrent first request cannot admit extra traffic; current rows serialize
only same-scope, same-subject decisions. `reset_at` is the server-side instant
for existing Retry-After calculations. The input key must be a lowercase,
64-hex pseudonym derived by the trusted app; shape validation does not make
an unkeyed or maliciously chosen value private. Do not grant direct table
access. The production API adapter, role grants, key derivation, and cleanup
scheduler are deliberately not supplied by this proof.

`prune_expired` removes one indexed batch of already-expired rows and skips
locked rows. It needs a bounded operator-owned schedule if a production
adapter adopts this design. Expired rows are harmless to enforcement even
if pruning has not caught up. Use monitoring and a pre-database abuse gate
to bound anonymous key creation before adding database-dependent limits.

Run from this directory with a stock PostgreSQL 16 installation:

```sh
bash ./verify-local.sh
```

Or use an already-installed Docker image with no networking and a read-only
checkout mount:

```sh
docker run --rm --pull never --network none --user postgres \
  -v "$PWD:/suite:ro" --entrypoint bash postgres:16 /suite/verify-local.sh
```

The tests verify rolling minute/hour behavior, active-reset return, distinct
keys and scopes, limit/window changes, expiry, bounded cleanup, public
privilege denial, and concurrent first requests and denials. The pgbench
test requires exactly 120 admissions across 500 requests, counts outcomes
in the database and verifies that the 120 remaining values are distinct.
Its output is local socket/fixture performance, not deployed Pages,
PostgREST, production database capacity, or spend.

Do not replace the Pages binding until route-level compatibility, failure
policies, safe cutover/rollback, and realistic staged latency/load are proven.

## Disposable Pages facade adapter

After the normal dependency setup and Nuxt prepare, run from the repo root:

```sh
pnpm exec vitest run --config experiments/postgres-pages-quota/vitest.config.mts
```

These tests inject a loopback-only PostgREST transport into the existing
`createSharedCacheHandle` and `consumeSharedRateLimitWithReset` facade.
A synthetic response verifies exact denial/reset and pseudonymized input.
Malformed replies, transport failures, and configuration errors do not
retry the RPC or call a Durable Object. The existing facade retains its
local fallback and failure callback; diagnostics depend on that callback
to drop the event rather than use the fallback decision.

This runs against a fake PostgREST transport, not hosted Supabase or a
deployed Pages app. No runtime selector, role binding, or schema exposure
is installed. A real rollout must expose only a narrow server-owned
adapter endpoint, not open the lab schema to client roles.

For actual loopback HTTP → PostgreSQL parity, use Node 24, Docker, curl, Python 3,
and locally cached `postgres:16` / `postgrest/postgrest:v16.5`:

```sh
bash ./experiments/postgres-pages-quota/run-postgrest.sh
```

The temporary PostgREST starts on an ephemeral loopback port, uses a synthetic
role and process-scoped signing key, and is deleted with the disposable database
and network on exit. It verifies the production Pages limiter facade through
the lab adapter: anonymous consume and caller prune are denied; two admitted
calls and one denial share the exact rolling reset, with one RPC per request
and no raw IP in the body. This is not a hosted latency, load, or cost test.

## Guarded Pages runtime candidate (no configured deployment)

This branch adds a single transport selector behind `getRateLimiterBinding`.
Existing route code, key scopes, limit values, ordering, and per-route
fallback policies are unchanged. Production `APP_URL` and ordinary
preview/local builds keep the existing DO binding. Explicit malformed
preview settings fail with a generic configuration error instead of silently
sending benchmark traffic to a live shared DO. The diagnostic route still
drops invalid/unavailable checks quietly before reading or dispatching data.
Stage backend failures never retry or fall back to a Durable Object after a
possibly committed RPC. Ordinary routes continue their existing best-effort
local/cache fallback, and failure logs now redact the subject during the trial.

No checked-in deployment or preview config sets these values. Values must be
operator-controlled server-side runtime bindings, never request headers or
public config:

- `PAGES_QUOTA_STAGE_MODE=postgres-preview` (explicit trial only).
- `PAGES_QUOTA_STAGE_APP_ORIGIN` and `APP_URL`: identical dedicated
  `https://preview-pr-<number>.tarkovtrackernuxt.pages.dev` preview origins.
- `PAGES_QUOTA_STAGE_DB_ORIGIN` and `SUPABASE_URL`: identical non-production
  Supabase project origin; the known production project is rejected.
- `PAGES_QUOTA_STAGE_ROLE_TOKEN`, `PAGES_QUOTA_STAGE_API_KEY`, and
  `PAGES_QUOTA_STAGE_HMAC_HEX`: server-only, isolated-project, short-lived
  credential + independent random 32-byte pseudonym key encoded as lowercase hex.
  The fixture demonstrates an execute-only role, not a service-role credential.
  Never attach them to a global preview/fork environment.

The candidate expects `public.consume_pages_quota`, a service-owned wrapper
with explicit execute-only grants. This branch proves the wrapper on a
disposable local database only; it does not install or change any migration.
Before a hosted trial, provision the wrapper, verify target/grants and a
positive/negative staging readiness check, use a dedicated fresh test
namespace for the DO control, and compare matched route traffic. Include
one- and two-bucket routes, cache hits, denied traffic, Postgres latency and
lock/CPU data, and maximum cleanup batch/time. Public routes create work before
more expensive data operations; if database admission becomes an abuse or
latency edge, do not ship or weaken exact limits. Keep both backends and define
fresh-window/counter-safe rollback separately before removing any binding.
