<template>
  <UPopover
    v-model:open="open"
    :content="content"
    :ui="{
      content:
        'rounded-xl border-[#26262a] bg-[#16161a] font-[system-ui] shadow-2xl light:border-surface-700 light:bg-surface-900',
    }"
  >
    <AppTooltip :text="displayName || triggerLabel" :disabled="open">
      <UButton
        color="neutral"
        :variant="loggedIn ? 'outline' : 'ghost'"
        :aria-label="triggerLabel"
        :class="
          loggedIn
            ? 'light:border-surface-700 light:bg-surface-800 light:hover:bg-surface-700 border border-[#26262a] bg-[#18181c] ring-0 hover:bg-[#202026] @min-[1140px]:w-auto @min-[1140px]:min-w-0 @min-[1140px]:shrink @min-[1140px]:px-2.5'
            : ''
        "
        class="h-[34px] w-[34px] shrink-0 justify-center gap-1.5 rounded-md px-0 text-xs"
        data-testid="app-bar-preferences"
      >
        <template v-if="loggedIn">
          <img
            :src="avatarSrc"
            alt=""
            class="size-5 shrink-0 rounded-full"
            @error="$emit('avatarError')"
          />
          <span
            class="hidden max-w-16 min-w-0 truncate @min-[1140px]:inline @min-[1280px]:max-w-24"
          >
            {{ displayName }}
          </span>
          <UIcon
            name="i-lucide-chevron-down"
            class="text-surface-400 hidden size-3.5 shrink-0 @min-[1140px]:block"
          />
        </template>
        <UIcon v-else name="i-lucide-sliders-horizontal" class="size-4" />
      </UButton>
    </AppTooltip>
    <template #content>
      <div
        class="max-h-[calc(100dvh-4.25rem)] w-[min(19.25rem,calc(100vw-18px))] overflow-y-auto text-xs"
      >
        <div class="light:bg-surface-800 flex items-center gap-2.5 bg-[#121215] px-3.5 py-3">
          <img
            v-if="loggedIn"
            :src="avatarSrc"
            alt=""
            class="size-8 shrink-0 rounded-full"
            @error="$emit('avatarError')"
          />
          <UIcon v-else name="i-lucide-cloud-off" class="text-surface-400 size-5 shrink-0" />
          <div class="min-w-0">
            <p class="text-surface-50 truncate font-semibold">
              {{ loggedIn ? displayName : t('app_bar.local_session') }}
            </p>
            <p class="text-surface-400 mt-0.5 text-[11px] break-words">{{ identityStatus }}</p>
          </div>
        </div>
        <div v-if="loggedIn" class="border-surface-700/60 grid border-t p-2">
          <UButton
            v-for="link in accountLinks"
            :key="link.to"
            v-bind="link"
            color="neutral"
            variant="ghost"
            @click="open = false"
          />
        </div>
        <div class="border-surface-700/60 space-y-3 border-t px-3 py-3">
          <p class="text-surface-400 font-mono text-[10px] tracking-wider uppercase">
            {{ t('common.preferences') }}
          </p>
          <AppBarThemePicker
            v-if="open"
            :mode="themeMode"
            :is-light="isLightTheme"
            :set-mode="setThemeMode"
          />
          <AppBarLocalePicker v-if="open" />
        </div>
        <div class="border-surface-700/60 border-t p-2">
          <UButton
            v-if="loggedIn"
            color="error"
            variant="ghost"
            icon="i-lucide-log-out"
            block
            class="justify-start"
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
  import AppBarThemePicker from '@/shell/AppBarThemePicker.vue';
  const props = defineProps<{
    loggedIn: boolean;
    displayName?: string;
    avatarSrc?: string;
    tierLabel?: string;
    onCloseAutoFocus: (event: Event) => void;
  }>();
  defineEmits<{ avatarError: [] }>();
  const open = defineModel<boolean>('open', { required: true });
  const { t } = useI18n({ useScope: 'global' });
  const { themeMode, isLightTheme, setThemeMode } = useTheme();
  const { requestSignOut } = useSignOut();
  const triggerLabel = computed(() =>
    t(props.loggedIn ? 'navigation_drawer.account_menu' : 'app_bar.preferences')
  );
  const identityStatus = computed(() => {
    if (!props.loggedIn) return t('app_bar.local_session_note');
    return props.tierLabel || t('app_bar.free_account');
  });
  const content = computed(() => ({
    align: 'end' as const,
    sideOffset: 8,
    collisionPadding: 8,
    'aria-label': triggerLabel.value,
    onCloseAutoFocus: props.onCloseAutoFocus,
  }));
  const accountLinks = computed(() => [
    { to: '/profile', icon: 'i-lucide-user-round', label: t('navigation_drawer.profile') },
    { to: '/settings', icon: 'i-lucide-settings', label: t('common.settings') },
    { to: '/settings#api', icon: 'i-lucide-key-round', label: t('app_bar.api_tokens') },
    { to: '/supporter', icon: 'i-lucide-shield', label: t('app_bar.supporter_perks') },
  ]);
  async function signOut() {
    open.value = false;
    await requestSignOut();
  }
</script>
