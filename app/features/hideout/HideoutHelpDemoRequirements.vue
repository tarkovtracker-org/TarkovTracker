<template>
  <div
    data-help-target="hideout-help-demo-requirements"
    class="bg-surface-800 relative rounded-lg p-2.5 sm:p-3"
  >
    <div class="mb-2.5 flex items-center text-sm font-medium sm:mb-3 sm:text-[15px]">
      <UIcon
        name="i-mdi-package-variant-closed-check"
        class="text-success-500 light:text-success-800 mr-1.5 h-4 w-4 sm:mr-2 sm:h-5 sm:w-5"
      />
      {{ nextLevelLabel }}
    </div>
    <div
      class="mb-2.5 grid grid-cols-2 gap-2 sm:mb-3 sm:grid-cols-3 sm:gap-2.5 md:grid-cols-4 lg:grid-cols-5"
    >
      <button
        v-if="primaryRequirement"
        type="button"
        data-help-target="hideout-help-demo-item"
        class="group border-surface-700 bg-surface-800/80 hover:border-surface-600 hover:bg-surface-800 relative flex flex-col items-center rounded-lg border p-1.5 text-left transition-all select-none hover:scale-105 sm:p-2"
        :class="primaryTileClasses"
        :disabled="!interactive"
        @click="$emit('toggleRequirement')"
      >
        <HideoutHelpDemoRequirementTile
          :requirement="primaryRequirement"
          :complete="primaryRequirementComplete"
        />
      </button>
      <div
        v-for="requirement in secondaryRequirements"
        :key="requirement.id"
        class="group border-surface-700 bg-surface-800/80 hover:border-surface-600 hover:bg-surface-800 relative flex flex-col items-center rounded-lg border p-1.5 transition-all select-none hover:scale-105 sm:p-2"
      >
        <HideoutHelpDemoRequirementTile :requirement="requirement" />
      </div>
    </div>
    <div
      v-if="showPrerequisites"
      data-help-target="hideout-help-demo-prerequisites"
      class="border-surface-700 space-y-1.5 border-t pt-2.5 sm:space-y-2 sm:pt-3"
    >
      <div
        class="text-surface-400 mb-1.5 text-[11px] font-medium tracking-wider uppercase sm:mb-2 sm:text-xs"
      >
        {{ prerequisitesLabel }}
      </div>
      <div v-for="row in prerequisiteRows" :key="row.key" class="text-xs sm:text-sm">
        <div class="text-error-400 flex items-center gap-1.5 font-semibold sm:gap-2">
          <UIcon
            :name="row.icon"
            class="text-error-500 light:text-error-800 h-3.5 w-3.5 sm:h-4 sm:w-4"
          />
          <i18n-t :keypath="row.keypath" scope="global">
            <template #[row.levelSlot]>{{ row.level }}</template>
            <template #[row.nameSlot]>{{ row.name }}</template>
          </i18n-t>
          <UIcon
            name="i-mdi-arrow-top-right"
            class="h-3 w-3 shrink-0 opacity-75 sm:h-3.5 sm:w-3.5"
          />
        </div>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import HideoutHelpDemoRequirementTile from '@/features/hideout/HideoutHelpDemoRequirementTile.vue';
  import {
    demoPrerequisiteRows,
    type HideoutHelpDemoMode,
  } from '@/features/hideout/hideoutHelpTour';
  import type { HideoutLevel } from '@/types/tarkov';
  const props = defineProps<{
    level: HideoutLevel;
    mode: HideoutHelpDemoMode;
    requirementComplete: boolean;
  }>();
  defineEmits<{ toggleRequirement: [] }>();
  const { t } = useI18n({ useScope: 'global' });
  const nextLevelLabel = computed(() => t('page.hideout.stationcard.next_level'));
  const prerequisitesLabel = computed(() => t('page.hideout.stationcard.prerequisites'));
  const interactive = computed(() => props.mode === 'available');
  const primaryRequirement = computed(() => props.level.itemRequirements[0] ?? null);
  const secondaryRequirements = computed(() => props.level.itemRequirements.slice(1));
  const primaryRequirementComplete = computed(
    () => props.mode !== 'locked' && props.requirementComplete
  );
  const primaryTileClasses = computed(() => [
    primaryRequirementComplete.value ? 'border-success-500/50 bg-success-900/20' : '',
    interactive.value
      ? 'focus-visible:ring-primary-400/60 focus-visible:ring-2 focus-visible:outline-none'
      : '',
  ]);
  const prerequisiteRows = computed(() => demoPrerequisiteRows(props.level));
  const showPrerequisites = computed(
    () => props.mode === 'locked' && prerequisiteRows.value.length > 0
  );
</script>
