<template>
  <div ref="preview" class="flex flex-wrap items-center gap-x-3 gap-y-1">
    <ul v-if="visibleContributors.length" class="flex items-center -space-x-1">
      <li v-for="member in visibleContributors" :key="member.name">
        <a
          :href="member.link"
          :title="member.name"
          target="_blank"
          rel="noopener noreferrer"
          class="focus-visible:ring-primary-400 relative inline-flex rounded-full hover:z-10 focus-visible:z-10 focus-visible:ring-2 focus-visible:outline-none"
        >
          <UAvatar
            :src="member.avatar"
            alt=""
            :text="member.name.slice(0, 2)"
            size="md"
            loading="lazy"
            aria-hidden="true"
            class="ring-surface-900 ring-2"
          />
          <span class="sr-only">{{ member.name }} ({{ t('common.opens_in_new_tab') }})</span>
        </a>
      </li>
    </ul>
    <NuxtLink
      to="/credits"
      class="text-surface-300 hover:text-primary-300 focus-visible:ring-primary-400 inline-flex min-h-11 items-center gap-1 rounded text-xs focus-visible:ring-2 focus-visible:outline-none"
    >
      <template v-if="visibleContributors.length">
        {{ t('page.credits.contributors.total', { count }, count) }}
        <span class="sr-only">{{ t('footer.view_all_contributors') }}</span>
      </template>
      <template v-else>{{ t('footer.view_all_contributors') }}</template>
      <UIcon name="i-mdi-chevron-right" aria-hidden="true" class="h-4 w-4 shrink-0" />
    </NuxtLink>
  </div>
</template>
<script setup lang="ts">
  import { useIntersectionObserver } from '@vueuse/core';
  import { useContributors } from '@/features/credits/useContributors';
  const { t } = useI18n({ useScope: 'global' });
  const { contributors, load, pending, showError } = useContributors(false);
  const preview = useTemplateRef('preview');
  const { stop, isSupported } = useIntersectionObserver(preview, ([entry]) => {
    if (!entry?.isIntersecting) return;
    void load();
    stop();
  });
  onMounted(() => {
    if (!isSupported.value) void load();
  });
  const PREVIEW_LIMIT = 6;
  const count = computed(() => contributors.value.length);
  const visibleContributors = computed(() =>
    pending.value || showError.value ? [] : contributors.value.slice(0, PREVIEW_LIMIT)
  );
</script>
