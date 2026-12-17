import { compactObject, readRecordRef, stringId } from '@/server/tarkov-json/records';
import { toTrustedGameLinkUrl } from '@/utils/externalUrl';
import { isGameDataString } from '@/utils/gameDataStrings';
import type { AdapterContext } from '@/server/tarkov-json/adapters/context';
export const catalogLink = (value: unknown): string | undefined =>
  isGameDataString(value) ? `@tt:link:${value.slice(4)}` : toTrustedGameLinkUrl(value);
export function adaptMapRef(value: unknown, context: AdapterContext) {
  const raw = readRecordRef(value, context.mapsById);
  if (!raw) return undefined;
  return compactObject({
    id: stringId(raw),
    name: typeof raw.name === 'string' ? raw.name : undefined,
  });
}
export function adaptTraderRef(value: unknown, context: AdapterContext) {
  const raw = readRecordRef(value, context.tradersById);
  if (!raw) return undefined;
  return compactObject({
    id: stringId(raw),
    name: typeof raw.name === 'string' ? raw.name : undefined,
    normalizedName: typeof raw.normalizedName === 'string' ? raw.normalizedName : undefined,
    imageLink: typeof raw.imageLink === 'string' ? raw.imageLink : undefined,
  });
}
export function adaptHideoutRef(value: unknown, context: AdapterContext) {
  const raw = readRecordRef(value, context.hideoutById);
  if (!raw) return undefined;
  return compactObject({
    id: stringId(raw),
    name: typeof raw.name === 'string' ? raw.name : undefined,
  });
}
export function adaptTaskRef(value: unknown, context: AdapterContext) {
  const id = stringId(value);
  if (!id) return undefined;
  const raw = context.tasksById?.get(id);
  return compactObject({
    id,
    name: typeof raw?.name === 'string' ? raw.name : undefined,
    wikiLink: catalogLink(raw?.wikiLink),
  });
}
