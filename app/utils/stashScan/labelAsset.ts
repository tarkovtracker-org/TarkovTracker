import { decodeScanJsonObject } from '@/utils/stashScan/indexCodec';
import { scanError, type ScanItem } from '@/utils/stashScan/types';
import type { LabelTemplate } from '@tarkovtracker/rateye-ts';
// Existing Tarkov.dev "Weapon" category: the items whose grid footprint changes in game.
const WEAPON_CATEGORY = '5422acb9af1c889c16000029';
type Row = [itemId: string, label: string, textWidth: number, scale: number, values: string];
export const resizableItemIds = (items: readonly ScanItem[]): Set<string> =>
  new Set(
    items.filter((item) => item.categoryIds?.includes(WEAPON_CATEGORY)).map((item) => item.id)
  );
const toBase64 = (values: Int8Array): string =>
  btoa(String.fromCharCode(...new Uint8Array(values.buffer, values.byteOffset, values.length)));
const fromBase64 = (text: string): Int8Array =>
  Int8Array.from(atob(text), (character) => character.charCodeAt(0));
/** Offline builder output. Preset entries draw their base short name, without " Default". */
export function encodeLabelAsset(templates: LabelTemplate[]): Uint8Array {
  const rows: Row[] = templates.map(({ itemId, label, textWidth, text }) => [
    itemId,
    label.replace(/ Default$/, ''),
    textWidth,
    text.scale,
    toBase64(text.values),
  ]);
  return new TextEncoder().encode(JSON.stringify({ version: 1, templates: rows }));
}
function validRow(row: unknown): row is Row {
  if (!Array.isArray(row) || row.length !== 5) return false;
  const [itemId, label, textWidth, scale, values] = row;
  return (
    [itemId, label, values].every((value) => typeof value === 'string') &&
    Number.isInteger(textWidth) &&
    Number.isFinite(scale)
  );
}
function decodeRow(row: unknown): LabelTemplate {
  if (!validRow(row)) throw scanError('catalog_invalid');
  const [itemId, label, textWidth, scale, values] = row;
  return { itemId, label, textWidth, text: { scale, values: fromBase64(values) } };
}
export function decodeLabelAsset(bytes: Uint8Array): LabelTemplate[] {
  const { version, templates } = decodeScanJsonObject(bytes);
  if (version !== 1 || !Array.isArray(templates) || templates.length > 20_000)
    throw scanError('catalog_invalid');
  return templates.map(decodeRow);
}
