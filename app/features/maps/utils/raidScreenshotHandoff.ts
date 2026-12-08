// Only a one-shot, same-tab cursor crosses the privacy-protected navigation to Maps.
const HANDOFF_KEY = 'tt:raid-screenshot-handoff';
const HANDOFF_TTL_MS = 30_000;
export interface RaidScreenshotHandoff {
  mapId: string;
  ownerId: string | null;
  gameMode: string;
  capturedAt: number;
  createdAt: number;
}
function isRecent(time: number, now: number) {
  return Number.isFinite(time) && time <= now && now - time <= HANDOFF_TTL_MS;
}
export function isRaidScreenshotHandoffFresh(handoff: RaidScreenshotHandoff) {
  const now = Date.now();
  return (
    isRecent(handoff.createdAt, now) &&
    isRecent(handoff.capturedAt, now) &&
    handoff.capturedAt <= handoff.createdAt
  );
}
function isScopedHandoff(value: Partial<RaidScreenshotHandoff>) {
  return (
    typeof value.mapId === 'string' &&
    typeof value.gameMode === 'string' &&
    (typeof value.ownerId === 'string' || value.ownerId === null)
  );
}
function parseHandoff(raw: string): RaidScreenshotHandoff | undefined {
  const value = JSON.parse(raw) as RaidScreenshotHandoff | null;
  if (value && isScopedHandoff(value) && isRaidScreenshotHandoffFresh(value)) return value;
}
export function takeRaidScreenshotHandoff() {
  try {
    const raw = sessionStorage.getItem(HANDOFF_KEY);
    sessionStorage.removeItem(HANDOFF_KEY);
    if (raw) return parseHandoff(raw);
  } catch {
    // Invalid or disabled storage leaves Maps open without restoring the previous capture.
  }
}
function discardHandoffIfCurrent(encoded: string) {
  try {
    if (sessionStorage.getItem(HANDOFF_KEY) === encoded) sessionStorage.removeItem(HANDOFF_KEY);
  } catch {
    // A later reload will discard the expired cursor if storage becomes available again.
  }
}
export function saveRaidScreenshotHandoff(handoff: RaidScreenshotHandoff) {
  if (!isRaidScreenshotHandoffFresh(handoff)) return;
  const { mapId, ownerId, gameMode, capturedAt, createdAt } = handoff;
  const encoded = JSON.stringify({ mapId, ownerId, gameMode, capturedAt, createdAt });
  try {
    sessionStorage.setItem(HANDOFF_KEY, encoded);
    const expire = () => discardHandoffIfCurrent(encoded);
    const timer = setTimeout(expire, HANDOFF_TTL_MS);
    return () => {
      clearTimeout(timer);
      expire();
    };
  } catch {
    // Navigation still works when browser storage is unavailable.
  }
}
