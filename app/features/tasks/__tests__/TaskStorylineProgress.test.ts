import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import TaskStorylineProgress from '@/features/tasks/TaskStorylineProgress.vue';
import type { VueWrapper } from '@vue/test-utils';
const rows = ref<object[]>([]);
vi.mock('@/composables/useStorylineChapters', () => ({
  useStorylineChapters: () => ({ normalizedChapters: rows }),
}));
vi.mock('@/features/storyline/mapProgress', () => ({
  storyMapProgress: (entries: object[]) => entries,
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string, params?: object) => [key, ...Object.values(params ?? {})].join(' '),
  }),
}));
const chapter = { id: 'tour', name: 'Tour', mainObjectiveCompleted: 1, mainObjectiveTotal: 3 };
const otherChapter = { ...chapter, id: 'batya', name: 'Batya' };
const row = (status: string, entryChapter = chapter) => ({
  chapter: entryChapter,
  objective: { id: status, description: `Objective ${status}`, complete: status === 'completed' },
  status,
});
const mountProgress = () =>
  mount(TaskStorylineProgress, {
    global: {
      stubs: {
        NuxtLink: {
          props: ['to'],
          template:
            '<a :href="`${to.path}/${to.query.chapter}/${to.query.objective}`"><slot /></a>',
        },
      },
    },
  });
async function openDetails(wrapper: VueWrapper, selector: string) {
  const details = wrapper.get<HTMLDetailsElement>(selector);
  details.element.open = true;
  await details.trigger('toggle');
}
describe('TaskStorylineProgress', () => {
  beforeEach(() => {
    rows.value = [];
  });
  it('hides when the current mode has no storyline entries', () => {
    expect(mountProgress().find('details').exists()).toBe(false);
  });
  it('counts only available objectives and renders chapter details on demand', async () => {
    rows.value = [
      row('available'),
      row('locked'),
      row('uncertain'),
      row('completed'),
      row('excluded', otherChapter),
    ];
    const wrapper = mountProgress();
    expect(wrapper.get('summary').text()).toContain('page.tasks.storyline.available_count 1');
    expect(wrapper.findAll('details')).toHaveLength(1);
    await openDetails(wrapper, '[data-testid="task-storyline-progress"]');
    expect(wrapper.findAll('details > div > details')).toHaveLength(2);
    expect(wrapper.get('details > div > details > summary').text()).toContain('Tour');
    expect(wrapper.find('a').exists()).toBe(false);
    await openDetails(wrapper, 'details > div > details');
    const links = wrapper.findAll('a');
    expect(links).toHaveLength(4);
    expect(links.map((link) => link.get('span:last-child').text())).toEqual([
      'page.tasks.storyline.available',
      'page.tasks.storyline.locked',
      'page.tasks.storyline.uncertain',
      'page.tasks.storyline.completed',
    ]);
    expect(wrapper.get('a').attributes('href')).toBe('/storyline/tour/available');
    await openDetails(wrapper, 'details > div > details:nth-child(2)');
    expect(wrapper.get('a[href="/storyline/batya/excluded"]').text()).toContain(
      'page.tasks.storyline.excluded'
    );
  });
  it('distinguishes unrecorded pickups from recorded pickups in a completed chapter', async () => {
    const { storyMapProgress } = await vi.importActual<
      typeof import('@/features/storyline/mapProgress')
    >('@/features/storyline/mapProgress');
    const recorded = {
      id: 'recorded',
      description: 'Recorded pickup',
      complete: true,
      type: 'main',
    };
    const unrecorded = {
      ...recorded,
      id: 'unrecorded',
      description: 'Unrecorded pickup',
      complete: false,
    };
    const excluded = {
      ...unrecorded,
      id: 'excluded',
      description: 'Excluded pickup',
      routeState: 'blocked',
    };
    const objectives = [recorded, unrecorded, excluded];
    rows.value = storyMapProgress([
      {
        ...chapter,
        complete: true,
        objectives,
        mainObjectives: objectives,
        requirements: [],
        questRouteChoices: [],
      },
    ] as unknown as Parameters<typeof storyMapProgress>[0]);
    const wrapper = mountProgress();
    await openDetails(wrapper, '[data-testid="task-storyline-progress"]');
    await openDetails(wrapper, 'details > div > details');
    expect(wrapper.get('details > div > details > summary').text()).toContain(
      'page.tasks.storyline.chapter_progress 1 3'
    );
    expect(wrapper.findAll('a span:last-child').map((label) => label.text())).toEqual([
      'page.tasks.storyline.completed',
      'page.tasks.storyline.unrecorded',
      'page.tasks.storyline.excluded',
    ]);
  });
});
