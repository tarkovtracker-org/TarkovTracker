<template>
  <section
    v-if="isCollapsed"
    class="bg-surface-850 mx-auto flex w-11 flex-col items-center rounded-md"
    :aria-label="t('navigation_drawer.profile')"
  >
    <DrawerProfileSwitcher is-collapsed />
    <DrawerLevelRail />
  </section>
  <section
    v-else
    class="bg-surface-850 mx-3 rounded-md"
    :aria-label="t('navigation_drawer.profile')"
  >
    <DrawerProfileSwitcher :is-collapsed="false" />
    <div class="border-line mx-2.5 border-t" aria-hidden="true" />
    <DrawerLevelEditor />
    <DrawerPrestigeLink
      v-if="prestige.isAvailable.value"
      :icon-link="prestige.iconLink.value"
      :label="prestige.label.value"
      :level="prestige.level.value"
    />
    <DrawerSeasonCountdown />
  </section>
</template>
<script setup lang="ts">
  import DrawerLevelEditor from '@/features/drawer/DrawerLevelEditor.vue';
  import DrawerLevelRail from '@/features/drawer/DrawerLevelRail.vue';
  import DrawerPrestigeLink from '@/features/drawer/DrawerPrestigeLink.vue';
  import DrawerProfileSwitcher from '@/features/drawer/DrawerProfileSwitcher.vue';
  import DrawerSeasonCountdown from '@/features/drawer/DrawerSeasonCountdown.vue';
  import { useDrawerPrestige } from '@/features/drawer/useDrawerPrestige';
  /** Sidebar profile card: game mode, faction, level, prestige outside Seasonal, season end. */
  defineProps<{ isCollapsed: boolean }>();
  const { t } = useI18n({ useScope: 'global' });
  const prestige = useDrawerPrestige();
</script>
