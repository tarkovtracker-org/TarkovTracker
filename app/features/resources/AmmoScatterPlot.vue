<template>
  <div class="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_10rem]">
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
    <div ref="container" class="relative min-w-0">
      <svg
        class="block w-full overflow-visible"
        :height="height + 86"
        role="img"
        :aria-label="t('page.ammo.plot')"
        @click.self="active = ''"
      >
        <g transform="translate(52,32)">
          <g class="text-surface-400 fill-current text-xs tabular-nums">
            <g v-for="n in ticks" :key="n" :transform="'translate(' + (n * width) / 170 + ',0)'">
              <path :d="'M0 0V' + height" class="stroke-surface-700" stroke-dasharray="4 4" />
              <text :y="height + 21" text-anchor="middle">{{ n === 170 ? '170+' : n }}</text>
            </g>
            <g v-for="n in 8" :key="n" :transform="'translate(0,' + ((8 - n) * height) / 7 + ')'">
              <path :d="'M0 0H' + width" class="stroke-surface-700" stroke-dasharray="4 4" />
              <text x="-8" dy="4" text-anchor="end">{{ n === 8 ? '70+' : (n - 1) * 10 }}</text>
              <text v-if="n > 1 && n < 8 && width > 480" x="4" y="-6" class="text-surface-500">
                {{ t('page.ammo.class', { level: n - 1 }) }}
              </text>
            </g>
            <path :d="'M0 0V' + height + 'H' + width" class="stroke-surface-500 fill-none" />
            <g class="text-surface-200 font-medium">
              <text :x="width / 2" :y="height + 46" text-anchor="middle">
                {{ t('page.ammo.damage') }}
              </text>
              <text transform="rotate(-90)" :x="-height / 2" y="-39" text-anchor="middle">
                {{ t('page.ammo.penetration') }}
              </text>
            </g>
          </g>
          <g
            v-for="point in points"
            :key="point.row.id"
            :data-round="point.row.id"
            @pointerenter="active = point.row.id"
            @pointerleave="active = ''"
            @click="active = point.row.id"
          >
            <text
              v-if="point.show && (width > 480 || points.length < 25)"
              :x="point.labelX"
              :y="point.labelY"
              text-anchor="middle"
              class="fill-surface-200 pointer-events-none text-[10px]"
            >
              {{ point.text }}
            </text>
            <g :transform="'translate(' + point.x + ',' + point.y + ')'">
              <circle r="7" fill="transparent" />
              <path
                :d="legend.get(point.row.caliber)?.shape"
                :class="legend.get(point.row.caliber)?.color"
                class="stroke-surface-950 fill-current"
                :transform="active === point.row.id ? 'scale(1.6)' : undefined"
              />
            </g>
          </g>
        </g>
      </svg>
      <div
        v-if="hovered"
        class="bg-surface-950 border-line pointer-events-none absolute z-10 w-52 rounded-lg border px-3 py-2 text-xs shadow-lg"
        :style="{
          left: Math.max(0, Math.min(hovered.x - 52, containerWidth - 208)) + 'px',
          top: hovered.y + 32 + 'px',
          transform: hovered.y > height / 2 ? 'translateY(calc(-100% - 12px))' : 'translateY(12px)',
        }"
      >
        <div v-for="{ row } in matches" :key="row.id" class="not-first:mt-2">
          <strong class="text-primary-300">{{ row.name }}</strong>
          <p>
            {{ t('page.ammo.damage') }} {{ row.damage }} · {{ t('page.ammo.penetration') }}
            {{ row.penetration }}
          </p>
        </div>
      </div>
      <p
        v-if="!points.length"
        role="status"
        class="bg-surface-900 absolute inset-0 grid place-items-center text-sm"
      >
        {{ t('page.ammo.no_points') }}
      </p>
    </div>
    <div class="border-line hidden border-l pl-3 lg:block">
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
  </div>
</template>
<script setup lang="ts">
  import { useElementSize } from '@vueuse/core';
  import { plotPoints, type AmmoLegend } from '@/features/resources/ammoPlot';
  import type { AmmoRound } from '@/features/resources/ammoAvailability';
  const { t } = useI18n({ useScope: 'global' });
  const props = defineProps<{ rows: AmmoRound[]; legend: AmmoLegend }>();
  const caliber = defineModel<string>({ required: true });
  const container = useTemplateRef('container');
  const { width: containerWidth } = useElementSize(container);
  const width = computed(() => Math.max(100, containerWidth.value - 74));
  const height = computed(() => (width.value < 480 ? 300 : 546));
  const ticks = computed(() =>
    width.value < 480 ? [0, 40, 80, 120, 170] : Array.from({ length: 18 }, (_, i) => i * 10)
  );
  const points = computed(() => plotPoints(props.rows, width.value, height.value));
  const active = ref('');
  const hovered = computed(() => points.value.find(({ row }) => row.id === active.value));
  const matches = computed(() =>
    points.value.filter((point) => point.x === hovered.value?.x && point.y === hovered.value?.y)
  );
</script>
