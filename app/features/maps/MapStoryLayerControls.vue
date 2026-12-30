<template>
  <section
    v-if="storyLayer?.total.value"
    class="border-line-subtle mb-1 border-b pb-1 text-xs"
    data-testid="story-map-controls"
  >
    <button
      type="button"
      role="checkbox"
      :aria-checked="storyLayer.enabled.value"
      data-testid="story-map-toggle"
      class="focus-visible:ring-primary-400 hover:bg-state-hover flex min-h-7 w-full items-center gap-2 rounded-md px-1.5 text-left transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset pointer-coarse:min-h-9"
      @click="storyLayer.enabled.value = !storyLayer.enabled.value"
    >
      <MapCheckboxMark :state="storyLayer.enabled.value" />
      <span class="text-surface-100 min-w-0 flex-1 font-semibold">
        {{ t('maps.story.title') }}
      </span>
      <span class="text-surface-400 shrink-0 text-[11px] tabular-nums">
        {{ t('maps.story.steps_here', storyLayer.marks.value.length) }}
      </span>
    </button>
    <div v-if="storyLayer.enabled.value" class="border-line-strong ml-3.5 border-l py-1 pl-1.5">
      <p v-if="!storyLayer.marks.value.length" class="text-surface-300 px-1.5" role="status">
        {{ t('maps.story.none_for_status') }}
      </p>
      <template v-else>
        <ul
          class="mb-1 flex flex-wrap gap-x-3 gap-y-1 px-1.5"
          :aria-label="t('maps.story.legend_label')"
        >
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
    </div>
  </section>
</template>
<script setup lang="ts">
  import MapCheckboxMark from '@/features/maps/MapCheckboxMark.vue';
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
