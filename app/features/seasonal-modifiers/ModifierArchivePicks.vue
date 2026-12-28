<template>
  <UAlert
    v-if="shared"
    color="info"
    variant="soft"
    :title="t('page.seasonal_modifiers.archive_shared_note')"
  >
    <template #actions>
      <UButton
        :to="{ path: route.path, query: { ...route.query, kord: undefined } }"
        :label="t('page.seasonal_modifiers.archive_mine')"
      />
    </template>
  </UAlert>
  <div v-else class="flex flex-wrap items-center justify-between gap-2">
    <p class="text-surface-300 text-sm">
      {{
        ids.length
          ? t('page.seasonal_modifiers.archive_picks')
          : t('page.seasonal_modifiers.archive_empty')
      }}
    </p>
    <UButton
      v-if="ids.length"
      color="neutral"
      variant="outline"
      size="sm"
      icon="i-mdi-share-variant"
      :label="t('page.seasonal_modifiers.share')"
      @click="share"
    />
    <UButton
      v-else
      to="/settings#imports"
      color="neutral"
      variant="outline"
      size="sm"
      icon="i-mdi-account-arrow-up"
      :label="t('page.seasonal_modifiers.import_action')"
    />
  </div>
</template>
<script setup lang="ts">
  import { useCopyToClipboard } from '@/composables/useCopyToClipboard';
  import { seasonPicksPath } from '@/utils/seasonPicks';
  const props = defineProps<{ ids: readonly string[]; shared: boolean }>();
  const { t } = useI18n({ useScope: 'global' });
  const route = useRoute();
  const { copyToClipboard } = useCopyToClipboard();
  function share() {
    const url = new URL(seasonPicksPath(1, props.ids), window.location.origin);
    void copyToClipboard(url.href, { revealValue: false });
  }
</script>
