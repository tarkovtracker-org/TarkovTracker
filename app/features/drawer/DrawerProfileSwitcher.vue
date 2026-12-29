<template>
  <UPopover v-model:open="open" :content="contentOptions">
    <button
      type="button"
      class="focus-visible:outline-primary flex items-center rounded-md transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2"
      :class="[
        selectedMode === GAME_MODES.SEASONAL ? ACTIVE_SEASON_UI.highlight : 'hover:bg-surface-800',
        selectedMode === GAME_MODES.SEASONAL && !isCollapsed && ACTIVE_SEASON_UI.emblem,
        isCollapsed ? 'size-11 justify-center' : 'min-h-13 w-full gap-2 px-2 py-1.5',
      ]"
      :aria-label="triggerLabel"
      :title="isCollapsed ? triggerLabel : undefined"
      :aria-busy="dataLoading"
    >
      <GameModeBadge active :mode="selectedMode" :size="36" class="size-9" />
      <template v-if="!isCollapsed">
        <span class="min-w-0 flex-1 text-left">
          <span class="text-highlighted block truncate text-base leading-5 font-semibold">
            {{ modeLabel }}
          </span>
          <SeasonIdentity
            v-if="selectedMode === GAME_MODES.SEASONAL"
            :class="ACTIVE_SEASON_UI.accent"
          />
          <span class="text-muted block text-xs leading-4">{{ currentFaction }}</span>
        </span>
        <UIcon
          name="i-lucide-chevrons-up-down"
          class="text-dimmed size-4 shrink-0"
          aria-hidden="true"
        />
      </template>
    </button>
    <template #content>
      <DrawerProfileMenu
        :class="isCollapsed ? 'w-52' : 'w-(--reka-popover-trigger-width)'"
        :disabled="dataLoading"
        :error-key="switchModeError"
        :faction="currentFaction"
        :mode="selectedMode"
        @select-faction="selectFaction"
        @select-mode="selectMode"
      />
    </template>
  </UPopover>
</template>
<script setup lang="ts">
  import GameModeBadge from '@/components/GameModeBadge.vue';
  import SeasonIdentity from '@/components/SeasonIdentity.vue';
  import { useCurrentFaction } from '@/composables/useCurrentFaction';
  import { useGameModeSwitch } from '@/composables/useGameModeSwitch';
  import DrawerProfileMenu from '@/features/drawer/DrawerProfileMenu.vue';
  import { useDrawerModeOptions } from '@/features/drawer/useDrawerModeOptions';
  import { useTarkovStore } from '@/stores/useTarkov';
  import {
    ACTIVE_SEASON_UI,
    GAME_MODES,
    TRACKING_GAME_MODES,
    type GameMode,
    type PMCFaction,
  } from '@/utils/constants';
  /** Shows the active game mode and faction; its menu changes either one. */
  const { isCollapsed } = defineProps<{ isCollapsed: boolean }>();
  const { t } = useI18n({ useScope: 'global' });
  const tarkovStore = useTarkovStore();
  const { dataLoading, switchMode, switchModeError } = useGameModeSwitch();
  const currentFaction = useCurrentFaction();
  const modeOptions = useDrawerModeOptions();
  const open = ref<boolean>(false);
  const contentOptions = computed(() =>
    isCollapsed
      ? ({ align: 'start', side: 'right', sideOffset: 8 } as const)
      : ({ align: 'start', side: 'bottom', sideOffset: 4 } as const)
  );
  const selectedMode = computed<GameMode>(() => {
    const mode = tarkovStore.getCurrentGameMode();
    return TRACKING_GAME_MODES.includes(mode) ? mode : GAME_MODES.PVP;
  });
  const modeLabel = computed<string>(
    () => modeOptions.value.find((option) => option.value === selectedMode.value)?.label ?? ''
  );
  const triggerLabel = computed<string>(() =>
    t(
      'navigation_drawer.profile_switcher',
      { faction: currentFaction.value, mode: modeLabel.value },
      '{mode}, {faction}. Change game mode or faction'
    )
  );
  /** Closes on success; a failed switch keeps the menu open, or reopens it, to show the error. */
  async function selectMode(mode: GameMode): Promise<void> {
    open.value = !(await switchMode(mode));
  }
  function selectFaction(faction: PMCFaction): void {
    currentFaction.value = faction;
    open.value = false;
  }
</script>
