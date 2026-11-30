<template>
  <section
    aria-labelledby="supporter-one-time-title"
    class="border-surface-700/60 bg-surface-900/60 rounded-md border p-5"
  >
    <div class="flex flex-col gap-6 sm:flex-row sm:justify-between">
      <div class="space-y-3 sm:flex-1">
        <header>
          <h3 id="supporter-one-time-title" class="text-surface-50 text-lg font-bold">
            {{ t('page.supporter.one_time_title') }}
          </h3>
          <p class="text-surface-400 text-sm">
            {{ t('page.supporter.one_time_summary', { min: formattedMinimum }) }}
          </p>
        </header>
        <ul class="space-y-2">
          <li
            v-for="perk in ONE_TIME_PERKS"
            :key="perk"
            class="text-surface-300 flex items-start gap-2 text-sm"
          >
            <UIcon
              name="i-mdi-check"
              class="text-success-500 light:text-success-800 mt-0.5 h-4 w-4 shrink-0"
            />
            {{ t(perk) }}
          </li>
        </ul>
        <p class="text-surface-500 text-xs">{{ t('page.supporter.one_time_pause_note') }}</p>
      </div>
      <div class="flex w-full flex-col gap-3 sm:w-64">
        <UFormField
          :label="t('page.supporter.one_time_amount_field_label')"
          :error="amountError ?? false"
        >
          <UInput
            v-model="customAmount"
            type="text"
            inputmode="decimal"
            :placeholder="ONE_TIME_MIN.toFixed(2)"
            size="lg"
            class="w-full"
            @blur="normalizeAmount"
          >
            <template #leading>
              <span class="text-surface-400 text-sm font-medium">$</span>
            </template>
          </UInput>
        </UFormField>
        <USwitch
          v-model="coverFees"
          size="sm"
          :label="t('page.supporter.one_time_cover_fees')"
          :description="t('page.supporter.one_time_fee_amount', { fees: formattedFee })"
        />
        <UButton
          v-if="auth === 'signed_out'"
          block
          size="lg"
          class="font-semibold"
          color="primary"
          variant="soft"
          icon="i-mdi-login"
          :to="SUPPORTER_LOGIN_LINK"
          :label="t('page.supporter.one_time_login_cta')"
          @click="trackOfferClick(true)"
        />
        <UButton
          v-else
          block
          size="lg"
          class="font-semibold"
          color="primary"
          variant="soft"
          icon="i-mdi-heart-outline"
          :label="giveLabel"
          :loading="auth === 'pending' || pendingAction === 'checkout'"
          :disabled="!isValid || checkoutPending"
          @click="handleCheckout"
        />
      </div>
    </div>
    <UAlert
      v-if="actionError"
      class="mt-4"
      color="error"
      variant="soft"
      icon="i-mdi-alert-circle-outline"
      :title="actionError.title"
      :description="actionError.description"
      :close="true"
      @update:open="actionError = null"
    />
  </section>
</template>
<script setup lang="ts">
  import { useSupporter } from '@/composables/useSupporter';
  import { ONE_TIME_PERKS } from '@/features/supporter/supporterPerks';
  import {
    calcOneTimeCharge,
    calcStripeFee,
    ONE_TIME_MAX,
    ONE_TIME_MIN,
    parseContributionAmount,
  } from '@/features/supporter/supporterPricing';
  import {
    SUPPORTER_LOGIN_LINK,
    useSupporterActions,
    type SupporterAuthState,
  } from '@/features/supporter/useSupporterActions';
  const props = defineProps<{ auth: SupporterAuthState }>();
  const { locale, t } = useI18n({ useScope: 'global' });
  const { checkoutPending } = useSupporter();
  const { pendingAction, actionError, startCheckout } = useSupporterActions();
  const { track } = useSupporterFunnelAnalytics();
  const customAmount = ref<string>(ONE_TIME_MIN.toFixed(2));
  const amountTouched = ref(false);
  const coverFees = ref(true);
  const numericAmount = computed(() => parseContributionAmount(customAmount.value));
  const isAmountInRange = computed(
    () => numericAmount.value >= ONE_TIME_MIN && numericAmount.value <= ONE_TIME_MAX
  );
  const isValid = computed(() => isAmountInRange.value && props.auth === 'signed_in');
  function normalizeAmount() {
    amountTouched.value = true;
    if (numericAmount.value > 0) {
      customAmount.value = numericAmount.value.toFixed(2);
    }
  }
  const currency = computed(
    () => new Intl.NumberFormat(locale.value || 'en-US', { style: 'currency', currency: 'USD' })
  );
  const formattedMinimum = computed(() => currency.value.format(ONE_TIME_MIN));
  const amountError = computed(() => {
    if (!amountTouched.value || isAmountInRange.value) return null;
    if (!Number.isFinite(numericAmount.value)) return t('page.supporter.one_time_invalid_error');
    return numericAmount.value < ONE_TIME_MIN
      ? t('page.supporter.one_time_min_error', { min: formattedMinimum.value })
      : t('page.supporter.one_time_max_error', { max: currency.value.format(ONE_TIME_MAX) });
  });
  const baseAmount = computed(() => numericAmount.value || ONE_TIME_MIN);
  const chargeAmount = computed(() =>
    coverFees.value ? calcOneTimeCharge(baseAmount.value) : baseAmount.value
  );
  const formattedFee = computed(() => currency.value.format(calcStripeFee(chargeAmount.value)));
  const giveLabel = computed(() =>
    t('page.supporter.one_time_give_cta', { total: currency.value.format(chargeAmount.value) })
  );
  function trackOfferClick(loginRequired: boolean) {
    track('support_offer_click', {
      offer_type: 'one_time',
      login_required: loginRequired ? 'yes' : 'no',
    });
  }
  function handleCheckout() {
    if (!isValid.value) return;
    trackOfferClick(false);
    void startCheckout({ mode: 'payment', amount: chargeAmount.value });
  }
</script>
