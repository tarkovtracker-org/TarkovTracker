<script setup lang="ts">
  import { isPublicProfileShellPath } from '@/utils/profileShell';
  definePageMeta({
    name: 'profile-shared',
    key: (route) => `profile-user:${String(route.params.userId)}`,
    // Reject malformed shared-profile paths so they 404 instead of rendering the viewer's own
    // profile. The raw path is checked with the same grammar the server shell route uses, so
    // encoded variants such as /profile/<uuid>/%70vp cannot slip past decoded route params.
    validate: (route) => isPublicProfileShellPath(route.path),
  });
</script>
<template>
  <ProfileProgression />
</template>
