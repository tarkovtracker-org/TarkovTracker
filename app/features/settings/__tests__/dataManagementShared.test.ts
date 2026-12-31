import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { useImportDateFormatter } from '@/features/settings/dataManagementShared';
const { useI18nMock } = vi.hoisted(() => ({ useI18nMock: vi.fn() }));
mockNuxtImport('useI18n', () => useI18nMock);
describe('useImportDateFormatter', () => {
  it('follows the app language, including after it changes', () => {
    const locale = ref('de');
    useI18nMock.mockReturnValue({ locale });
    const formatDate = useImportDateFormatter();
    const timestamp = new Date(2026, 4, 9, 15, 30).getTime();
    expect(formatDate(timestamp)).toBe('9. Mai 2026, 15:30');
    locale.value = 'fr';
    expect(formatDate(timestamp)).toBe('9 mai 2026, 15:30');
  });
});
