<template>
  <section class="bg-surface-900 border-line relative overflow-hidden rounded-xl border shadow-md">
    <div class="h-0.5 w-full" :class="accentStyle.topBar"></div>
    <img
      v-if="bannerImage"
      :src="bannerImage"
      alt=""
      aria-hidden="true"
      class="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
    />
    <img
      v-else
      :src="factionEmblem"
      alt=""
      aria-hidden="true"
      class="pointer-events-none absolute -right-6 -bottom-8 h-56 w-56 object-contain opacity-5"
    />
    <div
      class="pointer-events-none absolute inset-0 bg-gradient-to-r"
      :class="accentStyle.wash"
    ></div>
    <div
      class="relative flex flex-col gap-5 p-4 sm:p-6 lg:flex-row lg:items-center lg:justify-between"
    >
      <div class="flex min-w-0 items-start gap-4 sm:gap-5">
        <ProfileHeroAvatar
          :level="level"
          :level-percentage="levelPercentage"
          :mode="selectedMode"
          :mode-label="modeLabel"
          :stroke-class="accentStyle.stroke"
        />
        <div class="min-w-0 flex-1 space-y-2 pt-0.5">
          <div class="flex flex-wrap items-center gap-2" data-testid="profile-identity">
            <div class="flex max-w-full min-w-0 items-center gap-2">
              <UTooltip :text="faction">
                <span
                  tabindex="0"
                  role="img"
                  :aria-label="faction"
                  class="inline-flex shrink-0 cursor-help"
                >
                  <FactionBadge :faction="faction" :size="24" />
                </span>
              </UTooltip>
              <h1
                class="font-ui light:text-surface-50 truncate text-2xl font-bold tracking-tight text-white sm:text-3xl"
              >
                {{ displayName }}
              </h1>
            </div>
            <span
              v-if="handle"
              class="text-surface-400 font-mono text-xs font-medium tracking-tight"
            >
              @{{ handle }}
            </span>
            <UTooltip v-if="achievementEmblem?.imageLink" :text="achievementEmblem.name">
              <span
                tabindex="0"
                role="img"
                :aria-label="achievementEmblem.name"
                class="inline-flex cursor-help"
              >
                <img :src="achievementEmblem.imageLink" alt="" class="size-7 object-contain" />
              </span>
            </UTooltip>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <UBadge v-if="prestigeLevel > 0" variant="soft" size="sm" :class="accentStyle.chip">
              {{ t('page.profile.prestige_badge', { count: formatNumber(prestigeLevel) }) }}
            </UBadge>
            <ProfileSupporterBadge
              :badge="supporterBadge"
              :holiday="holidayBadge"
              :founder-holiday="founderHolidayBadge"
            />
            <UBadge
              v-if="editionLabel"
              color="neutral"
              variant="outline"
              size="sm"
              icon="i-mdi-gamepad-variant-outline"
              class="max-w-full"
            >
              <span class="min-w-0 wrap-break-word whitespace-normal">
                {{ t('common.game_edition', 'Game Edition') }}: {{ editionLabel }}
              </span>
            </UBadge>
            <UBadge v-if="isViewingSharedProfile" color="info" variant="soft" size="sm">
              {{ t('page.profile.shared_view', 'Shared View') }}
            </UBadge>
          </div>
          <p class="font-ui text-surface-300 max-w-2xl text-sm leading-relaxed">{{ bioText }}</p>
          <div v-if="showMetaLinks" class="flex flex-wrap items-center gap-1.5">
            <UBadge
              v-for="tag in customization.tags"
              :key="tag"
              variant="outline"
              color="neutral"
              size="xs"
              class="font-ui"
            >
              {{ t(`page.profile.tag_${tag}`) }}
            </UBadge>
            <NuxtLink
              v-if="tarkovDevProfileUrl"
              :to="tarkovDevProfileUrl"
              external
              target="_blank"
              rel="noopener noreferrer"
              class="border-info-500/30 bg-info-700/20 text-info-200 hover:bg-info-700/35 light:border-info-600/40 light:text-info-800 font-ui inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-[11px] font-medium transition-colors"
            >
              <UIcon name="i-mdi-open-in-new" class="h-3 w-3" />
              {{ t('common.view_on_tarkov_dev', 'View on Tarkov.dev') }}
            </NuxtLink>
          </div>
        </div>
      </div>
      <ProfileHeroControls
        :selected-mode="selectedMode"
        :pvp-toggle-class="pvpToggleClass"
        :pve-toggle-class="pveToggleClass"
        :seasonal-toggle-class="seasonalToggleClass"
        :can-select-mode="canSelectMode"
        :can-customize="canCustomize"
        :can-share="canShare"
        :can-share-profile="canShareProfile"
        :share-url="shareUrl"
        :share-is-private="shareIsPrivate"
        :is-viewing-shared-profile="isViewingSharedProfile"
        :visibility-label="visibilityLabel"
        @select-mode="emit('selectMode', $event)"
        @open-customize="emit('openCustomize')"
        @open-share="emit('openShare')"
        @copy-link="emit('copyLink')"
      />
    </div>
  </section>
</template>
<script setup lang="ts">
  import {
    PROFILE_ACCENT_STYLES,
    PROFILE_BANNERS,
    type ProfileCustomization,
  } from '@/features/profile/profileCustomization';
  import ProfileHeroAvatar from '@/features/profile/ProfileHeroAvatar.vue';
  import ProfileHeroControls from '@/features/profile/ProfileHeroControls.vue';
  import ProfileSupporterBadge from '@/features/profile/ProfileSupporterBadge.vue';
  import { useLocaleNumberFormatter } from '@/utils/formatters';
  import type { Achievement } from '@/types/achievement';
  import type { GameMode } from '@/utils/constants';
  import type { ProfileSupporterBadge as SupporterBadge } from '@/utils/profile';
  interface Props {
    displayName: string;
    handle: string | null;
    level: number;
    levelPercentage: number;
    faction: 'USEC' | 'BEAR';
    prestigeLevel: number;
    editionLabel: string | null;
    supporterBadge: SupporterBadge | null;
    holidayBadge?: boolean;
    founderHolidayBadge?: boolean;
    selectedMode: GameMode;
    modeLabel: string;
    pvpToggleClass: string;
    pveToggleClass: string;
    seasonalToggleClass: string;
    canSelectMode: (mode: GameMode) => boolean;
    isViewingSharedProfile: boolean;
    canCustomize: boolean;
    canShare: boolean;
    canShareProfile: boolean;
    shareUrl: string;
    shareIsPrivate: boolean;
    visibilityLabel: string;
    tarkovDevProfileUrl?: string;
    customization: ProfileCustomization;
    summaryLine: string;
    achievements: readonly Achievement[];
  }
  const props = defineProps<Props>();
  const emit = defineEmits<{
    selectMode: [mode: GameMode];
    openCustomize: [];
    openShare: [];
    copyLink: [];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const formatNumber = useLocaleNumberFormatter();
  const accentStyle = computed(() => PROFILE_ACCENT_STYLES[props.customization.accent]);
  const bannerImage = computed(() => PROFILE_BANNERS[props.customization.banner]);
  const factionEmblem = computed(() =>
    props.faction === 'BEAR' ? '/img/factions/BEAR.webp' : '/img/factions/USEC.webp'
  );
  const achievementEmblem = computed(() =>
    props.customization.avatarMode === 'achievement'
      ? props.achievements.find((entry) => entry.id === props.customization.avatarAchievementId)
      : undefined
  );
  const bioText = computed(() => props.customization.bio || props.summaryLine);
  const showMetaLinks = computed(
    () => props.customization.tags.length > 0 || Boolean(props.tarkovDevProfileUrl)
  );
</script>
