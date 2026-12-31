import { useProgressImportClaim } from '@/composables/useGameModeSwitch';
import {
  useProgressImportAnalytics,
  type ProgressImportSurface,
} from '@/composables/useProgressImportAnalytics';
import { useSkillCalculation } from '@/composables/useSkillCalculation';
import {
  useTarkovDevSeasonModifiers,
  type TarkovDevSeasonModifiers,
} from '@/features/settings/useTarkovDevSeasonModifiers';
import { clampPrestigeLevel } from '@/stores/tarkov/prestige';
import { captureStartupOwnership } from '@/stores/tarkov/startupOwnership';
import { useMetadataStore } from '@/stores/useMetadata';
import { useTarkovStore } from '@/stores/useTarkov';
import { isGameMode, TRACKING_GAME_MODES, type GameMode } from '@/utils/constants';
import { sanitizeDisplayName } from '@/utils/displayName';
import { logger } from '@/utils/logger';
import { isImportableForMode } from '@/utils/season';
import {
  getImportCooldownRemainingMs,
  recordImportCompletion,
  detectTarkovDevPrestigeMismatch,
  isTarkovDevPrestigeChoiceResolved,
  type TarkovDevPrestigeChoice,
  type TarkovDevPrestigeMismatch,
  parseTarkovDevProfile,
  type TarkovDevImportResult,
} from '@/utils/tarkovDevProfileParser';
import {
  buildTarkovDevProfileSource,
  resolveTarkovDevProfileSource,
  type TarkovDevProfileSource,
} from '@/utils/tarkovDevProfileSource';
import { getCurrentSupabaseUserId } from '@/utils/userScopedStorage';
export type ImportState = 'idle' | 'loading' | 'preview' | 'success' | 'error';
export type ImportErrorCode =
  | 'cooldown_active'
  | 'profile_stale'
  | 'profile_other_season'
  | 'profile_not_generated'
  | 'rate_limited'
  | 'verification_failed'
  | 'fetch_failed'
  | 'tarkov_uid_conflict'
  | 'save_failed'
  | 'level_thresholds_unavailable'
  | 'archived_import_failed'
  | 'prestige_changed';
export type TarkovDevModeFetchStatus =
  | {
      status: 'ok';
      data: TarkovDevImportResult;
      source: TarkovDevProfileSource;
      staleAccepted?: boolean;
    }
  | {
      status: 'stale';
      ageDays: number;
      maxUpdatedAgeDays: number;
      updatedAt: number;
      source: TarkovDevProfileSource;
    }
  | { status: 'other_season'; source: TarkovDevProfileSource }
  | { status: 'not_found'; source: TarkovDevProfileSource }
  | { status: 'cooldown'; expiresAt: number; source: TarkovDevProfileSource }
  | { status: 'error'; source: TarkovDevProfileSource };
export interface TarkovDevMultiModePreview {
  tarkovUid: number;
  requestedModes: GameMode[];
  modes: Partial<Record<GameMode, TarkovDevModeFetchStatus>>;
}
export interface UseTarkovDevImportReturn {
  isImporting: Ref<boolean>;
  importState: Ref<ImportState>;
  previewData: Ref<TarkovDevImportResult | null>;
  multiPreview: Ref<TarkovDevMultiModePreview | null>;
  importError: Ref<string | null>;
  importErrorCode: Ref<ImportErrorCode | null>;
  importErrorMeta: Ref<Record<string, number> | null>;
  parseFile: (file: File) => Promise<void>;
  parseProfileUrl: (
    profileUrl: string,
    options?: TarkovDevProfileFetchOptions
  ) => Promise<TarkovDevProfileSource | null>;
  parseProfileModes: (
    profileUrl: string,
    modes: GameMode[],
    options?: TarkovDevProfileFetchOptions
  ) => Promise<TarkovDevMultiModePreview | null>;
  refetchPreviewMode: (mode: GameMode, options?: TarkovDevProfileFetchOptions) => Promise<boolean>;
  confirmImport: (targetMode: GameMode, editionOverride?: number | null) => Promise<void>;
  confirmMultiImport: (
    targetModes: GameMode[],
    editionOverride?: number | null
  ) => Promise<GameMode[]>;
  setError: (message: string, reason?: 'verification_failed' | 'fetch_failed') => void;
  prestigeChoices: Ref<Partial<Record<GameMode, TarkovDevPrestigeChoice>>>;
  setPrestigeChoice: (mode: GameMode, choice: TarkovDevPrestigeChoice | null) => void;
  prestigeMismatchFor: (
    mode: GameMode,
    data: TarkovDevImportResult
  ) => TarkovDevPrestigeMismatch | null;
  /** True while a mode in `entries` has a higher in-game prestige the user has not answered. */
  hasUnresolvedPrestige: (entries: { mode: GameMode; data: TarkovDevImportResult }[]) => boolean;
  seasonModifiers: TarkovDevSeasonModifiers;
  reset: () => void;
}
export type TarkovDevProfileFetchOptions = {
  allowStale?: boolean;
  fresh?: boolean;
  turnstileToken?: string | null;
};
const GENERIC_FETCH_ERROR =
  'Unable to fetch Tarkov.dev profile. Open the profile on Tarkov.dev, then try again.';
const DEFAULT_COOLDOWN_MINUTES = 60;
const MINUTE_MS = 60_000;
function readErrorStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null;
  const candidate = error as {
    statusCode?: unknown;
    status?: unknown;
    response?: { status?: unknown };
  };
  const status = candidate.statusCode ?? candidate.status ?? candidate.response?.status;
  return typeof status === 'number' ? status : null;
}
function readErrorData(error: unknown): Record<string, unknown> | null {
  if (!error || typeof error !== 'object') return null;
  const body = (error as { data?: unknown }).data;
  if (!body || typeof body !== 'object') return null;
  const data = (body as { data?: unknown }).data;
  return data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
}
function readNumericField(data: Record<string, unknown> | null, key: string): number | null {
  const value = data?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
type CodedImportError = { code: ImportErrorCode; meta: Record<string, number> | null };
const readErrorCode = (data: Record<string, unknown> | null): string | null =>
  typeof data?.code === 'string' ? data.code : null;
const toMinutes = (seconds: number): number => Math.max(1, Math.ceil(seconds / 60));
type ProfileUrlErrorRule = (
  code: string | null,
  data: Record<string, unknown> | null,
  mode: GameMode
) => CodedImportError | null;
/** A stale snapshot can be accepted only for a mode that could import it. */
const classifyStaleProfile = (
  data: Record<string, unknown> | null,
  mode: GameMode
): CodedImportError =>
  isImportableForMode(mode, readNumericField(data, 'updatedAt'))
    ? { code: 'profile_stale', meta: { days: readNumericField(data, 'ageDays') ?? 0 } }
    : { code: 'profile_other_season', meta: null };
const PROFILE_URL_ERROR_RULES: Record<string, ProfileUrlErrorRule> = {
  '422': (code, data, mode) => (code === 'profile_stale' ? classifyStaleProfile(data, mode) : null),
  '404': () => ({ code: 'profile_not_generated', meta: null }),
  '429': (_code, data) => ({
    code: 'rate_limited',
    meta: { minutes: toMinutes(readNumericField(data, 'retryAfterSeconds') ?? 60) },
  }),
  '403': (code) =>
    code === 'turnstile_failed' ? { code: 'verification_failed', meta: null } : null,
};
function classifyProfileUrlError(error: unknown, mode: GameMode): CodedImportError {
  const data = readErrorData(error);
  const rule = PROFILE_URL_ERROR_RULES[String(readErrorStatus(error))];
  return rule?.(readErrorCode(data), data, mode) ?? { code: 'fetch_failed', meta: null };
}
/** Failures a refreshed profile can fix, so the next request must bypass cached copies. */
const FRESH_RETRY_CODES = new Set<ImportErrorCode | null>([
  'profile_stale',
  'profile_other_season',
]);
const IMPORT_FAILURE_OVERRIDES = {
  save_failed: 'save_unconfirmed',
  tarkov_uid_conflict: 'account_conflict',
  archived_import_failed: 'apply_failed',
  prestige_changed: 'apply_failed',
  profile_other_season: 'outside_active_season',
} as const;
type OverriddenImportErrorCode = keyof typeof IMPORT_FAILURE_OVERRIDES;
function importFailureReason(code: ImportErrorCode | null) {
  if (!code) return 'invalid_input';
  const override = IMPORT_FAILURE_OVERRIDES[code as OverriddenImportErrorCode];
  return override ?? (code as Exclude<ImportErrorCode, OverriddenImportErrorCode>);
}
export function useTarkovDevImport(
  surface: ProgressImportSurface = 'settings'
): UseTarkovDevImportReturn {
  const analytics = useProgressImportAnalytics('tarkov_dev', surface);
  const { $supabase } = useNuxtApp();
  const tarkovStore = useTarkovStore();
  const metadataStore = useMetadataStore();
  const runtimeConfig = useRuntimeConfig();
  const claimImport = useProgressImportClaim();
  const { setTotalSkillLevel } = useSkillCalculation();
  const importState = ref<ImportState>('idle');
  const isImporting = ref(false);
  const previewData = ref<TarkovDevImportResult | null>(null);
  const multiPreview = ref<TarkovDevMultiModePreview | null>(null);
  const importError = ref<string | null>(null);
  const importErrorCode = ref<ImportErrorCode | null>(null);
  const importErrorMeta = ref<Record<string, number> | null>(null);
  const prestigeChoices = ref<Partial<Record<GameMode, TarkovDevPrestigeChoice>>>({});
  /** Set beside a `profile_other_season` error, so its modifiers can still be imported. */
  const rejectedSeasonalSource = shallowRef<TarkovDevProfileSource | null>(null);
  const otherSeasonSource = computed(() => {
    const entry = multiPreview.value?.modes.seasonal;
    if (entry?.status === 'other_season') return entry.source;
    return importErrorCode.value === 'profile_other_season' ? rejectedSeasonalSource.value : null;
  });
  const seasonModifiers = useTarkovDevSeasonModifiers({
    otherSeasonSource,
    trackRequest() {
      const requestId = profileUrlRequestId;
      return () => isCurrentRequest(requestId);
    },
    fetchStaleProfile: (source, turnstileToken) =>
      fetchProfileJson(source, { allowStale: true, turnstileToken }),
  });
  let profileUrlRequestId = 0;
  let ownsPreview = () => false;
  let lastFetchedSource: TarkovDevProfileSource | null = null;
  let staleRetryJsonUrl: string | null = null;
  /** Modes whose prestige archive committed in the current confirm but whose import has not saved. */
  const archivedUnsavedModes = new Set<GameMode>();
  /** Each target mode's tracker prestige when the user confirmed; the preview was answered for it. */
  let confirmedPrestigeLevels: Partial<Record<GameMode, number>> = {};
  const cooldownMinutesRaw = Number(runtimeConfig.public.tarkovDevImportCooldownMinutes);
  const cooldownMs =
    (Number.isFinite(cooldownMinutesRaw) && cooldownMinutesRaw >= 0
      ? cooldownMinutesRaw
      : DEFAULT_COOLDOWN_MINUTES) * MINUTE_MS;
  function reset(): void {
    profileUrlRequestId++;
    ownsPreview = () => false;
    importState.value = 'idle';
    previewData.value = null;
    multiPreview.value = null;
    importError.value = null;
    importErrorCode.value = null;
    importErrorMeta.value = null;
    lastFetchedSource = null;
    staleRetryJsonUrl = null;
    rejectedSeasonalSource.value = null;
    seasonModifiers.reset();
    prestigeChoices.value = {};
  }
  function setPrestigeChoice(mode: GameMode, choice: TarkovDevPrestigeChoice | null): void {
    if (isImporting.value) return;
    const { [mode]: _previous, ...rest } = prestigeChoices.value;
    prestigeChoices.value = choice ? { ...rest, [mode]: choice } : rest;
  }
  function prestigeMismatchFor(
    mode: GameMode,
    data: TarkovDevImportResult
  ): TarkovDevPrestigeMismatch | null {
    return detectTarkovDevPrestigeMismatch(
      mode,
      data.prestigeLevel,
      tarkovStore.$state[mode].prestigeLevel ?? 0
    );
  }
  /** A higher in-game prestige must be answered before importing; never bump it silently. */
  function hasUnresolvedPrestige(entries: { mode: GameMode; data: TarkovDevImportResult }[]) {
    return entries.some(
      ({ mode, data }) =>
        prestigeMismatchFor(mode, data) !== null &&
        !isTarkovDevPrestigeChoiceResolved(prestigeChoices.value[mode], $supabase.user.loggedIn)
    );
  }
  /** True when the user chose to archive the previous run before this profile lands. */
  function shouldArchiveBeforeImport(mode: GameMode, data: TarkovDevImportResult): boolean {
    return prestigeChoices.value[mode] === 'archive' && prestigeMismatchFor(mode, data) !== null;
  }
  const trackerPrestigeLevel = (mode: GameMode) => tarkovStore.$state[mode].prestigeLevel ?? 0;
  function beginPrestigeAwareImport(modes: GameMode[]): void {
    archivedUnsavedModes.clear();
    confirmedPrestigeLevels = Object.fromEntries(
      modes.map((mode) => [mode, trackerPrestigeLevel(mode)])
    );
  }
  /**
   * The user answered the preview for the tracker level at confirm time. If a remote update moved
   * it during an await, in either direction, the answer is stale: stop before applying anything
   * and say why, so the import does not just end without a result. After this mode's archive
   * committed, the error says the run is already archived.
   */
  function stopIfPrestigeChanged(mode: GameMode): boolean {
    if (confirmedPrestigeLevels[mode] === trackerPrestigeLevel(mode)) return false;
    const code = archivedUnsavedModes.has(mode) ? 'archived_import_failed' : 'prestige_changed';
    setCodedError('Prestige level changed during import', code, null);
    return true;
  }
  async function archivePreviousRun(mode: GameMode, data: TarkovDevImportResult): Promise<void> {
    await tarkovStore.prestigeMode(mode, data.prestigeLevel);
    archivedUnsavedModes.add(mode);
    // The archive moved the tracker to the profile's level; a later change is a concurrent update.
    confirmedPrestigeLevels[mode] = clampPrestigeLevel(data.prestigeLevel);
  }
  /**
   * An archive commits on its own, so a later failure must say the run is already archived.
   * Imports run one mode at a time and a mode leaves the set once it saves, so a remaining entry
   * is the mode that failed.
   */
  function reportApplyFailure(label: string, error: unknown): void {
    importState.value = 'error';
    importError.value = 'Failed to apply import data';
    importErrorCode.value = archivedUnsavedModes.size > 0 ? 'archived_import_failed' : null;
    analytics.failed('apply_failed');
    logger.error(label, error);
  }
  /** A save that fails after this mode's archive committed also leaves its new run to re-import. */
  function afterArchive(mode: GameMode, code: ImportErrorCode): ImportErrorCode {
    return archivedUnsavedModes.has(mode) && code === 'save_failed'
      ? 'archived_import_failed'
      : code;
  }
  function beginPreview(): number {
    const retryUrl = ownsPreview() ? staleRetryJsonUrl : null;
    reset();
    staleRetryJsonUrl = retryUrl;
    analytics.started();
    const ownerId = getCurrentSupabaseUserId();
    const ownsGeneration = captureStartupOwnership();
    ownsPreview = () =>
      ownsGeneration() &&
      getCurrentSupabaseUserId() === ownerId &&
      $supabase.user.loggedIn === (ownerId !== null);
    return profileUrlRequestId;
  }
  function isCurrentRequest(requestId: number): boolean {
    if (requestId !== profileUrlRequestId) return false;
    if (ownsPreview()) return true;
    reset();
    return false;
  }
  function setError(
    message: string,
    reason: 'verification_failed' | 'fetch_failed' = 'fetch_failed'
  ): void {
    setCodedError(message, null, null, reason);
  }
  function setCodedError(
    message: string,
    code: ImportErrorCode | null,
    meta: Record<string, number> | null,
    reason: Parameters<typeof analytics.failed>[0] = importFailureReason(code)
  ): void {
    importState.value = 'error';
    previewData.value = null;
    multiPreview.value = null;
    importError.value = message;
    importErrorCode.value = code;
    importErrorMeta.value = meta;
    analytics.failed(reason);
  }
  /**
   * Seasonal accepts only profiles captured during the active season. Accepting a stale snapshot
   * never overrides this, because another season's progress cannot be told apart afterwards.
   */
  function rejectOtherSeason(mode: GameMode, data: TarkovDevImportResult): boolean {
    if (isImportableForMode(mode, data.updatedAt)) return false;
    setCodedError('Profile is not from the active season', 'profile_other_season', null);
    return true;
  }
  function applyProfilePayload(json: unknown, sourceMode: GameMode = 'pvp'): boolean {
    const result = parseTarkovDevProfile(json);
    if (!result.ok) {
      setCodedError(result.error, null, null);
      return false;
    }
    if (rejectOtherSeason(sourceMode, result.data)) return false;
    previewData.value = result.data;
    importState.value = 'preview';
    analytics.preview();
    importError.value = null;
    importErrorCode.value = null;
    importErrorMeta.value = null;
    return true;
  }
  function applyProfileUrlError(error: unknown, mode: GameMode): void {
    const { code, meta } = classifyProfileUrlError(error, mode);
    setCodedError(GENERIC_FETCH_ERROR, code, meta);
  }
  async function parseFile(file: File): Promise<void> {
    const requestId = beginPreview();
    importState.value = 'loading';
    staleRetryJsonUrl = null;
    try {
      const text = await file.text();
      if (!isCurrentRequest(requestId)) return;
      applyProfilePayload(JSON.parse(text));
    } catch (e) {
      if (!isCurrentRequest(requestId)) return;
      setCodedError('Failed to read or parse JSON file', null, null, 'parse_failed');
      logger.error('[TarkovDevImport] Parse error:', e);
    }
  }
  function rejectProfileUrl(
    requestId: number,
    message: string,
    code: ImportErrorCode | null,
    meta: Record<string, number> | null
  ): null {
    if (isCurrentRequest(requestId)) setCodedError(message, code, meta);
    return null;
  }
  const getRemainingCooldown = (source: TarkovDevProfileSource) =>
    getImportCooldownRemainingMs(source.tarkovUid, source.mode ?? 'pvp', cooldownMs);
  function fetchProfileJson(
    source: TarkovDevProfileSource,
    options: TarkovDevProfileFetchOptions
  ): Promise<unknown> {
    const wantsFresh = options.fresh === true || staleRetryJsonUrl === source.profileJsonUrl;
    const allowStale = options.allowStale === true;
    return $fetch<unknown>('/api/tarkov-dev/profile', {
      query: {
        url: source.profileJsonUrl,
        ...(wantsFresh && !allowStale ? { fresh: '1' } : {}),
        ...(allowStale ? { allowStale: '1' } : {}),
      },
      ...(options.turnstileToken
        ? { headers: { 'x-turnstile-token': options.turnstileToken } }
        : {}),
      retry: 0,
    });
  }
  function rememberFreshRetry(source: TarkovDevProfileSource): void {
    if (!FRESH_RETRY_CODES.has(importErrorCode.value)) return;
    staleRetryJsonUrl = source.profileJsonUrl;
    rejectedSeasonalSource.value = source;
  }
  function acceptProfileJson(
    requestId: number,
    source: TarkovDevProfileSource,
    json: unknown
  ): TarkovDevProfileSource | null {
    if (!isCurrentRequest(requestId)) return null;
    const accepted = applyProfilePayload(json, source.mode ?? undefined);
    staleRetryJsonUrl = null;
    rememberFreshRetry(source);
    if (!accepted) return null;
    lastFetchedSource = source;
    return source;
  }
  function failProfileFetch(
    requestId: number,
    source: TarkovDevProfileSource,
    error: unknown
  ): null {
    if (!isCurrentRequest(requestId)) return null;
    applyProfileUrlError(error, source.mode ?? 'pvp');
    rememberFreshRetry(source);
    logger.error('[TarkovDevImport] Profile URL fetch error:', error);
    return null;
  }
  async function parseProfileUrl(
    profileUrl: string,
    options: TarkovDevProfileFetchOptions = {}
  ): Promise<TarkovDevProfileSource | null> {
    const requestId = beginPreview();
    const source = resolveTarkovDevProfileSource(profileUrl);
    if (!source.ok) return rejectProfileUrl(requestId, source.error, null, null);
    const minutes = Math.ceil(getRemainingCooldown(source.data) / MINUTE_MS);
    if (minutes > 0) {
      return rejectProfileUrl(requestId, GENERIC_FETCH_ERROR, 'cooldown_active', { minutes });
    }
    importState.value = 'loading';
    try {
      const json = await fetchProfileJson(source.data, options);
      return acceptProfileJson(requestId, source.data, json);
    } catch (e) {
      return failProfileFetch(requestId, source.data, e);
    }
  }
  function deriveLevel(totalXP: number): number {
    const levels = metadataStore.playerLevels;
    for (let i = levels.length - 1; i >= 0; i--) {
      const level = levels[i];
      if (level && totalXP >= level.exp) return level.level;
    }
    return 1;
  }
  function applyImportData(data: TarkovDevImportResult, editionOverride?: number | null): void {
    tarkovStore.setTarkovUid(data.tarkovUid);
    tarkovStore.setPMCFaction(data.pmcFaction);
    // A nickname outside the display-name rule must not clear a name the player already chose.
    if (sanitizeDisplayName(data.displayName)) tarkovStore.setDisplayName(data.displayName);
    tarkovStore.setPrestigeLevel(data.prestigeLevel);
    tarkovStore.setLevel(deriveLevel(data.totalXP));
    for (const [skillId, level] of Object.entries(data.skills)) {
      setTotalSkillLevel(skillId, level);
    }
    const edition = editionOverride ?? data.gameEditionGuess;
    if (typeof edition === 'number') tarkovStore.setGameEdition(edition);
  }
  /** Saves the applied import and reports why the cloud did not accept it, if it did not. */
  async function saveImport(tarkovUid: number): Promise<ImportErrorCode | null> {
    if (!(await tarkovStore.saveProgressNow())) return 'save_failed';
    return tarkovStore.getTarkovUid() === tarkovUid ? null : 'tarkov_uid_conflict';
  }
  function recordUrlImportCooldown(tarkovUid: number): void {
    const source = lastFetchedSource;
    if (source?.tarkovUid !== tarkovUid) return;
    recordImportCompletion(tarkovUid, source.mode ?? 'pvp', cooldownMs);
  }
  /** Archives the previous run so the profile lands on the fresh one; false stops the import. */
  async function archiveThenRecheck(
    mode: GameMode,
    data: TarkovDevImportResult,
    isCurrent: () => boolean
  ): Promise<boolean> {
    await archivePreviousRun(mode, data);
    // The archive awaited the account queue: re-check the level against the archived target.
    return isCurrent() && !stopIfPrestigeChanged(mode);
  }
  /** Saves the applied profile; false (with the error reported) stops the import. */
  async function saveAppliedImport(
    mode: GameMode,
    tarkovUid: number,
    isCurrent: () => boolean
  ): Promise<boolean> {
    const saveError = await saveImport(tarkovUid);
    if (!isCurrent()) return false;
    if (saveError) {
      setCodedError('Failed to save import data', afterArchive(mode, saveError), null);
      return false;
    }
    archivedUnsavedModes.delete(mode);
    return true;
  }
  /** Archives if chosen, applies, and saves one mode's profile; false stops the import. */
  async function applyProfileToMode(
    mode: GameMode,
    data: TarkovDevImportResult,
    isCurrent: () => boolean,
    editionOverride?: number | null
  ): Promise<boolean> {
    // Re-check after earlier awaits: a remote update may have changed the tracker's level.
    if (stopIfPrestigeChanged(mode)) return false;
    // Without an archive this stays synchronous up to the save, so a second confirm sees it.
    if (shouldArchiveBeforeImport(mode, data) && !(await archiveThenRecheck(mode, data, isCurrent)))
      return false;
    applyImportData(data, editionOverride);
    tarkovStore.mergeImportedAchievements(mode, data.achievementIds ?? []);
    const saved = await saveAppliedImport(mode, data.tarkovUid, isCurrent);
    // Not awaited: modifiers are a separate save, so they cannot delay or fail this import.
    if (saved) void seasonModifiers.importWithProgress(mode, data);
    return saved;
  }
  async function runImport(
    data: TarkovDevImportResult,
    isCurrent: () => boolean,
    editionOverride?: number | null
  ): Promise<void> {
    if (!isCurrent()) return;
    const mode = tarkovStore.getCurrentGameMode();
    if (!(await applyProfileToMode(mode, data, isCurrent, editionOverride))) return;
    recordUrlImportCooldown(data.tarkovUid);
    importState.value = 'success';
    analytics.saved($supabase.user.loggedIn);
  }
  async function fetchLevelThresholds(): Promise<void> {
    try {
      await metadataStore.fetchBootstrapData();
    } catch (error) {
      logger.error('[TarkovDevImport] Failed to load player level thresholds:', error);
    }
  }
  async function runPreparedImport(
    data: TarkovDevImportResult,
    isCurrent: () => boolean,
    editionOverride?: number | null
  ): Promise<void> {
    if (metadataStore.playerLevels.length === 0) await fetchLevelThresholds();
    if (!isCurrent()) return;
    if (metadataStore.playerLevels.length === 0) {
      setCodedError(
        'Player level thresholds are unavailable',
        'level_thresholds_unavailable',
        null
      );
      return;
    }
    await runImport(data, isCurrent, editionOverride);
  }
  async function restoreGameMode(mode: GameMode): Promise<void> {
    if (tarkovStore.getCurrentGameMode() === mode) return;
    try {
      await tarkovStore.switchGameMode(mode);
    } catch (e) {
      logger.error('[TarkovDevImport] Failed to restore original game mode:', e);
    }
  }
  function checkImportMode(targetMode: GameMode): boolean {
    if (tarkovStore.getCurrentGameMode() === targetMode) return true;
    analytics.failed('mode_unavailable');
    return false;
  }
  async function importIntoMode(
    data: TarkovDevImportResult,
    targetMode: GameMode,
    isCurrent: () => boolean,
    ownsSession: () => boolean,
    editionOverride?: number | null
  ): Promise<void> {
    const originalMode = tarkovStore.getCurrentGameMode();
    const isTargetCurrent = () => isCurrent() && checkImportMode(targetMode);
    if (targetMode === originalMode)
      return runPreparedImport(data, isTargetCurrent, editionOverride);
    try {
      await tarkovStore.switchGameMode(targetMode);
      await runPreparedImport(data, isTargetCurrent, editionOverride);
    } finally {
      if (ownsSession()) await restoreGameMode(originalMode);
    }
  }
  function confirmableImport(targetMode: GameMode): TarkovDevImportResult | null {
    const data = previewData.value;
    if (isImporting.value || !data || !TRACKING_GAME_MODES.includes(targetMode)) return null;
    return data;
  }
  async function confirmImport(
    targetMode: GameMode,
    editionOverride?: number | null
  ): Promise<void> {
    const data = confirmableImport(targetMode);
    if (!data || hasUnresolvedPrestige([{ mode: targetMode, data }])) return;
    const requestId = profileUrlRequestId;
    const isCurrent = () => isCurrentRequest(requestId);
    if (!isCurrent() || rejectOtherSeason(targetMode, data)) return;
    const releaseImport = claimImport();
    if (!releaseImport) return;
    const ownsSession = ownsPreview;
    isImporting.value = true;
    analytics.apply();
    beginPrestigeAwareImport([targetMode]);
    try {
      await importIntoMode(data, targetMode, isCurrent, ownsSession, editionOverride);
    } catch (e) {
      if (!isCurrent()) return;
      reportApplyFailure('[TarkovDevImport] Import error:', e);
    } finally {
      isImporting.value = false;
      releaseImport();
    }
  }
  type StaleServerEntry = {
    status: 'stale';
    ageDays: number;
    maxUpdatedAgeDays: number;
    updatedAt: number;
  };
  type MultiModeServerEntry =
    | { status: 'ok'; profile: unknown }
    | StaleServerEntry
    | { status: 'not_found' }
    | { status: 'error' };
  type MultiModeServerResponse = {
    tarkovUid?: number;
    profiles?: Partial<Record<GameMode, MultiModeServerEntry>>;
  };
  function toPreviewEntry(
    json: unknown,
    mode: GameMode,
    source: TarkovDevProfileSource,
    staleAccepted: boolean
  ): TarkovDevModeFetchStatus {
    const parsed = parseTarkovDevProfile(json);
    if (!parsed.ok) return { status: 'error', source };
    if (!isImportableForMode(mode, parsed.data.updatedAt))
      return { status: 'other_season', source };
    return {
      status: 'ok',
      data: parsed.data,
      source,
      ...(staleAccepted ? { staleAccepted } : {}),
    };
  }
  function toStaleEntry(
    { status, ageDays, maxUpdatedAgeDays, updatedAt }: StaleServerEntry,
    mode: GameMode,
    source: TarkovDevProfileSource
  ): TarkovDevModeFetchStatus {
    if (!isImportableForMode(mode, updatedAt)) return { status: 'other_season', source };
    return { status, ageDays, maxUpdatedAgeDays, updatedAt, source };
  }
  function parseServerModeEntry(
    tarkovUid: number,
    mode: GameMode,
    entry: MultiModeServerEntry | undefined,
    allowStale: boolean
  ): TarkovDevModeFetchStatus {
    const source = buildTarkovDevProfileSource(tarkovUid, mode);
    if (!entry) return { status: 'error', source };
    if (entry.status === 'ok') return toPreviewEntry(entry.profile, mode, source, allowStale);
    if (entry.status === 'stale') return toStaleEntry(entry, mode, source);
    if (entry.status === 'not_found') return { status: 'not_found', source };
    return { status: 'error', source };
  }
  function syncPreviewDataFromMulti(preview: TarkovDevMultiModePreview): void {
    const firstOk = preview.requestedModes
      .map((mode) => preview.modes[mode])
      .find((entry): entry is Extract<TarkovDevModeFetchStatus, { status: 'ok' }> =>
        Boolean(entry && entry.status === 'ok')
      );
    previewData.value = firstOk?.data ?? null;
    lastFetchedSource = firstOk?.source ?? null;
  }
  function fetchMultiModeProfiles(
    source: TarkovDevProfileSource,
    modes: GameMode[],
    options: TarkovDevProfileFetchOptions
  ): Promise<MultiModeServerResponse> {
    const wantsFresh = options.fresh === true;
    const allowStale = options.allowStale === true;
    return $fetch<MultiModeServerResponse>('/api/tarkov-dev/profile', {
      query: {
        url: source.profileJsonUrl,
        modes: modes.join(','),
        ...(wantsFresh && !allowStale ? { fresh: '1' } : {}),
        ...(allowStale ? { allowStale: '1' } : {}),
      },
      ...(options.turnstileToken
        ? { headers: { 'x-turnstile-token': options.turnstileToken } }
        : {}),
      retry: 0,
    });
  }
  function unavailableModesError(entries: (TarkovDevModeFetchStatus | undefined)[]) {
    const statuses = new Set(entries.map((entry) => entry?.status));
    if (statuses.has('other_season')) return 'profile_other_season';
    statuses.delete('not_found');
    statuses.delete('cooldown');
    return statuses.size === 0 ? 'profile_not_generated' : 'fetch_failed';
  }
  function finalizeMultiModeResult(
    requestId: number,
    preview: TarkovDevMultiModePreview
  ): TarkovDevMultiModePreview | null {
    if (!isCurrentRequest(requestId)) return null;
    const entries = preview.requestedModes.map((mode) => preview.modes[mode]);
    const hasOk = entries.some((entry) => entry?.status === 'ok');
    const refreshable = entries.find(
      (entry) => entry?.status === 'stale' || entry?.status === 'other_season'
    );
    if (hasOk || (preview.requestedModes.length > 1 && refreshable)) {
      multiPreview.value = preview;
      syncPreviewDataFromMulti(preview);
      importState.value = 'preview';
      analytics.preview();
      importError.value = null;
      importErrorCode.value = null;
      importErrorMeta.value = null;
      return preview;
    }
    if (refreshable) {
      staleRetryJsonUrl = refreshable.source.profileJsonUrl;
      rejectedSeasonalSource.value = refreshable.source;
    }
    if (refreshable?.status === 'stale') {
      setCodedError(GENERIC_FETCH_ERROR, 'profile_stale', { days: refreshable.ageDays });
      return null;
    }
    setCodedError(GENERIC_FETCH_ERROR, unavailableModesError(entries), null);
    return null;
  }
  function partitionCooldownModes(tarkovUid: number, requestedModes: GameMode[]) {
    const modeStatuses: Partial<Record<GameMode, TarkovDevModeFetchStatus>> = {};
    const modesToFetch: GameMode[] = [];
    let minCooldown = Number.POSITIVE_INFINITY;
    for (const mode of requestedModes) {
      const modeSource = buildTarkovDevProfileSource(tarkovUid, mode);
      const remainingMs = getRemainingCooldown(modeSource);
      if (remainingMs > 0) {
        modeStatuses[mode] = {
          status: 'cooldown',
          expiresAt: Date.now() + remainingMs,
          source: modeSource,
        };
        minCooldown = Math.min(minCooldown, Math.ceil(remainingMs / MINUTE_MS));
      } else {
        modesToFetch.push(mode);
      }
    }
    return {
      modeStatuses,
      modesToFetch,
      minCooldown: Number.isFinite(minCooldown) ? minCooldown : 1,
    };
  }
  async function parseProfileModes(
    profileUrl: string,
    modes: GameMode[],
    options: TarkovDevProfileFetchOptions = {}
  ): Promise<TarkovDevMultiModePreview | null> {
    const requestId = beginPreview();
    const source = resolveTarkovDevProfileSource(profileUrl);
    if (!source.ok) return rejectProfileUrl(requestId, source.error, null, null);
    const uniqueModes = modes.filter(
      (mode, index): mode is GameMode => isGameMode(mode) && modes.indexOf(mode) === index
    );
    const requestedModes = uniqueModes.length > 0 ? uniqueModes : [source.data.mode ?? 'pvp'];
    const { modeStatuses, modesToFetch, minCooldown } = partitionCooldownModes(
      source.data.tarkovUid,
      requestedModes
    );
    if (modesToFetch.length === 0) {
      return rejectProfileUrl(requestId, GENERIC_FETCH_ERROR, 'cooldown_active', {
        minutes: minCooldown,
      });
    }
    importState.value = 'loading';
    try {
      const response = await fetchMultiModeProfiles(source.data, modesToFetch, options);
      if (!isCurrentRequest(requestId)) return null;
      const allowStale = options.allowStale === true;
      for (const mode of modesToFetch) {
        modeStatuses[mode] = parseServerModeEntry(
          source.data.tarkovUid,
          mode,
          response.profiles?.[mode],
          allowStale
        );
      }
      return finalizeMultiModeResult(requestId, {
        tarkovUid: source.data.tarkovUid,
        requestedModes,
        modes: modeStatuses,
      });
    } catch (e) {
      return failProfileFetch(requestId, source.data, e);
    }
  }
  function classifyPreviewRefetchError(
    error: unknown,
    mode: GameMode,
    source: TarkovDevProfileSource
  ): TarkovDevModeFetchStatus {
    const classified = classifyProfileUrlError(error, mode);
    if (classified.code === 'profile_other_season') return { status: 'other_season', source };
    if (classified.code === 'profile_stale') {
      return {
        status: 'stale',
        ageDays: classified.meta?.days ?? 0,
        maxUpdatedAgeDays: 7,
        updatedAt: 0,
        source,
      };
    }
    return classified.code === 'profile_not_generated'
      ? { status: 'not_found', source }
      : { status: 'error', source };
  }
  function updateMultiPreviewMode(
    requestId: number,
    mode: GameMode,
    entry: TarkovDevModeFetchStatus
  ): boolean {
    if (!isCurrentRequest(requestId) || isImporting.value || !multiPreview.value) return false;
    const nextPreview: TarkovDevMultiModePreview = {
      ...multiPreview.value,
      modes: { ...multiPreview.value.modes, [mode]: entry },
    };
    multiPreview.value = nextPreview;
    syncPreviewDataFromMulti(nextPreview);
    return true;
  }
  async function refetchPreviewMode(
    mode: GameMode,
    options: TarkovDevProfileFetchOptions = {}
  ): Promise<boolean> {
    const current = multiPreview.value;
    if (!current || !isGameMode(mode)) return false;
    const requestId = profileUrlRequestId;
    if (!isCurrentRequest(requestId) || isImporting.value) return false;
    const modeSource = buildTarkovDevProfileSource(current.tarkovUid, mode);
    const remainingMs = getRemainingCooldown(modeSource);
    if (remainingMs > 0) {
      updateMultiPreviewMode(requestId, mode, {
        status: 'cooldown',
        expiresAt: Date.now() + remainingMs,
        source: modeSource,
      });
      return false;
    }
    const entry = await fetchPreviewEntry(mode, modeSource, options);
    return updateMultiPreviewMode(requestId, mode, entry) && entry.status === 'ok';
  }
  async function fetchPreviewEntry(
    mode: GameMode,
    source: TarkovDevProfileSource,
    options: TarkovDevProfileFetchOptions
  ): Promise<TarkovDevModeFetchStatus> {
    try {
      const json = await fetchProfileJson(source, options);
      return toPreviewEntry(json, mode, source, options.allowStale === true);
    } catch (error) {
      logger.error('[TarkovDevImport] Single-mode preview refetch error:', error);
      return classifyPreviewRefetchError(error, mode, source);
    }
  }
  async function ensureLevelThresholdsLoaded(isCurrent: () => boolean): Promise<boolean> {
    if (metadataStore.playerLevels.length === 0) await fetchLevelThresholds();
    if (!isCurrent()) return false;
    if (metadataStore.playerLevels.length > 0) return true;
    setCodedError('Player level thresholds are unavailable', 'level_thresholds_unavailable', null);
    return false;
  }
  async function applyModeInBatch(
    mode: GameMode,
    data: TarkovDevImportResult,
    isCurrent: () => boolean,
    editionOverride?: number | null
  ): Promise<boolean> {
    if (tarkovStore.getCurrentGameMode() !== mode) await tarkovStore.switchGameMode(mode);
    if (!isCurrent() || !checkImportMode(mode)) return false;
    if (!(await applyProfileToMode(mode, data, isCurrent, editionOverride))) return false;
    recordImportCompletion(data.tarkovUid, mode, cooldownMs);
    analytics.saved($supabase.user.loggedIn);
    return true;
  }
  type ReadyBatchEntry = {
    mode: GameMode;
    entry: Extract<TarkovDevModeFetchStatus, { status: 'ok' }>;
  };
  function collectReadyBatchEntries(
    current: TarkovDevMultiModePreview | null,
    targetModes: GameMode[]
  ): ReadyBatchEntry[] {
    if (!current) return [];
    return targetModes
      .filter((mode) => TRACKING_GAME_MODES.includes(mode))
      .map((mode) => ({ mode, entry: current.modes[mode] }))
      .filter((item): item is ReadyBatchEntry => item.entry?.status === 'ok');
  }
  /** Ready modes to import, or none while any of them still needs a prestige answer. */
  function collectImportableBatch(
    current: TarkovDevMultiModePreview | null,
    targetModes: GameMode[]
  ): ReadyBatchEntry[] {
    const ready = collectReadyBatchEntries(current, targetModes);
    const blocked = hasUnresolvedPrestige(
      ready.map(({ mode, entry }) => ({ mode, data: entry.data }))
    );
    return blocked ? [] : ready;
  }
  async function runMultiImportBatch(
    readyEntries: ReadyBatchEntry[],
    isCurrent: () => boolean,
    importedModes: GameMode[],
    editionOverride?: number | null
  ): Promise<boolean> {
    if (!(await ensureLevelThresholdsLoaded(isCurrent))) return false;
    for (const { mode, entry } of readyEntries) {
      if (!isCurrent()) return false;
      const ok = await applyModeInBatch(mode, entry.data, isCurrent, editionOverride);
      if (!ok) return false;
      importedModes.push(mode);
    }
    return true;
  }
  async function confirmMultiImport(
    targetModes: GameMode[],
    editionOverride?: number | null
  ): Promise<GameMode[]> {
    const readyEntries = collectImportableBatch(multiPreview.value, targetModes);
    if (readyEntries.length === 0) return [];
    const requestId = profileUrlRequestId;
    const isCurrent = () => isCurrentRequest(requestId);
    if (!isCurrent()) return [];
    const releaseImport = claimImport();
    if (!releaseImport) return [];
    const ownsSession = ownsPreview;
    const importedModes: GameMode[] = [];
    let complete = false;
    isImporting.value = true;
    analytics.apply();
    const originalMode = tarkovStore.getCurrentGameMode();
    beginPrestigeAwareImport(readyEntries.map(({ mode }) => mode));
    try {
      complete = await runMultiImportBatch(readyEntries, isCurrent, importedModes, editionOverride);
    } catch (e) {
      if (isCurrent()) reportApplyFailure('[TarkovDevImport] Multi-mode import error:', e);
    } finally {
      if (ownsSession()) await restoreGameMode(originalMode);
      isImporting.value = false;
      releaseImport();
    }
    if (!isCurrent()) return [];
    if (complete) importState.value = 'success';
    return importedModes;
  }
  return {
    isImporting,
    importState,
    previewData,
    multiPreview,
    importError,
    importErrorCode,
    importErrorMeta,
    parseFile,
    parseProfileUrl,
    parseProfileModes,
    refetchPreviewMode,
    confirmImport,
    confirmMultiImport,
    setError,
    prestigeChoices,
    setPrestigeChoice,
    prestigeMismatchFor,
    hasUnresolvedPrestige,
    seasonModifiers,
    reset,
  };
}
