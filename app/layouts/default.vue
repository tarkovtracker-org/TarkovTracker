<template>
  <div class="bg-military-background text-surface-200 flex min-h-screen flex-col">
    <!-- Skip navigation link for accessibility -->
    <a
      href="#main-content"
      class="focus:bg-primary-600 sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-16 focus:z-(--z-spotlight) focus:rounded focus:px-4 focus:py-2 focus:text-white focus:shadow-lg"
    >
      Skip to main content
    </a>
    <!-- Navigation Drawer (fixed) -->
    <ClientOnly>
      <WinterSnow v-if="showSnow" />
      <NavDrawer />
      <AppBar :style="{ left: mainMarginLeft }" />
    </ClientOnly>
    <!-- Main content area -->
    <main
      id="main-content"
      tabindex="-1"
      class="relative z-0 flex flex-1 flex-col pt-(--shell-bar-h)"
      :style="{
        marginLeft: mainMarginLeft,
        '--content-left': mainMarginLeft,
      }"
    >
      <ClientOnly>
        <!-- First, so its winter padding always sits directly under the string lights. -->
        <DashboardSeasonBanner />
        <OlderTabRecoveryNotice />
        <PwaUpdateBanner />
        <SeasonPassNotice />
      </ClientOnly>
      <div :class="contentWrapperClass">
        <slot />
      </div>
    </main>
    <ClientOnly>
      <AnalyticsConsentBanner
        :style="{ left: mainMarginLeft, width: `calc(100% - ${mainMarginLeft})` }"
      />
      <PromotedTwitchEmbed />
      <BackToTop />
    </ClientOnly>
    <!-- Footer pinned to bottom when content is short -->
    <AppFooter
      class="shrink-0"
      :style="{
        marginLeft: mainMarginLeft,
        width: `calc(100% - ${mainMarginLeft})`,
        marginBottom: 'var(--bottom-bar-h, 0px)',
      }"
    />
  </div>
</template>
<script setup lang="ts">
  import { useScrollRoot } from '@/composables/useScrollRoot';
  import { useSharedBreakpoints } from '@/composables/useSharedBreakpoints';
  import DashboardSeasonBanner from '@/features/dashboard/DashboardSeasonBanner.vue';
  import SeasonPassNotice from '@/features/supporter/SeasonPassNotice.vue';
  import AppBar from '@/shell/AppBar.vue';
  import AppFooter from '@/shell/AppFooter.vue';
  import NavDrawer from '@/shell/NavDrawer.vue';
  import OlderTabRecoveryNotice from '@/shell/OlderTabRecoveryNotice.vue';
  import PwaUpdateBanner from '@/shell/PwaUpdateBanner.vue';
  import WinterSnow from '@/shell/WinterSnow.vue';
  import { useAppStore } from '@/stores/useApp';
  import { logger } from '@/utils/logger';
  import { SHELL_DRAWER_COLLAPSED_WIDTH, SHELL_DRAWER_EXPANDED_WIDTH } from '@/utils/shellConfig';
  import { resolveTaskRouteView } from '@/utils/taskRouteView';
  const consentBannerImport = () => import('@/components/analytics/AnalyticsConsentBanner.vue');
  const AnalyticsConsentBanner = defineAsyncComponent(consentBannerImport);
  if (import.meta.client) {
    consentBannerImport().catch((error) => {
      logger.error('[AnalyticsConsentBanner] Failed to preload chunk:', error);
    });
  }
  const appStore = useAppStore();
  const route = useRoute();
  // Snow repaints the viewport every frame, so keep it off the map workspace.
  const showSnow = computed(
    () => appStore.winterEnabled && resolveTaskRouteView(route.path) !== 'maps'
  );
  const { belowMd } = useSharedBreakpoints();
  const { usesWindowScroll } = useScrollRoot();
  const isMounted = ref(false);
  onMounted(() => {
    isMounted.value = true;
  });
  const mainMarginLeft = computed(() => {
    if (!isMounted.value) return 'var(--shell-w)';
    // The expanded mobile drawer overlays the page, leaving the icon rail's offset in place.
    return belowMd.value || appStore.drawerRail
      ? SHELL_DRAWER_COLLAPSED_WIDTH
      : SHELL_DRAWER_EXPANDED_WIDTH;
  });
  useHead(
    computed(() => ({
      htmlAttrs: {
        class: usesWindowScroll.value ? 'no-smooth-scroll' : undefined,
      },
    }))
  );
  const contentWrapperClass = computed(() => [
    'flex min-h-0 flex-1 flex-col p-0',
    usesWindowScroll.value ? 'overflow-visible' : 'overflow-y-auto',
  ]);
</script>
