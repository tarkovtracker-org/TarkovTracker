<template>
  <TarkovDevLinkedRefresh
    v-if="isLinked"
    :tarkov-uid="tarkovUid"
    :selected-modes="refetchModes"
    :mode-options="refetchModeOptions"
    :mode-supported="refetchModeSupported"
    :profile-url="linkedProfileUrl"
    :ready-to-fetch="linkedReadyToFetch"
    :any-import-active="anyImportActive"
    :fetch-disabled="refetchDisabled"
    :loading="loading"
    :cooldown-minutes="refetchCooldownMinutes"
    @toggle-mode="emit('toggleRefetchMode', $event)"
    @select-all="emit('selectAllRefetchModes')"
    @begin-refresh="emit('beginRefresh')"
    @cancel-refresh="emit('cancelRefresh')"
    @refetch="emit('refetch')"
    @unlink="emit('unlink')"
  />
  <div v-else class="space-y-3">
    <TarkovDevLookupHelper
      :initial-mode="initialMode"
      :disabled="anyImportActive"
      @opened-lookup="emit('openedLookup')"
    />
    <TarkovDevUrlForm
      ref="urlFormRef"
      :profile-url="profileUrl"
      :selected-modes="urlModes"
      :any-import-active="anyImportActive"
      :submit-disabled="urlSubmitDisabled"
      :loading="loading"
      @update:profile-url="emit('update:profileUrl', $event)"
      @toggle-mode="emit('toggleUrlMode', $event)"
      @select-all="emit('selectAllUrlModes')"
      @submit="emit('submit')"
    />
  </div>
</template>
<script setup lang="ts">
  import TarkovDevLinkedRefresh from '@/features/settings/TarkovDevLinkedRefresh.vue';
  import TarkovDevLookupHelper from '@/features/settings/TarkovDevLookupHelper.vue';
  import TarkovDevUrlForm from '@/features/settings/TarkovDevUrlForm.vue';
  import type { GameMode } from '@/utils/constants';
  type RefetchMode = GameMode | 'arena';
  type RefetchModeOption = {
    value: RefetchMode;
    label: string;
    disabled: boolean;
    color: 'info' | 'neutral';
  };
  defineProps<{
    isLinked: boolean;
    tarkovUid: number | null;
    refetchModes: readonly GameMode[];
    refetchModeOptions: readonly RefetchModeOption[];
    refetchModeSupported: boolean;
    linkedProfileUrl?: string;
    linkedReadyToFetch: boolean;
    refetchDisabled: boolean;
    refetchCooldownMinutes: number;
    initialMode: GameMode;
    profileUrl: string;
    urlModes: readonly GameMode[];
    urlSubmitDisabled: boolean;
    anyImportActive: boolean;
    loading: boolean;
  }>();
  const emit = defineEmits<{
    'update:profileUrl': [value: string];
    toggleRefetchMode: [mode: RefetchMode];
    selectAllRefetchModes: [];
    beginRefresh: [];
    cancelRefresh: [];
    refetch: [];
    unlink: [];
    openedLookup: [];
    toggleUrlMode: [mode: GameMode];
    selectAllUrlModes: [];
    submit: [];
  }>();
  const urlFormRef = ref<{ focusInput?: () => void } | null>(null);
  /** Lets the card focus the URL input after the lookup helper opens tarkov.dev. */
  defineExpose({
    focusInput: () => urlFormRef.value?.focusInput?.(),
  });
</script>
