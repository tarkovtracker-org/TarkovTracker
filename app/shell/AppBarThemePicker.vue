<template>
  <div role="group" :aria-label="t('settings.appearance.theme')">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="text-surface-50 text-[13px] font-semibold">{{ t('settings.appearance.theme') }}</p>
      <div
        class="bg-surface-950/60 light:border-surface-700/60 inline-flex flex-wrap gap-0.5 rounded-md border border-white/[0.08] p-0.5"
      >
        <UButton
          v-for="option in themeOptions"
          :key="option.mode"
          :icon="option.icon"
          :variant="mode === option.mode ? 'soft' : 'ghost'"
          :aria-pressed="mode === option.mode"
          color="neutral"
          size="xs"
          class="justify-center rounded-sm px-2 text-xs font-medium"
          @click="chooseTheme(option.mode, $event)"
        >
          {{ option.label }}
        </UButton>
      </div>
    </div>
    <div
      v-if="confirmLight"
      class="border-warning-500/30 bg-warning-500/10 mt-2.5 space-y-2 rounded-md border p-2.5"
    >
      <p class="text-surface-200 text-xs leading-snug" role="status">
        {{ t('app_bar.confirm_light') }}
      </p>
      <div class="flex flex-wrap justify-end gap-1.5">
        <UButton color="neutral" variant="ghost" size="xs" @click="finishLight(false)">
          {{ t('common.cancel') }}
        </UButton>
        <UButton color="primary" size="xs" @click="finishLight(true)">
          {{ t('app_bar.switch_to_light') }}
        </UButton>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import type { ThemeMode } from '@/utils/theme';
  const props = defineProps<{
    mode: ThemeMode;
    isLight: boolean;
    setMode: (mode: ThemeMode, options?: { transition?: boolean }) => void;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const confirmLight = ref(false);
  let lightChoice: HTMLElement | null = null;
  const themeOptions = computed<{ mode: ThemeMode; label: string; icon: string }[]>(() => [
    { mode: 'dark', label: t('settings.appearance.theme_dark'), icon: 'i-lucide-moon' },
    { mode: 'light', label: t('settings.appearance.theme_light'), icon: 'i-lucide-sun' },
    { mode: 'auto', label: t('app_bar.theme_auto'), icon: 'i-lucide-monitor' },
  ]);
  function chooseTheme(mode: ThemeMode, event: MouseEvent) {
    confirmLight.value = mode === 'light' && !props.isLight;
    lightChoice = confirmLight.value ? (event.currentTarget as HTMLElement) : null;
    if (!confirmLight.value) props.setMode(mode, { transition: true });
  }
  function finishLight(confirmed: boolean) {
    if (confirmed) props.setMode('light', { transition: true });
    confirmLight.value = false;
    const trigger = lightChoice;
    lightChoice = null;
    void nextTick(() => trigger?.focus({ preventScroll: true }));
  }
</script>
