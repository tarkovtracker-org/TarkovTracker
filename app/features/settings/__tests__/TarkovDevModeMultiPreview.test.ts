// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import TarkovDevModeMultiPreview from '@/features/settings/TarkovDevModeMultiPreview.vue';
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }));
it('explains an other-season Seasonal profile without offering to include it', () => {
  const wrapper = mount(TarkovDevModeMultiPreview, {
    global: {
      mocks: { $t: (key: string) => key },
      stubs: {
        GameModeBadge: true,
        UBadge: { template: '<span><slot /></span>' },
        UButton: { template: '<button><slot /></button>' },
        UCheckbox: true,
        UIcon: true,
        UTooltip: true,
      },
    },
    props: {
      preview: {
        tarkovUid: 123,
        requestedModes: ['seasonal'],
        modes: {
          seasonal: {
            status: 'other_season',
            source: { mode: 'seasonal', profileJsonUrl: '', tarkovUid: 123 },
          },
        },
      },
      now: 1000,
      playerLevels: [],
      editions: [],
      isImporting: false,
      refreshDisabled: false,
      refreshingMode: null,
      formatDate: () => '',
      formatRelativeTime: () => '',
    },
  });
  const text = wrapper.text();
  expect(text).toContain('settings.tarkov_dev_import.mode_status_other_season');
  expect(text).toContain('settings.tarkov_dev_import.errors.profile_other_season');
  expect(text).toContain('settings.tarkov_dev_import.load_on_tarkov_dev');
  expect(text).not.toContain('settings.tarkov_dev_import.include_stale_mode');
  wrapper.unmount();
});
