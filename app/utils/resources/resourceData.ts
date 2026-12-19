type ResourceLinkType = 'website' | 'github' | 'discord' | 'api' | 'download';
export type ResourceCategory =
  | 'tarkovtracker_guides'
  | 'companion_apps'
  | 'data_and_apis'
  | 'calculators_and_reference'
  | 'community';
type ResourcePrimaryAction =
  'guide' | 'website' | 'api' | 'planner' | 'ammo' | 'armor_plates' | 'discord';
interface ResourceLink {
  type: ResourceLinkType;
  url: string;
}
export interface ResourceGuideConfig {
  steps: readonly number[];
  tips: number;
  faq: readonly number[];
  troubleshooting?: number;
  compatibility?: boolean;
  stepsHeadingKey?: string;
  stepsHeadingFallback?: string;
  quickActions?: ResourceAction[];
  shareImage?: {
    src: string;
    width: number;
    height: number;
    altKey: `seo.${string}`;
  };
}
interface ResourceBase {
  slug: string;
  logo: string | null;
  icon?: string;
  category: ResourceCategory;
  videoId?: string;
  hasIndependentModeration?: boolean;
  links: ResourceLink[];
  primaryAction: ResourcePrimaryAction;
  keywords: string[];
}
export interface ResourceWithGuide extends ResourceBase {
  hasGuide: true;
  guide: ResourceGuideConfig;
}
export interface ResourceWithoutGuide extends ResourceBase {
  hasGuide: false;
  guide?: never;
}
export type Resource = ResourceWithGuide | ResourceWithoutGuide;
export interface ResourceAction {
  kind: 'internal' | 'external';
  href: string;
  labelKey: string;
  labelFallback: string;
  icon: string;
  external: boolean;
}
export interface ResourceMetaItem {
  labelKey: string;
  labelFallback: string;
}
export const RESOURCE_CATEGORIES: ResourceCategory[] = [
  'tarkovtracker_guides',
  'companion_apps',
  'data_and_apis',
  'calculators_and_reference',
  'community',
];
export const isResourceCategory = (value: unknown): value is ResourceCategory =>
  typeof value === 'string' && RESOURCE_CATEGORIES.includes(value as ResourceCategory);
export const CATEGORY_LABEL_FALLBACKS: Record<ResourceCategory, string> = {
  tarkovtracker_guides: 'TarkovTracker.org Guides',
  companion_apps: 'Companion Apps',
  data_and_apis: 'Data & Developer Tools',
  calculators_and_reference: 'Calculators & Reference',
  community: 'Community & LFG',
};
export const CATEGORY_BADGE_FALLBACKS: Record<ResourceCategory, string> = {
  tarkovtracker_guides: 'Official Guide',
  companion_apps: 'Desktop App',
  data_and_apis: 'Data Platform',
  calculators_and_reference: 'Reference',
  community: 'Discord Community',
};
export const RESOURCE_META_ITEMS: Record<ResourceCategory, ResourceMetaItem[]> = {
  tarkovtracker_guides: [
    {
      labelKey: 'page.resources.meta.maintained_by_team',
      labelFallback: 'Maintained by the TarkovTracker.org team',
    },
  ],
  companion_apps: [
    { labelKey: 'page.resources.meta.windows', labelFallback: 'Windows' },
    { labelKey: 'page.resources.meta.setup_time', labelFallback: '5-minute setup' },
  ],
  data_and_apis: [
    { labelKey: 'page.resources.meta.community_data', labelFallback: 'Community maintained' },
    { labelKey: 'page.resources.meta.free_json_api', labelFallback: 'Free JSON API' },
  ],
  calculators_and_reference: [
    { labelKey: 'page.resources.meta.web_tool', labelFallback: 'Web tool' },
    { labelKey: 'page.resources.meta.no_account', labelFallback: 'No account required' },
  ],
  community: [],
};
const internalAction = (
  href: string,
  labelKey: string,
  labelFallback: string,
  icon: string
): ResourceAction => ({
  kind: 'internal',
  href,
  labelKey,
  labelFallback,
  icon,
  external: false,
});
const openImportsAction = internalAction(
  '/settings#imports',
  'page.resources.actions.open_imports',
  'Open Imports',
  'i-mdi-database-import-outline'
);
const createApiTokenAction = internalAction(
  '/settings#api',
  'page.resources.actions.create_api_token',
  'Create API token',
  'i-mdi-key-variant'
);
export const RESOURCES: Resource[] = [
  {
    slug: 'ammo',
    logo: null,
    icon: 'i-mdi-chart-scatter-plot',
    category: 'calculators_and_reference',
    hasGuide: false,
    primaryAction: 'ammo',
    keywords: [
      'ammo',
      'ammunition',
      'caliber',
      'damage',
      'penetration',
      'flea',
      'traders',
      'loyalty',
      'unlocks',
    ],
    links: [],
  },
  {
    slug: 'armor_plates',
    logo: null,
    icon: 'i-mdi-shield-outline',
    category: 'calculators_and_reference',
    hasGuide: false,
    primaryAction: 'armor_plates',
    keywords: ['armor', 'armour', 'plate', 'ceramic', 'repair', 'mobility', 'durability', 'gac'],
    links: [],
  },
  {
    slug: 'seasonal_modifiers',
    logo: null,
    icon: 'i-mdi-tune-variant',
    category: 'calculators_and_reference',
    hasGuide: false,
    primaryAction: 'planner',
    keywords: ['season', 'untar', 'perks', 'drawbacks', 'points', 'modifier'],
    links: [],
  },
  {
    slug: 'tarkovtracker_org_vs_io',
    logo: '/img/logos/tarkovtrackerlogo-mini.webp',
    category: 'tarkovtracker_guides',
    hasGuide: true,
    guide: {
      steps: [1, 2, 3, 4, 5],
      tips: 0,
      faq: [3, 5, 4],
      stepsHeadingKey: 'page.resources.guide_sections.migration_steps',
      stepsHeadingFallback: 'Move Your Progress to TarkovTracker.org',
      quickActions: [openImportsAction, createApiTokenAction],
    },
    primaryAction: 'guide',
    keywords: ['io', 'org', 'difference', 'domain', 'migration', 'official', 'faq'],
    links: [],
  },
  {
    slug: 'tarkovmonitor',
    videoId: 'HGwD4drUq0I',
    logo: '/img/logos/tarkovmonitorlogo.avif',
    category: 'companion_apps',
    hasGuide: true,
    guide: {
      steps: [1, 2, 3, 4],
      tips: 2,
      faq: [1, 2, 3],
      troubleshooting: 3,
      compatibility: true,
      quickActions: [createApiTokenAction],
    },
    primaryAction: 'guide',
    keywords: ['desktop', 'raid', 'sync', 'companion', 'progress', 'logs', 'quest'],
    links: [
      { type: 'website', url: 'https://tarkov.dev/tarkov-monitor' },
      { type: 'github', url: 'https://github.com/the-hideout/TarkovMonitor' },
      { type: 'discord', url: 'https://discord.gg/bgpejCuFDf' },
    ],
  },
  {
    slug: 'ratscanner',
    logo: '/img/logos/ratscannerlogo.webp',
    category: 'companion_apps',
    hasGuide: true,
    videoId: 'EIyZYFCLgNo',
    guide: {
      steps: [1, 2, 3, 5, 4],
      tips: 2,
      faq: [1, 2, 4],
      troubleshooting: 4,
      compatibility: true,
      quickActions: [createApiTokenAction],
    },
    primaryAction: 'guide',
    keywords: ['scanner', 'desktop', 'market', 'barter', 'tooltip', 'price', 'quest'],
    links: [
      { type: 'website', url: 'https://ratscanner.com' },
      { type: 'github', url: 'https://github.com/RatScanner/RatScanner' },
      { type: 'discord', url: 'https://discord.gg/VagecDrcsW' },
    ],
  },
  {
    slug: 'keeporsell',
    logo: '/img/logos/keeporsell.png',
    category: 'companion_apps',
    hasGuide: false,
    primaryAction: 'website',
    keywords: [
      'stash',
      'sell',
      'keep',
      'flea',
      'trader',
      'price',
      'scanner',
      'overlay',
      'quest',
      'hideout',
    ],
    links: [
      { type: 'website', url: 'https://github.com/ErlandssonA/Keep-or-Sell#download' },
      { type: 'download', url: 'https://github.com/ErlandssonA/Keep-or-Sell/releases/latest' },
    ],
  },
  {
    slug: 'tarkovdev',
    logo: '/img/logos/tarkovdevlogo.webp',
    category: 'data_and_apis',
    hasGuide: true,
    guide: {
      steps: [1, 2, 3],
      tips: 1,
      faq: [1, 2],
      stepsHeadingKey: 'page.resources.guide_sections.ways_to_use',
      stepsHeadingFallback: 'Ways to Use Tarkov.dev',
    },
    primaryAction: 'api',
    keywords: ['api', 'json', 'data', 'developer', 'items', 'quests', 'market', 'traders'],
    links: [
      { type: 'api', url: 'https://json.tarkov.dev/endpoints' },
      { type: 'website', url: 'https://tarkov.dev/' },
      { type: 'github', url: 'https://github.com/the-hideout' },
      { type: 'discord', url: 'https://discord.gg/bgpejCuFDf' },
    ],
  },
  {
    slug: 'cultistcircle',
    logo: null,
    icon: 'i-mdi-circle-double',
    category: 'calculators_and_reference',
    hasGuide: true,
    guide: { steps: [1, 2], tips: 2, faq: [1, 2] },
    primaryAction: 'website',
    keywords: ['calculator', 'cultist', 'circle', 'recipe', 'rewards', 'sacrifice'],
    links: [{ type: 'website', url: 'https://cultistcircle.com' }],
  },
  {
    slug: 'tarkovchanges',
    logo: '/img/logos/tarkovchangeslogo.svg',
    category: 'calculators_and_reference',
    hasGuide: false,
    primaryAction: 'website',
    keywords: ['changes', 'patch', 'wipe', 'updates', 'diff', 'reference', 'changelog'],
    links: [{ type: 'website', url: 'https://tarkov-changes.com/' }],
  },
  {
    slug: 'tarkov_team_finder',
    logo: null,
    icon: 'i-mdi-discord',
    category: 'community',
    hasGuide: false,
    hasIndependentModeration: true,
    primaryAction: 'discord',
    keywords: ['discord', 'lfg', 'looking for group', 'teammates', 'squad', 'raids'],
    links: [{ type: 'discord', url: 'https://discord.gg/vhDQz3fawe' }],
  },
];
export const getResourceBySlug = (slug: string): Resource | undefined =>
  RESOURCES.find((r) => r.slug === slug);
const LINK_ICONS: Record<ResourceLinkType, string> = {
  website: 'i-mdi-web',
  github: 'i-mdi-github',
  discord: 'i-mdi-discord',
  api: 'i-mdi-api',
  download: 'i-mdi-download',
};
const LINK_LABEL_FALLBACKS: Record<ResourceLinkType, string> = {
  website: 'Open website',
  github: 'View source',
  discord: 'Community support',
  api: 'API documentation',
  download: 'Download',
};
const PRIMARY_WEBSITE_LABELS: Record<string, { key: string; fallback: string }> = {
  cultistcircle: {
    key: 'page.resources.actions.open_calculator',
    fallback: 'Open calculator',
  },
  tarkovchanges: {
    key: 'page.resources.actions.view_changes',
    fallback: 'View changes',
  },
  keeporsell: {
    key: 'page.resources.actions.setup_guide',
    fallback: 'Setup guide',
  },
};
const externalAction = (
  href: string,
  labelKey: string,
  labelFallback: string,
  icon: string
): ResourceAction => ({
  kind: 'external',
  href,
  labelKey,
  labelFallback,
  icon,
  external: true,
});
const apiAction = (resource: Resource): ResourceAction | null => {
  const apiLink = resource.links.find((link) => link.type === 'api');
  if (!apiLink) return null;
  return externalAction(
    apiLink.url,
    'common.api_documentation',
    'API documentation',
    LINK_ICONS.api
  );
};
const websiteAction = (resource: Resource): ResourceAction | null => {
  const websiteLink = resource.links.find((link) => link.type === 'website');
  if (!websiteLink) return null;
  const websiteLabel = PRIMARY_WEBSITE_LABELS[resource.slug] ?? {
    key: 'page.resources.actions.open_tool',
    fallback: 'Open tool',
  };
  return externalAction(
    websiteLink.url,
    websiteLabel.key,
    websiteLabel.fallback,
    LINK_ICONS.website
  );
};
const linkAction = (link: ResourceLink, projectWebsite = false): ResourceAction => {
  if (projectWebsite && link.type === 'website') {
    return externalAction(
      link.url,
      'page.resources.link_types.project_website',
      'Project website',
      LINK_ICONS.website
    );
  }
  return externalAction(
    link.url,
    `page.resources.link_types.${link.type}`,
    LINK_LABEL_FALLBACKS[link.type],
    LINK_ICONS[link.type]
  );
};
const defaultAction = (resource: Resource): ResourceAction | null => {
  if (resource.primaryAction === 'api') {
    const action = apiAction(resource);
    if (action) return action;
  }
  return websiteAction(resource);
};
const guideAction = (resource: Resource, useSetupLabel = true): ResourceAction => {
  const setupGuide = useSetupLabel && resource.category !== 'tarkovtracker_guides';
  return {
    kind: 'internal',
    href: `/resources/${resource.slug}`,
    labelKey: setupGuide
      ? 'page.resources.actions.setup_guide'
      : 'page.resources.actions.read_guide',
    labelFallback: setupGuide ? 'Setup guide' : 'Read guide',
    icon: 'i-mdi-book-open-page-variant',
    external: false,
  };
};
const INTERNAL_RESOURCE_ACTIONS: Partial<Record<ResourcePrimaryAction, ResourceAction>> = {
  ammo: internalAction(
    '/resources/ammo',
    'page.resources.actions.open_chart',
    'Open chart',
    'i-mdi-chart-scatter-plot'
  ),
  armor_plates: internalAction(
    '/resources/armor-plates',
    'page.resources.actions.open_plate_rankings',
    'Compare plates',
    'i-mdi-shield-outline'
  ),
  planner: internalAction(
    '/resources/seasonal-modifiers',
    'page.resources.actions.open_planner',
    'Open planner',
    'i-mdi-calculator-variant-outline'
  ),
};
export const getPrimaryAction = (resource: Resource): ResourceAction | null => {
  if (resource.primaryAction === 'discord') {
    const invite = resource.links.find((link) => link.type === 'discord');
    if (!invite) return null;
    return externalAction(
      invite.url,
      'page.resources.actions.join_discord',
      'Join Discord',
      LINK_ICONS.discord
    );
  }
  const tool = INTERNAL_RESOURCE_ACTIONS[resource.primaryAction];
  if (tool) return tool;
  if (resource.primaryAction === 'guide' && resource.hasGuide) {
    return guideAction(resource);
  }
  return defaultAction(resource);
};
export const getSecondaryActions = (resource: Resource): ResourceAction[] => {
  const primary = getPrimaryAction(resource);
  const guideActions =
    resource.hasGuide && resource.primaryAction !== 'guide' ? [guideAction(resource, false)] : [];
  const linkActions = resource.links
    .filter((link) => !(primary?.external && primary.href === link.url))
    .map((link) => linkAction(link));
  return [...guideActions, ...linkActions];
};
export const splitSecondaryActions = (
  resource: Resource
): { highlighted: ResourceAction | null; more: ResourceAction[] } => {
  const secondary = getSecondaryActions(resource);
  return {
    highlighted: secondary[0] ?? null,
    more: secondary.slice(1),
  };
};
export const getGuidePrimaryAction = (resource: Resource): ResourceAction | null => {
  if (resource.category === 'companion_apps') {
    const github = resource.links.find((link) => link.type === 'github');
    if (github) {
      return externalAction(
        `${github.url.replace(/\/$/, '')}/releases`,
        'page.resources.actions.download_release',
        'Download latest release',
        'i-mdi-download'
      );
    }
  }
  return defaultAction(resource);
};
export const getGuideQuickActions = (resource: Resource): ResourceAction[] =>
  resource.hasGuide ? (resource.guide.quickActions ?? []) : [];
export const getGuideStepsHeading = (
  resource: Resource | undefined
): { key: string; fallback: string } => {
  if (resource?.hasGuide && resource.guide.stepsHeadingKey) {
    return {
      key: resource.guide.stepsHeadingKey,
      fallback: resource.guide.stepsHeadingFallback ?? '',
    };
  }
  return {
    key: 'common.getting_started',
    fallback: 'Getting Started',
  };
};
export interface GuideTocEntry {
  id: string;
  labelKey: string;
  labelFallback: string;
}
export const getGuideTocEntries = (resource: Resource | undefined): GuideTocEntry[] => {
  if (!resource?.hasGuide) return [];
  const { guide, videoId } = resource;
  const stepsHeading = getGuideStepsHeading(resource);
  const optionalSections: Array<GuideTocEntry & { enabled: boolean }> = [
    {
      id: 'setup',
      labelKey: stepsHeading.key,
      labelFallback: stepsHeading.fallback,
      enabled: guide.steps.length > 0,
    },
    {
      id: 'video',
      labelKey: 'page.resources.guide_sections.video_walkthrough',
      labelFallback: 'Video Walkthrough',
      enabled: Boolean(videoId),
    },
    {
      id: 'troubleshooting',
      labelKey: 'page.resources.guide_sections.troubleshooting',
      labelFallback: 'Troubleshooting',
      enabled: Boolean(guide.troubleshooting),
    },
    {
      id: 'tips',
      labelKey: 'page.resources.guide_sections.tips',
      labelFallback: 'Tips & Tricks',
      enabled: guide.tips > 0,
    },
    {
      id: 'faq',
      labelKey: 'page.resources.guide_sections.faq',
      labelFallback: 'Common Questions',
      enabled: guide.faq.length > 0,
    },
  ];
  return [
    { id: 'overview', labelKey: 'common.overview', labelFallback: 'Overview' },
    ...optionalSections
      .filter((entry) => entry.enabled)
      .map(({ id, labelKey, labelFallback }) => ({ id, labelKey, labelFallback })),
  ];
};
export const resolveActiveSectionId = (
  sections: ReadonlyArray<{ id: string; top: number }>,
  threshold: number
): string => {
  const current = sections.findLast((section) => section.top <= threshold);
  return current?.id ?? sections[0]?.id ?? 'overview';
};
export const getGuideSecondaryLinks = (resource: Resource): ResourceAction[] => {
  const primary = getGuidePrimaryAction(resource);
  return resource.links
    .filter((link) => !(primary?.external && primary.href === link.url))
    .map((link) => linkAction(link, true));
};
export const matchesResourceSearch = (
  resource: Resource,
  query: string,
  name: string,
  description: string,
  categoryLabel: string
): boolean => {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;
  const haystack = [
    resource.slug,
    name,
    description,
    resource.category,
    categoryLabel,
    ...resource.keywords,
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(normalized);
};
