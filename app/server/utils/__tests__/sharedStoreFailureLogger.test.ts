import { describe, expect, it, vi } from 'vitest';
import { logSharedStoreFailure } from '@/server/utils/sharedStoreFailureLogger';
describe('logSharedStoreFailure', () => {
  it('logs the action, error message, and key under the given message', () => {
    const logger = { warn: vi.fn() };
    const onError = logSharedStoreFailure(logger, 'Example cache operation failed');
    onError({ action: 'read', error: new Error('cache down'), key: 'user-1' });
    expect(logger.warn).toHaveBeenCalledWith('Example cache operation failed', {
      action: 'read',
      error: 'cache down',
      key: 'user-1',
    });
  });
  it('stringifies non-Error failures and ignores extra context fields', () => {
    const logger = { warn: vi.fn() };
    const onError = logSharedStoreFailure(logger, 'Example rate-limit cache operation failed');
    const failure = { action: 'write', error: 503, key: 'ip:198.51.100.8', prefix: 'example-rate' };
    onError(failure);
    expect(logger.warn).toHaveBeenCalledWith('Example rate-limit cache operation failed', {
      action: 'write',
      error: '503',
      key: 'ip:198.51.100.8',
    });
  });
});
