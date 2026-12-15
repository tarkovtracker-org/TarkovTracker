<template>
  <div data-testid="story-map-popup" class="w-56 max-w-full space-y-2 text-left text-xs">
    <div class="flex items-center justify-between gap-2">
      <strong class="text-warning-300">{{ story.chapter }}</strong>
      <button
        type="button"
        class="size-7 shrink-0"
        :aria-label="t('common.close')"
        @click.stop="emit('close')"
      >
        ×
      </button>
    </div>
    <p class="text-sm font-semibold">{{ story.description }}</p>
    <p>{{ t('page.tasks.storyline.' + story.status) }} · {{ t('maps.story.possible') }}</p>
    <p v-if="story.count > 1">{{ t('maps.story.alternatives', { count: story.count }) }}</p>
    <div v-if="story.mapNames.length > 1" class="text-surface-300">
      {{ story.mapNames.join(' · ') }}
    </div>
    <button type="button" class="min-h-8 font-semibold underline" @click.stop="emit('open')">
      {{ t('maps.story.open') }}
    </button>
  </div>
</template>
<script setup lang="ts">
  import type { StoryPoint } from '@/features/maps/storyLayer';
  import type { Composer } from 'vue-i18n';
  defineProps<{ story: StoryPoint; t: Composer['t'] }>();
  const emit = defineEmits<{ close: []; open: [] }>();
</script>
