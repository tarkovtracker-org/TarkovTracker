import { usePwa, type BeforeInstallPromptEvent } from '@/composables/usePwa';
import { logger } from '@/utils/logger';
import { defineNuxtPlugin } from '#app';
function watchInstallingWorker(worker: ServiceWorker | null, markUpdateAvailable: () => void) {
  if (!worker) return;
  worker.addEventListener('statechange', () => {
    if (worker.state === 'installed' && navigator.serviceWorker.controller) {
      markUpdateAvailable();
    }
  });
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
  if (!('serviceWorker' in navigator)) return;
  const register = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        pwa.setRegistration(reg);
        reg.addEventListener('updatefound', () => {
          watchInstallingWorker(reg.installing, pwa.markUpdateAvailable);
        });
      })
      .catch((error) => {
        logger.warn('[PWA] Service Worker registration failed:', error);
      });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
});
