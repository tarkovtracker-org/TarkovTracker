<template>
  <div ref="sectionList">
    <div
      v-for="group in groups"
      :key="group.section ?? 'flat'"
      :data-testid="group.section ? `trader-task-section-${group.section}` : undefined"
      :data-collapsed="isLoyaltyGroup(group.section) ? String(group.collapsed) : undefined"
      :class="sectionWrapperClass(group)"
    >
      <template v-if="group.section">
        <TraderTaskSectionHeader
          :section="group.section"
          :title="traderTaskSectionTitle(t, group.section)"
          :icon="SECTION_ICONS[group.section]"
          :total-count="group.totalCount"
          :collapsible="isTraderLoyaltySection(group.section)"
          :collapsed="group.collapsed"
          :panel-id="sectionPanelId(group.section)"
          :hint="sectionHint(group.section)"
          @toggle="onToggleSection(group.section)"
        />
        <div :id="sectionPanelId(group.section)" :hidden="group.collapsed">
          <div
            v-for="task in visibleGroupTasks(group)"
            :key="`task-${task.id}`"
            :class="cardGapClass"
          >
            <TaskCard :task="task" @on-task-action="$emit('on-task-action', $event)" />
          </div>
        </div>
      </template>
      <template v-else>
        <div v-for="task in group.tasks" :key="`task-${task.id}`" :class="cardGapClass">
          <TaskCard :task="task" @on-task-action="$emit('on-task-action', $event)" />
        </div>
      </template>
    </div>
  </div>
</template>
<script setup lang="ts">
  import TaskCard from '@/features/tasks/TaskCard.vue';
  import {
    groupTasksByTraderSection,
    isTraderLoyaltySection,
    TRADER_SECTION_LEVEL,
    traderTaskSectionTitle,
    type RenderedTraderTaskSectionGroup,
    type TraderLoyaltySection,
    type TraderTaskSection,
  } from '@/features/tasks/traderTaskGroups';
  import TraderTaskSectionHeader from '@/features/tasks/TraderTaskSectionHeader.vue';
  import type { TaskActionPayload } from '@/composables/useTaskActions';
  import type { Task } from '@/types/tarkov';
  type DisplayGroup = {
    section: TraderTaskSection | null;
    tasks: Task[];
    totalCount: number;
    collapsed: boolean;
  };
  const props = defineProps<{
    tasks: Task[];
    /** False renders one plain list with no section headings. */
    grouped: boolean;
    /** Pre-sliced grouped sections carrying true counts and collapse state. */
    sections?: RenderedTraderTaskSectionGroup[];
    sectionGapClass?: string;
    cardGapClass?: string;
  }>();
  const emit = defineEmits<{
    'on-task-action': [payload: TaskActionPayload];
    'toggle-section': [section: TraderLoyaltySection];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const sectionList = useTemplateRef('sectionList');
  const visibleToggle = () => {
    const toggle = sectionList.value?.querySelector('button[data-trader-toggle]:focus');
    if (!toggle) return;
    const { top, bottom } = toggle.getBoundingClientRect();
    if (bottom > 0 && top < window.innerHeight) return { toggle, top };
  };
  // Loading earlier cards can push a focused disclosure off screen before the next keypress.
  watch(
    () => props.sections,
    async () => {
      const anchor = visibleToggle();
      if (!anchor) return;
      const { toggle, top } = anchor;
      await nextTick();
      if (document.activeElement !== toggle) return;
      const shift = toggle.getBoundingClientRect().top - top;
      if (shift > 0) window.scrollBy({ top: shift, behavior: 'instant' });
    }
  );
  const sectionIdPrefix = useId();
  const SECTION_ICONS: Record<TraderTaskSection, string> = {
    ll1: 'i-mdi-roman-numeral-1',
    ll2: 'i-mdi-roman-numeral-2',
    ll3: 'i-mdi-roman-numeral-3',
    ll4: 'i-mdi-roman-numeral-4',
    essential: 'i-mdi-format-list-bulleted',
    other: 'i-mdi-help-circle-outline',
  };
  const groups = computed<DisplayGroup[]>(() => {
    if (!props.grouped) {
      return [
        { section: null, tasks: props.tasks, totalCount: props.tasks.length, collapsed: false },
      ];
    }
    if (props.sections) return props.sections;
    return groupTasksByTraderSection(props.tasks).map((group) => ({
      ...group,
      totalCount: group.tasks.length,
      collapsed: false,
    }));
  });
  const isLoyaltyGroup = (section: TraderTaskSection | null): boolean =>
    section !== null && isTraderLoyaltySection(section);
  const sectionPanelId = (section: TraderTaskSection): string => `${sectionIdPrefix}-${section}`;
  const visibleGroupTasks = (group: DisplayGroup): Task[] => (group.collapsed ? [] : group.tasks);
  const sectionWrapperClass = (group: DisplayGroup): string | undefined => {
    if (!group.section) return undefined;
    return group.collapsed ? 'mb-2' : props.sectionGapClass;
  };
  const sectionHint = (section: TraderTaskSection): string =>
    TRADER_SECTION_LEVEL[section] ? '' : t(`page.tasks.trader_sections.${section}_hint`);
  const onToggleSection = (section: TraderTaskSection) => {
    if (isTraderLoyaltySection(section)) emit('toggle-section', section);
  };
</script>
