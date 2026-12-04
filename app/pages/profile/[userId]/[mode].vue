<script setup lang="ts">
  import { isSharedProfileRouteParams } from '@/features/profile/profileProgressionHelpers';
  definePageMeta({
    name: 'profile-shared',
    key: (route) => `profile-user:${String(route.params.userId)}`,
    // Reject malformed shared-profile paths so they 404 instead of rendering the viewer's own
    // profile, matching the server shell route and the handle page.
    validate: ({ params }) => isSharedProfileRouteParams(params as Record<string, unknown>),
  });
</script>
<template>
  <ProfileProgression />
</template>
