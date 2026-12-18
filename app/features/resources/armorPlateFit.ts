import { PLATE_POSITIONS } from '@/features/resources/armorPlates';
import type { ArmorPlate, PlatePosition } from '@/features/resources/armorPlates';
import type { TarkovItem } from '@/types/tarkov';
interface PlateSlot {
  nameId: string;
  allowedPlates: string[];
}
function plateSlot(value: unknown): value is PlateSlot {
  if (!value || typeof value !== 'object') return false;
  const slot = value as Partial<PlateSlot>;
  return typeof slot.nameId === 'string' && Array.isArray(slot.allowedPlates);
}
function slots(item: TarkovItem | undefined): PlateSlot[] {
  const value = item?.properties?.armorSlots;
  return Array.isArray(value) ? value.filter(plateSlot) : [];
}
function slotPosition(slot: PlateSlot) {
  return PLATE_POSITIONS.find((position) =>
    slot.nameId.toLowerCase().split('_').includes(position)
  );
}
function gearName(item: TarkovItem) {
  return item.name || item.shortName || item.id;
}
export function carrierOptions(items: readonly TarkovItem[], locale: string) {
  const names = new Intl.Collator(locale);
  return items
    .filter((item) => slots(item).some((slot) => slot.allowedPlates.length && slotPosition(slot)))
    .map((item) => ({ id: item.id, name: gearName(item) }))
    .sort((a, b) => names.compare(a.name, b.name));
}
export function compatibleArmorPlates(plates: readonly ArmorPlate[], carrier: TarkovItem) {
  const carrierSlots = slots(carrier);
  return plates.flatMap((plate) => {
    const positions = PLATE_POSITIONS.filter((position) =>
      carrierSlots.some(
        (slot) => slotPosition(slot) === position && slot.allowedPlates.includes(plate.id)
      )
    );
    return positions.length ? [{ ...plate, positions }] : [];
  });
}
type PlatePlacements = Map<string, Set<PlatePosition>>;
function indexSlot(fit: PlatePlacements, slot: PlateSlot) {
  const position = slotPosition(slot);
  if (!position) return;
  for (const id of slot.allowedPlates) {
    const positions = fit.get(id) ?? new Set<PlatePosition>();
    positions.add(position);
    fit.set(id, positions);
  }
}
export function withCatalogPlatePositions(
  plates: readonly ArmorPlate[],
  items: readonly TarkovItem[]
) {
  // Zone display labels may be translated; carrier slot IDs and allowed plate IDs are stable.
  const fit: PlatePlacements = new Map();
  items.forEach((item) => slots(item).forEach((slot) => indexSlot(fit, slot)));
  return plates.map((plate) => {
    const known = fit.get(plate.id);
    return known
      ? { ...plate, positions: PLATE_POSITIONS.filter((position) => known.has(position)) }
      : plate;
  });
}
