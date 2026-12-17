type AnalyticsPrimitive = boolean | number | string;
type AnalyticsParams = Record<string, AnalyticsPrimitive | null | undefined>;
type Clarity = ((...args: unknown[]) => void) & { q?: unknown[][] };
type Gtag = (...args: unknown[]) => void;
declare global {
  interface Window {
    __ttGoogleAnalyticsReady?: boolean;
    __ttMicrosoftClarityReady?: boolean;
    clarity?: Clarity;
    gtag?: Gtag;
  }
}
const sanitizeAnalyticsParams = (params: AnalyticsParams): Record<string, AnalyticsPrimitive> => {
  return Object.fromEntries(
    Object.entries(params).filter(
      (entry): entry is [string, AnalyticsPrimitive] => entry[1] !== null && entry[1] !== undefined
    )
  );
};
/**
 * A destination is ready once its flag is `true`. Before any boolean flag is set, its
 * queueing stub, if present, receives the event.
 */
const isDestinationReady = (readyFlag: unknown, queueingStub: unknown): boolean =>
  readyFlag === true || (typeof readyFlag !== 'boolean' && typeof queueingStub === 'function');
type AnalyticsDestination = {
  isReady: () => boolean;
  send: (eventName: string, params: Record<string, AnalyticsPrimitive>) => void;
};
// Clarity receives only the event name, never event parameters.
const ANALYTICS_DESTINATIONS: AnalyticsDestination[] = [
  {
    isReady: () => isDestinationReady(window.__ttGoogleAnalyticsReady, window.gtag),
    send: (eventName, params) => window.gtag?.('event', eventName, params),
  },
  {
    isReady: () => isDestinationReady(window.__ttMicrosoftClarityReady, window.clarity),
    send: (eventName) => window.clarity?.('event', eventName),
  },
];
export function useAnalyticsEvents(): {
  trackEvent: (eventName: string, params?: AnalyticsParams) => void;
} {
  const trackEvent = (eventName: string, params: AnalyticsParams = {}) => {
    if (!import.meta.client) return;
    const sanitizedParams = sanitizeAnalyticsParams(params);
    // Decide every destination before sending to any of them.
    ANALYTICS_DESTINATIONS.filter((destination) => destination.isReady()).forEach((destination) =>
      destination.send(eventName, sanitizedParams)
    );
  };
  return {
    trackEvent,
  };
}
