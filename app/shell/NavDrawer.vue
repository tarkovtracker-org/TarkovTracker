<template>
  <Transition
    enter-active-class="transition-opacity duration-300 ease-out"
    leave-active-class="transition-opacity duration-300 ease-in"
    enter-from-class="opacity-0"
    leave-to-class="opacity-0"
  >
    <button
      v-if="belowMd && mobileExpanded"
      type="button"
      :aria-label="t('navigation_drawer.close_menu')"
      class="fixed inset-0 z-40 bg-black/60"
      @click="closeMobileDrawer"
      @keydown.esc="closeMobileDrawer"
    />
  </Transition>
  <nav
    :aria-label="t('navigation_drawer.main_navigation')"
    class="bg-sidebar shadow-nav-drawer border-line font-ui fixed inset-y-0 left-0 z-50 flex flex-col border-r"
    :style="{ width: sidebarWidth }"
  >
    <div
      class="relative z-10 flex h-full scrollbar-thin flex-col overflow-x-hidden overflow-y-auto"
    >
      <WinterForest v-if="showForest" />
      <NuxtLink
        to="/"
        :aria-label="t('common.dashboard')"
        class="focus-visible:outline-primary mx-3 mt-2 mb-2.5 flex min-h-11 shrink-0 items-center gap-2.5 rounded-md px-1.5 focus-visible:outline-2"
        :class="{ 'justify-center': isCollapsed }"
      >
        <span class="relative w-9 shrink-0">
          <NuxtImg
            src="/img/logos/tarkovtrackerlogo-mini.webp"
            alt=""
            width="36"
            height="36"
            class="size-9"
            fetchpriority="high"
            preload
          />
          <WinterHat v-if="appStore.winterEnabled" />
        </span>
        <span
          v-if="!isCollapsed"
          class="truncate text-base font-semibold"
          :class="showForest ? 'text-white' : 'text-highlighted'"
        >
          {{ t('navigation_drawer.brand_name') }}
        </span>
      </NuxtLink>
      <DrawerProfile :is-collapsed="isCollapsed" class="mb-3 shrink-0" />
      <DrawerLinks :is-collapsed="isCollapsed" class="shrink-0" />
      <div class="mt-auto flex shrink-0 justify-center px-3 pb-2">
        <WinterToggle v-model="appStore.winterEnabled" :compact="isCollapsed" />
      </div>
    </div>
  </nav>
</template>
<script setup lang="ts">
  import DrawerLinks from '@/features/drawer/DrawerLinks.vue';
  import DrawerProfile from '@/features/drawer/DrawerProfile.vue';
  import WinterForest from '@/shell/WinterForest.vue';
  import WinterHat from '@/shell/WinterHat.vue';
  import WinterToggle from '@/shell/WinterToggle.vue';
  import { useAppStore } from '@/stores/useApp';
  import { SHELL_DRAWER_COLLAPSED_WIDTH, SHELL_DRAWER_EXPANDED_WIDTH } from '@/utils/shellConfig';
  const { t } = useI18n({ useScope: 'global' });
  const { belowMd } = useSharedBreakpoints();
  const appStore = useAppStore();
  const mobileExpanded = computed(() => appStore.mobileDrawerExpanded);
  watch(belowMd, (isMobile) => {
    if (!isMobile) {
      appStore.setMobileDrawerExpanded(false);
    }
  });
  const closeMobileDrawer = () => {
    appStore.setMobileDrawerExpanded(false);
  };
  const isCollapsed = computed(() => {
    if (belowMd.value) {
      return !mobileExpanded.value;
    }
    return appStore.drawerRail;
  });
  /** The night sky stays dark in the light theme, so the name on top of it turns white. */
  const showForest = computed(() => appStore.winterEnabled && !isCollapsed.value);
  const sidebarWidth = computed(() =>
    isCollapsed.value ? SHELL_DRAWER_COLLAPSED_WIDTH : SHELL_DRAWER_EXPANDED_WIDTH
  );
</script>
