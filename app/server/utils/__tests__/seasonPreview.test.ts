// @vitest-environment node
import { createApp, toWebHandler } from 'h3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { previewModifiers, previewRules } from '@/features/seasonal-modifiers/seasonTwo';
import { parseSeasonPreview } from '@/server/utils/seasonPreview';
import { UNTAR_CONTROL_POSTER_URL, UNTAR_CONTROL_PREVIEW_ID } from '@/types/seasonPreview';
import type { PreviewPerk, SeasonPreview } from '@/types/seasonPreview';
const perk = <T extends number | null>(slug: string, points: T): PreviewPerk<T> => {
  const id = UNTAR_CONTROL_PREVIEW_ID + ':' + slug;
  return {
    id,
    name: id + ' name',
    description: id + ' description',
    points,
    exclusiveToPerks: [],
    imageLink: null,
  };
};
function fixture(): SeasonPreview {
  const common = [perk('smart_pmcs', null)];
  const personal = [perk('prodigy', -4), perk('deadline', 4)];
  const name = UNTAR_CONTROL_PREVIEW_ID + ' name';
  return {
    provisional: true,
    source: UNTAR_CONTROL_POSTER_URL,
    season: {
      data: {
        id: UNTAR_CONTROL_PREVIEW_ID,
        name,
        start: null,
        end: null,
        perks: { common, personal },
      },
      translations: ['$.data.name', '$.data.perks.*.*.name', '$.data.perks.*.*.description'],
    },
    season_en: {
      data: {
        [name]: 'UNTAR Control',
        [common[0]!.name]: 'Smart PMCs',
        [common[0]!.description]: 'Gain skill experience 25% faster.',
        [personal[0]!.name]: 'Prodigy',
        [personal[0]!.description]: 'Gain skill experience 20% faster.',
        [personal[1]!.name]: 'Deadline',
        [personal[1]!.description]: 'Reach an ending within 30 days.',
      },
    },
  };
}
describe('provisional season catalog', () => {
  it('preserves Tarkov.dev-shaped point signs and converts them only in the planner', () => {
    const payload = fixture();
    expect(parseSeasonPreview(payload)).toBe(payload);
    expect(previewRules(payload)).toMatchObject([{ name: 'Smart PMCs' }]);
    expect(previewModifiers(payload)).toMatchObject([
      {
        name: 'Prodigy',
        netCost: 4,
        category: 'skills',
        effect: 'Gain skill experience **20% faster**.',
      },
      { name: 'Deadline', netCost: -4, category: 'gear_goals' },
    ]);
    expect(payload.season.data.perks.personal.map((entry) => entry.points)).toEqual([-4, 4]);
  });
  it('rejects an active-season feed and any preview without explicit provenance', () => {
    const payload = fixture();
    expect(parseSeasonPreview(payload.season)).toBeNull();
    expect(parseSeasonPreview({ ...payload, provisional: false })).toBeNull();
    expect(parseSeasonPreview({ ...payload, source: 'https://example.com/season' })).toBeNull();
    Object.assign(payload.season.data, { start: 1_800_000_000 });
    expect(parseSeasonPreview(payload)).toBeNull();
  });
  it('rejects duplicate perk IDs, missing translations, and invalid common points', () => {
    const duplicate = fixture();
    const duplicatePerks = duplicate.season.data.perks.personal;
    duplicatePerks.push(duplicatePerks[0]!);
    expect(parseSeasonPreview(duplicate)).toBeNull();
    const untranslated = fixture();
    untranslated.season_en.data[untranslated.season.data.perks.personal[0]!.name] = '';
    expect(parseSeasonPreview(untranslated)).toBeNull();
    const invalid = fixture();
    Object.assign(invalid.season.data.perks.common[0]!, { points: 1 });
    expect(parseSeasonPreview(invalid)).toBeNull();
  });
  it('requires translated nonzero personal points of both signs and the declared paths', () => {
    const zeroPoints = fixture();
    zeroPoints.season.data.perks.personal[0]!.points = 0;
    const noNegative = fixture();
    noNegative.season.data.perks.personal[0]!.points = 1;
    const { season_en: _english, ...noEnglish } = fixture();
    const wrongPaths = fixture();
    wrongPaths.season.translations = ['$.data.name'];
    for (const invalid of [zeroPoints, noNegative, noEnglish, wrongPaths]) {
      expect(parseSeasonPreview(invalid)).toBeNull();
    }
  });
  it('highlights complete effect terms without splitting longer words', () => {
    const payload = fixture();
    const item = payload.season.data.perks.personal[0]!;
    payload.season_en.data[item.description] =
      'heavy bleeding, Fresh Wounds, heavy bleed, Fresh Wound';
    expect(previewModifiers(payload)[0]?.effect).toBe(
      'heavy bleeding, Fresh Wounds, **heavy bleed**, **Fresh Wound**'
    );
  });
  it('keeps signs in effect highlights without capturing commas', () => {
    const payload = fixture();
    const item = payload.season.data.perks.personal[0]!;
    payload.season_en.data[item.description] = '+2%,-5%,\u221210%';
    expect(previewModifiers(payload)[0]?.effect).toBe('**+2%**,**-5%**,**\u221210%**');
  });
});
const textKey = (index: number, field: 'name' | 'description') =>
  fixture().season.data.perks.personal[index]![field];
function localized(overrides: Record<string, unknown> = {}) {
  const payload = fixture();
  const { personal, common } = payload.season.data.perks;
  const data = {
    [payload.season.data.name]: 'UNTAR Kontrolle',
    [common[0]!.name]: 'Schlaue PMCs',
    [personal[0]!.name]: 'Wunderkind',
    [personal[0]!.description]: 'Erfahrung 20 % schneller.',
    [personal[1]!.name]: 'Stichtag',
    ...overrides,
  };
  return { ...payload, season_de: { data } } as SeasonPreview;
}
describe('localized season text', () => {
  it('shows the active language per key and falls back to English for missing keys', () => {
    const payload = localized();
    expect(parseSeasonPreview(payload)).toEqual(payload);
    expect(previewRules(payload, 'de')).toMatchObject([{ name: 'Schlaue PMCs' }]);
    expect(previewRules(payload, 'de')[0]?.effect).toBe('Gain skill experience 25% faster.');
    expect(previewModifiers(payload, 'de')).toMatchObject([
      { name: 'Wunderkind', effect: 'Erfahrung **20 % schneller**.' },
      { name: 'Stichtag', effect: 'Reach an ending within **30 days**.' },
    ]);
  });
  it('keeps English output for English, a missing table, and unknown or hostile locales', () => {
    const payload = localized();
    const english = previewModifiers(fixture());
    expect(previewModifiers(payload, 'en')).toEqual(english);
    expect(previewModifiers(payload)).toEqual(english);
    expect(previewModifiers(fixture(), 'de')).toEqual(english);
    for (const locale of ['xx', '', '__proto__', 'constructor', 'season_en', 'toString']) {
      expect(previewModifiers(payload, locale)).toEqual(english);
    }
  });
  it('maps region variants to the base language', () => {
    const payload = localized();
    for (const locale of ['de-AT', 'de_CH', 'DE', 'de-DE']) {
      expect(previewModifiers(payload, locale)[0]?.name).toBe('Wunderkind');
    }
  });
  it('highlights text with the pattern of the language it is shown in', () => {
    const payload = localized({
      [textKey(1, 'description')]: 'Erreiche innerhalb von 30 Tagen ein Ende, Stufe 40, 5 kg mehr.',
    });
    expect(previewModifiers(payload, 'de')[1]?.effect).toBe(
      'Erreiche innerhalb von **30 Tagen** ein Ende, **Stufe 40**, **5 kg mehr**.'
    );
    const english = localized({ [textKey(0, 'description')]: '' });
    expect(previewModifiers(english, 'de')[0]?.effect).toBe(
      'Gain skill experience **20% faster**.'
    );
  });
  it('highlights German phrases and leaves other languages with plain number highlighting', () => {
    const phrases = [
      ['Stufe 40 und doppelt so schnell', '**Stufe 40** und **doppelt so schnell**'],
      [
        '25 % schneller, 25\u00a0% weniger, 5 kg später',
        '**25 % schneller**, **25\u00a0% weniger**, **5 kg später**',
      ],
      [
        '600 Sekunden lang +1 Gesundheitsregeneration',
        '**600 Sekunden** lang **+1 Gesundheitsregeneration**',
      ],
      ['Ansehen von \u22127,0 bei Fence', 'Ansehen von **\u22127,0** bei Fence'],
      [
        'im Solospiel; schweren Blutung; Frische Wunde',
        'im **Solospiel**; **schweren Blutung**; **Frische Wunde**',
      ],
      ['Status „In einem Raid gefunden“', 'Status „**In einem Raid gefunden**“'],
      [
        'Frische Wundversorgung, Solospielern, 30 Tageslicht',
        'Frische Wundversorgung, Solospielern, 30 Tageslicht',
      ],
    ];
    for (const [input, expected] of phrases) {
      const payload = localized({ [textKey(0, 'description')]: input });
      expect(previewModifiers(payload, 'de')[0]?.effect).toBe(expected);
    }
    const other = {
      ...fixture(),
      season_fr: { data: { [textKey(0, 'description')]: 'Niveau 40, 25 % de plus, 3,5' } },
    };
    expect(previewModifiers(other as SeasonPreview, 'fr-CA')[0]?.effect).toBe(
      'Niveau **40**, **25 %** de plus, **3,5**'
    );
  });
  it('ignores prototype-chain and malicious keys in a table', () => {
    const payload = fixture();
    const table = JSON.parse(
      `{"data":{"__proto__":{"polluted":"yes"},"constructor":"x","${textKey(0, 'name')}":"Wunderkind"}}`
    );
    const preview = { ...payload, season_de: table, season___proto__: table } as SeasonPreview;
    expect(previewModifiers(preview, 'de')[0]?.name).toBe('Wunderkind');
    expect(previewModifiers(preview, '__proto__')[0]?.name).toBe('Prodigy');
    const inherited = fixture();
    Object.setPrototypeOf(inherited, { season_de: { data: { [textKey(0, 'name')]: 'Geerbt' } } });
    expect(previewModifiers(inherited, 'de')[0]?.name).toBe('Prodigy');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  it('drops unusable entries and tables without making the preview unavailable', () => {
    const key = textKey(0, 'name');
    const parsed = parseSeasonPreview(
      localized({
        [key]: '   ',
        [textKey(0, 'description')]: 42,
        [textKey(1, 'name')]: 'Stichtag',
        'not a catalog key': 'Fremd',
        __proto__x: 'x',
      })
    )!;
    expect(parsed.season_de?.data).toEqual({
      'preview:untar-control name': 'UNTAR Kontrolle',
      [fixture().season.data.perks.common[0]!.name]: 'Schlaue PMCs',
      [textKey(1, 'name')]: 'Stichtag',
    });
    expect(previewModifiers(parsed, 'de')[0]?.name).toBe('Prodigy');
    for (const bad of [null, 'text', 7, [], {}, { data: null }, { data: [] }, { data: {} }]) {
      const payload = { ...fixture(), season_de: bad, season_fr: bad };
      const parsedBad = parseSeasonPreview(payload);
      expect(parsedBad).not.toBeNull();
      expect(parsedBad).not.toHaveProperty('season_de');
      expect(previewModifiers(parsedBad!, 'de')).toEqual(previewModifiers(fixture()));
    }
  });
  it('still requires the English table', () => {
    const { season_en: _english, ...noEnglish } = localized();
    expect(parseSeasonPreview(noEnglish)).toBeNull();
    expect(parseSeasonPreview({ ...localized(), season_en: { data: {} } })).toBeNull();
  });
  it('does not treat other top-level fields as language tables', () => {
    const payload = { ...localized(), season_toolong: { data: { x: 'y' } }, extra: 1 };
    const parsed = parseSeasonPreview(payload) as unknown as Record<string, unknown>;
    expect(parsed.season_toolong).toEqual({ data: { x: 'y' } });
    expect(parsed.extra).toBe(1);
  });
});
describe('season preview route', () => {
  const token = 'synthetic-season-preview-token';
  const url = 'https://app.example/api/tarkov/season-preview';
  const upstream =
    'https://raw.githubusercontent.com/tarkovtracker-org/tarkov-data-overlay/a749270dcad82b26334ccf6feb15b8f4a66ff145/src/previews/untar-control.json';
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('OVERLAY_TOKEN', token);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  async function webHandler() {
    const { default: handler } = await import('@/server/api/tarkov/season-preview.get');
    return toWebHandler(createApp().use(handler));
  }
  it('coalesces authenticated GET and HEAD and keeps the validated immutable catalog', async () => {
    const pending = Promise.withResolvers<Response>();
    const fetchMock = vi.fn(() => pending.promise);
    vi.stubGlobal('fetch', fetchMock);
    const handle = await webHandler();
    const get = handle(new Request(url));
    const head = handle(new Request(url, { method: 'HEAD' }));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      upstream,
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: `Bearer ${token}` }),
        redirect: 'manual',
      })
    );
    pending.resolve(Response.json(fixture()));
    expect(await (await get).json()).toEqual(fixture());
    expect((await head).status).toBe(200);
    expect(await (await head).text()).toBe('');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 600_000);
    fetchMock.mockRejectedValue(new Error('network unavailable'));
    expect((await handle(new Request(url))).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('rejects an upstream redirect without reading its body or following its location', async () => {
    const target = 'https://example.invalid/redirected-catalog';
    const redirect = Response.json(fixture(), { status: 302, headers: { Location: target } });
    const readBody = vi.spyOn(redirect, 'json');
    const fetchMock = vi.fn().mockResolvedValueOnce(redirect);
    vi.stubGlobal('fetch', fetchMock);
    const handle = await webHandler();
    const response = await handle(new Request(url));
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.has('Location')).toBe(false);
    expect(readBody).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      upstream,
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: `Bearer ${token}` }),
        redirect: 'manual',
      })
    );
  });
  it('serves a payload with a large localized table unchanged', async () => {
    const payload = fixture();
    const filler = Object.fromEntries(
      payload.season.data.perks.personal.map((entry) => [entry.description, 'Wort '.repeat(12_000)])
    );
    const body = { ...payload, season_de: { data: filler } };
    expect(JSON.stringify(body).length).toBeGreaterThan(100_000);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(body)));
    const response = await (await webHandler())(new Request(url));
    expect(response.status).toBe(200);
    const served = (await response.json()) as SeasonPreview;
    expect(served.season_de?.data).toEqual(filler);
    expect(served.season_en).toEqual(payload.season_en);
  });
  it('fails closed without credentials and never exposes the server token', async () => {
    vi.stubEnv('OVERLAY_TOKEN', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const handle = await webHandler();
    const unavailable = await handle(new Request(url));
    expect(unavailable.status).toBe(503);
    expect(unavailable.headers.get('Cache-Control')).toBe('no-store');
    expect(fetchMock).not.toHaveBeenCalled();
    vi.stubEnv('OVERLAY_TOKEN', token);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 403 }));
    const denied = await handle(new Request(url));
    expect(denied.status).toBe(503);
    expect(await denied.text()).not.toContain(token);
    fetchMock.mockResolvedValueOnce(Response.json(fixture()));
    expect((await handle(new Request(url))).status).toBe(200);
  });
});
