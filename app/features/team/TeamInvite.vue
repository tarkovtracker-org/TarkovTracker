<template>
  <TeamInvitePrompt
    v-if="hasInviteInUrl && !declined && (!joinedMode || joinedMode !== currentMode)"
    :mode="joinedMode || inviteMode"
    :current-mode="currentMode"
    :joined="Boolean(joinedMode)"
    :busy="accepting || dataLoading"
    @accept="acceptInvite"
    @decline="declined = true"
  />
</template>
<script setup lang="ts">
  import { useEdgeFunctions } from '@/composables/api/useEdgeFunctions';
  import { useGameModeSwitch } from '@/composables/useGameModeSwitch';
  import TeamInvitePrompt from '@/features/team/TeamInvitePrompt.vue';
  import { assertTeamMutationSucceeded, teamMutationErrorMessage } from '@/stores/team/membership';
  import {
    getTeamIdFromState,
    getTeamIdStateKey,
    useSystemStoreWithSupabase,
  } from '@/stores/useSystemStore';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { GAME_MODE_VALUES, GAME_MODES, isGameMode, type GameMode } from '@/utils/constants';
  import { logger } from '@/utils/logger';
  import type { JoinTeamResponse } from '@/types/team';
  const { systemStore } = useSystemStoreWithSupabase();
  const tarkovStore = useTarkovStore();
  const { switchMode, dataLoading, switchModeError } = useGameModeSwitch();
  const route = useRoute();
  const toast = useToast();
  const { t } = useI18n({ useScope: 'global' });
  const { joinTeam } = useEdgeFunctions();
  function getCurrentGameMode(): GameMode {
    return tarkovStore.getCurrentGameMode?.() || GAME_MODES.PVP;
  }
  const hasInviteInUrl = computed(() => {
    return !!(route.query.team && route.query.code);
  });
  const currentMode = computed(getCurrentGameMode);
  const inviteMode = computed(() =>
    isGameMode(route.query.teamMode) ? route.query.teamMode : undefined
  );
  const joinedMode = computed(() => {
    const queryTeam = route.query.team;
    const inviteTeamId = Array.isArray(queryTeam) ? queryTeam[0] : queryTeam;
    if (!inviteTeamId) return undefined;
    return GAME_MODE_VALUES.find((mode) => {
      const currentTeamId = getTeamIdFromState(systemStore.$state, mode);
      return currentTeamId !== null && String(currentTeamId) === String(inviteTeamId);
    });
  });
  const declined = ref(false);
  const accepting = ref(false);
  let inviteActive = true;
  onBeforeUnmount(() => {
    inviteActive = false;
  });
  const storeJoinedTeam = (teamId: string, joinedMode: unknown) => {
    const gameMode = isGameMode(joinedMode) ? joinedMode : getCurrentGameMode();
    const teamIdColumn = getTeamIdStateKey(gameMode);
    systemStore.$patch((state) => {
      state[teamIdColumn] = teamId;
      if (gameMode === GAME_MODES.PVP) {
        state.team = teamId;
        state.team_id = teamId;
      }
    });
  };
  const completeJoin = (teamId: string, result: JoinTeamResponse) => {
    assertTeamMutationSucceeded(result, () =>
      t('page.team.card.teaminvite.join_error', 'Failed to join team')
    );
    toast.add({
      title: t('page.team.card.teaminvite.join_success', 'Joined team successfully!'),
      color: 'success',
    });
    storeJoinedTeam(teamId, result.team.gameMode);
    declined.value = false;
  };
  const reportJoinFailure = (err: unknown) => {
    const message = teamMutationErrorMessage(err);
    logger.error('[TeamInvite] Error joining team:', err);
    toast.add({
      title: message,
      color: 'error',
    });
  };
  const switchJoinedMode = async (mode: GameMode) => {
    if (await switchMode(mode)) return;
    // Membership already succeeded; a catalog refresh failure must not claim the join failed.
    if (switchModeError.value) {
      toast.add({
        title: t(switchModeError.value, 'Failed to switch game mode, please retry'),
        color: 'error',
      });
    }
  };
  const joinAndMaybeSwitch = async (teamId: string, code: string) => {
    const requestedMode = inviteMode.value;
    const requestedUser = systemStore.$state.user_id;
    const result = await joinTeam(teamId, code);
    if (systemStore.$state.user_id !== requestedUser) return;
    completeJoin(teamId, result);
    // The URL is a display hint, not an authority for membership or mode.
    // For legacy or mismatched links, the joined-mode prompt offers an explicit switch.
    if (!requestedMode) return;
    const canSwitch = [
      inviteActive,
      route.query.team === teamId,
      route.query.code === code,
      inviteMode.value === requestedMode,
      requestedMode === result.team.gameMode,
      requestedMode !== currentMode.value,
    ].every(Boolean);
    if (canSwitch) await switchJoinedMode(requestedMode);
  };
  const acceptInvite = async () => {
    if (accepting.value || dataLoading.value || !hasInviteInUrl.value) return;
    accepting.value = true;
    try {
      if (joinedMode.value) {
        await switchJoinedMode(joinedMode.value);
        return;
      }
      await joinAndMaybeSwitch(String(route.query.team), String(route.query.code));
    } catch (err) {
      reportJoinFailure(err);
    } finally {
      accepting.value = false;
    }
  };
</script>
