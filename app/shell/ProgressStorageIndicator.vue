<template>
  <AppTooltip :text="label">
    <span
      v-if="loggedIn"
      tabindex="0"
      :aria-label="label"
      role="img"
      class="text-success-400 flex h-[34px] w-[34px] shrink-0 items-center justify-center gap-1.5 rounded-md @min-[720px]:w-auto @min-[720px]:px-2"
    >
      <UIcon name="i-lucide-cloud" class="size-3.5 shrink-0" />
      <span
        class="text-surface-400 hidden text-[11px] font-medium whitespace-nowrap @min-[720px]:inline"
      >
        {{ t('app_bar.cloud_sync_short') }}
      </span>
    </span>
    <UButton
      v-else
      to="/login"
      color="neutral"
      variant="ghost"
      icon="i-lucide-cloud-off"
      :aria-label="label"
      class="text-surface-400 h-[34px] w-[34px] shrink-0 justify-center gap-1.5 rounded-md px-0 @min-[720px]:w-auto @min-[720px]:px-2"
    >
      <span class="hidden text-[11px] font-medium whitespace-nowrap @min-[720px]:inline">
        {{ t('app_bar.local_only') }}
      </span>
    </UButton>
  </AppTooltip>
</template>
<script setup lang="ts">
  const { loggedIn } = defineProps<{ loggedIn: boolean }>();
  const { t } = useI18n({ useScope: 'global' });
  const label = computed(() =>
    t(loggedIn ? 'app_bar.cloud_sync_enabled' : 'app_bar.local_progress_tooltip')
  );
</script>
