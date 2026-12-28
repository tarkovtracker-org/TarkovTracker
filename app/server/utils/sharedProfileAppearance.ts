import { sanitizeProfileCustomization } from '@/utils/profileAppearance';
import { buildTarkovDevProfileUrl } from '@/utils/tarkovDevProfileSource';
import type { GameMode } from '@/utils/constants';
type AppearanceRow = { appearance?: unknown; tarkov_uid?: unknown };
/** Null when nothing is published, undefined when the row could not be read. */
type AppearanceRead = AppearanceRow | null | undefined;
const APPEARANCE_TIMEOUT_MS = 600;
export const loadSharedProfileAppearance = async (
  restFetch: (path: string, timeoutMs?: number) => Promise<Response>,
  userId: string
): Promise<AppearanceRead> => {
  try {
    const response = await restFetch(
      `user_profile_appearance?select=appearance,tarkov_uid&user_id=eq.${userId}&limit=1`,
      APPEARANCE_TIMEOUT_MS
    );
    if (!response.ok) return undefined;
    const rows = (await response.json()) as AppearanceRow[];
    return rows[0] ?? null;
  } catch {
    return undefined;
  }
};
export const projectSharedProfileAppearance = (row: AppearanceRead, mode: GameMode) => {
  if (!row) return {};
  const uid =
    typeof row.tarkov_uid === 'number' && Number.isSafeInteger(row.tarkov_uid)
      ? row.tarkov_uid
      : null;
  return {
    appearance: sanitizeProfileCustomization(row.appearance),
    tarkovDevProfileUrl: buildTarkovDevProfileUrl(uid, mode),
  };
};
