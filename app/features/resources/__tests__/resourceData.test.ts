import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CATEGORY_LABEL_FALLBACKS,
  getGuidePrimaryAction,
  getGuideQuickActions,
  getGuideSecondaryLinks,
  getGuideStepsHeading,
  getGuideTocEntries,
  getPrimaryAction,
  getSecondaryActions,
  isResourceCategory,
  matchesResourceSearch,
  resolveActiveSectionId,
  RESOURCE_CATEGORIES,
  RESOURCES,
  splitSecondaryActions,
} from '@/utils/resources/resourceData';
type LocaleNode = Record<string, unknown>;
const en = JSON.parse(readFileSync(join(process.cwd(), 'app/locales/en.json'), 'utf8')) as {
  page: {
    resources: {
      items: Record<string, { name?: string; description?: string }>;
      guides: Record<string, LocaleNode>;
      categories: Record<string, string>;
      category_badges: Record<string, string>;
      actions: Record<string, string>;
      guide_sections: Record<string, string>;
    };
  };
};
const resourcesLocale = en.page.resources;
const nonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;
const expectedGuideKeys = (
  steps: readonly number[],
  tips: number,
  faq: readonly number[],
  troubleshooting = 0,
  compatibility = false
): string[] => {
  const keys = ['overview'];
  if (compatibility) keys.push('compatibility');
  for (const n of steps) {
    keys.push(`step_${n}_title`, `step_${n}_desc`);
  }
  for (let n = 1; n <= troubleshooting; n++) {
    keys.push(`troubleshooting_${n}_title`, `troubleshooting_${n}_desc`);
  }
  for (let n = 1; n <= tips; n++) {
    keys.push(`tip_${n}`);
  }
  for (const n of faq) {
    keys.push(`faq_${n}_q`, `faq_${n}_a`);
  }
  return keys;
};
describe('resourceData locale parity', () => {
  it('links to first-party armor plate rankings from Resources', () => {
    const resource = RESOURCES.find(({ slug }) => slug === 'armor_plates');
    expect(resource).toBeDefined();
    expect(getPrimaryAction(resource!)).toMatchObject({
      href: '/resources/armor-plates',
      kind: 'internal',
      external: false,
    });
  });
  it('defines at least one resource', () => {
    expect(RESOURCES.length).toBeGreaterThan(0);
  });
  it('does not include a self-referential TarkovTracker featured card', () => {
    expect(RESOURCES.some((resource) => resource.slug === 'tarkovtracker')).toBe(false);
  });
  it('validates resource categories safely', () => {
    for (const category of RESOURCE_CATEGORIES) {
      expect(isResourceCategory(category)).toBe(true);
    }
    expect(isResourceCategory('unknown')).toBe(false);
    expect(isResourceCategory(undefined)).toBe(false);
  });
  it('covers every category with at least one resource', () => {
    for (const category of RESOURCE_CATEGORIES) {
      expect(
        RESOURCES.some((resource) => resource.category === category),
        `missing resources for ${category}`
      ).toBe(true);
      expect(nonEmptyString(resourcesLocale.categories[category])).toBe(true);
      expect(nonEmptyString(resourcesLocale.category_badges[category])).toBe(true);
      expect(CATEGORY_LABEL_FALLBACKS[category]).toBeTruthy();
    }
  });
  it.each(RESOURCES.map((resource) => [resource.slug, resource] as const))(
    'has non-empty item name and description for %s',
    (slug) => {
      const item = resourcesLocale.items[slug];
      expect(item, `missing page.resources.items.${slug}`).toBeDefined();
      expect(nonEmptyString(item?.name), `page.resources.items.${slug}.name`).toBe(true);
      expect(nonEmptyString(item?.description), `page.resources.items.${slug}.description`).toBe(
        true
      );
    }
  );
  it.each(RESOURCES.map((resource) => [resource.slug, resource] as const))(
    'defines a non-empty primary action and secondary links for %s',
    (_slug, resource) => {
      const primary = getPrimaryAction(resource);
      expect(primary).not.toBeNull();
      expect(nonEmptyString(primary?.labelFallback)).toBe(true);
      expect(resource.keywords.length).toBeGreaterThan(0);
      const secondary = getSecondaryActions(resource);
      if (primary?.external) {
        expect(secondary.every((action) => action.href !== primary.href)).toBe(true);
      }
    }
  );
  it.each(
    RESOURCES.filter((resource) => resource.hasGuide).map(
      (resource) => [resource.slug, resource] as const
    )
  )('has matching guide locale keys for %s', (slug, resource) => {
    const guideConfig = resource.guide;
    if (!guideConfig) {
      throw new Error(`${slug} hasGuide without guide config`);
    }
    if (guideConfig.stepsHeadingKey) {
      const sectionKey = guideConfig.stepsHeadingKey.split('.').pop() ?? '';
      expect(nonEmptyString(resourcesLocale.guide_sections[sectionKey])).toBe(true);
      expect(nonEmptyString(guideConfig.stepsHeadingFallback)).toBe(true);
    }
    for (const action of getGuideQuickActions(resource)) {
      const actionKey = action.labelKey.split('.').pop() ?? '';
      expect(nonEmptyString(resourcesLocale.actions[actionKey])).toBe(true);
      expect(nonEmptyString(action.labelFallback)).toBe(true);
    }
    const guideLocale = resourcesLocale.guides[slug];
    if (!guideLocale) {
      throw new Error(`missing page.resources.guides.${slug}`);
    }
    const requiredKeys = expectedGuideKeys(
      guideConfig.steps,
      guideConfig.tips,
      guideConfig.faq,
      guideConfig.troubleshooting ?? 0,
      Boolean(guideConfig.compatibility)
    );
    for (const key of requiredKeys) {
      expect(
        nonEmptyString(guideLocale[key]),
        `missing or empty page.resources.guides.${slug}.${key}`
      ).toBe(true);
    }
    const localeKeys = Object.keys(guideLocale);
    for (const key of localeKeys) {
      if (key === 'overview' || key === 'compatibility') continue;
      const stepMatch = key.match(/^step_(\d+)_(?:title|desc)$/);
      if (stepMatch) {
        expect(guideConfig.steps, `orphan ${slug}.${key}`).toContain(Number(stepMatch[1]));
        continue;
      }
      const troubleshootingMatch = key.match(/^troubleshooting_(\d+)_(?:title|desc)$/);
      if (troubleshootingMatch) {
        expect(Number(troubleshootingMatch[1]), `orphan ${slug}.${key}`).toBeLessThanOrEqual(
          guideConfig.troubleshooting ?? 0
        );
        continue;
      }
      const tipMatch = key.match(/^tip_(\d+)$/);
      if (tipMatch) {
        expect(Number(tipMatch[1]), `orphan ${slug}.${key}`).toBeLessThanOrEqual(guideConfig.tips);
        continue;
      }
      const faqMatch = key.match(/^faq_(\d+)_[qa]$/);
      if (faqMatch) {
        expect(guideConfig.faq, `orphan ${slug}.${key}`).toContain(Number(faqMatch[1]));
        continue;
      }
      expect.fail(`unrecognized guide locale key ${slug}.${key}`);
    }
  });
  it('keeps translated guide entries bound to their original topics after reordering', () => {
    const ratScanner = RESOURCES.find((resource) => resource.slug === 'ratscanner');
    const migration = RESOURCES.find((resource) => resource.slug === 'tarkovtracker_org_vs_io');
    expect(ratScanner?.guide?.steps).toEqual([1, 2, 3, 5, 4]);
    expect(ratScanner?.guide?.faq).toEqual([1, 2, 4]);
    expect(migration?.guide?.faq).toEqual([3, 5, 4]);
    expect(resourcesLocale.guides.ratscanner?.step_4_title).toBe('Scan an item');
    expect(resourcesLocale.guides.ratscanner?.step_5_title).toContain('Connect TarkovTracker.org');
  });
  it('returns custom or default steps headings for guides', () => {
    const orgGuide = RESOURCES.find((entry) => entry.slug === 'tarkovtracker_org_vs_io');
    const monitorGuide = RESOURCES.find((entry) => entry.slug === 'tarkovmonitor');
    expect(getGuideStepsHeading(orgGuide)).toEqual({
      key: 'page.resources.guide_sections.migration_steps',
      fallback: 'Move Your Progress to TarkovTracker.org',
    });
    expect(getGuideStepsHeading(monitorGuide)).toEqual({
      key: 'common.getting_started',
      fallback: 'Getting Started',
    });
    expect(getGuideStepsHeading(undefined)).toEqual({
      key: 'common.getting_started',
      fallback: 'Getting Started',
    });
  });
  it('builds ordered guide TOC entries and resolves active scroll sections', () => {
    const monitor = RESOURCES.find((entry) => entry.slug === 'tarkovmonitor');
    expect(getGuideTocEntries(monitor).map((entry) => entry.id)).toEqual([
      'overview',
      'setup',
      'video',
      'troubleshooting',
      'tips',
      'faq',
    ]);
    expect(getGuideTocEntries(undefined)).toEqual([]);
    expect(
      resolveActiveSectionId(
        [
          { id: 'overview', top: -100 },
          { id: 'setup', top: 40 },
          { id: 'faq', top: 300 },
        ],
        80
      )
    ).toBe('setup');
    expect(resolveActiveSectionId([{ id: 'setup', top: 200 }], 80)).toBe('setup');
    expect(resolveActiveSectionId([], 80)).toBe('overview');
  });
  it('assigns distinct fallback icons to resources without a logo', () => {
    const seasonal = RESOURCES.find((entry) => entry.slug === 'seasonal_modifiers');
    const cultist = RESOURCES.find((entry) => entry.slug === 'cultistcircle');
    expect(seasonal?.icon).toBe('i-mdi-tune-variant');
    expect(cultist?.icon).toBe('i-mdi-circle-double');
  });
  it('does not declare guide configs for resources without hasGuide', () => {
    for (const resource of RESOURCES.filter((entry) => !entry.hasGuide)) {
      expect(resource.guide, `${resource.slug} should not define guide`).toBeUndefined();
      expect(resourcesLocale.guides[resource.slug]).toBeUndefined();
    }
  });
  it('every guide with a videoId has a valid YouTube video id format', () => {
    const videoGuides = RESOURCES.filter((entry) => entry.videoId);
    expect(videoGuides.length).toBeGreaterThan(0);
    for (const resource of videoGuides) {
      expect(resource.videoId, `${resource.slug} videoId`).toMatch(/^[\w-]{11}$/);
    }
  });
  it('finds the Team Finder under community and does not duplicate its invite', () => {
    const resource = RESOURCES.find((entry) => entry.slug === 'tarkov_team_finder');
    if (!resource) throw new Error('tarkov_team_finder missing');
    expect(resource.category).toBe('community');
    expect(isResourceCategory('community')).toBe(true);
    expect(
      matchesResourceSearch(
        resource,
        'lfg',
        'Tarkov Team Finder',
        'Find teammates',
        'Community & LFG'
      )
    ).toBe(true);
    expect(getPrimaryAction(resource)).toMatchObject({
      kind: 'external',
      href: 'https://discord.gg/vhDQz3fawe',
      labelKey: 'page.resources.actions.join_discord',
    });
    expect(getSecondaryActions(resource)).toEqual([]);
  });
  it('matches search queries against name, purpose, and keywords', () => {
    const ratScanner = RESOURCES.find((resource) => resource.slug === 'ratscanner');
    if (!ratScanner) throw new Error('ratscanner missing');
    expect(
      matchesResourceSearch(ratScanner, 'scanner', 'RatScanner', 'Scan tooltips', 'Companion Apps')
    ).toBe(true);
    expect(
      matchesResourceSearch(ratScanner, 'API', 'RatScanner', 'Scan tooltips', 'Companion Apps')
    ).toBe(false);
  });
  it('uses a read guide action and empty secondary links for official guides', () => {
    const orgGuide = RESOURCES.find((resource) => resource.slug === 'tarkovtracker_org_vs_io');
    if (!orgGuide) throw new Error('tarkovtracker_org_vs_io missing');
    expect(orgGuide.category).toBe('tarkovtracker_guides');
    const primary = getPrimaryAction(orgGuide);
    expect(primary).toMatchObject({
      kind: 'internal',
      href: '/resources/tarkovtracker_org_vs_io',
      labelFallback: 'Read guide',
    });
    expect(splitSecondaryActions(orgGuide)).toEqual({ highlighted: null, more: [] });
  });
  it('keeps one secondary action visible and groups the rest as more', () => {
    const tarkovdev = RESOURCES.find((resource) => resource.slug === 'tarkovdev');
    if (!tarkovdev) throw new Error('tarkovdev missing');
    const split = splitSecondaryActions(tarkovdev);
    expect(split.highlighted).not.toBeNull();
    expect(split.more.length).toBeGreaterThan(0);
    expect(getSecondaryActions(tarkovdev).length).toBe(
      (split.highlighted ? 1 : 0) + split.more.length
    );
  });
  it('uses a download release action for companion app guides', () => {
    const ratScanner = RESOURCES.find((resource) => resource.slug === 'ratscanner');
    if (!ratScanner) throw new Error('ratscanner missing');
    const primary = getGuidePrimaryAction(ratScanner);
    expect(primary?.href).toBe('https://github.com/RatScanner/RatScanner/releases');
    expect(primary?.labelFallback).toBe('Download latest release');
  });
  it('labels the project website as a secondary link on API guides', () => {
    const tarkovdev = RESOURCES.find((resource) => resource.slug === 'tarkovdev');
    if (!tarkovdev) throw new Error('tarkovdev missing');
    const website = getGuideSecondaryLinks(tarkovdev).find(
      (action) => action.href === 'https://tarkov.dev/'
    );
    expect(website).toMatchObject({
      labelKey: 'page.resources.link_types.project_website',
      labelFallback: 'Project website',
    });
  });
});
