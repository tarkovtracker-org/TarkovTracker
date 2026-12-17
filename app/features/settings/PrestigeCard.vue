<template>
  <div id="settings-prestige" class="scroll-mt-16">
    <GenericCard
      icon="mdi-trophy-outline"
      icon-color="warning"
      highlight-color="warning"
      :fill-height="false"
      :title="$t('common.prestige')"
      title-classes="text-lg font-semibold"
    >
      <template #content>
        <div v-if="!isPrestigeMode" class="space-y-4 px-4 py-4">
          <UAlert
            icon="i-mdi-sword-cross"
            color="info"
            variant="soft"
            :title="
              $t('settings.prestige.persistent_mode_unsupported_title', 'Prestige Unavailable')
            "
            :description="
              $t(
                'settings.prestige.seasonal_mode_unsupported',
                'Prestige is unavailable in Seasonal PvP.'
              )
            "
          />
        </div>
        <div v-else class="space-y-6 px-4 py-4">
          <UAlert
            icon="i-mdi-information"
            color="info"
            variant="soft"
            data-testid="prestige-guidance"
            :title="$t('settings.prestige.guidance_title')"
            :description="$t('settings.prestige.guidance_description')"
          />
          <section class="space-y-3">
            <div class="space-y-1">
              <p :id="currentPrestigeHeadingId" class="text-surface-100 text-sm font-semibold">
                {{ $t('settings.prestige.current_level') }}
              </p>
              <p class="text-surface-400 text-xs">
                {{ $t('settings.prestige.set_current_hint') }}
              </p>
            </div>
            <div class="flex flex-col gap-3 md:flex-row md:items-end">
              <div class="w-full max-w-xs">
                <SelectMenuFixed
                  :id="currentPrestigeInputId"
                  v-model="selectedPrestigeLevel"
                  :items="prestigeOptions"
                  value-key="value"
                  :aria-labelledby="currentPrestigeHeadingId"
                >
                  <template #leading>
                    <UIcon name="i-mdi-trophy" class="text-warning-400 h-4 w-4" />
                  </template>
                </SelectMenuFixed>
              </div>
              <UButton
                color="warning"
                variant="soft"
                icon="i-mdi-check"
                class="min-w-40 justify-center"
                :loading="syncingCurrentPrestige"
                :disabled="!hasSelectedPrestigeChange"
                @click="syncCurrentPrestige"
              >
                {{ $t('settings.prestige.set_current') }}
              </UButton>
            </div>
            <UAlert
              v-if="isLoweringPrestige"
              color="warning"
              variant="soft"
              icon="i-mdi-alert"
              :title="
                $t('settings.prestige.lowering_warning', {
                  current: getPrestigeLabel(currentPrestigeLevel),
                  next: getPrestigeLabel(selectedPrestigeLevel),
                })
              "
            />
            <PrestigeStartTimeField
              :mode="currentMode"
              :prestige-level="currentPrestigeLevel"
              :started-at="currentPrestigeStartedAt"
              :disabled="prestigeActionPending"
            />
          </section>
          <div class="h-px bg-white/6" />
          <PrestigeRequirementsSection
            :archive-button-label="archiveButtonLabel"
            :archive-disabled-description="archiveDisabledDescription"
            :can-archive="canArchiveRun"
            :counts="requirementSummary"
            :mode-label="currentModeLabel"
            :next-level="nextPrestigeLevel"
            :rows="requirementRows"
            @archive="showArchiveDialog = true"
          />
          <div class="h-px bg-white/6" />
          <PrestigeHistorySection
            v-model:selected-run-id="selectedPrestigeRunId"
            :can-delete="selectedPrestigeRun !== null"
            :comparison-params="comparisonParams"
            :comparison-rows="comparisonRows"
            :deleting="deletingPrestigeRun"
            :empty-description="prestigeHistoryEmptyDescription"
            :error="historyError"
            :loading="historyLoading"
            :mode-label="currentModeLabel"
            :run-options="prestigeRunOptions"
            :summary-rows="selectedRunSummaryRows"
            @delete="showDeleteHistoryDialog = true"
          />
        </div>
      </template>
    </GenericCard>
  </div>
  <UModal
    v-model:open="showArchiveDialog"
    @update:open="
      (open) => {
        if (!open) archiveConfirmText = '';
      }
    "
  >
    <template #header>
      <div class="flex items-center gap-2">
        <UIcon name="i-mdi-trophy" class="text-warning-400 h-5 w-5" />
        <h3 class="text-lg font-semibold">
          {{
            $t(
              'settings.prestige.archive_dialog_title_mode',
              { mode: currentModeLabel },
              'Archive Current {mode} Run'
            )
          }}
        </h3>
      </div>
    </template>
    <template #body>
      <div class="space-y-4">
        <UAlert
          icon="i-mdi-alert"
          color="warning"
          variant="subtle"
          :title="
            $t(
              'settings.data_management.prestige_mode_warning',
              { mode: currentModeLabel },
              'Your current {mode} run will be archived, then its progression will reset for the next prestige level. Other modes are not affected.'
            )
          "
        />
        <UAlert
          v-if="requirementSummary.unmetTrackedCount > 0"
          icon="i-mdi-alert-circle"
          color="warning"
          variant="soft"
          :title="
            $t('settings.prestige.archive_soft_gate_unmet', {
              count: requirementSummary.unmetTrackedCount,
            })
          "
        />
        <UAlert
          v-if="requirementSummary.manualCount > 0"
          icon="i-mdi-information"
          color="info"
          variant="soft"
          :title="
            $t('settings.prestige.archive_soft_gate_manual', {
              count: requirementSummary.manualCount,
            })
          "
        />
        <p class="text-surface-200 text-sm">
          {{ $t('settings.prestige.archive_sync_hint') }}
        </p>
        <PrestigeArchiveStartField
          v-model="archiveStartedAt"
          :archived-run-started-at="currentPrestigeStartedAt"
          :disabled="archivingPrestige"
        />
        <div class="space-y-2">
          <p class="text-surface-100 text-sm font-medium">
            <i18n-t keypath="settings.prestige.confirm_instruction" tag="span">
              <template #word>
                <strong class="text-warning-300">
                  {{ $t('settings.prestige.confirm_word') }}
                </strong>
              </template>
            </i18n-t>
          </p>
          <UInput
            v-model="archiveConfirmText"
            data-testid="prestige-archive-confirm"
            :placeholder="$t('settings.prestige.confirm_word')"
            class="font-mono"
          />
        </div>
      </div>
    </template>
    <template #footer="{ close }">
      <div class="flex w-full items-center gap-3">
        <UButton
          color="neutral"
          variant="soft"
          class="min-w-26 justify-center text-center"
          @click="close"
        >
          {{ $t('common.cancel') }}
        </UButton>
        <UButton
          color="warning"
          variant="solid"
          class="ml-auto min-w-40 justify-center text-center"
          :loading="archivingPrestige"
          :disabled="!archiveReady"
          @click="archivePrestigeRun"
        >
          {{ archiveButtonLabel }}
        </UButton>
      </div>
    </template>
  </UModal>
  <UModal v-model:open="showDeleteHistoryDialog">
    <template #header>
      <div class="flex items-center gap-2">
        <UIcon name="i-mdi-delete-outline" class="text-error-400 h-5 w-5" />
        <h3 class="text-lg font-semibold">
          {{ $t('common.delete_archived_run') }}
        </h3>
      </div>
    </template>
    <template #body>
      <div class="space-y-4">
        <UAlert
          icon="i-mdi-information"
          color="warning"
          variant="soft"
          :title="$t('settings.prestige.delete_history_warning', { mode: currentModeLabel })"
        />
        <div v-if="selectedPrestigeRun" class="bg-surface-900 border-line rounded-md border p-3">
          <p class="text-surface-300 text-xs font-semibold uppercase">
            {{ $t('settings.prestige.delete_history_selected_label') }}
          </p>
          <p class="text-surface-100 mt-1 text-sm font-semibold">
            {{ selectedPrestigeRunOptionLabel }}
          </p>
        </div>
      </div>
    </template>
    <template #footer="{ close }">
      <div class="flex w-full items-center gap-3">
        <UButton
          color="neutral"
          variant="soft"
          class="min-w-26 justify-center text-center"
          @click="close"
        >
          {{ $t('common.cancel') }}
        </UButton>
        <UButton
          color="error"
          variant="solid"
          class="ml-auto min-w-44 justify-center text-center"
          :loading="deletingPrestigeRun"
          :disabled="!selectedPrestigeRun"
          @click="deleteSelectedPrestigeRun"
        >
          {{ $t('common.delete_archived_run') }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
<script setup lang="ts">
  import { useNow } from '@vueuse/core';
  import GenericCard from '@/components/ui/GenericCard.vue';
  import PrestigeArchiveStartField from '@/features/settings/PrestigeArchiveStartField.vue';
  import {
    buildPrestigeRunOption,
    buildRunComparisonRows,
    buildRunSummaryRows,
    findPreviousPrestigeRun,
    findPrestigeRunIndex,
    getPrestigeHistoryUserId,
    getRunComparisonParams,
    getSignedInUserId,
    hasPrestigeHistorySessionChanged,
    resolveSelectedRunId,
    selectPrestigeRun,
    type PrestigeHistorySession,
  } from '@/features/settings/prestigeCardView';
  import PrestigeHistorySection from '@/features/settings/PrestigeHistorySection.vue';
  import PrestigeRequirementsSection from '@/features/settings/PrestigeRequirementsSection.vue';
  import PrestigeStartTimeField from '@/features/settings/PrestigeStartTimeField.vue';
  import {
    buildPrestigeRequirementRows,
    getNextPrestigeLevel,
    readPrestigeStartedAt,
    summarizePrestigeRequirementRows,
  } from '@/stores/tarkov/prestige';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { type PrestigeRunRecord, useTarkovStore } from '@/stores/useTarkov';
  import { GAME_MODES, getGameModeLabel, type GameMode } from '@/utils/constants';
  import { logger } from '@/utils/logger';
  import { storyCatalogForMode } from '@/utils/storyline/objectives';
  /** A history load in flight, tied to the account it was started for. */
  type HistoryRequest = { id: number; userId: string };
  const INITIAL_HISTORY_SESSION: PrestigeHistorySession = [false, null, GAME_MODES.PVE];
  const currentPrestigeInputId = 'settings-prestige-input';
  const currentPrestigeHeadingId = 'settings-prestige-current-level-heading';
  const { locale, t } = useI18n({ useScope: 'global' });
  const toast = useToast();
  const { $supabase } = useNuxtApp();
  const metadataStore = useMetadataStore();
  const tarkovStore = useTarkovStore();
  const syncingCurrentPrestige = ref(false);
  const archivingPrestige = ref(false);
  const prestigeActionPending = computed(
    () => syncingCurrentPrestige.value || archivingPrestige.value
  );
  const deletingPrestigeRun = ref(false);
  const historyLoading = ref(false);
  const historyError = ref('');
  const prestigeRuns = ref<PrestigeRunRecord[]>([]);
  const selectedPrestigeRunId = ref<string | null>(null);
  const selectedPrestigeLevel = ref(0);
  const showArchiveDialog = ref(false);
  const showDeleteHistoryDialog = ref(false);
  const archiveConfirmText = ref('');
  /** When the player prestiged in game: undefined keeps "now", null blocks an unusable entry. */
  const archiveStartedAt = ref<number | null | undefined>(undefined);
  const isLoggedIn = computed(() => Boolean($supabase?.user?.loggedIn && $supabase?.user?.id));
  const currentMode = computed(() => tarkovStore.currentGameMode);
  const isPrestigeMode = computed(() => currentMode.value !== GAME_MODES.SEASONAL);
  const currentModeLabel = computed(() => t(getGameModeLabel(currentMode.value)));
  const currentModeProgress = computed(() => tarkovStore.getCurrentProgressData());
  const currentPrestigeLevel = computed(() => currentModeProgress.value.prestigeLevel ?? 0);
  // A ticking clock lets a start time that read as future (clock skew) appear once it is past.
  const now = useNow({ interval: 60_000 });
  const currentPrestigeStartedAt = computed(() =>
    readPrestigeStartedAt(currentModeProgress.value, now.value.getTime())
  );
  const currentEdition = computed(() =>
    metadataStore.getEditionByValue(tarkovStore.getGameEdition())
  );
  const nextPrestigeLevel = computed(() => getNextPrestigeLevel(currentPrestigeLevel.value));
  watch(
    currentPrestigeLevel,
    (value) => {
      selectedPrestigeLevel.value = value;
    },
    { immediate: true }
  );
  const prestigeOptions = computed(() =>
    Array.from({ length: 7 }, (_, index) => ({
      label: getPrestigeLabel(index),
      value: index,
    }))
  );
  const hasSelectedPrestigeChange = computed(
    () => selectedPrestigeLevel.value !== currentPrestigeLevel.value
  );
  const isLoweringPrestige = computed(
    () => selectedPrestigeLevel.value < currentPrestigeLevel.value
  );
  const requirementRows = computed(() =>
    buildPrestigeRequirementRows({
      currentPrestigeLevel: currentPrestigeLevel.value,
      edition: currentEdition.value,
      hideoutStations: metadataStore.hideoutStations,
      prestigeLevels: metadataStore.prestigeLevels,
      modeProgress: currentModeProgress.value,
      storyChapters: [
        ...storyCatalogForMode(
          metadataStore.storyChapters,
          metadataStore.storyChaptersGameMode,
          currentMode.value
        ),
      ],
      tasks: metadataStore.tasks,
    })
  );
  const requirementSummary = computed(() =>
    summarizePrestigeRequirementRows(requirementRows.value)
  );
  const canArchiveRun = computed(() => isLoggedIn.value && nextPrestigeLevel.value !== null);
  const archiveReady = computed(
    () =>
      canArchiveRun.value &&
      archiveConfirmText.value === t('settings.prestige.confirm_word') &&
      archiveStartedAt.value !== null
  );
  const archiveDisabledDescription = computed(() => {
    if (!isLoggedIn.value) {
      return t('settings.prestige.login_required', { mode: currentModeLabel.value });
    }
    if (nextPrestigeLevel.value === null) {
      return t('settings.prestige.max_reached');
    }
    return '';
  });
  const archiveButtonLabel = computed(() => {
    if (nextPrestigeLevel.value === null) {
      return t('settings.prestige.archive_cta_disabled');
    }
    return t('settings.prestige.archive_cta', { level: nextPrestigeLevel.value });
  });
  const historyDateFormatter = computed(
    () =>
      new Intl.DateTimeFormat(locale.value || undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
  );
  const prestigeHistoryEmptyDescription = computed(() => {
    if (!isLoggedIn.value) {
      return t('settings.prestige.login_required', { mode: currentModeLabel.value });
    }
    return t('settings.data_management.prestige_history_empty');
  });
  const prestigeRunOptions = computed(() =>
    prestigeRuns.value.map((run) => buildPrestigeRunOption(run, historyDateFormatter.value, t))
  );
  const selectedPrestigeRun = computed(() =>
    selectPrestigeRun(prestigeRuns.value, selectedPrestigeRunId.value)
  );
  const selectedPrestigeRunOptionLabel = computed(() =>
    selectedPrestigeRun.value
      ? buildPrestigeRunOption(selectedPrestigeRun.value, historyDateFormatter.value, t).label
      : ''
  );
  const selectedPrestigeRunIndex = computed(() =>
    findPrestigeRunIndex(prestigeRuns.value, selectedPrestigeRun.value)
  );
  const previousPrestigeRun = computed(() =>
    findPreviousPrestigeRun(prestigeRuns.value, selectedPrestigeRunIndex.value)
  );
  const selectedRunSummaryRows = computed(() =>
    selectedPrestigeRun.value ? buildRunSummaryRows(selectedPrestigeRun.value.summary, t) : []
  );
  const comparisonRows = computed(() => {
    const selected = selectedPrestigeRun.value;
    const previous = previousPrestigeRun.value;
    return selected && previous
      ? buildRunComparisonRows(selected.summary, previous.summary, t)
      : [];
  });
  const comparisonParams = computed(() =>
    getRunComparisonParams(selectedPrestigeRun.value, previousPrestigeRun.value)
  );
  const getPrestigeLabel = (level: number): string => {
    return level === 0 ? t('prestige.no_prestige') : t('prestige.prestige_n', { n: level });
  };
  let prestigeHistoryRequestId = 0;
  const clearPrestigeHistory = () => {
    historyError.value = '';
    historyLoading.value = false;
    prestigeRuns.value = [];
    selectedPrestigeRunId.value = null;
  };
  /** Only the latest request may update the card, and only while its account is signed in. */
  const isCurrentHistoryRequest = (request: HistoryRequest): boolean =>
    request.id === prestigeHistoryRequestId &&
    getSignedInUserId($supabase?.user) === request.userId;
  const beginHistoryRequest = (userId: string): HistoryRequest => {
    const request = { id: ++prestigeHistoryRequestId, userId };
    historyError.value = '';
    historyLoading.value = true;
    return request;
  };
  const showHistoryRuns = (request: HistoryRequest, runs: PrestigeRunRecord[]) => {
    if (!isCurrentHistoryRequest(request)) return;
    prestigeRuns.value = runs;
    selectedPrestigeRunId.value = resolveSelectedRunId(runs, selectedPrestigeRunId.value);
  };
  const showHistoryLoadError = (request: HistoryRequest, error: unknown) => {
    if (!isCurrentHistoryRequest(request)) return;
    logger.error('[PrestigeCard] Failed to load prestige history:', error);
    historyError.value = t('settings.data_management.prestige_history_load_error');
  };
  const endHistoryRequest = (request: HistoryRequest) => {
    if (request.id === prestigeHistoryRequestId) historyLoading.value = false;
  };
  const loadPrestigeHistory = async () => {
    const userId = getPrestigeHistoryUserId(isPrestigeMode.value, $supabase?.user);
    if (!userId) {
      clearPrestigeHistory();
      return;
    }
    const request = beginHistoryRequest(userId);
    try {
      showHistoryRuns(request, await tarkovStore.fetchPrestigeRuns(currentMode.value, 20));
    } catch (error) {
      showHistoryLoadError(request, error);
    } finally {
      endHistoryRequest(request);
    }
  };
  const syncCurrentPrestige = async () => {
    if (!isPrestigeMode.value || !hasSelectedPrestigeChange.value) {
      return;
    }
    syncingCurrentPrestige.value = true;
    try {
      const targetPrestigeLevel = selectedPrestigeLevel.value;
      await tarkovStore.syncPrestigeLevel(currentMode.value, targetPrestigeLevel);
      toast.add({
        title: t('settings.prestige.sync_success_title'),
        description: t('settings.prestige.sync_success_description', {
          level: getPrestigeLabel(targetPrestigeLevel),
        }),
        color: 'success',
      });
    } catch (error) {
      logger.error('[PrestigeCard] Failed to sync prestige level:', error);
      toast.add({
        title: t('settings.prestige.sync_error_title', 'Prestige Update Failed'),
        description: t('settings.prestige.sync_error_description'),
        color: 'error',
      });
    } finally {
      syncingCurrentPrestige.value = false;
    }
  };
  const deleteSelectedPrestigeRun = async () => {
    if (!isPrestigeMode.value) {
      return;
    }
    const run = selectedPrestigeRun.value;
    if (!run) {
      return;
    }
    deletingPrestigeRun.value = true;
    try {
      await tarkovStore.deletePrestigeRun(run.id, run.mode);
      const removedIndex = selectedPrestigeRunIndex.value;
      const nextRuns = prestigeRuns.value.filter((entry) => entry.id !== run.id);
      prestigeRuns.value = nextRuns;
      if (nextRuns.length === 0) {
        selectedPrestigeRunId.value = null;
      } else {
        selectedPrestigeRunId.value = nextRuns[Math.min(removedIndex, nextRuns.length - 1)]!.id;
      }
      showDeleteHistoryDialog.value = false;
      toast.add({
        title: t('settings.prestige.delete_history_success_title'),
        description: t('settings.prestige.delete_history_success_description'),
        color: 'success',
      });
    } catch (error) {
      logger.error('[PrestigeCard] Failed to delete prestige history entry:', error);
      toast.add({
        title: t('settings.prestige.delete_history_error_title', 'Delete Failed'),
        description: t('settings.prestige.delete_history_error_description'),
        color: 'error',
      });
    } finally {
      deletingPrestigeRun.value = false;
    }
  };
  const archivePrestigeRun = async () => {
    if (!isPrestigeMode.value || !archiveReady.value) {
      return;
    }
    const targetPrestigeLevel = nextPrestigeLevel.value;
    if (targetPrestigeLevel === null) {
      return;
    }
    const archiveMode = currentMode.value;
    const archiveModeLabel = currentModeLabel.value;
    archivingPrestige.value = true;
    try {
      await tarkovStore.prestigeMode(archiveMode, undefined, archiveStartedAt.value ?? undefined);
      toast.add({
        title: t('settings.prestige_pvp.success_title', { mode: archiveModeLabel }),
        description: t('settings.prestige_pvp.success_description', {
          level: targetPrestigeLevel,
          mode: archiveModeLabel,
        }),
        color: 'success',
      });
      showArchiveDialog.value = false;
      archiveConfirmText.value = '';
      await loadPrestigeHistory();
    } catch (error) {
      logger.error('[PrestigeCard] Failed to prestige mode data:', error);
      toast.add({
        title: t('settings.prestige_pvp.error_title', 'Prestige Failed'),
        description: t('settings.prestige_pvp.error_description', { mode: archiveModeLabel }),
        color: 'error',
      });
    } finally {
      archivingPrestige.value = false;
    }
  };
  const closePrestigeDialogs = () => {
    showArchiveDialog.value = false;
    showDeleteHistoryDialog.value = false;
    archiveConfirmText.value = '';
  };
  const resetAfterModeSwitch = (mode: GameMode, previousMode: GameMode) => {
    if (mode === previousMode) return;
    selectedPrestigeLevel.value = currentPrestigeLevel.value;
    closePrestigeDialogs();
  };
  const syncPrestigeHistorySession = (
    session: PrestigeHistorySession,
    previous: PrestigeHistorySession
  ) => {
    resetAfterModeSwitch(session[2], previous[2]);
    const user = { loggedIn: session[0], id: session[1] };
    if (!getPrestigeHistoryUserId(isPrestigeMode.value, user)) {
      closePrestigeDialogs();
      clearPrestigeHistory();
      return;
    }
    if (hasPrestigeHistorySessionChanged(session, previous)) {
      clearPrestigeHistory();
      void loadPrestigeHistory();
    }
  };
  watch(
    () => [$supabase.user.loggedIn, $supabase.user.id, currentMode.value] as const,
    (session, previous) => syncPrestigeHistorySession(session, previous ?? INITIAL_HISTORY_SESSION),
    { immediate: true }
  );
</script>
