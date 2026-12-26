<template>
  <div class="flex min-h-[calc(100vh-250px)] overflow-x-hidden">
    <div class="min-w-0 flex-1">
      <ClientOnly><DashboardSeasonBanner /></ClientOnly>
      <div class="mx-auto max-w-350 px-3 pt-6 pb-4 sm:px-6 xl:max-w-400 2xl:max-w-450">
        <slot name="header" />
        <ClientOnly><SetupDashboardPrompt /></ClientOnly>
        <DashboardSupportBanner :completed-tasks="dashboardStats.completedTasks.value" />
        <div
          v-if="!metadata.tasks.length || !metadata.hideoutStations.length"
          role="status"
          class="bg-surface-900 border-line space-y-4 rounded-lg border p-4 text-sm"
        >
          <p v-if="metadata.initializationFailed" class="text-error-400">
            {{ $t('app_bar.error_loading') }}
          </p>
          <template v-else>
            <p class="text-surface-300 flex items-center gap-2">
              <UIcon
                name="i-mdi-loading"
                class="text-primary-400 size-4 motion-safe:animate-spin"
              />
              {{ $t('app_bar.loading') }}
            </p>
            <div v-for="row in 4" :key="row" aria-hidden="true" class="flex justify-between">
              <USkeleton class="h-4 w-2/5 motion-reduce:animate-none" />
              <USkeleton class="h-4 w-1/4 motion-reduce:animate-none" />
            </div>
          </template>
        </div>
        <template v-else>
          <DashboardProgressSummary>
            <template #actions>
              <DashboardMigrationBanner />
              <DashboardChangelog />
            </template>
          </DashboardProgressSummary>
          <DashboardUpNext />
          <RecommendedMapsCard variant="dashboard" mode="solo" />
          <DashboardTraderSummary />
        </template>
      </div>
    </div>
    <Transition
      enter-active-class="transition-all duration-200 ease-out"
      enter-from-class="translate-x-4 opacity-0"
      enter-to-class="translate-x-0 opacity-100"
      leave-active-class="transition-all duration-200 ease-in"
      leave-from-class="translate-x-0 opacity-100"
      leave-to-class="translate-x-4 opacity-0"
    >
      <div v-if="isDesktopHelpPanelOpen" class="hidden w-104 shrink-0 px-4 py-6 lg:block">
        <PageHelpPanel page-key="dashboard" mode="docked" />
      </div>
    </Transition>
    <Teleport to="body">
      <Transition
        enter-active-class="transition-all duration-200 ease-out"
        enter-from-class="translate-y-2 opacity-0 sm:translate-x-4 sm:translate-y-0"
        enter-to-class="translate-y-0 opacity-100 sm:translate-x-0"
        leave-active-class="transition-all duration-150 ease-in"
        leave-from-class="translate-y-0 opacity-100 sm:translate-x-0"
        leave-to-class="translate-y-2 opacity-0 sm:translate-x-4 sm:translate-y-0"
      >
        <PageHelpPanel v-if="isMobileHelpPanelOpen" page-key="dashboard" mode="overlay" />
      </Transition>
    </Teleport>
  </div>
</template>
<script setup lang="ts">
  import SetupDashboardPrompt from '@/features/setup/SetupDashboardPrompt.vue';
  import { useMetadataStore } from '@/stores/useMetadata';
  const metadata = useMetadataStore();
  const { isOpen: isHelpOpen } = usePageHelpState('dashboard');
  const { isDesktopHelpPanelOpen, isMobileHelpPanelOpen } = usePageSideRailState({
    helpOpen: isHelpOpen,
  });
  const dashboardStats = useDashboardStats();
</script>
