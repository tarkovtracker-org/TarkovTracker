<template>
  <div
    aria-hidden="true"
    class="pointer-events-none fixed inset-x-0 top-(--shell-bar-h) bottom-0 z-10 overflow-hidden select-none motion-reduce:hidden print:hidden"
  >
    <span
      v-for="(flake, index) in flakes"
      :key="index"
      class="light:text-sky-700 absolute top-0 text-sky-100 motion-safe:animate-[winter-snow_linear_infinite]"
      :class="{ 'hidden md:block': index >= 26 }"
      :style="flake"
    >
      <UIcon v-if="index % 11 === 3" name="i-lucide-snowflake" class="block size-3" />
      <span v-else class="block size-full rounded-full bg-current shadow-[0_0_4px_currentColor]" />
    </span>
  </div>
</template>
<script setup lang="ts">
  // Stagger the first frame as well as the fall speeds, without a JS animation loop.
  const flakes = Array.from({ length: 72 }, (_, i) => {
    const size = 1.5 + (i % 5) * 0.65;
    const duration = 15 + ((i * 7) % 13);
    return {
      left: `${(i * 61.8) % 100}%`,
      width: `${size}px`,
      height: `${size}px`,
      opacity: 'var(--flake-opacity)',
      '--flake-opacity': 0.2 + (i % 4) * 0.11,
      animationDuration: `${duration}s`,
      animationDelay: `-${duration * ((i * 0.37) % 1)}s`,
      '--drift': `${((i * 31) % 97) - 48}px`,
    };
  });
</script>
