import type { TarkovItem } from '@/types/tarkov';
export const ARMOR_CLASSES = [6, 5, 4, 3, 2, 1] as const;
export const PLATE_POSITIONS = ['front', 'back', 'side'] as const;
export type ArmorClass = (typeof ARMOR_CLASSES)[number];
export type PlatePosition = (typeof PLATE_POSITIONS)[number];
// json.tarkov.dev/regular/items → data.armorMaterials, checked 2026-12-17.
// These are base material coefficients, not a guarantee of any individual repair result.
const MATERIALS = {
  Aluminium: { destructibility: 0.45, trader: [0.06, 0.1], kit: [0.055, 0.09] },
  Aramid: { destructibility: 0.1875, trader: [0.03, 0.07], kit: [0.025, 0.065] },
  ArmoredSteel: { destructibility: 0.525, trader: [0.01, 0.03], kit: [0.005, 0.025] },
  Ceramic: { destructibility: 0.6, trader: [0.17, 0.22], kit: [0.155, 0.2] },
  Combined: { destructibility: 0.375, trader: [0.1, 0.15], kit: [0.09, 0.14] },
  Glass: { destructibility: 0.6, trader: [0.23, 0.42], kit: [0.21, 0.38] },
  Titan: { destructibility: 0.4125, trader: [0.06, 0.1], kit: [0.055, 0.09] },
  UHMWPE: { destructibility: 0.3375, trader: [0.01, 0.03], kit: [0.005, 0.025] },
} as const;
export type ArmorMaterial = keyof typeof MATERIALS;
type RepairRange = readonly [number, number];
const ARMOR_PLATE_CLASSIFIER = 'armorPlate';
type PlateItem = TarkovItem & { weight?: number };
export interface ArmorPlate {
  id: string;
  name: string;
  armorClass: ArmorClass;
  material?: ArmorMaterial;
  positions: PlatePosition[];
  durability?: number;
  effective?: number;
  weight?: number;
  movement?: number;
  turn?: number;
  ergonomics?: number;
  kit?: RepairRange;
  trader?: RepairRange;
}
const classValue = (value: unknown): value is ArmorClass =>
  (ARMOR_CLASSES as readonly unknown[]).includes(value);
const materialValue = (value: unknown): ArmorMaterial | undefined =>
  typeof value === 'string' && Object.hasOwn(MATERIALS, value)
    ? (value as ArmorMaterial)
    : undefined;
const numeric = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const finitePositive = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
const ZONE_MARKERS: Record<PlatePosition, RegExp> = {
  front: /(?:^|_)(?:chest|front)(?:_|$)/i,
  back: /(?:^|_)back(?:_|$)/i,
  side: /(?:^|_)side(?:_|$)/i,
};
function platePositions(zones: unknown): PlatePosition[] {
  if (!Array.isArray(zones)) return [];
  const keys = zones.filter((zone): zone is string => typeof zone === 'string');
  return PLATE_POSITIONS.filter((position) => keys.some((key) => ZONE_MARKERS[position].test(key)));
}
function plateStats(item: PlateItem, properties: NonNullable<TarkovItem['properties']>) {
  const durability = finitePositive(properties.durability);
  const material = materialValue(properties.material);
  const stats = material ? MATERIALS[material] : undefined;
  return {
    material,
    durability,
    effective: stats && durability !== undefined ? durability / stats.destructibility : undefined,
    weight: finitePositive(item.weight),
    movement: numeric(properties.speedPenalty),
    turn: numeric(properties.turnPenalty),
    ergonomics: numeric(properties.ergoPenalty),
    kit: stats?.kit,
    trader: stats?.trader,
  };
}
function toArmorPlate(item: PlateItem): ArmorPlate | undefined {
  const properties = item.properties;
  if (!item.types?.includes(ARMOR_PLATE_CLASSIFIER) || !properties || !classValue(properties.class))
    return;
  return {
    id: item.id,
    name: item.name || item.shortName || item.id,
    armorClass: properties.class,
    positions: platePositions(properties.zones),
    ...plateStats(item, properties),
  };
}
export function armorPlates(items: readonly TarkovItem[]): ArmorPlate[] {
  return items.map(toArmorPlate).filter((plate): plate is ArmorPlate => plate !== undefined);
}
interface ArmorCatalogScope {
  itemsFullLoaded: boolean;
  itemsLanguage: string | null;
  itemsGameMode: string | null;
}
export function isCurrentArmorCatalog(scope: ArmorCatalogScope, language: string, mode: string) {
  return scope.itemsFullLoaded && scope.itemsLanguage === language && scope.itemsGameMode === mode;
}
export const PLATE_SORTS = [
  'effective',
  'kit',
  'trader',
  'weight',
  'durability',
  'movement',
  'turn',
  'ergonomics',
] as const;
export type PlateSort = (typeof PLATE_SORTS)[number];
const rangeMidpoint = (range?: RepairRange) => (range ? (range[0] + range[1]) / 2 : undefined);
function sortValue(plate: ArmorPlate, metric: PlateSort) {
  if (metric === 'kit' || metric === 'trader') return rangeMidpoint(plate[metric]);
  return plate[metric];
}
export const plateSortAscending = (metric: PlateSort) =>
  ['kit', 'trader', 'weight'].includes(metric);
function compareStats(first: number | undefined, second: number | undefined, direction: number) {
  if (first === second) return 0;
  if (first === undefined) return 1;
  if (second === undefined) return -1;
  return (first - second) * direction;
}
export function sortArmorPlates(
  plates: readonly ArmorPlate[],
  metric: PlateSort,
  reverse: boolean,
  locale: string
) {
  const direction = plateSortAscending(metric) !== reverse ? 1 : -1;
  const names = new Intl.Collator(locale);
  return [...plates].sort(
    (a, b) =>
      compareStats(sortValue(a, metric), sortValue(b, metric), direction) ||
      names.compare(a.name, b.name) ||
      (a.id < b.id ? -1 : Number(a.id !== b.id))
  );
}
function bestMetricValue(plates: readonly ArmorPlate[], metric: PlateSort) {
  const direction = plateSortAscending(metric) ? 1 : -1;
  return plates.reduce<number | undefined>((best, plate) => {
    const value = sortValue(plate, metric);
    return compareStats(value, best, direction) < 0 ? value : best;
  }, undefined);
}
export function bestArmorPlateValues(plates: readonly ArmorPlate[]) {
  return new Map(PLATE_SORTS.map((metric) => [metric, bestMetricValue(plates, metric)]));
}
export function hasBestArmorPlateValue(
  plate: ArmorPlate,
  metric: PlateSort,
  best: ReadonlyMap<PlateSort, number | undefined>
) {
  const value = sortValue(plate, metric);
  return value !== undefined && value === best.get(metric);
}
