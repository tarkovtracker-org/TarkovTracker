import { usePwa, type BeforeInstallPromptEvent } from '@/composables/usePwa';
import { logger } from '@/utils/logger';
import { sanitizePwaCacheVersion } from '@/utils/pwaCachingPolicy';
import { defineNuxtPlugin, useRuntimeConfig } from '#app';
function resolveClientVersion(): string {
  const config = useRuntimeConfig().public;
  const raw = config.buildCommit || config.appVersion || '';
  return sanitizePwaCacheVersion(String(raw));
}
function postSwMessage(payload: Record<string, unknown>) {
  navigator.serviceWorker.controller?.postMessage(payload);
}
function reportClientVersion(version: string) {
  if (version) postSwMessage({ type: 'CLIENT_ACTIVE', version });
}
function bindClientVersionLifecycle(version: string) {
  reportClientVersion(version);
  navigator.serviceWorker.addEventListener('controllerchange', () => reportClientVersion(version));
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) reportClientVersion(version);
  });
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) postSwMessage({ type: 'CLIENT_CLOSED' });
  });
}
function isSwRuntimeSupported(): boolean {
  return !import.meta.dev && 'serviceWorker' in navigator;
}
const watchedWorkers = new WeakSet<ServiceWorker>();
function watchInstallingWorker(worker: ServiceWorker | null, markUpdateAvailable: () => void) {
  if (!worker || watchedWorkers.has(worker)) return;
  watchedWorkers.add(worker);
  worker.addEventListener('statechange', () => {
    if (worker.state === 'installed' && navigator.serviceWorker.controller) {
      markUpdateAvailable();
    }
  });
}
function registerServiceWorker(pwa: ReturnType<typeof usePwa>, version: string) {
  navigator.serviceWorker
    .register('/sw.js', { scope: '/' })
    .then((reg) => {
      pwa.setRegistration(reg);
      reportClientVersion(version);
      watchInstallingWorker(reg.installing, pwa.markUpdateAvailable);
      reg.addEventListener('updatefound', () => {
        watchInstallingWorker(reg.installing, pwa.markUpdateAvailable);
      });
    })
    .catch((error) => {
      logger.warn('[PWA] Service Worker registration failed:', error);
    });
}
function scheduleRegistration(register: () => void) {
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
export default defineNuxtPlugin(() => {
  if (!import.meta.client) return;
  const pwa = usePwa();
  window.addEventListener('beforeinstallprompt', (event) => {
    pwa.handleBeforeInstallPrompt(event as BeforeInstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => {
    pwa.handleAppInstalled();
  });
  if (!isSwRuntimeSupported()) return;
  const version = resolveClientVersion();
  bindClientVersionLifecycle(version);
  scheduleRegistration(() => registerServiceWorker(pwa, version));
});
