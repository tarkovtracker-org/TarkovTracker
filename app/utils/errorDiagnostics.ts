import { writeToClipboard } from '@/composables/useCopyToClipboard';
import { sanitizeForDebugLog } from '@/utils/oauthConsent';
type DiagnosticContextValue = boolean | number | string | null | undefined;
export type DiagnosticContext = Record<string, DiagnosticContextValue>;
const isObjectValue = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
/** Reads a field of an object value; other values have no fields. */
const readField = (value: unknown, key: string): unknown =>
  isObjectValue(value) ? value[key] : undefined;
const toTrimmedText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const readNonBlankText = (value: unknown): string | null => toTrimmedText(value) || null;
/** A string field of an object value, such as the `name` of a Vue component type. */
export const readStringField = (value: unknown, key: string): string | null => {
  const field = readField(value, key);
  return typeof field === 'string' ? field : null;
};
/** An Error's message, or the `message` field of any other object. */
const readMessageField = (value: unknown): unknown =>
  value instanceof Error ? value.message : readField(value, 'message');
const getErrorCode = (error: unknown): string | null =>
  readNonBlankText(readField(error, 'code')) ??
  readNonBlankText(readField(readField(error, 'cause'), 'code'));
/**
 * The text app-level error recovery matches: an Error's trimmed message, another object's
 * non-blank `message` as is, or a trimmed string. Anything else reads as `''`.
 */
export const readErrorText = (error: unknown): string => {
  if (error instanceof Error) return error.message.trim();
  const message = readField(error, 'message');
  return typeof message === 'string' && message.trim().length > 0 ? message : toTrimmedText(error);
};
/** The non-blank texts of an error, its `cause`, and its `reason` (rejection events). */
export const listErrorTextCandidates = (error: unknown): string[] =>
  [
    readErrorText(error),
    readErrorText(readField(error, 'cause')),
    readErrorText(readField(error, 'reason')),
  ].filter((text) => text.length > 0);
const getErrorName = (error: unknown): string | null => {
  if (error instanceof Error && error.name.trim().length > 0) {
    return error.name.trim();
  }
  if (!error || typeof error !== 'object') {
    return null;
  }
  if ('name' in error && typeof error.name === 'string' && error.name.trim().length > 0) {
    return error.name.trim();
  }
  return null;
};
const readDataMessages = (data: unknown): unknown[] => [
  data,
  readField(data, 'message'),
  readField(data, 'error'),
];
/** Message sources in priority order, read in that same order. */
const listMessageSources = (error: unknown): unknown[] => [
  error,
  readMessageField(error),
  readField(error, 'statusText'),
  ...readDataMessages(readField(error, 'data')),
  readMessageField(readField(error, 'cause')),
];
const getErrorMessage = (error: unknown, fallback: string): string =>
  listMessageSources(error)
    .map(toTrimmedText)
    .find((text) => text.length > 0) ?? fallback;
export const getErrorSummary = (error: unknown, fallback: string): string => {
  const status = getErrorStatus(error);
  const code = getErrorCode(error);
  const message = getErrorMessage(error, fallback);
  const summaryParts = [status !== null ? `HTTP ${status}` : null, code, message].filter(
    (value): value is string => Boolean(value && value.trim().length > 0)
  );
  return summaryParts.join(' · ') || fallback;
};
export const buildDiagnosticReport = ({
  title,
  error,
  context,
}: {
  title: string;
  error?: unknown;
  context?: DiagnosticContext;
}): string => {
  const lines = [title, `Timestamp: ${new Date().toISOString()}`];
  const status = getErrorStatus(error);
  const code = getErrorCode(error);
  const name = getErrorName(error);
  const message = getErrorMessage(error, 'Unexpected error');
  if (status !== null) {
    lines.push(`Status: ${status}`);
  }
  if (code) {
    lines.push(`Code: ${code}`);
  }
  if (name) {
    lines.push(`Error: ${name}`);
  }
  if (message) {
    lines.push(`Message: ${message}`);
  }
  if (context) {
    Object.entries(context).forEach(([key, value]) => {
      if (value === undefined) {
        return;
      }
      lines.push(`${key}: ${String(value)}`);
    });
  }
  if (error !== undefined) {
    const sanitizedError = sanitizeForDebugLog(error);
    if (typeof sanitizedError === 'string') {
      lines.push('Details:', sanitizedError);
    } else {
      lines.push('Details:', JSON.stringify(sanitizedError, null, 2));
    }
  }
  return lines.join('\n');
};
export const copyDiagnosticReport = async (report: string): Promise<boolean> => {
  return await writeToClipboard(report);
};
export const getErrorStatus = (error: unknown): number | null => {
  if (!error || typeof error !== 'object') return null;
  if ('status' in error && typeof error.status === 'number') {
    return error.status;
  }
  if ('statusCode' in error && typeof error.statusCode === 'number') {
    return error.statusCode;
  }
  if (
    'context' in error &&
    error.context &&
    typeof error.context === 'object' &&
    'status' in error.context &&
    typeof error.context.status === 'number'
  ) {
    return error.context.status;
  }
  return null;
};
