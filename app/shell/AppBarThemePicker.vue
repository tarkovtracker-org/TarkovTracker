<template>
  <div role="group" :aria-label="t('settings.appearance.theme')">
    <div class="flex flex-wrap items-center justify-between gap-1.5">
      <p class="text-surface-50 font-medium">{{ t('settings.appearance.theme') }}</p>
      <div
        class="border-surface-700/60 bg-surface-950/50 inline-flex flex-wrap gap-0.5 rounded-md border p-0.5"
      >
        <UButton
          v-for="option in themeOptions"
          :key="option.mode"
          :icon="option.icon"
          :variant="mode === option.mode ? 'soft' : 'ghost'"
          :aria-pressed="mode === option.mode"
          color="neutral"
          size="xs"
          class="justify-center rounded-sm px-2 text-[11px]"
          @click="setMode(option.mode, { transition: true })"
        >
          {{ option.label }}
        </UButton>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import type { ThemeMode } from '@/utils/theme';
  defineProps<{
    mode: ThemeMode;
    setMode: (mode: ThemeMode, options?: { transition?: boolean }) => void;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const themeOptions = computed<{ mode: ThemeMode; label: string; icon: string }[]>(() => [
    { mode: 'dark', label: t('settings.appearance.theme_dark'), icon: 'i-lucide-moon' },
    { mode: 'light', label: t('settings.appearance.theme_light'), icon: 'i-lucide-sun' },
    { mode: 'auto', label: t('app_bar.theme_auto'), icon: 'i-lucide-monitor' },
  ]);
</script>
