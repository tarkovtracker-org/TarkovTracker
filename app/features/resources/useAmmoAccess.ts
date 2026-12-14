import type { AmmoRound } from '@/features/resources/ammoAvailability';
export function useAmmoAccess() {
  const { t } = useI18n({ useScope: 'global' });
  const traderLabels = computed(() => ({
    ready: t('page.ammo.trader_ready'),
    quest: t('page.ammo.trader_quest'),
    locked: t('page.ammo.locked'),
    unverified: t('page.ammo.unverified'),
  }));
  function traderText({ offer }: AmmoRound) {
    if (!offer) return t('page.ammo.no_cash');
    if (offer.status === 'loyalty') return t('page.ammo.trader_level', { level: offer.level });
    return traderLabels.value[offer.status];
  }
  function fleaText(row: AmmoRound) {
    if (row.fleaStatus === 'level') return t('page.ammo.flea_level', { level: row.fleaLevel });
    return row.fleaStatus === 'restricted' ? t('page.ammo.restricted') : t('page.ammo.flea');
  }
  return { traderText, fleaText };
}
