import { enableAutoUnmount } from '@vue/test-utils';
import 'fake-indexeddb/auto';
import { afterAll, afterEach, vi } from 'vitest';
import { createBlock, createVNode } from 'vue';
// DOM emulators omit Web Locks. Preserve asynchronous, exclusive FIFO acquisition in tests.
if (typeof navigator !== 'undefined') {
  const queues = new Map<string, Promise<unknown>>();
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: (name: string, _options: LockOptions, callback: () => unknown) => {
        const result = (queues.get(name) ?? Promise.resolve()).then(callback);
        queues.set(
          name,
          result.catch(() => {})
        );
        return result;
      },
    },
  });
}
// ponytail: Vue hardcodes this experimental-Suspense notice (console.info, gated only on
// non-prod) and Vitest's isolated forked workers reload Vue per file, so it spams every run.
// Drop just that one line; pass everything else through.
for (const method of ['info', 'log'] as const) {
  const original = console[method].bind(console);
  console[method] = (...args: unknown[]) => {
    if (typeof args[0] === 'string' && args[0].includes('<Suspense> is an experimental feature')) {
      return;
    }
    original(...args);
  };
}
type FetchInput = string | Request | URL;
type MockFetchResponse =
  | { data: { playerLevels: unknown[] } }
  | { data: { hideoutStations: unknown[] } }
  | { data: { prestige: unknown[] } }
  | { data: { items: unknown[] } }
  | { data: { tasks: unknown[]; maps: unknown[]; traders: unknown[] } }
  | { data: { tasks: unknown[] } }
  | { data: { chapters: unknown[] } }
  | { data: { members: unknown[] } }
  | { data: { changelog: unknown[] } }
  | { data: { kappa: { completed: number; total: number } } }
  | null
  | { data: { lastPurgeAt: null } }
  | { editions: Record<string, unknown> }
  | {
      matcher: {
        dynamic: Record<string, unknown>;
        static: Record<string, unknown>;
        wildcard: Record<string, unknown>;
      };
      prerendered: unknown[];
      routes: { entries: () => unknown[] };
    };
const getFetchUrl = (input: FetchInput): string => {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
};
type FetchRoute = readonly [urlParts: readonly string[], respond: () => MockFetchResponse];
// Mock Nuxt's build manifest requests during test initialization
const emptyBuildManifest = (): MockFetchResponse => ({
  matcher: {
    dynamic: {},
    static: {},
    wildcard: {},
  },
  prerendered: [],
  routes: { entries: () => [] },
});
// Checked in order: the first route with a URL part contained in the request URL answers it.
const fetchRoutes: readonly FetchRoute[] = [
  [['/api/tarkov/bootstrap'], () => ({ data: { playerLevels: [] } })],
  [['/api/tarkov/hideout'], () => ({ data: { hideoutStations: [] } })],
  [['/api/tarkov/prestige'], () => ({ data: { prestige: [] } })],
  [['/api/tarkov/items'], () => ({ data: { items: [] } })],
  [['/api/tarkov/tasks-core'], () => ({ data: { tasks: [], maps: [], traders: [] } })],
  [['/api/tarkov/tasks-objectives'], () => ({ data: { tasks: [] } })],
  [['/api/tarkov/tasks-rewards'], () => ({ data: { tasks: [] } })],
  [['/api/storyline'], () => ({ data: { chapters: [] } })],
  [['/api/tarkov/cache-meta'], () => ({ data: { lastPurgeAt: null } })],
  [['/api/team/members'], () => ({ data: { members: [] } })],
  [['/api/changelog'], () => ({ data: { changelog: [] } })],
  [['/api/streamer/'], () => ({ data: { kappa: { completed: 0, total: 0 } } })],
  [['/api/logs/client'], () => null],
  [['tarkov-data-overlay', '/overlay.json'], () => ({ editions: {} })],
  [['/_nuxt/builds/meta/'], emptyBuildManifest],
];
const mockFetch = vi.fn(
  async (input: FetchInput, _init?: RequestInit): Promise<MockFetchResponse> => {
    const url = getFetchUrl(input);
    const route = fetchRoutes.find(([urlParts]) => urlParts.some((part) => url.includes(part)));
    if (route) return route[1]();
    // Fail fast for unmatched URLs to maintain test isolation
    throw new Error(`Unmocked fetch call to: ${url}. Add a mock for this URL in test-setup.ts`);
  }
);
const delegator = vi.fn(async (input: FetchInput, init?: RequestInit): Promise<unknown> => {
  const current = (globalThis as Record<string, unknown>).$fetch;
  if (current && current !== delegator && vi.isMockFunction(current)) {
    return (current as (i: FetchInput, init?: RequestInit) => unknown)(input, init);
  }
  return mockFetch(input, init);
});
vi.stubGlobal('$fetch', delegator);
// Nuxt 4.7 binds the auto-imported `$fetch` from `#build/fetch` once at module load, so a
// later `vi.stubGlobal('$fetch', ...)` no longer reaches app code. Resolve it per call instead.
vi.mock('#build/fetch', () => {
  const current = () => (globalThis as unknown as { $fetch: typeof $fetch }).$fetch;
  const $fetchProxy = new Proxy(() => {}, {
    apply: (_target, thisArg, args) => Reflect.apply(current(), thisArg, args),
    get: (_target, key) => Reflect.get(current(), key),
    has: (_target, key) => Reflect.has(current(), key),
  });
  return { $fetch: $fetchProxy };
});
// Nuxt 4.7 renders template `<NuxtLink>`s through inline-anchor helpers in non-dev client
// builds, which bypass Vue Test Utils stubs and need a full `useNuxtApp().vueApp`. Tests keep
// the regular component vnode so stubs and mocked Nuxt apps behave as before.
vi.mock('#app/components/nuxt-link', async (importOriginal) => {
  const actual = await importOriginal<typeof import('#app/components/nuxt-link')>();
  return {
    ...actual,
    createNuxtLinkVNode: createVNode,
    createNuxtLinkBlock: createBlock,
  };
});
// Auto-unmount VTU wrappers after each test
try {
  enableAutoUnmount(afterEach);
} catch (error) {
  if (!(error instanceof Error && error.message.includes('cannot be called more than once'))) {
    throw error;
  }
}
afterAll(() => {
  vi.restoreAllMocks();
});
