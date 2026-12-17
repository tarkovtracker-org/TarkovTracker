<template>
  <div
    v-if="mismatch"
    class="border-warning-500/30 bg-warning-950/30 light:bg-warning-50 space-y-3 rounded-md border px-3 py-3"
    :data-testid="`tarkov-dev-prestige-choice-${mode}`"
  >
    <div class="flex items-start gap-2">
      <UIcon name="i-mdi-trophy-variant" class="text-warning-400 mt-0.5 h-4 w-4 shrink-0" />
      <div class="space-y-1">
        <p class="text-surface-100 text-sm font-semibold">
          {{
            $t('settings.tarkov_dev_import.prestige_mismatch_title', {
              mode: modeLabel,
              game: levelLabel(mismatch.importedLevel),
              tracker: levelLabel(mismatch.trackerLevel),
            })
          }}
        </p>
        <p class="text-surface-300 text-xs">
          {{ $t('settings.tarkov_dev_import.prestige_mismatch_description') }}
        </p>
      </div>
    </div>
    <URadioGroup
      :model-value="selected"
      :items="options"
      :legend="$t('settings.tarkov_dev_import.prestige_mismatch_legend', { mode: modeLabel })"
      :ui="{ legend: 'sr-only' }"
      value-key="value"
      :disabled="disabled"
      @update:model-value="select"
    />
    <p v-if="!loggedIn" class="text-surface-400 text-xs">
      {{ $t('settings.tarkov_dev_import.prestige_archive_login_required') }}
    </p>
    <div v-if="selected === 'archive'" class="space-y-2">
      <label :for="confirmId" class="text-surface-100 text-sm font-medium">
        <i18n-t keypath="settings.prestige.confirm_instruction" tag="span">
          <template #word>
            <strong class="text-warning-300">{{ $t('settings.prestige.confirm_word') }}</strong>
          </template>
        </i18n-t>
      </label>
      <UInput
        :id="confirmId"
        v-model="confirmText"
        :placeholder="$t('settings.prestige.confirm_word')"
        class="font-mono"
        :disabled="disabled"
      />
    </div>
    <p v-if="!resolved" :id="hintId" class="text-surface-400 text-xs">
      {{ $t('settings.tarkov_dev_import.prestige_choice_required') }}
    </p>
  </div>
  <p
    v-else-if="lowerInGame"
    class="text-warning-300 text-xs"
    :data-testid="`tarkov-dev-prestige-lower-${mode}`"
  >
    {{
      $t('settings.tarkov_dev_import.prestige_lower_warning', {
        mode: modeLabel,
        game: levelLabel(importedLevel),
        tracker: levelLabel(trackerLevel),
      })
    }}
  </p>
</template>
<script setup lang="ts">
  import { getGameModeLabel, GAME_MODES, type GameMode } from '@/utils/constants';
  import {
    detectTarkovDevPrestigeMismatch,
    isTarkovDevPrestigeChoiceResolved,
    type TarkovDevPrestigeChoice,
  } from '@/utils/tarkovDevProfileParser';
  const props = defineProps<{
    mode: GameMode;
    importedLevel: number;
    trackerLevel: number;
    loggedIn: boolean;
    disabled?: boolean;
    /** Id for the "choose first" hint, so a disabled confirm button can reference it. */
    hintId?: string;
    /** The resolved choice; 'archive' is only reported after the confirmation word is typed. */
    modelValue: TarkovDevPrestigeChoice | undefined;
  }>();
  const emit = defineEmits<{ 'update:modelValue': [choice: TarkovDevPrestigeChoice | null] }>();
  const { t } = useI18n({ useScope: 'global' });
  const confirmId = useId();
  const selected = ref<TarkovDevPrestigeChoice | undefined>(props.modelValue);
  const confirmText = ref(
    props.modelValue === 'archive' ? t('settings.prestige.confirm_word') : ''
  );
  const mismatch = computed(() =>
    detectTarkovDevPrestigeMismatch(props.mode, props.importedLevel, props.trackerLevel)
  );
  const lowerInGame = computed(
    () => props.mode !== GAME_MODES.SEASONAL && props.importedLevel < props.trackerLevel
  );
  const modeLabel = computed(() => t(getGameModeLabel(props.mode)));
  const resolved = computed(() =>
    isTarkovDevPrestigeChoiceResolved(props.modelValue, props.loggedIn)
  );
  const levelLabel = (level: number) =>
    level === 0 ? t('prestige.no_prestige') : t('prestige.prestige_n', { n: level });
  const options = computed(() => [
    {
      value: 'archive',
      label: t('settings.tarkov_dev_import.prestige_choice_archive', {
        tracker: levelLabel(props.trackerLevel),
        game: levelLabel(props.importedLevel),
      }),
      description: t('settings.tarkov_dev_import.prestige_choice_archive_hint', {
        mode: modeLabel.value,
      }),
      disabled: !props.loggedIn,
    },
    {
      value: 'level_only',
      label: t('settings.tarkov_dev_import.prestige_choice_level_only'),
      description: t('settings.tarkov_dev_import.prestige_choice_level_only_hint'),
    },
  ]);
  const resolvedChoice = computed<TarkovDevPrestigeChoice | null>(() => {
    if (selected.value === 'level_only') return 'level_only';
    const confirmed = confirmText.value === t('settings.prestige.confirm_word');
    return selected.value === 'archive' && confirmed ? 'archive' : null;
  });
  function select(value: unknown): void {
    selected.value = value === 'archive' || value === 'level_only' ? value : undefined;
    confirmText.value = '';
  }
  watch(resolvedChoice, (choice) => {
    if (choice !== (props.modelValue ?? null)) emit('update:modelValue', choice);
  });
</script>
