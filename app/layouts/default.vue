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
      <WinterSnow v-if="appStore.winterEnabled" />
      <NavDrawer />
      <AppBar
        class="left-(--shell-mobile-left) min-[960px]:left-(--shell-appbar-left) motion-safe:min-[960px]:transition-[left] motion-safe:min-[960px]:duration-300 motion-safe:min-[960px]:ease-in-out"
        :style="{
          '--shell-mobile-left': SHELL_DRAWER_COLLAPSED_WIDTH,
          '--shell-appbar-left': mainMarginLeft,
        }"
      />
    </ClientOnly>
    <!-- Main content area -->
    <main
      id="main-content"
      tabindex="-1"
      class="relative z-0 flex flex-1 flex-col pt-(--shell-bar-h) transition-all duration-300 ease-in-out"
      :style="{
        marginLeft: mainMarginLeft,
      }"
    >
      <ClientOnly>
        <OlderTabRecoveryNotice />
        <PwaUpdateBanner />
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
      }"
    />
  </div>
</template>
<script setup lang="ts">
  import { useScrollRoot } from '@/composables/useScrollRoot';
  import { useSharedBreakpoints } from '@/composables/useSharedBreakpoints';
  import AppBar from '@/shell/AppBar.vue';
  import AppFooter from '@/shell/AppFooter.vue';
  import NavDrawer from '@/shell/NavDrawer.vue';
  import OlderTabRecoveryNotice from '@/shell/OlderTabRecoveryNotice.vue';
  import PwaUpdateBanner from '@/shell/PwaUpdateBanner.vue';
  import WinterSnow from '@/shell/WinterSnow.vue';
  import { useAppStore } from '@/stores/useApp';
  import { logger } from '@/utils/logger';
  import { SHELL_DRAWER_COLLAPSED_WIDTH, SHELL_DRAWER_EXPANDED_WIDTH } from '@/utils/shellConfig';
  const consentBannerImport = () => import('@/components/analytics/AnalyticsConsentBanner.vue');
  const AnalyticsConsentBanner = defineAsyncComponent(consentBannerImport);
  if (import.meta.client) {
    consentBannerImport().catch((error) => {
      logger.error('[AnalyticsConsentBanner] Failed to preload chunk:', error);
    });
  }
  const appStore = useAppStore();
  const { belowMd } = useSharedBreakpoints();
  const { usesWindowScroll } = useScrollRoot();
  const isMounted = ref(false);
  onMounted(() => {
    isMounted.value = true;
  });
  const drawerExpanded = computed(() =>
    belowMd.value ? appStore.mobileDrawerExpanded : !appStore.drawerRail
  );
  const mainMarginLeft = computed(() => {
    if (!isMounted.value) return 'var(--shell-w)';
    return drawerExpanded.value ? SHELL_DRAWER_EXPANDED_WIDTH : SHELL_DRAWER_COLLAPSED_WIDTH;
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
