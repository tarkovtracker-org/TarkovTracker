<template>
  <div class="space-y-2">
    <p class="text-surface-300 text-xs">{{ t('maps.raid_position.privacy') }}</p>
    <template v-if="rememberedFolder">
      <UButton
        size="xs"
        icon="i-mdi-play"
        block
        :disabled
        data-testid="map-raid-position-start"
        @click="session.resumeWithPermission()"
      >
        {{
          needsPermission
            ? t('maps.raid_position.allow_read_access')
            : t('maps.raid_position.start_watching')
        }}
      </UButton>
      <p class="text-surface-400 text-xs break-all">
        {{ t('maps.raid_position.remembered_folder', { folder: rememberedFolder }) }}
      </p>
      <div class="flex flex-wrap items-center gap-2">
        <UButton
          color="neutral"
          size="xs"
          variant="ghost"
          :disabled
          @click="session.forgetFolder()"
        >
          {{ t('maps.raid_position.forget_folder') }}
        </UButton>
        <UButton color="neutral" size="xs" variant="ghost" :disabled @click="session.start(true)">
          {{ t('maps.raid_position.choose_different_folder') }}
        </UButton>
      </div>
    </template>
    <template v-else>
      <p class="text-surface-300 text-xs">{{ t('maps.raid_position.folder_setup') }}</p>
      <UCheckbox
        v-model="rememberFolder"
        size="sm"
        :label="t('maps.raid_position.remember_folder')"
        :disabled
      />
      <UButton
        size="xs"
        icon="i-mdi-folder-open-outline"
        block
        :disabled
        data-testid="map-raid-position-choose"
        @click="session.start(rememberFolder)"
      >
        {{ t('maps.raid_position.choose_folder') }}
      </UButton>
    </template>
  </div>
</template>
<script setup lang="ts">
  import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
  /** Folder access for screenshot position. The privacy note stays above every start button. */
  const { session } = defineProps<{ session: RaidPositionSession }>();
  const { t } = useI18n({ useScope: 'global' });
  const rememberFolder = ref(true);
  const rememberedFolder = computed(() => session.rememberedFolder.value);
  const needsPermission = computed(
    () => session.needsPermissionClick.value || session.watcherStatus.value === 'needs_permission'
  );
  const disabled = computed(
    () => session.status.value === 'connecting' || session.folderStorageBusy.value
  );
</script>
