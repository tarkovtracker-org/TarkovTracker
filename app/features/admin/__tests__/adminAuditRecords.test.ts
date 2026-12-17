import { describe, expect, it } from 'vitest';
import {
  firstAuditRecord,
  readAuditDetailString,
  resolveAuditAdminName,
  resolveAuditLogFetchFailure,
  resolvePurgeType,
} from '@/features/admin/adminAuditRecords';
import type { AuditLogDetails, AuditLogViewer } from '@/features/admin/adminAuditRecords';
describe('resolveAuditLogFetchFailure', () => {
  it('explains a missing audit table with a description', () => {
    expect(resolveAuditLogFetchFailure('42P01')).toEqual({
      errorKey: 'admin.audit_log_table_not_found',
      descriptionKey: 'admin.audit_log_table_not_found_description',
    });
  });
  it('explains a refused read as missing admin access', () => {
    expect(resolveAuditLogFetchFailure('42501')).toEqual({
      errorKey: 'admin.audit_log_admin_required',
      descriptionKey: null,
    });
  });
  it.each(['XX000', '', 'constructor', '__proto__'])('leaves %o unexplained', (code) => {
    expect(resolveAuditLogFetchFailure(code)).toBeNull();
  });
});
describe('readAuditDetailString', () => {
  it.each([
    [null, null],
    [undefined, null],
    [{}, null],
    [{ note: 5 }, null],
    [{ note: { text: 'nested' } }, null],
    [{ note: '' }, ''],
    [{ note: 'kept' }, 'kept'],
  ] as const)('reads %o as %o', (details, expected) => {
    expect(readAuditDetailString(details as AuditLogDetails | undefined, 'note')).toBe(expected);
  });
});
describe('resolveAuditAdminName', () => {
  const viewer: AuditLogViewer = { id: 'me', email: 'me@example.com', displayName: 'Me' };
  const entry = (adminId: string, details: AuditLogDetails = null) => ({
    admin_user_id: adminId,
    details,
  });
  it('names the viewer by display name, then email, then id', () => {
    const recorded = { adminDisplayName: 'Recorded', adminEmail: 'r@example.com' };
    expect(resolveAuditAdminName(entry('me', recorded), viewer)).toBe('Me');
    expect(resolveAuditAdminName(entry('me'), { ...viewer, displayName: '' })).toBe(
      'me@example.com'
    );
    expect(resolveAuditAdminName(entry('me'), { id: 'me', email: null })).toBe('me');
  });
  it.each([
    [{ adminDisplayName: 'Named', adminEmail: 'n@example.com' }, 'Named'],
    [{ adminDisplayName: '', adminEmail: 'n@example.com' }, 'n@example.com'],
    [{ adminDisplayName: 7, adminEmail: 'n@example.com' }, 'n@example.com'],
    [{ adminDisplayName: '', adminEmail: '' }, 'other'],
    [{}, 'other'],
    [null, 'other'],
  ])('names another admin from %o as %s', (details, expected) => {
    expect(resolveAuditAdminName(entry('other', details), viewer)).toBe(expected);
  });
  it('does not treat a signed-out viewer as the author', () => {
    expect(resolveAuditAdminName(entry('other'), { id: null, email: 'x@example.com' })).toBe(
      'other'
    );
  });
});
describe('resolvePurgeType', () => {
  it.each([
    [{ purgeType: 'all', purge_type: 'tarkov-data' }, 'all'],
    [{ purgeType: '', purge_type: 'all' }, ''],
    [{ purgeType: 5, purge_type: 'all' }, 'all'],
    [{ purge_type: 'all' }, 'all'],
    [{ purge_type: 1 }, 'tarkov-data'],
    [{}, 'tarkov-data'],
    [null, 'tarkov-data'],
    [undefined, 'tarkov-data'],
  ] as const)('reads %o as %s', (details, expected) => {
    expect(resolvePurgeType(details as AuditLogDetails | undefined)).toBe(expected);
  });
});
describe('firstAuditRecord', () => {
  it('returns the first row', () => {
    expect(firstAuditRecord({ data: ['newest', 'older'], error: null })).toBe('newest');
  });
  it.each([[[]], [null]])('returns undefined for %o rows', (data) => {
    expect(firstAuditRecord({ data, error: null })).toBeUndefined();
  });
  it('rethrows the query error', () => {
    const error = { code: '42501', message: 'denied' };
    expect(() => firstAuditRecord({ data: null, error })).toThrow(expect.objectContaining(error));
    let thrown: unknown;
    try {
      firstAuditRecord({ data: ['ignored'], error });
    } catch (caught) {
      thrown = caught;
    }
    expect(thrown).toBe(error);
  });
});
