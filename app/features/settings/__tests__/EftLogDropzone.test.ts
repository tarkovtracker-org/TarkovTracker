import { flushPromises, shallowMount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import EftFolderAccessHint from '@/features/settings/EftFolderAccessHint.vue';
import EftLogDropzone from '@/features/settings/EftLogDropzone.vue';
describe('EftLogDropzone', () => {
  it('reports unreadable entries and clears the error on retry', async () => {
    const wrapper = shallowMount(EftLogDropzone, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs: { UButton: { template: '<button><slot /></button>' } },
      },
    });
    expect(wrapper.findComponent(EftFolderAccessHint).exists()).toBe(true);
    expect(wrapper.text()).toContain('settings.data_management.import_eft_logs_folder_button');
    const entry = {
      isFile: true,
      file: (_resolve: (result: File) => void, reject: (error: Error) => void) => {
        reject(new Error('unreadable file'));
      },
    };
    await wrapper.trigger('drop', { dataTransfer: { items: [{ webkitGetAsEntry: () => entry }] } });
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe(
      'settings.log_import.errors.drop_read_failed'
    );
    const file = new File(['log'], 'event.log');
    await wrapper.trigger('drop', { dataTransfer: { files: [file] } });
    await flushPromises();
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.emitted('selectFiles')).toEqual([[[file]]]);
    wrapper.unmount();
  });
  it.each(['enabled', 'disabled'])(
    'finishes a delayed folder drop when still %s',
    async (state) => {
      const wrapper = shallowMount(EftLogDropzone, {
        global: { mocks: { $t: (key: string) => key }, stubs: { UButton: true } },
      });
      const file = new File(['log'], 'event.log');
      const read = Promise.withResolvers<File>();
      const entry = {
        isFile: true,
        file: (resolve: (result: File) => void) => read.promise.then(resolve),
      };
      await wrapper.trigger('drop', {
        dataTransfer: { items: [{ webkitGetAsEntry: () => entry }] },
      });
      if (state === 'disabled') await wrapper.setProps({ disabled: true });
      read.resolve(file);
      await flushPromises();
      expect(wrapper.emitted('selectFiles')).toEqual(state === 'enabled' ? [[[file]]] : undefined);
      wrapper.unmount();
    }
  );
  it('links a remembered folder when the directory picker is supported', async () => {
    const wrapper = shallowMount(EftLogDropzone, {
      props: { directoryPickerSupported: true },
      global: {
        mocks: { $t: (key: string) => key },
        stubs: {
          UButton: {
            props: ['disabled', 'loading'],
            template: '<button :disabled="disabled"><slot /></button>',
          },
          UCheckbox: {
            props: ['modelValue', 'label'],
            emits: ['update:modelValue'],
            template:
              '<input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
          },
        },
      },
    });
    expect(wrapper.text()).toContain('settings.log_import.link_folder_button');
    expect(wrapper.findComponent(EftFolderAccessHint).exists()).toBe(false);
    expect(wrapper.text()).toContain('settings.log_import.allow_every_visit_tip');
    await wrapper.get('button').trigger('click');
    expect(wrapper.emitted('linkFolder')).toEqual([[true]]);
    const checkbox = wrapper.get('input[type="checkbox"]');
    (checkbox.element as HTMLInputElement).checked = false;
    await checkbox.trigger('change');
    await wrapper.get('button').trigger('click');
    expect(wrapper.emitted('linkFolder')).toEqual([[true], [false]]);
    wrapper.unmount();
  });
  it('exposes 1-click sync, full re-scan, change, and forget actions when a folder is remembered', async () => {
    const wrapper = shallowMount(EftLogDropzone, {
      props: {
        directoryPickerSupported: true,
        rememberedFolderName: 'Logs',
        rememberedAccountLabel: 'Dysekt (···8316)',
        lastSyncedLabel: 'Last synced: Dec 4',
        permissionState: 'prompt',
      },
      global: {
        mocks: { $t: (key: string) => key },
        stubs: {
          UIcon: true,
          UButton: {
            props: ['disabled', 'loading'],
            template: '<button :disabled="disabled"><slot /></button>',
          },
        },
      },
    });
    expect(wrapper.text()).toContain('Logs');
    expect(wrapper.text()).toContain('Dysekt (···8316)');
    expect(wrapper.text()).toContain('settings.log_import.permission_prompt_hint');
    const buttons = wrapper.findAll('button');
    await buttons.find((b) => b.text().includes('sync_logs_button'))!.trigger('click');
    await buttons.find((b) => b.text().includes('full_rescan_button'))!.trigger('click');
    await buttons.find((b) => b.text().includes('change_folder_button'))!.trigger('click');
    await buttons.find((b) => b.text().includes('forget_folder_button'))!.trigger('click');
    expect(wrapper.emitted('syncRemembered')).toEqual([[{ full: false }], [{ full: true }]]);
    expect(wrapper.emitted('changeFolder')).toEqual([[true]]);
    expect(wrapper.emitted('forgetFolder')).toEqual([[]]);
    wrapper.unmount();
  });
  it('emits live sync toggle and resume permission actions from the linked folder card', async () => {
    const wrapper = shallowMount(EftLogDropzone, {
      props: {
        directoryPickerSupported: true,
        rememberedFolderName: 'Logs',
        liveSyncEnabled: false,
        liveSyncStatus: 'needs_permission',
      },
      global: {
        mocks: { $t: (key: string) => key },
        stubs: {
          UIcon: true,
          UButton: {
            props: ['disabled', 'loading'],
            template: '<button :disabled="disabled"><slot /></button>',
          },
          USwitch: {
            props: ['modelValue', 'disabled'],
            emits: ['update:modelValue'],
            template:
              '<input type="checkbox" role="switch" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
          },
        },
      },
    });
    const switchInput = wrapper.get('input[role="switch"]');
    (switchInput.element as HTMLInputElement).checked = true;
    await switchInput.trigger('change');
    expect(wrapper.emitted('toggleLiveSync')).toEqual([[true]]);
    expect(wrapper.text()).not.toContain('app_bar.log_sync.resume_button');
    await wrapper.setProps({ liveSyncEnabled: true });
    const resumeButton = wrapper.findAll('button').find((b) => b.text().includes('resume_button'));
    expect(resumeButton?.exists()).toBe(true);
    await resumeButton!.trigger('click');
    expect(wrapper.emitted('resumeLiveSync')).toEqual([[]]);
    wrapper.unmount();
  });
});
describe('EftLogDropzone folder drops', () => {
  const mountDropzone = () =>
    shallowMount(EftLogDropzone, {
      global: { mocks: { $t: (key: string) => key }, stubs: { UButton: true } },
    });
  const fileEntry = (name: string, file: File, fullPath?: string) => ({
    isFile: true,
    isDirectory: false,
    name,
    fullPath,
    file: (resolve: (result: File) => void) => resolve(file),
  });
  const folderEntry = (name: string, batches: unknown[][]) => {
    let reads = 0;
    return {
      isFile: false,
      isDirectory: true,
      name,
      createReader: () => ({
        readEntries: (resolve: (entries: unknown[]) => void) => resolve(batches[reads++] ?? []),
      }),
      reads: () => reads,
    };
  };
  const drop = async (wrapper: ReturnType<typeof mountDropzone>, entry: unknown) => {
    await wrapper.trigger('drop', { dataTransfer: { items: [{ webkitGetAsEntry: () => entry }] } });
    await flushPromises();
  };
  it('reads every batch of a dropped folder, including nested folders', async () => {
    const files = ['a', 'b', 'c'].map((name) => new File([name], `${name}.log`));
    const nested = folderEntry('sub', [[fileEntry('c.log', files[2]!)]]);
    const root = folderEntry('Logs', [
      [fileEntry('a.log', files[0]!)],
      [fileEntry('b.log', files[1]!, '/Logs/b.log'), nested],
    ]);
    const wrapper = mountDropzone();
    await drop(wrapper, root);
    expect(wrapper.emitted('selectFiles')).toEqual([[files]]);
    expect(files.map((file) => file.webkitRelativePath)).toEqual([
      'Logs/a.log',
      'Logs/b.log',
      'Logs/sub/c.log',
    ]);
    expect(root.reads()).toBe(3);
    expect(nested.reads()).toBe(2);
    wrapper.unmount();
  });
  it('selects nothing from a folder that cannot list its contents', async () => {
    const wrapper = mountDropzone();
    await drop(wrapper, { isFile: false, isDirectory: true, name: 'Logs' });
    expect(wrapper.emitted('selectFiles')).toBeUndefined();
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    wrapper.unmount();
  });
  it('reports a folder whose listing fails', async () => {
    const wrapper = mountDropzone();
    await drop(wrapper, {
      isFile: false,
      isDirectory: true,
      name: 'Logs',
      createReader: () => ({
        readEntries: (_resolve: unknown, reject: (error: Error) => void) =>
          reject(new Error('denied')),
      }),
    });
    expect(wrapper.emitted('selectFiles')).toBeUndefined();
    expect(wrapper.get('[role="alert"]').text()).toBe(
      'settings.log_import.errors.drop_read_failed'
    );
    wrapper.unmount();
  });
});
