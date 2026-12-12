<template>
  <div class="flex min-w-0 flex-col-reverse gap-4 lg:flex-row">
    <div class="relative min-w-0 lg:flex-1">
      <!-- Measure width independently of the height that it controls. -->
      <div ref="container" aria-hidden="true" class="absolute inset-x-0 top-0 h-0" />
      <svg
        class="block w-full overflow-visible"
        :height="height + 86"
        role="group"
        :aria-label="t('page.ammo.plot')"
        @click.self="dismiss"
      >
        <g transform="translate(52,32)">
          <g class="text-surface-400 fill-current text-xs tabular-nums">
            <g v-for="tick in ticks" :key="tick.x" :transform="'translate(' + tick.x + ',0)'">
              <path :d="'M0 0V' + height" class="stroke-surface-700" stroke-dasharray="4 4" />
              <text :y="height + 21" text-anchor="middle">{{ tick.label }}</text>
            </g>
            <g v-for="line in lines" :key="line.y" :transform="'translate(0,' + line.y + ')'">
              <path :d="'M0 0H' + width" class="stroke-surface-700" stroke-dasharray="4 4" />
              <text x="-8" dy="4" text-anchor="end">{{ line.label }}</text>
              <text v-if="line.caption" x="4" y="-6" class="text-surface-500">
                {{ line.caption }}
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
            v-for="(point, index) in points"
            :key="point.row.id"
            :data-round="point.row.id"
            role="group"
            aria-keyshortcuts="ArrowLeft ArrowRight Escape"
            :aria-label="pointName(point.row)"
            :tabindex="pointTabIndex(index)"
            @focus="focusPoint(point.row.id, index)"
            @blur="focused = ''"
            @keydown.right.prevent="moveFocus($event, index + 1)"
            @keydown.left.prevent="moveFocus($event, index - 1)"
            @keydown.esc="dismiss"
            @pointerenter="pointer = point.row.id"
            @pointerleave="pointer = ''"
            @click="clickPoint(point.row.id)"
          >
            <text
              v-if="point.show && showLabels"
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
        :style="tooltipStyle"
      >
        <div v-for="{ row } in matches" :key="row.id" class="not-first:mt-2">
          <strong class="text-primary-300">{{ row.name }}</strong>
          <p>
            {{ t('page.ammo.damage') }} {{ row.damage }} · {{ t('page.ammo.penetration') }}
            {{ row.penetration }}
          </p>
          <AmmoAccess :row="row" />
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
    <AmmoCaliberFilter v-model="caliber" :legend="legend" />
  </div>
</template>
<script setup lang="ts">
  import { useElementSize } from '@vueuse/core';
  import AmmoAccess from '@/features/resources/AmmoAccess.vue';
  import AmmoCaliberFilter from '@/features/resources/AmmoCaliberFilter.vue';
  import { plotPoints, type AmmoLegend } from '@/features/resources/ammoPlot';
  import { useAmmoAccess } from '@/features/resources/useAmmoAccess';
  import type { AmmoRound } from '@/features/resources/ammoAvailability';
  const { t } = useI18n({ useScope: 'global' });
  const props = defineProps<{ rows: AmmoRound[]; legend: AmmoLegend }>();
  const caliber = defineModel<string>({ required: true });
  const container = useTemplateRef('container');
  const { width: containerWidth } = useElementSize(container);
  const width = computed(() => Math.max(100, containerWidth.value - 74));
  const height = computed(() => (width.value < 480 ? 300 : 546));
  const ticks = computed(() => {
    const values =
      width.value < 480 ? [0, 40, 80, 120, 170] : Array.from({ length: 18 }, (_, i) => i * 10);
    return values.map((n) => ({ x: (n * width.value) / 170, label: n === 170 ? '170+' : n }));
  });
  const lines = computed(() =>
    Array.from({ length: 8 }, (_, level) => ({
      y: ((7 - level) * height.value) / 7,
      label: level === 7 ? '70+' : level * 10,
      caption: classLabel(level),
    }))
  );
  function classLabel(level: number) {
    if (width.value <= 480 || level < 1 || level > 6) return '';
    return t('page.ammo.class', { level });
  }
  const showLabels = computed(() => width.value > 480 || points.value.length < 25);
  const points = computed(() => plotPoints(props.rows, width.value, height.value));
  const focused = ref('');
  const pointer = ref('');
  const active = computed(() => pointer.value || focused.value);
  function dismiss() {
    pointer.value = '';
    focused.value = '';
  }
  const focusIndex = ref(0);
  function pointTabIndex(index: number) {
    return index === Math.min(focusIndex.value, points.value.length - 1) ? 0 : -1;
  }
  const { traderText, fleaText } = useAmmoAccess();
  function pointName(row: AmmoRound) {
    return [
      row.name,
      traderText(row),
      fleaText(row),
      t('page.ammo.damage') + ' ' + row.damage,
      t('page.ammo.penetration') + ' ' + row.penetration,
    ].join(', ');
  }
  function focusPoint(id: string, index: number) {
    pointer.value = '';
    focused.value = id;
    focusIndex.value = index;
  }
  function clickPoint(id: string) {
    // Mouse clicks also fire focus. Only keyboard focus should outlast pointer leave.
    focused.value = '';
    pointer.value = id;
  }
  function moveFocus(event: KeyboardEvent, index: number) {
    const point = event.currentTarget as SVGGElement;
    const siblings = point.parentElement?.querySelectorAll<SVGGElement>('[data-round]');
    siblings?.[index]?.focus();
  }
  const hovered = computed(() => points.value.find(({ row }) => row.id === active.value));
  const matches = computed(() =>
    points.value.filter((point) => point.x === hovered.value?.x && point.y === hovered.value?.y)
  );
  const tooltipStyle = computed(() => {
    const point = hovered.value;
    if (!point) return {};
    return {
      left: Math.max(0, Math.min(point.x - 52, containerWidth.value - 208)) + 'px',
      top: point.y + 32 + 'px',
      transform: point.y > height.value / 2 ? 'translateY(calc(-100% - 12px))' : 'translateY(12px)',
    };
  });
</script>
