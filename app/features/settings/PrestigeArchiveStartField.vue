<template>
  <div class="space-y-2" data-testid="prestige-archive-start">
    <label :for="inputId" class="text-surface-100 block text-sm font-medium">
      {{ $t('settings.prestige.archive_start_label') }}
    </label>
    <UInput
      :id="inputId"
      v-model="draft"
      type="datetime-local"
      step="1"
      class="block w-full max-w-xs"
      :max="maxText"
      :disabled="disabled"
    />
    <p v-if="errorKey" class="text-error-400 text-xs" role="alert">{{ $t(errorKey) }}</p>
    <p v-else class="text-surface-400 text-xs">
      {{ $t('settings.prestige.archive_start_hint') }}
    </p>
  </div>
</template>
<script setup lang="ts">
  import { useNow } from '@vueuse/core';
  import { prestigeArchiveStartError } from '@/stores/tarkov/prestige';
  import { fromLocalDateTimeInput, toLocalDateTimeInput } from '@/utils/localDateTimeInput';
  const props = defineProps<{
    /** When the run being archived started; the next run cannot start before it. */
    archivedRunStartedAt: number | null;
    disabled?: boolean;
  }>();
  /**
   * When the player prestiged in game: `undefined` while the default (now) is kept, the chosen
   * time once edited, or `null` while the entry cannot be used.
   */
  const startedAt = defineModel<number | null | undefined>({ default: undefined });
  const ERROR_KEYS = {
    required: 'settings.prestige.archive_start_required_error',
    future: 'settings.prestige.start_time_future_error',
    before_run: 'settings.prestige.archive_start_before_run_error',
  } as const;
  const inputId = useId();
  // The dialog mounts this field when it opens, so "now" is the moment the player saw it.
  const initialText = toLocalDateTimeInput(Date.now());
  const draft = ref(initialText);
  // A ticking clock keeps the picker's maximum and the future check current while the dialog is open.
  const now = useNow({ interval: 60_000 });
  const maxText = computed(() => toLocalDateTimeInput(now.value.getTime()));
  const isDefault = computed(() => draft.value === initialText);
  const parsed = computed(() => fromLocalDateTimeInput(draft.value));
  const error = computed(() => {
    if (isDefault.value) return null;
    if (!Number.isFinite(parsed.value) || parsed.value! <= 0) return 'required';
    return prestigeArchiveStartError(
      parsed.value!,
      props.archivedRunStartedAt,
      now.value.getTime()
    );
  });
  const errorKey = computed(() => (error.value ? ERROR_KEYS[error.value] : null));
  watch(
    [isDefault, error, parsed],
    () => {
      if (isDefault.value) startedAt.value = undefined;
      else startedAt.value = error.value ? null : parsed.value!;
    },
    { immediate: true }
  );
</script>
