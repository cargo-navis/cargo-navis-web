export interface VehicleStopAddress {
  streetName: string | null;
  postalCodeId: string;
  postalCode: string;
  countryCode: string | null;
  placeName: string | null;
}

export interface VehicleStopAddressRequest {
  /** null keeps a stop that came without a street as it was (quick edits resend the address unchanged). */
  streetName: string | null;
  postalCodeId: string;
}

export interface VehicleStopCargoShipment {
  id: string;
  orderNumber: string;
  clientId: string | null;
}

export interface VehicleStopCargo {
  id: string;
  shipment: VehicleStopCargoShipment;
  weight: number;
  ldm: number;
  description: string | null;
  metadata: VehicleStopCargoMetadata;
  position: number;
  loadingAddress: VehicleStopAddress | null;
  loadingCompanyName: string | null;
  loadingReadyDate: string | null;
  loadingDescription: string | null;
  loadingReference: string | null;
  unloadingAddress: VehicleStopAddress | null;
  unloadingCompanyName: string | null;
  unloadingDueDate: string | null;
  unloadingDescription: string | null;
  unloadingReference: string | null;
}

export interface VehicleStopCargoMetadata {
  type: string;
  palleteType: string;
  palleteAmount: number;
  width: number;
  height: number;
  length: number;
}

export interface VehicleStopDocument {
  id: string;
  createdAt: string;
  name: string;
  mimeType: string;
  status: string;
  publicUrl: string | null;
  uploadedBy: string | null;
}

export interface VehicleStop {
  id: string;
  createdAt: string;
  vehicleId: string;
  previousStopId: string | null;
  address: VehicleStopAddress | null;
  date: string | null;
  driverId: string | null;
  trailerId: string | null;
  disponentId: string | null;
  loadingCargos: VehicleStopCargo[];
  unloadingCargos: VehicleStopCargo[];
  documents: VehicleStopDocument[];
  messageSentAt: string | null;
  completedAt?: string;
}

/** One vehicle on the vehicle stops list (GET /api/vehicle-stops/overview). */
export interface VehicleStopsOverview {
  vehicleId: string;
  /** The last finished stop. */
  lastDone: VehicleStop | null;
  /** Up to 4 unfinished stops dated today or later, then undated ones; oldest first. */
  next: VehicleStop[];
  /** Unfinished stops from today on that are not in `next`. */
  laterCount: number;
  /** Unfinished stops dated before today: nobody confirmed them. */
  overdueCount: number;
}

/**
 * One vehicle's stops around a shipment's days (GET /api/vehicle-stops/plan?from=&to=), oldest first. Unfinished
 * stops dated before today are left out, only counted.
 */
export interface VehicleStopsPlan {
  vehicleId: string;
  /** Up to 2 stops dated before `from`. */
  before: VehicleStop[];
  /** Every stop dated within [from, to]. */
  within: VehicleStop[];
  /** The first stop after `to` (undated ones count as the latest). */
  after: VehicleStop[];
  /** Stops after `to` that are not in `after`. */
  laterCount: number;
  overdueCount: number;
}

export type GetVehicleStopsParams = {
  vehicleId: string;
  page?: number;
  size?: number;
  sort?: string;
};

export interface CreateVehicleStopParams {
  vehicleId: string;
  previousStopId?: string | null;
  address?: VehicleStopAddressRequest | null;
  date?: string | null;
  driverId?: string | null;
  trailerId?: string | null;
  disponentId?: string | null;
  loadingCargoIds?: string[];
  unloadingCargoIds?: string[];
  sendMessage?: boolean;
}

export type UpdateVehicleStopParams = Partial<Omit<CreateVehicleStopParams, 'sendMessage'>>;
