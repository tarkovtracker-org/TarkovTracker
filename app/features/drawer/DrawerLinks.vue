<template>
  <div>
    <ul class="flex flex-col gap-0.5 px-3">
      <DrawerItem
        v-for="item in primaryLinks"
        :key="item.to"
        :icon="item.icon"
        :icon-src="item.iconSrc"
        :locale-key="item.localeKey"
        :to="item.to"
        :is-collapsed="props.isCollapsed"
      />
    </ul>
    <div class="mx-5 my-2.5 h-px bg-(--border-default)" aria-hidden="true"></div>
    <ul class="flex flex-col gap-0.5 px-3 pb-2">
      <DrawerItem
        v-if="props.isCollapsed"
        icon="i-mdi-compass"
        locale-key="navigation_drawer.resources"
        to="/resources"
        :is-collapsed="true"
      />
      <li v-else>
        <div
          class="group flex items-center rounded-md transition-colors duration-150"
          :class="resourcesRowClass"
        >
          <NuxtLink
            to="/resources"
            :aria-label="t('navigation_drawer.resources')"
            :aria-current="resourcesAriaCurrent"
            class="focus-visible:outline-primary flex min-h-11 min-w-0 flex-1 items-center rounded-md pr-1 pl-2.5 text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 md:min-h-9"
          >
            <DrawerItemIcon icon="i-mdi-compass" :color-class="resourceIconClass" has-margin />
            <span class="truncate">{{ t('navigation_drawer.resources') }}</span>
          </NuxtLink>
          <button
            type="button"
            :aria-expanded="isResourcesOpen"
            aria-controls="drawer-resources-sublinks"
            :aria-label="t('navigation_drawer.resources_toggle')"
            class="text-dimmed hover:text-highlighted focus-visible:outline-primary flex min-h-11 w-10 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 md:min-h-9"
            @click="toggleResourcesMenu"
          >
            <UIcon
              name="i-mdi-chevron-down"
              class="h-4 w-4 transition-transform duration-150"
              :class="chevronIconClass"
              aria-hidden="true"
            />
          </button>
        </div>
        <ul
          v-show="isResourcesOpen"
          id="drawer-resources-sublinks"
          class="mt-0.5 flex flex-col gap-0.5 pl-8"
        >
          <li v-for="item in resourceSubLinks" :key="item.to">
            <NuxtLink
              :to="item.to"
              :aria-current="getSubLinkAriaCurrent(item.to)"
              class="focus-visible:outline-primary flex min-h-10 items-center rounded-md px-2.5 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 md:min-h-8"
              :class="getDrawerRowClass(isSubLinkActive(item.to))"
            >
              <span class="truncate">{{ item.label }}</span>
            </NuxtLink>
          </li>
        </ul>
      </li>
      <DrawerItem
        icon="i-mdi-cog"
        locale-key="common.settings"
        to="/settings"
        :is-collapsed="props.isCollapsed"
      />
      <DrawerItem
        v-if="showAdminLink"
        icon="i-mdi-shield-crown"
        locale-key="navigation_drawer.admin"
        to="/admin"
        :is-collapsed="props.isCollapsed"
      />
    </ul>
  </div>
</template>
<script setup lang="ts">
  import DrawerItem from '@/features/drawer/DrawerItem.vue';
  import DrawerItemIcon from '@/features/drawer/DrawerItemIcon.vue';
  import {
    getDrawerIconClass,
    getDrawerRowClass,
    isNavigationRouteActive,
  } from '@/features/drawer/navigation';
  import { useSystemStore, useSystemStoreWithSupabase } from '@/stores/useSystemStore';
  import { TASK_ROUTE_PATHS } from '@/utils/taskRouteView';
  const props = defineProps({
    isCollapsed: {
      type: Boolean,
      required: true,
    },
  });
  const { t } = useI18n({ useScope: 'global' });
  const route = useRoute();
  const { $supabase } = useNuxtApp();
  const { hasInitiallyLoaded } = useSystemStoreWithSupabase();
  const systemStore = useSystemStore();
  const showAdminLink = computed(
    () =>
      $supabase.user.loggedIn &&
      hasInitiallyLoaded.value &&
      systemStore.isAdmin &&
      systemStore.user_id === $supabase.user.id
  );
  const primaryLinks = computed(() => [
    { iconSrc: '/img/sidebar/dashboard.svg', localeKey: 'common.dashboard', to: '/' },
    {
      iconSrc: '/img/sidebar/storyline.svg',
      localeKey: 'common.storyline',
      to: '/storyline',
    },
    { iconSrc: '/img/sidebar/tasks.svg', localeKey: 'common.tasks', to: '/tasks' },
    { icon: 'i-mdi-account-group-outline', localeKey: 'common.traders', to: '/traders' },
    { icon: 'i-mdi-map-outline', localeKey: 'common.maps', to: TASK_ROUTE_PATHS.maps },
    { iconSrc: '/img/sidebar/stash.png', localeKey: 'common.needed_items', to: '/needed-items' },
    { iconSrc: '/img/sidebar/hideout.webp', localeKey: 'common.hideout', to: '/hideout' },
    { iconSrc: '/img/sidebar/team.svg', localeKey: 'common.team', to: '/team' },
  ]);
  const leaderboardBaseUrl = useRuntimeConfig().public.leaderboardBaseUrl;
  const resourceSubLinks = computed(() => [
    { label: t('page.seasonal_modifiers.title'), to: '/resources/seasonal-modifiers' },
    { label: t('page.ammo.title'), to: '/resources/ammo' },
    ...(leaderboardBaseUrl?.trim()
      ? [{ label: t('page.leaderboards.title'), to: '/leaderboards' }]
      : []),
  ]);
  const isSubLinkActive = (path: string) => route.path === path;
  const hasActiveResourceSubLink = computed(() =>
    resourceSubLinks.value.some((item) => isSubLinkActive(item.to))
  );
  const isResourcesOpen = ref(hasActiveResourceSubLink.value);
  watch(hasActiveResourceSubLink, (active) => {
    if (active) {
      isResourcesOpen.value = true;
    }
  });
  const toggleResourcesMenu = () => {
    isResourcesOpen.value = !isResourcesOpen.value;
  };
  const isResourcesActive = computed(
    () => hasActiveResourceSubLink.value || isNavigationRouteActive('/resources', route.path)
  );
  const resourceIconClass = computed(() => getDrawerIconClass(isResourcesActive.value));
  const resourcesRowClass = computed(() => getDrawerRowClass(isResourcesActive.value));
  const resourcesAriaCurrent = computed(() => (route.path === '/resources' ? 'page' : undefined));
  const chevronIconClass = computed(() => (isResourcesOpen.value ? 'rotate-180' : ''));
  const getSubLinkAriaCurrent = (path: string) => (isSubLinkActive(path) ? 'page' : undefined);
</script>
