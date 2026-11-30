import { googleAnalyticsReady } from '@/composables/useSupporterFunnelAnalytics';
import type { SetupPath, SetupStep } from '@/features/setup/useSetupCheckpoint';
export type ProgressImportSurface = 'guided_setup' | 'settings';
type ImportSource = 'backup' | 'eft_logs' | 'tarkov_dev';
type ProgressFailure =
  | 'account_changed'
  | 'account_conflict'
  | 'apply_failed'
  | 'cooldown_active'
  | 'empty_selection'
  | 'fetch_failed'
  | 'file_too_large'
  | 'import_limit_exceeded'
  | 'invalid_input'
  | 'level_thresholds_unavailable'
  | 'missing_logs'
  | 'missing_metadata'
  | 'mode_unavailable'
  | 'no_matching_progress'
  | 'outside_active_season'
  | 'parse_failed'
  | 'profile_not_generated'
  | 'profile_stale'
  | 'rate_limited'
  | 'save_unconfirmed'
  | 'verification_failed';
function trackGa4(event: string, params: Record<string, string>) {
  if (!import.meta.client || !window.__ttGoogleAnalyticsReady) return;
  try {
    window.gtag?.('event', event, params);
  } catch {
    // A telemetry error must never change a progress operation's outcome.
  }
}
export function useProgressImportAnalytics(source: ImportSource, surface: ProgressImportSurface) {
  const context = { import_source: source, import_surface: surface };
  const finished = (saveResult: 'cloud_confirmed' | 'applied' | 'recovery_copies_available') =>
    trackGa4('progress_import_finished', { ...context, save_result: saveResult });
  return {
    started: () => trackGa4('progress_import_started', context),
    preview: () => trackGa4('progress_import_preview', context),
    apply: () => trackGa4('progress_import_apply', context),
    saved: (cloudConfirmed: boolean) => finished(cloudConfirmed ? 'cloud_confirmed' : 'applied'),
    recoveryCopiesAvailable: () => finished('recovery_copies_available'),
    failed: (reason: ProgressFailure) =>
      trackGa4('progress_import_finished', {
        ...context,
        save_result: 'failed',
        failure_reason: reason,
      }),
  };
}
export function useSetupStepAnalytics(step: Ref<SetupStep>, path: Ref<SetupPath>) {
  onMounted(() => {
    watch(
      [step, path, googleAnalyticsReady],
      ([currentStep, currentPath, ready]) => {
        if (!ready) return;
        trackGa4('setup_step_view', {
          setup_step: currentStep,
          ...(currentStep === 'start' ? {} : { setup_path: currentPath }),
        });
      },
      { immediate: true, flush: 'post' }
    );
  });
}
export function trackSetupSave(step: 'profile' | 'catch-up', saved: boolean) {
  trackGa4('setup_save_result', { setup_step: step, save_result: saved ? 'confirmed' : 'failed' });
}
