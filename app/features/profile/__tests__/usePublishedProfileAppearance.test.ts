import { flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { effectScope, ref } from 'vue';
import { usePublishedProfileAppearance } from '@/features/profile/usePublishedProfileAppearance';
import { DEFAULT_PROFILE_CUSTOMIZATION } from '@/utils/profileAppearance';
import type { SupabaseClient } from '@supabase/supabase-js';
describe('usePublishedProfileAppearance', () => {
  it('keeps drafts out of the database until Publish and removes only the owner row', async () => {
    const maybeSingle = vi.fn().mockResolvedValue({ data: null });
    const eq = vi.fn().mockReturnValue({ maybeSingle });
    const remove = vi.fn().mockResolvedValue({ error: null });
    const upsert = vi.fn().mockResolvedValue({ error: null });
    const client = {
      from: vi.fn().mockReturnValue({
        select: () => ({ eq }),
        upsert,
        delete: () => ({ eq: remove }),
      }),
    } as unknown as SupabaseClient;
    const scope = effectScope();
    const owner = ref<string | null>('owner');
    try {
      const publication = scope.run(() => usePublishedProfileAppearance(client, owner, vi.fn()))!;
      await flushPromises();
      expect(upsert).not.toHaveBeenCalled();
      const draft = { ...DEFAULT_PROFILE_CUSTOMIZATION, bio: 'Published only on click' };
      await publication.publish(draft, null);
      expect(upsert).toHaveBeenCalledWith({
        appearance: draft,
        tarkov_uid: null,
        user_id: 'owner',
      });
      expect(publication.published.value?.appearance.bio).toBe(draft.bio);
      await publication.unpublish();
      expect(remove).toHaveBeenCalledWith('user_id', 'owner');
      expect(publication.published.value).toBeNull();
    } finally {
      scope.stop();
    }
  });
});
