<template>
  <USlideover
    :open="open"
    :title="t('page.profile.customize_title')"
    :description="t('page.profile.customize_subtitle')"
    :ui="{
      overlay: 'fixed inset-0 z-(--z-drawer-backdrop) bg-black/75',
      content: 'z-(--z-drawer) bg-surface-900 border-l border-line divide-y divide-line-subtle',
      body: 'p-4 sm:p-5 space-y-5 overflow-y-auto',
      footer: 'p-4 sm:px-5 flex items-center justify-between gap-2',
    }"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <ProfileCustomizeAppearance
        :model-value="modelValue"
        :earned-achievements="earnedAchievements"
        @patch="emit('update', $event)"
      />
      <ProfileCustomizeIdentity
        :model-value="modelValue"
        :earned-achievements="earnedAchievements"
        @patch="emit('update', $event)"
      />
      <div v-if="isPreviewTestAccount" class="border-line-subtle border-t pt-4">
        <UButton
          block
          color="neutral"
          variant="soft"
          size="sm"
          icon="i-lucide-rotate-ccw"
          @click="emit('resetPreviewProgress')"
        >
          {{ t('page.profile.preview_reset_sample') }}
        </UButton>
      </div>
    </template>
    <template #footer>
      <UButton color="neutral" variant="ghost" @click="emit('reset')">
        {{ t('page.profile.customize_reset') }}
      </UButton>
      <UButton color="primary" @click="emit('update:open', false)">
        {{ t('common.done', 'Done') }}
      </UButton>
    </template>
  </USlideover>
</template>
<script setup lang="ts">
  import ProfileCustomizeAppearance from '@/features/profile/ProfileCustomizeAppearance.vue';
  import ProfileCustomizeIdentity from '@/features/profile/ProfileCustomizeIdentity.vue';
  import type { ProfileCustomization } from '@/features/profile/profileCustomization';
  import type { Achievement } from '@/types/achievement';
  defineProps<{
    open: boolean;
    modelValue: ProfileCustomization;
    earnedAchievements: readonly Achievement[];
    isPreviewTestAccount: boolean;
  }>();
  const emit = defineEmits<{
    'update:open': [value: boolean];
    update: [patch: Partial<ProfileCustomization>];
    reset: [];
    resetPreviewProgress: [];
  }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
