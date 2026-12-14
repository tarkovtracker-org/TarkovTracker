<template>
  <AppTooltip
    :text="t('settings.appearance.winter')"
    :disabled="!compact"
    :content="{ side: 'right' }"
  >
    <button
      type="button"
      role="switch"
      :aria-checked="enabled"
      :aria-label="t('settings.appearance.winter')"
      class="font-ui focus-visible:outline-primary-400 mb-2 flex min-h-9 shrink-0 items-center justify-center gap-2 rounded-md border text-[13px] font-medium transition-colors focus-visible:outline-2"
      :class="[
        compact ? 'mx-auto w-10' : 'mx-3 px-3',
        enabled
          ? 'border-switch-on/40 bg-switch-on/10 text-success-200 hover:bg-switch-on/20'
          : 'border-switch-off/40 bg-switch-off/10 text-error-200 hover:bg-switch-off/20',
      ]"
      @click="enabled = !enabled"
    >
      <span class="relative flex shrink-0" aria-hidden="true">
        <UIcon name="i-lucide-snowflake" class="size-4.5" />
        <span
          v-if="!enabled && compact"
          class="ring-surface-900 absolute top-1/2 left-1/2 h-0.5 w-6 -translate-x-1/2 rotate-45 rounded-full bg-current ring-1"
        />
      </span>
      <template v-if="!compact">
        <span class="min-w-0 text-left">{{ t('settings.appearance.winter') }}</span>
        <span
          aria-hidden="true"
          class="ml-auto flex h-4 w-7 shrink-0 items-center rounded-full p-0.5"
          :class="enabled ? 'bg-switch-on' : 'bg-switch-off'"
        >
          <span
            class="size-3 rounded-full bg-white shadow-sm motion-safe:transition-transform"
            :class="{ 'translate-x-3': enabled }"
          />
        </span>
      </template>
    </button>
  </AppTooltip>
</template>
<script setup lang="ts">
  defineProps<{ compact: boolean }>();
  const enabled = defineModel<boolean>({ required: true });
  const { t } = useI18n({ useScope: 'global' });
</script>
