<template>
  <div class="grid grid-cols-2 items-end gap-x-3 gap-y-2">
    <label v-if="hasLoyalty" class="text-surface-200 grid min-w-0 gap-1 text-sm">
      {{ $t('page.dashboard.traders.loyalty_level') }}
      <select
        :value="pending ?? level"
        class="bg-surface-900 border-surface-600 focus-visible:ring-primary-400 min-h-11 rounded-md border px-2 text-base focus-visible:ring-2 focus-visible:outline-none"
        @keydown.esc="cancel"
        @change="updateLevel"
      >
        <option v-for="option in loyaltyLevels" :key="option" :value="option">
          {{ $t('page.dashboard.traders.loyalty_short', { level: option }) }}
        </option>
      </select>
    </label>
    <label v-if="hasReputation" class="text-surface-200 grid min-w-0 gap-1 text-sm">
      {{ $t(reputationLabelKey) }}
      <input
        v-model="draft"
        type="text"
        inputmode="decimal"
        class="bg-surface-900 border-surface-600 focus-visible:ring-primary-400 aria-invalid:border-error-500 min-h-11 w-full min-w-0 rounded-md border px-2 text-base tabular-nums focus-visible:ring-2 focus-visible:outline-none"
        :aria-invalid="Boolean(error)"
        :aria-describedby="error ? feedbackId : undefined"
        @keydown.esc.prevent="discardDraft"
        @input="onReputationInput"
        @blur="commitReputation"
        @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
      />
    </label>
    <p
      v-if="hasReputation && editionBonus"
      data-edition-bonus
      class="text-surface-300 col-span-full text-xs"
    >
      {{ $t('page.dashboard.traders.edition_bonus', { value: editionBonus.toFixed(2) }) }}
    </p>
    <TraderLoyaltyPrompt
      v-if="pending !== null"
      :pending="pending"
      :minimum="minimum"
      :reputation="reputation"
      :needs-rep="needsRep"
      :needs-pmc="needsPmc"
      :required-pmc="tier?.requiredPlayerLevel"
      :commerce="tier?.requiredCommerce"
      :removals="removals"
      @apply="applyLevel"
      @cancel="cancel"
    />
    <div
      v-else-if="hasLoyalty"
      class="text-surface-300 col-span-full flex flex-wrap items-center gap-x-2 text-xs"
    >
      <span>{{ loyaltyHint }}</span>
      <button
        v-if="!automaticLoyalty"
        type="button"
        data-resume
        class="text-primary-400 light:text-primary-800 min-h-8 font-semibold hover:underline"
        @click="resume"
      >
        {{ $t('page.dashboard.traders.resume_loyalty') }}
      </button>
    </div>
    <div class="col-span-full flex flex-wrap items-center justify-between gap-x-2">
      <label v-if="hasReputation" class="text-surface-200 flex min-h-11 items-center gap-2 text-xs">
        <input
          type="checkbox"
          class="accent-primary-500 size-4"
          :checked="questReputationTracking"
          @change="updateQuestReputationTracking"
        />
        {{ $t('page.dashboard.traders.track_quest_reputation') }}
      </label>
      <span
        :id="feedbackId"
        role="status"
        class="text-surface-300 text-xs"
        :class="{ 'text-error-500': error }"
      >
        {{ feedback }}
      </span>
    </div>
  </div>
</template>
<script setup lang="ts">
  import {
    hasTraderLoyalty,
    hasTraderReputation,
    traderReputationMinimum,
  } from '@/features/dashboard/traderStanding';
  import TraderLoyaltyPrompt from '@/features/traders/TraderLoyaltyPrompt.vue';
  import { useTarkovStore } from '@/stores/useTarkov';
  import {
    earnedLoyalty,
    tracksQuestReputation,
    usesAutomaticTraderLoyalty,
  } from '@/utils/traderProgress';
  import type { Trader } from '@/types/tarkov';
  const props = defineProps<{ trader: Trader }>();
  const { t } = useI18n({ useScope: 'global' });
  const tarkovStore = useTarkovStore();
  const hasLoyalty = computed(() => hasTraderLoyalty(props.trader));
  const hasReputation = computed(() => hasTraderReputation(props.trader));
  const reputationLabelKey = computed(() =>
    hasLoyalty.value ? 'page.dashboard.traders.reputation' : 'page.dashboard.traders.scav_karma'
  );
  const level = computed(() => tarkovStore.getTraderLevel(props.trader.id));
  const reputation = computed(() => tarkovStore.getTraderReputation(props.trader.id) ?? 0);
  const editionBonus = computed(() => tarkovStore.getTraderEditionBonus(props.trader.id));
  const savedStanding = computed(
    () => tarkovStore.getCurrentProgressData().traders[props.trader.id]
  );
  const automaticLoyalty = computed(() => usesAutomaticTraderLoyalty(savedStanding.value));
  const questReputationTracking = computed(() => tracksQuestReputation(savedStanding.value));
  const loyaltyLevels = computed(() =>
    props.trader.levels?.length
      ? props.trader.levels.map((entry) => entry.level).toSorted((a, b) => a - b)
      : [1, 2, 3, 4]
  );
  const feedbackId = useId();
  // Quest rewards keep adding standing past max loyalty (about 24 at most today). Larger input is a
  // typo, and values from 1e21 up would render in exponent notation the parser cannot read back.
  const MAX_REPUTATION = 1000;
  const pending = ref<number | null>(null);
  const tier = computed(() => props.trader.levels?.find((entry) => entry.level === pending.value));
  const minimum = computed(() => traderReputationMinimum(props.trader, pending.value ?? 1));
  const needsRep = computed(
    () => hasReputation.value && reputation.value < minimum.value && (pending.value ?? 1) > 1
  );
  const needsPmc = computed(
    () => (tier.value?.requiredPlayerLevel ?? 1) > tarkovStore.playerLevel()
  );
  const calculatedFor = (rep: number) =>
    earnedLoyalty(props.trader, tarkovStore.playerLevel(), rep);
  const calculated = computed(() => calculatedFor(reputation.value));
  const loyaltyHint = computed(() => {
    if (automaticLoyalty.value) return t('page.dashboard.traders.loyalty_calculated');
    if (savedStanding.value?.resumeOnEligibility)
      return t('page.dashboard.traders.loyalty_temporary', { level: level.value });
    return t('page.dashboard.traders.loyalty_manual', { level: calculated.value });
  });
  const removals = computed(() =>
    pending.value === null ? 0 : tarkovStore.previewTraderLevel(props.trader.id, pending.value)
  );
  function cancel() {
    pending.value = null;
  }
  watch([level, reputation, () => tarkovStore.playerLevel()], cancel);
  const draft = ref(reputation.value.toFixed(2));
  const draftBase = ref<number | null>(null);
  const error = ref(false);
  const updated = ref(false);
  const feedback = computed(() => {
    if (error.value) return t('page.dashboard.traders.rep_invalid');
    return updated.value ? t('page.dashboard.traders.standing_saved') : '';
  });
  watch(reputation, (value) => {
    const formatted = value.toFixed(2);
    if (draftBase.value !== null || draft.value === formatted) return;
    draft.value = formatted;
    clearFeedback();
  });
  function clearFeedback() {
    error.value = false;
    updated.value = false;
  }
  function onReputationInput() {
    cancel();
    draftBase.value ??= reputation.value;
    clearFeedback();
  }
  function discardDraft() {
    draftBase.value = null;
    draft.value = reputation.value.toFixed(2);
    clearFeedback();
  }
  function resume() {
    cancel();
    tarkovStore.setTraderLoyaltyAuto(props.trader.id);
    updated.value = true;
  }
  const needsConfirmation = computed(() =>
    Boolean(needsRep.value || needsPmc.value || tier.value?.requiredCommerce || removals.value)
  );
  function updateLevel(event: Event) {
    clearFeedback();
    const next = Number((event.target as HTMLSelectElement).value);
    if (next === level.value) return cancel();
    pending.value = next;
    if (needsConfirmation.value) return;
    applyLevel(false);
  }
  function correctToMinimum() {
    const target = minimum.value;
    applyReputationEdit(target, reputation.value);
    return calculatedFor(target);
  }
  function applyLevel(correct: boolean) {
    const next = pending.value;
    if (next === null) return;
    const earned = correct ? correctToMinimum() : calculated.value;
    tarkovStore.setTraderLevel(props.trader.id, next, next > earned);
    if (next === earned) return resume();
    cancel();
    updated.value = true;
  }
  function updateQuestReputationTracking(event: Event) {
    const enabled = (event.target as HTMLInputElement).checked;
    clearFeedback();
    tarkovStore.setQuestReputationTracking(props.trader.id, reputation.value, enabled);
    updated.value = true;
  }
  function parseReputation(text: string): number | null {
    const normalized = text.trim().replace(',', '.');
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
    const value = Number(normalized);
    if (!Number.isFinite(value) || value > MAX_REPUTATION) return null;
    return Number(Math.max(-10, value).toFixed(2));
  }
  function commitReputation() {
    const base = draftBase.value;
    if (base === null) return;
    draftBase.value = null;
    const value = parseReputation(draft.value);
    if (value === null) {
      error.value = true;
      return;
    }
    applyReputationEdit(value, base);
  }
  function applyReputationEdit(value: number, base: number) {
    if (value === base || value === reputation.value) {
      draft.value = reputation.value.toFixed(2);
      return;
    }
    tarkovStore.correctTraderReputation(props.trader.id, value);
    draft.value = value.toFixed(2);
    updated.value = true;
  }
</script>
