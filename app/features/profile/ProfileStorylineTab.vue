<template>
  <div>
    <UAlert
      v-if="!chapterProgress.length"
      icon="i-mdi-book-off-outline"
      color="neutral"
      variant="soft"
      :title="t('page.profile.no_storyline')"
    />
    <div v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <div v-for="chapter in chapterProgress" :key="chapter.id" class="space-y-2">
        <ChapterCard
          :chapter="chapter"
          :read-only="props.readOnly"
          @toggle-chapter="handleChapterToggle"
          @toggle-objective="handleObjectiveToggle"
        />
        <div class="bg-surface-800/60 h-1.5 overflow-hidden rounded-full">
          <div
            class="h-full rounded-full transition-[width] duration-300"
            :class="chapter.barClass"
            :style="{ width: chapter.barWidth }"
          ></div>
        </div>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import {
    useStorylineChapters,
    type StorylineNormalizedChapterView,
  } from '@/composables/useStorylineChapters';
  import ChapterCard from '@/features/storyline/components/ChapterCard.vue';
  import type { StoryChapter } from '@/types/tarkov';
  interface Props {
    chapters: StoryChapter[];
    storyChapterCompletionState: Record<string, boolean>;
    storyObjectiveCompletionState: Record<string, Record<string, boolean>>;
    readOnly?: boolean;
    /** Own completed objective IDs, so marks stranded by an upstream re-key stay visible. */
    completedObjectiveIds?: (chapterId: string) => readonly string[];
  }
  const props = defineProps<Props>();
  const emit = defineEmits<{
    toggleChapter: [chapterId: string];
    toggleObjective: [chapterId: string, objectiveId: string];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const { normalizedChapters } = useStorylineChapters({
    chapters: () => props.chapters,
    isChapterComplete: (chapterId: string) => props.storyChapterCompletionState[chapterId] === true,
    isObjectiveComplete: (chapterId: string, objectiveId: string) =>
      props.storyObjectiveCompletionState[chapterId]?.[objectiveId] === true,
    completedObjectiveIds: (chapterId: string) => props.completedObjectiveIds?.(chapterId) ?? [],
  });
  interface ChapterProgress extends StorylineNormalizedChapterView {
    barClass: string;
    barWidth: string;
  }
  const chapterBarClass = (chapter: StorylineNormalizedChapterView): string => {
    if (chapter.complete) return 'bg-success-500/70';
    return chapter.mainObjectiveCompleted > 0 ? 'bg-primary-500/70' : 'bg-surface-700';
  };
  /** Share of main objectives done; a chapter without main objectives fills once complete. */
  const chapterBarWidth = (chapter: StorylineNormalizedChapterView): string => {
    if (chapter.mainObjectiveTotal > 0) {
      return `${(chapter.mainObjectiveCompleted / chapter.mainObjectiveTotal) * 100}%`;
    }
    return chapter.complete ? '100%' : '0%';
  };
  const chapterProgress = computed<ChapterProgress[]>(() =>
    normalizedChapters.value.map((chapter) => ({
      ...chapter,
      barClass: chapterBarClass(chapter),
      barWidth: chapterBarWidth(chapter),
    }))
  );
  const handleObjectiveToggle = (chapterId: string, objectiveId: string) => {
    if (props.readOnly) {
      return;
    }
    emit('toggleObjective', chapterId, objectiveId);
  };
  const handleChapterToggle = (chapterId: string) => {
    if (props.readOnly) {
      return;
    }
    emit('toggleChapter', chapterId);
  };
</script>
