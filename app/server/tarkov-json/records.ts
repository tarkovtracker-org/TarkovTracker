export type JsonRecord = Record<string, unknown>;
export const isJsonRecord = (value: unknown): value is JsonRecord => {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
};
export const toRecordArray = (value: unknown): JsonRecord[] => {
  if (Array.isArray(value)) return value.filter(isJsonRecord);
  if (isJsonRecord(value)) return Object.values(value).filter(isJsonRecord);
  return [];
};
export const toLookup = (value: unknown): Map<string, JsonRecord> => {
  const entries = toRecordArray(value)
    .map((entry) => [typeof entry.id === 'string' ? entry.id : null, entry] as const)
    .filter((entry): entry is readonly [string, JsonRecord] => Boolean(entry[0]));
  return new Map(entries);
};
export const compactObject = <T extends JsonRecord>(value: T): T => {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
};
export const stringId = (value: unknown): string | undefined => {
  if (typeof value === 'string') return value;
  if (isJsonRecord(value) && typeof value.id === 'string') return value.id;
  return undefined;
};
export const readRecordRef = (
  value: unknown,
  ...lookups: Array<Map<string, JsonRecord> | undefined>
) => {
  if (isJsonRecord(value)) return value;
  if (typeof value === 'string') {
    for (const lookup of lookups) {
      const record = lookup?.get(value);
      if (record) return record;
    }
    return { id: value };
  }
  return undefined;
};
export const onlyIfPopulated = <T>(items: T[]): T[] | undefined =>
  items.length > 0 ? items : undefined;
export const asString = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;
export const asNumber = (value: unknown): number | undefined =>
  typeof value === 'number' ? value : undefined;
export const asBoolean = (value: unknown): boolean | undefined =>
  typeof value === 'boolean' ? value : undefined;
/** Adapts a truthy upstream value; falsy values stay absent. */
export const ifTruthy = <T>(value: unknown, adapt: (value: unknown) => T): T | undefined =>
  value ? adapt(value) : undefined;
/** Maps an upstream array; any other value stays absent. */
export const mapArray = <T>(value: unknown, adapt: (entry: unknown) => T): T[] | undefined =>
  Array.isArray(value) ? value.map((entry) => adapt(entry)) : undefined;
