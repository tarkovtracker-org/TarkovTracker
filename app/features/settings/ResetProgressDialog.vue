<template>
  <UModal v-model:open="open" :close="false">
    <template #title>
      <span class="flex items-center gap-2 text-lg font-semibold">
        <UIcon
          :name="color === 'error' ? 'i-mdi-alert-octagon' : 'i-mdi-alert'"
          class="h-5 w-5"
          :class="iconColors[color]"
        />
        {{ title }}
      </span>
    </template>
    <template #body>
      <div :class="$slots.default ? 'space-y-4' : 'space-y-3'">
        <UAlert icon="i-mdi-alert" :color="color" variant="subtle" :title="confirmation" />
        <p class="text-surface-200 text-sm">{{ warning }}</p>
        <slot />
      </div>
    </template>
    <template #footer="{ close }">
      <div class="flex w-full items-center gap-3">
        <UButton
          color="neutral"
          variant="soft"
          class="min-w-26 justify-center text-center"
          @click="close"
        >
          {{ $t('common.cancel') }}
        </UButton>
        <UButton
          color="error"
          variant="solid"
          class="ml-auto min-w-30 justify-center text-center"
          :loading="loading"
          :disabled="disabled"
          @click="$emit('confirm')"
        >
          {{ $t('settings.data_management.reset_confirm') }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
<script setup lang="ts">
  const iconColors = {
    pvp: 'text-pvp-400',
    pve: 'text-pve-400',
    warning: 'text-warning-400',
    error: 'text-error-400',
  };
  defineProps<{
    color: keyof typeof iconColors;
    title: string;
    confirmation: string;
    warning: string;
    loading: boolean;
    disabled?: boolean;
  }>();
  defineEmits<{ confirm: [] }>();
  const open = defineModel<boolean>('open', { required: true });
</script>
