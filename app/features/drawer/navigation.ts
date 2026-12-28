const SETTINGS_ROUTE_PATHS = new Set([
  '/settings',
  '/account',
  '/progression',
  '/prestige',
  '/preferences',
]);
const SECTION_ROUTE_PATHS = new Set(['/resources', '/tasks', '/traders']);
/** Sub-pages with their own drawer entry, so their section entry stays inactive there. */
const OWN_ENTRY_ROUTE_PATHS = new Set(['/tasks/maps']);
const normalizeRoutePath = (path: string): string => path.replace(/\/+$/, '') || '/';
const isSectionRouteActive = (targetPath: string, routePath: string): boolean =>
  routePath === targetPath ||
  (routePath.startsWith(`${targetPath}/`) &&
    !OWN_ENTRY_ROUTE_PATHS.has(normalizeRoutePath(routePath)));
export const isNavigationRouteActive = (
  targetPath: string | null | undefined,
  routePath: string
): boolean => {
  if (!targetPath) {
    return false;
  }
  if (targetPath === '/settings') {
    return SETTINGS_ROUTE_PATHS.has(routePath);
  }
  // Section entries stay highlighted on their sub-pages, such as the task views.
  if (SECTION_ROUTE_PATHS.has(targetPath)) {
    return isSectionRouteActive(targetPath, routePath);
  }
  if (OWN_ENTRY_ROUTE_PATHS.has(targetPath)) {
    return normalizeRoutePath(routePath) === targetPath;
  }
  return routePath === targetPath;
};
/**
 * Image icons keep their own artwork colors, so opacity carries the inactive and hover states for
 * them; icon-font glyphs also follow the text color.
 */
export const getDrawerIconClass = (isActive: boolean): string =>
  isActive
    ? 'transition-opacity'
    : 'opacity-75 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100';
/** Shared row states: a fill marks the current page, a fainter fill marks hover. */
export const getDrawerRowClass = (isActive: boolean): string =>
  isActive
    ? 'bg-surface-800 text-highlighted'
    : 'text-muted hover:bg-state-hover hover:text-highlighted';
