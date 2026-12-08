<template>
  <AppTooltip :text="mapLink ? openMapTooltip : locationTooltip">
    <NuxtLink
      v-if="mapLink"
      :to="mapLink"
      data-testid="task-card-map-link"
      :aria-label="openMapTooltip"
      class="focus-visible:ring-primary-500 inline-flex max-w-40 shrink-0 rounded-md focus:outline-hidden focus-visible:ring-2"
      @click.stop
    >
      <UBadge
        size="xs"
        color="neutral"
        variant="soft"
        :class="[badgeClass, 'hover:bg-state-hover']"
      >
        <UIcon name="i-mdi-map-marker" aria-hidden="true" class="h-3 w-3 shrink-0" />
        <span class="truncate leading-none">{{ mapName }}</span>
      </UBadge>
    </NuxtLink>
    <UBadge v-else size="xs" color="neutral" variant="soft" :class="[badgeClass, 'cursor-help']">
      <UIcon
        :name="mapName ? 'i-mdi-map-marker' : 'i-mdi-earth'"
        aria-hidden="true"
        class="h-3 w-3 shrink-0"
      />
      <span class="truncate leading-none">{{ mapName || t('page.tasks.questcard.any_map') }}</span>
    </UBadge>
  </AppTooltip>
</template>
<script setup lang="ts">
  import { resolveTaskRouteView, TASK_ROUTE_PATHS } from '@/utils/taskRouteView';
  import type { Task } from '@/types/tarkov';
  const props = defineProps<{
    task: Task;
    locationTooltip: string;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const route = useRoute();
  const badgeClass =
    'inline-flex max-w-40 shrink-0 items-center gap-1 text-[11px] leading-none transition-colors';
  const mapName = computed(() => props.task.map?.name);
  /** Off the Maps view, a quest's map badge opens that map with the quest focused. */
  const mapLink = computed(() => {
    const mapId = props.task.map?.id;
    if (!mapId || !mapName.value || resolveTaskRouteView(route.path) === 'maps') return undefined;
    return {
      path: TASK_ROUTE_PATHS.maps,
      query: { map: mapId, task: props.task.id, focus: 'map' },
    };
  });
  const openMapTooltip = computed(() =>
    t('page.tasks.questcard.open_map_tooltip', { map: mapName.value ?? '' })
  );
</script>
