import { describe, expect, it } from 'vitest';
import { ref } from 'vue';
import { useMapReputationFilter } from '@/features/tasks/composables/useMapReputationFilter';
import type { Task } from '@/types/tarkov';
const quests = (...rewards: number[]) =>
  rewards.map((standing, index) => ({
    id: String(index),
    finishRewards: { traderStanding: [{ trader: { id: 't', name: 'T' }, standing }] },
  })) as Task[];
describe('useMapReputationFilter', () => {
  it('follows the open map and returns to the requested minimum when it is offered again', () => {
    const eligible = ref(quests(0.02, 0.1, 0.25));
    const { levels, minimum } = useMapReputationFilter(() => eligible.value);
    minimum.value = 0.1;
    expect([levels.value, minimum.value]).toEqual([[0.02, 0.1, 0.25], 0.1]);
    // Another map without that exact reward keeps the same meaning: 0.10 or more.
    eligible.value = quests(0.02, 0.2);
    expect(minimum.value).toBe(0.2);
    // Without a quest that qualifies, the map shows all quests instead of none.
    eligible.value = quests(0.02);
    expect(minimum.value).toBeNull();
    eligible.value = [];
    expect([levels.value, minimum.value]).toEqual([[], null]);
    eligible.value = quests(0.02, 0.1);
    expect(minimum.value).toBe(0.1);
    minimum.value = null;
    expect(minimum.value).toBeNull();
  });
});
