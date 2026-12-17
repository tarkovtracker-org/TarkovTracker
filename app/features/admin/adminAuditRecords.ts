import type { SupabaseUser } from '@/types/supabase-plugin';
/** Free-form details stored with an `admin_audit_log` row. */
export type AuditLogDetails = Record<string, unknown> | null;
export interface AuditLogEntry {
  id: string;
  admin_user_id: string;
  action: string;
  details: AuditLogDetails;
  ip_address: string | null;
  created_at: string;
}
/** The signed-in user, who sees their own entries under their current profile name. */
export type AuditLogViewer = Pick<SupabaseUser, 'id' | 'email' | 'displayName'>;
/** Locale keys for an audit log query error the card explains instead of showing it raw. */
export interface AuditLogFetchFailure {
  errorKey: string;
  descriptionKey: string | null;
}
const AUDIT_LOG_FETCH_FAILURES = new Map<string, AuditLogFetchFailure>([
  // Postgres undefined_table: the audit log migration has not been applied.
  [
    '42P01',
    {
      errorKey: 'admin.audit_log_table_not_found',
      descriptionKey: 'admin.audit_log_table_not_found_description',
    },
  ],
  // Postgres insufficient_privilege: row-level security refused a non-admin.
  ['42501', { errorKey: 'admin.audit_log_admin_required', descriptionKey: null }],
]);
/** The explained failure for a Postgres error code, or null when the error should surface. */
export const resolveAuditLogFetchFailure = (code: string): AuditLogFetchFailure | null =>
  AUDIT_LOG_FETCH_FAILURES.get(code) ?? null;
/** A string detail value; missing details and values of other types read as null. */
export const readAuditDetailString = (
  details: AuditLogDetails | undefined,
  key: string
): string | null => {
  const value = details?.[key];
  return typeof value === 'string' ? value : null;
};
const describeViewer = (viewer: AuditLogViewer, adminId: string) =>
  viewer.displayName || viewer.email || adminId;
type AuditLogAuthor = Pick<AuditLogEntry, 'admin_user_id' | 'details'>;
const describeRecordedAdmin = (entry: AuditLogAuthor) =>
  readAuditDetailString(entry.details, 'adminDisplayName') ||
  readAuditDetailString(entry.details, 'adminEmail') ||
  entry.admin_user_id;
/** Names an entry's admin: the viewer's own profile, else the name recorded with the entry. */
export const resolveAuditAdminName = (entry: AuditLogAuthor, viewer: AuditLogViewer): string =>
  entry.admin_user_id === viewer.id
    ? describeViewer(viewer, entry.admin_user_id)
    : describeRecordedAdmin(entry);
/** Purge type of a cache purge entry: camelCase in current records, snake_case in older ones. */
export const resolvePurgeType = (details: AuditLogDetails | undefined): string =>
  readAuditDetailString(details, 'purgeType') ??
  readAuditDetailString(details, 'purge_type') ??
  'tarkov-data';
/** First row of an audit log query result; a query error is rethrown. */
export const firstAuditRecord = <Row>(result: { data: Row[] | null; error: unknown }) => {
  if (result.error) throw result.error;
  return result.data?.[0];
};
