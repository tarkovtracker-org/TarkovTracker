<template>
  <div
    v-if="hasRewards"
    class="border-surface-700/20 bg-surface-900/20 text-surface-400 @container grid w-full gap-1.5 rounded-b-md border-t px-3 py-2 text-xs"
    role="group"
    :aria-label="t('page.tasks.questcard.rewards')"
    data-testid="task-card-rewards"
  >
    <TaskRewardProgression
      v-if="hasProgression || cashRewards.length"
      :label="t(progressionLabel)"
      :experience="shownExperience"
      :trader-standing-rewards="traderStandingRewards"
      :skill-rewards="skillRewards"
      :trader-unlocks="traderUnlocks"
    >
      <TaskRewardItem
        v-for="{ item, count } in cashRewards"
        :key="item.id"
        :item="item"
        :count="count"
        @item-context-menu="forwardItemContextMenu"
      />
    </TaskRewardProgression>
    <TaskRewardGroup v-for="group in itemGroups" :key="group.label" :label="t(group.label)">
      <TaskRewardItem
        v-for="reward in group.rewards"
        :key="reward.key"
        :item="reward.item"
        :count="reward.count"
        :offer="reward.offer"
        :short-label="reward.shortName"
        @item-context-menu="forwardItemContextMenu"
      />
    </TaskRewardGroup>
  </div>
</template>
<script setup lang="ts">
  import TaskRewardGroup from '@/features/tasks/TaskRewardGroup.vue';
  import TaskRewardItem from '@/features/tasks/TaskRewardItem.vue';
  import TaskRewardProgression from '@/features/tasks/TaskRewardProgression.vue';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { isCurrencyItemId } from '@/utils/constants';
  import type {
    ItemReward,
    OfferUnlockReward,
    SkillLevelReward,
    TarkovItem,
    TraderStandingReward,
    TraderUnlock,
  } from '@/types/tarkov';
  const preferencesStore = usePreferencesStore();
  const showExperienceRewards = computed(() => preferencesStore.getShowExperienceRewards);
  const props = defineProps<{
    traderStandingRewards: TraderStandingReward[];
    skillRewards: SkillLevelReward[];
    traderUnlockReward?: TraderUnlock | TraderUnlock[] | null;
    itemRewards: ItemReward[];
    offerUnlockRewards: OfferUnlockReward[];
    experience?: number;
  }>();
  const emit = defineEmits<{
    itemContextMenu: [event: MouseEvent, item: TarkovItem | undefined];
  }>();
  function forwardItemContextMenu(event: MouseEvent, item: TarkovItem) {
    emit('itemContextMenu', event, item);
  }
  function endingQualifier(name?: string) {
    return name?.trim().match(/\([^()]+\)$/)?.[0];
  }
  function variantLabel(
    short: string,
    fullName: string | undefined,
    variants: { item?: TarkovItem }[]
  ) {
    const qualifier = endingQualifier(fullName);
    if (!qualifier) return undefined;
    const distinguishable = variants.every(({ item: variant }) => {
      const otherQualifier = endingQualifier(variant?.name);
      return otherQualifier && otherQualifier !== qualifier;
    });
    return distinguishable ? `${short} ${qualifier}` : undefined;
  }
  function compactName(item: TarkovItem | undefined, group: { item?: TarkovItem }[]) {
    const short = item?.shortName?.trim();
    if (!short) return undefined;
    const variants = group.filter(
      (other) => other.item?.shortName?.trim() === short && other.item?.name !== item?.name
    );
    return variants.length ? variantLabel(short, item?.name, variants) : short;
  }
  const { t } = useI18n({ useScope: 'global' });
  const traderUnlocks = computed(() =>
    [props.traderUnlockReward ?? []].flat().filter((trader) => trader.name)
  );
  const experienceValue = computed(() => props.experience ?? 0);
  const hasExperience = computed(() => showExperienceRewards.value && experienceValue.value > 0);
  const shownExperience = computed(() => (hasExperience.value ? experienceValue.value : 0));
  const hasProgression = computed(
    () =>
      hasExperience.value ||
      [props.traderStandingRewards, props.skillRewards, traderUnlocks.value].some(
        (rewards) => rewards.length > 0
      )
  );
  const isCash = ({ item }: ItemReward) => isCurrencyItemId(item?.id ?? '');
  const cashRewards = computed(() => props.itemRewards.filter(isCash));
  const otherItemRewards = computed(() => props.itemRewards.filter((reward) => !isCash(reward)));
  /** Names only what the first row holds. */
  const progressionLabel = computed(() => {
    if (!cashRewards.value.length) return 'page.tasks.questcard.reward_progression';
    return hasProgression.value
      ? 'page.tasks.questcard.reward_progress_and_cash'
      : 'page.tasks.questcard.reward_cash';
  });
  const hasRewards = computed(() =>
    [hasProgression.value, cashRewards.value.length, itemGroups.value.length].some(Boolean)
  );
  const itemGroups = computed(() =>
    [
      {
        label: 'page.tasks.questcard.reward_items',
        rewards: otherItemRewards.value.map(({ item, count }, index) => ({
          key: `item-${index}-${item?.id}`,
          item,
          count,
          offer: undefined,
          shortName: compactName(item, otherItemRewards.value),
        })),
      },
      {
        label: 'page.tasks.questcard.reward_purchase_unlocks',
        rewards: props.offerUnlockRewards.map((offer) => ({
          key: `offer-${offer.id}`,
          item: offer.item,
          count: undefined,
          offer,
          shortName: compactName(offer.item, props.offerUnlockRewards),
        })),
      },
    ].filter((group) => group.rewards.length)
  );
</script>
