import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import Stripe from 'stripe';
const tiers = new Set(['scav', 'timmy', 'chad']);
const intervals = new Set(['monthly', '6month', 'yearly']);
function getOffer(session) {
  const { client_reference_id: accountId, metadata, mode } = session;
  if (!accountId || metadata?.user_id !== accountId) return null;
  if (mode === 'payment' && metadata.type === 'one_time') return 'one_time';
  if (mode !== 'subscription' || metadata.type !== 'subscription') return null;
  return tiers.has(metadata.tier) && intervals.has(metadata.interval)
    ? `${metadata.tier}:${metadata.interval}`
    : null;
}
function getOutcome(session) {
  if (session.status === 'open') return 'open';
  if (session.status === 'expired') return 'expired';
  if (session.status !== 'complete') return 'unknown';
  if (session.payment_status === 'paid') return 'paid';
  return 'completedUnpaid';
}
function emptyCounts() {
  return { created: 0, paid: 0, expired: 0, open: 0, completedUnpaid: 0, unknown: 0 };
}
export async function summarizeSupporterCheckouts(sessions, { livemode = true } = {}) {
  const total = emptyCounts();
  const byOffer = {};
  for await (const session of sessions) {
    if (session.livemode !== livemode) {
      throw new Error('Stripe session mode differs from the requested report mode');
    }
    const offer = getOffer(session);
    if (!offer) continue;
    const outcome = getOutcome(session);
    const counts = (byOffer[offer] ??= emptyCounts());
    counts.created += 1;
    counts[outcome] += 1;
    total.created += 1;
    total[outcome] += 1;
  }
  return { total, byOffer };
}
function parseDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return NaN;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || !date.toISOString().startsWith(value)) return NaN;
  return date.getTime() / 1000;
}
async function main() {
  const [from, to] = process.argv.slice(2);
  const gte = parseDate(from);
  const lt = parseDate(to);
  if (!Number.isFinite(gte) || !Number.isFinite(lt) || gte >= lt || lt > Date.now() / 1000) {
    throw new Error('Supply a past UTC date range as YYYY-MM-DD YYYY-MM-DD (end exclusive)');
  }
  const key = process.env.STRIPE_REPORTING_KEY;
  if (!key?.startsWith('rk_live_')) {
    throw new Error('Set STRIPE_REPORTING_KEY to a live, restricted Stripe reporting key');
  }
  const stripe = new Stripe(key, { maxNetworkRetries: 2 });
  const sessions = stripe.checkout.sessions.list({ created: { gte, lt }, limit: 100 });
  const report = await summarizeSupporterCheckouts(sessions);
  console.log(JSON.stringify({ from, to, ...report }, null, 2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    // Stripe errors may include customer or request details. Only local messages
    // and the Stripe error code are needed to diagnose this aggregate report.
    const message =
      error instanceof Stripe.errors.StripeError
        ? `Stripe report failed (${error.code ?? error.type})`
        : error.message;
    console.error(message);
    process.exitCode = 1;
  });
}
