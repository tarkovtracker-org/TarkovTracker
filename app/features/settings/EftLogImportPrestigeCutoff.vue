<template>
  <div v-if="rows.length > 0" class="space-y-2" data-testid="eft-log-prestige-cutoff">
    <div
      v-for="row in rows"
      :key="row.mode"
      class="bg-surface-900/80 border-line space-y-2 rounded-md border px-3 py-2"
      :data-testid="`eft-log-cutoff-${row.mode}`"
    >
      <div class="flex items-start gap-2">
        <UIcon :name="row.icon" class="mt-0.5 h-4 w-4 shrink-0" :class="row.iconClass" />
        <p class="text-surface-200 text-sm">{{ row.message }}</p>
      </div>
      <EftLogImportSkippedQuests
        class="pl-6"
        :events="row.skipped"
        :task-name="(questId) => taskName(row.mode, questId)"
        :format-time="formatTime"
      />
      <div v-if="row.saveLabel" class="pl-6">
        <UButton
          color="warning"
          variant="soft"
          size="xs"
          icon="i-mdi-content-save-outline"
          :disabled="disabled"
          @click="emit('savePrestigeStart', row.mode)"
        >
          {{ row.saveLabel }}
        </UButton>
      </div>
    </div>
    <p class="text-surface-400 text-xs">
      {{ $t('settings.log_import.prestige_cutoff.adjust_hint') }}
    </p>
  </div>
</template>
<script setup lang="ts">
  import EftLogImportSkippedQuests from '@/features/settings/EftLogImportSkippedQuests.vue';
  import { GAME_MODE_VALUES, GAME_MODES, getGameModeLabel, type GameMode } from '@/utils/constants';
  import {
    eftEventsSkippedByCutoff,
    isInvalidEftLogCutoff,
    type EftLogImportSelection,
  } from '@/utils/eftLogImportSelection';
  import { knownQuestEventTime, type EftQuestImportEvent } from '@/utils/eftLogQuestParser';
  type CutoffKind = 'prestige' | 'custom' | 'cleared';
  interface CutoffRow {
    mode: GameMode;
    kind: CutoffKind;
    time: number;
    level: number;
    skipped: EftQuestImportEvent[];
  }
  const MESSAGE_KEYS: Record<CutoffKind, string> = {
    prestige: 'settings.log_import.prestige_cutoff.skipping_prestige',
    custom: 'settings.log_import.prestige_cutoff.skipping_custom',
    cleared: 'settings.log_import.prestige_cutoff.including_previous_run',
  };
  const props = defineProps<{
    selection: EftLogImportSelection;
    events: EftQuestImportEvent[];
    targetMode?: GameMode;
    /** Each mode's stored prestige start when the preview opened. */
    prestigeCutoffs: Partial<Record<GameMode, number>>;
    prestigeLevels: Partial<Record<GameMode, number>>;
    taskName: (mode: GameMode, questId: string) => string;
    disabled: boolean;
  }>();
  const emit = defineEmits<{ savePrestigeStart: [mode: GameMode] }>();
  const { locale, t } = useI18n({ useScope: 'global' });
  const dateFormatter = computed(
    () =>
      new Intl.DateTimeFormat(locale.value || undefined, {
        dateStyle: 'medium',
        timeStyle: 'medium',
      })
  );
  const formatTime = (time: number) => dateFormatter.value.format(time);
  const skipped = computed(() =>
    eftEventsSkippedByCutoff(props.events, props.selection, props.targetMode)
  );
  const eventTime = (event: EftQuestImportEvent) => knownQuestEventTime(event) ?? 0;
  function skippedFor(mode: GameMode): EftQuestImportEvent[] {
    return skipped.value
      .filter((event) => event.mode === mode)
      .sort((left, right) => eventTime(right) - eventTime(left));
  }
  /** Prestige default, a user-entered cutoff, or a cleared prestige default for this import. */
  function cutoffKind(cutoff: number | undefined, stored: number | undefined): CutoffKind | null {
    if (cutoff === undefined) return stored === undefined ? null : 'cleared';
    if (isInvalidEftLogCutoff(cutoff)) return null;
    return cutoff === stored ? 'prestige' : 'custom';
  }
  function buildRow(mode: GameMode): CutoffRow | null {
    const kind = cutoffKind(props.selection.since[mode], props.prestigeCutoffs[mode]);
    if (!kind || !props.selection.modes.includes(mode)) return null;
    return {
      mode,
      kind,
      time: props.selection.since[mode] ?? props.prestigeCutoffs[mode]!,
      level: props.prestigeLevels[mode] ?? 0,
      skipped: skippedFor(mode),
    };
  }
  /** A prestige default that skips nothing needs no notice; edits and clears always show. */
  const isWorthShowing = (row: CutoffRow | null): row is CutoffRow =>
    row !== null && (row.kind !== 'prestige' || row.skipped.length > 0);
  const modeLabel = (mode: GameMode) => t(getGameModeLabel(mode));
  const canSave = (row: CutoffRow) =>
    row.kind === 'custom' && row.level > 0 && row.mode !== GAME_MODES.SEASONAL;
  function present(row: CutoffRow) {
    const cleared = row.kind === 'cleared';
    const values = { mode: modeLabel(row.mode), level: row.level };
    return {
      ...row,
      icon: cleared ? 'i-mdi-alert' : 'i-mdi-filter-outline',
      iconClass: cleared ? 'text-warning-400' : 'text-info-400',
      message: t(MESSAGE_KEYS[row.kind], {
        ...values,
        count: row.skipped.length,
        date: formatTime(row.time),
      }),
      saveLabel: canSave(row) ? t('settings.log_import.prestige_cutoff.save_as_start', values) : '',
    };
  }
  const rows = computed(() => GAME_MODE_VALUES.map(buildRow).filter(isWorthShowing).map(present));
</script>
