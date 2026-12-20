import { readStringField } from '@/utils/errorDiagnostics';
import { logger } from '@/utils/logger';
import { countRuntimeSignal, installRuntimeDiagnostics } from '@/utils/runtimeDiagnostics';
export default defineNuxtPlugin((nuxtApp) => {
  const disposeDiagnostics = installRuntimeDiagnostics(nuxtApp.$config.public);
  const previousErrorHandler = nuxtApp.vueApp.config.errorHandler;
  nuxtApp.vueApp.config.errorHandler = (error, instance, info) => {
    countRuntimeSignal('vue');
    logger.error('[VueError]', {
      componentName: readStringField(instance?.$?.type, 'name'),
      error,
      info,
      route: window.location.pathname,
    });
    previousErrorHandler?.(error, instance, info);
  };
  const onWindowError = (event: ErrorEvent) => {
    countRuntimeSignal('window');
    logger.error('[WindowError]', {
      error: event.error,
      filename: event.filename,
      line: event.lineno,
      message: event.message,
      route: window.location.pathname,
    });
  };
  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    countRuntimeSignal('unhandled_rejection');
    logger.error('[UnhandledRejection]', {
      reason: event.reason,
      route: window.location.pathname,
    });
  };
  window.addEventListener('error', onWindowError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);
  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      disposeDiagnostics?.();
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    });
  }
});
