// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import StreamerToolsAppearanceCard from '@/features/streamer-tools/StreamerToolsAppearanceCard.vue';
import type { StreamerToolsOverlay } from '@/features/streamer-tools/composables/useStreamerToolsOverlay';
const { add } = vi.hoisted(() => ({ add: vi.fn() }));
mockNuxtImport('useToast', () => () => ({ add }));
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }));
const FIELD_IDS = {
  borderColor: 'id-border-color',
  borderOpacity: 'id-border-opacity',
  cardColor: 'id-card-color',
  cardOpacity: 'id-card-opacity',
  customAccentColor: 'id-accent-color',
  customBackgroundColor: 'id-background-color',
  customBackgroundOpacity: 'id-background-opacity',
  customScalePercent: 'id-scale',
  textColor: 'id-text-color',
  trackColor: 'id-track-color',
  trackOpacity: 'id-track-opacity',
};
const createEditor = () => {
  const selectedAccent = ref('kappa');
  const selectedBackground = ref('transparent');
  const selectedContainer = ref('canvas');
  const selectedResolution = ref('1080p');
  const editor = {
    selectedLayout: ref('card'),
    selectedAccent,
    selectedSize: ref('md'),
    selectedResolution,
    selectedContainer,
    selectedAlign: ref('bottom-left'),
    intervalMs: ref(60000),
    selectedBackground,
    selectedFont: ref('rajdhani'),
    showTitle: ref(true),
    showPercent: ref(true),
    showRemaining: ref(true),
    customLabel: ref(''),
    customAccentColor: ref('#e61919'),
    customBackgroundColor: ref('#0f172a'),
    customBackgroundOpacity: ref(88),
    customScalePercent: ref(100),
    textColor: ref('#ffffff'),
    cardColor: ref('#0f172a'),
    cardOpacity: ref(45),
    borderColor: ref('#ffffff'),
    borderOpacity: ref(12),
    trackColor: ref('#94a3b8'),
    trackOpacity: ref(20),
    layoutOptions: ref([]),
    accentOptions: ref([]),
    sizeOptions: ref([]),
    resolutionOptions: ref([]),
    containerOptions: ref([]),
    alignOptions: ref([]),
    intervalOptions: ref([]),
    backgroundOptions: ref([]),
    fontOptions: ref([]),
    isSelfContained: computed(() => selectedContainer.value === 'self-contained'),
    isCustomAccent: computed(() => selectedAccent.value === 'custom'),
    isCustomBackground: computed(() => selectedBackground.value === 'custom'),
    isCustomResolution: computed(() => selectedResolution.value === 'custom'),
    normalizedCustomBackgroundOpacity: ref(88),
    normalizedCustomScalePercent: ref(100),
    normalizedCardOpacity: ref(45),
    normalizedBorderOpacity: ref(12),
    normalizedTrackOpacity: ref(20),
    resetSettings: vi.fn(),
  };
  return editor;
};
const mountCard = (editor = createEditor()) => {
  const wrapper = mount(StreamerToolsAppearanceCard, {
    props: { editor: editor as unknown as StreamerToolsOverlay, fieldIds: FIELD_IDS },
    global: {
      stubs: {
        GenericCard: { template: '<section><slot name="content" /></section>' },
        UButton: { template: '<button type="button"><slot /></button>' },
        SelectMenuFixed: { props: ['items'], template: '<div class="select-stub" />' },
        USwitch: true,
        UInput: true,
      },
    },
  });
  return { editor, wrapper };
};
describe('StreamerToolsAppearanceCard', () => {
  it('resets the shared editor and confirms it once', async () => {
    const { editor, wrapper } = mountCard();
    await wrapper.get('button').trigger('click');
    expect(editor.resetSettings).toHaveBeenCalledOnce();
    expect(add).toHaveBeenCalledExactlyOnceWith({
      color: 'neutral',
      title: 'streamer_tools.settings_reset',
    });
  });
  it('labels every color and opacity input with the ids from the panel', async () => {
    const editor = createEditor();
    editor.selectedAccent.value = 'custom';
    editor.selectedBackground.value = 'custom';
    editor.selectedResolution.value = 'custom';
    const { wrapper } = mountCard(editor);
    for (const id of Object.values(FIELD_IDS)) {
      expect(wrapper.find(`input#${id}`).exists()).toBe(true);
      expect(wrapper.find(`label[for="${id}"]`).exists()).toBe(true);
    }
  });
  it('shows alignment for a scene canvas and the hint for a self-contained overlay', async () => {
    const { editor, wrapper } = mountCard();
    expect(wrapper.text()).toContain('streamer_tools.align_label');
    expect(wrapper.text()).not.toContain('streamer_tools.self_contained_hint');
    editor.selectedContainer.value = 'self-contained';
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).not.toContain('streamer_tools.align_label');
    expect(wrapper.text()).toContain('streamer_tools.self_contained_hint');
  });
  it('shows custom accent, background, and scale fields only for custom choices', async () => {
    const { editor, wrapper } = mountCard();
    expect(wrapper.find(`#${FIELD_IDS.customAccentColor}`).exists()).toBe(false);
    expect(wrapper.find(`#${FIELD_IDS.customBackgroundColor}`).exists()).toBe(false);
    expect(wrapper.find(`#${FIELD_IDS.customScalePercent}`).exists()).toBe(false);
    editor.selectedAccent.value = 'custom';
    editor.selectedBackground.value = 'custom';
    editor.selectedResolution.value = 'custom';
    await wrapper.vm.$nextTick();
    expect(wrapper.find(`#${FIELD_IDS.customAccentColor}`).exists()).toBe(true);
    expect(wrapper.find(`#${FIELD_IDS.customBackgroundColor}`).exists()).toBe(true);
    expect(wrapper.find(`#${FIELD_IDS.customScalePercent}`).exists()).toBe(true);
  });
  it('writes edited inputs back to the shared editor', async () => {
    const { editor, wrapper } = mountCard();
    await wrapper.get(`#${FIELD_IDS.textColor}`).setValue('#123456');
    await wrapper.get(`#${FIELD_IDS.cardOpacity}`).setValue('70');
    expect(editor.textColor.value).toBe('#123456');
    expect(editor.cardOpacity.value).toBe(70);
  });
});
