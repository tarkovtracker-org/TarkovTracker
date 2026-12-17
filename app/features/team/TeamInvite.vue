<template>
  <UAlert
    v-if="hasInviteInUrl && !inInviteTeam && !declined"
    color="success"
    variant="solid"
    icon="i-mdi-handshake"
    class="mb-4"
  >
    <template #title>
      <div class="flex w-full flex-row items-center justify-between">
        <div>
          {{ $t('page.team.card.teaminvite.description') }}
        </div>
        <div class="flex gap-2">
          <UButton
            color="neutral"
            variant="outline"
            :disabled="accepting"
            :loading="accepting"
            @click="acceptInvite"
          >
            {{ $t('common.accept') }}
          </UButton>
          <UButton color="neutral" variant="outline" :disabled="accepting" @click="declined = true">
            {{ $t('page.team.card.teaminvite.decline') }}
          </UButton>
        </div>
      </div>
    </template>
  </UAlert>
</template>
<script setup lang="ts">
  import { useEdgeFunctions } from '@/composables/api/useEdgeFunctions';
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
  const inInviteTeam = computed(() => {
    const queryTeam = route.query.team;
    const inviteTeamId = Array.isArray(queryTeam) ? queryTeam[0] : queryTeam;
    if (!inviteTeamId) return false;
    return GAME_MODE_VALUES.some((mode) => {
      const currentTeamId = getTeamIdFromState(systemStore.$state, mode);
      return currentTeamId !== null && String(currentTeamId) === String(inviteTeamId);
    });
  });
  const declined = ref(false);
  const accepting = ref(false);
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
  const acceptInvite = async () => {
    if (!route.query.team || !route.query.code) return;
    accepting.value = true;
    try {
      const teamId = String(route.query.team);
      const code = String(route.query.code);
      completeJoin(teamId, await joinTeam(teamId, code));
    } catch (err) {
      reportJoinFailure(err);
    } finally {
      accepting.value = false;
    }
  };
</script>
