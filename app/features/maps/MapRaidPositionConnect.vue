<template>
  <p class="text-surface-400 text-xs">{{ t('maps.raid_position.privacy') }}</p>
  <div v-if="rememberedFolder" class="space-y-2">
    <p class="text-surface-200 text-xs break-all">
      {{ t('maps.raid_position.remembered_folder', { folder: rememberedFolder }) }}
    </p>
    <div class="flex flex-wrap items-center gap-2">
      <UButton color="neutral" size="xs" variant="soft" :disabled @click="session.forgetFolder()">
        {{ t('maps.raid_position.forget_folder') }}
      </UButton>
      <UButton size="xs" :disabled @click="session.resumeWithPermission()">
        {{
          session.needsPermissionClick.value || session.watcherStatus.value === 'needs_permission'
            ? t('maps.raid_position.allow_read_access')
            : t('maps.raid_position.reconnect')
        }}
      </UButton>
    </div>
  </div>
  <div class="space-y-2">
    <UCheckbox
      v-model="rememberFolder"
      size="sm"
      :label="t('maps.raid_position.remember_folder')"
      :disabled
    />
    <UButton
      size="xs"
      :color="rememberedFolder ? 'neutral' : 'primary'"
      :variant="rememberedFolder ? 'soft' : 'solid'"
      :disabled
      @click="session.start(rememberFolder)"
    >
      {{
        rememberedFolder
          ? t('maps.raid_position.choose_different_folder')
          : t('maps.raid_position.choose_folder')
      }}
    </UButton>
  </div>
</template>
<script setup lang="ts">
  import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
  const { session } = defineProps<{ session: RaidPositionSession }>();
  const { t } = useI18n({ useScope: 'global' });
  const rememberFolder = ref(true);
  const rememberedFolder = computed(() => session.rememberedFolder.value);
  const disabled = computed(
    () => session.status.value === 'connecting' || session.folderStorageBusy.value
  );
</script>
