import { describe, expect, it } from 'vitest';
import {
  calcOneTimeCharge,
  calcStripeFee,
  calcSubscriptionBreakdown,
  calcSubscriptionCharge,
  discountPercent,
  parseContributionAmount,
  STRIPE_FIXED,
  STRIPE_ONETIME_RATE,
  TIERS,
} from '@/features/supporter/supporterPricing';
describe('supporterPricing', () => {
  describe('TIERS', () => {
    it('exposes the three subscription tiers in display order', () => {
      expect(TIERS.map((t) => t.id)).toEqual(['scav', 'timmy', 'chad']);
    });
    it('flags timmy as the featured tier', () => {
      expect(TIERS.find((t) => t.id === 'timmy')?.featured).toBe(true);
    });
  });
  describe('discountPercent', () => {
    it('returns the integer percent for each interval', () => {
      expect(discountPercent('monthly')).toBe(0);
      expect(discountPercent('6month')).toBe(5);
      expect(discountPercent('yearly')).toBe(10);
    });
  });
  describe('calcSubscriptionBreakdown', () => {
    it('splits a monthly charge into the amount to us and Stripe fees', () => {
      const breakdown = calcSubscriptionBreakdown(7, 'monthly');
      expect(breakdown.total).toBe(calcSubscriptionCharge(7, 'monthly'));
      expect(breakdown.perMonth).toBe(breakdown.total);
      expect(breakdown.toUs).toBe(7);
      expect(breakdown.fees).toBeCloseTo(breakdown.total - 7, 10);
    });
    it('applies the interval discount and spreads the period total across its months', () => {
      const breakdown = calcSubscriptionBreakdown(10, 'yearly');
      expect(breakdown.toUs).toBeCloseTo(108, 10);
      expect(breakdown.perMonth).toBeCloseTo(breakdown.total / 12, 10);
      expect(calcSubscriptionBreakdown(10, '6month').toUs).toBeCloseTo(57, 10);
    });
  });
  describe('calcSubscriptionCharge', () => {
    it.each([
      { baseMonthly: 3, monthly: 3.43, sixMonths: 18.05, yearly: 33.93 },
      { baseMonthly: 7, monthly: 7.58, sixMonths: 41.71, yearly: 78.74 },
      { baseMonthly: 15, monthly: 15.88, sixMonths: 89.01, yearly: 168.37 },
    ])('matches the Stripe price amounts for a $baseMonthly tier', (prices) => {
      expect(calcSubscriptionCharge(prices.baseMonthly, 'monthly')).toBe(prices.monthly);
      expect(calcSubscriptionCharge(prices.baseMonthly, '6month')).toBe(prices.sixMonths);
      expect(calcSubscriptionCharge(prices.baseMonthly, 'yearly')).toBe(prices.yearly);
    });
    it('rounds up to the next cent so we never undercharge fees', () => {
      const charge = calcSubscriptionCharge(7, 'monthly');
      expect(charge).toBeGreaterThan(7);
      expect(Math.round(charge * 100)).toBe(charge * 100);
    });
    it('produces the same charge for identical inputs', () => {
      expect(calcSubscriptionCharge(3, 'monthly')).toEqual(calcSubscriptionCharge(3, 'monthly'));
    });
    it('charges more for monthly than the per-month rate of yearly', () => {
      const monthly = calcSubscriptionCharge(10, 'monthly');
      const yearly = calcSubscriptionCharge(10, 'yearly');
      expect(yearly / 12).toBeLessThan(monthly);
    });
    it('passes through Stripe fees so net is at least the discounted base', () => {
      const base = 7;
      const charge = calcSubscriptionCharge(base, 'monthly');
      const stripeFee = charge * 0.036 + 0.3;
      expect(charge - stripeFee).toBeGreaterThanOrEqual(base - 0.01);
    });
  });
  describe('calcOneTimeCharge', () => {
    it('rounds up to the next cent', () => {
      const charge = calcOneTimeCharge(5);
      expect(charge).toBeGreaterThan(5);
      expect(Math.round(charge * 100)).toBe(charge * 100);
    });
    it('passes through Stripe fees so net is at least the requested base', () => {
      const base = 5;
      const charge = calcOneTimeCharge(base);
      const stripeFee = charge * STRIPE_ONETIME_RATE + STRIPE_FIXED;
      expect(charge - stripeFee).toBeGreaterThanOrEqual(base - 0.01);
    });
  });
  describe('calcStripeFee', () => {
    it('is the rate-plus-fixed cut Stripe takes from a charge', () => {
      expect(calcStripeFee(10)).toBeCloseTo(10 * STRIPE_ONETIME_RATE + STRIPE_FIXED, 10);
    });
    it('leaves the full base as net when applied to the covered charge', () => {
      const base = 3;
      const charge = calcOneTimeCharge(base);
      expect(charge - calcStripeFee(charge)).toBeGreaterThanOrEqual(base - 0.01);
    });
  });
  describe('parseContributionAmount', () => {
    it('parses plain and two-decimal amounts', () => {
      expect(parseContributionAmount('3')).toBe(3);
      expect(parseContributionAmount('12.50')).toBe(12.5);
      expect(parseContributionAmount('  7.05 ')).toBe(7.05);
    });
    it('rejects malformed decimals instead of silently truncating', () => {
      expect(parseContributionAmount('12.34.56')).toBeNaN();
      expect(parseContributionAmount('12.999')).toBeNaN();
      expect(parseContributionAmount('1,000')).toBeNaN();
      expect(parseContributionAmount('abc')).toBeNaN();
      expect(parseContributionAmount('')).toBeNaN();
      expect(parseContributionAmount('-5')).toBeNaN();
    });
  });
});
