import type { Vehicle } from '@/lib/api';
import type { VehicleStop, VehicleStopsOverview } from '@/lib/api/vehicleStops';

import { type RouteFacts, routeFacts } from './routeFacts';

/**
 * One vehicle in the vehicle stops list. `stops` = its timeline (the API picks it as the list used to: overview),
 * newest first; the rest of the route only as counts and the people on it.
 */
export interface VehicleRoute {
  vehicleId: string;
  registration: string;
  brand: string;
  stops: VehicleStop[];
  facts: RouteFacts;
  /** Unfinished stops after the timeline („+N”). */
  more: number;
  /** Unfinished stops dated before today: nobody confirmed them. */
  overdue: number;
  /** Every driver / dispatcher on the route, not only on `stops` (search, the dispatcher filter). */
  driverIds: string[];
  disponentIds: string[];
}

/** The vehicle's route page; `stopId` scrolls to that stop and highlights it. */
export function routeHref(vehicleId: string, stopId?: string) {
  return `/dashboard/vehicle-stops/${vehicleId}${stopId ? `?highlight=${encodeURIComponent(stopId)}` : ''}`;
}

export function buildRoutes(overviews: VehicleStopsOverview[], vehicles: Map<string, Vehicle>): VehicleRoute[] {
  return overviews.map((overview) => {
    const vehicle = vehicles.get(overview.vehicleId);
    return {
      vehicleId: overview.vehicleId,
      registration: vehicle?.registration ?? '—',
      brand: vehicle?.brand ?? '',
      stops: overview.stops,
      // The driver comes from the whole route (the next unfinished stop's), not only the timeline.
      facts: { ...routeFacts(overview.stops), driverId: overview.driverId },
      more: overview.moreCount,
      overdue: overview.overdueCount,
      driverIds: overview.driverIds,
      disponentIds: overview.disponentIds,
    };
  });
}

const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Search by registration (with or without spaces / dashes) or any driver on the route (lab /transports). */
export function matchesSearch(route: VehicleRoute, query: string, driverName: (id: string) => string | undefined) {
  const term = fold(query.trim());
  if (!term) return true;
  const drivers = route.driverIds.map((id) => driverName(id) ?? '').join(' ');
  const haystack = fold(`${route.registration} ${route.registration.replace(/[\s-]/g, '')} ${drivers}`);
  return haystack.includes(term) || haystack.includes(term.replace(/[\s-]/g, ''));
}
