/**
 * Scroll behavior for scripted scrolling. An explicit `behavior: 'smooth'` ignores the stylesheet's
 * reduced-motion rule, so scripted scrolls have to read the preference themselves.
 */
export const preferredScrollBehavior = (): ScrollBehavior =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
