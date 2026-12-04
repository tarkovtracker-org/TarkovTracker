import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import { useRaidPosition } from '@/features/maps/composables/useRaidPosition';
import { parseRaidScreenshotPosition } from '@/features/maps/utils/raidScreenshotPosition';
const firstName =
  '2026-12-03[14-32]_-31.94, -1.16, 30.08_0.00000, 0.70711, 0.00000, 0.70711_13.12 (0).png';
const secondName =
  '2026-12-03[14-32]_51.30, 4.25, -7.90_0.00000, 0.00000, 0.00000, 1.00000 (10).png';
const plainName = '2026-12-03[14-32] (0).png';
describe('EFT screenshot filenames', () => {
  it('accepts a screenshot with an extra camera field and reads its heading', () => {
    const position = parseRaidScreenshotPosition(firstName);
    expect(position).toMatchObject({ x: -31.94, y: -1.16, z: 30.08 });
    expect(position?.heading).toBeCloseTo(Math.PI / 2);
  });
  it('preserves horizontal heading when the camera pitches', () => {
    const name = '2026-12-03[14-32]_10.00, 0.00, 20.00_0.46194, 0.33141, -0.19134, 0.80010 (0).png';
    expect(parseRaidScreenshotPosition(name)?.heading).toBeCloseTo(Math.PI / 4, 4);
  });
  it('accepts the format without the extra field and skips unrelated filenames', () => {
    expect(parseRaidScreenshotPosition(secondName)).toEqual({
      x: 51.3,
      y: 4.25,
      z: -7.9,
      heading: 0,
    });
    expect(parseRaidScreenshotPosition(plainName)).toBeNull();
    expect(parseRaidScreenshotPosition(`copy of ${firstName}`)).toBeNull();
    expect(parseRaidScreenshotPosition(secondName.replace('1.00000', '0.00000'))).toBeNull();
  });
});
describe('read-only raid position session', () => {
  let session: ReturnType<typeof useRaidPosition>;
  let wrapper: VueWrapper;
  let entries: ReturnType<typeof fakeFile>[];
  const values = vi.fn(async function* () {
    yield* entries;
  });
  const picker = vi.fn(async () => ({ values }));
  function fakeFile(name: string, lastModified = Date.now()) {
    return { kind: 'file', name, getFile: vi.fn(async () => ({ lastModified })) };
  }
  beforeEach(async () => {
    vi.useFakeTimers();
    entries = [];
    picker.mockClear();
    values.mockClear();
    vi.stubGlobal('showDirectoryPicker', picker);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    wrapper = mount(
      defineComponent({
        setup() {
          session = useRaidPosition();
          return () => h('div');
        },
      })
    );
    await nextTick();
  });
  afterEach(() => {
    wrapper.unmount();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  it('requests read access, ignores old and unrelated files, and shows the newest capture', async () => {
    const old = fakeFile(firstName, Date.now() - 1);
    entries.push(old);
    await session.start();
    expect(picker).toHaveBeenCalledExactlyOnceWith({
      mode: 'read',
      startIn: 'documents',
      id: 'tarkov-screenshots',
    });
    expect(session.status.value).toBe('watching');
    await vi.advanceTimersByTimeAsync(0);
    expect(session.position.value).toBeNull();
    expect(old.getFile).toHaveBeenCalledTimes(1);
    const unrelated = fakeFile(plainName);
    const start = Date.now();
    const newer = fakeFile(secondName, start + 20);
    const older = fakeFile(firstName.replace('(0)', '(1)'), start + 10);
    entries.push(newer, unrelated, older);
    await vi.advanceTimersByTimeAsync(500);
    expect(session.position.value).toMatchObject({ x: 51.3, capturedAt: start + 20 });
    expect(unrelated.getFile).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(newer.getFile).toHaveBeenCalledTimes(1);
    expect(old.getFile).toHaveBeenCalledTimes(1);
    session.stop();
    expect(session.position.value).toBeNull();
    const scanCount = values.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1000);
    expect(values).toHaveBeenCalledTimes(scanCount);
  });
  it('publishes a capture that appears while the first listing is in flight', async () => {
    const pendingListing = Promise.withResolvers<undefined>();
    values.mockImplementationOnce(async function* () {
      await pendingListing.promise;
      yield* entries;
    });
    await session.start();
    await vi.advanceTimersByTimeAsync(10);
    entries.push(fakeFile(firstName));
    pendingListing.resolve(undefined);
    await vi.advanceTimersByTimeAsync(1);
    expect(session.position.value?.x).toBe(-31.94);
  });
  it('clears the previous map position and accepts only new captures in the same session', async () => {
    await session.start();
    entries.push(fakeFile(firstName));
    await vi.advanceTimersByTimeAsync(0);
    expect(session.position.value?.x).toBe(-31.94);
    const pendingListing = Promise.withResolvers<undefined>();
    const previousMapCapture = fakeFile(secondName, Date.now() + 100);
    values.mockImplementationOnce(async function* () {
      yield previousMapCapture;
      await pendingListing.promise;
    });
    await vi.advanceTimersByTimeAsync(500);
    expect(previousMapCapture.getFile).toHaveBeenCalledOnce();
    session.resetPosition();
    expect(session.position.value).toBeNull();
    pendingListing.resolve(undefined);
    await vi.advanceTimersByTimeAsync(1);
    expect(session.position.value).toBeNull();
    entries.push(fakeFile(secondName.replace('(10)', '(11)')));
    await vi.advanceTimersByTimeAsync(500);
    expect(session.status.value).toBe('watching');
    expect(session.position.value?.x).toBe(51.3);
    expect(picker).toHaveBeenCalledOnce();
  });
  it('skips an unreadable capture and keeps watching for later positions', async () => {
    const unreadable = fakeFile(firstName);
    unreadable.getFile.mockRejectedValueOnce(new DOMException('File locked', 'NotReadableError'));
    entries.push(unreadable);
    await session.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(session.status.value).toBe('watching');
    expect(session.position.value).toBeNull();
    entries.push(fakeFile(secondName));
    await vi.advanceTimersByTimeAsync(500);
    expect(session.position.value?.x).toBe(51.3);
  });
  it('retries the only capture after a temporary metadata read error', async () => {
    const capture = fakeFile(firstName);
    capture.getFile.mockRejectedValueOnce(new DOMException('Still writing', 'NotReadableError'));
    entries.push(capture);
    await session.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(session.position.value).toBeNull();
    await vi.advanceTimersByTimeAsync(500);
    expect(session.position.value?.x).toBe(-31.94);
    await vi.advanceTimersByTimeAsync(500);
    expect(capture.getFile).toHaveBeenCalledTimes(2);
  });
  it('backs off for a large folder and restores the short interval when it shrinks', async () => {
    entries = Array.from({ length: 1000 }, (_, i) => fakeFile(`ordinary-${i}.png`));
    await session.start();
    await vi.advanceTimersByTimeAsync(500);
    expect(values).toHaveBeenCalledTimes(1);
    entries = [fakeFile(firstName)];
    await vi.advanceTimersByTimeAsync(1000);
    expect(session.position.value?.x).toBe(-31.94);
    await vi.advanceTimersByTimeAsync(500);
    expect(values).toHaveBeenCalledTimes(3);
  });
  it('reports lost directory access and lets the user start again with following off', async () => {
    values.mockImplementationOnce(async function* () {
      yield await Promise.reject(new DOMException('Folder access revoked', 'NotAllowedError'));
    });
    await session.start();
    session.setFollow(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(session.status.value).toBe('error');
    expect(session.follow.value).toBe(false);
    await session.start();
    expect(session.status.value).toBe('watching');
  });
  it('stops reading later files as soon as the current session ends', async () => {
    const pendingMetadata = Promise.withResolvers<{ lastModified: number }>();
    const first = fakeFile(firstName);
    const second = fakeFile(secondName);
    first.getFile.mockReturnValueOnce(pendingMetadata.promise);
    entries.push(first, second);
    await session.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(first.getFile).toHaveBeenCalledOnce();
    session.stop();
    pendingMetadata.resolve({ lastModified: Date.now() + 1 });
    await vi.advanceTimersByTimeAsync(1);
    expect(second.getFile).not.toHaveBeenCalled();
    expect(session.position.value).toBeNull();
  });
  it('returns to idle if the picker was canceled and reports other picker failures', async () => {
    picker.mockRejectedValueOnce(new DOMException('Canceled', 'AbortError'));
    await session.start();
    expect(session.status.value).toBe('idle');
    picker.mockRejectedValueOnce(new DOMException('Folder pick failed', 'SecurityError'));
    await session.start();
    expect(session.status.value).toBe('error');
  });
  it('pauses polling when hidden and catches up immediately when visible', async () => {
    const hidden = vi.mocked(Object.getOwnPropertyDescriptor(document, 'hidden')!.get!);
    await session.start();
    await vi.advanceTimersByTimeAsync(0);
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    entries.push(fakeFile(firstName));
    const scanCount = values.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1000);
    expect(values).toHaveBeenCalledTimes(scanCount);
    expect(session.position.value).toBeNull();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(0);
    expect(session.position.value?.x).toBe(-31.94);
  });
  it('discards a folder selection if the map session stopped while the picker was open', async () => {
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof picker>>>();
    picker.mockReturnValueOnce(pending.promise);
    const started = session.start();
    session.stop();
    pending.resolve({ values });
    await started;
    expect(session.status.value).toBe('idle');
    await vi.advanceTimersByTimeAsync(1000);
    expect(picker).toHaveBeenCalledOnce();
    expect(values).not.toHaveBeenCalled();
    expect(session.position.value).toBeNull();
  });
});
