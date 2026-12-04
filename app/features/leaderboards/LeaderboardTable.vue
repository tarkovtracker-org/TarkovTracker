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
          <template v-if="state === 'loading'">
            <tr v-for="index in skeletonRows" :key="`skeleton-${index}`" aria-hidden="true">
              <td class="px-2 py-3 sm:px-3">
                <div
                  class="bg-surface-700/60 ml-auto h-3 w-6 animate-pulse rounded-sm motion-reduce:animate-none"
                />
              </td>
              <td class="px-2 py-3 sm:px-3">
                <div
                  class="bg-surface-700/60 h-3 animate-pulse rounded-sm motion-reduce:animate-none"
                  :class="NAME_SKELETON_WIDTHS[index % NAME_SKELETON_WIDTHS.length]"
                />
              </td>
              <td v-if="showRaids" class="hidden px-2 py-3 sm:table-cell sm:px-3">
                <div
                  class="bg-surface-700/60 ml-auto h-3 w-10 animate-pulse rounded-sm motion-reduce:animate-none"
                />
              </td>
              <td class="px-2 py-3 sm:px-3">
                <div
                  class="bg-surface-700/60 ml-auto h-3 w-12 animate-pulse rounded-sm motion-reduce:animate-none"
                />
              </td>
              <td class="hidden px-3 py-3 lg:table-cell">
                <div
                  class="bg-surface-700/60 ml-auto h-3 w-14 animate-pulse rounded-sm motion-reduce:animate-none"
                />
              </td>
            </tr>
          </template>
          <tr v-else-if="state !== 'ready'">
            <td :colspan="columnCount" class="px-4 py-10">
              <div class="flex flex-col items-center gap-3 text-center">
                <UIcon
                  :name="
                    state === 'error' ? 'i-mdi-cloud-alert-outline' : 'i-mdi-account-search-outline'
                  "
                  class="text-muted size-8"
                  aria-hidden="true"
                />
                <div class="space-y-1">
                  <p class="text-surface-100 text-sm font-medium">{{ noticeTitle }}</p>
                  <p v-if="noticeDescription" class="text-surface-400 text-xs">
                    {{ noticeDescription }}
                  </p>
                </div>
                <UButton
                  v-if="noticeAction"
                  color="neutral"
                  variant="soft"
                  size="sm"
                  :icon="state === 'error' ? 'i-mdi-refresh' : 'i-mdi-close'"
                  :label="noticeAction"
                  @click="state === 'error' ? emit('retry') : emit('clearSearch')"
                />
              </div>
            </td>
          </tr>
          <tr
            v-for="row in rows"
            v-else
            :key="row.id"
            class="hover:bg-state-hover transition-colors"
            :class="{ 'bg-primary-500/10': isOwnRow(row) }"
          >
            <td class="px-2 py-1.5 text-right align-middle tabular-nums sm:px-3">
              <span :class="rankClasses(row.rank)">
                {{ numberFormat.format(row.rank) }}
              </span>
            </td>
            <td class="min-w-0 px-2 py-1.5 align-middle sm:px-3">
              <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                <a
                  :href="profileUrl(row.id)"
                  class="text-primary inline-flex min-w-0 items-center gap-1 font-medium hover:underline focus-visible:underline"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span class="truncate">{{ row.name }}</span>
                  <UIcon
                    name="i-mdi-open-in-new"
                    class="size-3 shrink-0 opacity-60"
                    aria-hidden="true"
                  />
                </a>
                <UBadge v-if="isOwnRow(row)" color="primary" variant="subtle" size="sm">
                  {{ t('page.leaderboards.you') }}
                </UBadge>
                <ul v-if="socialLinks.has(row.id)" class="flex min-w-0 flex-wrap gap-x-2">
                  <li v-for="link in socialLinks.get(row.id)" :key="link.href">
                    <a
                      :href="link.href"
                      :aria-label="
                        t('page.leaderboards.social_link', {
                          platform: link.platform,
                          handle: link.handle,
                        })
                      "
                      class="group text-muted hover:text-primary focus-visible:text-primary inline-flex items-center gap-1 text-xs whitespace-nowrap hover:underline focus-visible:underline"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <UIcon
                        :name="link.icon"
                        class="text-twitch/75 group-hover:text-twitch group-focus-visible:text-twitch size-3 shrink-0"
                        aria-hidden="true"
                      />
                      {{ link.handle }}
                    </a>
                  </li>
                </ul>
              </div>
            </td>
            <td
              v-if="showRaids"
              class="text-muted hidden px-2 py-1.5 text-right align-middle text-xs tabular-nums sm:table-cell sm:px-3"
            >
              {{ row.raids === undefined ? '—' : numberFormat.format(row.raids) }}
            </td>
            <td class="px-2 py-1.5 text-right align-middle font-semibold tabular-nums sm:px-3">
              {{ formatValue(row.value) }}
            </td>
            <td
              class="text-muted hidden px-3 py-1.5 text-right align-middle text-xs whitespace-nowrap lg:table-cell"
            >
              <time :datetime="isoDate(row.updated)" :title="exactDate(row.updated)">
                {{ relativeDate(row.updated) }}
              </time>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { formatRelativeTime } from '@/utils/formatters';
  import { buildTarkovDevProfileUrl } from '@/utils/tarkovDevProfileUrl';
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
  const { t, locale } = useI18n({ useScope: 'global' });
  const skeletonRows = 12;
  /** The raid counter repeats the ranked value on the raids board. */
  const showRaids = computed(() => props.metric !== 'raids');
  const columnCount = computed(() => (showRaids.value ? 5 : 4));
  /** Varying widths keep the placeholder from reading as a progress bar. */
  const NAME_SKELETON_WIDTHS = ['w-40', 'w-28', 'w-52', 'w-36', 'w-32', 'w-44'];
  const sortLabel = computed(() =>
    props.sortOrder === 'asc' ? t('page.leaderboards.sort_desc') : t('page.leaderboards.sort_asc')
  );
  const isOwnRow = (row: LeaderboardRanking) =>
    props.ownPlayerId !== null && row.id === props.ownPlayerId;
  const profileUrl = (id: number) => buildTarkovDevProfileUrl(id, props.mode);
  /** Top three ranks carry a themed tone that stays legible in the light palette. */
  const rankClasses = (rank: number): string => {
    const base =
      'inline-flex min-w-7 justify-end rounded-sm border px-1.5 py-0.5 text-xs font-bold tabular-nums';
    if (rank === 1) return `${base} border-warning-500/40 bg-warning-500/15 text-warning-300`;
    if (rank === 2) return `${base} border-surface-500/50 bg-surface-600/25 text-surface-100`;
    if (rank === 3) return `${base} border-primary-500/40 bg-primary-500/10 text-primary-300`;
    return 'text-muted text-xs';
  };
  const isoDate = (timestamp: number) => new Date(timestamp).toISOString();
  const exactDate = (timestamp: number) => props.dateFormat.format(timestamp);
  const relativeDate = (timestamp: number) =>
    formatRelativeTime(timestamp, Date.now(), locale.value);
</script>
