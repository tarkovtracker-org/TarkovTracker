<template>
  <AppTooltip v-if="lights" :text="t(`maps.lab_lights.${lights}_hint`)">
    <span
      tabindex="0"
      class="text-info-300 focus-visible:ring-primary-400 ml-1 inline-flex items-center gap-0.5 rounded-sm align-middle text-xs font-medium whitespace-nowrap focus:outline-none focus-visible:ring-2"
      data-testid="objective-lab-lights"
      @click.stop
    >
      <UIcon :name="LAB_LIGHTS_ICONS[lights]" aria-hidden="true" class="h-3.5 w-3.5" />
      {{ t(`maps.lab_lights.${lights}`) }}
    </span>
  </AppTooltip>
</template>
<script setup lang="ts">
  import { getLabLights, LAB_LIGHTS_ICONS } from '@/utils/maps/labLights';
  const props = defineProps<{ maps?: { id: string }[] }>();
  const { t } = useI18n({ useScope: 'global' });
  const lights = computed(() => getLabLights(props.maps));
</script>
