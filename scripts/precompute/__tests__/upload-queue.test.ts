import { describe, expect, it } from 'vitest';
import { createUploadQueue, UploadQueueStopped } from '../upload-queue';
function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
describe('upload queue', () => {
  it('never runs more uploads than the limit and returns results in insertion order', async () => {
    const queue = createUploadQueue<number>(2);
    const gates = [0, 1, 2, 3].map(() => deferred());
    let active = 0;
    let peak = 0;
    const started: number[] = [];
    gates.forEach((gate, index) =>
      queue.add(async () => {
        started.push(index);
        active++;
        peak = Math.max(peak, active);
        await gate.promise;
        active--;
        return index;
      })
    );
    await settle();
    expect(started).toEqual([0, 1]);
    gates[1]!.resolve();
    await settle();
    expect(started).toEqual([0, 1, 2]);
    gates[3]!.resolve();
    gates[2]!.resolve();
    gates[0]!.resolve();
    await expect(queue.drain()).resolves.toEqual([0, 1, 2, 3]);
    expect(peak).toBe(2);
  });
  it('waits for in-flight uploads, skips queued ones and throws the earliest queued failure', async () => {
    const queue = createUploadQueue<string>(2);
    const first = deferred<string>();
    const second = deferred<string>();
    let queuedRan = false;
    queue.add(() => first.promise);
    queue.add(() => second.promise);
    queue.add(async () => {
      queuedRan = true;
      return 'queued';
    });
    second.reject(new Error('second failed'));
    await settle();
    let drained = false;
    const result = queue.drain().finally(() => (drained = true));
    await settle();
    expect(drained).toBe(false);
    first.reject(new Error('first failed'));
    await expect(result).rejects.toThrow('first failed');
    expect(queuedRan).toBe(false);
  });
  it('refuses new uploads after a failure so the producer stops', async () => {
    const queue = createUploadQueue<string>(1);
    queue.add(async () => {
      throw new Error('upload failed');
    });
    await settle();
    expect(() => queue.add(async () => 'late')).toThrow(UploadQueueStopped);
    await expect(queue.drain()).rejects.toThrow('upload failed');
  });
  it('stop() skips waiting uploads, lets started ones finish and never reports partial results', async () => {
    const queue = createUploadQueue<string>(1);
    const gate = deferred<string>();
    let queuedRan = false;
    queue.add(() => gate.promise);
    queue.add(async () => {
      queuedRan = true;
      return 'queued';
    });
    queue.stop();
    expect(() => queue.add(async () => 'late')).toThrow(UploadQueueStopped);
    gate.resolve('started');
    await expect(queue.drain()).rejects.toThrow(UploadQueueStopped);
    expect(queuedRan).toBe(false);
  });
  it('drains an empty queue and rejects an invalid limit', async () => {
    await expect(createUploadQueue().drain()).resolves.toEqual([]);
    expect(() => createUploadQueue(0)).toThrow('Invalid upload concurrency');
  });
});
