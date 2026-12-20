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
      <section v-if="publicationEnabled" class="border-line-subtle space-y-3 border-t pt-4">
        <h3 class="text-surface-100 text-sm font-semibold">
          {{ t('page.profile.publish_appearance_title', 'Public profile appearance') }}
        </h3>
        <p class="text-surface-400 text-xs">
          {{
            t(
              'page.profile.publish_appearance_help',
              'Publish your theme, bio, tags and showcase to all your public modes. Edits stay on this device until you publish again.'
            )
          }}
        </p>
        <USwitch
          v-if="canShareTarkovLink"
          :model-value="shareTarkovLink"
          :label="t('page.profile.publish_tarkov_link', 'Include my Tarkov.dev link')"
          @update:model-value="emit('update:shareTarkovLink', $event)"
        />
        <p v-if="!canPublish" class="text-surface-400 text-xs">
          {{
            t(
              'page.profile.publish_appearance_private',
              'Make this mode public and turn off Streamer Mode to publish its appearance.'
            )
          }}
        </p>
        <p v-if="publicationState === 'error'" role="alert" class="text-error-300 text-xs">
          {{
            t(
              'page.profile.publish_appearance_error',
              'Could not sync appearance. Please try again.'
            )
          }}
        </p>
        <p v-else-if="appearancePublished" role="status" class="text-surface-300 text-xs">
          {{ t('page.profile.appearance_published', 'A public appearance is saved.') }}
        </p>
        <div class="flex flex-wrap items-center gap-2">
          <UButton
            v-if="appearancePublished"
            size="xs"
            color="neutral"
            variant="ghost"
            :disabled="publicationBusy"
            @click="emit('unpublish')"
          >
            {{ t('page.profile.unpublish_appearance', 'Remove public appearance') }}
          </UButton>
          <UButton
            v-if="publicPreviewUrl"
            size="xs"
            color="neutral"
            variant="outline"
            :to="publicPreviewUrl"
            target="_blank"
            rel="noopener noreferrer"
          >
            {{ t('page.profile.preview_public_appearance', 'View public profile') }}
          </UButton>
          <UButton size="xs" :disabled="!canPublish || publicationBusy" @click="emit('publish')">
            {{ t('page.profile.publish_appearance', 'Publish appearance') }}
          </UButton>
        </div>
      </section>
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
  const props = defineProps<{
    open: boolean;
    modelValue: ProfileCustomization;
    earnedAchievements: readonly Achievement[];
    isPreviewTestAccount: boolean;
    publicationEnabled?: boolean;
    canPublish?: boolean;
    publicationState?: 'idle' | 'loading' | 'saving' | 'error';
    appearancePublished?: boolean;
    publicPreviewUrl?: string;
    canShareTarkovLink?: boolean;
    shareTarkovLink?: boolean;
  }>();
  const emit = defineEmits<{
    'update:open': [value: boolean];
    update: [patch: Partial<ProfileCustomization>];
    reset: [];
    resetPreviewProgress: [];
    'update:shareTarkovLink': [value: boolean];
    publish: [];
    unpublish: [];
  }>();
  const publicationBusy = computed(
    () => props.publicationState === 'loading' || props.publicationState === 'saving'
  );
  const { t } = useI18n({ useScope: 'global' });
</script>
