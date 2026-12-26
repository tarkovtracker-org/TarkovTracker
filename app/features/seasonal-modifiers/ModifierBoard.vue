<template>
  <section
    class="border-surface-700 bg-modifier-base flex min-w-0 flex-col overflow-hidden rounded-xl border"
  >
    <header class="flex items-center justify-between gap-3 border-b px-4 py-3" :class="headerClass">
      <div>
        <h2 :id="headingId" class="font-semibold">{{ title }}</h2>
      </div>
      <UBadge color="neutral" variant="outline">{{ items.length }}</UBadge>
    </header>
    <div role="region" :aria-labelledby="headingId" class="px-2.5 pb-3">
      <p v-if="!items.length" class="text-surface-300 p-4 text-sm">
        {{ $t('page.seasonal_modifiers.empty') }}
      </p>
      <ModifierGroup
        v-for="group in groups"
        :key="group.key"
        :label="group.label"
        :count="group.entries.length"
        :selected-count="group.selectedCount"
        :collapsible="!showAll"
        :collapsed="!showAll && collapsed.has(group.id)"
        @toggle="emit('toggleGroup', group.id)"
      >
        <ModifierCard
          v-for="entry in group.entries"
          :key="entry.id"
          :entry="entry"
          :positive="positive"
          :selected="selected.has(entry.id)"
          :blocked="blocked(entry)"
          @toggle="emit('toggle', entry, $event)"
        />
      </ModifierGroup>
    </div>
  </section>
</template>
<script setup lang="ts">
  import ModifierCard from '@/features/seasonal-modifiers/ModifierCard.vue';
  import ModifierGroup from '@/features/seasonal-modifiers/ModifierGroup.vue';
  import {
    groupModifiers,
    type ModifierDisplay,
    type ModifierOrder,
  } from '@/features/seasonal-modifiers/planner';
  const props = defineProps<{
    side: 'drawbacks' | 'perks';
    items: ModifierDisplay[];
    selected: ReadonlySet<string>;
    order: ModifierOrder;
    floor: number;
    collapsed: ReadonlySet<string>;
    /** Filtered results ignore collapsed groups, so matches are never hidden. */
    showAll: boolean;
  }>();
  const emit = defineEmits<{
    toggle: [modifier: ModifierDisplay, event: Event];
    toggleGroup: [id: string];
  }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const headingId = useId();
  const positive = computed(() => props.side === 'perks');
  const title = computed(() => t(`page.seasonal_modifiers.${props.side}`));
  const headerClass = computed(() =>
    positive.value
      ? 'border-perk-line bg-perk-banner/55 text-perk-heading'
      : 'border-drawback-line bg-drawback-banner/55 text-drawback-heading'
  );
  const blocked = (entry: ModifierDisplay) =>
    !entry.archiveConflicts &&
    positive.value &&
    !props.selected.has(entry.id) &&
    props.floor + entry.netCost > 0;
  const groups = computed(() =>
    groupModifiers(props.items, props.order, locale.value)
      .filter((group) => group.entries.length)
      .map((group) => ({
        ...group,
        id: `${props.side}:${group.key}`,
        selectedCount: group.entries.filter((entry) => props.selected.has(entry.id)).length,
        label:
          typeof group.key === 'number'
            ? t(`page.seasonal_modifiers.${props.side}_points`, group.key)
            : t(`page.seasonal_modifiers.categories.${group.key}`),
      }))
  );
</script>
