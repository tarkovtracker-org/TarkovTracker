<template>
  <GenericCard
    icon="mdi-gamepad-variant"
    :title="$t('common.game_settings')"
    title-classes="text-lg font-semibold"
  >
    <template #content>
      <div class="@container px-4">
        <section aria-labelledby="settings-active-mode" class="space-y-3 py-4">
          <h3
            id="settings-active-mode"
            class="text-surface-200 flex flex-wrap items-baseline gap-x-2 text-sm font-semibold"
          >
            {{ $t('settings.active_mode') }}
            <span class="text-surface-400 text-xs font-normal">
              {{ $t(getGameModeLabel(currentGameMode)) }}
            </span>
          </h3>
          <div class="grid grid-cols-1 items-start gap-4 @min-[30rem]:grid-cols-2">
            <div class="space-y-2">
              <p class="text-surface-200 text-sm font-medium">
                {{ $t('settings.faction.title', 'Faction') }}
              </p>
              <FactionPicker v-model="faction" :disabled="dataLoading" class="max-w-50" />
            </div>
            <PlayerLevelField />
          </div>
        </section>
        <section class="border-line-subtle space-y-2 border-t py-4">
          <div class="flex items-center gap-2">
            <label
              :for="gameEditionInputId"
              class="text-surface-200 block cursor-pointer text-sm font-semibold"
            >
              {{ $t('common.game_edition') }}
            </label>
            <UTooltip
              :text="
                $t(
                  'settings.display_name.game_edition_hint',
                  'Select the game edition you own so tracking matches your available content.'
                )
              "
            >
              <UIcon name="i-mdi-information" class="text-surface-400 h-4 w-4" />
            </UTooltip>
          </div>
          <p
            v-if="!gameEditionOptions.length"
            role="status"
            class="text-surface-400 flex min-h-9 items-center text-sm"
          >
            {{
              metadataStore.loading || metadataStore.editionsLoading
                ? $t('app_bar.loading')
                : $t('settings.display_name.editions_unavailable')
            }}
          </p>
          <SelectMenuFixed
            v-else
            :id="gameEditionInputId"
            v-model="selectedGameEdition"
            :items="gameEditionOptions"
            value-key="value"
            class="min-h-9 w-full max-w-sm"
          >
            <template #leading>
              <UIcon name="i-mdi-gift-open" class="text-surface-300 h-4 w-4" />
            </template>
          </SelectMenuFixed>
        </section>
        <section class="border-line-subtle space-y-3 border-t py-4">
          <div>
            <p class="text-surface-200 text-sm font-semibold">
              {{ $t('settings.display_name.label') }}
            </p>
            <p class="text-surface-400 mt-1 text-xs">
              {{ $t('settings.display_name.explanation', { max: DISPLAY_NAME_MAX_LENGTH }) }}
            </p>
          </div>
          <div class="grid gap-4 @min-[42rem]:grid-cols-2">
            <form
              v-for="mode in TRACKING_GAME_MODES"
              :key="mode"
              class="min-w-0"
              @submit.prevent="saveDisplayName(mode)"
            >
              <div class="space-y-1.5">
                <div class="flex items-center gap-2">
                  <label
                    :id="`display-name-mode-${mode}`"
                    :for="getDisplayNameInputId(mode)"
                    class="text-surface-200 text-sm font-medium"
                  >
                    {{ getModeLabel(mode) }}
                  </label>
                  <UBadge
                    v-if="currentGameMode === mode"
                    :color="getModeColor(mode)"
                    variant="soft"
                    size="xs"
                  >
                    {{ $t('settings.display_name.active_mode', 'Active') }}
                  </UBadge>
                </div>
                <UFormField
                  :name="`${mode}-display-name`"
                  :error="getInlineDisplayNameError(mode)"
                  class="space-y-0"
                >
                  <div class="flex flex-wrap items-center gap-2">
                    <UInput
                      :id="getDisplayNameInputId(mode)"
                      v-model="localDisplayNames[mode]"
                      :maxlength="DISPLAY_NAME_MAX_LENGTH"
                      :placeholder="getDisplayNamePlaceholder(mode)"
                      :name="`${mode}-display-name`"
                      class="min-w-0 grow basis-32"
                    />
                    <UButton
                      :id="`save-display-name-${mode}`"
                      type="submit"
                      icon="i-mdi-check"
                      :color="getModeColor(mode)"
                      variant="soft"
                      size="sm"
                      :disabled="!hasDisplayNameChanges(mode)"
                      :aria-labelledby="`save-display-name-${mode} display-name-mode-${mode}`"
                    >
                      {{ $t('settings.display_name.save') }}
                    </UButton>
                  </div>
                </UFormField>
              </div>
            </form>
          </div>
        </section>
      </div>
    </template>
  </GenericCard>
</template>
<script setup lang="ts">
  import FactionPicker from '@/components/FactionPicker.vue';
  import GenericCard from '@/components/ui/GenericCard.vue';
  import { useCurrentFaction } from '@/composables/useCurrentFaction';
  import { useGameModeSwitch } from '@/composables/useGameModeSwitch';
  import PlayerLevelField from '@/features/settings/PlayerLevelField.vue';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { useTarkovStore } from '@/stores/useTarkov';
  import {
    GAME_MODE_UI,
    GAME_MODES,
    LIMITS,
    TRACKING_GAME_MODES,
    getGameModeLabel,
    type GameMode,
  } from '@/utils/constants';
  import { getDefaultDisplayName, sanitizeDisplayName } from '@/utils/displayName';
  import { logger } from '@/utils/logger';
  const { t } = useI18n({ useScope: 'global' });
  const { $supabase } = useNuxtApp();
  const { trackDisplayNameSaved, trackSettingChanged } = useProductAnalytics();
  const metadataStore = useMetadataStore();
  const toast = useToast();
  const tarkovStore = useTarkovStore();
  const DISPLAY_NAME_MAX_LENGTH = LIMITS.DISPLAY_NAME_MAX_LENGTH;
  const gameEditionInputId = 'settings-game-edition-input';
  const currentGameMode = computed(() => tarkovStore.getCurrentGameMode() || GAME_MODES.PVP);
  const faction = useCurrentFaction();
  const { dataLoading } = useGameModeSwitch();
  const localDisplayNames = reactive<Record<GameMode, string>>({
    [GAME_MODES.PVP]: '',
    [GAME_MODES.PVE]: '',
    [GAME_MODES.SEASONAL]: '',
  });
  const getDisplayNameInputId = (mode: GameMode) => `settings-display-name-input-${mode}`;
  const getModeLabel = (mode: GameMode) => {
    if (mode === GAME_MODES.PVE) return t('common.pve');
    if (mode === GAME_MODES.SEASONAL) return t('common.seasonal_pvp');
    return t('common.pvp');
  };
  const getModeColor = (mode: GameMode) => GAME_MODE_UI[mode].color;
  /** Shows signed-in players the generated name others see until they choose one. */
  const getDisplayNamePlaceholder = (mode: GameMode) => {
    const { id } = $supabase.user;
    return id ? getDefaultDisplayName(mode, id) : t('settings.display_name.placeholder');
  };
  const getStoredDisplayName = (mode: GameMode) => tarkovStore.getModeDisplayName(mode) || '';
  const getDisplayNameValidationError = (mode: GameMode) => {
    const trimmed = localDisplayNames[mode].trim();
    if (!trimmed.length) {
      return t('settings.display_name.empty_error');
    }
    if (trimmed.length > DISPLAY_NAME_MAX_LENGTH) {
      return t('settings.display_name.max_error', { max: DISPLAY_NAME_MAX_LENGTH });
    }
    if (!sanitizeDisplayName(trimmed)) {
      return t('settings.display_name.characters_error');
    }
    return undefined;
  };
  const getInlineDisplayNameError = (mode: GameMode) => {
    if (!localDisplayNames[mode].length) {
      return undefined;
    }
    return getDisplayNameValidationError(mode);
  };
  const hasDisplayNameChanges = (mode: GameMode) => {
    const trimmed = localDisplayNames[mode].trim();
    return trimmed !== getStoredDisplayName(mode) && trimmed.length > 0;
  };
  const saveDisplayName = (mode: GameMode) => {
    const validationError = getDisplayNameValidationError(mode);
    if (validationError) {
      toast.add({
        title: t('common.validation_error'),
        description: validationError,
        color: 'error',
      });
      return;
    }
    const trimmedDisplayName = localDisplayNames[mode].trim();
    try {
      tarkovStore.setModeDisplayName(mode, trimmedDisplayName);
      localDisplayNames[mode] = trimmedDisplayName;
      trackDisplayNameSaved({
        gameMode: mode,
        length: trimmedDisplayName.length,
      });
      toast.add({
        title: t('settings.display_name.saved_title'),
        description: t('settings.display_name.saved_description', {
          mode: getModeLabel(mode),
        }),
        color: 'success',
      });
    } catch (error) {
      logger.error('[Settings] Error saving display name:', error);
      toast.add({
        title: t('settings.display_name.save_failed_title'),
        description: t('settings.display_name.save_failed_description'),
        color: 'error',
      });
    }
  };
  for (const mode of TRACKING_GAME_MODES) {
    watch(
      () => tarkovStore.getModeDisplayName(mode),
      (newName) => {
        localDisplayNames[mode] = newName || '';
      },
      { immediate: true }
    );
  }
  const gameEditionOptions = computed(() =>
    metadataStore.editions.map((edition) => ({
      label: edition.title,
      value: edition.value,
    }))
  );
  const selectedGameEdition = computed({
    get(): number {
      return tarkovStore.getGameEdition() || 1;
    },
    set(newValue: number) {
      if (tarkovStore.getGameEdition() === newValue) {
        return;
      }
      tarkovStore.setGameEdition(newValue || 1);
      trackSettingChanged({
        area: 'profile',
        name: 'game_edition',
        value: newValue || 1,
      });
    },
  });
</script>
