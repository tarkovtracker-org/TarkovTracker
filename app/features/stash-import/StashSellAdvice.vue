<template>
  <section
    class="bg-surface-850 border-surface-700 shrink-0 rounded-md border p-3"
    :aria-labelledby="headingId"
    data-testid="stash-sell-advice"
  >
    <div class="flex items-center justify-between gap-2">
      <h3
        :id="headingId"
        class="text-surface-50 flex min-w-0 items-center gap-2 text-sm font-semibold"
      >
        <UIcon
          name="i-mdi-clipboard-list-outline"
          class="text-surface-400 size-5"
          aria-hidden="true"
        />
        {{ $t(headingKey) }}
        <span
          v-if="ready"
          class="bg-surface-800 text-surface-300 rounded px-1.5 py-0.5 text-xs tabular-nums"
          :aria-label="summary"
          aria-live="polite"
        >
          {{ groups.length }}
        </span>
        <AppTooltip
          :text="$t('stash_import.sell_scope', { mode: modeLabel })"
          :ui="{ content: 'h-auto max-w-sm whitespace-normal p-2 text-xs' }"
        >
          <button
            type="button"
            class="text-surface-400 hover:text-surface-100 inline-flex size-5 shrink-0 items-center justify-center leading-none"
            :aria-label="$t('stash_import.sell_scope', { mode: modeLabel })"
          >
            <UIcon name="i-mdi-information-outline" class="size-4" />
          </button>
        </AppTooltip>
      </h3>
      <button
        v-if="collapsible && hasList"
        type="button"
        class="text-surface-300 hover:text-surface-50 flex shrink-0 items-center gap-1 text-xs"
        :aria-controls="listId"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        {{ $t(expanded ? 'stash_import.hide_unneeded' : 'stash_import.show_unneeded') }}
        <UIcon :name="expanded ? 'i-mdi-chevron-up' : 'i-mdi-chevron-down'" class="size-4" />
      </button>
    </div>
    <p v-if="!hasList" class="text-surface-300 mt-1 text-xs" aria-live="polite">
      {{ summary }}
    </p>
    <p v-if="incompleteTasks?.length" class="text-surface-400 mt-1 text-xs">
      {{
        $t('stash_import.sell_incomplete_tasks', { tasks: incompleteTasks.slice(0, 3).join(', ') })
      }}
    </p>
    <ul
      v-if="hasList"
      v-show="expanded"
      :id="listId"
      class="mt-2 grid max-h-40 grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-1.5 overflow-y-auto"
    >
      <StashSellAdviceItem
        v-for="group in groups"
        :key="group.itemId"
        :group="group"
        :bitmap="bitmap"
      />
    </ul>
  </section>
</template>
<script setup lang="ts">
  import AppTooltip from '@/components/ui/AppTooltip.vue';
  import StashSellAdviceItem from '@/features/stash-import/StashSellAdviceItem.vue';
  import type { SellGroup } from '@/features/stash-import/sellAdvice';
  const props = defineProps<{
    groups: SellGroup[];
    ready: boolean;
    incompleteTasks?: string[];
    modeLabel: string;
    bitmap?: ImageBitmap;
    collapsible?: boolean;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const summary = computed(() => {
    if (props.ready) {
      const count = props.groups.length;
      return count ? t('stash_import.sell_summary', count) : t('stash_import.sell_empty');
    }
    if (props.incompleteTasks?.length)
      return t('stash_import.sell_incomplete', props.incompleteTasks.length);
    return t('stash_import.sell_unavailable');
  });
  const headingId = useId();
  const listId = useId();
  // Only a collapsible list has a toggle, so the others stay open.
  const expanded = ref(!props.collapsible);
  const hasList = computed(() => props.ready && props.groups.length > 0);
  // The list heading states a result, so it waits until requirements are known.
  const headingKey = computed(() =>
    props.ready ? 'stash_import.sell_heading' : 'stash_import.sell_heading_pending'
  );
</script>
