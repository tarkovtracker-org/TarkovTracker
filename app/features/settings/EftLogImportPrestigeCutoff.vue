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
      <p v-else-if="row.staleNote" class="text-surface-400 pl-6 text-xs">{{ row.staleNote }}</p>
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
    selectEftImportEvents,
    type EftLogImportSelection,
  } from '@/utils/eft-logs/importPreview';
  import { knownQuestEventTime, type EftQuestImportEvent } from '@/utils/eft-logs/questParser';
  type CutoffKind = 'prestige' | 'custom' | 'cleared' | 'missing';
  interface CutoffRow {
    mode: GameMode;
    kind: CutoffKind;
    time: number | undefined;
    level: number;
    routed: number;
    skipped: EftQuestImportEvent[];
  }
  const MESSAGE_KEYS: Record<CutoffKind, string> = {
    prestige: 'settings.log_import.prestige_cutoff.skipping_prestige',
    custom: 'settings.log_import.prestige_cutoff.skipping_custom',
    cleared: 'settings.log_import.prestige_cutoff.including_previous_run',
    missing: 'settings.log_import.prestige_cutoff.missing_start',
  };
  const WARNING_KINDS: ReadonlySet<CutoffKind> = new Set(['cleared', 'missing']);
  const props = defineProps<{
    selection: EftLogImportSelection;
    events: EftQuestImportEvent[];
    targetMode?: GameMode;
    /** Each mode's stored prestige start when the preview opened. */
    prestigeCutoffs: Partial<Record<GameMode, number>>;
    /** Prestige levels when the preview opened, which its cutoffs describe. */
    prestigeLevels: Partial<Record<GameMode, number>>;
    /** Current prestige levels; saving is refused once they differ from the preview's. */
    livePrestigeLevels: Partial<Record<GameMode, number>>;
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
  /** Latest selected quest states per destination, ignoring cutoffs. */
  const routed = computed(() =>
    selectEftImportEvents(props.events, { ...props.selection, since: {} }, props.targetMode)
  );
  const eventTime = (event: EftQuestImportEvent) => knownQuestEventTime(event) ?? 0;
  function skippedFor(mode: GameMode): EftQuestImportEvent[] {
    return skipped.value
      .filter((event) => event.mode === mode)
      .sort((left, right) => eventTime(right) - eventTime(left));
  }
  const levelFor = (mode: GameMode) =>
    mode === GAME_MODES.SEASONAL ? 0 : (props.prestigeLevels[mode] ?? 0);
  const missingKind = (mode: GameMode): CutoffKind | null =>
    levelFor(mode) > 0 ? 'missing' : null;
  /** Prestige default, a user-entered cutoff, a cleared default, or a run with no start time. */
  function cutoffKind(mode: GameMode): CutoffKind | null {
    const cutoff = props.selection.since[mode];
    const stored = props.prestigeCutoffs[mode];
    if (cutoff === undefined) return stored === undefined ? missingKind(mode) : 'cleared';
    if (isInvalidEftLogCutoff(cutoff)) return null;
    return cutoff === stored ? 'prestige' : 'custom';
  }
  function buildRow(mode: GameMode): CutoffRow | null {
    const kind = cutoffKind(mode);
    if (!kind || !props.selection.modes.includes(mode)) return null;
    return {
      mode,
      kind,
      time: props.selection.since[mode] ?? props.prestigeCutoffs[mode],
      level: levelFor(mode),
      routed: routed.value.filter((event) => event.mode === mode).length,
      skipped: skippedFor(mode),
    };
  }
  /** Notices that would describe nothing are hidden: a default that skips nothing, or a missing
   * start time for a mode these logs do not touch. Edits and clears always show. */
  const isWorthShowing = (row: CutoffRow | null): row is CutoffRow => {
    if (row === null) return false;
    if (row.kind === 'prestige') return row.skipped.length > 0;
    return row.kind !== 'missing' || row.routed > 0;
  };
  const modeLabel = (mode: GameMode) => t(getGameModeLabel(mode));
  const canSave = (row: CutoffRow) =>
    row.kind === 'custom' && row.level > 0 && row.mode !== GAME_MODES.SEASONAL;
  /** The preview's levels are the ones its cutoffs were chosen for; a live change makes it stale. */
  const levelChanged = (row: CutoffRow) => (props.livePrestigeLevels[row.mode] ?? 0) !== row.level;
  function saveState(row: CutoffRow, values: Record<string, unknown>) {
    if (!canSave(row)) return { saveLabel: '', staleNote: '' };
    return levelChanged(row)
      ? { saveLabel: '', staleNote: t('settings.log_import.prestige_cutoff.level_changed') }
      : {
          saveLabel: t('settings.log_import.prestige_cutoff.save_as_start', values),
          staleNote: '',
        };
  }
  function present(row: CutoffRow) {
    const warning = WARNING_KINDS.has(row.kind);
    const values = { mode: modeLabel(row.mode), level: row.level };
    return {
      ...row,
      icon: warning ? 'i-mdi-alert' : 'i-mdi-filter-outline',
      iconClass: warning ? 'text-warning-400' : 'text-info-400',
      message: t(MESSAGE_KEYS[row.kind], {
        ...values,
        count: row.skipped.length,
        date: row.time === undefined ? '' : formatTime(row.time),
      }),
      ...saveState(row, values),
    };
  }
  const rows = computed(() => GAME_MODE_VALUES.map(buildRow).filter(isWorthShowing).map(present));
</script>
