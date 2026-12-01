import { analyticsRoutes } from './areas/analytics';
import { companyRoutes } from './areas/company';
import { driverRoutes } from './areas/driver';
import { employeesRoutes } from './areas/employees';
import { miscRoutes } from './areas/misc';
import { partnersRoutes, viesRoutes } from './areas/partners';
import { searchRoutes } from './areas/search';
import { shipmentsRoutes } from './areas/shipments';
import { userRoutes } from './areas/user';
import { vehicleStopsRoutes } from './areas/vehicle-stops';
import { vehiclesRoutes } from './areas/vehicles';
import type { RouteDef } from './http';

/** Every endpoint the fake API knows, by area. First match wins, so specific paths come before `:id` ones. */
export const routes: RouteDef[] = [
  ...userRoutes,
  ...companyRoutes,
  ...partnersRoutes,
  ...viesRoutes,
  ...employeesRoutes,
  ...vehiclesRoutes,
  ...driverRoutes,
  ...vehicleStopsRoutes,
  ...shipmentsRoutes,
  ...miscRoutes,
  ...analyticsRoutes,
  ...searchRoutes,
];
