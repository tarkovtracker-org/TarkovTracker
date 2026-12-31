<template>
  <section class="shrink-0" data-testid="map-basemap-control">
    <div
      role="group"
      :aria-label="t('maps.basemap.title')"
      class="bg-surface-900 grid w-max grid-cols-2 gap-0.5 rounded-md p-0.5"
    >
      <!-- aria-disabled, not disabled: the focused button keeps focus and its tooltip while artwork loads. -->
      <AppTooltip
        v-for="option in options"
        :key="option.value"
        :text="option.label"
        :content="{ side: 'bottom' }"
        disable-hoverable-content
      >
        <button
          type="button"
          :data-testid="`map-basemap-${option.value}`"
          :aria-label="option.label"
          :aria-pressed="selected === option.value"
          :aria-disabled="option.disabled"
          class="focus-visible:ring-primary-400 flex size-8 items-center justify-center rounded transition-colors focus:outline-hidden focus-visible:ring-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 pointer-coarse:size-11"
          :class="
            selected === option.value
              ? 'bg-primary-500/25 text-surface-50 ring-primary-500/50 ring-1 ring-inset'
              : 'text-surface-300 aria-[disabled=false]:hover:text-surface-100 aria-[disabled=false]:hover:bg-state-hover'
          "
          @click="select(option)"
        >
          <UIcon :name="option.icon" class="size-5" aria-hidden="true" />
        </button>
      </AppTooltip>
    </div>
    <!-- The live region stays mounted so screen readers announce text changes in it. -->
    <p
      role="status"
      data-testid="map-basemap-notice"
      :class="
        notice
          ? 'text-surface-300 w-0 min-w-[max(100%,6rem)] px-1.5 py-1 text-xs leading-snug'
          : 'sr-only'
      "
    >
      {{ notice }}
    </p>
  </section>
</template>
<script setup lang="ts">
  /** Map style as two icon buttons, grouped with the floors but shown on maps without any too: satellite imagery or the illustrated map, remembered for all maps. */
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
  function select(option: { value: string; disabled: boolean }) {
    if (!option.disabled) emit('select', option.value === 'satellite');
  }
  const notice = computed(() => {
    if (props.failed) return t('maps.satellite_unavailable');
    if (!props.available) return t('maps.basemap.floor_unavailable');
    return null;
  });
</script>
