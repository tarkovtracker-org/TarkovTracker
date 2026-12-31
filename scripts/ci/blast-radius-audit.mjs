// Read-only historical replay. Supply metadata from "gh pr list --state merged --base main".
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import {
  assessRisk,
  diffFingerprint,
  lowerTierRiskExamples,
  riskContext,
} from './blast-radius-policy.mjs';
const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
const trustedOid = /^[0-9a-f]{40}$/;
function requireOid(value) {
  if (!trustedOid.test(value)) throw new Error('Expected immutable Git object');
}
function resolveTree(sha) {
  requireOid(sha);
  return git('rev-parse', `${sha}^{tree}`).trim();
}
function contents(oid, mode) {
  requireOid(oid);
  if (mode === '000000') return '';
  return mode === '100644' ? boundedBlob(oid) : null;
}
function boundedBlob(oid) {
  const size = Number(git('cat-file', '-s', oid).trim());
  return size <= 512_000 ? git('cat-file', 'blob', oid) : null;
}
function readChanges(base, head) {
  resolveTree(base);
  resolveTree(head);
  const fields = git(
    'diff',
    '--raw',
    '--no-abbrev',
    '--find-renames=50%',
    '--no-ext-diff',
    '--no-textconv',
    '-z',
    base,
    head,
    '--'
  ).split('\0');
  const files = [];
  for (let index = 0; index < fields.length - 1;) {
    const [oldMode, newMode, oldOid, newOid, status] = fields[index++].slice(1).split(' ');
    const from = fields[index++];
    const renamed = status.startsWith('R');
    const path = renamed ? fields[index++] : from;
    files.push({
      oldMode,
      newMode,
      oldOid,
      newOid,
      status,
      path,
      previousPath: renamed ? from : null,
      before: contents(oldOid, oldMode),
      after: contents(newOid, newMode),
    });
  }
  return files;
}
export function readRiskScope(base, head) {
  const context = riskContext(resolveTree(base));
  resolveTree(head);
  const ancestor = git('merge-base', '--all', base, head).trim();
  requireOid(ancestor);
  const files = readChanges(ancestor, head);
  return { files, context, fingerprint: diffFingerprint(files, context) };
}
function result(pr) {
  try {
    resolveTree(pr.mergeCommit.oid);
    const firstParent = git('rev-parse', `${pr.mergeCommit.oid}^1`).trim();
    resolveTree(pr.headRefOid);
    const { files, fingerprint } = readRiskScope(firstParent, pr.headRefOid);
    const assessment = assessRisk(files); // Historical native/app receipts are not reconstructed.
    return {
      number: pr.number,
      title: pr.title,
      tier: assessment.tier,
      reason: assessment.reason,
      fingerprint,
      reviewEvidence: assessment.tier === 1 ? 'independent review not replayed' : 'not evaluated',
      riskExamples: lowerTierRiskExamples(assessment),
      files: assessment.findings,
    };
  } catch {
    return {
      number: pr.number,
      title: pr.title,
      tier: 2,
      reason: 'historical identity or diff unavailable',
    };
  }
}
export function replay(prs) {
  const results = prs.map(result);
  return {
    counts: [0, 1, 2].map((tier) => results.filter((row) => row.tier === tier).length),
    reasonBuckets: Object.fromEntries(
      Object.entries(Object.groupBy(results, (row) => row.reason)).map(([reason, rows]) => [
        reason,
        rows.length,
      ])
    ),
    results,
  };
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const filename = process.argv[2];
  if (!filename) throw new Error('Pass a JSON file of historical PR metadata');
  console.log(JSON.stringify(replay(JSON.parse(readFileSync(filename, 'utf8'))), null, 2));
}
