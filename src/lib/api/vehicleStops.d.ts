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

/**
 * One vehicle on the vehicle stops list (GET /api/vehicle-stops/overview?size=): its timeline as the list picked it
 * from `groupBy=vehicle` (`pickTimeline`: the last finished stop and what follows it in the chain, filled up with
 * earlier ones), now picked by the API, and what the list needs of the rest of the route.
 */
export interface VehicleStopsOverview {
  vehicleId: string;
  /** The timeline's stops, newest first (as `groupBy=vehicle`). */
  stops: VehicleStop[];
  /** Unfinished stops after the timeline („+N”). */
  moreCount: number;
  /** The next unfinished stop's driver, else the last finished one's. */
  driverId: string | null;
  /** Every driver / dispatcher on the route (search, the dispatcher filter). */
  driverIds: string[];
  disponentIds: string[];
  /** Unfinished stops dated before today: nobody confirmed them. */
  overdueCount: number;
}

/**
 * One vehicle's stops the assign page shows (GET /api/vehicle-stops/plan?from=&to=&before=&after=): the window
 * `timelineOf` picks — around the shipment's days, or without days the last finished + the next unfinished ones.
 */
export interface VehicleStopsPlan {
  vehicleId: string;
  /** Newest first (as `groupBy=vehicle`). */
  stops: VehicleStop[];
  /** Stops before the window (the line fades out). */
  earlierCount: number;
  /** Stops after the window („+ N kasnijih”). */
  laterCount: number;
  /** The driver of the route's newest stop (the vehicle's driver). */
  driverId: string | null;
  /** The last dated stop on or before the loading day (`loadDay`, else today): where the vehicle will be. */
  where: VehicleStop | null;
}

/** The window GET /api/vehicle-stops/plan picks ('YYYY-MM-DD' days; `from` and `to` both or neither). */
export interface VehicleStopsPlanWindow {
  from?: string;
  to?: string;
  loadDay?: string;
  before: number;
  after: number;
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
