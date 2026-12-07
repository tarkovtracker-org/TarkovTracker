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
  if (request.method !== 'POST' || !serviceKey) return new Response(null, { status: 404 });
  if (request.headers.get('authorization') !== `Bearer ${serviceKey}`) {
    return new Response(null, { status: 401 });
  }
  const url = Deno.env.get('SUPABASE_URL');
  if (!url) return new Response(null, { status: 503 });
  const db = createReconciliationClient(url, serviceKey);
  return reconcileBatch(db);
});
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
  const { data: link, error: linkError } = await db
    .from('discord_account_links')
    .select('discord_user_id')
    .eq('user_id', item.user_id)
    .maybeSingle<{ discord_user_id: string }>();
  if (linkError) throw new Error('Unable to read the Discord link');
  if (link) await applyEffectiveRoles(db, item.user_id, link.discord_user_id);
  const { data, error } = await db
    .from('season_supporter_passes')
    .update({ discord_reconciled_at: observedAt })
    .eq('attempt_id', item.attempt_id)
    .eq('updated_at', item.updated_at)
    .select('attempt_id')
    .maybeSingle();
  if (error || !data) throw new Error('Unable to record Discord reconciliation');
}
type Entitlement = {
  tier: string;
  status: string;
  expires_at: string | null;
  has_ever_supported: boolean;
};
async function applyEffectiveRoles(db: ReconciliationClient, user: string, discord: string) {
  const { data, error } = await db
    .from('supporter_entitlements')
    .select('tier,status,expires_at,has_ever_supported')
    .eq('user_id', user)
    .maybeSingle<Entitlement>();
  if (error) throw new Error('Unable to read supporter access');
  try {
    if (tierIsActive(data)) return await syncRolesForSupporter(discord, data!.tier, true);
    await removeAllTierRoles(discord);
    if (data?.has_ever_supported) await syncRolesForSupporter(discord, 'supporter', true);
    else await removeSupporterRole(discord);
  } catch (err) {
    if (!isDiscordNotInGuildError(err)) throw err;
  }
}
function tierIsActive(data: Entitlement | null) {
  if (!data || !['active', 'past_due'].includes(data.status)) return false;
  if (data.expires_at === null) return data.status === 'active';
  return Date.parse(data.expires_at) > Date.now();
}
