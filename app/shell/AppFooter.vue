<template>
  <footer class="bg-surface-900/60 border-surface-800/70 w-full border-t px-4 py-8 sm:px-6 lg:px-8">
    <div class="mx-auto flex w-full max-w-7xl flex-col gap-6">
      <div class="grid gap-8 sm:grid-cols-2 lg:grid-cols-5">
        <div class="min-w-0 lg:col-span-2">
          <NuxtLink
            to="/"
            class="focus-visible:ring-primary-400 inline-flex items-center gap-2.5 rounded focus-visible:ring-2 focus-visible:outline-none"
          >
            <NuxtImg
              src="/img/logos/tarkovtrackerlogo-light.webp"
              alt=""
              width="36"
              height="36"
              class="h-9 w-9 shrink-0"
              loading="lazy"
            />
            <span class="light:text-surface-50 text-base font-medium text-white">
              {{ t('navigation_drawer.brand_name') }}
            </span>
          </NuxtLink>
          <p class="text-surface-400 mt-3 max-w-sm text-xs leading-relaxed">
            {{ t('footer.tagline') }}
          </p>
          <div ref="contributor-preview" class="mt-4 min-h-11">
            <ContributorPreview v-if="showContributorPreview" />
            <NuxtLink
              v-else
              to="/credits"
              class="text-surface-300 hover:text-primary-300 focus-visible:ring-primary-400 inline-flex min-h-11 items-center rounded text-xs focus-visible:ring-2 focus-visible:outline-none"
            >
              {{ t('footer.view_all_contributors') }}
            </NuxtLink>
          </div>
        </div>
        <AppFooterColumn :title="t('footer.sections.explore')" :items="exploreItems" />
        <AppFooterColumn :title="t('footer.sections.project')" :items="projectItems" />
        <AppFooterColumn :title="t('footer.sections.legal')" :items="legalItems" />
      </div>
      <div
        class="border-surface-800/70 flex flex-col gap-2 border-t pt-5 text-xs sm:flex-row sm:items-center sm:justify-between"
      >
        <p class="text-surface-400">
          TarkovTracker &copy; 2020–{{ new Date().getFullYear() }}
          <a
            v-if="releaseUrl"
            :href="releaseUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="text-info-400 hover:text-info-300 focus-visible:ring-primary-400 rounded font-mono focus-visible:ring-2 focus-visible:outline-none"
            :title="t('footer.version_release_link', { version: appVersion })"
          >
            v{{ appVersion }}
          </a>
          <span v-else class="text-surface-400 font-mono">v{{ appVersion }}</span>
          <template v-if="buildCommit">
            <span class="text-surface-500" aria-hidden="true">·</span>
            <a
              v-if="buildCommitUrl"
              :href="buildCommitUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="text-surface-400 hover:text-surface-300 focus-visible:ring-primary-400 rounded font-mono focus-visible:ring-2 focus-visible:outline-none"
              :title="t('footer.build_commit_link', { commit: shortBuildCommit })"
            >
              {{ shortBuildCommit }}
            </a>
            <span v-else class="text-surface-400 font-mono">{{ shortBuildCommit }}</span>
          </template>
        </p>
        <p class="text-surface-400 max-w-xl leading-relaxed">
          {{ t('footer.game_attribution') }}
        </p>
      </div>
    </div>
  </footer>
</template>
<script setup lang="ts">
  import { useIntersectionObserver } from '@vueuse/core';
  import { isAnalyticsConfigured } from '@/composables/useAnalyticsConsent';
  import ContributorPreview from '@/features/credits/ContributorPreview.vue';
  import AppFooterColumn from '@/shell/AppFooterColumn.vue';
  import { normalizeBuildCommit } from '@/utils/buildCommit';
  import { logger } from '@/utils/logger';
  import type { FooterNavItem } from '@/shell/footerNavigation';
  const { t } = useI18n({ useScope: 'global' });
  const contributorPreview = useTemplateRef('contributor-preview');
  const showContributorPreview = ref(false);
  // Avoid a global contributor request until the footer is actually visible.
  const { stop, isSupported } = useIntersectionObserver(contributorPreview, ([entry]) => {
    if (!entry?.isIntersecting) return;
    showContributorPreview.value = true;
    stop();
  });
  onMounted(() => {
    if (!isSupported.value) showContributorPreview.value = true;
  });
  const runtimeConfig = useRuntimeConfig();
  const appVersion = runtimeConfig.public.appVersion || 'dev';
  // Identifies the exact deploy between releases; empty for local builds.
  const buildCommit = normalizeBuildCommit(runtimeConfig.public.buildCommit);
  const shortBuildCommit = buildCommit.slice(0, 7);
  const repositoryUrl = computed(() => {
    const owner = String(runtimeConfig.public.githubOwner || '').trim();
    const repo = String(runtimeConfig.public.githubRepo || '').trim();
    return owner && repo ? `https://github.com/${owner}/${repo}` : '';
  });
  const releaseUrl = computed(() => {
    const version = String(runtimeConfig.public.appVersion || '').trim();
    if (!version || version === 'dev' || !repositoryUrl.value) return '';
    return `${repositoryUrl.value}/releases/tag/v${version}`;
  });
  const buildCommitUrl = computed(() =>
    buildCommit && repositoryUrl.value ? `${repositoryUrl.value}/commit/${buildCommit}` : ''
  );
  const analyticsConfigured = isAnalyticsConfigured(runtimeConfig.public);
  const analyticsConsentApi = shallowRef<ReturnType<typeof useAnalyticsConsent> | null>(null);
  try {
    const consentApi = useAnalyticsConsent();
    analyticsConsentApi.value = analyticsConfigured ? consentApi : null;
  } catch (error) {
    logger.error('[AppFooter] Failed to initialize analytics consent', error);
    analyticsConsentApi.value = null;
  }
  const openAnalyticsPreferences = () => {
    analyticsConsentApi.value?.openPreferences();
  };
  const exploreItems = computed(() => [
    { label: t('common.dashboard'), to: '/' },
    { label: t('common.tasks'), to: '/tasks' },
    { label: t('common.hideout'), to: '/hideout' },
    { label: t('common.needed_items'), to: '/needed-items' },
    { label: t('common.storyline'), to: '/storyline' },
  ]);
  const projectItems = computed<FooterNavItem[]>(() => [
    { label: t('common.about'), to: '/about' },
    { label: t('common.team'), to: '/team' },
    { label: t('common.supporter'), to: '/supporter' },
    { label: t('navigation_drawer.resources'), to: '/resources' },
    { label: t('footer.links.org_vs_io'), to: '/resources/tarkovtracker_org_vs_io' },
    { label: t('page.changelog.title'), to: '/changelog' },
    {
      label: t('footer.call_to_action.github'),
      href: repositoryUrl.value || 'https://github.com/tarkovtracker-org/TarkovTracker',
    },
  ]);
  const legalItems = computed(() => {
    const items: FooterNavItem[] = [
      { label: t('common.terms_of_service'), to: '/terms-of-service' },
      { label: t('common.privacy_policy'), to: '/privacy' },
    ];
    if (analyticsConfigured) {
      items.push({ label: t('footer.analytics_preferences'), onClick: openAnalyticsPreferences });
    }
    return items;
  });
</script>
