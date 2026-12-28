<template>
  <AppTooltip :text="t('maps.help.title')" :disabled="open" :content="{ side: 'left' }">
    <UPopover
      v-model:open="open"
      arrow
      :content="{ align: 'end', side: 'left', sideOffset: 8 }"
      @update:open="onOpenChange"
    >
      <button
        ref="trigger"
        type="button"
        data-testid="map-help-toggle"
        :aria-label="t('maps.help.title')"
        class="focus-visible:ring-primary-400 hover:bg-state-hover relative flex h-9 w-9 items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset"
        :class="
          open
            ? 'bg-primary-500/15 text-primary-100 light:text-primary-900'
            : 'text-surface-200 hover:text-surface-50'
        "
      >
        <span
          v-if="!seen"
          data-testid="map-help-unseen-dot"
          class="bg-primary-400 absolute top-1.5 right-1.5 h-2 w-2 rounded-full"
        />
        <UIcon name="i-mdi-help-circle-outline" class="h-4.5 w-4.5" />
      </button>
      <template #content>
        <MapHelpContent
          :has-multiple-floors="hasMultipleFloors"
          :input-preferences="inputPreferences"
          :resizable="resizable"
          @close="onContentClose"
        />
      </template>
    </UPopover>
  </AppTooltip>
</template>
<script setup lang="ts">
  import MapHelpContent from '@/features/maps/MapHelpContent.vue';
  import { logger } from '@/utils/logger';
  import type { MapInputPreferences } from '@/features/maps/utils/mapInput';
  /** Opens the controls reference; a dot marks it until it has been opened once in this browser. */
  defineProps<{
    hasMultipleFloors: boolean;
    resizable: boolean;
    inputPreferences: MapInputPreferences;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const SEEN_KEY = 'mapHelpSeen';
  const SEEN_EVENT = 'map-help-seen';
  const open = ref(false);
  const seen = ref(false);
  const trigger = useTemplateRef<HTMLElement>('trigger');
  const onSeenElsewhere = () => {
    seen.value = true;
  };
  onMounted(() => {
    try {
      seen.value = window.localStorage.getItem(SEEN_KEY) === 'true';
    } catch (error) {
      logger.warn('[MapHelpButton] Failed to read map help flag:', error);
    }
    window.addEventListener(SEEN_EVENT, onSeenElsewhere);
  });
  onUnmounted(() => window.removeEventListener(SEEN_EVENT, onSeenElsewhere));
  const markSeen = () => {
    if (seen.value) return;
    seen.value = true;
    try {
      window.localStorage.setItem(SEEN_KEY, 'true');
    } catch (error) {
      logger.warn('[MapHelpButton] Failed to persist map help seen flag:', error);
    }
    window.dispatchEvent(new CustomEvent(SEEN_EVENT));
  };
  let openedByUser = false;
  /** Whether focus is still in the popover, or was lost when its content went away. */
  const isFocusInHelp = () => {
    const focused = document.activeElement;
    return !focused || focused === document.body || !!focused.closest('[data-testid="map-help"]');
  };
  /** Return focus to the button after closing, unless the user has already moved on. */
  const onOpenChange = (isOpen: boolean) => {
    if (isOpen) {
      openedByUser = true;
      return;
    }
    if (!openedByUser) return;
    openedByUser = false;
    if (isFocusInHelp()) nextTick(() => trigger.value?.focus());
  };
  const onContentClose = () => {
    open.value = false;
    onOpenChange(false);
  };
  watch(open, (isOpen) => {
    if (isOpen) markSeen();
  });
</script>
