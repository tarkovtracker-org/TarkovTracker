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
      class="text-muted hover:bg-state-hover hover:text-highlighted focus-visible:outline-primary flex min-h-11 items-center rounded-md px-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 md:min-h-9"
      :class="compact ? 'w-10 justify-center' : 'w-full'"
      @click="enabled = !enabled"
    >
      <span class="relative flex shrink-0" aria-hidden="true">
        <UIcon name="i-lucide-snowflake" class="size-5" />
        <span
          v-if="!enabled && compact"
          class="ring-surface-900 absolute top-1/2 left-1/2 h-0.5 w-6 -translate-x-1/2 rotate-45 rounded-full bg-current ring-1"
        />
      </span>
      <template v-if="!compact">
        <span class="ml-3 min-w-0 flex-1 truncate text-left">
          {{ t('settings.appearance.winter') }}
        </span>
        <span class="text-dimmed ml-2 text-[13px]" aria-hidden="true">
          {{ enabled ? t('common.on', 'On') : t('common.off', 'Off') }}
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
