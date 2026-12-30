<template>
  <div
    v-if="prestigeLevel > 0"
    class="bg-surface-900/80 border-line-subtle space-y-3 rounded-xl border p-4"
    data-testid="prestige-start-time"
  >
    <div class="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
      <div class="space-y-1">
        <p class="text-surface-100 text-sm font-semibold">
          {{ $t('settings.prestige.start_time_label') }}
        </p>
        <p
          v-if="startedAt !== null"
          class="text-surface-100 text-sm"
          data-testid="start-time-value"
        >
          <time :datetime="startedIso">{{ formattedStart }}</time>
        </p>
        <UBadge v-else color="warning" variant="subtle" size="sm">
          {{ $t('settings.prestige.start_time_not_set') }}
        </UBadge>
        <p class="text-surface-400 text-xs">{{ hintText }}</p>
      </div>
      <div v-if="!editing" class="flex shrink-0 gap-2">
        <UButton
          color="warning"
          variant="soft"
          icon="i-mdi-calendar-clock"
          :disabled="actionsLocked"
          @click="startEditing"
        >
          {{ editLabel }}
        </UButton>
      </div>
    </div>
    <div v-if="editing" class="space-y-2">
      <label :for="inputId" class="text-surface-200 text-xs">
        {{ $t('settings.prestige.start_time_input_label', { level: prestigeLevel }) }}
      </label>
      <UInput
        :id="inputId"
        v-model="draft"
        type="datetime-local"
        step="1"
        class="block w-full max-w-xs"
        :max="maxInput"
        :disabled="actionsLocked"
      />
      <p v-if="draftError" class="text-error-400 text-xs" role="alert">{{ draftError }}</p>
      <div class="flex gap-2">
        <UButton color="neutral" variant="soft" :disabled="saving" @click="editing = false">
          {{ $t('common.cancel') }}
        </UButton>
        <UButton
          color="warning"
          variant="solid"
          icon="i-mdi-check"
          :loading="saving"
          :disabled="saveBlocked"
          @click="saveDraft"
        >
          {{ $t('settings.prestige.start_time_save_cta') }}
        </UButton>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { isFuturePrestigeStart } from '@/stores/tarkov/prestige';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { fromLocalDateTimeInput, toLocalDateTimeInput } from '@/utils/localDateTimeInput';
  import { logger } from '@/utils/logger';
  import type { GameMode } from '@/utils/constants';
  const props = defineProps<{
    mode: GameMode;
    prestigeLevel: number;
    startedAt: number | null;
    disabled?: boolean;
  }>();
  const { locale, t } = useI18n({ useScope: 'global' });
  const toast = useToast();
  const tarkovStore = useTarkovStore();
  const inputId = useId();
  const editing = ref(false);
  const saving = ref(false);
  const draft = ref('');
  /** The draft text the editor opened with and the exact time it stands for. */
  const draftOrigin = ref<{ text: string; time: number | undefined }>({
    text: '',
    time: undefined,
  });
  const maxInput = ref('');
  const formattedStart = computed(() =>
    props.startedAt === null
      ? ''
      : new Intl.DateTimeFormat(locale.value || undefined, {
          dateStyle: 'medium',
          timeStyle: 'medium',
        }).format(props.startedAt)
  );
  const startedIso = computed(() =>
    props.startedAt === null ? undefined : new Date(props.startedAt).toISOString()
  );
  const hintText = computed(() =>
    props.startedAt === null
      ? t('settings.prestige.start_time_not_set_hint')
      : t('settings.prestige.start_time_hint')
  );
  const editLabel = computed(() =>
    props.startedAt === null
      ? t('settings.prestige.start_time_set_cta')
      : t('settings.prestige.start_time_edit_cta')
  );
  const actionsLocked = computed(() => props.disabled || saving.value);
  const parsedDraft = computed(() =>
    draft.value === draftOrigin.value.text
      ? draftOrigin.value.time
      : fromLocalDateTimeInput(draft.value)
  );
  const draftError = computed(() => {
    const time = parsedDraft.value;
    if (time === undefined) return '';
    // NaN: a filled-in value that is not a real local time, such as one a clock change skipped.
    if (Number.isNaN(time)) return t('settings.prestige.start_time_invalid_error');
    return isFuturePrestigeStart(time, Date.now())
      ? t('settings.prestige.start_time_future_error')
      : '';
  });
  /** The draft as a savable time, or null while it is empty, invalid, or in the future. */
  const draftTime = computed(() =>
    Number.isFinite(parsedDraft.value) && !draftError.value ? parsedDraft.value! : null
  );
  function startEditing(): void {
    const initial = props.startedAt ?? Date.now();
    maxInput.value = toLocalDateTimeInput(Date.now());
    // Remember the exact epoch: in a repeated DST hour the local text maps back ambiguously.
    draftOrigin.value = { text: toLocalDateTimeInput(initial), time: initial };
    draft.value = draftOrigin.value.text;
    editing.value = true;
  }
  async function save(time: number): Promise<void> {
    saving.value = true;
    try {
      await tarkovStore.setPrestigeStartedAt(props.mode, time);
      editing.value = false;
      toast.add({ title: t('settings.prestige.start_time_saved'), color: 'success' });
    } catch (error) {
      logger.error('[PrestigeStartTimeField] Failed to save prestige start time:', error);
      toast.add({ title: t('settings.prestige.start_time_save_error'), color: 'error' });
    } finally {
      saving.value = false;
    }
  }
  const saveBlocked = computed(() => draftTime.value === null || actionsLocked.value);
  function saveDraft(): void {
    if (!saveBlocked.value) void save(draftTime.value!);
  }
  // A draft belongs to the run it was opened for; a mode or level change makes it stale.
  watch(
    () => [props.mode, props.prestigeLevel] as const,
    () => {
      editing.value = false;
    }
  );
</script>
