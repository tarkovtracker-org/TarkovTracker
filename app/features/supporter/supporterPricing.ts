import type { BillingInterval, SupporterTier } from '@/features/supporter/supporterTypes';
export const TIERS: SupporterTier[] = [
  { id: 'scav', baseMonthly: 3 },
  { id: 'timmy', baseMonthly: 7, featured: true },
  { id: 'chad', baseMonthly: 15 },
];
export const ONE_TIME_MIN = 4;
export const ONE_TIME_MAX = 500;
const INTERVAL_MONTHS: Record<BillingInterval, number> = {
  monthly: 1,
  '6month': 6,
  yearly: 12,
};
const INTERVAL_DISCOUNT: Record<BillingInterval, number> = {
  monthly: 0,
  '6month': 0.05,
  yearly: 0.1,
};
const STRIPE_SUB_RATE = 0.029 + 0.007;
export const STRIPE_FIXED = 0.3;
export const STRIPE_ONETIME_RATE = 0.029;
function passThrough(base: number, rate: number, fixed: number): number {
  return Math.ceil(((base + fixed) / (1 - rate)) * 100) / 100;
}
function discountedPeriodBase(baseMonthly: number, interval: BillingInterval): number {
  return baseMonthly * (1 - INTERVAL_DISCOUNT[interval]) * INTERVAL_MONTHS[interval];
}
export function calcSubscriptionCharge(baseMonthly: number, interval: BillingInterval): number {
  return passThrough(discountedPeriodBase(baseMonthly, interval), STRIPE_SUB_RATE, STRIPE_FIXED);
}
export interface SubscriptionBreakdown {
  /** Amount Stripe charges for one billing period. */
  total: number;
  /** `total` spread across the months in the period. */
  perMonth: number;
  /** Amount that reaches TarkovTracker after Stripe fees. */
  toUs: number;
  fees: number;
}
export function calcSubscriptionBreakdown(
  baseMonthly: number,
  interval: BillingInterval
): SubscriptionBreakdown {
  const total = calcSubscriptionCharge(baseMonthly, interval);
  const toUs = discountedPeriodBase(baseMonthly, interval);
  const fees = total - toUs;
  return {
    total,
    perMonth: total / INTERVAL_MONTHS[interval],
    toUs,
    fees: Math.abs(fees) < 0.005 ? 0 : fees,
  };
}
export function calcOneTimeCharge(base: number): number {
  return passThrough(base, STRIPE_ONETIME_RATE, STRIPE_FIXED);
}
export function calcStripeFee(charge: number): number {
  return charge * STRIPE_ONETIME_RATE + STRIPE_FIXED;
}
export function parseContributionAmount(input: string): number {
  const raw = input.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return Number.NaN;
  const val = Number.parseFloat(raw);
  return Number.isFinite(val) ? val : Number.NaN;
}
export function discountPercent(interval: BillingInterval): number {
  return Math.round(INTERVAL_DISCOUNT[interval] * 100);
}
