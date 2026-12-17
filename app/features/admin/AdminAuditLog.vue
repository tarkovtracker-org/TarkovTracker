<script setup lang="ts">
  import {
    resolveAuditAdminName,
    resolveAuditLogFetchFailure,
  } from '@/features/admin/adminAuditRecords';
  import { useSystemStoreWithSupabase } from '@/stores/useSystemStore';
  import type { AuditLogEntry, AuditLogFetchFailure } from '@/features/admin/adminAuditRecords';
  import type { PostgrestError } from '@supabase/supabase-js';
  const { $supabase } = useNuxtApp();
  const { systemStore, hasInitiallyLoaded } = useSystemStoreWithSupabase();
  const { locale, t } = useI18n({ useScope: 'global' });
  const logs = ref<AuditLogEntry[]>([]);
  const isLoading = ref(true);
  const error = ref<string | null>(null);
  const errorDescription = ref<string | null>(null);
  const isUserAuthenticated = computed(() => {
    // The system store is already filtered by user_id in the Supabase subscription,
    // so we just need to verify the user is logged in and has an ID
    return !!$supabase.user?.id;
  });
  const waitForSystemLoad = async (timeoutMs = 4000) => {
    if (hasInitiallyLoaded.value && isUserAuthenticated.value) return true;
    return await new Promise<boolean>((resolve) => {
      const stop = watch(
        () => [hasInitiallyLoaded.value, isUserAuthenticated.value],
        ([loaded, ready]) => {
          if (loaded && ready) {
            stop();
            resolve(true);
          }
        },
        { immediate: true }
      );
      setTimeout(() => {
        stop();
        resolve(hasInitiallyLoaded.value && isUserAuthenticated.value);
      }, timeoutMs);
    });
  };
  const stopWithError = (messageKey: string) => {
    error.value = t(messageKey);
    isLoading.value = false;
  };
  const showFetchFailure = ({ errorKey, descriptionKey }: AuditLogFetchFailure) => {
    error.value = t(errorKey);
    if (descriptionKey) errorDescription.value = t(descriptionKey);
  };
  const applyFetchResult = (result: {
    data: AuditLogEntry[] | null;
    error: PostgrestError | null;
  }) => {
    if (!result.error) {
      logs.value = result.data || [];
      return;
    }
    const failure = resolveAuditLogFetchFailure(result.error.code);
    if (!failure) throw result.error;
    showFetchFailure(failure);
  };
  const loadLogs = async () => {
    try {
      applyFetchResult(
        await $supabase.client
          .from('admin_audit_log')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(50)
      );
    } catch (e) {
      error.value = e instanceof Error ? e.message : t('admin.audit_log_fetch_failed');
    } finally {
      isLoading.value = false;
    }
  };
  const fetchLogs = async () => {
    isLoading.value = true;
    error.value = null;
    errorDescription.value = null;
    // Defensive check: Ensure user is logged in
    if (!$supabase.user.loggedIn) {
      stopWithError('admin.audit_log_login_required');
      return;
    }
    // Wait for system store to load and verify admin status
    const loaded = await waitForSystemLoad();
    if (!loaded || !systemStore.isAdmin) {
      stopWithError('admin.audit_log_admin_required');
      return;
    }
    await loadLogs();
  };
  // Shows the current user's profile name, otherwise the name recorded with the entry.
  const getAdminDisplay = (log: AuditLogEntry) => resolveAuditAdminName(log, $supabase.user);
  const formatDate = (timestamp: string) => {
    return new Date(timestamp).toLocaleString(locale.value, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };
  const getActionIcon = (action: string) => {
    if (action.includes('supporter')) return 'i-mdi-credit-card-check';
    if (action.includes('cache')) return 'i-mdi-cached';
    return 'i-mdi-shield-account';
  };
  const getActionColor = (action: string) => {
    if (action.includes('supporter')) return 'success';
    if (action.includes('purge')) return 'warning';
    return 'info';
  };
  onMounted(fetchLogs);
</script>
<template>
  <GenericCard
    icon="i-mdi-history"
    icon-color="info"
    highlight-color="secondary"
    :fill-height="false"
    :title="t('admin.audit_log_title')"
    title-classes="text-lg font-semibold"
  >
    <template #title-right>
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-mdi-refresh"
        :loading="isLoading"
        @click="fetchLogs"
      >
        {{ t('admin.refresh_button') }}
      </UButton>
    </template>
    <template #content>
      <div class="px-4 py-4">
        <!-- Loading state -->
        <div v-if="isLoading" class="flex items-center justify-center py-8">
          <UIcon name="i-mdi-loading" class="text-surface-400 size-6 animate-spin" />
        </div>
        <!-- Error state -->
        <UAlert
          v-else-if="error"
          icon="i-mdi-alert-circle"
          color="error"
          variant="soft"
          :title="error"
          :description="errorDescription || undefined"
        />
        <!-- Empty state -->
        <div v-else-if="logs.length === 0" class="text-surface-400 py-8 text-center">
          <UIcon name="i-mdi-clipboard-text-off" class="mb-2 size-8" />
          <p>{{ t('admin.no_actions_recorded') }}</p>
        </div>
        <!-- Log entries -->
        <div v-else class="space-y-2">
          <div
            v-for="log in logs"
            :key="log.id"
            class="border-surface-700 bg-surface-800/50 rounded-lg border p-3"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <UBadge :color="getActionColor(log.action)" variant="soft" size="sm">
                  <UIcon :name="getActionIcon(log.action)" class="mr-1 size-3" />
                  {{ log.action }}
                </UBadge>
                <span class="text-surface-400 text-xs">{{ t('admin.audit_log_by') }}</span>
                <UBadge color="neutral" variant="outline" size="xs" class="font-mono">
                  {{ getAdminDisplay(log) }}
                </UBadge>
              </div>
              <span class="text-surface-500 text-xs">
                {{ formatDate(log.created_at) }}
              </span>
            </div>
            <div v-if="log.details" class="text-surface-400 mt-2 text-xs">
              <pre
                class="bg-surface-900 overflow-x-auto rounded p-2 font-mono text-xs whitespace-pre-wrap"
                >{{ JSON.stringify(log.details, null, 2) }}</pre>
            </div>
          </div>
        </div>
      </div>
    </template>
  </GenericCard>
</template>
