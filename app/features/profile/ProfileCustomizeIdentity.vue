<template>
  <div class="space-y-5">
    <div class="space-y-2">
      <div class="flex items-center justify-between">
        <label
          for="profile-bio-input"
          class="font-ui text-surface-200 text-xs font-semibold tracking-wider uppercase"
        >
          {{ t('page.profile.customize_bio') }}
        </label>
        <span class="text-surface-500 font-mono text-[11px] tabular-nums">
          {{ modelValue.bio.length }}/{{ PROFILE_BIO_MAX_LENGTH }}
        </span>
      </div>
      <UInput
        id="profile-bio-input"
        :model-value="modelValue.bio"
        :maxlength="PROFILE_BIO_MAX_LENGTH"
        :placeholder="t('page.profile.customize_bio_placeholder')"
        class="w-full"
        @update:model-value="emit('patch', { bio: String($event ?? '') })"
      />
    </div>
    <div class="space-y-2">
      <div class="flex items-center justify-between">
        <span class="font-ui text-surface-200 text-xs font-semibold tracking-wider uppercase">
          {{ t('page.profile.customize_tags') }}
        </span>
        <span class="text-surface-500 font-mono text-[11px] tabular-nums">
          {{ modelValue.tags.length }}/{{ PROFILE_MAX_TAGS }}
        </span>
      </div>
      <div class="flex flex-wrap gap-1.5">
        <UButton
          v-for="tag in PROFILE_PLAYSTYLE_TAGS"
          :key="tag"
          size="xs"
          :color="hasTag(tag) ? 'primary' : 'neutral'"
          :variant="hasTag(tag) ? 'soft' : 'outline'"
          :disabled="!hasTag(tag) && modelValue.tags.length >= PROFILE_MAX_TAGS"
          @click="toggleTag(tag)"
        >
          {{ t(`page.profile.tag_${tag}`) }}
        </UButton>
      </div>
    </div>
    <ProfileCustomizePinned
      :pinned-ids="modelValue.pinnedAchievementIds"
      :earned-achievements="earnedAchievements"
      @update="emit('patch', { pinnedAchievementIds: $event })"
    />
    <div class="space-y-2">
      <span class="font-ui text-surface-200 block text-xs font-semibold tracking-wider uppercase">
        {{ t('page.profile.customize_sections') }}
      </span>
      <div class="space-y-2">
        <div
          v-for="mod in PROFILE_MODULE_KEYS"
          :key="mod"
          class="bg-surface-950/60 border-line-subtle flex items-center justify-between rounded-md border px-3 py-2"
        >
          <span class="font-ui text-surface-200 text-xs">
            {{ t(`page.profile.module_${mod}`) }}
          </span>
          <USwitch
            :model-value="!isModuleHidden(mod)"
            :aria-label="t(`page.profile.module_${mod}`)"
            @update:model-value="toggleModule(mod)"
          />
        </div>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import {
    PROFILE_BIO_MAX_LENGTH,
    PROFILE_MAX_TAGS,
    PROFILE_MODULE_KEYS,
    PROFILE_PLAYSTYLE_TAGS,
    type ProfileCustomization,
    type ProfileModuleKey,
    type ProfilePlaystyleTag,
  } from '@/features/profile/profileCustomization';
  import ProfileCustomizePinned from '@/features/profile/ProfileCustomizePinned.vue';
  import type { Achievement } from '@/types/achievement';
  const props = defineProps<{
    modelValue: ProfileCustomization;
    earnedAchievements: readonly Achievement[];
  }>();
  const emit = defineEmits<{ patch: [value: Partial<ProfileCustomization>] }>();
  const { t } = useI18n({ useScope: 'global' });
  const hasTag = (tag: ProfilePlaystyleTag) => props.modelValue.tags.includes(tag);
  const toggleTag = (tag: ProfilePlaystyleTag) => {
    const next = hasTag(tag)
      ? props.modelValue.tags.filter((item) => item !== tag)
      : [...props.modelValue.tags, tag].slice(0, PROFILE_MAX_TAGS);
    emit('patch', { tags: next });
  };
  const isModuleHidden = (mod: ProfileModuleKey) => props.modelValue.hiddenModules.includes(mod);
  const toggleModule = (mod: ProfileModuleKey) => {
    const next = isModuleHidden(mod)
      ? props.modelValue.hiddenModules.filter((item) => item !== mod)
      : [...props.modelValue.hiddenModules, mod];
    emit('patch', { hiddenModules: next });
  };
</script>
