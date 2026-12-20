import { normalizeBuildCommit } from '@/utils/buildCommit';
import {
  emptyRuntimeCounts,
  runtimeSink,
  type RuntimeSignal,
} from '@/utils/progressDiagnosticEvent';
export const sendDiagnostic = (sink: string, body: string): void => {
  try {
    void fetch(sink, {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      body,
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
    }).catch(() => {});
  } catch {
    /* Some browsers reject a keepalive request synchronously. */
  }
};
let recordSignal: ((signal: RuntimeSignal) => void) | undefined;
export const countRuntimeSignal = (signal: RuntimeSignal) => recordSignal?.(signal);
/** Installed only by the client plugin. No error objects, identifiers or per-event timestamps. */
export const installRuntimeDiagnostics = (config: {
  runtimeDiagnostics: unknown;
  progressDiagnosticSinkUrl: unknown;
  buildCommit: unknown;
}) => {
  const sink = runtimeSink(config);
  if (!sink) return;
  const buildCommit = normalizeBuildCommit(config.buildCommit);
  let counts = emptyRuntimeCounts();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let remaining = 30;
  const flush = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    remaining--;
    const batch = counts;
    counts = emptyRuntimeCounts();
    sendDiagnostic(
      sink,
      JSON.stringify({ args: ['runtime_counts', { buildCommit, counts: batch }] })
    );
  };
  recordSignal = (signal) => {
    if (!remaining) return;
    counts[signal] = Math.min(counts[signal] + 1, 1000);
    timer ??= setTimeout(flush, 30_000);
  };
  window.addEventListener('pagehide', flush);
  return () => {
    clearTimeout(timer);
    recordSignal = undefined;
    window.removeEventListener('pagehide', flush);
  };
};
