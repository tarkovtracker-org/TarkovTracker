import { PLATE_POSITIONS } from '@/features/resources/armorPlates';
import type { ArmorPlate } from '@/features/resources/armorPlates';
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
