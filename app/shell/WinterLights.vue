<template>
  <svg
    aria-hidden="true"
    class="pointer-events-none absolute inset-x-0 -bottom-2.5 h-10 w-full overflow-hidden print:hidden"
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
      <pattern id="winter-strand" width="264" height="40" patternUnits="userSpaceOnUse">
        <path
          d="M0 17Q132 24 264 17"
          fill="none"
          stroke-width="2"
          class="light:stroke-slate-600 stroke-slate-950"
        />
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
    [22, 18, 14, 'text-rose-400'],
    [66, 19.6, -8, 'text-amber-300'],
    [110, 20.4, 6, 'text-emerald-400'],
    [154, 20.4, -12, 'text-sky-400'],
    [198, 19.6, 11, 'text-amber-300'],
    [242, 18, -9, 'text-emerald-400'],
  ] as const;
</script>
