import { defineEventHandler, setResponseHeaders } from 'h3';
import {
  fetchContributors,
  filterContributorSnapshot,
  resolveContributorSettings,
} from '@/server/utils/githubContributors';
import { createLogger } from '@/server/utils/logger';
import type { ContributorsResponse } from '@/types/contributors';
const logger = createLogger('Contributors');
export default defineEventHandler(async (event): Promise<ContributorsResponse> => {
  const runtimeConfig = useRuntimeConfig(event);
  const { owner, repo, timeoutMs, cacheTtlSeconds, githubToken, excludedLogins } =
    resolveContributorSettings(runtimeConfig);
  setResponseHeaders(event, {
    'Cache-Control': `public, max-age=${cacheTtlSeconds}, s-maxage=${cacheTtlSeconds}`,
  });
  const snapshot = runtimeConfig.githubContributorsSnapshot;
  if (snapshot?.repository.toLowerCase() === `${owner}/${repo}`.toLowerCase()) {
    return {
      items: filterContributorSnapshot(snapshot.items, excludedLogins),
    };
  }
  const baseUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const fetchedItems = await fetchContributors(
    { baseUrl, githubToken, timeoutMs, logger },
    excludedLogins
  );
  if (fetchedItems) {
    return { items: fetchedItems };
  }
  logger.warn('Failed to fetch contributors from GitHub.', { owner, repo });
  return { items: [], error: 'Failed to fetch contributors' };
});
