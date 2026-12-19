<script setup lang="ts">
  import PageHeader from '@/components/ui/PageHeader.vue';
  import AdminSeasonPassReview from '@/features/admin/AdminSeasonPassReview.vue';
  import { useSystemStoreWithSupabase } from '@/stores/useSystemStore';
  import { logger } from '@/utils/logger';
  definePageMeta({
    middleware: ['admin'],
  });
  const { t } = useI18n({ useScope: 'global' });
  const { $supabase } = useNuxtApp();
  const router = useRouter();
  const { systemStore, hasInitiallyLoaded, loadError } = useSystemStoreWithSupabase();
  const errorReference = ref<string | null>(null);
  watch(loadError, (error) => {
    if (error) {
      const errorId = `ERR-${Date.now().toString(36).toUpperCase()}`;
      logger.error(`[Admin Page Error ${errorId}]:`, error);
      errorReference.value = errorId;
    } else {
      errorReference.value = null;
    }
  });
  watch(
    [hasInitiallyLoaded, () => systemStore.isAdmin, loadError],
    ([loaded, adminStatus, error]) => {
      if (loaded && !adminStatus && !error) {
        router.push('/');
      }
    },
    { immediate: true }
  );
</script>
<template>
  <div v-if="!hasInitiallyLoaded" class="flex min-h-[50vh] items-center justify-center">
    <div class="text-center">
      <UIcon name="i-mdi-loading" class="text-primary-400 h-12 w-12 animate-spin" />
      <p class="text-surface-400 mt-4">{{ t('admin.verifying_access') }}</p>
    </div>
  </div>
  <div v-else-if="loadError" class="flex min-h-[50vh] items-center justify-center px-4">
    <UAlert
      icon="i-mdi-alert-circle"
      color="error"
      variant="soft"
      :title="t('admin.error_title')"
      :description="
        t('admin.load_error_description', { reference: errorReference ?? t('admin.no_reference') })
      "
    />
  </div>
  <div v-else-if="systemStore.isAdmin" class="px-3 py-6 sm:px-6">
    <div class="mx-auto max-w-350 space-y-6">
      <PageHeader :title="t('common.admin_panel')" />
      <UAlert
        icon="i-mdi-alert"
        color="warning"
        variant="soft"
        :title="t('admin.access_warning_title')"
      >
        <template #description>
          {{
            t('admin.access_warning_description', {
              user: $supabase.user?.email || $supabase.user?.displayName || t('common.unknown'),
            })
          }}
        </template>
      </UAlert>
      <div class="grid gap-6 lg:grid-cols-2">
        <AdminSeasonPassReview />
        <AdminSupporterAccessCard />
        <AdminTwitchConfigCard />
        <AdminCacheCard />
        <AdminAuditLog />
        <GenericCard
          icon="i-mdi-open-in-new"
          icon-color="primary"
          :fill-height="false"
          :title="t('admin.local_weapon_builder_title')"
          title-classes="text-lg font-semibold"
        >
          <template #content>
            <div class="space-y-3 px-4 py-4">
              <p class="text-surface-400 text-sm">
                {{ t('admin.local_weapon_builder_description') }}
              </p>
              <a
                href="http://127.0.0.1:5173/"
                target="_blank"
                rel="noopener noreferrer"
                class="text-primary-400 hover:text-primary-300 focus-visible:outline-primary-400 inline-block rounded-sm py-2 text-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {{ t('admin.open_local_weapon_builder') }}
              </a>
            </div>
          </template>
        </GenericCard>
      </div>
    </div>
  </div>
</template>
