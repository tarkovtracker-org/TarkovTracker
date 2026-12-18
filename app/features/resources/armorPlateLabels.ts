import type { ArmorMaterial, PlatePosition, PlateSort } from '@/features/resources/armorPlates';
export const columnLabels: Record<PlateSort, string> = {
  effective: 'page.armor_plates.effective',
  kit: 'page.armor_plates.kit',
  trader: 'page.armor_plates.trader',
  weight: 'page.armor_plates.weight',
  durability: 'page.armor_plates.durability',
  movement: 'page.armor_plates.movement',
  turn: 'page.armor_plates.turn',
  ergonomics: 'page.armor_plates.ergonomics',
};
export const positionLabels: Record<PlatePosition, string> = {
  front: 'page.armor_plates.front',
  back: 'page.armor_plates.back',
  side: 'page.armor_plates.side',
};
export const materialLabels: Record<ArmorMaterial, string> = {
  Aluminium: 'page.armor_plates.aluminium',
  Aramid: 'page.armor_plates.aramid',
  ArmoredSteel: 'page.armor_plates.steel',
  Ceramic: 'page.armor_plates.ceramic',
  Combined: 'page.armor_plates.combined',
  Glass: 'page.armor_plates.glass',
  Titan: 'page.armor_plates.titanium',
  UHMWPE: 'page.armor_plates.uhmwpe',
};
