<template>
  <UAlert
    v-if="multiple"
    icon="i-mdi-account-multiple"
    color="warning"
    variant="soft"
    :title="$t('settings.log_import.multiple_accounts_title')"
    :description="$t('settings.log_import.multiple_accounts_description')"
  />
  <div v-if="items.length > 1" class="space-y-1">
    <div class="flex items-center gap-1">
      <span class="text-surface-200 text-sm font-semibold" aria-hidden="true">
        {{ $t('settings.log_import.account_filter_label') }}
      </span>
      <UTooltip :text="$t('settings.log_import.account_filter_tooltip')">
        <UIcon name="i-mdi-information" class="text-surface-500 h-3.5 w-3.5" />
      </UTooltip>
    </div>
    <URadioGroup
      :model-value="selectedOption"
      :items="options"
      :legend="$t('settings.log_import.account_filter_label')"
      :ui="{ legend: 'sr-only' }"
      value-key="value"
      :disabled="disabled"
      @update:model-value="selectOption"
    />
  </div>
  <div
    v-if="selectedLabel"
    class="bg-surface-900/80 border-line flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs"
  >
    <div class="flex min-w-0 items-center gap-1.5">
      <span class="text-surface-400">
        {{ $t('settings.log_import.account_detected_label') }}
      </span>
      <span class="text-surface-100 truncate font-semibold">
        {{ selectedLabel }}
      </span>
    </div>
    <form
      v-if="editingAccountAlias"
      class="flex items-center gap-1.5"
      @submit.prevent="emit('saveAlias')"
    >
      <UInput
        v-model="accountAliasDraft"
        size="xs"
        maxlength="40"
        :placeholder="$t('settings.log_import.account_alias_placeholder')"
        :disabled="disabled"
      />
      <UButton
        type="button"
        size="xs"
        color="neutral"
        variant="ghost"
        @click="editingAccountAlias = false"
      >
        {{ $t('common.cancel') }}
      </UButton>
      <UButton type="submit" size="xs" color="primary" :disabled="disabled">
        {{ $t('settings.log_import.account_alias_save') }}
      </UButton>
    </form>
    <UButton
      v-else
      size="xs"
      color="neutral"
      variant="ghost"
      :disabled="disabled"
      @click="emit('editAlias')"
    >
      {{ $t('settings.log_import.account_alias_edit') }}
    </UButton>
  </div>
</template>
<script setup lang="ts">
  const props = defineProps<{
    multiple: boolean;
    selectedAccount?: string | null;
    items: { value: string; label: string }[];
    disabled: boolean;
    selectedLabel: string | null;
  }>();
  const emit = defineEmits<{ select: [account: string]; saveAlias: []; editAlias: [] }>();
  const editingAccountAlias = defineModel<boolean>('editing', { required: true });
  const accountAliasDraft = defineModel<string>('aliasDraft', { required: true });
  const options = computed(() =>
    props.items.map(({ label }, index) => ({ label, value: String(index) }))
  );
  const selectedOption = computed(() => {
    const index = props.items.findIndex(({ value }) => value === props.selectedAccount);
    return index < 0 ? undefined : String(index);
  });
  function selectOption(value: unknown) {
    if (typeof value !== 'string') return;
    const account = props.items[Number(value)];
    if (account && String(Number(value)) === value) emit('select', account.value);
  }
</script>
