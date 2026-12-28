<template>
  <NuxtLink
    v-if="isNuxtLink"
    :to="props.to ?? undefined"
    :prefetch-on="prefetchOn"
    :aria-label="label"
    :aria-current="isCurrentPage ? 'page' : undefined"
    class="group focus-visible:outline-primary flex min-h-11 items-center rounded-md px-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 md:min-h-9"
    :class="[alignment, activeClass]"
  >
    <DrawerItemIcon v-bind="iconProps" />
    <span v-if="!props.isCollapsed" class="flex min-w-0 items-center gap-2">
      <span class="truncate">{{ props.labelText }}</span>
      <span
        v-if="props.badge"
        class="bg-warning-500/20 text-warning-400 shrink-0 rounded px-1.5 py-0.5 text-xs leading-none font-semibold"
      >
        {{ props.badge }}
      </span>
    </span>
  </NuxtLink>
  <a
    v-else-if="isAnchor"
    :href="props.href ?? undefined"
    :aria-label="label"
    target="_blank"
    rel="noopener noreferrer"
    class="group focus-visible:outline-primary flex min-h-11 items-center rounded-md px-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 md:min-h-9"
    :class="[alignment, activeClass]"
  >
    <DrawerItemIcon v-bind="iconProps" />
    <span v-if="!props.isCollapsed" class="flex min-w-0 items-center gap-1">
      <span class="truncate">{{ props.labelText }}</span>
      <UIcon name="i-mdi-open-in-new" class="h-3 w-3 shrink-0 opacity-60" aria-hidden="true" />
      <span class="sr-only">({{ $t('common.opens_in_new_tab') }})</span>
    </span>
  </a>
  <span
    v-else
    :aria-label="label"
    class="group text-dimmed flex min-h-11 cursor-not-allowed items-center rounded-md px-2.5 text-sm font-medium opacity-60 md:min-h-9"
    :class="alignment"
    aria-disabled="true"
  >
    <DrawerItemIcon v-bind="iconProps" />
    <span v-if="!props.isCollapsed" class="truncate">{{ props.labelText }}</span>
  </span>
</template>
<script setup lang="ts">
  import { getDrawerRowClass, isNavigationRouteActive } from '@/features/drawer/navigation';
  import { logger } from '@/utils/logger';
  const props = defineProps<{
    to?: string | null;
    href?: string | null;
    disabled?: boolean;
    isCollapsed: boolean;
    icon?: string;
    iconSrc?: string;
    avatar?: string | null;
    colorClass?: string;
    labelText?: string;
    hasMargin?: boolean;
    badge?: string | null;
  }>();
  const label = computed(() => props.labelText ?? '');
  const alignment = computed(() => (props.isCollapsed ? 'justify-center' : ''));
  const iconProps = computed(() => ({
    icon: props.icon,
    iconSrc: props.iconSrc,
    avatar: props.avatar,
    colorClass: props.colorClass,
    hasMargin: props.hasMargin,
  }));
  const prefetchOn = computed(() => (props.to === '/settings' ? 'interaction' : undefined));
  const route = useRoute();
  if (import.meta.env.DEV) {
    watchEffect(() => {
      if (props.to && props.href) {
        logger.warn(
          '[DrawerItemContent] Both props.to and props.href provided. isAnchor will render with props.href, isNuxtLink will be false, and props.to will be ignored.'
        );
      }
    });
  }
  const isDisabled = computed(() => props.disabled ?? (!props.to && !props.href));
  const isNuxtLink = computed(() => !isDisabled.value && !!props.to && !props.href);
  const isAnchor = computed(() => !isDisabled.value && !isNuxtLink.value && !!props.href);
  const isActive = computed(() => isNavigationRouteActive(props.to, route.path));
  const activeClass = computed(() => getDrawerRowClass(isActive.value));
  const isCurrentPage = computed(() =>
    props.to === '/resources' ? route.path === props.to : isActive.value
  );
</script>
