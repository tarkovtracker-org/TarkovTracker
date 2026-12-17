// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import StreamerToolsAppearanceCard from '@/features/streamer-tools/StreamerToolsAppearanceCard.vue';
import StreamerToolsPanel from '@/features/streamer-tools/StreamerToolsPanel.vue';
const { editorHolder } = vi.hoisted(() => ({ editorHolder: { current: {} as object } }));
mockNuxtImport('useToast', () => () => ({ add: vi.fn() }));
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }));
vi.mock('@/features/streamer-tools/composables/useStreamerToolsOverlay', () => ({
  useStreamerToolsOverlay: () => editorHolder.current,
}));
const createEditor = () => {
  const selectedContainer = ref('canvas');
  const editor = {
    selectedMode: ref('pvp'),
    selectedMetric: ref('tasks'),
    selectedContainer,
    metricOptions: ref([
      { description: 'tasks-desc', label: 'tasks-label', value: 'tasks' },
      { description: 'items-desc', label: 'items-label', value: 'items' },
    ]),
    isSelfContained: computed(() => selectedContainer.value === 'self-contained'),
    isLoggedIn: ref(true),
    isModePublic: ref(true),
    visibilityError: ref(''),
    overlayUrl: ref('https://example.org/overlay'),
    apiUrl: ref('https://example.org/api'),
    recommendedWidth: ref(1920),
    recommendedHeight: ref(1080),
    previewDimensionLabel: ref('1920 × 1080'),
    selfContainedPreviewHeight: ref(188),
    previewHelpText: ref('help'),
  };
  editorHolder.current = editor;
  return editor;
};
const slotStub = { template: '<div><slot name="title-right" /><slot name="content" /></div>' };
const mountPanel = () =>
  mount(StreamerToolsPanel, {
    global: {
      stubs: {
        GenericCard: slotStub,
        SelectMenuFixed: true,
        UAlert: true,
        UButton: true,
        UIcon: true,
        UInput: true,
        USwitch: true,
      },
    },
  });
describe('StreamerToolsPanel view state', () => {
  it('passes the shared editor and distinct field ids to the appearance card', () => {
    const editor = createEditor();
    const wrapper = mountPanel();
    const card = wrapper.findComponent(StreamerToolsAppearanceCard);
    expect(card.props('editor')).toBe(editor);
    const ids = Object.values(card.props('fieldIds') as Record<string, string>);
    const radioGroupIds = wrapper
      .findAll('[role="radiogroup"]')
      .map((group) => group.attributes('aria-labelledby'));
    expect(ids).toHaveLength(11);
    expect(new Set([...ids, ...radioGroupIds]).size).toBe(13);
  });
  it('styles the game mode and widget choices by selection and switches them on click', async () => {
    const editor = createEditor();
    const wrapper = mountPanel();
    const [pvp, pve] = wrapper.findAll('button[role="radio"]');
    expect(pvp!.classes()).toContain('bg-pvp-800');
    expect(pve!.classes()).toContain('text-pve-300');
    await pve!.trigger('click');
    expect(editor.selectedMode.value).toBe('pve');
    expect(pve!.classes()).toContain('bg-pve-700');
    const items = wrapper.findAll('button[role="radio"]')[4]!;
    expect(items.classes()).toContain('border-line');
    await items.trigger('click');
    expect(editor.selectedMetric.value).toBe('items');
    expect(items.classes()).toContain('border-primary-400');
  });
  it('switches the preview frame and setup copy with the container', async () => {
    const editor = createEditor();
    const wrapper = mountPanel();
    const iframe = () => wrapper.get('iframe');
    expect(iframe().classes()).toContain('h-full');
    expect(iframe().attributes('style')).toBeUndefined();
    expect(wrapper.text()).toContain('streamer_tools.setup_mode_canvas_desc');
    expect(wrapper.text()).toContain('streamer_tools.obs_step_3_canvas_note');
    expect(wrapper.text()).toContain('streamer_tools.obs_step_4_canvas');
    editor.selectedContainer.value = 'self-contained';
    await wrapper.vm.$nextTick();
    expect(iframe().classes()).toContain('rounded-md');
    expect(iframe().attributes('style')).toBe('height: 188px;');
    expect(wrapper.text()).toContain('streamer_tools.setup_mode_self_contained_desc');
    expect(wrapper.text()).toContain('streamer_tools.obs_step_3_self_note');
    expect(wrapper.text()).toContain('streamer_tools.obs_step_4_self');
    expect(wrapper.text()).not.toContain('streamer_tools.obs_step_4_canvas');
  });
  it('keeps the appearance options but hides the overlay links for a private game mode', () => {
    const editor = createEditor();
    editor.isModePublic.value = false;
    const wrapper = mountPanel();
    expect(wrapper.find('iframe').exists()).toBe(false);
    expect(wrapper.text()).toContain('streamer_tools.customize_options');
  });
});
