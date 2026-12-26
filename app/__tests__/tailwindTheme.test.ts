// @vitest-environment happy-dom
import { readdirSync, readFileSync } from 'node:fs';
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import CompactChoiceButton from '@/components/ui/CompactChoiceButton.vue';
import TaskCardSectionHeader from '@/features/tasks/TaskCardSectionHeader.vue';
import TaskViewTabs from '@/features/tasks/TaskViewTabs.vue';
import { getStatusBadgeClass, type StatusTone } from '@/utils/statusTones';
mockNuxtImport('useRoute', () => () => ({ path: '/tasks', query: {} }));
vi.mock('@/composables/useRouteSearchQuery', async () => {
  const { computed } = await import('vue');
  return {
    useRouteSearchQuery: () => ({
      searchQuery: computed(() => ''),
    }),
  };
});
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
/**
 * The light theme remaps the accent foreground range (steps 200-400) so labels
 * and links that were authored for dark surfaces stay legible on the paper
 * ladder. A family that is missing from that block keeps its dark-theme
 * foreground values and fails contrast on light surfaces, so guard the full
 * set here rather than only in the rendered audit.
 */
const cssPath = `${process.cwd()}/app/assets/css/tailwind.css`;
const tailwindCss = readFileSync(cssPath, 'utf8');
// Strip comments before slicing the light block: a remap commented out while debugging
// must not satisfy the guard, and declarations inside comments must not match either.
const withoutComments = tailwindCss.replace(/\/\*[\s\S]*?\*\//g, '');
const lightBlock = /:root\[data-theme='light'\]\s*\{([^}]+)\}/.exec(withoutComments)?.[1] ?? '';
const remap = (family: string, step: number) =>
  new RegExp(`--color-${family}-${step}:\\s*var\\(--color-${family}-(\\d+)\\)`).exec(
    lightBlock
  )?.[1];
const FOREGROUND_FAMILIES = [
  'primary',
  'secondary',
  'success',
  'warning',
  'error',
  'info',
  'kappa',
  'locked',
  'lightkeeper',
  'pvp',
  'pve',
] as const;
describe('light theme accent foreground remap', () => {
  it.each(FOREGROUND_FAMILIES)('remaps 200/300/400 for %s', (family) => {
    const step200 = remap(family, 200);
    const step300 = remap(family, 300);
    const step400 = remap(family, 400);
    expect(step200, `${family}-200 must be remapped`).toBeDefined();
    expect(step300, `${family}-300 must be remapped`).toBeDefined();
    expect(step400, `${family}-400 must be remapped`).toBeDefined();
    // Each remap target must be a declared token; a remap onto an undefined step
    // (e.g. --color-primary-999) would silently resolve to nothing at runtime. The
    // targets live in the base palette, so check the whole comment-stripped sheet.
    const declared = (step: string) =>
      new RegExp(`--color-${family}-${step}:`).test(withoutComments);
    // The remap has to move toward the deep end of the ladder; a remap onto a
    // lighter step would not improve contrast on the light surfaces.
    expect(step200 && step300 && step400).toBeTruthy();
    const targets = [Number(step200), Number(step300), Number(step400)];
    expect(declared(step200!), `${family}-${step200} must be declared`).toBe(true);
    expect(declared(step300!), `${family}-${step300} must be declared`).toBe(true);
    expect(declared(step400!), `${family}-${step400} must be declared`).toBe(true);
    expect(targets[0]).toBeGreaterThanOrEqual(900);
    expect(targets[1]).toBeGreaterThanOrEqual(900);
    expect(targets[2]).toBeGreaterThanOrEqual(800);
  });
});
const LADDER_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
const oklchBlock = /@supports \(color: oklch\(0 0 0\)\)\s*\{\s*:root\s*\{([^}]+)\}/.exec(
  withoutComments
)?.[1];
const hslToken = (name: string) => {
  const match = new RegExp(`--color-${name}:\\s*hsl\\((\\d+) (\\d+)% (\\d+)%\\)`).exec(
    withoutComments
  );
  return match ? match.slice(1, 4).map(Number) : undefined;
};
const hslToRgb = ([h, s, l]: number[]) => {
  const sat = s! / 100;
  const light = l! / 100;
  const a = sat * Math.min(light, 1 - light);
  const channel = (n: number) => {
    const k = (n + h! / 30) % 12;
    return light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
};
const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
describe('locked status color', () => {
  it.each(LADDER_STEPS)('declares locked-%s in the hsl base and the oklch override', (step) => {
    expect(hslToken(`locked-${step}`), `hsl locked-${step}`).toBeDefined();
    expect(oklchBlock, 'oklch :root block').toBeDefined();
    expect(oklchBlock).toMatch(new RegExp(`--color-locked-${step}:\\s*oklch\\(`));
  });
  it('keeps white badge numerals at AA on the locked badge step', () => {
    // STATUS_TONE_CLASSES.locked.badge renders white numerals on bg-locked-600.
    expect(contrast(hslToRgb(hslToken('locked-600')!), [1, 1, 1])).toBeGreaterThanOrEqual(4.5);
  });
  it('keeps selected locked tab text at AA on the light shell', () => {
    const lightShell = /--color-surface-900:\s*hsl\((\d+) (\d+)% (\d+)%\)/.exec(lightBlock);
    expect(lightShell).not.toBeNull();
    const shellRgb = hslToRgb(lightShell!.slice(1, 4).map(Number));
    expect(contrast(hslToRgb(hslToken('locked-700')!), shellRgb)).toBeGreaterThanOrEqual(4.5);
  });
});
// CSS Color 4 OKLab inverse matrices, followed by sRGB display clipping.
// https://www.w3.org/TR/css-color-4/#color-conversion-code
const oklchToLinearRgb = ([light, chroma, hue]: number[]) => {
  const a = chroma! * Math.cos((hue! * Math.PI) / 180);
  const b = chroma! * Math.sin((hue! * Math.PI) / 180);
  const l = (light! + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (light! - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (light! - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((channel) => Math.max(0, Math.min(1, channel)));
};
const linearLuminance = ([r, g, b]: number[]) => 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
const oklchToken = (name: string) => {
  const match = new RegExp(`--color-${name}:\\s*oklch\\(([^)]+)\\)`).exec(oklchBlock ?? '');
  expect(match, `oklch ${name}`).not.toBeNull();
  return match![1]!.split(/\s+/).map(Number);
};
const tokenLuminance = (name: string, palette: string) =>
  palette === 'oklch'
    ? linearLuminance(oklchToLinearRgb(oklchToken(name)))
    : luminance(hslToRgb(hslToken(name)!));
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const badgeToken = (tone: StatusTone, light: boolean) => {
  const classes = getStatusBadgeClass(tone, 1);
  const background = light ? /light:bg-([\w-]+)/.exec(classes)?.[1] : undefined;
  return background ?? /(?:^| )bg-([\w-]+)/.exec(classes)![1]!;
};
describe.each(['hsl', 'oklch'])('%s status palette contrast', (palette) => {
  it.each(['info', 'success', 'locked'] as const)('keeps white %s badge numerals at AA', (tone) => {
    expect(ratio(tokenLuminance(badgeToken(tone, false), palette), 1)).toBeGreaterThanOrEqual(4.5);
  });
  it('preserves the light success badge ink and fill at AA', () => {
    expect(getStatusBadgeClass('success', 1)).toContain('light:text-surface-50');
    const ink = /--color-surface-50:\s*hsl\(([^)]+)\)/
      .exec(lightBlock)![1]!
      .match(/[\d.]+/g)!
      .map(Number);
    expect(
      ratio(tokenLuminance(badgeToken('success', true), palette), luminance(hslToRgb(ink)))
    ).toBeGreaterThanOrEqual(4.5);
  });
  it('keeps selected locked tab text at AA on the light shell', () => {
    const shell = /--color-surface-900:\s*hsl\(([^)]+)\)/
      .exec(lightBlock)![1]!
      .match(/[\d.]+/g)!
      .map(Number);
    expect(
      ratio(tokenLuminance('locked-700', palette), luminance(hslToRgb(shell)))
    ).toBeGreaterThanOrEqual(4.5);
  });
});
it('checks the OKLCH conversion against black, white and red reference colors', () => {
  expect(linearLuminance(oklchToLinearRgb([0, 0, 0]))).toBe(0);
  expect(linearLuminance(oklchToLinearRgb([1, 0, 0]))).toBeCloseTo(1, 6);
  expect(linearLuminance(oklchToLinearRgb([0.62795536, 0.25768331, 29.233885]))).toBeCloseTo(
    0.2126,
    5
  );
});
describe.each(['hsl', 'oklch'])('%s link and focus ring contrast', (palette) => {
  const light = (name: string) => {
    const match = new RegExp(`--color-${name}:\\s*hsl\\(([^)]+)\\)`).exec(lightBlock);
    return luminance(hslToRgb(match![1]!.match(/[\d.]+/g)!.map(Number)));
  };
  it('keeps dark links at AA on the raised surface', () => {
    expect(tailwindCss).toContain('--color-link: var(--color-info-400);');
    const link = tokenLuminance('info-400', palette);
    expect(ratio(link, tokenLuminance('surface-800', palette))).toBeGreaterThanOrEqual(4.5);
  });
  it('keeps the focus ring visible on light and dark surfaces', () => {
    const lightRing = tokenLuminance(`primary-${remap('primary', 400)}`, palette);
    const darkRing = tokenLuminance('primary-400', palette);
    for (const step of [950, 900] as const) {
      expect(ratio(lightRing, light(`surface-${step}`))).toBeGreaterThanOrEqual(3);
      expect(ratio(darkRing, tokenLuminance(`surface-${step}`, palette))).toBeGreaterThanOrEqual(3);
    }
  });
});
const linearToSrgb = (channel: number) =>
  channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055;
const tokenSrgb = (name: string, palette: string) =>
  palette === 'oklch'
    ? oklchToLinearRgb(oklchToken(name)).map(linearToSrgb)
    : hslToRgb(hslToken(name)!);
const lightSrgb = (name: string) => {
  const match = new RegExp(`--color-${name}:\\s*hsl\\(([^)]+)\\)`).exec(lightBlock);
  expect(match, `light ${name}`).not.toBeNull();
  return hslToRgb(match![1]!.match(/[\d.]+/g)!.map(Number));
};
const resolveLightToken = (name: string) => {
  const match = /^([a-z]+)-(\d+)$/.exec(name);
  if (!match) return name;
  const remapped = remap(match[1]!, Number(match[2]));
  return remapped ? `${match[1]}-${remapped}` : name;
};
const compositeOver = (foreground: number[], alpha: number, background: number[]) =>
  foreground.map((channel, index) => alpha * channel + (1 - alpha) * background[index]!);
const extractClassMatch = (classes: string[], pattern: RegExp, description: string) => {
  for (const className of classes) {
    const match = pattern.exec(className);
    if (match) return match;
  }
  expect.fail(`Expected ${description} class in: ${classes.join(' ')}`);
};
const getPropertyName = (name: ts.PropertyName): string | undefined =>
  ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : undefined;
const getObjectProperty = (
  object: ts.ObjectLiteralExpression,
  propertyName: string
): ts.Expression | undefined => {
  const match = object.properties.find(
    (prop): prop is ts.PropertyAssignment =>
      ts.isPropertyAssignment(prop) && getPropertyName(prop.name) === propertyName
  );
  return match?.initializer;
};
const expectAstNode = <T extends ts.Node>(
  node: ts.Node | undefined,
  guard: (candidate: ts.Node) => candidate is T,
  message: string
): T => {
  if (!node || !guard(node)) {
    expect.fail(message);
  }
  return node;
};
const readDefaultExportConfig = (sourceFile: ts.SourceFile): ts.ObjectLiteralExpression => {
  const exportAssignment = sourceFile.statements.find(ts.isExportAssignment);
  expect(exportAssignment, 'nuxt.config.ts default export').toBeDefined();
  const raw = exportAssignment!.expression;
  const configExpr = ts.isCallExpression(raw) ? raw.arguments[0] : raw;
  return expectAstNode(
    configExpr,
    ts.isObjectLiteralExpression,
    'nuxt.config.ts default export must be an object literal'
  );
};
const readNuxtUiThemeColors = (): string[] => {
  const nuxtConfig = readFileSync(`${process.cwd()}/nuxt.config.ts`, 'utf8');
  const sourceFile = ts.createSourceFile(
    'nuxt.config.ts',
    nuxtConfig,
    ts.ScriptTarget.Latest,
    true
  );
  const configExpr = readDefaultExportConfig(sourceFile);
  const uiExpr = expectAstNode(
    getObjectProperty(configExpr, 'ui'),
    ts.isObjectLiteralExpression,
    'nuxt.config.ts must declare an object literal for ui'
  );
  const themeExpr = expectAstNode(
    getObjectProperty(uiExpr, 'theme'),
    ts.isObjectLiteralExpression,
    'nuxt.config.ts must declare an object literal for ui.theme'
  );
  const colorsExpr = expectAstNode(
    getObjectProperty(themeExpr, 'colors'),
    ts.isArrayLiteralExpression,
    'nuxt.config.ts must declare an array literal for ui.theme.colors'
  );
  expect(colorsExpr.elements.length, 'ui.theme.colors must not be empty').toBeGreaterThan(0);
  return colorsExpr.elements.map(
    (element) =>
      expectAstNode(
        element,
        ts.isStringLiteralLike,
        'ui.theme.colors entries must be string literals'
      ).text
  );
};
it('keeps TaskCardSectionHeader count ink and TaskViewTabs active light tab at AA contrast', () => {
  const header = mount(TaskCardSectionHeader, {
    props: {
      label: 'Objectives',
      meta: '2/5',
      expanded: true,
      controls: 'task-section-objectives',
    },
    global: {
      stubs: { UIcon: true },
    },
  });
  const headerSpans = header.findAll('button span');
  const labelSpan = headerSpans.find((span) => span.text() === 'Objectives');
  const countSpan = headerSpans.find((span) => span.text() === '2/5');
  expect(labelSpan, 'TaskCardSectionHeader label span').toBeDefined();
  expect(countSpan, 'TaskCardSectionHeader count span').toBeDefined();
  const labelClasses = labelSpan!.classes();
  const countClasses = countSpan!.classes();
  expect(labelClasses).toContain('text-xs');
  expect(countClasses).toContain('text-xs');
  const labelToken = extractClassMatch(
    labelClasses,
    /^text-([a-z]+-\d+)$/,
    'TaskCardSectionHeader label text color'
  )[1]!;
  const countToken = extractClassMatch(
    countClasses,
    /^text-([a-z]+-\d+)$/,
    'TaskCardSectionHeader count text color'
  )[1]!;
  const tabs = mount(TaskViewTabs, {
    global: {
      stubs: {
        UIcon: true,
        NuxtLink: {
          props: ['to'],
          template: '<a v-bind="$attrs"><slot /></a>',
        },
      },
    },
  });
  const navBgToken = extractClassMatch(
    tabs.get('nav').classes(),
    /^bg-([a-z]+-\d+)$/,
    'TaskViewTabs nav background'
  )[1]!;
  const activeTabClasses = tabs.get('[aria-current="page"]').classes();
  expect(activeTabClasses).toContain('text-xs');
  const activeLightTextToken = extractClassMatch(
    activeTabClasses,
    /^light:text-([a-z]+-\d+)$/,
    'TaskViewTabs active light text'
  )[1]!;
  const activeBgMatch = extractClassMatch(
    activeTabClasses,
    /^bg-([a-z]+-\d+)(?:\/(\d+))?$/,
    'TaskViewTabs active background'
  );
  const activeTintToken = activeBgMatch[1]!;
  const activeTintAlpha = activeBgMatch[2] ? Number(activeBgMatch[2]) / 100 : 1;
  const lightNavSrgb = lightSrgb(navBgToken);
  for (const palette of ['hsl', 'oklch'] as const) {
    for (const surface of ['surface-900', 'surface-850', 'surface-800'] as const) {
      expect(
        ratio(tokenLuminance(labelToken, palette), tokenLuminance(surface, palette)),
        `${palette} TaskCardSectionHeader label (${labelToken}) on ${surface}`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        ratio(tokenLuminance(countToken, palette), tokenLuminance(surface, palette)),
        `${palette} TaskCardSectionHeader count (${countToken}) on ${surface}`
      ).toBeGreaterThanOrEqual(4.5);
    }
    const tintedLightBg = compositeOver(
      tokenSrgb(resolveLightToken(activeTintToken), palette),
      activeTintAlpha,
      lightNavSrgb
    );
    expect(
      ratio(
        tokenLuminance(resolveLightToken(activeLightTextToken), palette),
        luminance(tintedLightBg)
      ),
      `${palette} TaskViewTabs active light text (${activeLightTextToken}) on ${navBgToken} + ${activeTintToken}/${activeTintAlpha * 100}`
    ).toBeGreaterThanOrEqual(4.5);
  }
});
it('does not register removed Nuxt UI palettes or reference undefined surface-450', () => {
  const uiColors = readNuxtUiThemeColors();
  expect(uiColors).toContain('primary');
  expect(uiColors).not.toContain('brand');
  expect(uiColors).not.toContain('accent');
  const sources = readdirSync(`${process.cwd()}/app`, { recursive: true, encoding: 'utf8' }).filter(
    (file) => /\.(vue|ts)$/.test(file) && !/__tests__|node_modules/.test(file)
  );
  expect(sources.length).toBeGreaterThan(100);
  const undefinedSurface = sources.filter((file) =>
    /\bsurface-450\b/.test(readFileSync(`${process.cwd()}/app/${file}`, 'utf8'))
  );
  expect(undefinedSurface).toEqual([]);
});
it('maps --ui-text-highlighted to the neutral surface-50 ink role with strict hierarchy in both themes', () => {
  const rootUiBlock = /:root\s*\{[^}]*--ui-text-highlighted:[^}]*\}/.exec(withoutComments)?.[0];
  expect(rootUiBlock, ':root Nuxt UI token block').toBeDefined();
  expect(rootUiBlock).toContain('--ui-text-highlighted: var(--color-surface-50);');
  // Light mode flips --color-surface-50 directly, so it must not override --ui-text-highlighted to an accent.
  expect(lightBlock).not.toMatch(/--ui-text-highlighted:/);
  const darkBody = luminance(hslToRgb(hslToken('text')!));
  const darkMuted = luminance(hslToRgb(hslToken('text-secondary')!));
  const darkDimmed = luminance(hslToRgb(hslToken('text-muted')!));
  for (const palette of ['hsl', 'oklch'] as const) {
    const darkHighlighted = tokenLuminance('surface-50', palette);
    for (const surface of [
      'surface-950',
      'surface-900',
      'surface-850',
      'surface-800',
      'surface-700',
    ] as const) {
      const bg = tokenLuminance(surface, palette);
      expect(
        ratio(darkHighlighted, bg),
        `${palette} dark highlighted on ${surface}`
      ).toBeGreaterThanOrEqual(4.5);
      expect(ratio(darkHighlighted, bg)).toBeGreaterThan(ratio(darkBody, bg));
      expect(ratio(darkBody, bg)).toBeGreaterThan(ratio(darkMuted, bg));
      expect(ratio(darkMuted, bg)).toBeGreaterThan(ratio(darkDimmed, bg));
    }
    const lightHighlighted = luminance(lightSrgb('surface-50'));
    const lightMuted = luminance(lightSrgb('surface-200'));
    const lightDimmed = luminance(lightSrgb('surface-400'));
    for (const surface of [
      'surface-950',
      'surface-900',
      'surface-850',
      'surface-800',
      'surface-700',
    ] as const) {
      const bg = luminance(lightSrgb(surface));
      expect(
        ratio(lightHighlighted, bg),
        `${palette} light highlighted on ${surface}`
      ).toBeGreaterThanOrEqual(4.5);
      expect(ratio(lightHighlighted, bg)).toBeGreaterThan(ratio(lightMuted, bg));
      expect(ratio(lightMuted, bg)).toBeGreaterThan(ratio(lightDimmed, bg));
    }
  }
});
it('keeps CompactChoiceButton primary pressed text on an explicit AA brand token rather than neutral highlighted ink', () => {
  const button = mount(CompactChoiceButton, {
    attrs: { 'aria-pressed': 'true' },
    slots: { default: 'USEC' },
  });
  const classes = button.get('button').classes();
  const pressedTextToken = extractClassMatch(
    classes,
    /^aria-pressed:text-(primary-\d+)$/,
    'CompactChoiceButton pressed brand text color'
  )[1]!;
  const pressedBgMatch = extractClassMatch(
    classes,
    /^aria-pressed:bg-(primary)(?:\/(\d+))?$/,
    'CompactChoiceButton pressed brand tint'
  );
  const tintAlpha = pressedBgMatch[2] ? Number(pressedBgMatch[2]) / 100 : 1;
  const lightPressedToken = resolveLightToken(pressedTextToken);
  for (const palette of ['hsl', 'oklch'] as const) {
    const darkBg = compositeOver(
      tokenSrgb('primary-500', palette),
      tintAlpha,
      tokenSrgb('surface-950', palette)
    );
    const lightBg = compositeOver(
      tokenSrgb('primary-800', palette),
      tintAlpha,
      lightSrgb('surface-950')
    );
    expect(
      ratio(tokenLuminance(pressedTextToken, palette), luminance(darkBg)),
      `${palette} dark CompactChoiceButton pressed (${pressedTextToken}) on surface-950 + primary/${tintAlpha * 100}`
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      ratio(tokenLuminance(lightPressedToken, palette), luminance(lightBg)),
      `${palette} light CompactChoiceButton pressed (${lightPressedToken}) on light surface-950 + primary/${tintAlpha * 100}`
    ).toBeGreaterThanOrEqual(4.5);
    expect(tokenSrgb(pressedTextToken, palette)).not.toEqual(tokenSrgb('surface-50', palette));
    expect(tokenSrgb(lightPressedToken, palette)).not.toEqual(lightSrgb('surface-50'));
  }
});
it('never draws a focus ring with primary-500, which fails 3:1 on light surfaces', () => {
  const sources = readdirSync(`${process.cwd()}/app`, { recursive: true, encoding: 'utf8' }).filter(
    (file) => /\.(vue|ts)$/.test(file) && !/__tests__|node_modules/.test(file)
  );
  const offenders = sources.filter((file) =>
    /focus(-visible|-within)?:(ring|outline)-primary-500/.test(
      readFileSync(`${process.cwd()}/app/${file}`, 'utf8')
    )
  );
  expect(sources.length).toBeGreaterThan(100);
  expect(offenders).toEqual([]);
});
