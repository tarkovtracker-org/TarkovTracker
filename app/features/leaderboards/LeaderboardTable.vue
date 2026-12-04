<template>
  <div class="border-default overflow-hidden rounded-lg border">
    <div
      class="max-h-[min(72dvh,46rem)] overflow-auto overscroll-contain"
      :aria-busy="state === 'loading' ? 'true' : undefined"
    >
      <table class="w-full table-fixed text-left text-sm">
        <caption class="sr-only">{{ caption }}</caption>
        <thead class="bg-elevated text-muted sticky top-0 z-10">
          <tr>
            <th
              scope="col"
              class="border-line w-14 border-b px-2 py-2 text-right font-medium sm:w-[6%] sm:px-3"
            >
              {{ t('page.leaderboards.rank') }}
            </th>
            <th scope="col" class="border-line border-b px-2 py-2 font-medium sm:w-[46%] sm:px-3">
              {{ t('page.leaderboards.player') }}
            </th>
            <th
              v-if="showRaids"
              scope="col"
              class="border-line hidden w-20 border-b px-2 py-2 text-right font-medium sm:table-cell sm:w-[9%] sm:px-3"
              :aria-label="t('page.leaderboards.metrics.raids')"
            >
              {{ t('page.leaderboards.metrics.raids') }}
            </th>
            <th
              scope="col"
              class="border-line w-24 border-b px-2 py-2 text-right font-medium sm:w-[19%] sm:px-3"
              :aria-sort="sortOrder === 'asc' ? 'ascending' : 'descending'"
            >
              <button
                v-if="sortable"
                type="button"
                class="text-muted hover:text-highlighted focus-visible:outline-primary inline-flex max-w-full cursor-pointer items-center gap-1 rounded-sm py-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                :aria-label="sortLabel"
                :title="sortLabel"
                @click="emit('toggleSort')"
              >
                <span class="truncate">{{ metricLabel }}</span>
                <UIcon
                  :name="sortOrder === 'asc' ? 'i-mdi-arrow-up' : 'i-mdi-arrow-down'"
                  class="size-3.5 shrink-0"
                  aria-hidden="true"
                />
              </button>
              <span
                v-else
                :title="t('page.leaderboards.asc_unavailable')"
                class="inline-flex max-w-full items-center"
              >
                <span class="truncate">{{ metricLabel }}</span>
              </span>
            </th>
            <th
              scope="col"
              class="border-line hidden w-28 border-b px-3 py-2 text-right font-medium sm:w-[20%] lg:table-cell"
            >
              {{ t('page.leaderboards.profile_updated') }}
            </th>
          </tr>
        </thead>
        <tbody class="divide-default divide-y">
          <LeaderboardTableStatus
            v-if="state !== 'ready'"
            :state="state"
            :show-raids="showRaids"
            :column-count="columnCount"
            :notice-title="noticeTitle"
            :notice-description="noticeDescription"
            :notice-action="noticeAction"
            @retry="emit('retry')"
            @clear-search="emit('clearSearch')"
          />
          <LeaderboardRow
            v-for="row in rows"
            v-else
            :key="row.id"
            :row="row"
            :social-links="socialLinks.get(row.id) ?? []"
            :mode="mode"
            :own="row.id === ownPlayerId"
            :show-raids="showRaids"
            :date-format="dateFormat"
            :number-format="numberFormat"
            :format-value="formatValue"
          />
        </tbody>
      </table>
    </div>
  </div>
</template>
<script setup lang="ts">
  import LeaderboardRow from '@/features/leaderboards/LeaderboardRow.vue';
  import LeaderboardTableStatus from '@/features/leaderboards/LeaderboardTableStatus.vue';
  import type { PlayerSocialLink } from '@/features/leaderboards/socialLinks';
  import type {
    LeaderboardRanking,
    LeaderboardSortOrder,
    LeaderboardTableState,
  } from '@/features/leaderboards/types';
  import type { GameMode } from '@/utils/constants';
  const props = withDefaults(
    defineProps<{
      /** Board title announced with the table. */
      caption: string;
      rows: LeaderboardRanking[];
      socialLinks: ReadonlyMap<number, PlayerSocialLink[]>;
      mode: GameMode;
      metric: string;
      metricLabel: string;
      sortOrder: LeaderboardSortOrder;
      /** True only when the manifest publishes an ascending board for this metric. */
      sortable: boolean;
      dateFormat: Intl.DateTimeFormat;
      formatValue: (value: number) => string;
      state: LeaderboardTableState;
      numberFormat: Intl.NumberFormat;
      noticeTitle?: string;
      noticeDescription?: string;
      noticeAction?: string;
      /** The signed-in player's Tarkov ID, when the account is linked. */
      ownPlayerId?: number | null;
    }>(),
    {
      noticeTitle: undefined,
      noticeDescription: undefined,
      noticeAction: undefined,
      ownPlayerId: null,
    }
  );
  const emit = defineEmits<{
    toggleSort: [];
    clearSearch: [];
    retry: [];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  /** The raid counter repeats the ranked value on the raids board. */
  const showRaids = computed(() => props.metric !== 'raids');
  const columnCount = computed(() => (showRaids.value ? 5 : 4));
  const sortLabel = computed(() =>
    props.sortOrder === 'asc' ? t('page.leaderboards.sort_desc') : t('page.leaderboards.sort_asc')
  );
</script>
