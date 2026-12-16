<template>
  <TarkovDevProfileSummary
    :preview="preview"
    :level="level"
    :edition-label="editionLabel"
    :updated-tooltip="updatedTooltip"
    :updated-iso="updatedIso"
    :updated-label="updatedLabel"
    :is-aging="isAging"
    :skills="skills"
  />
  <div v-if="isAging" class="bg-surface-900/80 border-line rounded-md border px-3 py-2">
    <div class="flex items-start gap-2">
      <UIcon name="i-mdi-clock-alert-outline" class="text-warning-400 mt-0.5 h-4 w-4 shrink-0" />
      <div class="space-y-2">
        <p class="text-surface-200 text-sm">
          {{
            $t('settings.tarkov_dev_import.data_age_warning', {
              days: updatedAgeDays ?? 0,
            })
          }}
        </p>
        <div class="flex flex-wrap items-center gap-2">
          <UButton
            v-if="staleRecoveryUrl"
            icon="i-mdi-open-in-new"
            color="info"
            variant="soft"
            size="xs"
            :href="staleRecoveryUrl"
            target="_blank"
            rel="noopener noreferrer"
          >
            {{ $t('settings.tarkov_dev_import.open_profile_again') }}
          </UButton>
          <UButton
            icon="i-mdi-refresh"
            color="warning"
            variant="soft"
            size="xs"
            :disabled="
              loading ||
              isImporting ||
              !turnstileReady ||
              !turnstileSolved ||
              refetchCooldownMinutes > 0
            "
            :loading="loading"
            @click="emit('refetch')"
          >
            {{ $t('settings.tarkov_dev_import.refetch_profile') }}
          </UButton>
        </div>
      </div>
    </div>
  </div>
  <div v-if="fixedTargetMode" class="bg-surface-900/80 border-line rounded-md border px-3 py-2">
    <div class="flex items-center gap-2.5">
      <GameModeBadge :mode="fixedTargetMode" class="-my-1.5" />
      <p class="text-surface-200 text-sm">
        {{ targetNotice }}
      </p>
    </div>
  </div>
  <div v-else class="space-y-1">
    <label class="text-surface-200 text-sm font-semibold">
      {{ $t('settings.tarkov_dev_import.import_to_mode') }}
    </label>
    <GameModeToggle
      :model-value="targetMode"
      @update:model-value="emit('update:targetMode', $event)"
    />
  </div>
  <TarkovDevPrestigeChoice
    :key="`tarkov-dev-single-${singleTargetMode}`"
    :mode="singleTargetMode"
    :imported-level="preview.prestigeLevel"
    :tracker-level="trackerPrestigeLevels[singleTargetMode]"
    :logged-in="loggedIn"
    :disabled="isImporting"
    :model-value="prestigeChoices[singleTargetMode]"
    :hint-id="prestigeHintId"
    @update:model-value="emit('prestigeChoice', $event)"
  />
  <ImportConfirmationActions
    :loading="isImporting"
    :disabled="confirmDisabled"
    :described-by="confirmDescribedBy"
    @cancel="emit('cancel')"
    @confirm="emit('confirm')"
  />
</template>
<script setup lang="ts">
  import GameModeBadge from '@/components/GameModeBadge.vue';
  import GameModeToggle from '@/features/settings/GameModeToggle.vue';
  import ImportConfirmationActions from '@/features/settings/ImportConfirmationActions.vue';
  import TarkovDevPrestigeChoice from '@/features/settings/TarkovDevPrestigeChoice.vue';
  import TarkovDevProfileSummary from '@/features/settings/TarkovDevProfileSummary.vue';
  import type { GameMode } from '@/utils/constants';
  import type { TarkovDevPrestigeChoice as PrestigeChoice } from '@/utils/tarkovDevPrestige';
  import type { TarkovDevImportResult } from '@/utils/tarkovDevProfileParser';
  defineProps<{
    preview: TarkovDevImportResult;
    level: number;
    editionLabel: string;
    updatedTooltip: string | null;
    updatedIso?: string;
    updatedLabel: string;
    updatedAgeDays: number | null;
    isAging: boolean;
    skills: ReadonlyArray<{ id: string; value: number }>;
    staleRecoveryUrl?: string;
    loading: boolean;
    turnstileReady: boolean;
    turnstileSolved: boolean;
    refetchCooldownMinutes: number;
    fixedTargetMode: GameMode | null;
    targetNotice: string;
    targetMode: GameMode;
    singleTargetMode: GameMode;
    trackerPrestigeLevels: Record<GameMode, number>;
    loggedIn: boolean;
    isImporting: boolean;
    prestigeChoices: Partial<Record<GameMode, PrestigeChoice>>;
    prestigeHintId: string;
    confirmDisabled: boolean;
    confirmDescribedBy?: string;
  }>();
  const emit = defineEmits<{
    'update:targetMode': [mode: GameMode];
    prestigeChoice: [choice: PrestigeChoice | null];
    refetch: [];
    cancel: [];
    confirm: [];
  }>();
</script>
