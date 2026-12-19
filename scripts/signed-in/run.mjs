import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { localDockerEnvironment } from '../checks/check-supabase-ci.mjs';
import { runChild } from './lifecycle.mjs';
import { APP_ORIGIN, SUPABASE_ORIGIN } from './targets.mjs';
if (process.platform === 'win32') throw new Error('Use Linux or WSL for the signed-in suite.');
const SYSTEM_ENV = ['PATH', 'HOME', 'USER', 'TMPDIR', 'CI', 'PLAYWRIGHT_BROWSERS_PATH'];
const systemEnv = Object.fromEntries(
  SYSTEM_ENV.map((name) => [name, process.env[name]]).filter(([, value]) => value !== undefined)
);
const dockerEnv = localDockerEnvironment({
  ...systemEnv,
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => name.startsWith('DOCKER_'))),
  SUPABASE_INTERNAL_IMAGE_REGISTRY: 'docker.io',
});
const enableTeams = process.env.SIGNED_IN_TEAMS === '1';
const directory = await mkdtemp(join(tmpdir(), 'tt-signed-in-'));
const supabaseArgs = (...args) => ['exec', 'supabase', '--workdir', directory, ...args];
const abort = new AbortController();
function interrupt(code) {
  if (abort.signal.aborted) return;
  process.exitCode = code;
  abort.abort(new Error('Signed-in suite interrupted'));
}
process.on('SIGINT', () => interrupt(130));
process.on('SIGTERM', () => interrupt(143));
async function stageTeamFunctions(project) {
  const source = 'supabase/functions';
  const destination = join(project, 'functions');
  await mkdir(destination);
  for (const path of [
    '_shared',
    'deno.json',
    'deno.lock',
    'team-create',
    'team-join',
    'team-leave',
  ]) {
    await cp(join(source, path), join(destination, path), { recursive: true });
  }
  await writeFile(join(destination, '.env'), `SUPABASE_ALLOWED_ORIGINS=${APP_ORIGIN}\n`);
}
async function readPostgresMajor() {
  const original = await readFile('supabase/config.toml', 'utf8');
  const major = /^major_version = (\d+)$/m.exec(original)?.[1];
  if (!major) throw new Error('Cannot determine the repository Postgres version');
  return major;
}
async function prepareStack() {
  const major = await readPostgresMajor();
  const project = join(directory, 'supabase');
  await mkdir(project);
  await cp('supabase/migrations', join(project, 'migrations'), { recursive: true });
  if (enableTeams) await stageTeamFunctions(project);
  const teamFunctions = enableTeams
    ? `[functions.team-create]
verify_jwt = false
import_map = "./functions/deno.json"
[functions.team-join]
verify_jwt = false
[functions.team-leave]
verify_jwt = false
`
    : '';
  await writeFile(
    join(project, 'config.toml'),
    `project_id = "tt-browser-${randomUUID()}"
[api]
port = ${new URL(SUPABASE_ORIGIN).port}
[db]
port = 55422
shadow_port = 55420
major_version = ${major}
[db.seed]
enabled = false
[auth]
enabled = true
site_url = "${APP_ORIGIN}"
[realtime]
enabled = true
[storage]
enabled = true
[studio]
enabled = false
[inbucket]
enabled = false
[edge_runtime]
enabled = ${enableTeams}
deno_version = 2
${teamFunctions}[analytics]
enabled = false
`
  );
}
function readLocalCredentials() {
  let status;
  try {
    status = JSON.parse(
      execFileSync('pnpm', supabaseArgs('status', '--output', 'json'), {
        env: dockerEnv,
        stdio: 'pipe',
        encoding: 'utf8',
        timeout: 10_000,
      })
    );
  } catch {
    throw new Error('Could not read disposable Supabase credentials.');
  }
  if (status.API_URL !== SUPABASE_ORIGIN) throw new Error('Unexpected disposable Supabase URL');
  if (![status.ANON_KEY, status.SERVICE_ROLE_KEY].every(Boolean)) {
    throw new Error('Missing disposable Supabase keys.');
  }
  return status;
}
let startAttempted = false;
try {
  await prepareStack();
  abort.signal.throwIfAborted();
  startAttempted = true;
  // Keep Auth, REST, Realtime and Postgres; migrations also expect Storage's schemas.
  const excludedServices = [
    'studio',
    'imgproxy',
    'postgres-meta',
    'logflare',
    'vector',
    'supavisor',
  ];
  if (!enableTeams) excludedServices.push('edge-runtime');
  await runChild('pnpm', supabaseArgs('start', '-x', excludedServices.join(',')), {
    env: dockerEnv,
    stdio: ['ignore', 'ignore', 'inherit'],
    signal: abort.signal,
  });
  const status = readLocalCredentials();
  await runChild(
    'pnpm',
    [
      'exec',
      'playwright',
      'test',
      '--config',
      'scripts/signed-in/playwright.config.mjs',
      ...process.argv.slice(2),
    ],
    {
      env: {
        ...systemEnv,
        APP_URL: APP_ORIGIN,
        SUPABASE_URL: SUPABASE_ORIGIN,
        SUPABASE_ANON_KEY: status.ANON_KEY,
        SIGNED_IN_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
        SIGNED_IN_TEAMS: enableTeams ? '1' : '0',
      },
      signal: abort.signal,
    }
  );
} catch (error) {
  if (!abort.signal.aborted) throw error;
} finally {
  try {
    if (startAttempted) {
      await runChild('pnpm', supabaseArgs('stop', '--no-backup'), { env: dockerEnv });
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
