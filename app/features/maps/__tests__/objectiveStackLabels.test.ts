import { describe, expect, it, vi } from 'vitest';
import { createObjectiveStackButton, describeStack } from '@/features/maps/utils/objectiveStack';
describe('objective cluster labels', () => {
  it('says when a cluster holds storyline steps, and how many', () => {
    expect(describeStack(3, 0)[0]).toBe('maps.tooltip.stacked_objectives');
    expect(describeStack(3, 3)).toEqual(['maps.story.cluster', expect.anything()]);
    const [key, values] = describeStack(3, 2);
    expect(key).toBe('maps.story.cluster_mixed');
    expect(Object.values(values)).toEqual(expect.arrayContaining([3, 2]));
  });
  it('names each storyline step on hover and to screen readers', () => {
    const button = createObjectiveStackButton(3, '3 objectives', vi.fn(), ['Find A', 'Find B']);
    expect(button.title).toBe('3 objectives\nFind A\nFind B');
    expect(button.getAttribute('aria-label')).toBe('3 objectives. Find A. Find B');
    // Only a cluster of nothing but storyline steps carries the star.
    expect(button.textContent).toBe('3');
    expect(createObjectiveStackButton(2, 'label', vi.fn(), ['A', 'B']).textContent).toBe('✦2');
  });
  it('opens the list of what it holds', () => {
    const onSelect = vi.fn();
    createObjectiveStackButton(2, 'label', onSelect).click();
    expect(onSelect).toHaveBeenCalledOnce();
  });
});
