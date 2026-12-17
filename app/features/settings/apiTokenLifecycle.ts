import type { RawTokenRow, TokenPermission, TokenRow } from '@/types/api';
import type { GameMode } from '@/utils/constants';
// Pure steps of the API token list and create flows in ApiTokens.vue.
/** Postgres `undefined_column`: the database predates the `token_value` column. */
const UNDEFINED_COLUMN_CODE = '42703';
const TOKEN_LIMIT_MESSAGE = 'Token limit reached';
export interface TokenDraft {
  permissions: TokenPermission[];
  gameMode: GameMode;
  note: string;
}
export interface CreatedToken {
  tokenId: string | null;
  tokenValue: string;
}
type CreateTokenResponse = { tokenId?: string; tokenValue?: string } | null | undefined;
type TokenCapFailure = { status?: number; statusCode?: number; message?: string };
const readTokenValue = (row: RawTokenRow, supportsRawTokens: boolean): string | null =>
  supportsRawTokens ? (row.token_value ?? null) : null;
export const toTokenRow = (row: RawTokenRow, supportsRawTokens: boolean): TokenRow => ({
  id: row.token_id,
  note: row.note,
  permissions: row.permissions || [],
  gameMode: row.game_mode,
  createdAt: row.created_at,
  lastUsedAt: row.last_used_at,
  usageCount: row.usage_count ?? 0,
  isActive: row.is_active ?? true,
  tokenValue: readTokenValue(row, supportsRawTokens),
});
export const toTokenRows = (rows: RawTokenRow[] | null, supportsRawTokens: boolean): TokenRow[] =>
  rows?.map((row) => toTokenRow(row, supportsRawTokens)) || [];
export const isMissingTokenValueColumn = (error: { code?: string } | null): boolean =>
  error?.code === UNDEFINED_COLUMN_CODE;
/** Without stored token values, the server generates the value instead of this client. */
export const buildCreateTokenRequest = (
  draft: TokenDraft,
  rawToken: string,
  supportsRawTokens: boolean
) => ({
  permissions: draft.permissions,
  gameMode: draft.gameMode,
  note: draft.note || null,
  tokenValue: supportsRawTokens ? rawToken : undefined,
});
/** The server's token id and value win; the locally generated value is the fallback. */
export const resolveCreatedToken = (
  response: CreateTokenResponse,
  rawToken: string
): CreatedToken => {
  const created = response ?? {};
  return { tokenId: created.tokenId || null, tokenValue: created.tokenValue || rawToken };
};
const hasConflictStatus = (failure: TokenCapFailure): boolean =>
  failure.status === 409 || failure.statusCode === 409;
/** The active-token cap is reported as HTTP 409 or by its 'Token limit reached' message. */
export const isTokenCapError = (error: unknown): boolean => {
  if (!error) return false;
  const failure = error as TokenCapFailure;
  return hasConflictStatus(failure) || Boolean(failure.message?.includes(TOKEN_LIMIT_MESSAGE));
};
