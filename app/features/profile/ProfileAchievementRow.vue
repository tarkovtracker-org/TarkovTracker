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
    <div class="contents">
      <h3
        class="self-end text-sm font-semibold wrap-anywhere max-sm:self-center"
        :class="earned ? 'text-success' : 'text-highlighted'"
      >
        {{ entry.name }}
      </h3>
      <p
        class="text-muted col-span-full row-start-2 self-start text-xs wrap-anywhere sm:col-span-1 sm:col-start-3 sm:text-sm"
      >
        {{ entry.description }}
      </p>
    </div>
    <div class="col-start-4 row-start-1 flex gap-1 sm:row-span-2">
      <UButton
        v-if="entry.wikiLink"
        :to="entry.wikiLink"
        target="_blank"
        rel="noopener noreferrer"
        color="neutral"
        variant="ghost"
        icon="i-mdi-wikipedia"
        :aria-label="t('page.profile.achievement_wiki', { name: entry.name })"
      />
      <UButton
        v-if="entry.devLink"
        :to="entry.devLink"
        target="_blank"
        rel="noopener noreferrer"
        color="neutral"
        variant="ghost"
        icon="i-mdi-open-in-new"
        :aria-label="t('page.profile.achievement_dev', { name: entry.name })"
      >
        <span class="max-sm:hidden">tarkov.dev</span>
      </UButton>
    </div>
  </li>
</template>
<script setup lang="ts">
  import type { Achievement } from '@/types/achievement';
  const props = defineProps<{ entry: Achievement; earned: boolean; readOnly: boolean }>();
  const emit = defineEmits<{ change: [complete: boolean] }>();
  const { t } = useI18n({ useScope: 'global' });
  function change(value: boolean | 'indeterminate') {
    if (!props.readOnly && typeof value === 'boolean') emit('change', value);
  }
</script>
