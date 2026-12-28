import { expect, test } from '@playwright/test';
import { APP_ORIGIN, assertLocalSupabase } from './targets.mjs';
assertLocalSupabase();
// Item rows are laid out by the width of their list, so these signed-out checks need the app's real
// styles in a real browser. The names are examples as long as the ones players see.
const TASK_ID = '669fa39b91b0a8c9680fc467';
const TRADER = {
  id: '5a7c2eca46aef81a7ca2145d',
  name: 'Mechanic',
  normalizedName: 'mechanic',
};
const WIDTHS = [320, 360, 390, 414, 500, 540, 640, 700, 768];
const ALTERNATIVES = 19;
const NAMES = {
  en: ['Augmentin antibiotic pills', 'MP-155 12ga semi-automatic shotgun Ultima'],
  de: ['Augmentin Antibiotikatabletten', 'Entschlüsselter Sliderkey-USB-Stick'],
  es: ['Pastillas antibióticas Augmentin', 'Memoria USB Sliderkey descifrada'],
  fr: ['Comprimés antibiotiques Augmentin', 'Clé USB Sliderkey déchiffrée'],
  ja: ['オーグメンチン抗生物質錠剤', '復号済みSliderkeyフラッシュドライブ'],
  pl: ['Tabletki antybiotykowe Augmentin', 'Odszyfrowany pendrive Sliderkey'],
  ru: ['Таблетки антибиотика Аугментин', 'Расшифрованная флешка Sliderkey'],
};
const itemId = (index) => index.toString(16).padStart(24, 'a');
// The catalog refers to names by key, and the string table for the app's language fills them in.
const NAME_KEYS = ['@tt:regular:items:first', '@tt:regular:items:second'];
const items = Array.from({ length: ALTERNATIVES + 1 }, (_, index) => {
  // The last item is the fixed one; the others take turns in the row that accepts any of them.
  const name = NAME_KEYS[index === ALTERNATIVES ? 1 : index % 2];
  return {
    id: itemId(index),
    name,
    shortName: name,
    link: `https://tarkov.dev/item/${itemId(index)}`,
    wikiLink: `https://escapefromtarkov.fandom.com/wiki/${itemId(index)}`,
  };
});
const handOver = (id, itemIds, extra) => ({
  id,
  type: 'giveItem',
  description: 'Hand over the items',
  foundInRaid: true,
  optional: false,
  maps: [],
  item: { id: itemIds[0] },
  items: itemIds.map((entry) => ({ id: entry })),
  ...extra,
});
const ids = items.map((item) => item.id);
const objectives = [
  handOver('669fb647a5be751be095da01', ids.slice(0, ALTERNATIVES), { count: 5 }),
  handOver('669fb647a5be751be095da02', ids.slice(ALTERNATIVES), { count: 3, optional: true }),
  handOver('669fb647a5be751be095da03', ids.slice(1, 2), { count: 100 }),
];
const task = {
  id: TASK_ID,
  name: 'Narrow rows',
  trader: TRADER,
  map: null,
  kappaRequired: false,
  lightkeeperRequired: false,
  experience: 100,
  minPlayerLevel: 1,
  taskRequirements: [],
  traderLevelRequirements: [],
  normalizedTraderRequirements: [],
};
const HIDEOUT_LEVEL = {
  id: itemId(98),
  level: 1,
  constructionTime: 0,
  itemRequirements: [],
  stationLevelRequirements: [],
  skillRequirements: [],
  traderRequirements: [],
  crafts: [],
};
const CATALOG = {
  'tasks-core': () => ({
    tasks: [{ ...task, objectives: [], failConditions: [] }],
    maps: [],
    traders: [TRADER],
  }),
  'tasks-objectives': () => ({ tasks: [{ id: TASK_ID, objectives, failConditions: [] }] }),
  'tasks-rewards': () => ({ tasks: [{ id: TASK_ID }] }),
  // The app waits for one hideout station, and any key the string table lacks fails its dataset.
  hideout: () => ({
    hideoutStations: [
      { id: itemId(99), name: 'Station', normalizedName: 'station', levels: [HIDEOUT_LEVEL] },
    ],
  }),
  prestige: () => ({ prestige: [] }),
  editions: () => ({ editions: [], storyChapters: [], seasonalPerks: [] }),
  'items-lite': () => ({ items }),
  items: () => ({ items }),
  strings: (language) => ({
    strings: Object.fromEntries(NAMES[language].map((name, index) => [NAME_KEYS[index], name])),
  }),
};
async function installCatalog(context) {
  await context.route('**/*', (route) =>
    new URL(route.request().url()).origin === APP_ORIGIN ? route.continue() : route.abort()
  );
  for (const [key, data] of Object.entries(CATALOG)) {
    await context.route(
      (url) => url.origin === APP_ORIGIN && url.pathname === `/api/tarkov/${key}`,
      (route) => {
        const language = new URL(route.request().url()).searchParams.get('lang');
        return route.fulfill({ json: { data: data(language) } });
      }
    );
  }
}
/** What a player sees of each row: runs in the page, so it can only use what it defines. */
const measureRows = (rows) => {
  const cut = (el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
  return rows.map((row) => {
    const name = row.querySelector('a span');
    const bounds = row.getBoundingClientRect();
    const controls = [...row.querySelectorAll('a, button')].map((el) => el.getBoundingClientRect());
    return {
      name: name.textContent.trim(),
      width: Math.round(name.getBoundingClientRect().width),
      height: Math.round(bounds.height),
      cut: cut(name),
      cycles: row.dataset.objectiveIds === '669fb647a5be751be095da01',
      outside: controls.some((box) => box.right > bounds.right + 1 || box.left < bounds.left - 1),
    };
  });
};
/** A cycling name may end after two lines, which keeps the row still, but must stay readable. */
const isReadable = ({ cut, cycles, width, outside }) =>
  !outside && (!cut || (cycles && width >= 80));
for (const [language, names] of Object.entries(NAMES)) {
  test(`shows whole item names in narrow task rows (${language})`, async ({ browser }) => {
    const context = await browser.newContext({
      locale: language,
      serviceWorkers: 'block',
      viewport: { width: WIDTHS[0], height: 900 },
    });
    try {
      await installCatalog(context);
      const page = await context.newPage();
      await page.goto(`${APP_ORIGIN}/tasks?status=all`);
      const rows = page.locator('[data-objective-ids]');
      await expect(rows).toHaveCount(objectives.length);
      await expect(rows.nth(1)).toContainText(names[1]);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        const measured = await rows.evaluateAll(measureRows);
        console.log(`${language} ${width}px ${JSON.stringify(measured)}`);
        expect(measured.filter((row) => !isReadable(row))).toEqual([]);
      }
    } finally {
      await context.close();
    }
  });
}
