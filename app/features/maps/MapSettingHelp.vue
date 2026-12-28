<template>
  <UPopover :open="open" arrow :content="contentOptions" @update:open="setOpen">
    <button
      type="button"
      class="focus-visible:ring-primary-400 text-surface-400 hover:text-surface-100 inline-flex size-6 shrink-0 cursor-help items-center justify-center rounded-full focus:outline-none focus-visible:ring-2"
      :aria-label="t('maps.setting_help', { name })"
      data-testid="map-setting-help"
      @pointerenter="openOnHover"
      @pointerleave="scheduleHoverClose"
      @focus="openOnFocus"
      @blur="closeOnBlur"
      @click.capture="keepHoverOpen"
    >
      <UIcon name="i-mdi-help-circle-outline" class="size-4" aria-hidden="true" />
    </button>
    <template #content>
      <div
        class="text-surface-200 max-w-64 space-y-1.5 p-2.5 text-xs leading-snug"
        @pointerenter="cancelHoverClose"
        @pointerleave="scheduleHoverClose"
      >
        <p v-for="line in lines" :key="line">{{ line }}</p>
      </div>
    </template>
  </UPopover>
</template>
<script setup lang="ts">
  import { useTaskCardPreview } from '@/features/tasks/composables/useTaskCardPreview';
  /** A question mark beside a setting. Hover or keyboard focus shows the help; a tap toggles it. */
  const props = defineProps<{ name: string; lines: string[] }>();
  const { t } = useI18n({ useScope: 'global' });
  const {
    open,
    setOpen,
    openOnHover,
    openOnFocus,
    closeOnBlur,
    scheduleHoverClose,
    cancelHoverClose,
    onOpenAutoFocus,
    onCloseAutoFocus,
    keepHoverOpen,
  } = useTaskCardPreview();
  const contentOptions = computed(() => ({
    'aria-label': t('maps.setting_help', { name: props.name }),
    side: 'top' as const,
    sideOffset: 6,
    onOpenAutoFocus,
    onCloseAutoFocus,
  }));
</script>
