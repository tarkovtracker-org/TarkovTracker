<template>
  <section class="space-y-4">
    <h2 class="text-surface-400 text-sm font-semibold tracking-wide uppercase">
      {{ group.month }}
    </h2>
    <div class="space-y-3">
      <article
        v-for="(entry, index) in group.entries"
        :key="`${entry.date}-${index}`"
        class="bg-surface-900/60 border-line-subtle rounded-xl border p-4"
      >
        <div class="mb-3 flex flex-wrap items-center gap-2">
          <time class="text-surface-300 text-sm font-medium">
            {{ formatDate(entry.date) }}
          </time>
          <span
            v-if="entry.label"
            class="bg-primary-500/20 text-primary-300 rounded px-2 py-0.5 text-xs font-medium"
          >
            {{ entry.label }}
          </span>
          <span
            v-if="entry.stats"
            class="text-surface-500 ml-auto flex items-center gap-1.5 font-mono text-xs"
          >
            <span class="text-success-400">+{{ formatNumber(entry.stats.additions) }}</span>
            <span class="text-surface-600">/</span>
            <span class="text-error-400">-{{ formatNumber(entry.stats.deletions) }}</span>
          </span>
        </div>
        <ul class="space-y-2">
          <li
            v-for="(bullet, bulletIndex) in entry.bullets"
            :key="bulletIndex"
            class="flex items-start gap-2"
          >
            <UBadge
              :color="bulletBadge(bullet).color"
              variant="subtle"
              size="xs"
              class="mt-0.5 shrink-0"
            >
              {{ t(bulletBadge(bullet).labelKey) }}
            </UBadge>
            <span class="text-surface-200 flex-1 text-sm">
              {{ stripChangelogBulletVerb(changelogBulletText(bullet)) }}
            </span>
            <span
              v-if="changelogBulletStats(bullet)"
              class="text-surface-500 shrink-0 font-mono text-[10px]"
            >
              <span class="text-success-500 light:text-success-800">
                +{{ changelogBulletStats(bullet)?.additions }}
              </span>
              <span class="text-surface-600">/</span>
              <span class="text-error-500 light:text-error-800">
                -{{ changelogBulletStats(bullet)?.deletions }}
              </span>
            </span>
          </li>
        </ul>
      </article>
    </div>
  </section>
</template>
<script setup lang="ts">
  import {
    changelogBulletKind,
    changelogBulletStats,
    changelogBulletText,
    stripChangelogBulletVerb,
    type ChangelogBulletKind,
  } from '@/utils/changelog';
  import type { ChangelogBullet, ChangelogItem } from '@/types/changelog';
  defineProps<{ group: { month: string; entries: ChangelogItem[] } }>();
  const { locale, t } = useI18n({ useScope: 'global' });
  type BadgeColor = 'success' | 'error' | 'info' | 'warning' | 'neutral';
  const BULLET_BADGES: Readonly<
    Record<ChangelogBulletKind, { color: BadgeColor; labelKey: string }>
  > = {
    added: { color: 'success', labelKey: 'page.changelog.types.added' },
    fixed: { color: 'error', labelKey: 'page.changelog.types.fixed' },
    improved: { color: 'info', labelKey: 'page.changelog.types.improved' },
    updated: { color: 'warning', labelKey: 'page.changelog.types.updated' },
    changed: { color: 'neutral', labelKey: 'page.changelog.types.changed' },
  };
  const bulletBadge = (bullet: ChangelogBullet) =>
    BULLET_BADGES[changelogBulletKind(changelogBulletText(bullet))];
  const formatDate = (date: string): string => {
    if (!date) return '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
    const parsed = new Date(`${date}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) return '';
    return parsed.toLocaleDateString(locale.value, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  };
  const formatNumber = (num: number): string => {
    if (num >= 1000) {
      return `${(num / 1000).toFixed(1)}k`;
    }
    return String(num);
  };
</script>
