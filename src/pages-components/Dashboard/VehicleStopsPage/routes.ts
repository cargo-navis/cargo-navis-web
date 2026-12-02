import type { Vehicle } from '@/lib/api';
import type { VehicleStop, VehicleStopsOverview } from '@/lib/api/vehicleStops';

import { type RouteFacts, routeFacts } from './routeFacts';

/**
 * One vehicle in the vehicle stops list. `stops` = its last finished stop and up to 4 next ones from today on, newest
 * first; the rest only as counts.
 */
export interface VehicleRoute {
  vehicleId: string;
  registration: string;
  brand: string;
  stops: VehicleStop[];
  facts: RouteFacts;
  /** Unfinished stops from today on after the ones in `stops` („+N”). */
  later: number;
  /** Unfinished stops dated before today: nobody confirmed them. */
  overdue: number;
}

/** The vehicle's route page; `stopId` scrolls to that stop and highlights it. */
export function routeHref(vehicleId: string, stopId?: string) {
  return `/dashboard/vehicle-stops/${vehicleId}${stopId ? `?highlight=${encodeURIComponent(stopId)}` : ''}`;
}

export function buildRoutes(overviews: VehicleStopsOverview[], vehicles: Map<string, Vehicle>): VehicleRoute[] {
  return overviews.map((overview) => {
    const vehicle = vehicles.get(overview.vehicleId);
    const stops = [...overview.next].reverse().concat(overview.lastDone ? [overview.lastDone] : []);
    const facts = routeFacts(stops);
    return {
      vehicleId: overview.vehicleId,
      registration: vehicle?.registration ?? '—',
      brand: vehicle?.brand ?? '',
      stops,
      facts: { ...facts, rest: facts.rest + overview.laterCount },
      later: overview.laterCount,
      overdue: overview.overdueCount,
    };
  });
}

const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Search by registration (with or without spaces / dashes) or any driver on the route (lab /transports). */
export function matchesSearch(route: VehicleRoute, query: string, driverName: (id: string) => string | undefined) {
  const term = fold(query.trim());
  if (!term) return true;
  const drivers = Array.from(new Set(route.stops.map((stop) => stop.driverId).filter((id): id is string => !!id)))
    .map((id) => driverName(id) ?? '')
    .join(' ');
  const haystack = fold(`${route.registration} ${route.registration.replace(/[\s-]/g, '')} ${drivers}`);
  return haystack.includes(term) || haystack.includes(term.replace(/[\s-]/g, ''));
}
