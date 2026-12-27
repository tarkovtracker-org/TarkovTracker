<template>
  <UModal
    v-model:open="open"
    :title="t('settings.find_setting')"
    :ui="{ body: 'p-0 sm:p-0' }"
    @after:leave="finishSelection"
  >
    <UButton
      icon="i-mdi-magnify"
      color="neutral"
      variant="outline"
      class="min-h-11 min-w-11 shrink-0 justify-center lg:w-full lg:justify-start"
      :aria-label="t('settings.find_setting')"
    >
      <span class="hidden lg:inline">{{ t('settings.find_setting') }}</span>
    </UButton>
    <template #body>
      <label :for="inputId" class="sr-only">{{ t('settings.find_setting') }}</label>
      <!-- Keep keyboard selection when filtering shrinks the list under the pointer. -->
      <UCommandPalette
        v-model:search-term="query"
        :groups="groups"
        ignore-filter
        :placeholder="t('settings.find_setting')"
        :input="{ id: inputId }"
        :ui="{
          item: 'min-h-11',
          itemLabelBase: 'whitespace-normal',
          itemDescription: 'whitespace-normal',
        }"
        @pointerleave.capture.self.stop
      />
    </template>
  </UModal>
</template>
<script setup lang="ts">
  import { useOptionalAppRaidPosition } from '@/features/maps/composables/useAppRaidPosition';
  const props = defineProps<{
    tabs: { value: string; label: string; icon: string }[];
  }>();
  const emit = defineEmits<{ select: [target: string] }>();
  const { t } = useI18n({ useScope: 'global' });
  const inputId = useId();
  const raid = useOptionalAppRaidPosition();
  const open = ref(false);
  const query = ref('');
  let selected: string | undefined;
  function choose(target: string) {
    selected = target;
    open.value = false;
  }
  // Let the dialog restore focus and release the scroll lock before jumping.
  function finishSelection() {
    if (selected) emit('select', selected);
    selected = undefined;
    query.value = '';
  }
  const details = computed<Record<string, string[]>>(() => ({
    progression: [
      t('settings.faction.title'),
      t('settings.player_level.label'),
      t('common.game_edition'),
      t('settings.display_name.label'),
    ],
    preferences: [
      t('settings.appearance.theme'),
      t('settings.locale'),
      t('settings.general.privacy_mode'),
      t('settings.interface.links.antifandom'),
    ],
    imports: [t('settings.tarkov_dev_import.title')],
    account: [
      t('settings.profile_sharing.title'),
      t('settings.discord_link.title'),
      t('settings.device_data.title'),
      t('settings.account_data.account_deletion_title'),
    ],
    api: [t('page.settings.card.apitokens.title')],
    'backup-restore': [
      t('settings.data_management.export_button'),
      t('settings.data_management.bug_report_title'),
    ],
  }));
  const shortcuts = computed(() => [
    { value: 'skills', label: t('settings.skills.title'), icon: 'i-mdi-brain' },
    {
      value: 'reset-progress',
      label: t('settings.data_management.reset_title'),
      icon: 'i-mdi-restore',
    },
    {
      value: 'task-display',
      label: t('settings.interface.tasks.title'),
      icon: 'i-mdi-checkbox-marked-outline',
      description: [
        t('settings.interface.tasks.availability_section'),
        t('settings.interface.tasks.view_defaults_section'),
        t('common.hideout'),
      ].join(' · '),
    },
    {
      value: 'map-settings',
      label: t('common.maps'),
      icon: 'i-mdi-map',
      description: [
        t('settings.interface.maps.zoom_speed'),
        t('settings.interface.maps.pan_speed'),
        t('settings.interface.maps.colors.title'),
      ].join(' · '),
    },
    { value: 'keybinds', label: t('settings.keybinds.title'), icon: 'i-mdi-keyboard-outline' },
    {
      value: 'eft-logs',
      label: t('settings.data_management.eft_logs_section_title'),
      icon: 'i-mdi-folder-upload-outline',
    },
    ...(raid?.supported.value
      ? [
          {
            value: 'raid-position',
            label: t('maps.raid_position.screenshot_title'),
            icon: 'i-mdi-crosshairs-gps',
          },
        ]
      : []),
  ]);
  const sections = computed(() => [
    {
      id: 'sections',
      items: props.tabs.map((tab) => ({
        label: tab.label,
        icon: tab.icon,
        description: details.value[tab.value]?.join(' · '),
        onSelect: () => choose(tab.value),
      })),
    },
    {
      id: 'shortcuts',
      label: t('settings.jump_to'),
      items: shortcuts.value.map((item) => ({
        ...item,
        onSelect: () => choose(item.value),
      })),
    },
  ]);
  // Match every word against the translated labels before Enter selects an item.
  const groups = computed(() => {
    const words = query.value.toLowerCase().trim().split(/\s+/);
    return sections.value.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const text = [item.label, item.description].join(' ').toLowerCase();
        return words.every((word) => text.includes(word));
      }),
    }));
  });
</script>
