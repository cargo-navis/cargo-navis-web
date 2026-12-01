import { seedCompany } from './areas/company';
import { seedEmployees } from './areas/employees';
import { seedMisc } from './areas/misc';
import { seedPartners } from './areas/partners';
import { seedShipments } from './areas/shipments';
import { seedUser } from './areas/user';
import { seedVehicleStops } from './areas/vehicle-stops';
import { seedVehicles } from './areas/vehicles';

/** All fake backend data of one test. Each area seeds its part; handlers and tests read and change it. */
export function createDb() {
  return {
    user: seedUser(),
    company: seedCompany(),
    partners: seedPartners(),
    employees: seedEmployees(),
    vehicles: seedVehicles(),
    shipments: seedShipments(),
    vehicleStops: seedVehicleStops(),
    misc: seedMisc(),
  };
}

export type Db = ReturnType<typeof createDb>;
