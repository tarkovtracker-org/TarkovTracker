import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import EftLogsFolderHelp from '@/features/settings/EftLogsFolderHelp.vue';
import RecoveryArchiveEntryList from '@/features/settings/RecoveryArchiveEntryList.vue';
const global = { mocks: { $t: (key: string) => key } };
describe('data management accessibility', () => {
  it('exposes which recovery archive entry is selected', () => {
    const wrapper = mount(RecoveryArchiveEntryList, {
      props: {
        entries: [
          { kind: 'current', index: 0 },
          { kind: 'older', index: 0 },
        ],
        selected: 1,
        disabled: false,
      },
      global: {
        ...global,
        stubs: { UButton: { template: '<button v-bind="$attrs"><slot /></button>' } },
      },
    });
    const buttons = wrapper.findAll('button');
    expect(buttons.map((button) => button.attributes('aria-pressed'))).toEqual(['false', 'true']);
  });
  it('gives the deleted logs tooltip trigger an accessible name', () => {
    const wrapper = mount(EftLogsFolderHelp, {
      props: { folderAlert: null, defaultLogsPath: 'C:/Logs', sessionFolderExamplePath: 'C:/x' },
      global: {
        ...global,
        stubs: {
          UAlert: true,
          UTooltip: { template: '<span><slot /></span>' },
          UIcon: { template: '<span v-bind="$attrs" />' },
        },
      },
    });
    const trigger = wrapper.get('[role="img"]');
    expect(trigger.attributes('aria-label')).toBe('settings.log_import.deleted_logs_hint_tooltip');
    expect(trigger.attributes('tabindex')).toBe('0');
  });
});
