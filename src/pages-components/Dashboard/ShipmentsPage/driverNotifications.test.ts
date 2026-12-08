import { describe, expect, it } from 'vitest';

import type { Employee } from '@/lib/api/employees.d';
import type { VehicleStop, VehicleStopCargo } from '@/lib/api/vehicleStops';

import { getAddedStops, getAddedStopsToast } from './driverNotifications';

const cargo = [{}] as VehicleStopCargo[];

/** An unloading in Verden, unless overridden. */
const stop = (id: string, overrides: Partial<VehicleStop> = {}) =>
  ({
    id,
    loadingCargos: [],
    unloadingCargos: cargo,
    address: {
      streetName: 'Großer Barneschenweg',
      postalCodeId: 'pc',
      postalCode: '27283',
      countryCode: 'DE',
      placeName: 'Verden',
    },
    date: null,
    driverId: null,
    ...overrides,
  }) as VehicleStop;

const employees = [{ id: 'd1', fullName: 'Ivan Horvat' }] as Employee[];
const now = new Date('2026-12-07');

describe('getAddedStops', () => {
  it('is the stops the saved shipment has that it did not have before', () => {
    expect(getAddedStops([stop('s1')], [stop('s1'), stop('s2')]).map((added) => added.id)).toEqual(['s2']);
  });

  it('is empty when the shipment has no route', () => {
    expect(getAddedStops(undefined, undefined)).toEqual([]);
  });
});

describe('getAddedStopsToast', () => {
  it('names the kind, the place, the date and the driver of one new stop', () => {
    const toast = getAddedStopsToast({
      orderNumber: '12',
      addedStops: [stop('s2', { date: '2026-12-05', driverId: 'd1' })],
      employees,
      now,
    });
    expect(toast).toEqual({
      title: 'Nalog #12 ažuriran',
      description: 'Na rutu dodan istovar 27283 Verden · 5.12. · Ivan Horvat',
    });
  });

  it('says when the new stop has no date or driver', () => {
    const toast = getAddedStopsToast({ orderNumber: '12', addedStops: [stop('s2')], employees, now });
    expect(toast.description).toBe('Na rutu dodan istovar 27283 Verden · bez datuma · bez vozača');
  });

  it('agrees with a stop that both loads and unloads', () => {
    const toast = getAddedStopsToast({
      orderNumber: '12',
      addedStops: [stop('s2', { loadingCargos: cargo })],
      employees,
      now,
    });
    expect(toast.description).toBe('Na rutu dodani utovar i istovar 27283 Verden · bez datuma · bez vozača');
  });

  it('lists several new stops with their kinds', () => {
    const toast = getAddedStopsToast({
      orderNumber: '12',
      addedStops: [
        stop('s2', { driverId: 'd1', loadingCargos: cargo, unloadingCargos: [] }),
        stop('s3', {
          driverId: 'd1',
          address: {
            streetName: null,
            postalCodeId: 'pc2',
            postalCode: '65719',
            countryCode: 'DE',
            placeName: 'Hofheim',
          },
        }),
      ],
      employees,
      now,
    });
    expect(toast.description).toBe('Na rutu dodani: utovar 27283 Verden, istovar 65719 Hofheim · Ivan Horvat');
  });
});
