import type { CreditMember } from '@/features/credits/types';
import type { ContributorApiItem, ContributorsResponse } from '@/types/contributors';
const mapContributorToMember = (item: ContributorApiItem): CreditMember => ({
  avatar: item.avatar,
  contributions: item.contributions,
  link: item.url,
  name: item.login,
});
export const useContributors = (immediate = true) => {
  const runtimeConfig = useRuntimeConfig();
  const cacheVersion =
    String(runtimeConfig.public.buildCommit || runtimeConfig.public.appVersion || '').trim() ||
    '0.0.0-dev';
  const request = useFetch<ContributorsResponse>(`/api/contributors?v=${cacheVersion}`, {
    key: `credits-contributors-${cacheVersion}`,
    default: () => ({ items: [] }),
    server: false,
    immediate,
    dedupe: 'defer',
  });
  const contributors = computed<CreditMember[]>(() =>
    (request.data.value?.items ?? []).map(mapContributorToMember)
  );
  const showError = computed(
    () => Boolean(request.error.value) || Boolean(request.data.value?.error)
  );
  const load = () => {
    if (request.status.value === 'idle') return request.execute();
  };
  return { contributors, load, pending: request.pending, refresh: request.refresh, showError };
};
