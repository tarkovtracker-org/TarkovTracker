<template>
  <li
    data-testid="map-raid-plan-row"
    class="group flex min-h-9 items-center gap-1 rounded-md border pr-1"
    :class="
      highlighted
        ? 'bg-state-pressed border-line-strong'
        : 'hover:bg-state-hover border-transparent'
    "
    @mouseenter="emit('hover', true)"
    @mouseleave="emit('hover', false)"
  >
    <button
      type="button"
      role="checkbox"
      data-testid="map-raid-plan-row-toggle"
      :aria-checked="shown"
      class="focus-visible:ring-primary-400 flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-left focus:outline-none focus-visible:ring-2"
      @click="emit('toggle')"
    >
      <MapCheckboxMark :state="shown" />
      <span
        class="line-clamp-2 text-xs leading-snug"
        :class="shown ? 'text-surface-100' : 'text-surface-400'"
        :title="name"
      >
        {{ name }}
      </span>
    </button>
    <button
      v-if="color && shown"
      type="button"
      data-testid="map-quest-highlight"
      :aria-pressed="locked"
      :aria-label="t('page.tasks.map.raid_plan.legend_highlight_named', { name })"
      class="focus-visible:ring-primary-400 hover:bg-state-pressed flex size-7 shrink-0 items-center justify-center rounded-md focus:outline-hidden focus-visible:ring-2"
      :class="locked ? 'text-primary-300' : 'text-surface-400 hover:text-surface-100'"
      @focus="emit('focus-highlight', true)"
      @blur="emit('focus-highlight', false)"
      @click="emit('toggle-highlight-lock')"
    >
      <UIcon :name="locked ? 'i-mdi-target' : 'i-mdi-crosshairs'" class="size-4" />
    </button>
    <MapQuestColorPicker
      :task-name="name"
      :color="color"
      :has-override="hasOverride"
      @change="emit('change-color', $event)"
      @reset="emit('reset-color')"
    />
    <UButton
      data-testid="map-raid-plan-row-only"
      size="xs"
      color="neutral"
      variant="ghost"
      class="shrink-0"
      :aria-label="t('page.tasks.map.raid_plan.show_only_named', { name })"
      @click="emit('only')"
    >
      {{ t('page.tasks.map.raid_plan.only') }}
    </UButton>
  </li>
</template>
<script setup lang="ts">
  import MapCheckboxMark from '@/features/maps/MapCheckboxMark.vue';
  import MapQuestColorPicker from '@/features/maps/MapQuestColorPicker.vue';
  /** One quest in the map's Quests panel. */
  defineProps<{
    name: string;
    /** Drawn on the map. */
    shown: boolean;
    /** The quest's marker color, only while markers are colored by quest. */
    color?: string | undefined;
    hasOverride: boolean;
    highlighted: boolean;
    /** Kept highlighted until its highlight button is pressed again. */
    locked: boolean;
  }>();
  const emit = defineEmits<{
    toggle: [];
    only: [];
    hover: [active: boolean];
    'focus-highlight': [active: boolean];
    'toggle-highlight-lock': [];
    'change-color': [color: string];
    'reset-color': [];
  }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
