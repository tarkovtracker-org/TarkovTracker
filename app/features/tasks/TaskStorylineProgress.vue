<template>
  <details
    v-if="chapters.length"
    class="bg-surface-800/50 border-line-subtle rounded-lg border"
    data-testid="task-storyline-progress"
    @toggle="toggleProgress"
  >
    <summary class="cursor-pointer rounded-lg px-3 py-2.5 text-sm">
      <span class="text-surface-100 font-semibold">{{ t('page.tasks.storyline.title') }}</span>
      <span class="text-surface-400 ms-2">
        {{ t('page.tasks.storyline.available_count', { count: availableCount }) }}
      </span>
    </summary>
    <div v-if="isOpen" class="border-line-subtle divide-line-subtle divide-y border-t">
      <details
        v-for="{ chapter, entries } in chapters"
        :key="chapter.id"
        @toggle="toggleChapter(chapter.id, $event)"
      >
        <summary class="cursor-pointer px-3 py-2 text-sm">
          <span class="text-surface-100 font-medium wrap-anywhere">{{ chapter.name }}</span>
          <span class="text-surface-400 ms-2 text-xs">
            {{
              t('page.tasks.storyline.chapter_progress', {
                completed: chapter.mainObjectiveCompleted,
                total: chapter.mainObjectiveTotal,
              })
            }}
          </span>
        </summary>
        <ul v-if="openChapters.has(chapter.id)" class="px-3 pb-2">
          <li v-for="{ objective, status } in entries" :key="objective.id">
            <NuxtLink
              :to="{ path: '/storyline', query: { chapter: chapter.id, objective: objective.id } }"
              class="hover:bg-surface-700/50 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded px-3 py-2 text-sm"
            >
              <span class="text-surface-100 min-w-0 wrap-anywhere">
                {{ objective.description }}
              </span>
              <span class="text-xs" :class="statusClasses[status]">
                {{ t(statusKeys[status]) }}
              </span>
            </NuxtLink>
          </li>
        </ul>
      </details>
    </div>
  </details>
</template>
<script setup lang="ts">
  import { useStorylineChapters } from '@/composables/useStorylineChapters';
  import { storyMapProgress } from '@/features/storyline/mapProgress';
  import { isAutomaticStoryObjective } from '@/utils/storyline/objectives';
  import type { StorylineNormalizedChapterView } from '@/composables/useStorylineChapters';
  const statusKeys = {
    available: 'page.tasks.storyline.available',
    locked: 'page.tasks.storyline.locked',
    uncertain: 'page.tasks.storyline.uncertain',
    completed: 'page.tasks.storyline.completed',
    unrecorded: 'page.tasks.storyline.unrecorded',
    excluded: 'page.tasks.storyline.excluded',
  } as const;
  const statusClasses = {
    available: 'text-primary-400',
    locked: 'text-surface-400',
    uncertain: 'text-warning-400',
    completed: 'text-success-400',
    unrecorded: 'text-surface-400',
    excluded: 'text-surface-400',
  } as const;
  const props = withDefaults(defineProps<{ visible?: boolean }>(), { visible: true });
  const { t } = useI18n({ useScope: 'global' });
  const { normalizedChapters } = useStorylineChapters();
  const isOpen = ref(false);
  const openChapters = reactive(new Set<string>());
  const progress = computed(() =>
    storyMapProgress(normalizedChapters.value)
      .filter(({ objective }) => !isAutomaticStoryObjective(objective))
      .map(({ chapter, objective, status }) => ({
        chapter,
        objective,
        status: status === 'completed' && !objective.complete ? ('unrecorded' as const) : status,
      }))
  );
  const availableCount = computed(
    () => progress.value.filter(({ status }) => status === 'available').length
  );
  const chapters = computed(() => {
    if (!props.visible) return [];
    const grouped = new Map<StorylineNormalizedChapterView, typeof progress.value>();
    for (const entry of progress.value) {
      const entries = grouped.get(entry.chapter) ?? [];
      entries.push(entry);
      grouped.set(entry.chapter, entries);
    }
    return Array.from(grouped, ([chapter, entries]) => ({ chapter, entries }));
  });
  function toggleProgress(event: Event) {
    isOpen.value = (event.currentTarget as HTMLDetailsElement).open;
    if (!isOpen.value) openChapters.clear();
  }
  function toggleChapter(chapterId: string, event: Event) {
    if ((event.currentTarget as HTMLDetailsElement).open) openChapters.add(chapterId);
    else openChapters.delete(chapterId);
  }
</script>
