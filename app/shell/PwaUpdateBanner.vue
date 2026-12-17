<template>
  <!-- Persistent live region announces app updates when a waiting Service Worker becomes ready. -->
  <div role="status" aria-live="polite" data-testid="pwa-update-banner-region">
    <div v-if="showUpdateBanner" class="px-3 pt-3 sm:px-6" data-testid="pwa-update-banner">
      <UAlert
        :icon="hasUnsaved ? 'i-mdi-alert-outline' : 'i-mdi-update'"
        :color="hasUnsaved ? 'warning' : 'info'"
        variant="soft"
        :title="hasUnsaved ? t('pwa.update_unsaved_title') : t('pwa.update_title')"
        :description="
          hasUnsaved ? t('pwa.update_unsaved_description') : t('pwa.update_description')
        "
        close
      >
        <template #actions>
          <div class="flex flex-wrap items-center gap-2">
            <UButton
              v-if="hasUnsaved"
              size="xs"
              color="warning"
              variant="outline"
              to="/settings#backup-restore"
              prefetch-on="interaction"
              trailing-icon="i-mdi-arrow-right"
              data-testid="pwa-update-backup-link"
            >
              {{ t('pwa.review_backup_link', { section: t('common.backup_restore') }) }}
            </UButton>
            <UButton
              size="xs"
              :color="hasUnsaved ? 'warning' : 'primary'"
              variant="solid"
              icon="i-mdi-refresh"
              :disabled="hasUnsaved || isApplyingUpdate"
              :loading="isApplyingUpdate"
              data-testid="pwa-update-reload"
              @click="applyUpdate"
            >
              {{ t('pwa.reload_action') }}
            </UButton>
          </div>
        </template>
        <template #close="{ ui }">
          <UButton
            icon="i-mdi-close"
            color="neutral"
            variant="link"
            :aria-label="t('common.close')"
            :class="ui.close?.()"
            data-testid="pwa-update-dismiss"
            @click="handleDismiss"
          />
        </template>
      </UAlert>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { usePwa } from '@/composables/usePwa';
  import { hasUnsavedProgressChanges } from '@/stores/tarkov/progressSaveStatus';
  const { t } = useI18n({ useScope: 'global' });
  const { showUpdateBanner, isApplyingUpdate, updateBlockedByUnsaved, applyUpdate, dismissUpdate } =
    usePwa();
  const hasUnsaved = computed(() => updateBlockedByUnsaved.value || hasUnsavedProgressChanges());
  const handleDismiss = () => {
    dismissUpdate();
    // The dismiss button unmounts with the banner; keep keyboard focus in the page.
    document.getElementById('main-content')?.focus();
  };
</script>
