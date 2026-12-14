<template>
  <div class="space-y-5">
    <div class="grid gap-3 sm:grid-cols-2" :class="{ 'lg:grid-cols-3': seasonalTrackingOpen }">
      <UButton
        icon="i-mdi-shield-sword"
        block
        :ui="{
          base: 'bg-pvp-900 light:bg-pvp-50 hover:bg-pvp-800 light:hover:bg-pvp-100 active:bg-pvp-700 light:active:bg-pvp-100 text-pvp-200 focus-visible:ring focus-visible:ring-pvp-500 light:focus-visible:ring-pvp-700',
        }"
        @click="showResetPvPDialog = true"
      >
        {{ $t('common.reset_pvp_data') }}
      </UButton>
      <UButton
        v-if="seasonalTrackingOpen"
        icon="i-mdi-calendar-star"
        color="warning"
        variant="soft"
        block
        @click="showResetSeasonalDialog = true"
      >
        {{ $t('common.reset_seasonal_data', 'Reset Seasonal PvP Data') }}
      </UButton>
      <UButton
        icon="i-mdi-account-group"
        block
        :ui="{
          base: 'bg-pve-900 light:bg-pve-50 hover:bg-pve-800 light:hover:bg-pve-100 active:bg-pve-700 light:active:bg-pve-100 text-pve-200 focus-visible:ring focus-visible:ring-pve-500 light:focus-visible:ring-pve-700',
        }"
        @click="showResetPvEDialog = true"
      >
        {{ $t('common.reset_pve_data') }}
      </UButton>
    </div>
    <div class="border-error-500/25 bg-error-950/15 space-y-3 rounded-lg border p-4">
      <div class="flex items-start gap-2">
        <UIcon name="i-mdi-alert-octagon" class="text-error-400 mt-0.5 h-4 w-4 shrink-0" />
        <div class="space-y-0.5">
          <p class="text-error-300 text-sm font-semibold">
            {{ $t('settings.data_management.danger_zone_title', 'Danger Zone') }}
          </p>
          <p class="text-surface-400 text-xs">
            {{
              $t(
                seasonalTrackingOpen
                  ? 'settings.data_management.danger_zone_hint'
                  : 'settings.data_management.reset_permanent_warning'
              )
            }}
          </p>
        </div>
      </div>
      <UButton
        color="error"
        variant="soft"
        icon="i-mdi-delete-sweep"
        block
        @click="showResetAllDialog = true"
      >
        {{ $t(combinedResetLabel) }}
      </UButton>
    </div>
  </div>
  <ResetProgressDialog
    v-model:open="showResetPvPDialog"
    color="pvp"
    :title="$t('common.reset_pvp_data')"
    :confirmation="$t('settings.data_management.reset_pvp_confirmation')"
    :warning="$t('settings.data_management.reset_pvp_warning')"
    :loading="resetting"
    @confirm="resetPvPData"
  />
  <ResetProgressDialog
    v-if="seasonalTrackingOpen"
    v-model:open="showResetSeasonalDialog"
    color="warning"
    :title="$t('common.reset_seasonal_data', 'Reset Seasonal PvP Data')"
    :confirmation="
      $t(
        'settings.data_management.reset_seasonal_confirmation',
        'Are you sure you want to reset your Seasonal PvP progress?'
      )
    "
    :warning="
      $t(
        'settings.data_management.reset_seasonal_warning',
        'This will permanently delete all your Seasonal PvP progress for the active season. Your persistent PvP and PvE data will not be affected.'
      )
    "
    :loading="resetting"
    @confirm="resetSeasonalData"
  />
  <ResetProgressDialog
    v-model:open="showResetPvEDialog"
    color="pve"
    :title="$t('common.reset_pve_data')"
    :confirmation="$t('settings.data_management.reset_pve_confirmation')"
    :warning="$t('settings.data_management.reset_pve_warning')"
    :loading="resetting"
    @confirm="resetPvEData"
  />
  <ResetProgressDialog
    v-model:open="showResetAllDialog"
    color="error"
    :title="$t(combinedResetLabel)"
    :confirmation="
      $t(
        seasonalTrackingOpen
          ? 'settings.data_management.reset_all_confirmation'
          : 'settings.data_management.reset_permanent_confirmation'
      )
    "
    :warning="
      $t(
        seasonalTrackingOpen
          ? 'settings.data_management.reset_all_warning'
          : 'settings.data_management.reset_permanent_warning'
      )
    "
    :loading="resetting"
    @confirm="resetAllData"
    :disabled="resetAllConfirmText !== $t('settings.danger_zone.confirm_word')"
  >
    <div class="space-y-2">
      <p class="text-surface-100 text-sm font-medium">
        <i18n-t keypath="settings.danger_zone.confirm_instruction" tag="span">
          <template #word>
            <strong class="text-error-300">
              {{ $t('settings.danger_zone.confirm_word') }}
            </strong>
          </template>
        </i18n-t>
      </p>
      <UInput
        v-model="resetAllConfirmText"
        :placeholder="$t('settings.danger_zone.confirm_word')"
        class="font-mono"
      />
    </div>
  </ResetProgressDialog>
</template>
<script setup lang="ts">
  import ResetProgressDialog from '@/features/settings/ResetProgressDialog.vue';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { GAME_MODES, TRACKING_GAME_MODES } from '@/utils/constants';
  import { logger } from '@/utils/logger';
  interface ResetConfig {
    resetFn: () => Promise<void>;
    successTitle: string;
    successDescription: string;
    errorLogContext: string;
    errorDescription: string;
    dialogRef: Ref<boolean>;
  }
  const { t } = useI18n({ useScope: 'global' });
  const toast = useToast();
  const tarkovStore = useTarkovStore();
  const seasonalTrackingOpen = TRACKING_GAME_MODES.includes(GAME_MODES.SEASONAL);
  const combinedResetLabel = seasonalTrackingOpen
    ? 'common.reset_all_data'
    : 'settings.data_management.reset_permanent_data';
  const resetting = ref(false);
  const showResetPvPDialog = ref(false);
  const showResetPvEDialog = ref(false);
  const showResetSeasonalDialog = ref(false);
  const showResetAllDialog = ref(false);
  const resetAllConfirmText = ref('');
  watch(showResetAllDialog, (isOpen) => {
    if (!isOpen) {
      resetAllConfirmText.value = '';
    }
  });
  const createResetHandler = (config: ResetConfig) => async () => {
    resetting.value = true;
    try {
      await config.resetFn();
      toast.add({
        title: config.successTitle,
        description: config.successDescription,
        color: 'success',
      });
      config.dialogRef.value = false;
    } catch (error) {
      logger.error(`[DataManagement] Error resetting ${config.errorLogContext}:`, error);
      toast.add({
        title: t('common.reset_failed'),
        description: config.errorDescription,
        color: 'error',
      });
    } finally {
      resetting.value = false;
    }
  };
  const resetPvPData = createResetHandler({
    resetFn: () => tarkovStore.resetPvPData(),
    successTitle: t('settings.reset_pvp.success_title'),
    successDescription: t('settings.reset_pvp.success_description'),
    errorLogContext: 'PvP data',
    errorDescription: t('settings.reset_pvp.error_description'),
    dialogRef: showResetPvPDialog,
  });
  const resetPvEData = createResetHandler({
    resetFn: () => tarkovStore.resetPvEData(),
    successTitle: t('settings.reset_pve.success_title'),
    successDescription: t('settings.reset_pve.success_description'),
    errorLogContext: 'PvE data',
    errorDescription: t('settings.reset_pve.error_description'),
    dialogRef: showResetPvEDialog,
  });
  const resetSeasonalData = createResetHandler({
    resetFn: () => tarkovStore.resetSeasonalData(),
    successTitle: t('settings.reset_seasonal.success_title', 'Seasonal PvP Data Reset'),
    successDescription: t(
      'settings.reset_seasonal.success_description',
      'Your active-season progress has been reset successfully.'
    ),
    errorLogContext: 'Seasonal PvP data',
    errorDescription: t(
      'settings.reset_seasonal.error_description',
      'Failed to reset Seasonal PvP data. Please try again.'
    ),
    dialogRef: showResetSeasonalDialog,
  });
  const resetAllData = createResetHandler({
    resetFn: () => tarkovStore.resetAllData(),
    successTitle: t(
      seasonalTrackingOpen
        ? 'settings.reset_all.success_title'
        : 'settings.reset_all.permanent_success_title'
    ),
    successDescription: t(
      seasonalTrackingOpen
        ? 'settings.reset_all.success_description'
        : 'settings.reset_all.permanent_success_description'
    ),
    errorLogContext: 'all data',
    errorDescription: t('settings.reset_all.error_description'),
    dialogRef: showResetAllDialog,
  });
</script>
