// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import TarkovDevModeMultiPreview from '@/features/settings/TarkovDevModeMultiPreview.vue';
import TarkovDevProfileSummary from '@/features/settings/TarkovDevProfileSummary.vue';
import type { TarkovDevImportResult } from '@/utils/tarkovDevProfileParser';
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }));
const preview: TarkovDevImportResult = {
  displayName: 'Traveler',
  pmcFaction: 'USEC',
  tarkovUid: 123,
  totalXP: 100,
  prestigeLevel: 0,
  skills: {},
  gameEditionGuess: 1,
  updatedAt: null,
};
const global = {
  mocks: { $t: (key: string) => key },
  stubs: {
    FactionBadge: true,
    TarkovDevSkillsList: true,
    GameModeBadge: true,
    UButton: true,
    UCheckbox: true,
    UBadge: true,
    UTooltip: true,
    TarkovDevPrestigeChoice: true,
  },
};
const label = 'settings.tarkov_dev_import.achievements_label';
const earned = ['6512ea46f7a078264a4376e4', '6512ea46f7a078264a4376e5'];
it('distinguishes missing achievement data from a confirmed empty checklist', async () => {
  const wrapper = mount(TarkovDevProfileSummary, {
    global,
    props: {
      preview,
      level: 1,
      editionLabel: 'Standard',
      updatedTooltip: null,
      updatedLabel: 'Unknown',
      isAging: false,
      skills: [],
    },
  });
  expect(wrapper.text()).not.toContain(label);
  await wrapper.setProps({ preview: { ...preview, achievementIds: [] } });
  expect(wrapper.get('dl div:last-child dt').text()).toBe(label);
  expect(wrapper.get('dl div:last-child dd').text()).toBe('0');
  await wrapper.setProps({ preview: { ...preview, achievementIds: earned } });
  expect(wrapper.get('dl div:last-child dd').text()).toBe('2');
});
it('keeps counts scoped to the corresponding mode preview', () => {
  const source = { mode: null, profileJsonUrl: '', tarkovUid: 123 };
  const wrapper = mount(TarkovDevModeMultiPreview, {
    global,
    props: {
      preview: {
        tarkovUid: 123,
        requestedModes: ['pvp', 'pve'],
        modes: {
          pvp: { source, status: 'ok', data: { ...preview, achievementIds: earned } },
          pve: { source, status: 'ok', data: { ...preview, achievementIds: [] } },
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
  for (const [mode, count] of [
    ['pvp', '2'],
    ['pve', '0'],
  ]) {
    const row = wrapper.get('[data-testid="tarkov-dev-mode-card-' + mode + '"] dl div:last-child');
    expect(row.get('dt').text()).toBe(label);
    expect(row.get('dd').text()).toBe(count);
  }
});
