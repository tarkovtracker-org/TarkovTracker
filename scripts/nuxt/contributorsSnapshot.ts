import {
  DEFAULT_CONTRIBUTOR_TIMEOUT_MS,
  fetchContributors,
} from '../../app/server/utils/githubContributors';
import seed from './data/contributors.json';
// Only public attribution is bundled. No token is needed or passed to the build fetch.
export async function buildContributorsSnapshot() {
  try {
    const items = await fetchContributors({
      baseUrl: `https://api.github.com/repos/${seed.repository}`,
      githubToken: '',
      timeoutMs: DEFAULT_CONTRIBUTOR_TIMEOUT_MS,
      logger: console,
      requireComplete: true,
    });
    if (items?.length) return { repository: seed.repository, items };
  } catch (error) {
    console.warn('[Contributors] Unable to normalize GitHub snapshot.', error);
  }
  console.warn('[Contributors] Using last-known public contributor snapshot.');
  return seed;
}
