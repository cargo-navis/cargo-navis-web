import { describe, expect, it } from 'vitest';

import type { Cargo } from '@/lib/api';

import {
  boundingStopDate,
  buildAssignStops,
  cargoStopDatesFor,
  defaultStopDates,
  getAssignStopDates,
  stopDateErrors,
} from './assignStops';

// The basic merge (shared address + day, loading first) is in AssignVehiclePage/route.test.ts.

const address = (id: string, streetName = `Ulica ${id}`) => ({
  postalCodeId: id,
  streetName,
  postalCode: id,
  placeName: id,
  countryCode: 'HR',
});

const cargo = (id: string, overrides: Partial<Cargo> = {}) =>
  ({
    id,
    loadingAddress: address('A'),
    unloadingAddress: address('B'),
    loadingReadyDate: '2026-11-11',
    unloadingDueDate: '2026-11-13',
    ...overrides,
  }) as Cargo;

describe('buildAssignStops', () => {
  it('a stop is the postal code and the street', () => {
    const stops = buildAssignStops([
      cargo('c1', { loadingAddress: address('A', 'Ulica 1') }),
      cargo('c2', { loadingAddress: address('A', 'Ulica 2') }),
    ]);
    expect(stops.map((stop) => stop.key)).toEqual([
      'A|Ulica 1|2026-11-11',
      'A|Ulica 2|2026-11-11',
      'B|Ulica B|2026-11-13',
    ]);
    expect(stops[2].unloadingCargoIds).toEqual(['c1', 'c2']);
  });

  it('one address on the same day can be an unloading and a loading', () => {
    const stops = buildAssignStops([
      cargo('c1', { loadingAddress: address('A'), unloadingAddress: address('B'), unloadingDueDate: '2026-11-12' }),
      cargo('c2', { loadingAddress: address('B'), loadingReadyDate: '2026-11-12', unloadingAddress: address('C') }),
    ]);
    expect(stops.map((stop) => [stop.key, stop.loadingCargoIds, stop.unloadingCargoIds])).toEqual([
      ['A|Ulica A|2026-11-11', ['c1'], []],
      ['B|Ulica B|2026-11-12', ['c2'], ['c1']],
      ['C|Ulica C|2026-11-13', [], ['c2']],
    ]);
  });

  it('the same address on another day is another stop (the vehicle comes back)', () => {
    // #138/11/2026: loading T1 + T2 in Donja Bistra 23.11, T1 unloading 24.11, T2 loading in Živinice 26.11 and its
    // unloading back in Donja Bistra 27.11. One Donja Bistra stop on 23.11 sent T2's unloading on 23.11 too.
    const cargos = [
      cargo('t1', {
        loadingAddress: address('DB'),
        loadingReadyDate: '2026-11-23',
        unloadingAddress: address('L'),
        unloadingDueDate: '2026-11-24',
      }),
      cargo('t2', {
        loadingAddress: address('Z'),
        loadingReadyDate: '2026-11-26',
        unloadingAddress: address('DB'),
        unloadingDueDate: '2026-11-27',
      }),
      cargo('t3', {
        loadingAddress: address('DB'),
        loadingReadyDate: '2026-11-23',
        unloadingAddress: address('Z'),
        unloadingDueDate: '2026-11-26',
      }),
    ];
    const stops = buildAssignStops(cargos);
    expect(stops.map((stop) => [stop.key, stop.loadingCargoIds, stop.unloadingCargoIds])).toEqual([
      ['DB|Ulica DB|2026-11-23', ['t1', 't3'], []],
      ['L|Ulica L|2026-11-24', [], ['t1']],
      ['Z|Ulica Z|2026-11-26', ['t2'], ['t3']],
      ['DB|Ulica DB|2026-11-27', [], ['t2']],
    ]);
    expect(cargoStopDatesFor(cargos, stops, defaultStopDates(stops, cargos))).toEqual([
      { cargoId: 't1', loadingDate: '2026-11-23', unloadingDate: '2026-11-24' },
      { cargoId: 't2', loadingDate: '2026-11-26', unloadingDate: '2026-11-27' },
      { cargoId: 't3', loadingDate: '2026-11-23', unloadingDate: '2026-11-26' },
    ]);
  });

  it('an undated loading / unloading gets its own undated stop, even when its address has a dated one', () => {
    // Never guessed into a dated stop: with the address on several days it could land before its own loading.
    const stops = buildAssignStops([
      cargo('c1'),
      cargo('c2', { loadingReadyDate: undefined, unloadingDueDate: undefined, unloadingAddress: address('C') }),
    ]);
    expect(stops.map((stop) => [stop.key, stop.loadingCargoIds, stop.unloadingCargoIds])).toEqual([
      ['A|Ulica A|2026-11-11', ['c1'], []],
      ['B|Ulica B|2026-11-13', [], ['c1']],
      ['A|Ulica A|', ['c2'], []],
      ['C|Ulica C|', [], ['c2']],
    ]);
    expect(getAssignStopDates([cargo('c1'), cargo('c2', { unloadingDueDate: undefined })]).missingDates).toBe(true);
  });

  it('orders by date, loading stops first on a day, keeping the order within each group', () => {
    const stops = buildAssignStops([
      cargo('c1', { loadingAddress: undefined as never, unloadingAddress: address('X') }),
      cargo('c2', { loadingAddress: address('A'), unloadingAddress: address('Y') }),
      cargo('c3', { loadingAddress: address('B'), unloadingAddress: address('X') }),
    ]);
    expect(stops.map((stop) => stop.key)).toEqual([
      'A|Ulica A|2026-11-11',
      'B|Ulica B|2026-11-11',
      'X|Ulica X|2026-11-13',
      'Y|Ulica Y|2026-11-13',
    ]);
  });

  it('takes the first company name given for the address', () => {
    const [load, unload] = buildAssignStops([
      cargo('c1', { loadingCompanyName: '', unloadingCompanyName: 'Podravka DE' }),
      cargo('c2', { loadingCompanyName: 'Podravka', unloadingCompanyName: 'Drugi' }),
    ]);
    expect(load.companyName).toBe('Podravka');
    expect(unload.companyName).toBe('Podravka DE');
  });

  it('no company name stays undefined', () => {
    expect(buildAssignStops([cargo('c1', { loadingCompanyName: '' })])[0].companyName).toBeUndefined();
  });

  it('skips missing addresses', () => {
    expect(
      buildAssignStops([cargo('c1', { loadingAddress: undefined, unloadingAddress: undefined } as never)])
    ).toEqual([]);
    expect(buildAssignStops([])).toEqual([]);
  });
});

describe('defaultStopDates', () => {
  it('is null without any date', () => {
    const cargos = [cargo('c1', { loadingReadyDate: undefined, unloadingDueDate: '' })];
    expect(defaultStopDates(buildAssignStops(cargos), cargos)).toEqual({ 'A|Ulica A|': null, 'B|Ulica B|': null });
  });

  it('an unloading and a later loading at one address keep their own dates', () => {
    const cargos = [
      cargo('c1', { unloadingAddress: address('B'), unloadingDueDate: '2026-11-12' }),
      cargo('c2', { loadingAddress: address('B'), loadingReadyDate: '2026-11-14', unloadingAddress: address('C') }),
    ];
    const dates = defaultStopDates(buildAssignStops(cargos), cargos);
    expect(dates['B|Ulica B|2026-11-12']).toBe('2026-11-12');
    expect(dates['B|Ulica B|2026-11-14']).toBe('2026-11-14');
  });

  it('cuts a date-time down to the day', () => {
    const cargos = [cargo('c1', { loadingReadyDate: '2026-11-11T08:30:00' })];
    expect(defaultStopDates(buildAssignStops(cargos), cargos)['A|Ulica A|2026-11-11']).toBe('2026-11-11');
  });

  it('ignores ids of other cargos', () => {
    const stops = buildAssignStops([cargo('c1')]);
    expect(defaultStopDates(stops, [])).toEqual({ 'A|Ulica A|2026-11-11': null, 'B|Ulica B|2026-11-13': null });
  });
});

describe('cargoStopDatesFor', () => {
  it('null for a missing address or a stop without a date', () => {
    const cargos = [cargo('c1', { unloadingAddress: undefined as never })];
    const stops = buildAssignStops(cargos);
    expect(cargoStopDatesFor(cargos, stops, {})).toEqual([{ cargoId: 'c1', loadingDate: null, unloadingDate: null }]);
    expect(cargoStopDatesFor(cargos, stops, { 'A|Ulica A|2026-11-11': '2026-11-11' })).toEqual([
      { cargoId: 'c1', loadingDate: '2026-11-11', unloadingDate: null },
    ]);
  });
});

describe('stopDateErrors', () => {
  const cargos = [cargo('c1'), cargo('c2', { loadingAddress: address('C'), unloadingAddress: address('D') })];
  const stops = buildAssignStops(cargos);

  it('nothing when every unloading is on or after its loading', () => {
    expect(stopDateErrors(stops, defaultStopDates(stops, cargos))).toEqual({});
    expect(stopDateErrors(stops, { ...defaultStopDates(stops, cargos), 'B|Ulica B|2026-11-13': '2026-11-11' })).toEqual(
      {}
    );
  });

  it('an unloading before its loading: both stops, with the other date', () => {
    const dates = { ...defaultStopDates(stops, cargos), 'B|Ulica B|2026-11-13': '2026-11-10' };
    expect(stopDateErrors(stops, dates)).toEqual({
      'A|Ulica A|2026-11-11': 'Utovar ne može biti nakon roka istovara (10.11.2026.).',
      'B|Ulica B|2026-11-13': 'Rok istovara ne može biti prije utovara (11.11.2026.).',
    });
  });

  it('nothing without a date on one side', () => {
    expect(stopDateErrors(stops, { 'B|Ulica B|2026-11-13': '2026-11-10' })).toEqual({});
  });
});

describe('boundingStopDate', () => {
  // c1 and c2 load at A (11.11), c1 unloads at B (13.11), c2 at C (15.11).
  const cargos = [cargo('c1'), cargo('c2', { unloadingAddress: address('C'), unloadingDueDate: '2026-11-15' })];
  const stops = buildAssignStops(cargos);
  const dates = defaultStopDates(stops, cargos);
  const stop = (key: string) => stops.find((item) => item.key === key)!;

  it('a loading stop: the earliest unloading of its cargos', () => {
    expect(boundingStopDate(stop('A|Ulica A|2026-11-11'), stops, dates)).toEqual({
      kind: 'unloading',
      date: '2026-11-13',
    });
  });

  it('an unloading stop: the latest loading of its cargos, from the edited dates', () => {
    expect(boundingStopDate(stop('C|Ulica C|2026-11-15'), stops, dates)).toEqual({
      kind: 'loading',
      date: '2026-11-11',
    });
    expect(
      boundingStopDate(stop('C|Ulica C|2026-11-15'), stops, { ...dates, 'A|Ulica A|2026-11-11': '2026-11-14' })
    ).toEqual({ kind: 'loading', date: '2026-11-14' });
  });

  it('undefined without a date on the other side', () => {
    expect(boundingStopDate(stop('B|Ulica B|2026-11-13'), stops, { ...dates, 'A|Ulica A|2026-11-11': null })).toBe(
      undefined
    );
  });
});

describe('getAssignStopDates', () => {
  it('missing dates when a stop has none', () => {
    const { cargoStopDates, missingDates } = getAssignStopDates([cargo('c1', { unloadingDueDate: undefined })]);
    expect(missingDates).toBe(true);
    expect(cargoStopDates).toEqual([{ cargoId: 'c1', loadingDate: '2026-11-11', unloadingDate: null }]);
  });

  it('missing dates when there are no stops', () => {
    expect(getAssignStopDates([])).toEqual({ cargoStopDates: [], missingDates: true });
  });
});
