<template>
  <ContextMenu ref="menu">
    <template #default="{ close }">
      <!-- Task Options -->
      <template v-if="taskWikiLink">
        <ContextMenuItem
          icon="/img/logos/wikilogo.webp"
          :label="t('common.view_on_wiki', 'View on Wiki')"
          @click="
            openLink(taskWikiLink);
            close();
          "
        />
        <div v-if="hasItemEntries" class="border-surface-700 my-1 border-t" />
      </template>
      <!-- Item Options -->
      <ContextMenuItem
        v-if="wikiLink"
        icon="/img/logos/wikilogo.webp"
        :label="t('common.view_on_wiki', 'View on Wiki')"
        @click="
          openLink(wikiLink);
          close();
        "
      />
      <ContextMenuItem
        v-if="devLink"
        icon="/img/logos/tarkovdevlogo.webp"
        :label="t('common.view_on_tarkov_dev', 'View on Tarkov.dev')"
        @click="
          openLink(devLink);
          close();
        "
      />
      <div v-if="showCopyDivider" class="border-surface-700 my-1 border-t" />
      <ContextMenuItem
        v-if="itemName"
        icon="i-mdi-content-copy"
        :label="t('page.tasks.questcard.copy_item_name', 'Copy Item Name')"
        @click="
          emit('copy');
          close();
        "
      />
    </template>
  </ContextMenu>
</template>
<script setup lang="ts">
  import { openExternalUrl } from '@/utils/redirect';
  import type ContextMenu from '@/components/ui/ContextMenu.vue';
  /**
   * GameItem's right-click menu: the task wiki page, then the item's wiki and tarkov.dev pages,
   * then copying the item name, with a divider between the groups that are present. The parent
   * supplies links that are already trusted and mounts the menu on first use.
   */
  const props = defineProps<{
    taskWikiLink?: string;
    wikiLink?: string;
    devLink?: string;
    itemName?: string | null;
  }>();
  const emit = defineEmits<{
    copy: [];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const menu = ref<InstanceType<typeof ContextMenu>>();
  const hasItemEntries = computed(() => Boolean(props.wikiLink || props.devLink || props.itemName));
  const showCopyDivider = computed(() =>
    Boolean(props.itemName && (props.wikiLink || props.devLink))
  );
  const openLink = (url: string | undefined) => {
    if (url) openExternalUrl(url);
  };
  const open = (event: MouseEvent) => {
    menu.value?.open(event);
  };
  defineExpose({ open });
</script>
