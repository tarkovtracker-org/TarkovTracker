<template>
  <UPopover
    v-model:open="open"
    :content="content"
    :reference="anchor ?? undefined"
    :ui="{
      content:
        'rounded-xl border-[#26262a] bg-[#16161a] font-[system-ui] shadow-2xl light:border-surface-700 light:bg-surface-900',
    }"
  >
    <button
      type="button"
      :aria-label="triggerLabel"
      data-testid="app-bar-supporter"
      class="light:border-primary-700/45 light:text-primary-800 flex h-[34px] w-[34px] shrink-0 items-center justify-center gap-1.5 rounded-md border border-[#d4a853]/38 bg-[#d4a853]/10 text-xs font-semibold whitespace-nowrap text-[#e5b95c] transition-colors hover:border-[#e5b95c]/65 hover:bg-[#d4a853]/16 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e5b95c] md:w-auto md:px-3"
    >
      <UIcon :name="icon" class="size-3.5 shrink-0" />
      <span class="hidden md:inline">{{ tierLabel || t('common.supporter') }}</span>
    </button>
    <template #content>
      <div
        class="max-h-[calc(100dvh-4.25rem)] w-[min(21rem,calc(100vw-18px))] space-y-3 overflow-y-auto p-4"
      >
        <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p class="text-surface-50 text-sm font-semibold">
            {{
              tierLabel
                ? t('app_bar.current_supporter_tier', { tier: tierLabel })
                : t('page.supporter.title')
            }}
          </p>
          <span
            v-if="!tierLabel"
            class="text-surface-400 light:border-surface-700 rounded-sm border border-[#26262a] px-1.5 py-0.5 font-mono text-[10px]"
          >
            {{ t('app_bar.supporter_project_badge') }}
          </span>
        </div>
        <p v-if="!tierLabel" class="text-surface-300 text-xs leading-relaxed">
          {{ t('app_bar.supporter_hook') }}
        </p>
        <ul class="space-y-2">
          <li v-for="perk in perks" :key="perk.title" class="flex items-start gap-2.5">
            <span
              class="light:text-primary-800 mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-sm border border-[#d4a853]/30 bg-[#d4a853]/10 text-[#e5b95c]"
            >
              <UIcon :name="perk.icon" class="size-3" />
            </span>
            <div>
              <p class="text-surface-50 text-xs font-semibold">{{ perk.title }}</p>
              <p class="text-surface-400 text-[11px] leading-snug">{{ perk.detail }}</p>
            </div>
          </li>
        </ul>
        <p
          v-if="!loggedIn"
          class="light:border-info-500/30 light:bg-info-500/10 light:text-info-800 flex items-start gap-2 rounded-md border border-[#253147] bg-[#121620] px-2.5 py-2 text-[11px] leading-snug text-[#a5b8d4]"
        >
          <UIcon name="i-lucide-info" class="mt-0.5 size-3 shrink-0" />
          {{ t('app_bar.supporter_guest') }}
        </p>
        <UButton
          to="/supporter"
          block
          color="primary"
          :variant="tierLabel ? 'soft' : 'solid'"
          trailing-icon="i-lucide-arrow-right"
          class="min-h-9 justify-center rounded-md bg-[#d4a853] text-xs font-semibold text-[#0b0b0d] hover:bg-[#e5b95c]"
          :ui="{ trailingIcon: 'ms-0' }"
          @click="openSupporterPage"
        >
          {{ tierLabel ? t('app_bar.manage_supporter') : t('app_bar.explore_supporter') }}
        </UButton>
        <p v-if="!tierLabel" class="text-surface-400 text-center text-xs">
          {{ t('app_bar.supporter_starting_price', { price: startingPrice }) }}
        </p>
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
      : t('app_bar.supporter_perks')
  );
  const content = computed(() => ({
    align: 'end' as const,
    sideOffset: 14,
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
      currencyDisplay: 'code',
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
