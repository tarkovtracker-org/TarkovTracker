<template>
  <ProfileProgression />
</template>
<script setup lang="ts">
  import { isGameMode } from '@/utils/constants';
  import { isProfileHandle } from '@/utils/profileHandle';
  definePageMeta({
    path: '/@:handle/:mode?',
    key: (route) => `profile-handle:${String(route.params.handle)}`,
    validate: ({ params }) =>
      isProfileHandle(params.handle) && (!params.mode || isGameMode(params.mode)),
  });
</script>
