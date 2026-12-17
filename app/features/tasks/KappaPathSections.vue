<script setup lang="ts">
  import type { KappaPathSection } from '@/features/tasks/kappaPathModel';
  import type { TraderTaskSection } from '@/features/tasks/traderTaskGroups';
  defineProps<{ sections: KappaPathSection[] }>();
  const { t } = useI18n({ useScope: 'global' });
  const taskLink = (id: string) => ({ path: '/tasks', query: { task: id } });
  const evidenceKey = {
    collector_prerequisite: 'page.tasks.graph.kappa_prerequisite',
    catalog: 'page.tasks.graph.kappa_catalog_tag',
  };
  const traderSummary = (total: number, completed: number) =>
    total
      ? t('page.tasks.graph.kappa_prerequisite_count', { completed, total })
      : t('page.tasks.graph.kappa_catalog_only');
  const SECTION_LEVELS: Partial<Record<TraderTaskSection, number>> = {
    ll1: 1,
    ll2: 2,
    ll3: 3,
    ll4: 4,
  };
  const sectionTitle = (section: TraderTaskSection) => {
    const level = SECTION_LEVELS[section];
    return level
      ? t('page.tasks.trader_sections.loyalty_level', { level })
      : t(`page.tasks.trader_sections.${section}`);
  };
</script>
<template>
  <section class="space-y-2" aria-labelledby="kappa-groups-title">
    <h3 id="kappa-groups-title" class="text-surface-100 font-semibold">
      {{ t('page.tasks.graph.kappa_groups_title') }}
    </h3>
    <p class="text-surface-400 max-w-3xl text-sm">
      {{ t('page.tasks.graph.kappa_groups_hint') }}
    </p>
    <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <section
        v-for="group in sections"
        :key="group.section"
        :data-testid="`kappa-group-${group.section}`"
        class="bg-surface-900 border-line rounded-lg border p-3"
      >
        <h4 class="text-primary-300 mb-2 text-sm font-semibold">
          {{ sectionTitle(group.section) }}
        </h4>
        <details
          v-for="trader in group.traders"
          :key="trader.traderId ?? 'unassigned'"
          class="border-line border-t py-2"
        >
          <summary class="text-surface-100 cursor-pointer text-sm">
            {{ trader.traderName || t('page.tasks.trader_sections.other') }}
            <span class="text-surface-300 ml-1 text-xs">
              {{ traderSummary(trader.requiredCount, trader.completedCount) }}
            </span>
          </summary>
          <ul class="mt-2 space-y-1.5">
            <li v-for="entry in trader.tasks" :key="entry.task.id" class="text-sm">
              <NuxtLink :to="taskLink(entry.task.id)" class="text-primary-300 underline">
                {{ entry.task.name || entry.task.id }}
              </NuxtLink>
              <span class="text-surface-400 ml-1 text-xs">
                {{ t(evidenceKey[entry.evidence]) }}
              </span>
              <span v-if="entry.complete" class="text-success-400 ml-1 text-xs">
                {{ t('common.completed') }}
              </span>
            </li>
          </ul>
        </details>
      </section>
    </div>
  </section>
</template>
