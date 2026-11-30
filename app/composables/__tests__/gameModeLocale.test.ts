// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { expect, it, vi } from 'vitest';
import { defineComponent, ref, type Ref } from 'vue';
import { useGameModeSwitch } from '@/composables/useGameModeSwitch';
import { useLocaleSwitch } from '@/composables/useLocaleSwitch';
import { useMetadataStore } from '@/stores/useMetadata';
const appState = new Map<string, Ref<boolean>>();
const locale = ref('en');
mockNuxtImport('useState', () => (key: string, init: () => boolean) => {
  const state = appState.get(key) ?? ref(init());
  appState.set(key, state);
  return state;
});
mockNuxtImport('useNuxtApp', () => () => ({ $supabase: { user: { loggedIn: false } } }));
mockNuxtImport('useSkillCalculation', () => () => ({ migrateLegacySkillOffsets: vi.fn() }));
mockNuxtImport('useI18n', () => () => ({
  availableLocales: ['en', 'de'],
  locale,
  setLocale: async (code: string) => {
    locale.value = code;
  },
  t: (key: string) => key,
}));
it('keeps the selected quest language when switching game modes without reloading', async () => {
  setActivePinia(createPinia());
  const metadata = useMetadataStore();
  vi.spyOn(metadata, 'hasCriticalLocaleCache').mockResolvedValue(false);
  vi.spyOn(metadata, 'loadCriticalCacheData').mockResolvedValue(null);
  vi.spyOn(metadata, 'assertCriticalMetadataReady').mockImplementation(() => {});
  const fetchQuestScope = vi.fn(() => ({
    language: metadata.languageCode,
    mode: metadata.currentGameMode,
  }));
  vi.spyOn(metadata, 'fetchAllData').mockImplementation(async () => {
    fetchQuestScope();
  });
  // Startup runs without a component and resolves the initial English locale.
  await metadata.initialize();
  expect(fetchQuestScope.mock.results[0]?.value).toEqual({ language: 'en', mode: 'pvp' });
  let selectLocale!: ReturnType<typeof useLocaleSwitch>['selectLocale'];
  let switchMode!: ReturnType<typeof useGameModeSwitch>['switchMode'];
  mount(
    defineComponent({
      setup() {
        ({ selectLocale } = useLocaleSwitch());
        ({ switchMode } = useGameModeSwitch());
        return () => null;
      },
    })
  );
  await selectLocale('de');
  expect(locale.value).toBe('de');
  expect(fetchQuestScope.mock.results[1]?.value).toEqual({ language: 'de', mode: 'pvp' });
  await expect(switchMode('pve')).resolves.toBe(true);
  expect(locale.value).toBe('de');
  expect(fetchQuestScope.mock.results[2]?.value).toEqual({ language: 'de', mode: 'pve' });
});
