<script setup lang="ts">
  defineProps<{
    deleteError: string;
    isDeleting: boolean;
    deletionDisabled: boolean;
    deletionAction: () => Promise<void>;
  }>();
  const open = defineModel<boolean>('open', { required: true });
  const confirmationText = defineModel<string>('confirmationText', { required: true });
  const confirmationError = defineModel<boolean>('confirmationError', { required: true });
  const confirmationInputColor = computed(() => (confirmationError.value ? 'error' : 'neutral'));
</script>
<template>
  <UModal v-model:open="open" :dismissible="false" :close="false">
    <template #title>
      <div class="text-error-500 light:text-error-800 flex items-center text-xl font-medium">
        <UIcon name="i-mdi-alert-circle" class="text-error-500 light:text-error-800 mr-2 h-6 w-6" />
        {{ $t('settings.account_data.confirm_delete_title') }}
      </div>
    </template>
    <template #description>
      <span class="sr-only">
        {{ $t('settings.account_data.confirm_delete_sr_only') }}
      </span>
    </template>
    <template #body>
      <div class="space-y-4">
        <UAlert
          color="error"
          variant="solid"
          :title="$t('settings.account_data.irreversible_title')"
          :description="$t('settings.account_data.irreversible_description')"
        />
        <UAlert
          icon="i-mdi-alert-circle"
          color="error"
          variant="soft"
          :title="$t('settings.account_data.what_deleted_title')"
        >
          <template #description>
            <ul class="ml-4 list-disc text-sm">
              <li>
                {{ $t('settings.account_data.delete_item_progress') }}
              </li>
              <li>
                {{ $t('settings.account_data.delete_item_teams') }}
              </li>
              <li>
                {{ $t('settings.account_data.delete_item_tokens') }}
              </li>
              <li>
                {{ $t('settings.account_data.delete_item_personal') }}
              </li>
            </ul>
            <div class="mt-2 text-sm font-bold">
              {{ $t('settings.account_data.not_affect_tarkov') }}
            </div>
          </template>
        </UAlert>
        <UAlert
          icon="i-mdi-account-group"
          color="warning"
          variant="soft"
          :title="$t('settings.account_data.team_transfer_title')"
        >
          <template #description>
            <div class="text-sm">
              {{ $t('settings.account_data.team_transfer_description') }}
            </div>
          </template>
        </UAlert>
        <div>
          <div class="mb-2 text-base font-medium">
            {{ $t('settings.account_data.security_confirmation_title') }}
          </div>
          <div class="text-surface-400 mb-3 text-sm">
            {{ $t('settings.account_data.security_confirmation_description') }}
          </div>
        </div>
        <div>
          <div class="mb-2 text-base font-medium">
            {{
              $t('settings.account_data.confirm_phrase_label', {
                phrase: $t('settings.account_data.confirm_phrase_value'),
              })
            }}
          </div>
          <UInput
            v-model="confirmationText"
            :placeholder="$t('settings.account_data.confirm_phrase_value')"
            :color="confirmationInputColor"
            @input="confirmationError = false"
          />
          <div v-if="confirmationError" class="text-error-500 light:text-error-800 mt-1 text-xs">
            {{
              $t('settings.account_data.confirm_phrase_error', {
                phrase: $t('settings.account_data.confirm_phrase_value'),
              })
            }}
          </div>
        </div>
        <UAlert v-if="deleteError" color="error" variant="soft" :title="deleteError" />
        <UButton to="/login?redirect=%2Fsettings%23account" color="primary" :disabled="isDeleting">
          {{ $t('settings.account_data.sign_in_again') }}
        </UButton>
      </div>
    </template>
    <template #footer="{ close }">
      <div class="flex justify-end">
        <UButton variant="ghost" color="neutral" :disabled="isDeleting" @click="close">
          {{ $t('common.cancel') }}
        </UButton>
        <UButton
          color="error"
          variant="solid"
          :loading="isDeleting"
          :disabled="deletionDisabled"
          class="ml-3"
          @click="deletionAction"
        >
          {{ $t('settings.account_data.delete_forever') }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
