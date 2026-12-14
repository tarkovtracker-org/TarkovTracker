<template>
  <svg
    aria-hidden="true"
    class="from-surface-950 via-surface-950/90 pointer-events-none absolute inset-x-0 top-full h-8 w-full overflow-hidden bg-linear-to-b to-transparent print:hidden"
  >
    <defs>
      <radialGradient v-for="(bulb, i) in bulbs" :id="`winter-halo-${i}`" :key="i" :class="bulb[3]">
        <stop stop-color="currentColor" stop-opacity=".75" />
        <stop offset=".38" stop-color="currentColor" stop-opacity=".25" />
        <stop offset="1" stop-color="currentColor" stop-opacity="0" />
      </radialGradient>
      <g id="winter-bulb">
        <path class="fill-slate-800 stroke-slate-950" d="M-2-1h4v4h-4z" />
        <ellipse cy="5.5" rx="3.2" ry="4" fill="currentColor" />
        <ellipse cy="5.5" rx="1.5" ry="2.7" class="fill-white/70" />
      </g>
      <pattern id="winter-strand" width="264" height="32" patternUnits="userSpaceOnUse">
        <path d="M0 0Q132 16 264 0" fill="none" stroke-width="2" class="stroke-slate-600" />
        <g
          v-for="([x, y, angle, color], i) in bulbs"
          :key="i"
          :transform="`translate(${x} ${y}) rotate(${angle})`"
          :class="color"
        >
          <circle cy="5.5" r="15" :fill="`url(#winter-halo-${i})`" />
          <use href="#winter-bulb" />
        </g>
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#winter-strand)" />
  </svg>
</template>
<script setup lang="ts">
  const bulbs = [
    [22, 2.4, 14, 'text-rose-400'],
    [66, 6, -8, 'text-amber-300'],
    [110, 7.8, 6, 'text-emerald-400'],
    [154, 7.8, -12, 'text-sky-400'],
    [198, 6, 11, 'text-amber-300'],
    [242, 2.4, -9, 'text-emerald-400'],
  ] as const;
</script>
