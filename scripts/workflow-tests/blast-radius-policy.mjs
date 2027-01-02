import { replay } from '../ci/blast-radius-audit.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assessRisk,
  candidateDecision,
  diffFingerprint,
  riskContext,
} from '../ci/blast-radius-policy.mjs';
import { verifyDevDependabot } from '../ci/blast-radius-dependencies.mjs';
const old = 'a'.repeat(40);
const head = 'b'.repeat(40);
const change = (path, after, overrides = {}) => ({
  path,
  after,
  before: after,
  status: 'M',
  oldMode: '100644',
  newMode: '100644',
  oldOid: old,
  newOid: head,
  ...overrides,
});
const docs = change('docs/faq.md', '# Frequently asked questions\n');
const app = change(
  'app/utils/formatTitle.ts',
  'export const title = (value: string) => value.trim();'
);
test('classifies benign content, app logic and mixed scopes by highest tier', () => {
  const copy = change('app/locales/en.json', '{"common":{"save":"Save"}}');
  const style = change('app/assets/css/theme.css', '.title { margin: 4px; }');
  const component = change(
    'app/components/GameBadge.vue',
    '<template><span class="badge">PvP</span></template>'
  );
  const unit = change('app/__tests__/text.test.ts', 'test("example", () => expect(1).toBe(1));');
  assert.equal(assessRisk([docs, copy, style, component, unit]).tier, 0);
  assert.equal(assessRisk([app, unit]).tier, 1);
  assert.equal(assessRisk([app, change('supabase/migrations/example.sql', 'select 1;')]).tier, 2);
});
test('holds ambiguous content, metadata, workflow tests and authority-sensitive paths', () => {
  for (const file of [
    change('docs/example.md', '# Example\n\n```sh\ncommand\n```\n', { before: '# Example\n' }),
    change(
      'app/components/GameBadge.vue',
      '<template><button @click="saveProgress">Save</button></template>',
      { before: '<template><span>Save</span></template>' }
    ),
    change('app/locales/en.json', '{"common":{"save":"<b>Save</b>"}}', {
      before: '{"common":{"save":"Save"}}',
    }),
    change('app/locales/en.json', '{"save":"Save","save":"Save this"}'),
    change('app/utils/something.ts', 'export const commit = () => updateUserProgress();', {
      before: '',
    }),
    change('scripts/workflow-tests/example.mjs', 'test("example", () => {});'),
    change('docs/blast-radius.md', 'placeholder', {
      status: 'R100',
      previousPath: 'docs/example.md',
    }),
    { ...docs, status: 'D', newMode: '000000' },
    { ...docs, newMode: '120000' },
    { ...docs, newMode: '100755' },
    { ...docs, newMode: '160000' },
    { ...docs, newOid: '' },
    change('unknown.txt', 'ordinary text'),
  ])
    assert.equal(assessRisk([file]).tier, 2, file.path);
  assert.equal(assessRisk([docs, docs]).tier, 2);
  assert.equal(assessRisk([]).tier, 2);
});
test('holds a null locale root and application filesystem writes at Tier 2', () => {
  const locale = change('app/locales/en.json', 'null', { before: '{"save":"Save"}' });
  const writer = change('app/utils/formatTitle.ts', "import { writeFileSync } from 'node:fs';", {
    before: '',
  });
  assert.deepEqual([assessRisk([locale]).tier, assessRisk([writer]).tier], [2, 2]);
});
test('admits only complete static CSS rules with approved declarations', () => {
  const style = (text) => change('app/assets/css/theme.css', text);
  assert.equal(
    assessRisk([style('.card { gap: 4px; padding: 2px; }\n.title { color: red; }')]).tier,
    0
  );
  for (const text of [
    '.card { gap: 4px }',
    '.card { gap: ; }',
    '.card { gap: 4px; { }',
    '.card { }',
  ])
    assert.equal(assessRisk([style(text)]).tier, 2, text);
});
test('fingerprint is order independent and binds changed bytes, modes, paths and context', () => {
  const context = riskContext(old);
  const key = diffFingerprint([docs, app], context);
  assert.equal(key, diffFingerprint([app, docs], context));
  for (const next of [
    { ...docs, newOid: 'c'.repeat(40) },
    { ...docs, newMode: '100755' },
    { ...docs, previousPath: 'docs/old.md', status: 'R100' },
    { ...docs, status: 'D', newMode: '000000' },
  ])
    assert.notEqual(key, diffFingerprint([next, app], context));
  assert.notEqual(key, diffFingerprint([docs, app], riskContext(head)));
});
const context = riskContext(old);
const fingerprint = diffFingerprint([app], context);
const pr = {
  head,
  number: 10,
  repositoryId: 42,
  authorId: 500,
  authorSession: 'session-author',
  authorPrincipal: 'author',
  sameRepository: true,
};
const checks = {
  head,
  ci: true,
  preview: true,
  security: true,
  queue: true,
  findingsResolved: true,
  cleanRevert: true,
};
const agentReview = {
  trustedIssuer: true,
  prNumber: pr.number,
  repositoryId: pr.repositoryId,
  verdict: 'clean',
  head,
  context,
  fingerprint,
  authorSession: pr.authorSession,
  reviewerSession: 'session-reviewer',
  reviewerPrincipal: 'reviewer',
};
const nativeReview = {
  state: 'APPROVED',
  prNumber: pr.number,
  repositoryId: pr.repositoryId,
  current: true,
  author: 'DysektAI',
  reviewerId: 33468668,
  head,
  context,
  fingerprint,
};
const candidate = (changes = {}) =>
  candidateDecision({
    risk: { tier: 1 },
    pr,
    checks,
    context,
    fingerprint,
    evidence: { agentReview },
    ...changes,
  });
const outcome = ({ tier, eligible }) => ({ tier, eligible });
test('requires authenticated distinct reviewer session and principal, clean revert and final head', () => {
  assert.deepEqual(outcome(candidate()), { tier: 1, eligible: true });
  for (const evidence of [
    { comments: ['/approve ' + head], labels: ['tier:0'] },
    { agentReview: { ...agentReview, trustedIssuer: false } },
    { agentReview: { ...agentReview, reviewerSession: pr.authorSession } },
    { agentReview: { ...agentReview, reviewerPrincipal: pr.authorPrincipal } },
    { agentReview: { ...agentReview, head: old } },
    { agentReview: { ...agentReview, context: riskContext(head) } },
  ])
    assert.deepEqual(outcome(candidate({ evidence })), { tier: 2, eligible: false });
  assert.equal(candidate({ checks: { ...checks, cleanRevert: false } }).eligible, false);
  assert.equal(candidate({ pr: { ...pr, sameRepository: false } }).tier, 2);
  assert.equal(candidate({ checks: { ...checks, head: old } }).eligible, false);
  for (const check of ['ci', 'preview', 'security', 'queue', 'findingsResolved'])
    assert.equal(candidate({ checks: { ...checks, [check]: false } }).eligible, false, check);
});
test('requires a current native owner review on the exact head and trusted context for Tier 2', () => {
  const owner = (evidence, changes = {}) => candidate({ risk: { tier: 2 }, evidence, ...changes });
  assert.deepEqual(outcome(owner({ nativeReview })), { tier: 2, eligible: true });
  for (const modified of [
    { ...nativeReview, state: 'DISMISSED' },
    { ...nativeReview, current: false },
    { ...nativeReview, head: old },
    { ...nativeReview, reviewerId: 8 },
    { ...nativeReview, context: riskContext(head) },
    { ...nativeReview, fingerprint: '0'.repeat(64) },
  ])
    assert.equal(owner({ nativeReview: modified }).eligible, false);
  assert.equal(owner({ nativeReview }, { pr: { ...pr, authorId: 33468668 } }).eligible, false);
});
test('requires authenticated dev-only metadata and independent full supply-chain evidence', async () => {
  const files = ['package.json', 'pnpm-lock.yaml'].map((filename) => ({
    filename,
    status: 'modified',
  }));
  const changes = files.map(({ filename }) => change(filename, 'content'));
  const repo = { id: 42, full_name: 'example/repo' };
  const dependencyPr = {
    number: 5,
    user: { id: 49699333, type: 'Bot', login: 'dependabot[bot]' },
    base: { ref: 'main', repo, sha: old },
    head: { ref: 'dependabot/npm_and_yarn/lint-and-format-update', repo, sha: head },
  };
  const lock = (version) =>
    `lockfileVersion: '9.0'\n\nimporters:\n  .:\n    devDependencies:\n      prettier:\n        specifier: ${version}\n        version: ${version}\n\npackages:\n  prettier@${version}:\n    resolution: {integrity: sha512-AAAA}\n\nsnapshots:\n  prettier@${version}: {}\n`;
  const api = (section = 'devDependencies', after = lock('1.0.1')) => ({
    rest: {
      repos: {
        getContent: async ({ path, ref }) => {
          const version = ref === old ? '1.0.0' : '1.0.1';
          const content =
            path === 'package.json'
              ? JSON.stringify({ [section]: { prettier: version } })
              : ref === old
                ? lock(version)
                : after;
          return {
            data: {
              type: 'file',
              encoding: 'base64',
              size: content.length,
              content: Buffer.from(content).toString('base64'),
            },
          };
        },
      },
    },
  });
  const supply = {
    dependabotMetadata: true,
    integrityVerified: true,
    releaseAge: true,
    audit: true,
    socket: true,
    lifecycle: true,
    productionClosureUnchanged: true,
  };
  const input = {
    github: api(),
    pr: dependencyPr,
    files,
    changes,
    verifySupplyChain: async (scope) => ({ ...scope, ...supply }),
  };
  for (const field of [
    'dependabotMetadata',
    'integrityVerified',
    'productionClosureUnchanged',
    'socket',
    'prNumber',
  ]) {
    assert.equal(
      await verifyDevDependabot({
        ...input,
        verifySupplyChain: async (scope) => ({ ...scope, ...supply, [field]: false }),
      }),
      null
    );
  }
  assert.equal(assessRisk(changes, await verifyDevDependabot(input)).tier, 0);
  assert.equal(
    await verifyDevDependabot({
      ...input,
      pr: { ...dependencyPr, user: { ...dependencyPr.user, id: 8 } },
    }),
    null
  );
  assert.equal(await verifyDevDependabot({ ...input, github: api('dependencies') }), null);
  assert.equal(
    await verifyDevDependabot({
      ...input,
      github: api(
        'devDependencies',
        lock('1.0.1').replace('resolution:', 'requiresBuild: true\n    resolution:')
      ),
    }),
    null
  );
  assert.equal(
    await verifyDevDependabot({
      ...input,
      verifySupplyChain: async (scope) => ({ ...scope, ...supply, lifecycle: false }),
    }),
    null
  );
  assert.equal(
    await verifyDevDependabot({
      ...input,
      verifySupplyChain: async (scope) => ({ ...scope, ...supply, head: old }),
    }),
    null
  );
});
test('historical replay counts unavailable data as Tier 2', () => {
  const result = replay([{ number: 1, mergeCommit: { oid: '' } }]);
  assert.deepEqual(result.counts, [0, 0, 1]);
  assert.match(result.results[0].reason, /unavailable/);
});
test('uses changed call paths rather than unchanged capability words', () => {
  const changed = (before, after, path = 'app/utils/title.ts') =>
    assessRisk([change(path, after, { before })]).tier;
  const baseline = "const key = 'title'; function save() { localStorage.setItem(key, 'x'); }";
  assert.equal(
    changed(baseline + 'export const title = 1;', baseline + 'export const title = 2;'),
    1
  );
  assert.equal(changed(baseline, baseline.replace("'title'", "'other'")), 2);
  assert.equal(changed(baseline, baseline + 'export const action = () => save();'), 2);
  assert.equal(changed('const value = 1;', "await db.from('names').update({ value: 2 });"), 2);
  assert.equal(changed('const value = 1;', "progressStore.markTaskComplete('example');"), 2);
  assert.equal(changed('const value = 1;', 'store[method](value);'), 2);
  assert.equal(changed('const value = 1;', 'const value = await fetch("/api/catalog");'), 1);
  assert.equal(
    changed('const value = 1;', 'const value = await fetch("/api/catalog", options);'),
    2
  );
  assert.equal(
    changed('const value = 1;', 'const value = 2;', 'app/utils/storyline/migration.ts'),
    2
  );
  assert.equal(changed('const value = 1;', 'const value = 2;', 'shared/math.ts'), 1);
  assert.equal(
    changed('const value = 1;', 'const value = 2;', 'scripts/workflow-tests/gate.mjs'),
    2
  );
});
test('lifecycle changes reaching persistent undo hold', () => {
  const before =
    'function shortcuts(){ const run=()=>history.undoLastAction(); onMounted(()=>register(run)) }';
  assert.equal(
    assessRisk([change(app.path, before.replace('register(run)', 'later(run)'), { before })]).tier,
    2
  );
});
test('local collections and literal test projections differ from persistent writes', () => {
  const tier = (after, path = app.path) => assessRisk([change(path, after, { before: '' })]).tier;
  assert.equal(tier('const keys=new Map(); keys.delete(id)'), 1);
  assert.equal(tier('const keys=new Set(); keys.delete(id)'), 1);
  assert.equal(tier('const keys=new Map(); function f(keys){keys.delete(id)}'), 2);
  assert.equal(tier('const keys=new Map(); keys.delete(id); db.delete(id)'), 2);
  assert.equal(
    tier('const createProgressStore=()=>({done:false}); createProgressStore()', unitPath()),
    1
  );
  assert.equal(
    tier(
      'const createProgressStore=()=>({done:saveProgress()}); createProgressStore()',
      unitPath()
    ),
    2
  );
});
function unitPath() {
  return 'app/__tests__/projection.test.ts';
}
test('Vue compares presentation without discarding executable attributes or new scripts', () => {
  const path = 'app/components/Label.vue';
  const before = '<template><img :alt="label" class="px-2"/></template>';
  const tier = (after) => assessRisk([change(path, after, { before })]).tier;
  assert.equal(tier('<template><img alt="" class="px-4"/></template>'), 1);
  assert.equal(tier('<template><img alt="" @click="saveProgress()"/></template>'), 2);
  const added = (after) =>
    assessRisk([change(path, after, { status: 'A', oldMode: '000000', before: '' })]).tier;
  assert.equal(
    added('<script setup>const label="OK"</script><template><p>{{ label }}</p></template>'),
    1
  );
  assert.equal(added('<script setup>saveProgress()</script><template><p>OK</p></template>'), 2);
});
test('presentation exceptions cannot hide executable bindings, shadowed constructors or mixed writes', () => {
  const before = '<template><p class="px-1">Notice</p></template>';
  const path = 'app/components/Message.vue';
  for (const after of [
    '<template><p v-html="html">Notice</p></template>',
    '<template><p :class="saveProgress()">Notice</p></template>',
    before + '<script setup>db.delete(id)</script>',
  ]) {
    assert.equal(assessRisk([change(path, after, { before })]).tier, 2);
  }
  for (const after of [
    'function run(Map){ const keys=new Map();keys.delete(id) }',
    'const keys=new Map();keys.delete=store.delete;keys.delete(id)',
    'const keys=new Set();keys.delete(id);history.undoLastAction()',
  ]) {
    assert.equal(assessRisk([change(app.path, after, { before: '' })]).tier, 2);
  }
});
test('notice removal, layout edits and Leaflet redraws preserve the write boundary', () => {
  const path = 'app/features/maps/LeafletMap.vue';
  const tier = (before, after) => assessRisk([change(path, after, { before })]).tier;
  const notice =
    '<p v-if="showTarget" class="text-sm">{{ t(\'notice\') }}<a href="https://example.org">Source</a></p>';
  const layout = '<template><div class="px-4">Body</div></template>';
  assert.equal(tier(layout.replace('Body', notice), layout), 1);
  assert.equal(tier(layout, layout.replace('px-4', 'px-6')), 0);
  const code =
    '<script setup lang="ts">function fitLocationPopup(popup: L.Popup){popup.update()} function zoom(){fitLocationPopup(pin)}</script>';
  const next = code.replace('fitLocationPopup(pin)', 'later(()=>fitLocationPopup(pin))');
  assert.equal(tier(code, next), 1);
  assert.equal(tier(code, next.replace('popup.update()', 'popup.update();saveProgress()')), 2);
  assert.equal(tier(code, next.replace('popup.update()', 'popup.update(payload)')), 2);
});
test('unchanged Vue bindings survive script and layout edits', () => {
  for (const item of [
    '<img :alt="label"/>',
    '<PageHeader v-bind="header"/>',
    '<UIcon name="i-mdi-compass-outline"/>',
    '<p v-if="showTarget" class="text-sm">Notice</p>',
  ]) {
    const before =
      '<template><div class="px-1">' +
      item +
      '</div></template><script setup>const count=1</script>';
    const after = before.replace('count=1', 'count=2').replace('px-1', 'px-2');
    assert.equal(assessRisk([change('app/components/Card.vue', after, { before })]).tier, 1, item);
  }
});
test('template translation names can invoke local writes', () => {
  for (const name of ['t', '$t']) {
    const before =
      '<script setup>function ' +
      name +
      '(key){localStorage.removeItem(key)}</script><template><div/></template>';
    const after = before.replace('<div/>', '<div>{{ ' + name + "('progress') }}</div>");
    assert.equal(assessRisk([change('app/components/Card.vue', after, { before })]).tier, 2, name);
  }
});
test('collection aliases and callbacks invalidate local deletion proof', () => {
  for (const before of [
    'const keys=new Map();keys.forEach((v,k,m)=>m.delete=saveProgress);',
    'const keys=new Map();const other=keys.set(id,1);other.delete=saveProgress;',
    'const keys=new Set();const other=keys.add(id);other.delete=saveProgress;',
  ]) {
    assert.equal(
      assessRisk([change(app.path, before + 'keys.delete(id)', { before })]).tier,
      2,
      before
    );
  }
});
