<template>
  <svg
    aria-hidden="true"
    viewBox="0 0 68 48"
    class="pointer-events-none absolute drop-shadow-md print:hidden"
    :class="compact ? '-top-2.5 -right-2.5 w-7 rotate-12' : '-top-2 left-[34%] w-16 -rotate-12'"
  >
    <path class="fill-red-600" d="M5 35C10 19 20 2 35 3Q52 1 60 26L54 30L43 19L45 37Z" />
    <path class="fill-red-800" d="M24 35Q38 29 41 12Q48 16 56 28L43 20L45 36Z" />
    <path class="fill-rose-400" d="M13 25Q21 6 34 6Q23 10 13 25" />
    <path
      class="fill-slate-200"
      d="M4 31Q21 25 45 31C52 32 51 45 44 44Q22 39 5 44C-1 45-2 33 4 31"
    />
    <path class="fill-white" d="M5 31Q22 25 44 31C49 32 49 40 43 39Q22 35 5 40C0 41 0 33 5 31" />
    <circle cx="59" cy="29" r="8" class="fill-slate-200" />
    <circle cx="58" cy="27" r="6.5" class="fill-white" />
  </svg>
</template>
<script setup lang="ts">
  defineProps<{ compact: boolean }>();
</script>
