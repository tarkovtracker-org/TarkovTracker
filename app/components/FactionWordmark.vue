<template>
  <svg
    aria-hidden="true"
    class="h-3 w-auto fill-current"
    :viewBox="`0 0 ${mark.width} 16`"
    fill-rule="evenodd"
  >
    <path :d="mark.path" />
  </svg>
</template>
<script setup lang="ts">
  import type { PMCFaction } from '@/utils/constants';
  /** The faction name in the block lettering of its emblem. */
  const { faction } = defineProps<{ faction: PMCFaction }>();
  const WORDMARKS: Record<PMCFaction, { width: number; path: string }> = {
    BEAR: {
      width: 45.5,
      path: 'M0 0H8L10 2V6.5L8.8 8L10 9.5V14L8 16H0ZM3.5 3.5V6.3H6.5V3.5ZM3.5 9.7V12.5H6.5V9.7ZM12 0H21V3.5H15.5V6.3H20V9.7H15.5V12.5H21V16H12ZM26 0H30L33 3V16H29.5V11H26.5V16H23V3ZM26.5 3.5V7.5H29.5V3.5ZM35 0H42.5L45 2.5V8L43.5 9.5L45.5 16H41.8L40.5 10H38.5V16H35ZM38.5 3.5V6.5H41.5V3.5Z',
    },
    USEC: {
      width: 52,
      path: 'M0 0H4V12H7.5V0H11.5V13L8.5 16H3L0 13ZM16.5 0H25V4H17.5V6H22L25 9V13L22 16H13.5V12H21V10H16.5L13.5 7V3ZM27 0H38.5V4H31V6H37V10H31V12H38.5V16H27ZM43.5 0H52V4H44.5V12H52V16H43.5L40.5 13V3Z',
    },
  };
  const mark = computed(() => WORDMARKS[faction]);
</script>
