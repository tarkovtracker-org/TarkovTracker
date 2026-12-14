import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  isDiscordNotInGuildError,
  removeAllTierRoles,
  removeSupporterRole,
  syncRolesForSupporter,
} from '../_shared/discord.ts';
import { drainPassRoles, type PassRoleJob } from '../_shared/seasonPassDiscord.ts';
Deno.serve((request) => {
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
  // Shared role helpers skip unset tier IDs. Never acknowledge a partial sync.
  const roleNames = ['SUPPORTER', 'SCAV', 'TIMMY', 'CHAD'].map((name) => `DISCORD_${name}_ROLE_ID`);
  const roles = roleNames.map((name) => Deno.env.get(name));
  const invalid = roleNames.filter((_, i) => {
    const id = roles[i];
    return !id || !/^\d+$/.test(id) || roles.indexOf(id) !== roles.lastIndexOf(id);
  });
  if (!/^\d+$/.test(Deno.env.get('DISCORD_GUILD_ID') ?? '')) invalid.push('DISCORD_GUILD_ID');
  const token = Deno.env.get('DISCORD_BOT_TOKEN');
  if (!token || /\s/.test(token)) invalid.push('DISCORD_BOT_TOKEN');
  if (!url) invalid.push('SUPABASE_URL');
  if (!url || invalid.length) {
    console.error('[season-pass-discord-reconcile] Invalid configuration', invalid.join(', '));
    return new Response(null, { status: 503 });
  }
  const db = createClient(url, serviceKey, { auth: { persistSession: false } });
  return drainPassRoles({
    async claim() {
      const { data, error } = await db.rpc('claim_season_pass_discord');
      if (error) throw new Error('Could not claim Discord jobs');
      return data as PassRoleJob[];
    },
    async finish(outcomes) {
      const { data, error } = await db.rpc('finish_season_pass_discord', { p_results: outcomes });
      if (error) throw new Error('Could not finish Discord jobs');
      return data as number;
    },
    apply: applyEffectiveRoles,
  })
    .then((totals) => Response.json(totals, { status: totals.failed ? 503 : 200 }))
    .catch((error: unknown) => {
      console.error(
        '[season-pass-discord-reconcile]',
        error instanceof Error ? error.message : 'Batch failed'
      );
      return new Response(null, { status: 503 });
    });
}
async function applyEffectiveRoles(discord: string, tier: string | null) {
  try {
    await reconcileTier(discord, tier);
  } catch (err) {
    if (!isDiscordNotInGuildError(err)) throw err;
  }
}
async function reconcileTier(discord: string, tier: string | null) {
  if (tier) return syncRolesForSupporter(discord, tier, true);
  await removeAllTierRoles(discord);
  await removeSupporterRole(discord);
}
