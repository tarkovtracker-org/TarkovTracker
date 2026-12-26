<template>
  <AppTooltip :text="t('app_bar.raid_clock_tooltip')" :content="{ side: 'bottom' }">
    <span
      class="text-surface-200 flex shrink-0 flex-col justify-center text-[10px] leading-3 tabular-nums"
      data-testid="app-bar-raid-clock"
    >
      <span v-for="(reading, index) in readings" :key="index" class="flex items-center gap-0.5">
        <span>{{ reading.time }}</span>
        <CultistMarker :active="reading.cultist" />
      </span>
    </span>
  </AppTooltip>
</template>
<script setup lang="ts">
  import CultistMarker from '@/components/ui/CultistMarker.vue';
  import { useTarkovTime } from '@/composables/useTarkovTime';
  import { isCultistWindow } from '@/utils/mapTime';
  const { t } = useI18n({ useScope: 'global' });
  const { tarkovTime } = useTarkovTime();
  const readings = computed(() =>
    tarkovTime.value.split(' / ').map((value) => ({
      time: value.slice(0, 5),
      cultist: isCultistWindow(Number(value.slice(0, 2))),
    }))
  );
</script>
