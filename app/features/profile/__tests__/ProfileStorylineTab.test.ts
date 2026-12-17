// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import type {
  useStorylineChapters,
  StorylineNormalizedChapterView,
} from '@/composables/useStorylineChapters';
const TEST_CHAPTERS: StorylineNormalizedChapterView[] = [
  {
    id: 'chapter-1',
    name: 'Chapter 1',
    normalizedName: 'tour',
    order: 1,
    autoStart: false,
    complete: false,
    wikiLink: 'https://example.com/chapter-1',
    description: null,
    notes: null,
    rewards: null,
    requirements: [],
    mapUnlocks: [],
    traderUnlocks: [],
    objectiveMap: {
      'objective-1': {
        id: 'objective-1',
        order: 1,
        type: 'main',
        description: 'Complete main objective',
      },
    },
    objectives: [
      {
        id: 'objective-1',
        order: 1,
        type: 'main',
        description: 'Complete main objective',
        complete: false,
        hasEstimatedUnlocks: false,
        unlocks: [],
        routeAlternatives: [],
        routeBlockingAlternatives: [],
        routeState: 'open',
      },
    ],
    chapterUnlocks: [],
    mainObjectiveCompleted: 0,
    mainObjectiveTotal: 1,
    endings: [],
    mainRouteChoices: [],
    mainObjectives: [
      {
        id: 'objective-1',
        order: 1,
        type: 'main',
        description: 'Complete main objective',
        complete: false,
        hasEstimatedUnlocks: false,
        unlocks: [],
        routeAlternatives: [],
        routeBlockingAlternatives: [],
        routeState: 'open',
      },
    ],
    mainLinearObjectives: [
      {
        id: 'objective-1',
        order: 1,
        type: 'main',
        description: 'Complete main objective',
        complete: false,
        hasEstimatedUnlocks: false,
        unlocks: [],
        routeAlternatives: [],
        routeBlockingAlternatives: [],
        routeState: 'open',
      },
    ],
    coveragePartial: false,
    declaredEndings: [],
    mutuallyExclusiveQuestPairs: [],
    questRouteChoices: [],
    staleObjectiveIds: [],
    optionalRouteChoices: [],
    optionalLinearObjectives: [],
    optionalObjectives: [],
  },
];
const createOptionalOnlyChapter = (): StorylineNormalizedChapterView => ({
  id: 'chapter-2',
  name: 'Chapter 2',
  normalizedName: 'choice',
  order: 2,
  autoStart: false,
  complete: false,
  wikiLink: 'https://example.com/chapter-2',
  description: null,
  notes: null,
  rewards: null,
  requirements: [],
  mapUnlocks: [],
  traderUnlocks: [],
  objectiveMap: {
    'objective-optional-1': {
      id: 'objective-optional-1',
      order: 1,
      type: 'optional',
      description: 'Complete optional objective',
    },
  },
  objectives: [
    {
      id: 'objective-optional-1',
      order: 1,
      type: 'optional',
      description: 'Complete optional objective',
      complete: false,
      hasEstimatedUnlocks: false,
      unlocks: [],
      routeAlternatives: [],
      routeBlockingAlternatives: [],
      routeState: 'open',
    },
  ],
  chapterUnlocks: [],
  mainObjectiveCompleted: 0,
  mainObjectiveTotal: 0,
  endings: [],
  mainRouteChoices: [],
  mainObjectives: [],
  mainLinearObjectives: [],
  optionalRouteChoices: [],
  optionalLinearObjectives: [
    {
      id: 'objective-optional-1',
      order: 1,
      type: 'optional',
      description: 'Complete optional objective',
      complete: false,
      hasEstimatedUnlocks: false,
      unlocks: [],
      routeAlternatives: [],
      routeBlockingAlternatives: [],
      routeState: 'open',
    },
  ],
  coveragePartial: false,
  declaredEndings: [],
  mutuallyExclusiveQuestPairs: [],
  questRouteChoices: [],
  staleObjectiveIds: [],
  optionalObjectives: [
    {
      id: 'objective-optional-1',
      order: 1,
      type: 'optional',
      description: 'Complete optional objective',
      complete: false,
      hasEstimatedUnlocks: false,
      unlocks: [],
      routeAlternatives: [],
      routeBlockingAlternatives: [],
      routeState: 'open',
    },
  ],
});
const cloneTestChapters = () => structuredClone(TEST_CHAPTERS);
const normalizedChapters = ref(cloneTestChapters());
const requireDefined = <T>(value: T | null | undefined, message: string): T => {
  expect(value, message).toBeDefined();
  if (value === null || value === undefined) {
    throw new Error(message);
  }
  return value;
};
const storylineOptions = vi.fn<(options: Parameters<typeof useStorylineChapters>[0]) => void>();
vi.mock('@/composables/useStorylineChapters', () => ({
  useStorylineChapters: (options: Parameters<typeof useStorylineChapters>[0]) => {
    storylineOptions(options);
    return { normalizedChapters };
  },
}));
mockNuxtImport('useI18n', () => () => ({
  t: (key: string) => key,
}));
const createWrapper = async (readOnly: boolean) => {
  const { default: ProfileStorylineTab } =
    await import('@/features/profile/ProfileStorylineTab.vue');
  return mount(ProfileStorylineTab, {
    props: {
      chapters: [],
      storyChapterCompletionState: { 'chapter-1': false },
      storyObjectiveCompletionState: {
        'chapter-1': {
          'objective-1': false,
        },
      },
      readOnly,
    },
    global: {
      plugins: [createPinia()],
      stubs: {
        UAlert: {
          template: '<div><slot /></div>',
        },
        UBadge: {
          template: '<span><slot /></span>',
        },
        UButton: {
          template: '<button><slot /></button>',
        },
        UIcon: true,
      },
    },
  });
};
describe('ProfileStorylineTab', () => {
  beforeEach(() => {
    normalizedChapters.value = cloneTestChapters();
  });
  it('does not emit objective toggle events when read-only', async () => {
    const wrapper = await createWrapper(true);
    const checkbox = wrapper.get('input[type="checkbox"]');
    expect(checkbox.attributes('disabled')).toBeDefined();
    await checkbox.trigger('change');
    expect(wrapper.emitted('toggleObjective')).toBeUndefined();
    wrapper.unmount();
  });
  it('emits objective toggle events when editable', async () => {
    const wrapper = await createWrapper(false);
    const checkbox = wrapper.get('input[type="checkbox"]');
    expect(checkbox.attributes('disabled')).toBeUndefined();
    await checkbox.trigger('change');
    expect(wrapper.emitted('toggleObjective')).toEqual([['chapter-1', 'objective-1']]);
    wrapper.unmount();
  });
  it('does not emit objective toggle events when route is blocked', async () => {
    const chapter = requireDefined(normalizedChapters.value[0], 'Expected first chapter');
    const mainObjective = requireDefined(
      chapter.mainObjectives[0],
      'Expected first main objective'
    );
    const mainLinearObjective = requireDefined(
      chapter.mainLinearObjectives[0],
      'Expected first main linear objective'
    );
    mainObjective.routeState = 'blocked';
    mainObjective.routeAlternatives = [
      { id: 'objective-2', label: 'Alternative objective', complete: true },
    ];
    mainObjective.routeBlockingAlternatives = [
      { id: 'objective-2', label: 'Alternative objective', complete: true },
    ];
    mainLinearObjective.routeState = 'blocked';
    mainLinearObjective.routeAlternatives = [
      { id: 'objective-2', label: 'Alternative objective', complete: true },
    ];
    mainLinearObjective.routeBlockingAlternatives = [
      { id: 'objective-2', label: 'Alternative objective', complete: true },
    ];
    const wrapper = await createWrapper(false);
    const checkbox = wrapper.get('input[type="checkbox"]');
    expect(checkbox.attributes('disabled')).toBeDefined();
    await checkbox.trigger('change');
    expect(wrapper.emitted('toggleObjective')).toBeUndefined();
    wrapper.unmount();
  });
  it('renders optional-only objectives and emits toggles for them', async () => {
    normalizedChapters.value = [createOptionalOnlyChapter()];
    const wrapper = await createWrapper(false);
    expect(wrapper.text()).toContain('Complete optional objective');
    const checkbox = wrapper.get('input[type="checkbox"]');
    expect(checkbox.attributes('disabled')).toBeUndefined();
    await checkbox.trigger('change');
    expect(wrapper.emitted('toggleObjective')).toEqual([['chapter-2', 'objective-optional-1']]);
    wrapper.unmount();
  });
  it('does not emit chapter toggle events when read-only', async () => {
    const wrapper = await createWrapper(true);
    const chapterButton = wrapper.find('button[aria-label="common.mark_complete"]');
    expect(chapterButton.exists()).toBe(false);
    wrapper.unmount();
  });
  it('emits chapter toggle events when editable', async () => {
    const wrapper = await createWrapper(false);
    const chapterButton = wrapper.get('button[aria-label="common.mark_complete"]');
    await chapterButton.trigger('click');
    expect(wrapper.emitted('toggleChapter')).toEqual([['chapter-1']]);
    wrapper.unmount();
  });
  it('fills each chapter bar by its main objective progress', async () => {
    const chapter = requireDefined(cloneTestChapters()[0], 'Expected first chapter');
    const variant = (
      id: string,
      complete: boolean,
      mainObjectiveCompleted: number,
      mainObjectiveTotal: number
    ) => ({ ...chapter, id, complete, mainObjectiveCompleted, mainObjectiveTotal });
    normalizedChapters.value = [
      variant('complete', true, 1, 1),
      variant('partial', false, 1, 3),
      variant('untouched', false, 0, 2),
      variant('no-main-complete', true, 0, 0),
      variant('no-main-open', false, 0, 0),
      variant('no-main-progress', false, 2, 0),
    ];
    const wrapper = await createWrapper(true);
    const bars = wrapper.findAll('.grid > .space-y-2 > div:last-child > div');
    expect(bars.map((bar) => [bar.classes().at(-1), bar.attributes('style')])).toEqual([
      ['bg-success-500/70', 'width: 100%;'],
      ['bg-primary-500/70', 'width: 33.33333333333333%;'],
      ['bg-surface-700', 'width: 0%;'],
      ['bg-success-500/70', 'width: 100%;'],
      ['bg-surface-700', 'width: 0%;'],
      ['bg-primary-500/70', 'width: 0%;'],
    ]);
    wrapper.unmount();
  });
  it('replaces the chapter grid with an alert when there are no chapters', async () => {
    normalizedChapters.value = [];
    const wrapper = await createWrapper(false);
    expect(wrapper.find('.grid').exists()).toBe(false);
    wrapper.unmount();
  });
});
it('reads the isolated chapter catalog supplied by the profile', async () => {
  const wrapper = await createWrapper(false);
  const options = storylineOptions.mock.calls.at(-1)![0]!;
  expect(options.chapters?.()).toEqual([]);
  const chapters = [
    {
      id: 'isolated',
      name: 'Isolated',
      order: 1,
      normalizedName: 'isolated',
      wikiLink: '',
      objectives: {},
    },
  ];
  await wrapper.setProps({ chapters });
  expect(options.chapters?.()).toEqual(chapters);
  wrapper.unmount();
});
