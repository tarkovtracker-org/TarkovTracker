<template>
  <li
    class="grid grid-cols-[auto_auto_1fr_auto] items-center gap-2 px-3 py-3 sm:gap-x-4 sm:gap-y-0 sm:px-4"
    :class="earned ? 'bg-success-500/5' : 'hover:bg-surface-800/50'"
  >
    <UCheckbox
      class="sm:row-span-2"
      :model-value="earned"
      :disabled="readOnly"
      :aria-label="entry.name"
      color="success"
      size="lg"
      @update:model-value="change($event)"
    />
    <img
      v-if="entry.imageLink"
      :src="entry.imageLink"
      alt=""
      loading="lazy"
      width="56"
      height="56"
      class="size-10 shrink-0 object-contain sm:row-span-2 sm:size-14"
      :class="{ 'opacity-60 grayscale': !earned }"
    />
    <UIcon
      v-else
      name="i-mdi-trophy-outline"
      class="text-muted size-10 shrink-0 sm:row-span-2 sm:size-14"
    />
    <h3 class="flex min-w-0 items-center gap-1 self-end text-sm font-semibold max-sm:self-center">
      <a
        :href="toWikiUrl(entry.wikiLink)"
        target="_blank"
        rel="noopener noreferrer"
        class="hover:text-link-hover min-w-0 wrap-anywhere hover:underline"
        :class="earned ? 'text-success' : 'text-link'"
        :title="t('common.view_on_wiki')"
      >
        {{ entry.name }}
      </a>
      <AppTooltip :text="t('common.view_on_tarkov_dev')">
        <a
          :href="entry.devLink"
          target="_blank"
          rel="noopener noreferrer"
          class="shrink-0 rounded p-1 opacity-80 hover:opacity-100"
          :aria-label="t('page.profile.achievement_dev', { name: entry.name })"
        >
          <img src="/img/logos/tarkovdevlogo.webp" alt="" width="16" height="16" class="size-4" />
        </a>
      </AppTooltip>
    </h3>
    <p
      class="text-muted col-span-full row-start-2 self-start text-xs wrap-anywhere sm:col-span-1 sm:col-start-3 sm:text-sm"
    >
      {{ entry.description }}
    </p>
    <span
      v-if="percentage"
      class="text-muted col-start-4 row-start-1 inline-flex items-center justify-end gap-1 text-xs font-medium tabular-nums sm:row-span-2 sm:text-sm"
      role="img"
      :title="completionLabel"
      :aria-label="completionLabel"
    >
      <UIcon name="i-mdi-account-group-outline" aria-hidden="true" class="size-4" />
      {{ percentage }}
    </span>
  </li>
</template>
<script setup lang="ts">
  import { useWikiLink } from '@/composables/useWikiLink';
  import type { Achievement } from '@/types/achievement';
  const props = defineProps<{ entry: Achievement; earned: boolean; readOnly: boolean }>();
  const emit = defineEmits<{ change: [complete: boolean] }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const { toWikiUrl } = useWikiLink();
  const percentage = computed(() => {
    const value = props.entry.adjustedPlayersCompletedPercent;
    return value === undefined
      ? ''
      : (value / 100).toLocaleString(locale.value, { style: 'percent', maximumFractionDigits: 2 });
  });
  const completionLabel = computed(() =>
    t('page.profile.achievement_percentage', { percentage: percentage.value })
  );
  function change(value: boolean | 'indeterminate') {
    if (!props.readOnly && typeof value === 'boolean') emit('change', value);
  }
</script>
