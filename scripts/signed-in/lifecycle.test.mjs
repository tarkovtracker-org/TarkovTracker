// @vitest-environment node
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { SUPABASE_ORIGIN } from './targets.mjs';
const runnerPath = fileURLToPath(new URL('./run.mjs', import.meta.url));
const root = fileURLToPath(new URL('../..', import.meta.url));
async function fakeCommands(bin, trace) {
  await mkdir(bin);
  await writeFile(join(bin, 'docker'), '#!/bin/sh\necho unix:///var/run/docker.sock\n', {
    mode: 0o700,
  });
  await writeFile(
    join(bin, 'pnpm'),
    `#!/usr/bin/env node
const { appendFileSync } = require('node:fs');
const args = process.argv.slice(2);
const record = (value) => appendFileSync(${JSON.stringify(trace)}, value + '\\n');
if (args[1] === 'supabase') {
  switch (args[4]) {
    case 'start': record(args[3]); break;
    case 'status': console.log(${JSON.stringify(
      JSON.stringify({
        API_URL: SUPABASE_ORIGIN,
        ANON_KEY: 'fixture',
        SERVICE_ROLE_KEY: 'fixture',
      })
    )}); break;
    case 'stop': record('stack stopped'); break;
    default: process.exitCode = 1;
  }
} else if (args[1] === 'playwright') {
  process.on('SIGTERM', () => setTimeout(() => {
    record('browser stopped');
    process.exit(0);
  }, 30));
  record('browser started');
  setInterval(() => {}, 1000);
} else {
  process.exitCode = 1;
}
`,
    { mode: 0o700 }
  );
}
test.skipIf(process.platform === 'win32').each([
  ['SIGINT', 130],
  ['SIGTERM', 143],
])('cleans up the child, Supabase and workdir on %s', async (signal, expected) => {
  const directory = await mkdtemp(join(tmpdir(), 'tt-signed-in-signal-'));
  const bin = join(directory, 'bin');
  const trace = join(directory, 'trace');
  await fakeCommands(bin, trace);
  const runner = spawn(process.execPath, [runnerPath], {
    cwd: root,
    env: {
      ...process.env,
      DOCKER_CONTEXT: '',
      DOCKER_HOST: '',
      TMPDIR: directory,
      PATH: [bin, process.env.PATH].join(delimiter),
    },
    stdio: 'ignore',
  });
  const exited = once(runner, 'close');
  try {
    await expect
      .poll(() => readFile(trace, 'utf8').catch(() => ''), { timeout: 5000 })
      .toContain('browser started');
    runner.kill(signal);
    await expect(exited).resolves.toEqual([expected, null]);
    const [workdir, ...events] = (await readFile(trace, 'utf8')).trim().split('\n');
    expect(events).toEqual(['browser started', 'browser stopped', 'stack stopped']);
    await expect(access(workdir)).rejects.toHaveProperty('code', 'ENOENT');
  } finally {
    runner.kill('SIGTERM');
    await exited;
    await rm(directory, { recursive: true, force: true });
  }
});
