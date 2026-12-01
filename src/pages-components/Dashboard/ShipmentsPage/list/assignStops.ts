/**
 * The shipment's stops when assigning it to a vehicle (shared by the Shipments quick-assign popover and the Assign
 * vehicle page). A stop is an address on a day, as the backend groups the new vehicle stops (street + postal code +
 * date): cargos loaded / unloaded at the same address on the same day share a stop, the same address on another day is
 * another stop (a vehicle that comes back to the loading to unload a cargo picked up elsewhere). An undated loading /
 * unloading makes its own undated stop (never guessed into a dated one: the dispatcher picks its date on the page).
 * Ordered by date (undated last), loadings first on a day.
 */

import type { Cargo, LoadingAddress } from '@/lib/api';
import type { CargoStopDate } from '@/lib/api/vehicleStops';
import { DateTimeFormat, formatDateString } from '@/lib/utils/date';

import { cargoLoadUnloadDatesMessage } from '../NewShipmentPage/schema';

export interface AssignStop {
  key: string;
  address: LoadingAddress;
  /** The first company name given for this address (loading / unloading company). */
  companyName?: string;
  loadingCargoIds: string[];
  unloadingCargoIds: string[];
}

type Kind = 'loading' | 'unloading';

const addressKey = (address: Pick<LoadingAddress, 'postalCodeId' | 'streetName'>) =>
  `${address.postalCodeId}|${address.streetName}`;

const dayOf = (date: string | null | undefined) => (date ? formatDateString(date, DateTimeFormat.IsoShort) : null);

/** The cargo's own date for that side (YYYY-MM-DD), or null. */
const cargoDay = (cargo: Cargo, kind: Kind) =>
  dayOf(kind === 'loading' ? cargo.loadingReadyDate : cargo.unloadingDueDate);

const cargoIds = (stop: AssignStop, kind: Kind) => (kind === 'loading' ? stop.loadingCargoIds : stop.unloadingCargoIds);

export function buildAssignStops(cargos: Cargo[]): AssignStop[] {
  const sides = cargos.flatMap((cargo) =>
    (['loading', 'unloading'] as const).flatMap((kind) => {
      const address = kind === 'loading' ? cargo.loadingAddress : cargo.unloadingAddress;
      return address ? [{ cargo, kind, address, day: cargoDay(cargo, kind) }] : [];
    })
  );
  const stops = new Map<string, AssignStop & { day: string | null; order: number }>();
  const add = ({ cargo, kind, address, day }: (typeof sides)[number], key: string) => {
    const stop = stops.get(key) ?? {
      key,
      address,
      day,
      order: stops.size,
      loadingCargoIds: [],
      unloadingCargoIds: [],
    };
    cargoIds(stop, kind).push(cargo.id);
    stop.companyName ||= (kind === 'loading' ? cargo.loadingCompanyName : cargo.unloadingCompanyName) || undefined;
    stops.set(key, stop);
  };
  for (const side of sides) add(side, `${addressKey(side.address)}|${side.day ?? ''}`);

  const loadingFirst = (stop: AssignStop) => (stop.loadingCargoIds.length > 0 ? 0 : 1);
  return [...stops.values()]
    .sort((a, b) => {
      if (a.day !== b.day) return !a.day ? 1 : !b.day ? -1 : a.day.localeCompare(b.day);
      return loadingFirst(a) - loadingFirst(b) || a.order - b.order;
    })
    .map(({ day: _day, order: _order, ...stop }) => stop);
}

/** Each stop's date: the earliest loadingReadyDate / unloadingDueDate of its cargos (YYYY-MM-DD), or null. */
export function defaultStopDates(stops: AssignStop[], cargos: Cargo[]): Record<string, string | null> {
  const cargoById = new Map(cargos.map((cargo) => [cargo.id, cargo]));
  return Object.fromEntries(
    stops.map((stop) => {
      const dates = [
        ...stop.loadingCargoIds.map((id) => cargoById.get(id)?.loadingReadyDate),
        ...stop.unloadingCargoIds.map((id) => cargoById.get(id)?.unloadingDueDate),
      ]
        .filter((date): date is string => !!date)
        .map((date) => formatDateString(date, DateTimeFormat.IsoShort))
        .sort();
      return [stop.key, dates[0] ?? null];
    })
  );
}

/** `cargoStopDates` for the assign call: each cargo's loading / unloading takes the date of the stop it's in. */
export function cargoStopDatesFor(
  cargos: Cargo[],
  stops: AssignStop[],
  dates: Record<string, string | null>
): CargoStopDate[] {
  const dateOf = (cargoId: string, kind: Kind) => {
    const stop = stops.find((item) => cargoIds(item, kind).includes(cargoId));
    return stop ? (dates[stop.key] ?? null) : null;
  };
  return cargos.map((cargo) => ({
    cargoId: cargo.id,
    loadingDate: dateOf(cargo.id, 'loading'),
    unloadingDate: dateOf(cargo.id, 'unloading'),
  }));
}

/**
 * Per stop with a wrong date, the message: a cargo's unloading stop dated before its loading stop (the shipment form's
 * rule, shown on both sides). The dispatcher can change any date on the page, so the prefilled order is not enough.
 */
export function stopDateErrors(stops: AssignStop[], dates: Record<string, string | null>): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const stop of stops) {
    const date = dates[stop.key];
    if (!date) continue;
    for (const cargoId of stop.unloadingCargoIds) {
      const loading = stops.find((item) => item.loadingCargoIds.includes(cargoId));
      const loadingDate = loading ? dates[loading.key] : null;
      if (!loading || !loadingDate || date >= loadingDate) continue;
      errors[stop.key] ??= cargoLoadUnloadDatesMessage('unloading', loadingDate);
      errors[loading.key] ??= cargoLoadUnloadDatesMessage('loading', date);
    }
  }
  return errors;
}

/**
 * The date that bounds a stop's, for the calendar dot and the hint under the date (as in the shipment form): for an
 * unloading stop the latest loading of its cargos (it can't be earlier), for a loading stop the earliest unloading (it
 * can't be later). A stop doing both is bounded as an unloading. Undefined without a dated other side.
 */
export function boundingStopDate(
  stop: AssignStop,
  stops: AssignStop[],
  dates: Record<string, string | null>
): { kind: Kind; date: string } | undefined {
  const own: Kind = stop.unloadingCargoIds.length ? 'unloading' : 'loading';
  const other: Kind = own === 'unloading' ? 'loading' : 'unloading';
  const otherDates = cargoIds(stop, own)
    .map((cargoId) => stops.find((item) => cargoIds(item, other).includes(cargoId)))
    .map((item) => (item ? dates[item.key] : null))
    .filter((date): date is string => !!date)
    .sort();
  const date = own === 'unloading' ? otherDates.at(-1) : otherDates[0];
  return date ? { kind: other, date } : undefined;
}

/** `cargoStopDates` for the assign call, plus whether some stop has no date (then the page is needed). */
export function getAssignStopDates(cargos: Cargo[]): { cargoStopDates: CargoStopDate[]; missingDates: boolean } {
  const stops = buildAssignStops(cargos);
  const dates = defaultStopDates(stops, cargos);
  return {
    cargoStopDates: cargoStopDatesFor(cargos, stops, dates),
    missingDates: stops.length === 0 || stops.some((stop) => !dates[stop.key]),
  };
}
