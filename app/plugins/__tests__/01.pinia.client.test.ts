import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeferred } from '#tests/test-helpers/createDeferred';
const mocks = vi.hoisted(() => {
  const stop = vi.fn();
  return {
    stop,
    configureProgressSession: vi.fn(),
    initializeProgressAuthority: vi.fn(),
    observeProgressAuthority: vi.fn(() => stop),
    recordLocalSave: vi.fn(),
  };
});
vi.mock('@/stores/tarkov/progressAuthority', () => ({
  configureProgressSession: mocks.configureProgressSession,
  initializeProgressAuthority: mocks.initializeProgressAuthority,
  observeProgressAuthority: mocks.observeProgressAuthority,
}));
vi.mock('@/stores/tarkov/progressSaveStatus', () => ({ recordLocalSave: mocks.recordLocalSave }));
vi.mock('@/utils/logger', () => ({ logger: { error: vi.fn() } }));
const runPlugin = async (
  supabase = {
    canStartGuestProgress: false,
    ready: async () => {},
    user: { id: 'user-1' as string | null },
  }
) => {
  const onUnmount = vi.fn();
  const use = vi.fn();
  const plugin = (await import('@/plugins/01.pinia.client')).default;
  await plugin.setup?.({
    $supabase: supabase,
    $pinia: { use },
    vueApp: { onUnmount },
  } as unknown as Parameters<NonNullable<typeof plugin.setup>>[0]);
  return { onUnmount, use };
};
describe('progress persistence plugin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  it('installs guest persistence while the session read is still pending', async () => {
    const ready = vi.fn(() => new Promise<void>(() => {}));
    const setup = runPlugin({ canStartGuestProgress: true, ready, user: { id: null } });
    await flushPromises();
    expect(ready).not.toHaveBeenCalled();
    const { use } = await setup;
    expect(mocks.initializeProgressAuthority).toHaveBeenCalledExactlyOnceWith(null);
    expect(use).toHaveBeenCalledOnce();
  });
  it('waits for the restored owner before activating progress on other starts', async () => {
    const user: { id: string | null } = { id: null };
    const { promise, resolve } = createDeferred<undefined>();
    const ready = vi.fn(() => promise);
    const setup = runPlugin({ canStartGuestProgress: false, ready, user });
    await flushPromises();
    expect(ready).toHaveBeenCalledOnce();
    expect(mocks.initializeProgressAuthority).not.toHaveBeenCalled();
    user.id = 'restored-user';
    resolve(undefined);
    await setup;
    expect(mocks.initializeProgressAuthority).toHaveBeenCalledExactlyOnceWith('restored-user');
  });
  it('still activates and installs persistence when the observer cannot start', async () => {
    mocks.observeProgressAuthority.mockImplementationOnce(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    mocks.initializeProgressAuthority.mockResolvedValueOnce(undefined);
    const { onUnmount, use } = await runPlugin();
    expect(mocks.initializeProgressAuthority).toHaveBeenCalledWith('user-1');
    expect(use).toHaveBeenCalledOnce();
    expect(onUnmount).not.toHaveBeenCalled();
  });
  it('observes other tabs even when the first activation fails, so a later retry stays fresh', async () => {
    mocks.initializeProgressAuthority.mockRejectedValueOnce(new Error('blocked'));
    const { onUnmount } = await runPlugin();
    expect(mocks.observeProgressAuthority).toHaveBeenCalledOnce();
    expect(onUnmount).toHaveBeenCalledWith(mocks.stop);
    expect(mocks.recordLocalSave).toHaveBeenCalledWith(false, 'unknown');
  });
  it('installs one observer after a successful activation', async () => {
    mocks.initializeProgressAuthority.mockResolvedValueOnce(undefined);
    const { onUnmount } = await runPlugin();
    expect(mocks.initializeProgressAuthority).toHaveBeenCalledWith('user-1');
    expect(mocks.observeProgressAuthority).toHaveBeenCalledOnce();
    expect(onUnmount).toHaveBeenCalledWith(mocks.stop);
    expect(mocks.recordLocalSave).not.toHaveBeenCalled();
  });
});
