<template>
  <div class="ms-auto">
    <p role="status" class="sr-only">{{ message }}</p>
    <UPopover v-if="net !== 0" :content="{ side: 'top', align: 'end' }">
      <button type="button" class="cursor-pointer hover:brightness-110" :class="[pill, tone]">
        <span :class="dot" aria-hidden="true" />
        {{ label }}
        <UIcon name="i-mdi-chevron-up" class="size-4 shrink-0" aria-hidden="true" />
      </button>
      <template #content="{ close }">
        <div class="max-h-[50vh] w-80 max-w-[85vw] overflow-auto p-3 text-sm">
          <p class="font-semibold">{{ message }}</p>
          <p class="text-surface-300 mt-1">{{ advice }}</p>
          <template v-if="suggestedNames.length">
            <ul class="my-2 max-h-36 list-inside list-disc overflow-y-auto">
              <li v-for="name in suggestedNames" :key="name">{{ name }}</li>
            </ul>
            <UButton
              size="sm"
              variant="soft"
              :label="t('page.seasonal_modifiers.add_suggestions')"
              @click="
                emit('apply');
                close();
              "
            />
          </template>
        </div>
      </template>
    </UPopover>
    <div v-else :class="[pill, tone]" aria-hidden="true">
      <span :class="dot" />
      {{ label }}
    </div>
  </div>
</template>
<script setup lang="ts">
  import type { ModifierDisplay } from '@/features/seasonal-modifiers/planner';
  const props = defineProps<{
    net: number;
    empty: boolean;
    /** The picks include modifiers that cannot be combined. */
    conflicted: boolean;
    suggestion: { closest: number; additions: ModifierDisplay[] };
  }>();
  const emit = defineEmits<{ apply: [] }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const pill =
    'flex items-center gap-1.5 rounded-md border px-2 py-2 text-xs font-bold tracking-wide uppercase sm:gap-2 sm:px-4 sm:py-2.5 sm:text-sm';
  const dot = 'size-2 shrink-0 rounded-full bg-current shadow-[0_0_10px_currentColor]';
  const states = {
    empty: {
      label: 'page.seasonal_modifiers.status_empty',
      message: 'page.seasonal_modifiers.status_empty',
      tone: 'border-surface-600 text-surface-300 bg-surface-800/60',
    },
    balanced: {
      label: 'page.seasonal_modifiers.status_balanced',
      message: 'page.seasonal_modifiers.balanced',
      tone: 'border-perk text-perk bg-perk/15',
    },
    spare: {
      label: 'page.seasonal_modifiers.status_spare',
      message: 'page.seasonal_modifiers.spare',
      tone: 'border-warning-500 text-warning-300 bg-warning-500/15',
    },
    over: {
      label: 'page.seasonal_modifiers.status_over',
      message: 'page.seasonal_modifiers.over_budget',
      tone: 'border-drawback text-drawback-points bg-drawback/15',
    },
    conflict: {
      label: 'page.seasonal_modifiers.status_conflict',
      message: 'page.seasonal_modifiers.status_conflict',
      tone: 'border-warning-500 text-warning-300 bg-warning-500/15',
    },
  } as const;
  const state = computed(() => {
    if (props.conflicted) return states.conflict;
    if (props.net > 0) return states.over;
    if (props.net < 0) return states.spare;
    return props.empty ? states.empty : states.balanced;
  });
  const tone = computed(() => state.value.tone);
  const points = computed(() => Math.abs(props.net));
  const label = computed(() => t(state.value.label, points.value));
  const message = computed(() => t(state.value.message, points.value));
  const signed = (value: number) =>
    new Intl.NumberFormat(locale.value, { signDisplay: 'exceptZero' }).format(value);
  const advice = computed(() =>
    props.suggestion.additions.length
      ? t('page.seasonal_modifiers.suggestion_result', { total: signed(-props.suggestion.closest) })
      : t('page.seasonal_modifiers.no_suggestion')
  );
  const suggestedNames = computed(() =>
    props.suggestion.additions.map((pick) =>
      t('page.seasonal_modifiers.suggestion_item', {
        name: pick.name,
        points: signed(-pick.netCost),
      })
    )
  );
</script>
