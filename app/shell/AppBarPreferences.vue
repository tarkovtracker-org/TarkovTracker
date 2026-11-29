<template>
  <UPopover
    v-model:open="open"
    :content="content"
    :ui="{
      content: 'rounded-lg shadow-2xl',
    }"
  >
    <AppTooltip :text="displayName || triggerLabel" :disabled="open">
      <UButton
        color="neutral"
        :variant="loggedIn ? 'outline' : 'ghost'"
        :aria-label="triggerLabel"
        :class="loggedIn ? 'xl:w-auto xl:min-w-0 xl:shrink xl:px-2.5' : ''"
        class="h-8 w-8 shrink-0 justify-center gap-1.5 rounded-md px-0 text-xs sm:h-9 sm:w-9"
        data-testid="app-bar-preferences"
      >
        <template v-if="loggedIn">
          <img
            :src="avatarSrc"
            alt=""
            class="size-5 shrink-0 rounded-full"
            @error="$emit('avatarError')"
          />
          <span class="hidden max-w-24 min-w-0 truncate xl:inline" :title="displayName">
            {{ displayName }}
          </span>
          <UIcon
            name="i-lucide-chevron-down"
            class="text-surface-400 hidden size-3.5 shrink-0 xl:block"
          />
        </template>
        <UIcon v-else name="i-lucide-sliders-horizontal" class="size-4" />
      </UButton>
    </AppTooltip>
    <template #content>
      <div
        class="max-h-[calc(100dvh-4.25rem)] w-[min(18.5rem,calc(100vw-18px))] overflow-y-auto text-xs"
      >
        <div class="flex items-center gap-2.5 px-3.5 py-3">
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
          <p v-if="loggedIn" class="text-surface-400 text-[10px] tracking-wider uppercase">
            {{ t('common.preferences') }}
          </p>
          <AppBarThemePicker v-if="open" :mode="themeMode" :set-mode="setThemeMode" />
          <AppBarLocalePicker v-if="open" />
        </div>
        <div v-if="loggedIn" class="border-surface-700/60 border-t p-2">
          <UButton
            color="error"
            variant="ghost"
            icon="i-lucide-log-out"
            block
            class="justify-start"
            @click="signOut"
          >
            {{ t('navigation_drawer.logout') }}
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
  const { themeMode, setThemeMode } = useTheme();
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
  ]);
  async function signOut() {
    open.value = false;
    await requestSignOut();
  }
</script>
