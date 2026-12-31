// Prospective trusted adapter. Nothing in the active Dependabot enqueue workflow calls it.
import { dependencyEligibility, readManifest } from './review-admission-dependencies.mjs';
import { devDependencyTier } from './blast-radius-policy.mjs';
import { safeVersion } from './review-admission-version.mjs';
function officialBot({ user = {}, base = {}, head = {} }) {
  return [
    user.id === 49699333,
    user.type === 'Bot',
    user.login === 'dependabot[bot]',
    base.ref === 'main',
    sameRepository(base.repo, head.repo),
  ].every(Boolean);
}
function sameRepository(base = {}, head = {}) {
  return Number.isSafeInteger(base.id) && base.id === head.id;
}
function onlyDevUpdates(before, after) {
  const prod = JSON.stringify(before.dependencies ?? {});
  if (prod !== JSON.stringify(after.dependencies ?? {})) return false;
  return minorDevUpdates(before.devDependencies, after.devDependencies);
}
function minorDevUpdates(prior = {}, next = {}) {
  const changes = Object.entries(next).filter(([name, version]) => prior[name] !== version);
  return (
    changes.length > 0 && changes.every(([name, version]) => safeVersion(prior[name], version))
  );
}
/** Every verifier here runs in trusted base code against immutable inputs. Missing proof holds. */
export async function verifyDevDependabot({ github, pr, files, changes, verifySupplyChain }) {
  if (!officialBot(pr) || typeof verifySupplyChain !== 'function') return null;
  if (!(await manifestAndLockEligible(github, pr, files))) return null;
  return boundProof(pr, changes, verifySupplyChain);
}
async function manifestAndLockEligible(github, pr, files) {
  if (!(await dependencyEligibility(github, pr, files))) return false;
  const repository = pr.base.repo.full_name;
  const before = await readManifest(github, repository, pr.base.sha);
  const after = await readManifest(github, repository, pr.head.sha);
  return onlyDevUpdates(before, after);
}
async function boundProof(pr, changes, verifySupplyChain) {
  const repository = pr.base.repo.full_name;
  // This adapter must attest release-age/audit, pinned Socket reports, lifecycle and unchanged
  // production closure together. Presently there is no configured issuer for the combined proof.
  const scope = {
    repository,
    repositoryId: pr.base.repo.id,
    prNumber: pr.number,
    base: pr.base.sha,
    head: pr.head.sha,
  };
  const supply = await verifySupplyChain(scope);
  if (!coversSupplyChain(supply, scope)) return null;
  const proof = {
    actorId: pr.user.id,
    actorType: pr.user.type,
    sameRepository: true,
    metadataVerified: true,
    devOnly: true,
    patchOrMinor: true,
    canonicalLock: true,
    supplyChainVerified: true,
  };
  return devDependencyTier(changes, proof) ? proof : null;
}
function coversSupplyChain(proof, scope) {
  if (!proof) return false;
  return [
    Number.isSafeInteger(scope.prNumber),
    proof.prNumber === scope.prNumber,
    proof.repositoryId === scope.repositoryId,
    proof.dependabotMetadata === true,
    proof.integrityVerified === true,
    proof.repository === scope.repository,
    proof.base === scope.base,
    proof.head === scope.head,
    proof.releaseAge === true,
    proof.audit === true,
    proof.socket === true,
    proof.lifecycle === true,
    proof.productionClosureUnchanged === true,
  ].every(Boolean);
}
