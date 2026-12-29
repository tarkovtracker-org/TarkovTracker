<template>
  <UPopover v-model:open="open" :content="contentOptions">
    <button
      type="button"
      class="focus-visible:outline-primary flex items-center rounded-md transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2"
      :class="[
        selectedMode === GAME_MODES.SEASONAL ? ACTIVE_SEASON_UI.highlight : 'hover:bg-surface-800',
        selectedMode === GAME_MODES.SEASONAL && !isCollapsed && ACTIVE_SEASON_UI.emblem,
        isCollapsed ? 'size-11 justify-center' : 'min-h-17 w-full gap-2 px-2 py-1.5',
      ]"
      :aria-label="triggerLabel"
      :title="isCollapsed ? triggerLabel : undefined"
      :aria-busy="dataLoading"
    >
      <GameModeBadge
        active
        :mode="selectedMode"
        :size="isCollapsed ? 52 : 80"
        :class="isCollapsed ? '-m-1 size-13' : '-mx-3.5 -my-3 size-20'"
      />
      <template v-if="!isCollapsed">
        <span class="min-w-0 flex-1 text-left">
          <span class="text-highlighted block truncate text-base leading-5 font-semibold">
            {{ modeLabel }}
          </span>
          <span
            v-if="selectedMode === GAME_MODES.SEASONAL"
            class="block text-xs leading-4 font-medium"
            :class="ACTIVE_SEASON_UI.accent"
          >
            {{ t(ACTIVE_SEASON_UI.nameKey, ACTIVE_SEASON_UI.name) }}
          </span>
          <FactionWordmark :faction="currentFaction" class="text-highlighted my-0.5 block" />
        </span>
        <span
          class="-mr-1 flex shrink-0 rounded-sm p-0.5"
          :class="selectedMode === GAME_MODES.SEASONAL ? ACTIVE_SEASON_UI.control : 'text-dimmed'"
          aria-hidden="true"
        >
          <UIcon name="i-lucide-chevrons-up-down" class="size-4" />
        </span>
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
  import FactionWordmark from '@/components/FactionWordmark.vue';
  import GameModeBadge from '@/components/GameModeBadge.vue';
  import { useCurrentFaction } from '@/composables/useCurrentFaction';
  import { useGameModeSwitch } from '@/composables/useGameModeSwitch';
  import DrawerProfileMenu from '@/features/drawer/DrawerProfileMenu.vue';
  import { useDrawerModeOptions } from '@/features/drawer/useDrawerModeOptions';
  import { useTarkovStore } from '@/stores/useTarkov';
  import {
    ACTIVE_SEASON_NUMBER,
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
  const modeLabel = computed<string>(() => {
    if (selectedMode.value === GAME_MODES.SEASONAL) {
      return t(
        'navigation_drawer.season_title',
        { season: ACTIVE_SEASON_NUMBER },
        'Season {season}'
      );
    }
    return modeOptions.value.find((option) => option.value === selectedMode.value)?.label ?? '';
  });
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
