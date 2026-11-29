<template>
  <UPopover
    v-model:open="open"
    :content="content"
    :reference="anchor ?? undefined"
    :ui="{
      content:
        'font-ui rounded-lg border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.75)] light:border-surface-700/60 light:shadow-xl',
    }"
  >
    <button
      type="button"
      :aria-label="triggerLabel"
      data-testid="app-bar-supporter"
      class="font-ui border-supporter-500/48 bg-supporter-500/10 text-supporter-300 hover:border-supporter-500/75 hover:bg-supporter-500/16 focus-visible:outline-supporter-400 flex h-[34px] w-[34px] shrink-0 items-center justify-center gap-1.5 rounded-md border text-[13px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 md:w-auto md:px-3"
    >
      <UIcon :name="icon" class="size-3.5 shrink-0" />
      <span class="hidden md:inline">{{ tierLabel || t('common.supporter') }}</span>
    </button>
    <template #content>
      <div class="max-h-[calc(100dvh-4.25rem)] w-[min(340px,calc(100vw-16px))] overflow-y-auto p-5">
        <div class="flex items-center justify-between gap-2">
          <p class="text-surface-50 text-[15px] leading-snug font-semibold">
            {{
              tierLabel
                ? t('app_bar.current_supporter_tier', { tier: tierLabel })
                : t('page.supporter.title')
            }}
          </p>
          <span
            v-if="!tierLabel"
            class="bg-surface-950/60 text-surface-400 light:border-surface-700/60 shrink-0 rounded-sm border border-white/10 px-1.5 py-0.5 font-mono text-[10.5px] whitespace-nowrap"
          >
            {{ t('app_bar.supporter_project_badge') }}
          </span>
        </div>
        <p v-if="!tierLabel" class="text-surface-400 mt-2 mb-4 text-[12.5px] leading-relaxed">
          {{ t('app_bar.supporter_hook') }}
        </p>
        <ul :class="tierLabel ? 'mt-4 space-y-3' : 'space-y-3'">
          <li v-for="perk in perks" :key="perk.title" class="flex items-start gap-3">
            <span
              class="border-supporter-500/28 bg-supporter-500/8 text-supporter-500 flex size-7 shrink-0 items-center justify-center rounded-[6px] border"
            >
              <UIcon :name="perk.icon" class="size-3.5" />
            </span>
            <div class="flex min-w-0 flex-col gap-0.5">
              <p class="text-surface-50 text-[13px] leading-tight font-semibold">
                {{ perk.title }}
              </p>
              <p class="text-surface-400 text-[11.5px] leading-snug">
                {{ perk.detail }}
              </p>
            </div>
          </li>
        </ul>
        <div
          v-if="!loggedIn"
          class="light:border-surface-700/40 light:bg-surface-950/40 mt-4 flex items-start gap-2.5 rounded-md border border-white/[0.08] bg-white/[0.03] px-3 py-2.5"
        >
          <UIcon name="i-lucide-info" class="text-surface-400 mt-0.5 size-3.5 shrink-0" />
          <p class="text-surface-400 text-xs leading-snug">
            {{ t('app_bar.supporter_guest') }}
          </p>
        </div>
        <NuxtLink
          to="/supporter"
          class="font-ui focus-visible:outline-supporter-400 mt-4 flex h-10 w-full items-center justify-center gap-1.5 rounded-md text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
          :class="
            tierLabel
              ? 'border-supporter-500/35 bg-supporter-500/12 text-supporter-300 hover:bg-supporter-500/20 border'
              : 'bg-supporter-600 text-supporter-ink hover:bg-supporter-400'
          "
          @click="openSupporterPage"
        >
          <span>
            {{
              tierLabel
                ? t('app_bar.manage_supporter')
                : t('app_bar.supporter_cta', { price: startingPrice })
            }}
          </span>
          <UIcon name="i-lucide-arrow-right" class="size-4 shrink-0" />
        </NuxtLink>
      </div>
    </template>
  </UPopover>
</template>
<script setup lang="ts">
  import { useAnalyticsEvents } from '@/composables/useAnalyticsEvents';
  import { calcSubscriptionCharge, TIERS } from '@/features/supporter/supporterPricing';
  const props = defineProps<{
    tierLabel: string;
    icon: string;
    loggedIn: boolean;
    anchor: HTMLElement | null;
    onCloseAutoFocus: (event: Event) => void;
  }>();
  const open = defineModel<boolean>('open', { required: true });
  const { t, locale } = useI18n({ useScope: 'global' });
  const perks = computed(() => [
    {
      icon: 'i-lucide-zap',
      title: t('app_bar.supporter_api'),
      detail: t('app_bar.supporter_api_detail'),
    },
    {
      icon: 'i-lucide-shield',
      title: t('app_bar.supporter_retention'),
      detail: t('app_bar.supporter_retention_detail'),
    },
    {
      icon: 'i-lucide-diamond',
      title: t('app_bar.supporter_recognition'),
      detail: t('app_bar.supporter_recognition_detail'),
    },
  ]);
  const { trackEvent } = useAnalyticsEvents();
  const triggerLabel = computed(() =>
    props.tierLabel
      ? t('app_bar.current_supporter_tier', { tier: props.tierLabel })
      : t('page.supporter.title')
  );
  const content = computed(() => ({
    align: 'end' as const,
    sideOffset: 10,
    collisionPadding: 8,
    'aria-label': triggerLabel.value,
    onCloseAutoFocus: props.onCloseAutoFocus,
  }));
  const monthlyCharge = Math.min(
    ...TIERS.map(({ baseMonthly }) => calcSubscriptionCharge(baseMonthly, 'monthly'))
  );
  const startingPrice = computed(() =>
    new Intl.NumberFormat(locale.value, {
      style: 'currency',
      currency: 'USD',
      currencyDisplay: 'symbol',
    }).format(monthlyCharge)
  );
  const audience = computed(() => {
    if (props.tierLabel) return 'supporter';
    return props.loggedIn ? 'signed_in' : 'guest';
  });
  watch(open, (visible) => {
    if (visible) trackEvent('app_bar_supporter_open', { audience: audience.value });
  });
  function openSupporterPage() {
    trackEvent('app_bar_supporter_cta_click', { audience: audience.value });
    open.value = false;
  }
</script>
