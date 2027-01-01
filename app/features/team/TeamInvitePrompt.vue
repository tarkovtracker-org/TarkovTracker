<template>
  <UCard class="mb-4">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div class="flex min-w-0 items-start gap-3">
        <UIcon name="i-mdi-handshake" class="text-primary mt-1 size-6 shrink-0" />
        <div class="min-w-0 space-y-2">
          <h2 class="text-highlighted font-semibold">
            {{ title }}
          </h2>
          <div v-if="mode" class="flex flex-wrap items-center gap-2">
            <UBadge :color="GAME_MODE_UI[currentMode].color" variant="subtle">
              {{
                t(
                  'page.team.card.teaminvite.tracking_mode',
                  { mode: currentLabel },
                  'Tracking: {mode}'
                )
              }}
            </UBadge>
            <UIcon v-if="differentMode" name="i-mdi-arrow-right" class="text-muted size-4" />
            <UBadge v-if="differentMode" :color="GAME_MODE_UI[mode].color" variant="subtle">
              {{ t('page.team.card.teaminvite.team_mode', { mode: modeLabel }, 'Team: {mode}') }}
            </UBadge>
          </div>
          <p v-if="differentMode" class="text-muted text-sm">
            {{
              t(
                'page.team.card.teaminvite.switch_description',
                { mode: modeLabel },
                'Switch to {mode} to track alongside your teammates. Your existing progress stays in its own mode.'
              )
            }}
          </p>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <UButton color="neutral" variant="outline" :disabled="busy" @click="emit('decline')">
          {{
            joined
              ? t('page.team.card.teaminvite.stay_mode', { mode: currentLabel }, 'Stay in {mode}')
              : t('page.team.card.teaminvite.decline', 'Decline')
          }}
        </UButton>
        <UButton color="primary" :loading="busy" :disabled="busy" @click="emit('accept')">
          {{ action }}
        </UButton>
      </div>
    </div>
  </UCard>
</template>
<script setup lang="ts">
  import { GAME_MODE_UI, getGameModeLabel, type GameMode } from '@/utils/constants';
  const props = defineProps<{
    currentMode: GameMode;
    mode?: GameMode;
    joined?: boolean;
    busy?: boolean;
  }>();
  const emit = defineEmits<{ accept: []; decline: [] }>();
  const { t } = useI18n({ useScope: 'global' });
  const currentLabel = computed(() => t(getGameModeLabel(props.currentMode)));
  const modeLabel = computed(() => (props.mode ? t(getGameModeLabel(props.mode)) : ''));
  const differentMode = computed(() => Boolean(props.mode && props.mode !== props.currentMode));
  const title = computed(() => {
    if (props.joined)
      return t(
        'page.team.card.teaminvite.joined_mode',
        { mode: modeLabel.value },
        "You're a member of a {mode} team"
      );
    return props.mode
      ? t('page.team.card.teaminvite.invited_mode', { mode: modeLabel.value }, 'Join a {mode} team')
      : t(
          'page.team.card.teaminvite.description',
          'You have received an invite to a TarkovTracker team'
        );
  });
  const action = computed(() => {
    if (props.joined)
      return t(
        'page.team.card.teaminvite.switch_mode',
        { mode: modeLabel.value },
        'Switch to {mode}'
      );
    if (differentMode.value)
      return t(
        'page.team.card.teaminvite.switch_and_join',
        { mode: modeLabel.value },
        'Switch to {mode} and join'
      );
    return props.mode
      ? t('page.team.card.teaminvite.join_mode', { mode: modeLabel.value }, 'Join the {mode} team')
      : t('common.accept', 'Accept');
  });
</script>
