import { describe, expect, it } from 'vitest';

import type { Vehicle } from '@/lib/api';
import type { VehicleStop, VehicleStopsOverview } from '@/lib/api/vehicleStops';

import { buildRoutes, matchesSearch, routeHref, type VehicleRoute } from './routes';

const stop = (id: string, driverId: string | null): VehicleStop => ({
  id,
  createdAt: '',
  vehicleId: 'v1',
  previousStopId: null,
  address: null,
  date: null,
  driverId,
  trailerId: null,
  disponentId: null,
  loadingCargos: [],
  unloadingCargos: [],
  documents: [],
  messageSentAt: null,
});

const vehicle = (id: string, registration: string, brand: string) => ({ id, registration, brand }) as Vehicle;

describe('routeHref', () => {
  it('links the route page, optionally highlighting a stop', () => {
    expect(routeHref('v1')).toBe('/dashboard/vehicle-stops/v1');
    expect(routeHref('v1', 's 1/2')).toBe('/dashboard/vehicle-stops/v1?highlight=s%201%2F2');
  });
});

const overview = (vehicleId: string, next: VehicleStop[], fields: Partial<VehicleStopsOverview> = {}) => ({
  vehicleId,
  lastDone: null,
  next,
  laterCount: 0,
  overdueCount: 0,
  ...fields,
});

describe('buildRoutes', () => {
  it('joins overviews with their vehicles', () => {
    const vehicles = new Map([['v1', vehicle('v1', 'KC 123-AB', 'Volvo')]]);
    const [known, unknown] = buildRoutes([overview('v1', [stop('a', 'd1')]), overview('v9', [])], vehicles);
    expect(known).toMatchObject({ vehicleId: 'v1', registration: 'KC 123-AB', brand: 'Volvo', later: 0, overdue: 0 });
    expect(known.facts.next?.id).toBe('a');
    expect(unknown).toMatchObject({ vehicleId: 'v9', registration: '—', brand: '', stops: [] });
  });

  it('lists the last done stop and the next ones newest first, the rest as counts', () => {
    const done = { ...stop('done', 'd1'), completedAt: '2026-06-15T10:00:00Z' };
    const [route] = buildRoutes(
      [overview('v1', [stop('a', 'd1'), stop('b', 'd1')], { lastDone: done, laterCount: 3, overdueCount: 7 })],
      new Map()
    ) as [VehicleRoute];
    expect(route.stops.map((item) => item.id)).toEqual(['b', 'a', 'done']);
    expect(route.facts.lastDone?.id).toBe('done');
    expect(route.facts.rest).toBe(1 + 3);
    expect(route).toMatchObject({ later: 3, overdue: 7 });
  });
});

describe('matchesSearch', () => {
  const names: Record<string, string> = { d1: 'Ivan Horvat', d2: 'Željko Čačić' };
  const driverName = (id: string) => names[id];
  const [route] = buildRoutes(
    [overview('v1', [stop('a', 'd1'), stop('b', 'd2'), stop('c', null), stop('d', 'gone')])],
    new Map([['v1', vehicle('v1', 'KC 123-AB', 'Volvo')]])
  ) as [VehicleRoute];

  it.each(['', '   ', 'kc 123', 'KC123AB', 'kc-123-ab', 'kc123-ab', 'horvat', 'zeljko', 'ČAČIĆ', 'cacic'])(
    'finds „%s”',
    (query) => expect(matchesSearch(route, query, driverName)).toBe(true)
  );

  it.each(['volvo', 'ZG', 'marko'])('misses „%s”', (query) =>
    expect(matchesSearch(route, query, driverName)).toBe(false)
  );
});
