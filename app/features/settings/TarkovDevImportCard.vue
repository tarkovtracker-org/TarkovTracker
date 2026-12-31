<template>
  <GenericCard
    v-if="visible"
    icon="mdi-account-arrow-up"
    :fill-height="false"
    :title="$t('settings.tarkov_dev_import.title')"
    title-classes="text-lg font-semibold"
  >
    <template #title-right>
      <UBadge color="info" variant="subtle" size="sm">
        {{ $t('settings.data_management.recommended_badge') }}
      </UBadge>
    </template>
    <template #content>
      <div class="space-y-3 px-4 py-4">
        <p class="text-surface-500 text-sm">
          {{ $t('settings.data_management.tarkov_dev_section_description') }}
        </p>
        <TarkovDevProfileSource
          v-if="!isTarkovDevImportPreviewActive && tarkovDevImportState !== 'success'"
          ref="tarkovDevUrlFormRef"
          v-model:profile-url="tarkovDevProfileUrlInput"
          :is-linked="isLinked"
          :tarkov-uid="tarkovUid"
          :refetch-modes="tarkovDevRefetchModes"
          :refetch-mode-options="tarkovDevRefetchModeOptions"
          :refetch-mode-supported="isTarkovDevRefetchModeSupported"
          :linked-profile-url="tarkovDevProfileUrl"
          :linked-ready-to-fetch="tarkovDevLinkedReadyToFetch"
          :refetch-disabled="isTarkovDevRefetchDisabled"
          :refetch-cooldown-minutes="tarkovDevRefetchCooldownMinutes"
          :initial-mode="currentTarkovDevMode()"
          :url-modes="tarkovDevUrlModes"
          :url-submit-disabled="isTarkovDevUrlSubmitDisabled"
          :any-import-active="isAnyImportActive"
          :loading="isTarkovDevProfileUrlLoading"
          @toggle-refetch-mode="toggleTarkovDevRefetchMode"
          @select-all-refetch-modes="selectAllTarkovDevRefetchModes"
          @begin-refresh="beginLinkedRefresh"
          @cancel-refresh="cancelLinkedRefresh"
          @refetch="handleTarkovDevRefetch"
          @unlink="handleTarkovDevUnlink"
          @opened-lookup="handleTarkovDevLookupOpened"
          @toggle-url-mode="toggleTarkovDevUrlMode"
          @select-all-url-modes="selectAllTarkovDevUrlModes"
          @submit="handleTarkovDevProfileUrlSubmit"
        />
        <TarkovDevModeMultiPreview
          v-if="tarkovDevImportState === 'preview' && tarkovDevMultiPreview"
          :preview="tarkovDevMultiPreview"
          :now="cooldownNow"
          :player-levels="metadataStore.playerLevels"
          :editions="metadataStore.editions"
          :is-importing="tarkovDevIsImporting"
          :import-blocked="progressImportBlocked"
          :refresh-disabled="
            isTarkovDevProfileUrlLoading || !isTurnstileReady || !isTurnstileSolved
          "
          :refreshing-mode="tarkovDevRefreshingMode"
          :format-date="formatDate"
          :format-relative-time="formatRelativeTime"
          :tracker-prestige-levels="trackerPrestigeLevels"
          :prestige-choices="tarkovDevPrestigeChoices"
          :logged-in="isSignedIn"
          :prestige-blocked="hasUnresolvedTarkovDevPrestige"
          @update:prestige-choice="setTarkovDevPrestigeChoice($event.mode, $event.choice)"
          @confirm="handleTarkovDevMultiConfirm"
          @cancel="resetTarkovDevImport()"
          @refetch-mode="handleTarkovDevPreviewModeAction($event, false)"
          @allow-stale-mode="handleTarkovDevPreviewModeAction($event, true)"
        />
        <TarkovDevSinglePreview
          v-else-if="tarkovDevImportState === 'preview' && tarkovDevPreview"
          v-model:target-mode="tarkovDevTargetMode"
          :preview="tarkovDevPreview"
          :level="previewLevel"
          :edition-label="editionLabel"
          :updated-tooltip="tarkovDevPreviewUpdatedTooltip"
          :updated-iso="tarkovDevPreviewUpdatedIso"
          :updated-label="tarkovDevPreviewUpdatedLabel"
          :updated-age-days="tarkovDevPreviewUpdatedAgeDays"
          :is-aging="isTarkovDevPreviewDataAging"
          :skills="tarkovDevSkillDetails"
          :stale-recovery-url="tarkovDevStaleRecoveryUrl"
          :loading="isTarkovDevProfileUrlLoading || tarkovDevPreviewRefetching"
          :turnstile-ready="isTurnstileReady"
          :turnstile-solved="isTurnstileSolved"
          :refetch-cooldown-minutes="tarkovDevRefetchCooldownMinutes"
          :fixed-target-mode="tarkovDevFixedTargetMode"
          :target-notice="tarkovDevImportTargetNotice"
          :single-target-mode="tarkovDevSingleTargetMode"
          :tracker-prestige-levels="trackerPrestigeLevels"
          :logged-in="isSignedIn"
          :is-importing="tarkovDevIsImporting"
          :prestige-choices="tarkovDevPrestigeChoices"
          :prestige-hint-id="tarkovDevPrestigeHintId"
          :confirm-disabled="tarkovDevSingleConfirmDisabled"
          :confirm-described-by="tarkovDevConfirmDescribedBy"
          @prestige-choice="setTarkovDevPrestigeChoice(tarkovDevSingleTargetMode, $event)"
          @refetch="handleTarkovDevPreviewRefetch"
          @cancel="resetTarkovDevImport()"
          @confirm="handleTarkovDevConfirm"
        />
        <div v-if="showTurnstileWidget" class="space-y-1">
          <p class="text-surface-500 text-xs">
            {{ $t('settings.tarkov_dev_import.turnstile_hint') }}
          </p>
          <div ref="turnstileContainerRef"></div>
        </div>
        <TarkovDevImportOutcome
          :import-state="tarkovDevImportState"
          :is-stale-error="isTarkovDevStaleError"
          :error-meta="tarkovDevImportErrorMeta"
          :error-message="tarkovDevErrorMessage"
          :stale-recovery-url="tarkovDevStaleRecoveryUrl"
          :loading="isTarkovDevProfileUrlLoading"
          :any-import-active="isAnyImportActive"
          :turnstile-ready="isTurnstileReady"
          :turnstile-solved="isTurnstileSolved"
          @import-another="resetTarkovDevImport()"
          @retry-fresh="handleTarkovDevStaleRetry"
          @allow-stale="handleTarkovDevAllowStale"
        />
        <TarkovDevSeasonModifiers
          :outcome="modifiersOutcome"
          :other-season="offersOtherSeasonModifiers"
          :importing="modifiersImporting"
          :replacing="modifiersReplacing"
          :disabled="modifiersImportDisabled"
          @import-other-season="handleOtherSeasonModifiers"
          @replace-build="replacePlannerBuild"
        />
      </div>
    </template>
  </GenericCard>
</template>
<script setup lang="ts">
  import GenericCard from '@/components/ui/GenericCard.vue';
  import { useProgressImportBlocked } from '@/composables/useGameModeSwitch';
  import { useTurnstileWidget } from '@/composables/useTurnstile';
  import {
    useDataManagementLocks,
    useEditionLabel,
    useImportDateFormatter,
    useTrackerPrestigeLevels,
  } from '@/features/settings/dataManagementShared';
  import TarkovDevImportOutcome from '@/features/settings/TarkovDevImportOutcome.vue';
  import TarkovDevModeMultiPreview from '@/features/settings/TarkovDevModeMultiPreview.vue';
  import TarkovDevProfileSource from '@/features/settings/TarkovDevProfileSource.vue';
  import TarkovDevSeasonModifiers from '@/features/settings/TarkovDevSeasonModifiers.vue';
  import TarkovDevSinglePreview from '@/features/settings/TarkovDevSinglePreview.vue';
  import { useMetadataStore, type MetadataStore } from '@/stores/useMetadata';
  import { useTarkovStore } from '@/stores/useTarkov';
  import {
    TRACKING_GAME_MODES,
    getGameModeLabel,
    isGameMode,
    sortSkillsByGameOrder,
    type GameMode,
  } from '@/utils/constants';
  import { logger } from '@/utils/logger';
  import { getImportCooldownRemainingMs } from '@/utils/tarkovDevProfileParser';
  import {
    resolveTarkovDevProfileSource,
    buildTarkovDevProfileUrl,
  } from '@/utils/tarkovDevProfileSource';
  import type { DataManagementSession } from '@/features/settings/useDataManagementSession';
  import type { TarkovDevModeFetchStatus } from '@/features/settings/useTarkovDevImport';
  const TARKOV_DEV_ARENA_MODE = 'arena' as const;
  type TarkovDevRefetchMode = GameMode | typeof TARKOV_DEV_ARENA_MODE;
  type TarkovDevRefetchModeOption = {
    color: 'info' | 'neutral';
    disabled: boolean;
    label: string;
    value: TarkovDevRefetchMode;
  };
  const { locale, t } = useI18n({ useScope: 'global' });
  const formatDate = useImportDateFormatter();
  const runtimeConfig = useRuntimeConfig();
  const { $supabase } = useNuxtApp();
  const props = defineProps<{
    session: DataManagementSession;
    visible: boolean;
  }>();
  const emit = defineEmits<{
    tarkovDevImported: [payload: { mode: GameMode; modes?: GameMode[]; editionResolved: boolean }];
  }>();
  const tarkovStore = useTarkovStore();
  const metadataStore: MetadataStore = useMetadataStore();
  const progressImportBlocked = useProgressImportBlocked();
  const { isAnyImportActive } = useDataManagementLocks(props.session);
  const dataManagementSession = props.session;
  const {
    importState: tarkovDevImportState,
    isImporting: tarkovDevIsImporting,
    previewData: tarkovDevPreview,
    multiPreview: tarkovDevMultiPreview,
    importError: tarkovDevImportError,
    importErrorCode: tarkovDevImportErrorCode,
    importErrorMeta: tarkovDevImportErrorMeta,
    parseProfileUrl: parseTarkovDevProfileUrl,
    parseProfileModes: parseTarkovDevProfileModes,
    refetchPreviewMode: refetchTarkovDevPreviewMode,
    confirmImport: confirmTarkovDevImport,
    confirmMultiImport: confirmTarkovDevMultiImport,
    setError: setTarkovDevImportError,
    prestigeChoices: tarkovDevPrestigeChoices,
    setPrestigeChoice: setTarkovDevPrestigeChoice,
    hasUnresolvedPrestige: hasUnresolvedTarkovDevPrestige,
    seasonModifiers,
    reset: resetTarkovDevImportState,
  } = dataManagementSession.tarkovDev;
  const {
    outcome: modifiersOutcome,
    importing: modifiersImporting,
    replacing: modifiersReplacing,
    otherSeasonSource,
    replacePlannerBuild,
  } = seasonModifiers;
  const isSignedIn = computed(() => Boolean($supabase?.user?.loggedIn && $supabase?.user?.id));
  const trackerPrestigeLevels = useTrackerPrestigeLevels();
  const turnstileContainerRef = ref<HTMLElement | null>(null);
  const {
    enabled: isTurnstileEnabled,
    getToken: getTurnstileToken,
    ready: isTurnstileReady,
    reset: resetTurnstile,
    solved: isTurnstileSolved,
  } = useTurnstileWidget(turnstileContainerRef);
  const tarkovDevProfileUrlInput = ref('');
  const lastTarkovDevSingleUrl = ref<string>();
  const tarkovDevRequestGeneration = ref(0);
  const currentTarkovDevMode = (): GameMode => tarkovStore.getCurrentGameMode();
  const tarkovDevFixedTargetMode = ref<GameMode | null>(null);
  const tarkovDevTargetMode = ref<GameMode>(currentTarkovDevMode());
  const tarkovDevSingleTargetMode = computed(
    () => tarkovDevFixedTargetMode.value ?? tarkovDevTargetMode.value
  );
  const tarkovDevSinglePrestigeUnresolved = computed(() => {
    const data = tarkovDevPreview.value;
    return data
      ? hasUnresolvedTarkovDevPrestige([{ mode: tarkovDevSingleTargetMode.value, data }])
      : false;
  });
  const tarkovDevPreviewRefetching = ref(false);
  const tarkovDevSingleConfirmDisabled = computed(
    () =>
      progressImportBlocked.value ||
      tarkovDevSinglePrestigeUnresolved.value ||
      tarkovDevPreviewRefetching.value
  );
  const tarkovDevPrestigeHintId = useId();
  const tarkovDevConfirmDescribedBy = computed(() =>
    tarkovDevSinglePrestigeUnresolved.value ? tarkovDevPrestigeHintId : undefined
  );
  const tarkovDevUrlModes = ref<GameMode[]>([...TRACKING_GAME_MODES]);
  const tarkovDevRefetchModes = ref<GameMode[]>([currentTarkovDevMode()]);
  const tarkovDevRefreshingMode = ref<GameMode | null>(null);
  const isTarkovDevUrlSubmitDisabled = computed(
    () =>
      isTarkovDevProfileUrlBlank.value ||
      isAnyImportActive.value ||
      !isTurnstileReady.value ||
      !isTurnstileSolved.value
  );
  // The human check is gone once an import succeeds, so the offer could no longer be verified.
  const offersOtherSeasonModifiers = computed(
    () => otherSeasonSource.value !== null && tarkovDevImportState.value !== 'success'
  );
  // Available beside a preview of the other modes, so an open preview must not disable it.
  const modifiersImportDisabled = computed(
    () =>
      tarkovDevIsImporting.value ||
      isTarkovDevProfileUrlLoading.value ||
      tarkovDevRefreshingMode.value !== null ||
      !isTurnstileReady.value ||
      !isTurnstileSolved.value
  );
  function toggleTarkovDevUrlMode(mode: GameMode) {
    if (tarkovDevUrlModes.value.includes(mode)) {
      if (tarkovDevUrlModes.value.length <= 1) return;
      tarkovDevUrlModes.value = tarkovDevUrlModes.value.filter((entry) => entry !== mode);
      return;
    }
    tarkovDevUrlModes.value = TRACKING_GAME_MODES.filter(
      (entry) => entry === mode || tarkovDevUrlModes.value.includes(entry)
    );
  }
  function selectAllTarkovDevUrlModes() {
    tarkovDevUrlModes.value = [...TRACKING_GAME_MODES];
  }
  const isTarkovDevProfileUrlBlank = computed(
    () => tarkovDevProfileUrlInput.value.trim().length === 0
  );
  const isTarkovDevProfileUrlLoading = computed(() => tarkovDevImportState.value === 'loading');
  const tarkovUid = computed(() => tarkovStore.getTarkovUid());
  const isLinked = computed(() => tarkovUid.value !== null);
  const tarkovDevUrlFormRef = ref<{ focusInput?: () => void } | null>(null);
  const tarkovDevTurnstileEngaged = ref(false);
  const tarkovDevLinkedReadyToFetch = ref(false);
  const tarkovDevRefetchModeOptions = computed<TarkovDevRefetchModeOption[]>(() => [
    ...TRACKING_GAME_MODES.map<TarkovDevRefetchModeOption>((mode) => ({
      color: 'info',
      disabled: false,
      label: t(getGameModeLabel(mode)),
      value: mode,
    })),
    {
      color: 'neutral',
      disabled: true,
      label: t('settings.tarkov_dev_import.refetch_mode_arena'),
      value: TARKOV_DEV_ARENA_MODE,
    },
  ]);
  function isTarkovDevProfileMode(mode: unknown): mode is GameMode {
    return isGameMode(mode) && TRACKING_GAME_MODES.includes(mode);
  }
  const isTarkovDevRefetchModeSupported = computed(
    () =>
      tarkovDevRefetchModes.value.length > 0 &&
      tarkovDevRefetchModes.value.every((mode) => isTarkovDevProfileMode(mode))
  );
  const tarkovDevProfileUrl = computed(() => {
    const primary = tarkovDevRefetchModes.value[0];
    if (!isTarkovDevProfileMode(primary)) return undefined;
    return buildTarkovDevProfileUrl(tarkovUid.value, primary);
  });
  const previewLevel = computed(() => {
    if (!tarkovDevPreview.value) return 1;
    const levels = metadataStore.playerLevels;
    if (!levels || levels.length === 0) return 1;
    const xp = tarkovDevPreview.value.totalXP;
    for (let i = levels.length - 1; i >= 0; i--) {
      const level = levels[i];
      if (level && xp >= level.exp) return level.level;
    }
    return 1;
  });
  const tarkovDevSkillDetails = computed(() => {
    if (!tarkovDevPreview.value) return [];
    return sortSkillsByGameOrder(
      Object.entries(tarkovDevPreview.value.skills).map(([id, value]) => ({
        id,
        name: id,
        value,
      }))
    );
  });
  const getEditionLabel = useEditionLabel();
  const editionLabel = computed(() => getEditionLabel(tarkovDevPreview.value?.gameEditionGuess));
  const DAY_MS = 86_400_000;
  const TARKOV_DEV_AGE_WARNING_DAYS = 2;
  const tarkovDevImportCooldownMs = computed(() => {
    const minutes = Number(runtimeConfig.public.tarkovDevImportCooldownMinutes);
    return (Number.isFinite(minutes) && minutes >= 0 ? minutes : 60) * 60_000;
  });
  const cooldownNow = ref(Date.now());
  const tarkovDevErrorMessage = computed(() => {
    const code = tarkovDevImportErrorCode.value;
    if (code) {
      return t(`settings.tarkov_dev_import.errors.${code}`, tarkovDevImportErrorMeta.value ?? {}, {
        default: t('settings.tarkov_dev_import.errors.unexpected_profile_flow'),
      });
    }
    return tarkovDevImportError.value ?? '';
  });
  const tarkovDevPreviewUpdatedAgeDays = computed(() => {
    const updatedAt = tarkovDevPreview.value?.updatedAt;
    if (!updatedAt) return null;
    return Math.max(0, Math.floor((cooldownNow.value - updatedAt) / DAY_MS));
  });
  const tarkovDevPreviewUpdatedTooltip = computed(() => {
    const updatedAt = tarkovDevPreview.value?.updatedAt;
    return updatedAt ? formatDate(updatedAt) : null;
  });
  const tarkovDevPreviewUpdatedIso = computed(() => {
    const updatedAt = tarkovDevPreview.value?.updatedAt;
    return updatedAt ? new Date(updatedAt).toISOString() : undefined;
  });
  const tarkovDevPreviewUpdatedLabel = computed(() => {
    const updatedAt = tarkovDevPreview.value?.updatedAt;
    if (!updatedAt) return t('settings.tarkov_dev_import.last_refreshed_unknown');
    return formatRelativeTime(updatedAt, cooldownNow.value);
  });
  const isTarkovDevPreviewDataAging = computed(
    () => (tarkovDevPreviewUpdatedAgeDays.value ?? 0) >= TARKOV_DEV_AGE_WARNING_DAYS
  );
  let cooldownTimer: ReturnType<typeof setInterval> | null = null;
  onMounted(() => {
    cooldownTimer = setInterval(() => {
      cooldownNow.value = Date.now();
    }, 30_000);
  });
  onUnmounted(() => {
    if (cooldownTimer) clearInterval(cooldownTimer);
  });
  watch(tarkovDevImportState, (state) => {
    if (state === 'preview' || state === 'success') cooldownNow.value = Date.now();
  });
  const tarkovDevRefetchCooldownMinutes = computed(() => {
    const uid = tarkovUid.value;
    if (uid === null || tarkovDevRefetchModes.value.length === 0) return 0;
    const remainingPerMode = tarkovDevRefetchModes.value.map((mode) =>
      getImportCooldownRemainingMs(uid, mode, tarkovDevImportCooldownMs.value, cooldownNow.value)
    );
    if (remainingPerMode.some((ms) => ms <= 0)) return 0;
    const minRemaining = Math.min(...remainingPerMode);
    return Math.ceil(minRemaining / 60_000);
  });
  const tarkovDevFixedTargetModeLabel = computed(() => {
    const mode = tarkovDevFixedTargetMode.value;
    return mode ? t(getGameModeLabel(mode)) : t('common.pvp');
  });
  const tarkovDevImportTargetNotice = computed(() =>
    t('settings.tarkov_dev_import.import_target_notice', {
      mode: tarkovDevFixedTargetModeLabel.value,
    })
  );
  function updateTarkovDevImportTarget(
    sourceMode: GameMode | null | undefined,
    fallbackMode?: GameMode
  ) {
    const targetMode = isTarkovDevProfileMode(sourceMode) ? sourceMode : (fallbackMode ?? null);
    tarkovDevFixedTargetMode.value = targetMode;
    if (!targetMode) return;
    tarkovDevTargetMode.value = targetMode;
  }
  function selectTarkovDevRefetchMode(mode: TarkovDevRefetchMode) {
    if (!isTarkovDevProfileMode(mode)) return;
    tarkovDevRefetchModes.value = [mode];
    tarkovDevTargetMode.value = mode;
    tarkovDevLinkedReadyToFetch.value = false;
  }
  function toggleTarkovDevRefetchMode(mode: TarkovDevRefetchMode) {
    if (!isTarkovDevProfileMode(mode)) return;
    if (tarkovDevRefetchModes.value.includes(mode)) {
      if (tarkovDevRefetchModes.value.length <= 1) return;
      tarkovDevRefetchModes.value = tarkovDevRefetchModes.value.filter((entry) => entry !== mode);
    } else {
      tarkovDevRefetchModes.value = TRACKING_GAME_MODES.filter(
        (entry) => entry === mode || tarkovDevRefetchModes.value.includes(entry)
      );
    }
    tarkovDevTargetMode.value = tarkovDevRefetchModes.value[0] ?? currentTarkovDevMode();
    tarkovDevLinkedReadyToFetch.value = false;
  }
  function selectAllTarkovDevRefetchModes() {
    tarkovDevRefetchModes.value = [...TRACKING_GAME_MODES];
    tarkovDevTargetMode.value = tarkovDevRefetchModes.value[0] ?? currentTarkovDevMode();
    tarkovDevLinkedReadyToFetch.value = false;
  }
  function handleTarkovDevLookupOpened() {
    tarkovDevTurnstileEngaged.value = true;
    void nextTick(() => tarkovDevUrlFormRef.value?.focusInput?.());
  }
  function beginLinkedRefresh() {
    tarkovDevLinkedReadyToFetch.value = true;
    tarkovDevTurnstileEngaged.value = true;
  }
  function cancelLinkedRefresh() {
    tarkovDevLinkedReadyToFetch.value = false;
  }
  const isTarkovDevStaleError = computed(
    () =>
      tarkovDevImportState.value === 'error' && tarkovDevImportErrorCode.value === 'profile_stale'
  );
  const tarkovDevStaleRecoveryUrl = computed(
    () =>
      lastTarkovDevSingleUrl.value ??
      (isLinked.value
        ? tarkovDevProfileUrl.value
        : tarkovDevProfileUrlInput.value.trim() || undefined)
  );
  const isTarkovDevRefetchDisabled = computed(
    () =>
      isAnyImportActive.value ||
      !isTurnstileReady.value ||
      !isTurnstileSolved.value ||
      !isTarkovDevRefetchModeSupported.value ||
      tarkovDevRefetchCooldownMinutes.value > 0
  );
  /** Whether a mode that cannot be imported offers a recheck, which needs the Turnstile challenge. */
  const RECHECK_NEEDS_TURNSTILE: Record<
    Exclude<TarkovDevModeFetchStatus['status'], 'ok'>,
    boolean
  > = {
    cooldown: false,
    error: true,
    not_found: true,
    other_season: true,
    stale: true,
  };
  const isPreviewDataAging = (updatedAt: number | null): boolean =>
    updatedAt !== null &&
    Math.floor((cooldownNow.value - updatedAt) / DAY_MS) >= TARKOV_DEV_AGE_WARNING_DAYS;
  const doesModeEntryNeedTurnstile = (entry: TarkovDevModeFetchStatus | undefined): boolean => {
    if (!entry) return false;
    if (entry.status === 'ok') return isPreviewDataAging(entry.data.updatedAt);
    return RECHECK_NEEDS_TURNSTILE[entry.status];
  };
  const doesMultiPreviewNeedTurnstile = computed(() => {
    const preview = tarkovDevMultiPreview.value;
    if (!preview) return false;
    return preview.requestedModes.some((mode) => doesModeEntryNeedTurnstile(preview.modes[mode]));
  });
  const isTurnstileNeededForForm = computed(
    () =>
      tarkovDevTurnstileEngaged.value ||
      !isTarkovDevProfileUrlBlank.value ||
      tarkovDevLinkedReadyToFetch.value ||
      tarkovDevImportState.value === 'error'
  );
  const showTurnstileWidget = computed(() => {
    if (!isTurnstileEnabled || tarkovDevImportState.value === 'success') return false;
    if (isTarkovDevImportPreviewActive.value) {
      return tarkovDevMultiPreview.value
        ? doesMultiPreviewNeedTurnstile.value
        : isTarkovDevPreviewDataAging.value;
    }
    return isTurnstileNeededForForm.value;
  });
  type TurnstileVerification = { status: 'failed' } | { status: 'ok'; token: string | null };
  function turnstileVerificationPending(): boolean {
    return isTurnstileEnabled && !isTurnstileSolved.value;
  }
  function turnstileTokenMissing(token: string | null): boolean {
    return isTurnstileEnabled && token === null;
  }
  async function verifyTurnstileToken(): Promise<TurnstileVerification> {
    if (turnstileVerificationPending()) return { status: 'failed' };
    const token = await getTurnstileToken();
    if (turnstileTokenMissing(token)) return { status: 'failed' };
    return { status: 'ok', token };
  }
  async function fetchTarkovDevProfile(profileUrl: string, fresh = false, allowStale = false) {
    const requestGeneration = ++tarkovDevRequestGeneration.value;
    lastTarkovDevSingleUrl.value = profileUrl;
    try {
      const verification = await verifyTurnstileToken();
      if (verification.status === 'failed') {
        setTarkovDevImportError(
          t('settings.tarkov_dev_import.errors.verification_failed'),
          'verification_failed'
        );
        return null;
      }
      if (requestGeneration !== tarkovDevRequestGeneration.value) return null;
      return await parseTarkovDevProfileUrl(profileUrl, {
        fresh,
        ...(allowStale ? { allowStale: true } : {}),
        turnstileToken: verification.token,
      });
    } finally {
      resetTurnstile();
    }
  }
  async function fetchTarkovDevModes(
    profileUrl: string,
    modes: GameMode[],
    fresh = false,
    allowStale = false
  ) {
    const requestGeneration = ++tarkovDevRequestGeneration.value;
    lastTarkovDevSingleUrl.value = undefined;
    try {
      const verification = await verifyTurnstileToken();
      if (verification.status === 'failed') {
        setTarkovDevImportError(
          t('settings.tarkov_dev_import.errors.verification_failed'),
          'verification_failed'
        );
        return null;
      }
      if (requestGeneration !== tarkovDevRequestGeneration.value) return null;
      return await parseTarkovDevProfileModes(profileUrl, modes, {
        fresh,
        ...(allowStale ? { allowStale: true } : {}),
        turnstileToken: verification.token,
      });
    } finally {
      resetTurnstile();
    }
  }
  function resolveSingleSubmittedProfileUrl(rawInput: string, selectedMode: GameMode): string {
    const parsed = resolveTarkovDevProfileSource(rawInput);
    if (!parsed.ok || parsed.data.mode === selectedMode) return rawInput;
    return buildTarkovDevProfileUrl(parsed.data.tarkovUid, selectedMode) ?? rawInput;
  }
  async function handleTarkovDevProfileUrlSubmit() {
    if (!tarkovDevUrlModes.value.every(isTarkovDevProfileMode)) return;
    try {
      if (tarkovDevUrlModes.value.length > 1) {
        const preview = await fetchTarkovDevModes(
          tarkovDevProfileUrlInput.value,
          tarkovDevUrlModes.value
        );
        const firstReady = preview?.requestedModes.find(
          (mode) => preview.modes[mode]?.status === 'ok'
        );
        updateTarkovDevImportTarget(firstReady);
        return;
      }
      const selectedMode = tarkovDevUrlModes.value[0];
      const targetUrl = selectedMode
        ? resolveSingleSubmittedProfileUrl(tarkovDevProfileUrlInput.value, selectedMode)
        : tarkovDevProfileUrlInput.value;
      const source = await fetchTarkovDevProfile(targetUrl);
      updateTarkovDevImportTarget(source?.mode);
    } catch (err) {
      handleTarkovDevUnexpectedError('profile_url_submit', err);
    }
  }
  async function handleTarkovDevRefetch() {
    try {
      const modes = tarkovDevRefetchModes.value;
      if (modes.length === 0) return;
      const linkedProfileUrl = tarkovDevProfileUrl.value;
      if (!linkedProfileUrl) return;
      if (modes.length > 1) {
        const preview = await fetchTarkovDevModes(linkedProfileUrl, modes, true);
        const firstReady = preview?.requestedModes.find(
          (mode) => preview.modes[mode]?.status === 'ok'
        );
        updateTarkovDevImportTarget(firstReady, firstReady ? undefined : modes[0]);
        return;
      }
      const refetchMode = modes[0]!;
      const source = await fetchTarkovDevProfile(linkedProfileUrl, true);
      updateTarkovDevImportTarget(source?.mode, source ? refetchMode : undefined);
    } catch (err) {
      handleTarkovDevUnexpectedError('profile_refetch', err);
    }
  }
  async function handleTarkovDevPreviewModeAction(mode: GameMode, allowStale: boolean) {
    if (tarkovDevRefreshingMode.value !== null || tarkovDevIsImporting.value) return;
    tarkovDevRefreshingMode.value = mode;
    try {
      const verification = await verifyTurnstileToken();
      if (verification.status === 'failed') {
        setTarkovDevImportError(
          t('settings.tarkov_dev_import.errors.verification_failed'),
          'verification_failed'
        );
        return;
      }
      await refetchTarkovDevPreviewMode(mode, {
        fresh: !allowStale,
        allowStale,
        turnstileToken: verification.token,
      });
    } catch (err) {
      handleTarkovDevUnexpectedError('profile_preview_mode_refetch', err);
    } finally {
      tarkovDevRefreshingMode.value = null;
      resetTurnstile();
    }
  }
  async function handleTarkovDevPreviewRefetch() {
    // A refetch resets the preview and would orphan an import that is still saving. The lock
    // also keeps Confirm disabled while Turnstile verification runs before that reset.
    if (tarkovDevIsImporting.value || tarkovDevPreviewRefetching.value) return;
    tarkovDevPreviewRefetching.value = true;
    try {
      const profileUrl = tarkovDevStaleRecoveryUrl.value;
      if (!profileUrl) return;
      const source = await fetchTarkovDevProfile(profileUrl, true);
      updateTarkovDevImportTarget(source?.mode);
    } catch (err) {
      handleTarkovDevUnexpectedError('profile_preview_refetch', err);
    } finally {
      tarkovDevPreviewRefetching.value = false;
    }
  }
  async function handleTarkovDevStaleRetry() {
    const profileUrl = tarkovDevStaleRecoveryUrl.value;
    if (!profileUrl) return;
    try {
      const source = await fetchTarkovDevProfile(profileUrl, true);
      updateTarkovDevImportTarget(source?.mode);
    } catch (err) {
      handleTarkovDevUnexpectedError('profile_stale_retry', err);
    }
  }
  async function handleTarkovDevAllowStale() {
    const profileUrl = tarkovDevStaleRecoveryUrl.value;
    if (!profileUrl) return;
    try {
      const source = await fetchTarkovDevProfile(profileUrl, false, true);
      updateTarkovDevImportTarget(source?.mode);
    } catch (err) {
      handleTarkovDevUnexpectedError('profile_allow_stale', err);
    }
  }
  async function handleOtherSeasonModifiers() {
    if (modifiersImporting.value) return;
    const requestGeneration = tarkovDevRequestGeneration.value;
    try {
      const verification = await verifyTurnstileToken();
      if (requestGeneration !== tarkovDevRequestGeneration.value) return;
      if (verification.status === 'failed') {
        seasonModifiers.fail('Human verification failed');
        return;
      }
      await seasonModifiers.importOtherSeason(verification.token);
    } catch (error) {
      seasonModifiers.fail(error);
    } finally {
      resetTurnstile();
    }
  }
  function handleTarkovDevUnexpectedError(action: string, err: unknown) {
    tarkovDevFixedTargetMode.value = null;
    setTarkovDevImportError(t('settings.tarkov_dev_import.errors.unexpected_profile_flow'));
    logger.error('DataManagementCard: Tarkov.dev profile flow failed', {
      action,
      error: err,
      feature: 'settings.data_management',
    });
  }
  function handleTarkovDevUnlink() {
    tarkovDevFixedTargetMode.value = null;
    tarkovDevLinkedReadyToFetch.value = false;
    tarkovDevTurnstileEngaged.value = false;
    tarkovDevRefetchModes.value = [currentTarkovDevMode()];
    tarkovStore.setTarkovUid(null);
  }
  async function handleTarkovDevConfirm() {
    if (tarkovDevPreviewRefetching.value) return;
    const targetMode = tarkovDevFixedTargetMode.value ?? tarkovDevTargetMode.value;
    const editionResolved =
      tarkovDevPreview.value?.gameEditionGuess !== null &&
      tarkovDevPreview.value?.gameEditionGuess !== undefined;
    await confirmTarkovDevImport(targetMode);
    if (tarkovDevImportState.value === 'success') {
      tarkovDevLinkedReadyToFetch.value = false;
      tarkovDevTurnstileEngaged.value = false;
      emit('tarkovDevImported', { mode: targetMode, modes: [targetMode], editionResolved });
    }
  }
  async function handleTarkovDevMultiConfirm(selectedModes: GameMode[]) {
    const preview = tarkovDevMultiPreview.value;
    if (!preview || selectedModes.length === 0) return;
    const importedModes = await confirmTarkovDevMultiImport(selectedModes);
    if (importedModes.length === 0) return;
    const editionResolved = importedModes.some((mode) => {
      const entry = preview.modes[mode];
      return entry?.status === 'ok' && entry.data.gameEditionGuess !== null;
    });
    if (tarkovDevImportState.value === 'success') {
      tarkovDevLinkedReadyToFetch.value = false;
      tarkovDevTurnstileEngaged.value = false;
    }
    emit('tarkovDevImported', { mode: importedModes[0]!, modes: importedModes, editionResolved });
  }
  function resetTarkovDevImport() {
    tarkovDevRequestGeneration.value += 1;
    lastTarkovDevSingleUrl.value = undefined;
    tarkovDevFixedTargetMode.value = null;
    tarkovDevLinkedReadyToFetch.value = false;
    tarkovDevTurnstileEngaged.value = false;
    tarkovDevRefreshingMode.value = null;
    resetTurnstile();
    resetTarkovDevImportState();
  }
  const isTarkovDevImportPreviewActive = computed(() => tarkovDevImportState.value === 'preview');
  function formatRelativeTime(ts: number, now: number): string {
    const diffSeconds = Math.max(0, Math.floor((now - ts) / 1000));
    const rtf = new Intl.RelativeTimeFormat(locale?.value || undefined, {
      numeric: 'auto',
      style: 'long',
    });
    if (diffSeconds < 60) return rtf.format(0, 'second');
    const diffMinutes = Math.floor(diffSeconds / 60);
    if (diffMinutes < 60) return rtf.format(-diffMinutes, 'minute');
    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) return rtf.format(-diffHours, 'hour');
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 30) return rtf.format(-diffDays, 'day');
    const diffMonths = Math.floor(diffDays / 30);
    if (diffDays < 365) return rtf.format(-diffMonths, 'month');
    return rtf.format(-Math.floor(diffDays / 365), 'year');
  }
</script>
