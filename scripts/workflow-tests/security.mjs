import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  jobBlock,
  permissionsBlock,
  workflowEvent,
  workflowStep,
} from './helpers/workflow-blocks.mjs';
const read = (path) => readFileSync(path, 'utf8');
test('security audits need only the pinned runtime; scheduled outdated checks retain installation', () => {
  const setup = read('.github/actions/setup-project/action.yml');
  const steps = setup.replace(/^ {4}- /gm, '      - ');
  assert.match(setup, /install-dependencies:[\s\S]*?default: 'true'/);
  // Only an explicit false opts out; omitted or unknown input values keep full setup.
  const conditions = setup.match(/if: inputs.install-dependencies != 'false'/g) || [];
  assert.equal(conditions.length, 2);
  assert.match(
    setup,
    /uses: actions\/setup-node@[a-f0-9]{40}[^\n]*\n {6}if: inputs.install-dependencies != 'false'\n[\s\S]*?cache: pnpm/
  );
  assert.match(
    workflowStep(steps, 'Install dependencies'),
    /if: inputs.install-dependencies != 'false'/
  );
  assert.doesNotMatch(workflowStep(steps, 'Activate packageManager'), /if:/);
  assert.match(
    workflowStep(steps, 'Activate packageManager'),
    /bash scripts\/setup\/ensure-pnpm.sh/
  );
  const scan = jobBlock(read('.github/workflows/security.yml'), 'security-scan');
  assert.match(scan, /install-dependencies: 'false'/);
  const install = workflowStep(scan, 'Install for scheduled outdated check');
  assert.match(install, /if: github.event_name == 'schedule'/);
  assert.match(install, /run: pnpm install --frozen-lockfile/);
  assert.match(workflowStep(scan, 'Cache pnpm for scheduled outdated check'), /cache: pnpm/);
  assert.ok(
    scan.indexOf('Check release-age exceptions') <
      scan.indexOf('Install for scheduled outdated check')
  );
  assert.match(
    workflowStep(scan, 'Check release-age exceptions'),
    /run: node scripts\/checks\/release-age-exceptions\.mjs/
  );
  assert.match(
    workflowStep(scan, 'Check for outdated dependencies'),
    /if: github.event_name == 'schedule'/
  );
  const prepare = workflowStep(scan, 'Prepare pnpm audit workspace');
  assert.match(prepare, /cp pnpm-lock.yaml package.json "\$audit_dir\/"/);
  for (const name of ['Audit production dependencies', 'Audit all dependencies (informational)']) {
    const audit = workflowStep(scan, name);
    assert.match(audit, /working-directory: \$\{\{ steps.prepare-audit.outputs.audit_dir \}\}/);
    assert.doesNotMatch(audit, /^\s+if:/m);
  }
});
test('every ordinary CI installer is gated by the pre-install dependency policy, including reduced plans', () => {
  const ci = read('.github/workflows/ci.yml');
  const changes = jobBlock(ci, 'changes');
  const preflight = workflowStep(changes, 'Dependency Security before installation');
  assert.match(preflight, /run: node scripts\/checks\/dependency-security\.mjs/);
  assert.match(preflight, /GITHUB_TOKEN: \$\{\{ github.token \}\}/);
  assert.match(permissionsBlock(changes, '    '), /checks: read/);
  assert.ok(
    changes.indexOf("install-dependencies: 'false'") <
      changes.indexOf('Dependency Security before installation')
  );
  for (const job of [
    'fallow',
    'lint-format',
    'typecheck',
    'test',
    'coverage',
    'validate',
    'supabase-db',
    'systems-drift',
    'workers',
  ]) {
    assert.match(jobBlock(ci, job), /needs: (?:changes\s*$|\[changes,)/m);
  }
  const lighthouse = jobBlock(read('.github/workflows/lighthouse.yml'), 'lighthouse');
  assert.match(
    lighthouse,
    /uses: \.\/\.github\/actions\/setup-project\n\s+with:\n\s+check-dependency-security: 'true'/
  );
  assert.equal(lighthouse.match(/uses: \.\/\.github\/actions\/setup-project/g)?.length, 1);
  const setup = read('.github/actions/setup-project/action.yml');
  const steps = setup.replace(/^ {4}- /gm, '      - ');
  const dependencyGate = workflowStep(steps, 'Dependency Security before installation');
  assert.match(dependencyGate, /^\s*if: inputs.check-dependency-security == 'true'$/m);
  assert.match(dependencyGate, /GITHUB_TOKEN: \$\{\{ github.token \}\}/);
  assert.match(dependencyGate, /^\s*run: node scripts\/checks\/dependency-security\.mjs$/m);
  assert.doesNotMatch(dependencyGate, /^\s*continue-on-error:/m);
  assert.ok(
    setup.indexOf('Activate packageManager') <
      setup.indexOf('Dependency Security before installation')
  );
  assert.ok(
    setup.indexOf('Dependency Security before installation') < setup.indexOf('Install dependencies')
  );
});
test('security is a reusable workflow with only the weekly schedule as a standalone trigger', () => {
  const security = read('.github/workflows/security.yml');
  workflowEvent(security, 'workflow_call');
  assert.match(workflowEvent(security, 'schedule'), /cron: '0 0 \* \* 0'/);
  assert.throws(() => workflowEvent(security, 'push'), /missing/);
  assert.throws(() => workflowEvent(security, 'pull_request'), /missing/);
  const scan = jobBlock(security, 'security-scan');
  assert.match(
    workflowStep(scan, 'Audit production dependencies'),
    /run: node "\$GITHUB_WORKSPACE\/scripts\/checks\/audit-dependencies\.mjs"$/m
  );
  const informational = workflowStep(scan, 'Audit all dependencies (informational)');
  assert.match(informational, /::notice title=Informational dependency audit::/);
  assert.doesNotMatch(informational, /exit 1/);
  assert.match(workflowStep(scan, 'Fail on Gitleaks findings'), /exit 1/);
  assert.match(workflowStep(scan, 'Install Gitleaks CLI'), /sha256sum --check --strict/);
  const canary = workflowStep(scan, 'Verify Gitleaks detects a canary secret');
  assert.match(canary, /"role":"service_role"/);
  assert.match(
    canary,
    /gitleaks dir "\$canary_dir" --config \.github\/\.gitleaks\.toml --exit-code 42 .*\|\| status=\$\?/
  );
  assert.match(canary, /if \[ "\$status" -ne 42 \]; then/);
  assert.ok(
    scan.indexOf('Verify Gitleaks detects a canary secret') < scan.indexOf('- name: Gitleaks scan'),
    'canary check runs before the repository scan'
  );
  const codeql = jobBlock(security, 'codeql');
  assert.match(codeql, /^ {4}if: github\.event_name != 'merge_group' \|\| !inputs\.reuse-codeql$/m);
  assert.match(permissionsBlock(codeql, '    '), /^ {6}security-events: write$/m);
  assert.match(codeql, /github\/codeql-action\/analyze@[a-f0-9]{40}/);
  assert.doesNotMatch(codeql, /continue-on-error/);
});
test('CI calls the security workflow for every event and gates CI Result on it', () => {
  const ci = read('.github/workflows/ci.yml');
  const security = jobBlock(ci, 'security');
  assert.match(security, /^ {4}uses: \.\/\.github\/workflows\/security\.yml$/m);
  // The lookup job has no candidate steps and cannot suppress a fallback scan.
  assert.match(security, /^ {4}if: always\(\) && !cancelled\(\)$/m);
  assert.match(security, /^ {4}needs: queue-reuse$/m);
  assert.match(
    security,
    /reuse-codeql: \$\{\{ needs\.queue-reuse\.result == 'success' && needs\.queue-reuse\.outputs\.codeql_reused == 'true' \}\}/
  );
  const lookup = jobBlock(ci, 'queue-reuse');
  assert.match(lookup, /^ {4}if: github\.event_name == 'merge_group'$/m);
  assert.match(lookup, /^ {6}codeql_reused: \$\{\{ steps\.reuse\.outputs\.codeql_reused \}\}$/m);
  assert.match(permissionsBlock(lookup, '    '), /^ {6}security-events: read$/m);
  const scan = jobBlock(read('.github/workflows/security.yml'), 'security-scan');
  assert.doesNotMatch(scan, /^ {4}if:/m);
  const permissions = permissionsBlock(security, '    ');
  assert.match(permissions, /^ {6}security-events: write$/m);
  assert.match(permissions, /^ {6}actions: read$/m);
  assert.match(permissions, /^ {6}contents: read$/m);
  const result = jobBlock(ci, 'ci-result');
  const needs = result.slice(result.indexOf('needs:'), result.indexOf('runs-on:'));
  assert.match(needs, /\bsecurity,?\s/);
  // Ordinary wip/** push CI is gone: staging branches receive CI only through explicit dispatch.
  assert.match(workflowEvent(ci, 'push'), /^ {4}branches: \[main\]$/m);
  workflowEvent(ci, 'workflow_dispatch');
  assert.match(workflowEvent(ci, 'pull_request'), /branches: \[main\]/);
});
test('Gitleaks extends the default rules and allowlists only the exact public anon JWT', () => {
  const config = read('.github/.gitleaks.toml');
  const extend = config.slice(config.indexOf('[extend]'), config.indexOf('[['));
  assert.match(extend, /^useDefault = true$/m);
  const jwt = config.split('[[allowlists]]').find((block) => /targetRules = \["jwt"\]/.test(block));
  assert.ok(jwt, 'missing jwt allowlist');
  assert.match(jwt, /^condition = "AND"$/m);
  assert.match(jwt, /^regexTarget = "secret"$/m);
  const anonKey = read('wrangler.toml').match(/SUPABASE_ANON_KEY = "(eyJ[^"]+)"/)?.[1];
  assert.ok(anonKey, 'missing public anon key in wrangler.toml');
  assert.equal(JSON.parse(Buffer.from(anonKey.split('.')[1], 'base64url')).role, 'anon');
  assert.ok(
    jwt.includes(`'''^${anonKey.replaceAll('.', '\\.')}$'''`),
    'allowlist must pin the anon key'
  );
});
test('precompute credentials require a main-only protected environment and exact event checkout', () => {
  const job = jobBlock(read('.github/workflows/precompute-tarkov-data.yml'), 'precompute');
  const header = job.split('    steps:')[0];
  assert.match(header, /^ {4}if: github.ref == 'refs\/heads\/main'$/m);
  assert.match(header, /^ {4}environment: production-precompute$/m);
  const checkout = job.match(
    /uses: actions\/checkout@[a-f0-9]{40}[^\n]*\n {8}with:\n((?: {10}[^\n]*\n)+)/
  )?.[1];
  assert.ok(checkout, 'checkout must have a with block');
  assert.match(checkout, /^ {10}ref: \$\{\{ github.sha \}\}$/m);
  assert.match(checkout, /^ {10}persist-credentials: false$/m);
  const run = workflowStep(job, 'Precompute and write to KV');
  assert.match(run, /CLOUDFLARE_API_TOKEN: \$\{\{ secrets.CLOUDFLARE_API_TOKEN \}\}/);
  assert.match(run, /OVERLAY_TOKEN: \$\{\{ secrets.OVERLAY_TOKEN \}\}/);
  assert.doesNotMatch(run, /secrets\.[A-Z_]+ \|\|/);
});
test('the scheduled writer refreshes preview KV after full releases on trusted main', () => {
  const workflow = read('.github/workflows/precompute-tarkov-data.yml');
  const job = jobBlock(workflow, 'precompute');
  const refresh = workflowStep(job, 'Refresh the isolated preview catalog');
  assert.match(refresh, /!cancelled\(\) && !inputs\.lang && !inputs\.gameMode &&/);
  // A release published without an optional catalog fails the run but must still reach preview.
  assert.match(refresh, /steps\.publish\.outcome == 'failure'/);
  assert.match(refresh, /success\(\) && inputs\.previewOnly/);
  assert.match(workflowStep(job, 'Precompute and write to KV'), /id: publish/);
  assert.match(refresh, /run: pnpm run precompute:preview/);
  assert.match(refresh, /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/);
  assert.doesNotMatch(refresh, /OVERLAY_TOKEN|vars\.PREVIEW_TARKOV_DATA_KV_NAMESPACE_ID/);
  const writer = read('scripts/precompute/refresh-preview.ts');
  const binding = read('wrangler.toml').match(
    /\[\[env\.preview\.kv_namespaces\]\]\r?\nbinding = "TARKOV_DATA"\r?\nid = "([0-9a-f]{32})"/
  )?.[1];
  assert.ok(binding);
  assert.match(writer, new RegExp(`PREVIEW_NAMESPACE_ID = '${binding}'`));
});
