<template>
  <div>
    <UAlert
      v-if="!stationProgress.length"
      icon="i-mdi-home-off-outline"
      color="neutral"
      variant="soft"
      :title="emptyTitle"
    />
    <div v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <div
        v-for="station in stationProgress"
        :key="station.id"
        class="bg-surface-900 border-line rounded-lg border p-3"
      >
        <div class="mb-2 flex items-center gap-2">
          <NuxtImg
            v-if="station.imageLink"
            :src="station.imageLink"
            :alt="station.name"
            width="32"
            height="32"
            sizes="32px"
            class="h-8 w-8 rounded-md"
          />
          <div v-else class="bg-surface-800 flex h-8 w-8 items-center justify-center rounded-md">
            <UIcon name="i-mdi-home-city-outline" class="text-surface-400 h-5 w-5" />
          </div>
          <div class="min-w-0 flex-1">
            <div class="text-surface-100 truncate text-sm font-semibold">
              {{ station.name }}
            </div>
            <div class="text-surface-400 text-xs">
              {{ t('common.level', 'Level') }} {{ station.completed }}/{{ station.total }}
            </div>
          </div>
          <UIcon
            v-if="station.complete"
            name="i-mdi-check-circle"
            class="text-success-400 h-5 w-5 shrink-0"
          />
        </div>
        <div class="bg-surface-800/60 h-1.5 overflow-hidden rounded-full">
          <div
            class="h-full rounded-full transition-[width] duration-300"
            :class="station.barClass"
            :style="{ width: `${station.percentage.toFixed(2)}%` }"
          ></div>
        </div>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { calculatePercentageNum } from '@/utils/formatters';
  import type { HideoutStation } from '@/types/tarkov';
  interface Props {
    hideoutStations?: HideoutStation[];
    hideoutCatalogStatus: string;
    hideoutModuleCompletionState: Record<string, boolean>;
  }
  const props = defineProps<Props>();
  const { t } = useI18n({ useScope: 'global' });
  const emptyTitle = computed(() =>
    props.hideoutStations ? t('page.profile.no_hideout') : props.hideoutCatalogStatus
  );
  interface StationProgress {
    id: string;
    name: string;
    imageLink: string | undefined;
    completed: number;
    total: number;
    /** Every level is built; a station without levels never counts as complete. */
    complete: boolean;
    barClass: string;
    percentage: number;
  }
  const isStationComplete = (completed: number, total: number): boolean =>
    completed >= total && total > 0;
  const countCompletedLevels = (levels: HideoutStation['levels']): number =>
    levels.filter(
      (level) => Boolean(level?.id) && props.hideoutModuleCompletionState[level.id] === true
    ).length;
  const stationProgress = computed<StationProgress[]>(() =>
    (props.hideoutStations ?? []).map((station) => {
      const levels = station.levels ?? [];
      const completed = countCompletedLevels(levels);
      const complete = isStationComplete(completed, levels.length);
      return {
        id: station.id,
        name: station.name || t('common.hideout', 'Hideout'),
        imageLink: station.imageLink,
        completed,
        total: levels.length,
        complete,
        barClass: complete ? 'bg-success-500/70' : 'bg-warning-500/70',
        percentage: calculatePercentageNum(completed, levels.length),
      };
    })
  );
</script>
