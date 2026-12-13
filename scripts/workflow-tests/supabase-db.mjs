import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { jobBlock, workflowStep } from './helpers/workflow-blocks.mjs';
const validations = [
  'exec supabase db reset --no-seed',
  'exec supabase test db supabase/tests/database',
  'run supabase:test:task-identity-concurrency',
  'run supabase:test:stash-import-concurrency',
  'run supabase:test:concurrency',
  'run supabase:test:one-time-concurrency',
  'run supabase:test:owner-only-concurrency',
  'run supabase:test:deletion-billing-concurrency',
  'exec supabase db lint --schema public --fail-on error',
];
const diagnostic = 'diagnostics scripts/checks/check-supabase-ci.mjs --diagnose';
function assertDatabaseBoundary(workflow) {
  const step = workflowStep(jobBlock(workflow, 'supabase-db'), 'Validate Supabase migrations');
  assert.match(
    step,
    /^ {8}run: node scripts\/checks\/check-supabase-ci\.mjs$/m,
    'isolated Supabase CI entrypoint is required'
  );
}
test('the database job uses the isolated CI entrypoint and cannot skip validation', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8').replaceAll('\r\n', '\n');
  assertDatabaseBoundary(workflow);
  const bypass = workflow.replace(
    'run: node scripts/checks/check-supabase-ci.mjs',
    'run: echo skipped'
  );
  assert.notEqual(bypass, workflow);
  assert.throws(() => assertDatabaseBoundary(bypass), /isolated Supabase CI entrypoint/);
});
function executable(path, source) {
  writeFileSync(path, `#!/usr/bin/env bash\n${source}\n`, { mode: 0o755 });
}
function fixture(options = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'supabase-bash-test-'));
  const bin = join(directory, 'bin');
  mkdirSync(bin);
  const trace = join(directory, 'trace');
  const state = join(directory, 'state');
  const script = join(directory, 'check.sh');
  writeFileSync(
    script,
    readFileSync('scripts/checks/check-supabase-db.sh', 'utf8').replaceAll('\r\n', '\n')
  );
  executable(
    join(bin, 'pnpm'),
    `
printf '%s\\n' "$*" >> "$TRACE"
case "$*" in
  'exec supabase status') exit "$STATUS_EXIT" ;;
  'exec supabase db start')
    count=0
    if [[ -f "$STATE" ]]; then read -r count < "$STATE"; fi
    count=$((count + 1))
    printf '%s\\n' "$count" > "$STATE"
    if [[ "$count" -le "$START_FAILURES" ]]; then exit 1; fi
    ;;
esac
if [[ "$*" == "$FAIL_COMMAND" ]]; then exit 17; fi
exit 0`
  );
  executable(
    join(bin, 'node'),
    'printf \'diagnostics %s\\n\' "$*" >> "$TRACE"; exit "$DIAGNOSTIC_EXIT"'
  );
  executable(join(bin, 'sleep'), 'exit 0');
  const env = {
    ...process.env,
    PATH: `${bin}${delimiter}${process.env.PATH}`,
    TRACE: trace.replaceAll('\\', '/'),
    STATE: state.replaceAll('\\', '/'),
    STATUS_EXIT: '1',
    START_FAILURES: '0',
    DIAGNOSTIC_EXIT: '0',
    FAIL_COMMAND: '',
    ...options,
  };
  try {
    const result = spawnSync(
      process.env.WORKFLOW_TEST_BASH ?? '/bin/bash',
      [script.replaceAll('\\', '/')],
      { cwd: directory, env, encoding: 'utf8' }
    );
    assert.equal(result.error, undefined, 'Bash must start before the fixture can prove anything');
    const commands = readFileSync(trace, 'utf8').trim().split(/\r?\n/);
    return { result, commands };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
test('successful startup runs every database validation exactly once and cleans up its stack', () => {
  const { result, commands } = fixture();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(commands, [
    'exec supabase status',
    'exec supabase db start',
    ...validations,
    'exec supabase stop --no-backup',
  ]);
});
test('startup retry records ownership before cleanup and still runs all validations', () => {
  const { result, commands } = fixture({ START_FAILURES: '1' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(commands, [
    'exec supabase status',
    'exec supabase db start',
    diagnostic,
    'exec supabase stop --no-backup',
    'exec supabase db start',
    ...validations,
    'exec supabase stop --no-backup',
  ]);
});
test('persistent startup failure remains a failure even when diagnostics also fail', () => {
  const { result, commands } = fixture({ START_FAILURES: '2', DIAGNOSTIC_EXIT: '1' });
  assert.equal(result.status, 1, result.stderr);
  assert.equal(commands.filter((command) => command === diagnostic).length, 2);
  assert.equal(
    commands.filter((command) => command === 'exec supabase stop --no-backup').length,
    2
  );
  assert.equal(
    commands.some((command) => validations.includes(command)),
    false
  );
});
for (const failed of validations) {
  test(`database validation failure propagates and cleans up: ${failed}`, () => {
    const { result, commands } = fixture({ FAIL_COMMAND: failed });
    assert.equal(result.status, 17, result.stderr);
    assert.equal(commands.at(-1), 'exec supabase stop --no-backup');
    assert.deepEqual(
      commands.filter((command) => validations.includes(command)),
      validations.slice(0, validations.indexOf(failed) + 1)
    );
  });
}
test('a pre-existing developer stack retains its existing lifecycle behavior', () => {
  const { result, commands } = fixture({ STATUS_EXIT: '0' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(commands, ['exec supabase status', ...validations]);
});
for (const [signal, code] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
]) {
  test(`stash import fixture cleans up its sessions and user on ${signal}`, () => {
    // Exercise the actual runner/handlers in a child process. Only Docker is replaced;
    // no database or production fixtures are needed to verify the signal cleanup path.
    const docker = `
      import { EventEmitter } from 'node:events';
      import assert from 'node:assert/strict';
      function verify(command, args, { env }) {
        assert.equal(command, 'docker');
        for (const key of ['DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH'])
          assert.equal(env[key], undefined, key);
        if (args[0] === 'context') {
          assert.deepEqual(args.slice(0,3), ['context','inspect','local-test']);
          return;
        }
        const host = process.env.DOCKER_HOST || 'unix:///local-test.sock';
        assert.deepEqual(args.slice(0,3), ['--host',host,'exec']);
      }
      export function spawnSync(command,args,options) {
        verify(command,args,options);
        if(args.includes('context')) return {status:0,stdout:'unix:///local-test.sock',stderr:''};
        const sql=args.at(-1);
        if(sql.includes('pg_terminate_backend')) console.log('terminated-sessions');
        if(sql.includes('DELETE FROM auth.users')) console.log('deleted-fixture-user');
        const stdout=sql.includes('SELECT progress_data')?'{}':'1';
        return {status:0,stdout,stderr:''};
      }
      export function spawn(command,args,options) {
        verify(command,args,options);
        const child=new EventEmitter(); child.stdout=new EventEmitter();child.stderr=new EventEmitter();
        child.kill=()=>{console.log('stopped-child');return true;};
        child.stdin={end(){},write(){queueMicrotask(()=>{
          if(!process.emit(process.env.STASH_IMPORT_TEST_SIGNAL))process.exit(0);
        });}};
        return child;
      }`;
    const bootstrap = `
      import { registerHooks } from 'node:module';
      registerHooks({resolve(specifier,context,next){
        return specifier==='node:child_process'
          ? {url:${JSON.stringify(`data:text/javascript,${encodeURIComponent(docker)}`)},shortCircuit:true}
          :next(specifier,context);
      }});
      await import('./scripts/checks/stash-item-import-concurrency.mjs');`;
    const result = spawnSync(process.execPath, ['--input-type=module', '--eval', bootstrap], {
      encoding: 'utf8',
      timeout: 10000,
      env: {
        ...process.env,
        STASH_IMPORT_TEST_SIGNAL: signal,
        DOCKER_HOST: signal === 'SIGINT' ? 'unix:///override.sock' : '',
        DOCKER_CONTEXT: 'local-test',
        DOCKER_TLS: '1',
        DOCKER_TLS_VERIFY: '1',
        DOCKER_CERT_PATH: '/unused',
      },
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, code, result.stderr);
    assert.equal(result.stdout.split('terminated-sessions').length - 1, 1);
    assert.equal(result.stdout.split('stopped-child').length - 1, 1);
    assert.equal(result.stdout.split('deleted-fixture-user').length - 1, 1);
  });
}
for (const runner of [
  'account-deletion-billing',
  'owner-only-team',
  'stash-item-import',
  'stripe-event',
  'stripe-one-time',
  'task-identity',
]) {
  test(`${runner} rejects remote Docker hosts and contexts before running SQL`, () => {
    const bootstrap = `
      import processes from 'node:child_process';
      import { syncBuiltinESMExports } from 'node:module';
      processes.spawn = processes.spawnSync = (cmd, args) => {
        if (cmd !== 'docker' || args[0] !== 'context') process.exit(42);
        return { status: 0, stdout: args[2] === 'remote' ? 'ssh://remote.example' : 'unix:///local.sock' };
      };
      syncBuiltinESMExports();
      await import('./scripts/checks/${runner}-concurrency.mjs');`;
    for (const host of ['tcp://remote.example:2376', '']) {
      const result = spawnSync(process.execPath, ['--input-type=module', '--eval', bootstrap], {
        encoding: 'utf8',
        timeout: 10000,
        env: { ...process.env, DOCKER_HOST: host, DOCKER_CONTEXT: host ? 'local' : 'remote' },
      });
      assert.equal(result.status, 1, result.stderr);
      assert.match(result.stderr, /local socket/);
    }
  });
}
