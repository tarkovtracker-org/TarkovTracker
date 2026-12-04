import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { devCatalog } from '@/server/utils/devCatalog';
const { fetchUpstream } = vi.hoisted(() => ({ fetchUpstream: vi.fn() }));
vi.mock('ofetch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('ofetch')>()),
  $fetch: fetchUpstream,
}));
const fetchOverlay = vi.fn();
beforeEach(() => {
  vi.stubEnv('OVERLAY_TOKEN', '');
  vi.stubEnv('NEUTRAL_OVERLAY_URL', '');
  vi.stubGlobal('fetch', fetchOverlay.mockResolvedValue(new Response(null, { status: 404 })));
  fetchUpstream.mockResolvedValue({ data: { tasks: [{ id: 'task', name: 'Base task' }] } });
});
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe('local catalog without a private overlay', () => {
  it('serves upstream objectives and returns empty overlay-only lists', async () => {
    await expect(devCatalog('tasks-objectives', 'regular', 'en')).resolves.toMatchObject({
      data: { tasks: [expect.objectContaining({ id: 'task' })] },
      dataOverlay: { status: 'missing' },
    });
    await expect(devCatalog('editions', 'regular', 'en')).resolves.toMatchObject({
      data: { editions: [], storyChapters: [], seasonalPerks: [] },
      dataOverlay: { status: 'missing' },
    });
    expect(fetchUpstream).toHaveBeenCalledWith(
      'https://json.tarkov.dev/regular/tasks',
      expect.anything()
    );
    expect(fetchOverlay).not.toHaveBeenCalled();
  });
  it.each(['OVERLAY_TOKEN', 'NEUTRAL_OVERLAY_URL'] as const)(
    'surfaces overlay errors when %s is configured',
    async (variable) => {
      vi.stubEnv(
        variable,
        variable === 'OVERLAY_TOKEN' ? 'test-token' : 'https://example.com/overlay'
      );
      await expect(devCatalog('editions', 'regular', 'en')).rejects.toThrow(
        'Neutral overlay unavailable (404)'
      );
      expect(fetchOverlay).toHaveBeenCalledOnce();
    }
  );
});
