<template>
  <div class="border-line-subtle rounded-md border p-3">
    <h3 class="text-surface-100 text-sm font-medium">{{ title }}</h3>
    <ul class="divide-line-subtle mt-2 divide-y text-sm">
      <li v-for="entry in entries" :key="`${entry.kind}:${entry.id}`">
        <NuxtLink
          :to="entryRoute(entry)"
          class="hover:bg-state-hover focus-visible:ring-primary-500 flex min-h-11 items-center justify-between gap-3 rounded-md px-2 py-2 focus-visible:ring-2"
        >
          <span class="grid min-w-0 gap-0.5">
            <span class="text-surface-100 font-medium">{{ entryLabel(entry) }}</span>
            <span v-if="entry.kind === 'purchase'" class="text-surface-300 text-xs">
              {{ $t('page.traders.unlocks.purchase_source', { task: entry.taskName }) }}
            </span>
          </span>
          <UIcon
            name="i-mdi-chevron-right"
            class="text-surface-400 size-4 shrink-0"
            aria-hidden="true"
          />
        </NuxtLink>
      </li>
    </ul>
  </div>
</template>
<script setup lang="ts">
  import type { TraderUnlockEntry } from '@/features/traders/traderUnlocks';
  defineProps<{ title: string; entries: TraderUnlockEntry[] }>();
  const { t } = useI18n();
  const entryRoute = (entry: TraderUnlockEntry) =>
    entry.kind === 'hideout'
      ? { path: '/hideout', query: { station: entry.stationId, module: entry.id } }
      : { path: '/tasks', query: { task: entry.kind === 'purchase' ? entry.taskId : entry.id } };
  const entryLabel = (entry: TraderUnlockEntry) =>
    entry.kind === 'hideout'
      ? t('page.traders.unlocks.hideout_upgrade', { station: entry.name, level: entry.level })
      : entry.name;
</script>
