<template>
  <div
    class="flex min-w-0 flex-1 items-center gap-x-1 gap-y-0.5"
    :class="{ '@max-md:flex-wrap': $slots.default }"
  >
    <!-- In tight rows the accepted-items button drops under the name instead of squeezing it. The
         name then keeps room for two lines, so the row does not jump while the items cycle. -->
    <AppTooltip :text="tooltipText">
      <a
        v-if="primaryUrl"
        :href="primaryUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="text-link hover:text-link-hover focus-visible:ring-primary-400 flex min-w-0 items-center gap-0.5 rounded-sm text-xs font-bold no-underline focus:outline-none focus-visible:ring-2"
        :class="{ '@max-md:min-h-8 @max-md:basis-full': $slots.default }"
      >
        <span class="min-w-0 break-words" :class="{ 'line-clamp-2': $slots.default }">
          {{ label }}
        </span>
        <UIcon
          name="i-mdi-open-in-new"
          class="text-surface-400 h-2.5 w-2.5 shrink-0"
          aria-hidden="true"
        />
      </a>
      <span v-else class="text-surface-100 min-w-0 text-xs font-semibold break-words">
        {{ label }}
      </span>
    </AppTooltip>
    <slot />
    <AppTooltip v-if="devUrl" :text="t('common.view_on_tarkov_dev')">
      <a
        :href="devUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="text-surface-400 hover:text-surface-200 inline-flex shrink-0 items-center self-center rounded p-0.5 transition-colors"
      >
        <img
          src="/img/logos/tarkovdevlogo.webp"
          :alt="t('common.view_on_tarkov_dev')"
          class="h-4 w-4"
        />
      </a>
    </AppTooltip>
  </div>
</template>
<script setup lang="ts">
  import { useWikiLink } from '@/composables/useWikiLink';
  import { getKeyDevUrl, getKeyPrimaryUrl } from '@/utils/tasks/equipment';
  import type { TarkovItem } from '@/types/tarkov';
  const props = defineProps<{ item?: TarkovItem; label: string; tooltipText: string }>();
  const { t } = useI18n({ useScope: 'global' });
  const { toWikiUrl } = useWikiLink();
  const primaryUrl = computed(() =>
    props.item ? toWikiUrl(getKeyPrimaryUrl(props.item)) : undefined
  );
  const devUrl = computed(() => (props.item ? getKeyDevUrl(props.item) : undefined));
</script>
