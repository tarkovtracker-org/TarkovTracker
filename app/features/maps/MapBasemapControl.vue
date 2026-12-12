<template>
  <section class="space-y-1.5 px-2" data-testid="map-basemap-control">
    <h3 :id="labelId" class="text-surface-300 text-[11px] font-semibold tracking-wide uppercase">
      {{ t('maps.basemap.title') }}
    </h3>
    <div
      role="group"
      :aria-labelledby="labelId"
      class="bg-surface-900/60 grid grid-cols-2 gap-1 rounded-md p-1"
    >
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        :data-testid="`map-basemap-${option.value}`"
        :aria-pressed="selected === option.value"
        :disabled="option.disabled"
        class="focus-visible:ring-primary-500 flex items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs font-medium transition-colors focus:outline-hidden focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50"
        :class="
          selected === option.value
            ? 'bg-surface-600 text-surface-50'
            : 'text-surface-400 enabled:hover:text-surface-200 enabled:hover:bg-state-hover'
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
      class="text-surface-400 text-[11px] leading-snug"
      :class="{ 'sr-only': !notice }"
    >
      {{ notice }}
    </p>
  </section>
</template>
<script setup lang="ts">
  /** Map style: the drawn map or satellite imagery, a choice every map remembers. */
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
  const labelId = `map-basemap-${useId()}`;
  const selected = computed(() => (props.prefersSatellite ? 'satellite' : 'drawn'));
  const options = computed(() => [
    {
      value: 'drawn',
      label: t('maps.basemap.drawn'),
      icon: 'i-mdi-map-outline',
      disabled: props.busy,
    },
    {
      value: 'satellite',
      label: t('maps.basemap.satellite'),
      icon: 'i-mdi-satellite-variant',
      disabled: props.busy || !props.available,
    },
  ]);
  const notice = computed(() => {
    if (props.failed) return t('maps.satellite_unavailable');
    if (!props.available) return t('maps.basemap.floor_unavailable');
    return null;
  });
</script>
