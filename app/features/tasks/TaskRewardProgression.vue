<template>
  <TaskRewardGroup :label="t('page.tasks.questcard.reward_progression')">
    <div
      v-if="experience > 0"
      class="bg-warning-900 light:bg-warning-100 inline-flex items-center gap-1 rounded px-1.5 py-0.5 leading-none"
    >
      <UIcon name="i-mdi-star" aria-hidden="true" class="text-warning-400 h-3.5 w-3.5 shrink-0" />
      <span class="text-warning-300 leading-none font-medium">
        {{ formatNumber(experience) }} XP
      </span>
    </div>
    <div
      v-for="standing in standingRows"
      :key="standing.key"
      class="bg-surface-800 inline-flex items-center gap-1 rounded px-1.5 py-0.5 leading-none"
    >
      <UIcon
        name="i-mdi-handshake"
        aria-hidden="true"
        class="text-surface-400 h-3.5 w-3.5 shrink-0"
      />
      <span class="leading-none font-medium" :class="standing.toneClass">
        {{ standing.amount }}
      </span>
      <span class="text-surface-100 leading-none">{{ standing.traderName }}</span>
    </div>
    <div
      v-for="skill in skillRewards"
      :key="`skill-${skill.name}`"
      class="inline-flex items-center gap-1 leading-none"
    >
      <span class="text-secondary-300 leading-none font-medium">+{{ skill.level }}</span>
      <span class="leading-none">{{ formatSkillName(skill.name) }}</span>
    </div>
    <div
      v-for="unlock in traderUnlocks"
      :key="unlock.id"
      class="bg-warning-900 light:bg-warning-100 inline-flex items-center gap-1 rounded px-1.5 py-0.5 leading-none"
    >
      <UIcon
        name="i-mdi-lock-open-variant"
        aria-hidden="true"
        class="text-warning-400 h-3.5 w-3.5 shrink-0"
      />
      <span class="text-warning-300 leading-none font-medium">
        {{ unlock.name }}
      </span>
    </div>
  </TaskRewardGroup>
</template>
<script setup lang="ts">
  import { formatStandingReward } from '@/features/tasks/taskCardView';
  import TaskRewardGroup from '@/features/tasks/TaskRewardGroup.vue';
  import { useLocaleNumberFormatter } from '@/utils/formatters';
  import { formatSkillName } from '@/utils/skillHelpers';
  import type { SkillLevelReward, TraderStandingReward, TraderUnlock } from '@/types/tarkov';
  const props = defineProps<{
    /** Experience to show; 0 hides the XP badge. */
    experience: number;
    traderStandingRewards: TraderStandingReward[];
    skillRewards: SkillLevelReward[];
    traderUnlocks: TraderUnlock[];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const formatNumber = useLocaleNumberFormatter();
  const standingRows = computed(() =>
    props.traderStandingRewards.map((standing) => ({
      key: `standing-${standing.trader.id}`,
      traderName: standing.trader.name,
      ...formatStandingReward(standing.standing),
    }))
  );
</script>
