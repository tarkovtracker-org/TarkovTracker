<template>
  <UPopover
    v-model:open="open"
    :reference="showTrigger ? undefined : reference"
    :content="popoverContent"
  >
    <template v-if="showTrigger" #default>
      <AppTooltip :text="t('common.activity_log')" :disabled="open">
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-bell"
          :aria-label="t('common.activity_log')"
          class="relative size-[34px] shrink-0 justify-center rounded-md"
        >
          <span
            v-if="hasUnread"
            aria-hidden="true"
            class="bg-supporter-500 ring-surface-900 absolute top-1.5 right-1.5 size-1.5 rounded-full ring-2"
          />
        </UButton>
      </AppTooltip>
    </template>
    <template #content><ActivityLogPanel /></template>
  </UPopover>
  <span v-if="hasUnread" class="sr-only" aria-live="polite">
    {{ t('activity_log.unread_indicator') }}
  </span>
</template>
<script setup lang="ts">
  const props = defineProps<{
    showTrigger: boolean;
    reference?: HTMLElement;
    hasUnread: boolean;
    onCloseAutoFocus: (event: Event) => void;
  }>();
  const open = defineModel<boolean>('open', { required: true });
  const { t } = useI18n({ useScope: 'global' });
  const ActivityLogPanel = defineAsyncComponent(() => import('@/shell/ActivityLogPanel.vue'));
  function focusOverflowAnchor() {
    if (props.showTrigger) return;
    props.reference?.querySelector('button')?.focus({ preventScroll: true });
  }
  const popoverContent = computed(() => ({
    align: 'end' as const,
    sideOffset: 8,
    collisionPadding: 8,
    'aria-label': t('common.activity_log'),
    onEscapeKeyDown: focusOverflowAnchor,
    onCloseAutoFocus: props.onCloseAutoFocus,
  }));
</script>
