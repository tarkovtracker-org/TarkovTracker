import type { SupporterTier } from '@/features/supporter/supporterTypes';
type TierId = SupporterTier['id'];
export interface TierPerks {
  /** Lower tier whose perks this tier also includes, shown as "Everything in X, plus". */
  includes: TierId | null;
  /** Perks this tier adds, rendered with `tier` and `previous` (the included tier) names. */
  keys: string[];
}
export const TIER_PERKS: Record<TierId, TierPerks> = {
  scav: {
    includes: null,
    keys: [
      'page.supporter.perk_badge',
      'page.supporter.perk_discord_role',
      'page.supporter.perk_api_rate_limit',
      'page.supporter.perk_subscription_retention',
    ],
  },
  timmy: {
    includes: 'scav',
    keys: ['page.supporter.perk_discord_role_upgrade', 'page.supporter.perk_priority_support'],
  },
  chad: {
    includes: 'timmy',
    keys: ['page.supporter.perk_discord_role_upgrade', 'page.supporter.perk_feature_voting'],
  },
};
export const ONE_TIME_PERKS = [
  'page.supporter.perk_badge',
  'page.supporter.perk_discord',
  'page.supporter.perk_api_rate_limit',
  'page.supporter.perk_one_time_retention',
];
