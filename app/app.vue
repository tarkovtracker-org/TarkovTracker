<template>
  <UApp :tooltip="{ delayDuration: 300 }">
    <NuxtRouteAnnouncer />
    <NuxtLayout>
      <NuxtErrorBoundary @error="handlePageError">
        <NuxtPage />
        <template #error="{ clearError, error }">
          <div class="bg-surface-900 border-surface-700/60 rounded-xl border p-6 text-center">
            <p class="text-surface-100 text-sm">{{ getPageErrorMessage(error) }}</p>
            <UButton
              class="mt-4"
              color="primary"
              size="sm"
              @click="handlePageRetry(clearError, error)"
            >
              {{ t('common.retry', 'Retry') }}
            </UButton>
          </div>
        </template>
      </NuxtErrorBoundary>
    </NuxtLayout>
    <ClientOnly>
      <AppInitialization />
      <TarkovAccessGate />
    </ClientOnly>
  </UApp>
</template>
<script setup lang="ts">
  import AppInitialization from '@/components/AppInitialization.client.vue';
  import { useRouteSeo } from '@/composables/useRouteSeo';
  import { provideAppRaidPosition } from '@/features/maps/composables/useAppRaidPosition';
  import { provideAppTeamMapPositions } from '@/features/maps/composables/useAppTeamMapPositions';
  import { listErrorTextCandidates, readErrorText } from '@/utils/errorDiagnostics';
  import { logger } from '@/utils/logger';
  const CHUNK_ERROR_PATTERNS = [
    /ChunkLoadError/i,
    /Failed to fetch dynamically imported module/i,
    /Failed to load module script/i,
    /Importing a module script failed/i,
    /Loading (CSS )?chunk/i,
  ];
  const NETWORK_ERROR_PATTERNS = [
    /ERR_NETWORK_ACCESS_DENIED/i,
    /NETWORK_ACCESS_DENIED/i,
    /Failed to fetch/i,
    /NetworkError/i,
    /Load failed/i,
  ];
  const AUTO_RETRY_STORAGE_KEY = 'tt:auto-reload-on-asset-error';
  const AUTO_RETRY_COOLDOWN_MS = 120000;
  useRouteSeo();
  if (import.meta.client) provideAppTeamMapPositions(provideAppRaidPosition());
  const route = useRoute();
  const { locale, t } = useI18n();
  useHead(() => ({ htmlAttrs: { lang: locale.value } }));
  const handlePageError = (error: unknown) => {
    logger.error('[AppErrorBoundary]', {
      error,
      route: route.fullPath,
    });
    if (!isChunkLoadError(error) || !shouldAutoRetryChunkReload()) {
      return;
    }
    markChunkReloadAttempt();
    logger.warn('[ChunkRecovery] Triggering hard reload after chunk load failure', {
      route: route.fullPath,
    });
    forceHardReload();
  };
  const handlePageRetry = (clearError: () => void, error: unknown): void => {
    if (isChunkLoadError(error) || isNetworkRequestError(error)) {
      markChunkReloadAttempt();
      forceHardReload();
      return;
    }
    clearError();
  };
  const matchesAnyPattern = (error: unknown, patterns: RegExp[]): boolean => {
    const messages = listErrorTextCandidates(error);
    return messages.some((message) => patterns.some((pattern) => pattern.test(message)));
  };
  const isChunkLoadError = (error: unknown): boolean =>
    matchesAnyPattern(error, CHUNK_ERROR_PATTERNS);
  const isNetworkRequestError = (error: unknown): boolean =>
    matchesAnyPattern(error, NETWORK_ERROR_PATTERNS);
  const shouldAutoRetryChunkReload = (): boolean => {
    if (!import.meta.client) {
      return false;
    }
    try {
      // A missing or unreadable attempt parses as NaN and allows the retry.
      const lastAttemptAt = Number.parseInt(
        String(window.sessionStorage.getItem(AUTO_RETRY_STORAGE_KEY)),
        10
      );
      return Number.isNaN(lastAttemptAt) || Date.now() - lastAttemptAt > AUTO_RETRY_COOLDOWN_MS;
    } catch {
      return true;
    }
  };
  const markChunkReloadAttempt = (): void => {
    if (!import.meta.client) {
      return;
    }
    try {
      window.sessionStorage.setItem(AUTO_RETRY_STORAGE_KEY, String(Date.now()));
    } catch {
      return;
    }
  };
  const forceHardReload = (): void => {
    if (!import.meta.client) {
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set('_tt_retry', String(Date.now()));
    window.location.replace(url.toString());
  };
  const getPageErrorMessage = (error: unknown): string => {
    const resolveErrorMessage = (key: string, fallback: string): string => {
      const localized = t(key);
      if (localized.trim().length === 0 || localized === key) {
        return fallback;
      }
      return localized;
    };
    if (isChunkLoadError(error)) {
      return resolveErrorMessage(
        'errors.chunk_load_blocked',
        'A required app file could not load. Please retry. If this keeps happening, your ISP or region may be blocking access.'
      );
    }
    if (isNetworkRequestError(error)) {
      return resolveErrorMessage(
        'errors.network_access_denied',
        'A required network request was blocked. Please retry. If it keeps failing, try VPN or Cloudflare WARP.'
      );
    }
    const message = readErrorText(error);
    if (message.length > 0) {
      return message;
    }
    return t('errors.generic_fallback');
  };
</script>
