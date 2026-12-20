<template>
  <MapPanelSection :title="t('maps.raid_position.appearance.title', 'Your position marker')">
    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
      <span :id="styleLabelId" class="text-surface-200 font-medium">
        {{ t('maps.raid_position.appearance.style', 'Style') }}
      </span>
      <div
        role="group"
        :aria-labelledby="styleLabelId"
        class="bg-surface-900/60 flex flex-wrap gap-1 rounded-md p-1"
      >
        <button
          v-for="style in RAID_MARKER_STYLES"
          :key="style"
          type="button"
          :aria-pressed="appearance.style === style"
          class="focus-visible:ring-primary-500 aria-pressed:bg-surface-600 aria-pressed:text-surface-50 text-surface-400 hover:text-surface-200 hover:bg-state-hover min-h-7 rounded px-2 py-1 text-[11px] font-medium focus:outline-hidden focus-visible:ring-2"
          @click="appearance = { ...appearance, style }"
        >
          {{
            t(
              `maps.raid_position.appearance.${style}`,
              style === 'arrow' ? 'Arrow only' : 'Standard'
            )
          }}
        </button>
      </div>
    </div>
    <MapRangeSetting
      v-model="size"
      :label="t('maps.raid_position.appearance.size', 'Marker size')"
      :value-label="`${size}%`"
      :min="RAID_MARKER_SIZE_MIN"
      :max="RAID_MARKER_SIZE_MAX"
      :step="5"
    />
    <div class="flex items-center justify-between gap-2">
      <p class="text-surface-400 text-[11px] leading-snug">
        {{
          t('maps.raid_position.appearance.hint', 'Applies to your in-raid screenshot location.')
        }}
      </p>
      <UButton
        type="button"
        color="neutral"
        size="xs"
        variant="ghost"
        @click="appearance = { ...DEFAULT_RAID_MARKER_APPEARANCE }"
      >
        {{ t('maps.raid_position.appearance.reset', 'Reset marker') }}
      </UButton>
    </div>
  </MapPanelSection>
</template>
<script setup lang="ts">
  import {
    DEFAULT_RAID_MARKER_APPEARANCE,
    RAID_MARKER_SIZE_MAX,
    RAID_MARKER_SIZE_MIN,
    RAID_MARKER_STYLES,
    useRaidMarkerAppearance,
  } from '@/features/maps/composables/useRaidMarkerAppearance';
  import MapPanelSection from '@/features/maps/MapPanelSection.vue';
  import MapRangeSetting from '@/features/maps/MapRangeSetting.vue';
  const { t } = useI18n({ useScope: 'global' });
  const appearance = useRaidMarkerAppearance();
  const styleLabelId = `map-raid-marker-style-${useId()}`;
  const size = computed({
    get: () => appearance.value.size,
    set: (size: number) => {
      appearance.value = { ...appearance.value, size };
    },
  });
</script>
