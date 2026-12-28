import type { TeamMapMember } from '@/features/maps/composables/useAppTeamMapPositions';
const MINUTE_MS = 60_000;
/** The words the marker and the team list both use for one teammate. */
export function useTeamPositionLabels() {
  const { t, locale } = useI18n({ useScope: 'global' });
  const relativeTime = computed(
    () => new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto', style: 'narrow' })
  );
  const ageLabel = (ageMs: number) => {
    const minutes = Math.floor(ageMs / MINUTE_MS);
    if (minutes < 1) return relativeTime.value.format(0, 'second');
    return relativeTime.value.format(-minutes, 'minute');
  };
  return {
    ageLabel,
    nameLabel: (member: Pick<TeamMapMember, 'id' | 'name'>) => member.name ?? member.id.slice(0, 6),
    positionLabel: (name: string, age: string) => t('maps.team_positions.marker', { name, age }),
  };
}
