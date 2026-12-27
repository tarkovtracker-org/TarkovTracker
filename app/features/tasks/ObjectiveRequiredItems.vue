<template>
  <div
    class="border-surface-700/50 bg-surface-800/30 mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border px-2 py-1.5"
  >
    <UIcon :name="variantIcon" aria-hidden="true" class="text-surface-400 h-3.5 w-3.5" />
    <span
      v-for="item in flatItems"
      :key="item.id"
      class="relative inline-flex items-center gap-1"
      @contextmenu="handleContextMenu($event, item)"
    >
      <AppTooltip :ui="{ content: 'p-0 h-auto rounded-lg overflow-hidden' }">
        <img
          :src="getKeyIconSrc(item)"
          :alt="itemFullLabel(item)"
          loading="lazy"
          class="h-6 w-6 shrink-0 cursor-pointer rounded transition-opacity hover:opacity-80"
          @error="($event.target as HTMLImageElement).style.display = 'none'"
          @click="openPrimaryLink(item)"
        />
        <template #content>
          <img
            :src="getKeyPreviewSrc(item)"
            :alt="itemFullLabel(item)"
            loading="lazy"
            class="block h-32 w-32 object-contain"
            :class="getKeyBackgroundClass(item)"
          />
        </template>
      </AppTooltip>
      <AppTooltip :text="getPrimaryTooltip(item)">
        <a
          :href="toWikiUrl(getKeyPrimaryUrl(item))"
          target="_blank"
          rel="noopener noreferrer"
          class="text-link hover:text-link-hover focus-visible:ring-primary-400 inline-flex items-center gap-0.5 rounded-sm text-xs font-bold no-underline focus:outline-none focus-visible:ring-2"
          @click.stop
        >
          {{ itemLabel(item) }}
          <UIcon name="i-mdi-open-in-new" class="text-surface-400 h-2.5 w-2.5 shrink-0" />
        </a>
      </AppTooltip>
      <span
        v-if="getItemCount(item.id) > 1"
        class="bg-surface-700 text-surface-200/90 ml-1 inline-block min-w-5 rounded px-1 text-center text-[10px] leading-relaxed font-bold tabular-nums"
      >
        x{{ getItemCount(item.id) }}
      </span>
      <AppTooltip :text="t('common.view_on_tarkov_dev', 'View on Tarkov.dev')">
        <a
          :href="getKeyDevUrl(item)"
          target="_blank"
          rel="noopener noreferrer"
          class="text-surface-400 hover:text-surface-200 inline-flex items-center self-center rounded p-0.5 transition-colors"
          @click.stop
        >
          <img
            src="/img/logos/tarkovdevlogo.webp"
            :alt="t('page.tasks.questcard.tarkov_dev_logo')"
            class="h-3.5 w-3.5"
          />
        </a>
      </AppTooltip>
    </span>
    <span
      v-for="[id, group] in itemChoices"
      :key="id"
      class="inline-flex max-w-full min-w-0 items-center gap-1"
      data-objective-display
    >
      <ObjectiveItemDisplay
        :primary-item="group[0]"
        :accepted-items="group"
        :fallback-name="group[0]!.id"
        :paused="paused"
      />
      <span
        v-if="getItemCount(id) > 1"
        class="bg-surface-700 text-surface-200/90 inline-block min-w-5 rounded px-1 text-center text-[10px] leading-relaxed font-bold tabular-nums"
      >
        x{{ getItemCount(id) }}
      </span>
    </span>
    <AppTooltip :text="$t(variantDisclaimerKey)">
      <button
        type="button"
        class="text-surface-500 focus-visible:ring-primary-400 focus-visible:ring-offset-surface-900 hover:text-surface-300 inline-flex items-center self-center rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1"
        :aria-label="$t(variantAriaKey)"
        @click.stop
      >
        <UIcon name="i-mdi-information-outline" class="h-3.5 w-3.5" />
      </button>
    </AppTooltip>
    <ContextMenu ref="contextMenu">
      <template #default="{ close }">
        <ContextMenuItem
          v-if="activeWikiUrl"
          icon="/img/logos/wikilogo.webp"
          :label="t('page.tasks.questcard.view_task_on_wiki', { name: activeItemLabel })"
          @click="
            openWikiLink();
            close();
          "
        />
        <ContextMenuItem
          icon="/img/logos/tarkovdevlogo.webp"
          :label="t('quest.view_on_dev', { name: activeItemLabel })"
          @click="
            openDevLink();
            close();
          "
        />
        <div v-if="activeItemName" class="border-surface-700 my-1 border-t" />
        <ContextMenuItem
          v-if="activeItemName"
          icon="i-mdi-content-copy"
          :label="$t(variantCopyKey)"
          @click="
            copyItemName();
            close();
          "
        />
      </template>
    </ContextMenu>
  </div>
</template>
<script setup lang="ts">
  import { useWikiLink } from '@/composables/useWikiLink';
  import ObjectiveItemDisplay from '@/features/tasks/ObjectiveItemDisplay.vue';
  import { itemFullLabel, itemShortLabel } from '@/features/tasks/taskCardView';
  import { toTrustedGameLinkUrl } from '@/utils/externalUrl';
  import { logger } from '@/utils/logger';
  import { openExternalUrl } from '@/utils/redirect';
  import {
    distinctObjectiveItems,
    getKeyBackgroundClass,
    getKeyDevUrl,
    getKeyIconSrc,
    getKeyPreviewSrc,
    getKeyPrimaryUrl,
    itemChoiceKey,
  } from '@/utils/tasks/equipment';
  import type ContextMenu from '@/components/ui/ContextMenu.vue';
  import type { TarkovItem } from '@/types/tarkov';
  const { t } = useI18n({ useScope: 'global' });
  const { toWikiUrl } = useWikiLink();
  const props = defineProps<{
    variant: 'keys' | 'equipment';
    requiredKeys?: TarkovItem[][];
    equipment?: TarkovItem[];
    acceptedEquipment?: TarkovItem[][];
    /** Quantities by item ID, or by `itemChoiceKey` for a group of alternatives. */
    counts?: Record<string, number>;
    paused?: boolean;
    /** Short names repeat across items ("DVL-10", "Poster"); use full names where space allows. */
    fullNames?: boolean;
  }>();
  const itemLabel = (item: TarkovItem) =>
    props.fullNames ? itemFullLabel(item) : itemShortLabel(item);
  const { copyToClipboard } = useCopyToClipboard();
  const contextMenu = ref<InstanceType<typeof ContextMenu>>();
  const activeItem = ref<TarkovItem>();
  const VARIANT_CONFIG = {
    keys: {
      icon: 'i-mdi-key-variant',
      disclaimerKey: 'page.tasks.questcard.keys_disclaimer_tooltip',
      ariaKey: 'page.tasks.questcard.keys_disclaimer_aria',
      copyKey: 'page.tasks.questcard.copy_key_name',
      logLabel: 'key',
    },
    equipment: {
      icon: 'i-mdi-remote',
      disclaimerKey: 'page.tasks.questcard.equipment_disclaimer_tooltip',
      ariaKey: 'page.tasks.questcard.equipment_disclaimer_aria',
      copyKey: 'page.tasks.questcard.copy_equipment_name',
      logLabel: 'equipment',
    },
  } as const;
  const config = computed(() => VARIANT_CONFIG[props.variant]);
  const variantIcon = computed(() => config.value.icon);
  const variantDisclaimerKey = computed(() => config.value.disclaimerKey);
  const variantAriaKey = computed(() => config.value.ariaKey);
  const variantCopyKey = computed(() => config.value.copyKey);
  const keyGroups = computed(() => (props.requiredKeys ?? []).map(distinctObjectiveItems));
  const flatItems = computed(() =>
    distinctObjectiveItems(
      props.variant === 'keys'
        ? keyGroups.value.filter((group) => group.length === 1).flat()
        : (props.equipment ?? [])
    )
  );
  const itemChoices = computed(() => {
    const groups = props.variant === 'keys' ? keyGroups.value : (props.acceptedEquipment ?? []);
    const choices = new Map<string, TarkovItem[]>();
    for (const group of groups) {
      if (group.length < 2) continue;
      choices.set(itemChoiceKey(group), group);
    }
    return Array.from(choices);
  });
  const getItemCount = (itemId?: string) =>
    itemId && props.counts ? (props.counts[itemId] ?? 0) : 0;
  const getPrimaryTooltip = (item: TarkovItem) =>
    toTrustedGameLinkUrl(item.wikiLink)
      ? t('common.view_on_wiki', 'View on Wiki')
      : t('common.view_on_tarkov_dev', 'View on Tarkov.dev');
  const openPrimaryLink = (item: TarkovItem) => {
    const url = toWikiUrl(getKeyPrimaryUrl(item));
    if (url) {
      openExternalUrl(url);
    }
  };
  const handleContextMenu = (event: MouseEvent, item: TarkovItem) => {
    activeItem.value = item;
    contextMenu.value?.open(event);
  };
  const openDevLink = () => {
    if (activeItem.value) {
      openExternalUrl(getKeyDevUrl(activeItem.value));
    }
  };
  const activeWikiUrl = computed(() => toWikiUrl(activeItem.value?.wikiLink));
  const activeItemName = computed(() => activeItem.value?.name);
  const activeItemLabel = computed(() => {
    const item = activeItem.value;
    return item ? item.name || item.shortName || '' : '';
  });
  const openWikiLink = () => {
    if (activeWikiUrl.value) {
      openExternalUrl(activeWikiUrl.value);
    }
  };
  const copyItemName = async () => {
    const name = activeItemName.value;
    if (!name) return;
    try {
      await copyToClipboard(name);
    } catch (error) {
      logger.error(`Failed to copy ${config.value.logLabel} name`, {
        error,
        itemName: activeItemName.value,
      });
    }
  };
</script>
