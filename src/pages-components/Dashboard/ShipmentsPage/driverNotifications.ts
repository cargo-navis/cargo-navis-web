import type { Employee } from '@/lib/api/employees.d';
import type { VehicleStop } from '@/lib/api/vehicleStops';
import { formatDateShort } from '@/lib/utils/date';

import { kindsOf, kindWord } from '../VehicleStopsPage/stops';

/** The distinct drivers of some stops, in stop order. */
export function getStopDriverIds(stops: Pick<VehicleStop, 'driverId'>[]): string[] {
  return Array.from(new Set(stops.map((stop) => stop.driverId).filter((id): id is string => !!id)));
}

/** Full names of these employees, skipping ones not (yet) loaded. */
export function getEmployeeNames(ids: string[], employees: Employee[] | undefined): string[] {
  return ids
    .map((id) => employees?.find((employee) => employee.id === id)?.fullName)
    .filter((name): name is string => !!name);
}

/**
 * Success toast after notifying a shipment's drivers, naming the ones actually notified (the backend skips stops it
 * couldn't deliver): `Vozač Ivan Horvat obaviješten o nalogu za Podravka d.d.`, or for several drivers the title
 * `Vozači obaviješteni o nalogu za …` with their names below.
 */
export function getDriversNotifiedToast({
  notifiedStops,
  employees,
  clientName,
  orderNumber,
}: {
  notifiedStops: VehicleStop[];
  employees: Employee[] | undefined;
  clientName: string | undefined;
  orderNumber: string;
}): { title: string; description?: string } {
  const order = clientName ? `o nalogu za ${clientName}` : `o nalogu ${orderNumber}`;
  const driverIds = getStopDriverIds(notifiedStops);
  const names = getEmployeeNames(driverIds, employees);

  if (driverIds.length > 1) {
    return { title: `Vozači obaviješteni ${order}`, description: names.join(', ') || undefined };
  }
  return { title: names[0] ? `Vozač ${names[0]} obaviješten ${order}` : `Vozač obaviješten ${order}` };
}

/**
 * Stops the backend put on the route while saving an assigned shipment: cargo added on edit has no Assign vehicle
 * step, so its stops take the shipment's driver and the cargo's dates on their own.
 */
export function getAddedStops(before: VehicleStop[] | undefined, after: VehicleStop[] | undefined): VehicleStop[] {
  const known = new Set((before ?? []).map((stop) => stop.id));
  return (after ?? []).filter((stop) => !known.has(stop.id));
}

/**
 * Success toast after saving a shipment whose route grew: `Nalog #12 ažuriran` with
 * `Na rutu dodan istovar 27283 Verden · 5.12. · Ivan Horvat`, or for several stops
 * `Na rutu dodani: utovar 27283 Verden, istovar 65719 Hofheim · Ivan Horvat`.
 */
export function getAddedStopsToast({
  orderNumber,
  addedStops,
  employees,
  now = new Date(),
}: {
  orderNumber: string;
  addedStops: VehicleStop[];
  employees: Employee[] | undefined;
  now?: Date;
}): { title: string; description: string } {
  const title = `Nalog #${orderNumber} ažuriran`;
  const place = (stop: VehicleStop) =>
    [stop.address?.postalCode, stop.address?.placeName].filter(Boolean).join(' ') || 'bez adrese';

  // „istovar 27283 Verden”, „utovar i istovar 65719 Hofheim”
  const stopName = (stop: VehicleStop) => `${kindWord(stop)} ${place(stop)}`;
  const names = getEmployeeNames(getStopDriverIds(addedStops), employees);
  const drivers = names.length ? names.join(', ') : 'bez vozača';

  if (addedStops.length === 1) {
    const [stop] = addedStops;
    const added = kindsOf(stop).length > 1 ? 'dodani' : 'dodan';
    const parts = [stopName(stop), stop.date ? formatDateShort(stop.date, now) : 'bez datuma', drivers];
    return { title, description: `Na rutu ${added} ${parts.join(' · ')}` };
  }

  return { title, description: `Na rutu dodani: ${addedStops.map(stopName).join(', ')} · ${drivers}` };
}
