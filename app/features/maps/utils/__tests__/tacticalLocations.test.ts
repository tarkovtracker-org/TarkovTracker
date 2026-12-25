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
});
describe('getTacticalSwitches', () => {
  const read = (...switches: unknown[]) => getTacticalSwitches(mapWith({ switches }));
  it('classifies internal names without exposing them', () => {
    const names = {
      switch_00409_power: 'power',
      'electric_switcher (2)': 'power',
      Alarm_button_1: 'alarm',
      Trap_switch: 'trap',
      water_valve: 'valve',
      call_button: 'button',
      'urinal (3)': 'other',
    };
    const found = read(
      ...Object.keys(names).map((name) => ({ id: name, name, position: at(1, 2) }))
    );
    expect(found.map(({ kind }) => kind)).toEqual(Object.values(names));
    Object.keys(names).forEach((name) => expect(JSON.stringify(found)).not.toContain(name));
  });
  it('links the switches that unlock each other, both ways', () => {
    const [power, button] = read(
      {
        id: 'a',
        name: 'main_power',
        position: at(1, 1),
        activates: [
          { operation: 'Unlock', switch: 'b' },
          { operation: 'Open', switch: 'a' },
          { operation: 'Unlock', switch: 'missing' },
          null,
        ],
      },
      { id: 'b', name: 'exit_button', position: at(2, 2), activates: 'none' }
    );
    expect(power).toMatchObject({ unlocks: ['button'], requires: [] });
    expect(button).toMatchObject({ unlocks: [], requires: ['power'] });
  });
  it('drops moved scenery and switches with bad coordinates', () => {
    expect(
      read(
        { id: 'a', name: 'switch_00414_Water_plane', position: at(1, 1) },
        { id: 'b', name: 'power', position: { x: null, y: 0, z: 1 } },
        { id: 'c', name: 'power' },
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
