import { readStringField } from '@/utils/errorDiagnostics';
import { logger } from '@/utils/logger';
export default defineNuxtPlugin((nuxtApp) => {
  const previousErrorHandler = nuxtApp.vueApp.config.errorHandler;
  nuxtApp.vueApp.config.errorHandler = (error, instance, info) => {
    logger.error('[VueError]', {
      componentName: readStringField(instance?.$?.type, 'name'),
      error,
      info,
      route: window.location.pathname,
    });
    previousErrorHandler?.(error, instance, info);
  };
  const onWindowError = (event: ErrorEvent) => {
    logger.error('[WindowError]', {
      error: event.error,
      filename: event.filename,
      line: event.lineno,
      message: event.message,
      route: window.location.pathname,
    });
  };
  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    logger.error('[UnhandledRejection]', {
      reason: event.reason,
      route: window.location.pathname,
    });
  };
  window.addEventListener('error', onWindowError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);
  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    });
  }
});
