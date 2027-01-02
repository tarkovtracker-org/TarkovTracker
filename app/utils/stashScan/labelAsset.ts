import { textHeight, textWidthFor, type LabelTemplate } from '@tarkovtracker/rateye-ts';
import { decodeScanJsonObject, validScale } from '@/utils/stashScan/indexCodec';
import { scanError, type ScanItem } from '@/utils/stashScan/types';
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
const LABEL_WIDTHS: ReadonlySet<number> = new Set([1, 2, 3].map(textWidthFor));
function validNames(itemId: unknown, label: unknown): boolean {
  if (typeof itemId !== 'string' || typeof label !== 'string') return false;
  return /^[a-f0-9]{24}$/.test(itemId) && label.length > 0 && label.length <= 256;
}
function validShape(textWidth: unknown, scale: unknown): boolean {
  return LABEL_WIDTHS.has(textWidth as number) && validScale(scale as number);
}
function validRow(row: unknown): row is Row {
  if (!Array.isArray(row) || row.length !== 5) return false;
  const [itemId, label, textWidth, scale, values] = row;
  return validNames(itemId, label) && validShape(textWidth, scale) && typeof values === 'string';
}
/** The text vector must be valid base64 of exactly one value per template pixel. */
function decodeValues(encoded: string, textWidth: number): Int8Array {
  let values: Int8Array;
  try {
    values = fromBase64(encoded);
  } catch {
    throw scanError('catalog_invalid');
  }
  if (values.length !== textWidth * textHeight()) throw scanError('catalog_invalid');
  return values;
}
function decodeRow(row: unknown): LabelTemplate {
  if (!validRow(row)) throw scanError('catalog_invalid');
  const [itemId, label, textWidth, scale, values] = row;
  return { itemId, label, textWidth, text: { scale, values: decodeValues(values, textWidth) } };
}
export function decodeLabelAsset(bytes: Uint8Array): LabelTemplate[] {
  const { version, templates } = decodeScanJsonObject(bytes);
  if (version !== 1 || !Array.isArray(templates) || templates.length > 20_000)
    throw scanError('catalog_invalid');
  return templates.map(decodeRow);
}
