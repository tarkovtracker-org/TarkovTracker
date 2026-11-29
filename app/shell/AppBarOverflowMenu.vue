<template>
  <span ref="anchor" class="inline-flex">
    <AppTooltip :text="t('common.more')">
      <UDropdownMenu :modal="false" :items="items" :content="content">
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-ellipsis"
          :aria-label="t('common.more')"
          class="relative size-[34px] shrink-0 justify-center rounded-md"
        >
          <span
            v-if="hasUnread"
            aria-hidden="true"
            class="bg-supporter-500 ring-surface-900 absolute top-1.5 right-1.5 size-1.5 rounded-full ring-2"
          />
        </UButton>
      </UDropdownMenu>
    </AppTooltip>
  </span>
</template>
<script setup lang="ts">
  import type { DropdownMenuItem } from '@nuxt/ui';
  type OverflowPanel = 'activity' | 'help' | 'preferences';
  const props = defineProps<{ loggedIn: boolean; hasUnread: boolean }>();
  const emit = defineEmits<{ select: [panel: OverflowPanel] }>();
  const { t } = useI18n({ useScope: 'global' });
  const anchor = useTemplateRef<HTMLElement>('anchor');
  let pendingPanel: OverflowPanel | null = null;
  function clearPending() {
    pendingPanel = null;
  }
  function onCloseAutoFocus(event: Event) {
    if (!pendingPanel) return;
    event.preventDefault();
    const panel = pendingPanel;
    pendingPanel = null;
    emit('select', panel);
  }
  const content = { align: 'end' as const, sideOffset: 8, onCloseAutoFocus };
  const primaryItem = computed<DropdownMenuItem>(() =>
    props.loggedIn
      ? {
          icon: 'i-lucide-bell',
          label: t('common.activity_log'),
          onSelect: () => {
            pendingPanel = 'activity';
          },
        }
      : {
          icon: 'i-lucide-sliders-horizontal',
          label: t('app_bar.preferences'),
          onSelect: () => {
            pendingPanel = 'preferences';
          },
        }
  );
  const items = computed<DropdownMenuItem[][]>(() => [
    [
      primaryItem.value,
      {
        icon: 'i-lucide-circle-help',
        label: t('app_bar.help_community_aria'),
        onSelect: () => {
          pendingPanel = 'help';
        },
      },
    ],
    [
      {
        icon: 'i-mdi-discord',
        label: t('footer.call_to_action.discord'),
        to: 'https://discord.gg/M8nBgA2sT6',
        target: '_blank',
        rel: 'noopener noreferrer',
      },
    ],
  ]);
  defineExpose({ anchor, clearPending });
</script>
