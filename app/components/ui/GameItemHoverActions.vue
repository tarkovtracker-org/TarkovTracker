<template>
  <div
    class="absolute inset-0 flex items-center justify-center gap-2 rounded bg-black/80 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
  >
    <AppTooltip v-if="devLink" :text="t('common.view_on_tarkov_dev', 'View on Tarkov.dev')">
      <a
        :href="devLink"
        target="_blank"
        rel="noopener noreferrer"
        class="text-surface-200 inline-flex items-center justify-center rounded p-1.5 transition-colors hover:bg-white/20 hover:text-white"
        @click.stop
      >
        <NuxtImg
          src="/img/logos/tarkovdevlogo.webp"
          alt="tarkov.dev"
          width="20"
          height="20"
          sizes="20px"
          class="h-5 w-5"
        />
      </a>
    </AppTooltip>
    <AppTooltip v-if="wikiLink" :text="t('common.view_on_wiki', 'View on Wiki')">
      <a
        :href="wikiLink"
        target="_blank"
        rel="noopener noreferrer"
        class="text-surface-200 inline-flex items-center justify-center rounded p-1.5 transition-colors hover:bg-white/20 hover:text-white"
        @click.stop
      >
        <NuxtImg
          src="/img/logos/wikilogo.webp"
          alt="Wiki"
          width="20"
          height="20"
          sizes="20px"
          class="h-5 w-5"
        />
      </a>
    </AppTooltip>
    <AppTooltip v-if="itemName" :text="t('page.tasks.questcard.copy_item_name', 'Copy Item Name')">
      <button
        type="button"
        class="text-surface-200 light:text-white inline-flex cursor-pointer items-center justify-center rounded p-1.5 transition-colors hover:bg-white/20 hover:text-white"
        @click.stop="emit('copy')"
      >
        <UIcon name="i-mdi-content-copy" class="h-5 w-5" />
      </button>
    </AppTooltip>
  </div>
</template>
<script setup lang="ts">
  /**
   * The quick links GameItem overlays on its full-row display while hovered or focused. The
   * parent supplies links that are already trusted and decides when the overlay shows.
   */
  defineProps<{
    devLink?: string;
    wikiLink?: string;
    itemName?: string | null;
  }>();
  const emit = defineEmits<{
    copy: [];
  }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
