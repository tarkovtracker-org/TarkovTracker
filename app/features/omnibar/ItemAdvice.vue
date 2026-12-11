<template>
  <span class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
    <span :class="tone" class="font-semibold">{{ label }}</span>
    <span v-if="verdict.status === 'safe'" class="text-surface-400">{{ t('omnibar.scope') }}</span>
    <span
      v-if="isCraftable && verdict.status !== 'unknown'"
      :title="craftableTitle"
      class="text-surface-300 inline-flex items-center gap-1"
    >
      <UIcon name="i-mdi-hammer-wrench" class="size-3" />
      {{ isCraftableAvailable ? t('omnibar.craft') : t('omnibar.locked_craft') }}
    </span>
    <span
      v-for="name in verdict.hidden"
      :key="name"
      class="text-warning-400 basis-full break-words"
    >
      {{ t('omnibar.hidden', { name }) }}
    </span>
    <span
      v-for="(entry, i) in verdict.team"
      :key="i"
      class="text-primary-300 basis-full break-words"
    >
      {{
        entry.alternative
          ? t('omnibar.team_option', { name: entry.name, needs: amount(entry) })
          : t('omnibar.team', { name: entry.name, needs: amount(entry) })
      }}
    </span>
    <span v-if="active && verdict.self.length" class="text-surface-300 basis-full break-words">
      {{ details }}
    </span>
  </span>
</template>
<script setup lang="ts">
  import { useCraftableItem } from '@/composables/useCraftableItem';
  import type { TarkovItem } from '@/types/tarkov';
  import type { getItemKeepVerdict, ItemDemand } from '@/utils/itemKeepVerdict';
  const props = defineProps<{
    item: TarkovItem;
    verdict: ReturnType<typeof getItemKeepVerdict>;
    active: boolean;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const { isCraftable, isCraftableAvailable, craftableTitle } = useCraftableItem(
    () => props.item.id
  );
  const amount = ({ fir, count }: Pick<ItemDemand, 'fir' | 'count'>) =>
    fir ? t('omnibar.fir', { count }) : t('omnibar.any', { count });
  const preview = (names: string[]) => {
    const text = names.slice(0, 3).join(', ');
    return names.length > 3
      ? t('omnibar.more_sources', { names: text, count: names.length - 3 })
      : text;
  };
  const details = computed(() => {
    const direct = props.verdict.self
      .filter((entry) => !entry.alternative)
      .map((entry) => [entry.name, amount(entry)].join(' × '));
    const alternatives = new Set(
      props.verdict.self.filter((entry) => entry.alternative).map((entry) => entry.name)
    );
    const optional = alternatives.size
      ? t('omnibar.alternative', { names: preview([...alternatives]) })
      : '';
    return [preview(direct), optional].filter(Boolean).join(' · ');
  });
  const tone = computed(
    () =>
      ({
        safe: 'text-success-400',
        unknown: 'text-surface-400',
        protected: 'text-warning-400',
        keep: 'text-warning-400',
        team: 'text-primary-300',
      })[props.verdict.status]
  );
  const label = computed(() => {
    const { status, fir, any } = props.verdict;
    const needs = [
      { fir: true, count: fir },
      { fir: false, count: any },
    ]
      .filter((entry) => entry.count)
      .map(amount)
      .join(' + ');
    return {
      unknown: t('omnibar.unknown'),
      safe: t('omnibar.safe'),
      protected: t('omnibar.protected'),
      keep: needs ? t('omnibar.keep', { needs }) : t('omnibar.option'),
      team: t('page.needed_items.teammates_label'),
    }[status];
  });
</script>
