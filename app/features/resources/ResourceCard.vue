<template>
  <article
    class="bg-surface-900/80 group focus-within:border-primary-400/50 focus-within:ring-primary-400/20 border-line hover:border-line-strong flex h-full min-h-48 flex-col rounded-2xl border p-5 shadow-[0_10px_40px_rgba(0,0,0,0.35)] transition-colors focus-within:ring-1"
  >
    <div class="flex items-start gap-3">
      <div
        v-if="resource.logo"
        class="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/5"
      >
        <NuxtImg
          :src="resource.logo"
          :alt="name"
          class="h-full w-full object-contain"
          loading="lazy"
        />
      </div>
      <div
        v-else
        class="bg-primary-500/15 text-primary-300 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
      >
        <UIcon :name="fallbackIcon" class="h-5 w-5" />
      </div>
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <h3
            class="light:text-surface-50 min-w-0 text-lg font-semibold tracking-wide wrap-break-word text-white"
          >
            {{ name }}
          </h3>
          <UBadge
            v-if="showCategoryBadge"
            color="neutral"
            variant="soft"
            size="sm"
            class="shrink-0 uppercase"
          >
            {{ categoryBadge }}
          </UBadge>
        </div>
        <p class="text-surface-300 mt-2 min-h-12 text-[0.9375rem] leading-relaxed wrap-break-word">
          {{ description }}
        </p>
      </div>
    </div>
    <div class="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-5">
      <UButton
        v-if="primaryButton"
        v-bind="primaryButton"
        :aria-describedby="moderationNoticeId"
        size="sm"
        color="primary"
        variant="solid"
        class="min-h-9"
      />
      <UButton
        v-if="secondaryButton"
        v-bind="secondaryButton"
        size="sm"
        color="neutral"
        variant="link"
        class="text-surface-200 hover:text-primary-300 min-h-9 px-1"
      />
      <UDropdownMenu
        v-if="moreMenuItems.length"
        :items="moreMenuItems"
        :content="{ align: 'end', sideOffset: 8 }"
      >
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-mdi-dots-horizontal"
          class="text-surface-200 light:hover:text-surface-50 min-h-9 min-w-9 px-3 hover:text-white"
          :aria-label="t('page.resources.more_actions', 'More actions')"
          :label="t('common.more', 'More')"
          trailing-icon="i-mdi-chevron-down"
        />
      </UDropdownMenu>
    </div>
    <p
      v-if="moderationNoticeId"
      :id="moderationNoticeId"
      class="border-line text-surface-300 mt-4 border-t pt-3 text-sm leading-relaxed"
    >
      {{ t('page.resources.independent_moderation_notice') }}
    </p>
  </article>
</template>
<script setup lang="ts">
  import {
    CATEGORY_BADGE_FALLBACKS,
    getPrimaryAction,
    splitSecondaryActions,
    type Resource,
    type ResourceAction,
  } from '@/utils/resources/resourceData';
  import type { DropdownMenuItem } from '@nuxt/ui';
  const { t } = useI18n({ useScope: 'global' });
  const props = withDefaults(
    defineProps<{
      resource: Resource;
      showCategoryBadge?: boolean;
    }>(),
    {
      showCategoryBadge: false,
    }
  );
  const moderationNoticeId = computed(() =>
    props.resource.hasIndependentModeration
      ? `resource-disclaimer-${props.resource.slug}`
      : undefined
  );
  const fallbackIcon = computed(() => props.resource.icon ?? 'i-mdi-bookmark');
  const name = computed(() =>
    t(`page.resources.items.${props.resource.slug}.name`, props.resource.slug)
  );
  const description = computed(() =>
    t(`page.resources.items.${props.resource.slug}.description`, '')
  );
  const categoryBadge = computed(() =>
    t(
      `page.resources.category_badges.${props.resource.category}`,
      CATEGORY_BADGE_FALLBACKS[props.resource.category]
    )
  );
  const toButtonBindings = (action: ResourceAction | null) => {
    if (!action) return null;
    return {
      to: action.kind === 'internal' ? action.href : undefined,
      href: action.kind === 'external' ? action.href : undefined,
      target: action.external ? ('_blank' as const) : undefined,
      rel: action.external ? 'noopener noreferrer' : undefined,
      icon: action.icon,
      trailingIcon: action.external ? 'i-mdi-open-in-new' : undefined,
      label: t(action.labelKey, action.labelFallback),
    };
  };
  const primaryButton = computed(() => toButtonBindings(getPrimaryAction(props.resource)));
  const secondarySplit = computed(() => splitSecondaryActions(props.resource));
  const secondaryButton = computed(() => toButtonBindings(secondarySplit.value.highlighted));
  const moreMenuItems = computed<DropdownMenuItem[][]>(() => {
    const items = secondarySplit.value.more.map((action) => ({
      icon: action.icon,
      label: t(action.labelKey, action.labelFallback),
      to: action.kind === 'internal' ? action.href : undefined,
      href: action.kind === 'external' ? action.href : undefined,
      target: action.external ? ('_blank' as const) : undefined,
      rel: action.external ? 'noopener noreferrer' : undefined,
      trailingIcon: action.external ? 'i-mdi-open-in-new' : undefined,
    }));
    return items.length ? [items] : [];
  });
</script>
