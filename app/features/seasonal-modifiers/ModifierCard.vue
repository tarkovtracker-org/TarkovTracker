<template>
  <component
    :is="entry.archived ? 'article' : 'label'"
    class="bg-modifier-base relative isolate mb-1.5 flex items-center gap-2.5 rounded-md border px-2.5 py-2 has-[input:focus-visible]:ring-2"
    :class="[
      selected ? selectedClass : cardClass,
      !entry.archived && 'cursor-pointer',
      blocked && 'cursor-not-allowed opacity-65',
    ]"
  >
    <ModifierIcon :id="entry.id" />
    <input
      v-if="!entry.archived"
      type="checkbox"
      class="absolute end-3.5 bottom-3 size-4 scroll-mt-24 scroll-mb-40"
      :class="checkboxClass"
      :checked="selected"
      :aria-label="entry.name"
      :aria-describedby="describedBy"
      :aria-disabled="blocked || undefined"
      @change="emit('toggle', $event)"
    />
    <span class="min-w-0 flex-1">
      <span
        class="text-surface-50 flex flex-wrap items-center gap-x-1.5 gap-y-1 pe-1 text-sm font-semibold"
      >
        {{ entry.name }}
        <UBadge
          v-if="entry.unchanged"
          color="neutral"
          variant="outline"
          size="xs"
          :title="$t('page.seasonal_modifiers.unchanged')"
        >
          <span aria-hidden="true">{{ $t('page.seasonal_modifiers.unchanged_badge') }}</span>
          <span :id="unchangedId" class="sr-only">
            {{ $t('page.seasonal_modifiers.unchanged') }}
          </span>
        </UBadge>
        <ModifierChangedBadge v-else-if="entry.previous" :previous="entry.previous" />
      </span>
      <span
        :id="effectId"
        class="text-surface-300 mt-0.5 block text-sm leading-snug wrap-anywhere"
        :class="!entry.archived && 'whitespace-pre-line'"
      >
        <template v-for="(part, index) in entry.effect.split(/\*\*(.+?)\*\*/g)" :key="index">
          <strong v-if="index % 2" class="text-surface-50 font-semibold">{{ part }}</strong>
          <template v-else>{{ part }}</template>
        </template>
      </span>
      <span
        v-if="entry.conflicts?.length"
        :id="conflictsId"
        class="text-warning-200 mt-1 block text-xs"
      >
        {{ $t('page.seasonal_modifiers.conflicts', { names: entry.conflicts.join(', ') }) }}
      </span>
    </span>
    <span
      :id="pointsId"
      class="min-w-6 self-start text-center text-sm font-bold tabular-nums"
      :class="positive ? 'text-perk-points' : 'text-drawback-points'"
    >
      {{ signedPoints(-entry.netCost) }}
    </span>
  </component>
</template>
<script setup lang="ts">
  import ModifierChangedBadge from '@/features/seasonal-modifiers/ModifierChangedBadge.vue';
  import ModifierIcon from '@/features/seasonal-modifiers/ModifierIcon.vue';
  import type { ModifierDisplay } from '@/features/seasonal-modifiers/planner';
  const props = defineProps<{
    entry: ModifierDisplay;
    positive: boolean;
    selected: boolean;
    blocked: boolean;
  }>();
  const emit = defineEmits<{ toggle: [event: Event] }>();
  const positive = computed(() => props.positive);
  const effectId = useId();
  const pointsId = useId();
  const unchangedId = useId();
  const conflictsId = useId();
  const describedBy = computed(() =>
    [
      pointsId,
      effectId,
      props.entry.unchanged && unchangedId,
      props.entry.conflicts?.length && conflictsId,
    ]
      .filter(Boolean)
      .join(' ')
  );
  const cardClass = computed(() =>
    positive.value
      ? 'border-perk-line bg-perk-card hover:border-perk-hover has-[input:focus-visible]:ring-primary-400'
      : 'border-drawback-line bg-drawback-card hover:border-drawback-hover has-[input:focus-visible]:ring-primary-400'
  );
  const selectedClass = computed(() =>
    positive.value
      ? 'border-perk bg-perk-selected inset-shadow-perk ring-1 ring-perk/50 has-[input:focus-visible]:ring-primary-400'
      : 'border-drawback bg-drawback-selected inset-shadow-drawback ring-1 ring-drawback/50 has-[input:focus-visible]:ring-primary-400'
  );
  const checkboxClass = computed(() => (positive.value ? 'accent-perk' : 'accent-drawback'));
  const signedPoints = (value: number) => (value > 0 ? `+${value}` : `−${Math.abs(value)}`);
</script>
