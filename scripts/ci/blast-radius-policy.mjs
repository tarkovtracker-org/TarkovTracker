import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { classifyRisk } from './review-admission-policy.mjs';
const configUrl = new URL('./blast-radius-policy.json', import.meta.url);
const configBytes = readFileSync(configUrl);
const CONFIG = JSON.parse(configBytes);
const rules = CONFIG.rules.map(({ path, kind }) => ({ pattern: new RegExp(path), kind }));
const oid = /^[0-9a-f]{40}$/;
const digest = /^[0-9a-f]{64}$/;
const regular = '100644';
const dependence = new Set(['package.json', 'pnpm-lock.yaml']);
const hash = (value) => createHash('sha256').update(value).digest('hex');
const hold = (reason) => ({ tier: 2, reason });
const capabilities =
  /\b(?:auth|session|billing|stripe|admin|serviceRole|credential|secret|supabase|useTarkovStore|useProgressStore|useProgress|usePreferencesStore|useNuxtApp|useRuntimeConfig|fetch|axios|XMLHttpRequest|localStorage|sessionStorage|indexedDB|globalThis|process|eval|Function|importScripts|WebSocket|BroadcastChannel|navigator|worker|delete|upsert|insert|rpc|mutate|persist|storage|save|submit|dispatch|postMessage|setItem|removeItem|writeFile(?:Sync)?|exec|spawn)\b|\$fetch|\$patch|@click|v-on:|v-html|\bimport\s*\(/i;
const contextTerms =
  /(?:auth|session|billing|account|progress|supabase|database|migration|deploy|release|secret|credential|security|workflow|dependency|ruleset)/i;
const invalidCharacters = /[^\P{C}\n\t]/u;
const writeSignals =
  /(?:write|update|wipe|remove|reset|create|edit|restore|link|migrate|backfill|sync)[A-Za-z]*(?:Account|User|Progress|Profile|Session|Token|Secret|Billing|Database|Record|Data)|(?:PUT|POST|PATCH|DELETE)\b/;
function completeEntry(file) {
  return [
    typeof file.path === 'string',
    /^(?!\/)(?!.*(?:^|\/)\.\.?(?:\/|$))[\w./@()[\]-]+$/.test(file.path),
    ['A', 'M'].includes(file.status),
    !file.previousPath,
    file.newMode === regular,
    file.status === 'A' ? file.oldMode === '000000' : file.oldMode === regular,
    oid.test(file.oldOid ?? ''),
    oid.test(file.newOid ?? ''),
  ].every(Boolean);
}
function safeText(text) {
  return typeof text === 'string' && text.length <= 512_000 && !invalidCharacters.test(text);
}
function safeLocaleNode(value, prior) {
  if (typeof value === 'string') {
    return value === prior || safeLocaleString(value);
  }
  return (
    isLocaleObject(value) &&
    Object.entries(value).every(([key, child]) => safeLocaleEntry(key, child, prior))
  );
}
function isLocaleObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}
function safeLocaleString(value) {
  return !value.includes('<') && !invalidCharacters.test(value);
}
function safeLocaleEntry(key, child, prior) {
  if (!/^(?!(?:__proto__|prototype|constructor)$)[\w.-]+$/.test(key)) return false;
  const previous = Object.hasOwn(prior ?? {}, key) ? prior[key] : undefined;
  return safeLocaleNode(child, previous);
}
function canonicalLocale(text) {
  const value = JSON.parse(text);
  const canonical = [JSON.stringify(value), JSON.stringify(value, null, 2)];
  if (!canonical.includes(text.trimEnd())) throw new Error('Noncanonical locale JSON');
  return value;
}
function safeLocaleChange(texts) {
  try {
    const [first, second] = texts.map(canonicalLocale);
    return texts.length === 1 ? safeLocaleNode(first) : safeLocaleNode(second, first);
  } catch {
    return false;
  }
}
function markdownParts(text) {
  const blocks = [];
  const prose = text.replace(/^```[a-z-]*\n[\s\S]*?^```[ \t]*(?=\n|$)/gm, (block) => {
    blocks.push(block);
    return '\n';
  });
  return { blocks, prose };
}
function safeProse(text) {
  const prose = text.replace(/`[^`\n]+`/g, '');
  return (
    !/[<>]|^[ ~`]*[~`]{3}|^ {4}\S|^\t|^(?:---\s*$|[ ]*::)/m.test(prose) &&
    !/\]\(\s*(?:javascript|data|vbscript):/i.test(prose)
  );
}
function safeMarkdownChange(texts) {
  const [before, after = before] = texts.map(markdownParts);
  if (texts.length === 1 && before.blocks.length) return false;
  return (
    JSON.stringify(before.blocks) === JSON.stringify(after.blocks) &&
    [before.prose, after.prose].every(safeProse)
  );
}
function staticComponent(text) {
  // Only literal text and a small vocabulary of inert elements and static class names.
  const body = /^\s*<template>([\s\S]*)<\/template>\s*$/.exec(text)?.[1];
  if (body === undefined) return false;
  const literal = body.replace(
    /<\/?(?:div|span|p|section|article|strong|em|h[1-6])(?: class="[\w ./:[\]%-]+")?\s*>/g,
    ''
  );
  return !/[<>{}]/.test(literal);
}
const staticProperty =
  /^(?:color|background-color|display|gap|margin|padding|font-size|font-weight|text-align|border-radius)$/i;
function staticDeclaration(declaration) {
  const parts = declaration.trim().split(':');
  if (parts.length !== 2) return false;
  return staticProperty.test(parts[0]) && /^[a-z0-9#.%,-][a-z0-9 #.%,-]*$/i.test(parts[1].trim());
}
function staticRule(rule) {
  const parts = rule.split('{');
  if (parts.length !== 2 || !/^\.[a-z][\w-]*$/i.test(parts[0].trim())) return false;
  return terminatedList(parts[1], ';', staticDeclaration);
}
function terminatedList(text, delimiter, validItem) {
  const items = text.split(delimiter);
  return !items.pop().trim() && items.length > 0 && items.every(validItem);
}
function staticStyles(text) {
  return terminatedList(text, '}', staticRule);
}
// Only literal assertions qualify without a test review. Fixtures, mocks and imports are executable.
function literalTests(text) {
  return /^(?:\s*test\(["'][\w .,-]+["'],\s*\(\)\s*=>\s*expect\(-?\d+\)\.toBe\(-?\d+\)\);)+\s*$/.test(
    text
  );
}
const inert = {
  component: (texts) => texts.every(staticComponent),
  styles: (texts) => texts.every(staticStyles),
  tests: (texts) => texts.every(literalTests),
  markdown: safeMarkdownChange,
  translations: safeLocaleChange,
};
const appKinds = new Set(['app', 'component', 'tests']);
function guardedPath(file) {
  return classifyRisk([{ filename: file.path }]).sensitive;
}
const filesystemImport = /['"](?:node:)?fs(?:\/promises)?['"]/;
const protectedImport =
  /['"][^'"\n]*(?:stores\/(?:tarkov|progress|team)|utils\/(?:storage|backup)|supabase|middleware\/auth)/i;
const encodedIdentifier = /\\u[0-9a-f]{4}|\\x[0-9a-f]{2}/i;
function appCandidate(file) {
  const triggers = [
    capabilities,
    writeSignals,
    filesystemImport,
    protectedImport,
    encodedIdentifier,
  ];
  return [file.before, file.after].every(
    (text) => safeText(text) && !triggers.some((pattern) => pattern.test(text))
  );
}
function fileTier(file) {
  if (!completeEntry(file)) return hold('unsupported change, mode or path');
  if (guardedPath(file)) return hold('protected path');
  return classifyContent(file);
}
function classifyContent(file) {
  const kind = rules.find(({ pattern }) => pattern.test(file.path))?.kind;
  const texts = file.status === 'A' ? [file.after] : [file.before, file.after];
  if (!texts.every(safeText)) return hold('missing, oversized or unsupported content');
  return contentTier(kind, file, texts);
}
function eligibleApp(kind, file) {
  return appKinds.has(kind) && appCandidate(file);
}
function contentTier(kind, file, texts) {
  if (inert[kind]?.(texts)) return { tier: 0, reason: kind };
  if (eligibleApp(kind, file)) return { tier: 1, reason: 'app review required' };
  return hold('unknown or executable content');
}
/** Only trusted API metadata and the results of existing supply-chain verifiers belong here. */
export function devDependencyTier(files, proof) {
  if (!proof || !completeDevFiles(files)) return false;
  return [
    proof.actorId === 49699333,
    proof.actorType === 'Bot',
    proof.sameRepository === true,
    proof.metadataVerified === true,
    proof.devOnly === true,
    proof.patchOrMinor === true,
    proof.canonicalLock === true,
    proof.supplyChainVerified === true,
  ].every(Boolean);
}
function completeDevFiles(files) {
  const fileNames = new Set(files.map((file) => file.path));
  return [files.length === 2, fileNames.size === 2, files.every(dependencyEntry)].every(Boolean);
}
function dependencyEntry(file) {
  return completeEntry(file) && file.status === 'M' && dependence.has(file.path);
}
function hasDiff(files) {
  return Array.isArray(files) && files.length > 0;
}
export function assessRisk(files, dependencyProof) {
  if (!hasDiff(files)) return { tier: 2, findings: [], reason: 'missing diff' };
  if (new Set(files.map((file) => file.path)).size !== files.length)
    return { tier: 2, findings: [], reason: 'duplicate paths' };
  if (devDependencyTier(files, dependencyProof))
    return { tier: 0, findings: [], reason: 'verified Dependabot dev dependencies' };
  return summarizeRisk(files.map((file) => ({ path: file.path, ...fileTier(file) })));
}
function summarizeRisk(findings) {
  const highest = findings.reduce((left, right) => (right.tier > left.tier ? right : left));
  const mixed = new Set(findings.map(({ tier }) => tier)).size > 1;
  return {
    tier: highest.tier,
    reason: mixed ? `mixed scope / ${highest.reason}` : highest.reason,
    findings,
  };
}
export function riskContext(trustedBaseTree) {
  if (!oid.test(trustedBaseTree ?? '')) throw new Error('Trusted base tree required');
  return hash(JSON.stringify([trustedBaseTree, CONFIG.version, hash(configBytes)]));
}
function changeRecord(file) {
  return [
    file.path,
    file.previousPath ?? null,
    file.status,
    file.oldMode,
    file.newMode,
    file.oldOid,
    file.newOid,
  ];
}
/** Git object identifiers bind exact contents, including deletions, modes and rename endpoints. */
export function diffFingerprint(files, context) {
  const records = files
    .map(changeRecord)
    .sort((a, b) => Buffer.compare(Buffer.from(a[0]), Buffer.from(b[0])));
  return hash(JSON.stringify([CONFIG.version, context, records]));
}
function reviewBinding(review, pr, context, fingerprint) {
  return [
    review.prNumber === pr.number,
    review.repositoryId === pr.repositoryId,
    review.head === pr.head,
    review.context === context,
    review.fingerprint === fingerprint,
  ].every(Boolean);
}
function independentReview(reviewed, pr) {
  return [
    reviewed.trustedIssuer === true,
    reviewed.verdict === 'clean',
    reviewed.authorSession === pr.authorSession,
    Boolean(reviewed.reviewerSession),
    Boolean(pr.authorSession),
    reviewed.reviewerSession !== pr.authorSession,
    reviewed.reviewerPrincipal !== pr.authorPrincipal,
    Boolean(reviewed.reviewerPrincipal),
    Boolean(pr.authorPrincipal),
  ].every(Boolean);
}
function currentOwnerReview(owner, pr) {
  return [
    owner.state === 'APPROVED',
    owner.current === true,
    owner.author === CONFIG.owner.login,
    owner.reviewerId === CONFIG.owner.id,
    owner.reviewerId !== pr.authorId,
  ].every(Boolean);
}
function greenChecks(checks) {
  return [checks.ci, checks.preview, checks.security, checks.queue, checks.findingsResolved].every(
    (value) => value === true
  );
}
function immutableScope(pr, checks, context, fingerprint) {
  return [
    Number.isSafeInteger(pr.number),
    pr.number > 0,
    Number.isSafeInteger(pr.repositoryId),
    oid.test(pr.head),
    checks.head === pr.head,
    digest.test(context),
    digest.test(fingerprint),
  ].every(Boolean);
}
/** Inputs come from the trusted controller. There is no receipt issuer in this draft. */
export function candidateDecision({ risk, pr, context, fingerprint, evidence = {}, checks = {} }) {
  const tier = candidateTier(risk, pr, context, fingerprint, evidence.agentReview, checks);
  return {
    tier,
    label: `risk:tier-${tier}`,
    reason: tier === risk.tier ? risk.reason : 'requires native owner review',
    eligible: eligibleTier(tier, pr, context, fingerprint, evidence.nativeReview, checks),
  };
}
function candidateTier(risk, pr, context, fingerprint, agent = {}, checks) {
  if (pr.sameRepository !== true) return 2;
  if (risk.tier === 0) return 0;
  return hasIndependentProof(risk, pr, context, fingerprint, agent, checks) ? 1 : 2;
}
function hasIndependentProof(risk, pr, context, fingerprint, agent, checks) {
  return [
    risk.tier === 1,
    checks.cleanRevert === true,
    reviewBinding(agent, pr, context, fingerprint),
    independentReview(agent, pr),
  ].every(Boolean);
}
function eligibleTier(tier, pr, context, fingerprint, owner = {}, checks) {
  return [
    immutableScope(pr, checks, context, fingerprint),
    greenChecks(checks),
    Boolean(
      tier < 2 || (reviewBinding(owner, pr, context, fingerprint) && currentOwnerReview(owner, pr))
    ),
  ].every(Boolean);
}
export function lowerTierRiskExamples(result) {
  return result.findings.filter(({ path, tier }) => tier < 2 && contextTerms.test(path));
}
