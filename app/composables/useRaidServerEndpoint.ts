import type { EftRaidServerEndpoint } from '@/utils/eftRaidServerEvidence';
const endpointByApp = new WeakMap<object, ShallowRef<EftRaidServerEndpoint | null>>();
/** Local ephemera separate from Pinia state, getters, action results, and Nuxt payloads. */
export function useRaidServerEndpoint(app = tryUseNuxtApp()) {
  if (!app) return shallowRef<EftRaidServerEndpoint | null>(null);
  const existing = endpointByApp.get(app);
  if (existing) return existing;
  const endpoint = shallowRef<EftRaidServerEndpoint | null>(null);
  endpointByApp.set(app, endpoint);
  return endpoint;
}
