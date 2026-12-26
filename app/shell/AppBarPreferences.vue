<template>
  <UPopover
    v-model:open="open"
    :reference="showTrigger ? undefined : reference"
    :content="content"
    :ui="{
      content:
        'font-ui rounded-lg border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.75)] light:border-surface-700/60 light:shadow-xl',
    }"
  >
    <template v-if="showTrigger" #default>
      <AppBarPreferencesTrigger
        :logged-in="loggedIn"
        :open="open"
        :trigger-label="triggerLabel"
        :display-name="displayName"
        :avatar-src="avatarSrc"
        @avatar-error="$emit('avatarError')"
      />
    </template>
    <template #content>
      <div
        class="max-h-[calc(100dvh-4.25rem)] w-[min(19.5rem,calc(100vw-16px))] overflow-y-auto text-[13px]"
      >
        <div class="flex items-center gap-3 px-4 py-3">
          <img
            v-if="loggedIn"
            :src="avatarSrc"
            alt=""
            class="size-8 shrink-0 rounded-full"
            @error="$emit('avatarError')"
          />
          <UIcon v-else name="i-lucide-cloud-off" class="text-surface-400 size-5 shrink-0" />
          <div class="min-w-0">
            <p class="text-surface-50 truncate text-[14px] leading-snug font-semibold">
              {{ loggedIn ? displayName : t('app_bar.local_session') }}
            </p>
            <p class="text-surface-400 mt-0.5 text-xs leading-snug break-words">
              {{ identityStatus }}
            </p>
          </div>
        </div>
        <div
          v-if="loggedIn"
          class="light:border-surface-700/50 grid gap-0.5 border-t border-white/[0.07] p-2"
        >
          <UButton
            v-for="link in accountLinks"
            :key="link.to"
            v-bind="link"
            color="neutral"
            variant="ghost"
            class="light:hover:bg-surface-800/70 rounded-md px-2.5 text-[13px] font-medium hover:bg-white/[0.05]"
            @click="open = false"
          />
        </div>
        <div class="light:border-surface-700/50 space-y-3 border-t border-white/[0.07] px-4 py-3">
          <p class="text-surface-400 font-mono text-[10.5px] tracking-wider uppercase">
            {{ t('common.preferences') }}
          </p>
          <AppBarThemePicker
            v-if="open"
            :mode="themeMode"
            :is-light="isLightTheme"
            :set-mode="setThemeMode"
          />
          <AppBarLocalePicker v-if="open" />
          <div class="flex items-center justify-between gap-2">
            <USwitch
              :model-value="preferencesStore.getShowAppBarClock"
              :label="t('app_bar.raid_clock_toggle')"
              data-testid="raid-clock-toggle"
              @update:model-value="preferencesStore.setShowAppBarClock"
            />
            <AppBarRaidClock
              v-if="open && showClockInMenu && preferencesStore.getShowAppBarClock"
            />
          </div>
        </div>
        <div class="light:border-surface-700/50 border-t border-white/[0.07] p-2">
          <UButton
            v-if="loggedIn"
            color="error"
            variant="ghost"
            icon="i-lucide-log-out"
            block
            class="light:hover:bg-surface-800/70 justify-start rounded-md px-2.5 text-[13px] font-medium hover:bg-white/[0.05]"
            @click="signOut"
          >
            {{ t('navigation_drawer.logout') }}
          </UButton>
          <UButton
            v-else
            to="/login"
            color="primary"
            icon="i-lucide-log-in"
            block
            class="h-9 justify-center rounded-md text-[13px] font-semibold"
            @click="open = false"
          >
            {{ t('app_bar.sign_in_to_sync') }}
          </UButton>
        </div>
      </div>
    </template>
  </UPopover>
</template>
<script setup lang="ts">
  import { useSignOut } from '@/composables/useSignOut';
  import { useTheme } from '@/composables/useTheme';
  import AppBarLocalePicker from '@/shell/AppBarLocalePicker.vue';
  import AppBarPreferencesTrigger from '@/shell/AppBarPreferencesTrigger.vue';
  import AppBarRaidClock from '@/shell/AppBarRaidClock.vue';
  import AppBarThemePicker from '@/shell/AppBarThemePicker.vue';
  import { usePreferencesStore } from '@/stores/usePreferences';
  const props = withDefaults(
    defineProps<{
      loggedIn: boolean;
      displayName?: string;
      avatarSrc?: string;
      tierLabel?: string;
      showTrigger?: boolean;
      showClockInMenu?: boolean;
      reference?: HTMLElement;
      onCloseAutoFocus: (event: Event) => void;
    }>(),
    {
      displayName: undefined,
      avatarSrc: undefined,
      tierLabel: undefined,
      showTrigger: true,
      showClockInMenu: false,
      reference: undefined,
    }
  );
  defineEmits<{ avatarError: [] }>();
  const open = defineModel<boolean>('open', { required: true });
  const { t } = useI18n({ useScope: 'global' });
  const preferencesStore = usePreferencesStore();
  const { themeMode, isLightTheme, setThemeMode } = useTheme();
  const { requestSignOut } = useSignOut();
  const triggerLabel = computed(() =>
    t(props.loggedIn ? 'navigation_drawer.account_menu' : 'app_bar.preferences')
  );
  const identityStatus = computed(() => {
    if (!props.loggedIn) return t('app_bar.local_session_note');
    return props.tierLabel || t('app_bar.free_account');
  });
  function focusOverflowAnchor() {
    if (props.showTrigger) return;
    props.reference?.querySelector('button')?.focus({ preventScroll: true });
  }
  const content = computed(() => ({
    align: 'end' as const,
    sideOffset: 8,
    collisionPadding: 8,
    'aria-label': triggerLabel.value,
    onEscapeKeyDown: focusOverflowAnchor,
    onCloseAutoFocus: props.onCloseAutoFocus,
  }));
  const accountLinks = computed(() => [
    { to: '/profile', icon: 'i-lucide-user-round', label: t('navigation_drawer.profile') },
    {
      to: '/settings',
      prefetchOn: 'interaction' as const,
      icon: 'i-lucide-settings',
      label: t('common.settings'),
    },
    {
      to: '/settings#api',
      prefetchOn: 'interaction' as const,
      icon: 'i-lucide-key-round',
      label: t('app_bar.api_tokens'),
    },
  ]);
  async function signOut() {
    open.value = false;
    await requestSignOut();
  }
</script>
