<template>
  <span hidden :data-progress-ready="progressReady"></span>
</template>
<script setup lang="ts">
  import { useAppInitialization } from '@/composables/useAppInitialization';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { eligibleLoyaltyOverrides, traderCatalogForMode } from '@/utils/traderProgress';
  const progressReady = useAppInitialization();
  const store = useTarkovStore();
  const metadata = useMetadataStore();
  // Finish a temporary override even when a quest or level change happens outside Traders.
  watchEffect(() => {
    if (!progressReady.value) return;
    const catalog = traderCatalogForMode(metadata, store.currentGameMode);
    if (!catalog) return;
    const progress = store.getCurrentProgressData();
    const eligible = eligibleLoyaltyOverrides(progress, catalog.traders, (id) =>
      store.getTraderReputation(id)
    );
    for (const trader of eligible) store.setTraderLoyaltyAuto(trader.id);
  });
</script>
