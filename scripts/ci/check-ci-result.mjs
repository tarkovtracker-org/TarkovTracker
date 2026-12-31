#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import {
  aggregateResults,
  classifyPaths,
  collectChanges,
  isValidPlan,
} from './validation-plan.mjs';
import { gitExecutable } from './validation-tools.mjs';
const git = (...args) =>
  execFileSync(gitExecutable(), args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
function eventPrRevisions() {
  // Runs created before rollout can also use the new trusted aggregator.
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!eventPath) return undefined;
  const { pull_request: pr } = JSON.parse(readFileSync(eventPath, 'utf8'));
  const [base, head] = ['base', 'head'].map((revision) => pr?.[revision]?.sha);
  if (![base, head].every((sha) => typeof sha === 'string' && /^[a-f0-9]{40}$/.test(sha))) {
    return undefined;
  }
  return { base, head, local: false };
}
function readPrChanges(revisions) {
  const shallow = git('rev-parse', '--is-shallow-repository').trim() === 'true';
  if (shallow) return fetchPrChanges(revisions, '--unshallow');
  const changes = collectChanges(revisions);
  return changes.error ? fetchPrChanges(revisions) : changes;
}
function fetchPrChanges(revisions, ...history) {
  // Read only immutable commit objects. Keep the trusted checkout in place, including for forks.
  git(
    'fetch',
    '--no-tags',
    '--no-recurse-submodules',
    ...history,
    'origin',
    revisions.base,
    revisions.head
  );
  return collectChanges(revisions);
}
function verifiedPrPlan() {
  const revisions = eventPrRevisions();
  if (!revisions) return undefined;
  const changes = readPrChanges(revisions);
  if (changes.error) return undefined;
  return classifyPaths(changes.paths, { formatterOnly: changes.formatterOnly, pullRequest: true });
}
try {
  const plan = JSON.parse(process.env.VALIDATION_PLAN || 'null');
  const event = process.env.GITHUB_EVENT_NAME;
  const verifiesSkip =
    event === 'pull_request' && isValidPlan(plan) && !plan.jobs.includes('supabase-db');
  const errors = aggregateResults(
    plan,
    JSON.parse(process.env.CI_NEEDS || '{}'),
    event,
    verifiesSkip ? verifiedPrPlan() : undefined,
    /^[1-9]\d*:[1-9]\d*$/.test(process.env.MAIN_EVIDENCE),
    /^[1-9]\d*(?:,[1-9]\d*){5}$/.test(process.env.MAIN_QUEUE_REPORTS)
  );
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('All selected CI jobs passed.');
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
