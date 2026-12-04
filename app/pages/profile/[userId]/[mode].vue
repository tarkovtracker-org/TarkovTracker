<script setup lang="ts">
  import { isPublicProfileShellPath } from '@/utils/profileShell';
  definePageMeta({
    name: 'profile-shared',
    key: (route) => `profile-user:${String(route.params.userId)}`,
    // Validate the pathname with the server's grammar, including Cloudflare URL normalization.
    validate: (route) => isPublicProfileShellPath(route.path),
  });
</script>
<template>
  <ProfileProgression />
</template>
