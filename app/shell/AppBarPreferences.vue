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
      <AppTooltip :text="displayName || triggerLabel" :disabled="open">
        <UButton
          color="neutral"
          :variant="loggedIn ? 'outline' : 'ghost'"
          :aria-label="triggerLabel"
          :class="loggedIn ? 'xl:w-auto xl:min-w-0 xl:shrink xl:px-2.5' : ''"
          class="font-ui h-[34px] w-[34px] shrink-0 justify-center gap-1.5 rounded-md px-0 text-[13px]"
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
  import AppBarThemePicker from '@/shell/AppBarThemePicker.vue';
  const props = withDefaults(
    defineProps<{
      loggedIn: boolean;
      displayName?: string;
      avatarSrc?: string;
      tierLabel?: string;
      showTrigger?: boolean;
      reference?: HTMLElement;
      onCloseAutoFocus: (event: Event) => void;
    }>(),
    {
      displayName: undefined,
      avatarSrc: undefined,
      tierLabel: undefined,
      showTrigger: true,
      reference: undefined,
    }
  );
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
  ]);
  async function signOut() {
    open.value = false;
    await requestSignOut();
  }
</script>
