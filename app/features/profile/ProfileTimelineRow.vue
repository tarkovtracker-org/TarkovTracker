<template>
  <article class="border-line relative ml-1 flex items-start gap-2 border-l py-2 pl-4">
    <span class="absolute top-5 -left-1 size-2 rounded-full" :class="nodes[event.tone]"></span>
    <img
      v-if="event.portrait"
      :src="event.portrait"
      alt=""
      class="size-8 shrink-0 rounded-md object-cover"
    />
    <div
      v-else
      class="flex h-8 w-8 shrink-0 items-center justify-center rounded-md"
      :class="timelineToneClasses[event.tone].chip"
    >
      <UIcon :name="event.icon" class="h-4 w-4" :class="timelineToneClasses[event.tone].icon" />
    </div>
    <div class="min-w-0 flex-1">
      <div class="text-surface-100 text-sm font-medium break-words">
        {{ event.title }}
      </div>
      <div class="text-surface-400 flex flex-wrap gap-x-2 text-xs">
        <span class="break-words">{{ event.subtitle }}</span>
        <span class="text-surface-300 tabular-nums sm:hidden">
          {{ formatDateTime(event.timestamp) }}
        </span>
      </div>
      <details v-if="event.children?.length" class="mt-1 text-xs">
        <summary
          class="bg-info-500/10 text-info-300 hover:bg-info-500/20 w-fit cursor-pointer rounded-full px-2 py-2 sm:py-1"
        >
          {{ t('page.profile.activity_objectives', event.children.length) }}
        </summary>
        <ul class="text-surface-300 mt-2 list-disc space-y-1 pl-4 break-words">
          <li v-for="child in event.children" :key="child.key">{{ child.title }}</li>
        </ul>
      </details>
    </div>
    <div class="text-surface-300 hidden shrink-0 text-xs tabular-nums sm:block">
      {{ formatDateTime(event.timestamp) }}
    </div>
  </article>
</template>
<script setup lang="ts">
  import type { groupedActivity } from '@/features/profile/profileTimeline';
  import type { TimelineTone } from '@/features/profile/profileTypes';
  interface Props {
    event: ReturnType<typeof groupedActivity>[number];
    timelineToneClasses: Record<TimelineTone, { chip: string; icon: string }>;
    formatDateTime: (timestamp: number) => string;
  }
  defineProps<Props>();
  const { t } = useI18n({ useScope: 'global' });
  const nodes = {
    success: 'bg-success-500',
    primary: 'bg-warning-500',
    info: 'bg-info-500',
    error: 'bg-error-500',
  };
</script>
