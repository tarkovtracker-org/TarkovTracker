const LAB_ID = '5b0fc42d86f7744a585f9105';
const DARK_LAB_ID = '6a294a5b5eb5f9a1700417b7';
export type LabLights = 'on' | 'off';
/**
 * The Lab and The Lab (Dark) share one map, so an objective listed for only one of them has to say
 * which. A dark-only listing next to other maps is not a rule about the lights and stays unmarked.
 */
export const getLabLights = (maps: { id: string }[] | undefined): LabLights | null => {
  const ids = new Set((maps ?? []).map((map) => map.id));
  if (ids.has(LAB_ID)) return ids.has(DARK_LAB_ID) ? null : 'on';
  return ids.size === 1 && ids.has(DARK_LAB_ID) ? 'off' : null;
};
export const LAB_LIGHTS_ICONS: Record<LabLights, string> = {
  on: 'i-mdi-lightbulb-on-outline',
  off: 'i-mdi-lightbulb-off-outline',
};
