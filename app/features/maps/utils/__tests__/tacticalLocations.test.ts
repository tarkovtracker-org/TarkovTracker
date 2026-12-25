import { describe, expect, it } from 'vitest';
import {
  getTacticalHazards,
  getTacticalLocks,
  getTacticalSwitches,
} from '@/utils/maps/tacticalLocations';
import type { TarkovMap } from '@/types/tarkov';
const at = (x: number, z: number, y = 0) => ({ x, y, z });
const mapWith = (fields: Record<string, unknown>) =>
  ({ id: 'customs', name: 'Customs', ...fields }) as unknown as TarkovMap;
const square = [at(0, 0), at(10, 0), at(10, 10), at(0, 10)];
describe('getTacticalHazards', () => {
  const hazard = (fields: Record<string, unknown> = {}) => ({
    hazardType: 'minefield',
    name: 'DamageType_Landmine',
    position: at(5, 5),
    outline: square,
    top: 3,
    bottom: -3,
    ...fields,
  });
  const read = (...hazards: unknown[]) => getTacticalHazards(mapWith({ hazards }));
  it('keeps the area, height range and kind', () => {
    expect(read(hazard())).toEqual([
      {
        kind: 'minefield',
        outline: square,
        elevation: { position: at(5, 5), top: 3, bottom: -3 },
      },
    ]);
    const kinds = ['sniper', 'hazard', 'constructor', undefined, 7].map(
      (hazardType) => read(hazard({ hazardType }))[0]!.kind
    );
    expect(kinds).toEqual(['sniper', 'other', 'other', 'other', 'other']);
  });
  it('falls back to a pin when the outline is not a finite polygon', () => {
    const badOutlines = [
      undefined,
      'outline',
      square.slice(0, 2),
      [...square, at(NaN, 4)],
      [...square, null],
      [...square, { x: '1', z: 2 }],
    ];
    badOutlines.forEach((outline) => {
      const [entry] = read(hazard({ outline }));
      expect(entry).toMatchObject({ outline: null, elevation: { position: at(5, 5) } });
    });
  });
  it('rejects a hazard without any usable coordinates and survives malformed lists', () => {
    expect(
      read(hazard({ outline: [], position: at(Infinity, 0) }), null, 'x', hazard())
    ).toHaveLength(1);
    expect(read(hazard({ position: undefined }))[0]!.elevation.position).toEqual(square[0]);
    expect(getTacticalHazards(mapWith({ hazards: { a: 1 } }))).toEqual([]);
    expect(getTacticalHazards(mapWith({}))).toEqual([]);
  });
  it('places a hazard by the first outline point inside the map', () => {
    const groundZero = mapWith({
      id: '653e6760052c01c1c805532f',
      svg: {
        file: 'GroundZero.svg',
        floors: ['1'],
        defaultFloor: '1',
        coordinateRotation: 0,
        bounds: [
          [9, 9],
          [-1, -1],
        ],
      },
      hazards: [hazard({ position: undefined, outline: [at(99, 99), at(1, 2), at(3, 4)] })],
    });
    expect(getTacticalHazards(groundZero)[0]?.elevation.position).toEqual(at(1, 2));
  });
});
describe('getTacticalSwitches', () => {
  const read = (...switches: unknown[]) => getTacticalSwitches(mapWith({ switches }));
  // Names as json.tarkov.dev publishes them, which is what the map receives.
  it.each([
    ['en', 'D-2 Power Switch', 'Saferoom Exfil Switch', 'Med Elevator Call Button'],
    [
      'ru',
      'Выключатель питания Д-2',
      'Выключатель эксфила бункера',
      'Кнопка вызова медицинского лифта',
    ],
    ['de', 'D-2-Stromschalter', 'Saferoom-Exfil-Schalter', 'Med-Aufzug-Rufknopf'],
  ])('keeps the upstream %s names', (_language, ...names) => {
    const found = read(...names.map((name) => ({ id: name, name, position: at(1, 2) })));
    expect(found.map(({ name }) => name)).toEqual(names);
  });
  it('drops internal names and translation tokens', () => {
    const names = [
      'switch_00453_Node_GatesButton',
      '@tt:regular:maps:switch_00409_power',
      ' ',
      undefined,
      7,
    ];
    const found = read(...names.map((name) => ({ id: 'a', name, position: at(1, 2) })));
    expect(found.map(({ name }) => name)).toEqual(names.map(() => null));
  });
  it('links the switches that unlock each other, both ways', () => {
    const [unlock, exfil] = read(
      {
        id: 'a',
        name: 'Saferoom Exfil Unlock Switch',
        position: at(1, 1),
        activates: [
          { operation: 'Unlock', switch: 'b' },
          { operation: 'Open', switch: 'a' },
          { operation: 'Unlock', switch: 'missing' },
          null,
        ],
      },
      { id: 'b', name: 'Saferoom Exfil Switch', position: at(2, 2), activates: 'none' }
    );
    expect(unlock).toMatchObject({ unlocks: ['Saferoom Exfil Switch'], requires: [] });
    expect(exfil).toMatchObject({ unlocks: [], requires: ['Saferoom Exfil Unlock Switch'] });
  });
  it.each(['Water Level Switch', 'Переключатель уровня воды', 'Wasserstandsschalter'])(
    'drops the Lab water surface in any language (%s)',
    (name) => {
      const id = 'e7096cec97efb58f59f78f048792235f89318a94';
      expect(read({ id, name, position: at(-129.5, -244.8) })).toEqual([]);
    }
  );
  it('drops switches with bad coordinates', () => {
    expect(
      read(
        { id: 'b', name: 'Alarm Switch', position: { x: null, y: 0, z: 1 } },
        { id: 'c', name: 'Alarm Switch' },
        null
      )
    ).toEqual([]);
  });
});
describe('getTacticalLocks', () => {
  const read = (...locks: unknown[]) => getTacticalLocks(mapWith({ locks }));
  it('keeps doors only, because trunk locks carry placeholder keys', () => {
    const locks = ['door', 'trunk', undefined].map((lockType) => ({
      lockType,
      key: 'key-1',
      needsPower: true,
      position: at(1, 2, 3),
    }));
    expect(read(...locks)).toEqual([
      { keyId: 'key-1', needsPower: true, elevation: { position: at(1, 2, 3) } },
    ]);
  });
  it('rejects bad coordinates and tolerates a missing key', () => {
    expect(read({ lockType: 'door', position: at(NaN, 0) }, { lockType: 'door' }, null)).toEqual(
      []
    );
    expect(read({ lockType: 'door', key: 4, position: at(1, 2) })[0]).toMatchObject({
      keyId: null,
      needsPower: false,
    });
  });
});
