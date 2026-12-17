const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  return Object.prototype.toString.call(value) === '[object Object]';
};
/** Distinct values can only be deeply equal when neither is null and both share a `typeof`. */
const comparableValues = (a: unknown, b: unknown): boolean =>
  a !== null && b !== null && typeof a === typeof b;
/** Visits every index, including holes, so a hole differs from a defined value. */
const everyIndexEqual = (a: unknown[], b: unknown[]): boolean => {
  for (let i = 0; i < a.length; i += 1) {
    if (!deepEqual(a[i], b[i])) return false;
  }
  return true;
};
const arraysEqual = (a: unknown, b: unknown): boolean =>
  Array.isArray(a) && Array.isArray(b) && a.length === b.length && everyIndexEqual(a, b);
const ownEntriesEqual = (a: Record<string, unknown>, b: Record<string, unknown>): boolean => {
  const aKeys = Object.keys(a);
  return (
    aKeys.length === Object.keys(b).length &&
    aKeys.every((key) => Object.prototype.hasOwnProperty.call(b, key) && deepEqual(a[key], b[key]))
  );
};
const plainObjectsEqual = (a: unknown, b: unknown): boolean =>
  isPlainObject(a) && isPlainObject(b) && ownEntriesEqual(a, b);
/** An array only equals an array; other values compare as plain objects or not at all. */
const structurallyEqual = (a: unknown, b: unknown): boolean =>
  Array.isArray(a) || Array.isArray(b) ? arraysEqual(a, b) : plainObjectsEqual(a, b);
export const deepEqual = (a: unknown, b: unknown): boolean =>
  a === b || (comparableValues(a, b) && structurallyEqual(a, b));
