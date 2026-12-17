<template>
  <tr class="hover:bg-state-hover transition-colors" :class="{ 'bg-primary-500/10': own }">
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
          <UIcon name="i-mdi-open-in-new" class="size-3 shrink-0 opacity-60" aria-hidden="true" />
        </a>
        <UBadge v-if="own" color="primary" variant="subtle" size="sm">
          {{ t('page.leaderboards.you') }}
        </UBadge>
        <ul v-if="socialLinks.length" class="flex min-w-0 flex-wrap gap-x-2">
          <li v-for="link in socialLinks" :key="link.href">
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
</template>
<script setup lang="ts">
  import { formatRelativeTime } from '@/utils/formatters';
  import { buildTarkovDevProfileUrl } from '@/utils/tarkovDevProfileSource';
  import type { PlayerSocialLink } from '@/features/leaderboards/socialLinks';
  import type { LeaderboardRanking } from '@/features/leaderboards/types';
  import type { GameMode } from '@/utils/constants';
  const props = defineProps<{
    row: LeaderboardRanking;
    socialLinks: PlayerSocialLink[];
    mode: GameMode;
    own: boolean;
    showRaids: boolean;
    dateFormat: Intl.DateTimeFormat;
    numberFormat: Intl.NumberFormat;
    formatValue: (value: number) => string;
  }>();
  const { t, locale } = useI18n({ useScope: 'global' });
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
