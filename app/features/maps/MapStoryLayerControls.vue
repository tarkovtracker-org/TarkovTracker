<template>
  <section
    v-if="storyLayer?.total.value"
    class="border-line-subtle mb-2 space-y-2 border-b px-2 pb-2 text-xs"
    data-testid="story-map-controls"
  >
    <label class="flex min-h-9 cursor-pointer items-center justify-between gap-2 font-semibold">
      <span>{{ t('maps.story.title') }}</span>
      <span class="flex items-center gap-2">
        <span class="text-surface-400 text-[11px] font-normal tabular-nums">
          {{ t('maps.story.steps_here', storyLayer.marks.value.length) }}
        </span>
        <input
          v-model="storyLayer.enabled.value"
          type="checkbox"
          data-testid="story-map-toggle"
          class="accent-warning-400 focus-visible:ring-primary-400 size-4 shrink-0 rounded focus-visible:ring-2"
        />
      </span>
    </label>
    <template v-if="storyLayer.enabled.value">
      <p v-if="!storyLayer.marks.value.length" class="text-surface-300" role="status">
        {{ t('maps.story.none_for_status') }}
      </p>
      <template v-else>
        <ul class="flex flex-wrap gap-x-3 gap-y-1" :aria-label="t('maps.story.legend_label')">
          <li v-for="status in shownStatuses" :key="status" class="flex items-center gap-1">
            <b class="text-warning-300 w-3 text-center" aria-hidden="true">
              {{ storyGlyph[status] }}
            </b>
            <span class="text-surface-300">{{ t(`page.tasks.storyline.${status}`) }}</span>
          </li>
        </ul>
        <ul class="space-y-0.5" :aria-label="t('maps.story.browse')">
          <li v-for="mark in storyLayer.marks.value" :key="mark.id">
            <MapStoryStepButton
              :step="mark.story"
              :selected="selectedId === mark.id"
              @click="emit('locate', mark.id)"
            />
          </li>
        </ul>
      </template>
    </template>
  </section>
</template>
<script setup lang="ts">
  import MapStoryStepButton from '@/features/maps/MapStoryStepButton.vue';
  import { storyGlyph, storyLayerKey } from '@/features/maps/storyLayer';
  /**
   * Storyline steps in the Layers panel: the opt-in switch, the icons in use, and the steps of this
   * map. Choosing a step shows it on the map and keeps it marked as selected here.
   */
  defineProps<{ selectedId?: string | null }>();
  const emit = defineEmits<{ locate: [id: string] }>();
  const { t } = useI18n({ useScope: 'global' });
  const storyLayer = inject(storyLayerKey, null);
  const STATUS_ORDER = ['available', 'locked', 'uncertain', 'completed'] as const;
  const shownStatuses = computed(() => {
    const present = new Set(storyLayer?.marks.value.map((mark) => mark.story.status));
    return STATUS_ORDER.filter((status) => present.has(status));
  });
</script>
