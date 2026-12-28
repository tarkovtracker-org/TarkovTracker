<template>
  <section
    class="bg-surface-850/95 border-line-subtle pointer-events-auto shrink-0 rounded-lg border p-1 shadow-lg"
    data-testid="map-basemap-control"
  >
    <div
      role="group"
      :aria-label="t('maps.basemap.title')"
      class="flex flex-col gap-0.5 @max-[30rem]:flex-row"
    >
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        :data-testid="`map-basemap-${option.value}`"
        :aria-pressed="selected === option.value"
        :disabled="option.disabled"
        class="focus-visible:ring-primary-400 flex min-h-8 items-center gap-1.5 rounded-md px-2 text-left text-xs font-medium whitespace-nowrap transition-colors focus:outline-hidden focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50"
        :class="
          selected === option.value
            ? 'bg-primary-500/15 text-surface-50'
            : 'text-surface-300 enabled:hover:text-surface-100 enabled:hover:bg-state-hover'
        "
        @click="emit('select', option.value === 'satellite')"
      >
        <UIcon :name="option.icon" class="size-4 shrink-0" aria-hidden="true" />
        {{ option.label }}
      </button>
    </div>
    <!-- The live region stays mounted so screen readers announce text changes in it. -->
    <p
      role="status"
      data-testid="map-basemap-notice"
      :class="
        notice ? 'text-surface-300 w-0 min-w-full px-1.5 py-1 text-[11px] leading-snug' : 'sr-only'
      "
    >
      {{ notice }}
    </p>
  </section>
</template>
<script setup lang="ts">
  /** Map style beneath the floors: satellite imagery or the illustrated map, remembered for all maps. */
  const props = defineProps<{
    /** The user's remembered choice. */
    prefersSatellite: boolean;
    /** The selected floor has satellite imagery. */
    available: boolean;
    /** The map is loading or switching artwork. */
    busy: boolean;
    /** The last satellite attempt showed no imagery. */
    failed: boolean;
  }>();
  const emit = defineEmits<{ select: [satellite: boolean] }>();
  const { t } = useI18n({ useScope: 'global' });
  const selected = computed(() => (props.prefersSatellite ? 'satellite' : 'drawn'));
  const options = computed(() => [
    {
      value: 'satellite',
      label: t('maps.basemap.satellite'),
      icon: 'i-mdi-satellite-variant',
      disabled: props.busy || !props.available,
    },
    {
      value: 'drawn',
      label: t('maps.basemap.drawn'),
      icon: 'i-mdi-map-outline',
      disabled: props.busy,
    },
  ]);
  const notice = computed(() => {
    if (props.failed) return t('maps.satellite_unavailable');
    if (!props.available) return t('maps.basemap.floor_unavailable');
    return null;
  });
</script>
