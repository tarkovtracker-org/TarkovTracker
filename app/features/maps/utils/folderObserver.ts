import type { ScreenshotDirectory } from '@/features/maps/composables/useRememberedRaidFolder';
interface FolderObserver {
  observe(directory: ScreenshotDirectory): Promise<void>;
  disconnect(): void;
}
type FolderObserverCtor = new (callback: () => void) => FolderObserver;
const ignoreFailure = () => {
  // Observing only makes a hidden tab faster. The polling fallback still runs.
};
/**
 * Reports changes in a folder where the browser supports it.
 *
 * Hidden tabs can have their timers slowed to one a minute, but not these notifications.
 *
 * @returns Stops observing.
 */
export function observeFolder(directory: ScreenshotDirectory, onChange: () => void): () => void {
  const { FileSystemObserver } = globalThis as typeof globalThis & {
    FileSystemObserver?: FolderObserverCtor;
  };
  if (!FileSystemObserver) return ignoreFailure;
  try {
    const observer = new FileSystemObserver(onChange);
    void observer.observe(directory).catch(ignoreFailure);
    return () => observer.disconnect();
  } catch {
    return ignoreFailure;
  }
}
