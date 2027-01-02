// Verified 4x2 and rotated 2x4 features: text identical and artwork effectively identical.
// These are scanner presentation groups only, never game-ID aliases.
const crateIds = new Set(['6a3567f687d90a0deb066c1b', '6a4fa628b4831242f306e8cd']);
export const visualGroupOf = (itemId: string): string | undefined =>
  crateIds.has(itemId) ? 'black-division-gear-crate' : undefined;
export function untrackedVisualGroup(itemId: string, tracked?: ReadonlySet<string>): boolean {
  return Boolean(visualGroupOf(itemId) && tracked && [...crateIds].every((id) => !tracked.has(id)));
}
