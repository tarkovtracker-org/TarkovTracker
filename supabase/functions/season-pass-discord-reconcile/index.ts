import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  isDiscordNotInGuildError,
  removeAllTierRoles,
  removeSupporterRole,
  syncRolesForSupporter,
} from '../_shared/discord.ts';
function createReconciliationClient(url: string, serviceKey: string) {
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}
type ReconciliationClient = ReturnType<typeof createReconciliationClient>;
type Pending = { attempt_id: string; user_id: string; updated_at: string };
Deno.serve(async (request) => {
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (request.method !== 'POST' || !serviceKey) {
    return new Response(null, { status: 404 });
  }
  if (request.headers.get('authorization') !== `Bearer ${serviceKey}`) {
    return new Response(null, { status: 401 });
  }
  return reconcileConfiguredBatch(serviceKey);
});
function reconcileConfiguredBatch(serviceKey: string) {
  const url = Deno.env.get('SUPABASE_URL');
  if (!url) return new Response(null, { status: 503 });
  return reconcileBatch(createReconciliationClient(url, serviceKey));
}
async function reconcileBatch(db: ReconciliationClient) {
  const { data, error } = await db.rpc('pending_season_pass_discord_sync');
  if (error) return new Response(null, { status: 503 });
  const batch: Pending[] = data ?? [];
  const results = await Promise.allSettled(batch.map((item) => reconcileDiscord(db, item)));
  return Response.json(
    {
      succeeded: results.filter((result) => result.status === 'fulfilled').length,
      failed: results.filter((result) => result.status === 'rejected').length,
    },
    { status: results.some((result) => result.status === 'rejected') ? 503 : 200 }
  );
}
async function reconcileDiscord(db: ReconciliationClient, item: Pending) {
  // Capture time before the effective read so a pass expiring during the sync remains due.
  const observedAt = new Date().toISOString();
  await syncLinkedPassRoles(db, item.user_id);
  const { data, error } = await db
    .from('season_supporter_passes')
    .update({ discord_reconciled_at: observedAt })
    .eq('attempt_id', item.attempt_id)
    .eq('updated_at', item.updated_at)
    .select('attempt_id')
    .maybeSingle();
  if (error || !data) throw new Error('Unable to record Discord reconciliation');
}
async function syncLinkedPassRoles(db: ReconciliationClient, user: string) {
  const { data: link, error: linkError } = await db
    .from('discord_account_links')
    .select('discord_user_id')
    .eq('user_id', user)
    .maybeSingle<{ discord_user_id: string }>();
  if (linkError) throw new Error('Unable to read the Discord link');
  if (link) await applyEffectiveRoles(db, user, link.discord_user_id);
}
type Entitlement = {
  tier: string;
  status: string;
  expires_at: string | null;
  has_ever_supported: boolean;
};
async function loadEntitlement(db: ReconciliationClient, user: string) {
  const { data, error } = await db
    .from('supporter_entitlements')
    .select('tier,status,expires_at,has_ever_supported')
    .eq('user_id', user)
    .maybeSingle<Entitlement>();
  if (error) throw new Error('Unable to read supporter access');
  return data;
}
async function applyEffectiveRoles(db: ReconciliationClient, user: string, discord: string) {
  const data = await loadEntitlement(db, user);
  try {
    await reconcileTier(discord, data ? effectiveDiscordTier(data) : null);
  } catch (err) {
    if (!isDiscordNotInGuildError(err)) throw err;
  }
}
async function reconcileTier(discord: string, tier: string | null) {
  if (tier) return syncRolesForSupporter(discord, tier, true);
  await removeAllTierRoles(discord);
  await removeSupporterRole(discord);
}
function effectiveDiscordTier(data: Entitlement) {
  if (tierIsActive(data)) return data.tier;
  return data.has_ever_supported ? 'supporter' : null;
}
function tierIsActive(data: Entitlement) {
  if (!['active', 'past_due'].includes(data.status)) return false;
  if (data.expires_at === null) return data.status === 'active';
  return Date.parse(data.expires_at) > Date.now();
}
