<template>
  <AppTooltip :text="label">
    <span
      v-if="loggedIn"
      tabindex="0"
      :aria-label="label"
      role="img"
      class="text-success-400 flex size-[34px] shrink-0 items-center justify-center rounded-lg"
    >
      <UIcon name="i-lucide-cloud" class="size-4" />
    </span>
    <UButton
      v-else
      to="/login"
      color="neutral"
      variant="ghost"
      icon="i-lucide-cloud-off"
      :aria-label="label"
      class="text-surface-400 size-[34px] shrink-0 justify-center rounded-lg"
    />
  </AppTooltip>
</template>
<script setup lang="ts">
  const { loggedIn } = defineProps<{ loggedIn: boolean }>();
  const { t } = useI18n({ useScope: 'global' });
  const label = computed(() =>
    t(loggedIn ? 'app_bar.cloud_sync_enabled' : 'app_bar.local_progress_tooltip')
  );
</script>
