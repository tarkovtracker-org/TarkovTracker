<template>
  <div class="border-default overflow-x-auto rounded-lg border">
    <table class="w-full text-left text-sm">
      <thead class="bg-elevated">
        <tr>
          <th scope="col" class="px-2 py-3 sm:px-4">{{ t('page.leaderboards.rank') }}</th>
          <th scope="col" class="px-2 py-3 sm:px-4">{{ t('page.leaderboards.player') }}</th>
          <th
            scope="col"
            class="px-2 py-3 text-right sm:px-4"
            :aria-sort="sortOrder === 'asc' ? 'ascending' : 'descending'"
          >
            {{ t(`page.leaderboards.metrics.${metric}`) }}
          </th>
          <th scope="col" class="hidden px-4 py-3 text-right sm:table-cell">
            {{ t('page.leaderboards.profile_updated') }}
          </th>
        </tr>
      </thead>
      <tbody class="divide-default divide-y">
        <tr v-for="row in rows" :key="row.id" :class="{ 'bg-primary/10': row.rank === 1 }">
          <td class="px-2 py-2 font-medium tabular-nums sm:px-4">{{ row.rank }}</td>
          <td class="px-2 py-2 sm:px-4">
            <div class="font-ui flex items-baseline gap-x-2.5 max-[360px]:flex-wrap">
              <a
                :href="buildTarkovDevProfileUrl(row.id, mode)"
                class="text-primary inline-flex min-h-8 items-center font-medium hover:underline focus-visible:underline"
                target="_blank"
                rel="noopener noreferrer"
              >
                {{ row.name }}
              </a>
              <ul v-if="socialLinks.has(row.id)" class="flex flex-wrap items-baseline gap-x-2.5">
                <li v-for="link in socialLinks.get(row.id)" :key="link.href">
                  <a
                    :href="link.href"
                    :aria-label="
                      t('page.leaderboards.social_link', {
                        platform: link.platform,
                        handle: link.handle,
                      })
                    "
                    class="group text-muted hover:text-primary focus-visible:text-primary inline-flex min-h-8 items-center gap-1 text-xs whitespace-nowrap hover:underline focus-visible:underline"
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
          <td class="px-2 py-2 text-right font-semibold tabular-nums sm:px-4">
            {{ formatValue(row.value) }}
          </td>
          <td class="text-muted hidden px-4 py-2 text-right whitespace-nowrap sm:table-cell">
            {{ dateFormat.format(row.updated) }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
<script setup lang="ts">
  import { buildTarkovDevProfileUrl } from '@/utils/tarkovDevProfileUrl';
  import type { PlayerSocialLink } from '@/features/leaderboards/socialLinks';
  import type { LeaderboardRanking, LeaderboardSortOrder } from '@/features/leaderboards/types';
  import type { GameMode } from '@/utils/constants';
  defineProps<{
    rows: LeaderboardRanking[];
    socialLinks: ReadonlyMap<number, PlayerSocialLink[]>;
    mode: GameMode;
    metric: string;
    sortOrder: LeaderboardSortOrder;
    dateFormat: Intl.DateTimeFormat;
    formatValue: (value: number) => string;
  }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
