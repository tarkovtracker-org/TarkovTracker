import { spawn } from 'node:child_process';
function stopGroup(child) {
  if (!child.pid) return;
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
}
export function runChild(command, args, { env, stdio = 'inherit', signal } = {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    // The Unix process group includes pnpm's Playwright, Nuxt and browser children.
    const child = spawn(command, args, { detached: true, env, stdio });
    const interrupt = () => {
      try {
        stopGroup(child);
      } catch (error) {
        reject(error);
      }
    };
    signal?.addEventListener('abort', interrupt, { once: true });
    child.once('error', reject);
    child.once('close', (code, reason) => {
      signal?.removeEventListener('abort', interrupt);
      if (signal?.aborted) reject(signal.reason);
      else if (code !== 0)
        reject(new Error(`${command} did not complete (code=${code}, signal=${reason})`));
      else resolve();
    });
  });
}
