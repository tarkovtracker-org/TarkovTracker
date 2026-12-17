<template>
  <div class="bg-surface-950/60 border-line-subtle rounded-lg border p-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <UButton
        size="sm"
        color="info"
        variant="subtle"
        icon="i-mdi-open-in-new"
        :href="playersSearchUrl"
        target="_blank"
        rel="noopener noreferrer"
        :disabled="disabled"
        @click="handleOpenLookup"
      >
        {{ $t('settings.tarkov_dev_import.open_players_search') }}
      </UButton>
    </div>
    <details class="mt-2 text-xs">
      <summary class="text-surface-200 cursor-pointer py-1 font-semibold">
        {{ $t('settings.tarkov_dev_import.guided_lookup_title') }}
      </summary>
      <ol class="text-surface-300 mt-2 space-y-1.5 text-xs leading-5">
        <li class="flex items-start gap-2">
          <span
            class="bg-info-500/15 text-info-300 mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold"
          >
            1
          </span>
          <span>{{ $t('settings.tarkov_dev_import.guided_step_1') }}</span>
        </li>
        <li class="flex items-start gap-2">
          <span
            class="bg-info-500/15 text-info-300 mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold"
          >
            2
          </span>
          <span>
            {{ $t('settings.tarkov_dev_import.guided_step_2') }}
            <code
              class="text-surface-200 bg-surface-900 rounded px-1 py-0.5 font-mono text-xs wrap-anywhere"
            >
              tarkov.dev/players/regular/8560316
            </code>
          </span>
        </li>
        <li class="flex items-start gap-2">
          <span
            class="bg-info-500/15 text-info-300 mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold"
          >
            3
          </span>
          <span>{{ $t('settings.tarkov_dev_import.guided_step_3') }}</span>
        </li>
      </ol>
    </details>
    <p v-if="lookupOpened" class="text-info-300 mt-2 text-xs" role="status">
      {{ $t('settings.tarkov_dev_import.lookup_opened_hint') }}
    </p>
  </div>
</template>
<script setup lang="ts">
  import { buildTarkovDevPlayersUrl } from '@/utils/tarkovDevProfileSource';
  import type { GameMode } from '@/utils/constants';
  const props = defineProps<{
    initialMode: GameMode;
    disabled?: boolean;
  }>();
  const emit = defineEmits<{ openedLookup: [] }>();
  const lookupOpened = ref(false);
  const playersSearchUrl = computed(() => buildTarkovDevPlayersUrl(props.initialMode));
  function handleOpenLookup() {
    if (props.disabled) return;
    lookupOpened.value = true;
    emit('openedLookup');
  }
</script>
