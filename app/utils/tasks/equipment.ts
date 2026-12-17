import type {
  ObjectiveEquipment,
  TarkovItem,
  RequiredKeyGroup,
  TaskObjective,
} from '@/types/tarkov';
import { toTrustedGameLinkUrl } from '@/utils/externalUrl';
import { buildItemImageUrl, buildItemPageUrl } from '@/utils/tarkovUrls';
export function distinctObjectiveItems(items: readonly (TarkovItem | undefined)[]): TarkovItem[] {
  const seen = new Set<string>();
  return items.filter((item): item is TarkovItem => {
    if (!item?.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}
/** Flatten only for item presentation; the stored objective retains its equipment groups. */
export function objectiveEquipmentItems(value: ObjectiveEquipment | undefined): TarkovItem[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value.flat() : [value];
}
/** Hydrate leaves without changing alternatives, conjunctions, empty groups or unknown refs. */
export function mapObjectiveEquipment(
  value: ObjectiveEquipment,
  pick: (item: TarkovItem) => TarkovItem
): ObjectiveEquipment {
  return Array.isArray(value)
    ? value.map((entry) => (Array.isArray(entry) ? entry.map(pick) : pick(entry)))
    : pick(value);
}
const BACKGROUND_CLASS_MAP: Record<string, string> & { default: string } = {
  violet: 'bg-rarity-violet',
  grey: 'bg-rarity-grey',
  yellow: 'bg-rarity-yellow',
  orange: 'bg-rarity-orange',
  green: 'bg-rarity-green',
  red: 'bg-rarity-red',
  black: 'bg-rarity-black',
  blue: 'bg-rarity-blue',
  default: 'bg-rarity-default',
};
const getItemIcon = (item?: TarkovItem | null) =>
  item?.iconLink || item?.image512pxLink || item?.image8xLink;
const getItemPreview = (item?: TarkovItem) =>
  item?.image512pxLink || item?.image8xLink || item?.iconLink;
export const getItemDisplayIcon = (item?: TarkovItem | null) =>
  getItemIcon(item?.properties?.defaultPreset) || getItemIcon(item);
export const getKeyIconSrc = (key: TarkovItem): string =>
  getItemDisplayIcon(key) || buildItemImageUrl(key.id, 'icon');
export const getKeyPreviewSrc = (key: TarkovItem): string =>
  getItemPreview(key.properties?.defaultPreset) ||
  getItemPreview(key) ||
  buildItemImageUrl(key.id, '512');
export const getKeyBackgroundClass = (key: TarkovItem): string =>
  BACKGROUND_CLASS_MAP[(key.backgroundColor || 'default').toLowerCase()] ??
  BACKGROUND_CLASS_MAP.default;
export const getKeyDevUrl = (key: TarkovItem): string =>
  toTrustedGameLinkUrl(key.link) ?? buildItemPageUrl(key.id);
export const getKeyPrimaryUrl = (key: TarkovItem): string =>
  toTrustedGameLinkUrl(key.wikiLink) ?? getKeyDevUrl(key);
const dedupeItems = (items: TarkovItem[]): TarkovItem[] => {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (!item?.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
};
const dedupeMaps = (
  maps: TaskObjective['maps']
): NonNullable<RequiredKeyGroup['maps']> | undefined => {
  if (!maps?.length) return undefined;
  const seen = new Set<string>();
  return maps.filter((map) => {
    if (!map?.id || seen.has(map.id)) return false;
    seen.add(map.id);
    return true;
  });
};
const buildGroupSignature = (group: RequiredKeyGroup): string => {
  const mapSignature =
    group.maps
      ?.map((map) => map.id)
      .sort()
      .join(',') ?? '';
  const keySignature = group.keys
    .map((key) => key.id)
    .sort()
    .join(',');
  return `${group.anyOf === true ? 'any' : 'all'}|${mapSignature}|${keySignature}`;
};
export const buildRequiredKeysFromObjectives = (
  objectives?: TaskObjective[]
): RequiredKeyGroup[] => {
  if (!objectives?.length) return [];
  const requiredGroups: RequiredKeyGroup[] = [];
  const requiredGroupSignatures = new Set<string>();
  const optionalGroupsBySignature = new Map<string, RequiredKeyGroup>();
  objectives.forEach((objective) => {
    const objectiveMaps = dedupeMaps(objective.maps);
    const keyMatrix = (objective.requiredKeys ?? [])
      .map((keyGroup) => dedupeItems(keyGroup))
      .filter((keyGroup) => keyGroup.length > 0);
    if (!keyMatrix.length) return;
    const isOptional = objective.optional === true;
    for (const innerGroup of keyMatrix) {
      const keyGroup: RequiredKeyGroup = {
        keys: innerGroup,
        maps: objectiveMaps,
        optional: isOptional,
        anyOf: innerGroup.length > 1,
      };
      const groupSignature = buildGroupSignature(keyGroup);
      if (keyGroup.optional) {
        if (
          requiredGroupSignatures.has(groupSignature) ||
          optionalGroupsBySignature.has(groupSignature)
        ) {
          continue;
        }
        optionalGroupsBySignature.set(groupSignature, keyGroup);
        continue;
      }
      if (requiredGroupSignatures.has(groupSignature)) continue;
      requiredGroupSignatures.add(groupSignature);
      requiredGroups.push(keyGroup);
      optionalGroupsBySignature.delete(groupSignature);
    }
  });
  return [...requiredGroups, ...Array.from(optionalGroupsBySignature.values())];
};
