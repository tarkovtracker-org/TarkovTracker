<template>
  <button
    type="button"
    data-testid="story-map-locate"
    :aria-pressed="selected"
    class="focus-visible:ring-primary-400 hover:bg-state-hover flex w-full items-start gap-2 rounded-md border px-1.5 py-1.5 text-left focus:outline-none focus-visible:ring-2"
    :class="selected ? 'border-warning-400 bg-warning-500/10' : 'border-transparent'"
  >
    <b class="text-warning-300 w-3 shrink-0 text-center" aria-hidden="true">
      {{ storyGlyph[step.status] }}
    </b>
    <span class="min-w-0">
      <span class="text-surface-100 block font-medium">{{ step.description }}</span>
      <span class="text-surface-400 block text-[11px]">
        {{ step.chapter }} · {{ t(`page.tasks.storyline.${step.status}`) }}
      </span>
    </span>
  </button>
</template>
<script setup lang="ts">
  import { storyGlyph, type StoryMark } from '@/features/maps/storyLayer';
  /** One storyline step of this map; choosing it shows it on the map. */
  defineProps<{ step: StoryMark['story']; selected: boolean }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
