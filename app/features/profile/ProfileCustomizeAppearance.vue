<template>
  <div class="space-y-5">
    <div class="space-y-2">
      <div class="font-ui text-surface-200 text-xs font-semibold tracking-wider uppercase">
        {{ t('page.profile.customize_accent') }}
      </div>
      <div class="grid grid-cols-3 gap-2">
        <button
          v-for="theme in PROFILE_ACCENT_THEMES"
          :key="theme"
          type="button"
          :aria-pressed="modelValue.accent === theme"
          class="border-line flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs transition-colors"
          :class="
            modelValue.accent === theme
              ? 'bg-surface-800 border-primary-400 light:text-surface-50 text-white'
              : 'bg-surface-950/60 text-surface-300 hover:bg-state-hover'
          "
          @click="emit('patch', { accent: theme })"
        >
          <span
            class="h-3 w-3 shrink-0 rounded-full"
            :class="PROFILE_ACCENT_STYLES[theme].swatch"
          />
          <span class="font-ui truncate">{{ t(`page.profile.accent_${theme}`) }}</span>
        </button>
      </div>
    </div>
    <div class="space-y-2">
      <div class="font-ui text-surface-200 text-xs font-semibold tracking-wider uppercase">
        {{ t('page.profile.customize_banner') }}
      </div>
      <div class="grid grid-cols-2 gap-2">
        <button
          v-for="bannerId in PROFILE_BANNER_IDS"
          :key="bannerId"
          type="button"
          :aria-pressed="modelValue.banner === bannerId"
          class="border-line relative overflow-hidden rounded-md border p-2 text-left text-xs transition-colors"
          :class="
            modelValue.banner === bannerId
              ? 'border-primary-400 bg-surface-800 light:text-surface-50 text-white'
              : 'bg-surface-950/60 text-surface-300 hover:bg-state-hover'
          "
          @click="emit('patch', { banner: bannerId })"
        >
          <img
            v-if="PROFILE_BANNERS[bannerId]"
            :src="PROFILE_BANNERS[bannerId]!"
            alt=""
            class="mb-1.5 h-10 w-full rounded-sm object-cover"
          />
          <div
            v-else
            class="bg-surface-850 border-line-subtle mb-1.5 flex h-10 w-full items-center justify-center rounded-sm border"
          >
            <UIcon name="i-lucide-sparkles" class="text-surface-400 h-4 w-4" />
          </div>
          <span class="font-ui block truncate">{{ t(`page.profile.banner_${bannerId}`) }}</span>
        </button>
      </div>
    </div>
    <div class="space-y-2">
      <div class="font-ui text-surface-200 text-xs font-semibold tracking-wider uppercase">
        {{ t('page.profile.customize_avatar') }}
      </div>
      <div class="flex gap-2">
        <UButton
          v-for="mode in PROFILE_AVATAR_MODES"
          :key="mode"
          size="xs"
          :aria-pressed="modelValue.avatarMode === mode"
          class="flex-1 justify-center"
          :color="modelValue.avatarMode === mode ? 'primary' : 'neutral'"
          :variant="modelValue.avatarMode === mode ? 'soft' : 'outline'"
          @click="emit('patch', { avatarMode: mode })"
        >
          {{ t(`page.profile.avatar_${mode}`) }}
        </UButton>
      </div>
      <USelectMenu
        v-if="showAchievementAvatarPicker"
        :model-value="selectedAvatarAchievement"
        :items="[...earnedAchievements]"
        label-key="name"
        value-key="id"
        :placeholder="t('page.profile.customize_avatar_achievement')"
        class="w-full"
        @update:model-value="emit('patch', { avatarAchievementId: $event || null })"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
  import {
    PROFILE_ACCENT_STYLES,
    PROFILE_ACCENT_THEMES,
    PROFILE_AVATAR_MODES,
    PROFILE_BANNER_IDS,
    PROFILE_BANNERS,
    type ProfileCustomization,
  } from '@/features/profile/profileCustomization';
  import type { Achievement } from '@/types/achievement';
  const props = defineProps<{
    modelValue: ProfileCustomization;
    earnedAchievements: readonly Achievement[];
  }>();
  const emit = defineEmits<{ patch: [value: Partial<ProfileCustomization>] }>();
  const { t } = useI18n({ useScope: 'global' });
  const selectedAvatarAchievement = computed(
    () => props.modelValue.avatarAchievementId ?? undefined
  );
  const showAchievementAvatarPicker = computed(
    () => props.modelValue.avatarMode === 'achievement' && props.earnedAchievements.length > 0
  );
</script>
