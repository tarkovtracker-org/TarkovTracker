import { describe, expect, it } from 'vitest';
import { seasonPassWarning } from '@/features/supporter/seasonPassDeadline';
describe('pass ceiling notices', () => {
  const cap = '2027-12-19T21:30:00Z';
  const pass = { startedAt: '2026-12-19T21:30:00Z', expiresAt: cap };
  it('starts at eleven calendar months and stops at expiry', () => {
    const start = Date.parse('2027-11-19T21:30:00Z');
    expect(seasonPassWarning(pass, cap, start - 1)).toBeNull();
    expect(seasonPassWarning(pass, cap, start)).toBe(cap);
    expect(seasonPassWarning(pass, cap, Date.parse(cap))).toBeNull();
  });
  it('excludes grandfathered, revoked and earlier-ending access', () => {
    const last = Date.parse(cap) - 1;
    expect(seasonPassWarning(pass, null, last)).toBeNull();
    expect(seasonPassWarning(null, cap, last)).toBeNull();
    expect(seasonPassWarning({ ...pass, expiresAt: '2027-12-01' }, cap, last)).toBeNull();
  });
  it('clamps an anniversary to February and reschedules for an extension', () => {
    const march = { startedAt: '2026-03-31T00:00:00Z', expiresAt: '2027-03-31T00:00:00Z' };
    expect(seasonPassWarning(march, march.expiresAt, Date.parse('2027-02-28'))).toBe(
      march.expiresAt
    );
    const later = '2028-01-18T21:30:00Z';
    expect(seasonPassWarning({ ...pass, expiresAt: later }, later, Date.parse(cap) - 1)).toBeNull();
    expect(seasonPassWarning({ ...pass, expiresAt: later }, later, Date.parse(cap))).toBe(later);
  });
});
