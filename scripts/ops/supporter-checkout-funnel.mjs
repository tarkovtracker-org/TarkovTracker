import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import Stripe from 'stripe';
const subscriptionOffers = new Set(
  ['scav', 'timmy', 'chad'].flatMap((tier) =>
    ['monthly', '6month', 'yearly'].map((interval) => `${tier}:${interval}`)
  )
);
const unpaidOutcomes = new Map([
  ['open', 'open'],
  ['expired', 'expired'],
  ['complete', 'completedUnpaid'],
]);
function getSubscriptionOffer(metadata) {
  const offer = `${metadata.tier}:${metadata.interval}`;
  return subscriptionOffers.has(offer) ? offer : null;
}
const offersByMode = new Map([
  ['payment:one_time', () => 'one_time'],
  ['payment:season_pass', () => 'season_pass'],
  ['subscription:subscription', getSubscriptionOffer],
]);
function hasMatchingAccount({ client_reference_id: accountId, metadata }) {
  return Boolean(accountId) && metadata?.user_id === accountId;
}
function getOffer(session) {
  if (!hasMatchingAccount(session)) return null;
  const { metadata, mode } = session;
  return offersByMode.get(`${mode}:${metadata.type}`)?.(metadata);
}
function getOutcome(session) {
  if (session.status === 'complete' && session.payment_status === 'paid') return 'paid';
  return unpaidOutcomes.get(session.status) ?? 'unknown';
}
function emptyCounts() {
  return { created: 0, paid: 0, expired: 0, open: 0, completedUnpaid: 0, unknown: 0 };
}
function recordOutcome(counts, outcome) {
  counts.created += 1;
  counts[outcome] += 1;
}
function requireLiveSession(session) {
  if (session.livemode !== true) {
    throw new Error('Stripe session mode differs from the requested report mode');
  }
}
export async function summarizeSupporterCheckouts(sessions) {
  const total = emptyCounts();
  const byOffer = {};
  for await (const session of sessions) {
    requireLiveSession(session);
    const offer = getOffer(session);
    if (!offer) continue;
    const outcome = getOutcome(session);
    recordOutcome((byOffer[offer] ??= emptyCounts()), outcome);
    recordOutcome(total, outcome);
  }
  return { total, byOffer };
}
function parseDate(value) {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime())) return NaN;
  if (date.toISOString().slice(0, 10) !== value) return NaN;
  return date.getTime() / 1000;
}
function getCohort(from, to) {
  const gte = parseDate(from);
  const lt = parseDate(to);
  if (!(gte < lt) || lt > Date.now() / 1000) {
    throw new Error('Supply a past UTC date range as YYYY-MM-DD YYYY-MM-DD (end exclusive)');
  }
  return { gte, lt };
}
async function main() {
  const [from, to] = process.argv.slice(2);
  const created = getCohort(from, to);
  const key = process.env.STRIPE_REPORTING_KEY;
  if (!key?.startsWith('rk_live_')) {
    throw new Error('Set STRIPE_REPORTING_KEY to a live, restricted Stripe reporting key');
  }
  const stripe = new Stripe(key, { maxNetworkRetries: 2 });
  const sessions = stripe.checkout.sessions.list({ created, limit: 100 });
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
