<template>
  <label class="flex items-center justify-between gap-2 text-sm lg:hidden">
    {{ t('page.ammo.caliber') }}
    <select
      v-model="caliber"
      class="bg-surface-800 border-line min-w-0 rounded-md border px-3 py-2"
    >
      <option value="">{{ t('common.all') }}</option>
      <option v-for="[name] in legend" :key="name" :value="name">{{ name }}</option>
    </select>
  </label>
  <div
    role="group"
    :aria-label="t('page.ammo.caliber')"
    class="border-line hidden w-40 shrink-0 border-l pl-3 lg:block"
  >
    <div class="mb-1 flex items-center justify-between text-xs font-semibold">
      {{ t('page.ammo.caliber') }}
      <button
        class="text-primary-300 cursor-pointer px-2 py-1 hover:underline"
        :aria-pressed="!caliber"
        @click="caliber = ''"
      >
        {{ t('common.all') }}
      </button>
    </div>
    <button
      v-for="[name, marker] in legend"
      :key="name"
      :aria-pressed="caliber === name"
      class="hover:bg-surface-800 aria-pressed:bg-surface-700 flex w-full cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-left text-xs"
      :class="caliber && caliber !== name ? 'text-surface-400' : 'text-surface-100'"
      @click="caliber = caliber === name ? '' : name"
    >
      <svg
        width="14"
        height="14"
        viewBox="-7 -7 14 14"
        aria-hidden="true"
        class="shrink-0 fill-current"
        :class="marker.color"
      >
        <path :d="marker.shape" />
      </svg>
      {{ name }}
    </button>
  </div>
</template>
<script setup lang="ts">
  import type { AmmoLegend } from '@/features/resources/ammoPlot';
  const { t } = useI18n({ useScope: 'global' });
  defineProps<{ legend: AmmoLegend }>();
  const caliber = defineModel<string>({ required: true });
</script>
