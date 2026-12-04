<script setup lang="ts">
  definePageMeta({
    name: 'profile-shared',
    key: (route) => `profile-user:${String(route.params.userId)}`,
  });
</script>
<template>
  <ProfileProgression />
</template>
