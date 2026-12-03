import { backend } from '@/lib/services/backendService';

import type { PaginatedResponse } from './pagination.d';
import type {
  CreateVehicleStopParams,
  GetVehicleStopsParams,
  UpdateVehicleStopParams,
  VehicleStop,
  VehicleStopDocument,
  VehicleStopsOverview,
  VehicleStopsPlan,
} from './vehicleStops.d';

export type {
  CreateVehicleStopParams,
  GetVehicleStopsParams,
  UpdateVehicleStopParams,
  VehicleStop,
  VehicleStopAddress,
  VehicleStopAddressRequest,
  VehicleStopCargo,
  VehicleStopCargoMetadata,
  VehicleStopCargoShipment,
  VehicleStopDocument,
  VehicleStopsOverview,
  VehicleStopsPlan,
} from './vehicleStops.d';

export async function getVehicleStop(id: string) {
  return backend.get<VehicleStop>(`/api/vehicle-stops/${id}`);
}

/** The vehicle stops list: per vehicle its timeline (`size` points, at most 10) and counts of the rest. */
export async function getVehicleStopsOverview(size: number) {
  return backend.get<VehicleStopsOverview[]>('/api/vehicle-stops/overview', { params: { size } });
}

/**
 * Per vehicle the stops the assign page shows: with the shipment's days `from`–`to` ('YYYY-MM-DD') `before` ones
 * before, every one within and `after` ones after; without days the last `before` finished and the next `after`
 * unfinished ones (at most 10 each).
 */
export async function getVehicleStopsPlan(window: {
  from?: string;
  to?: string;
  loadDay?: string;
  before: number;
  after: number;
}) {
  return backend.get<VehicleStopsPlan[]>('/api/vehicle-stops/plan', { params: window });
}

export async function getVehicleStops(params: GetVehicleStopsParams): Promise<PaginatedResponse<VehicleStop>> {
  const response = await backend.get<{ data: PaginatedResponse<VehicleStop> }>('/api/vehicle-stops', {
    params,
    fullResponse: true,
  });
  return response.data;
}

export async function createVehicleStops(data: CreateVehicleStopParams[]) {
  return backend.post<VehicleStop[]>('/api/vehicle-stops', data);
}

export interface CargoStopDate {
  cargoId: string;
  loadingDate: string | null;
  unloadingDate: string | null;
}

export async function assignShipmentToVehicle(data: {
  shipmentId: string;
  vehicleId: string;
  cargoStopDates: CargoStopDate[];
  /** Driver for the new stops; when omitted they take the driver of the vehicle's last stop. */
  driverId?: string;
}) {
  return backend.post<VehicleStop[]>('/api/vehicle-stops/assign-shipment', data);
}

export async function updateVehicleStop(id: string, data: UpdateVehicleStopParams) {
  return backend.patch<VehicleStop>(`/api/vehicle-stops/${id}`, data);
}

export async function rearrangeVehicleStop(id: string, data: { previousStopId: string | null }) {
  return backend.patch<VehicleStop>(`/api/vehicle-stops/${id}/rearrange`, data);
}

export async function deleteVehicleStop(id: string) {
  return backend.delete<void>(`/api/vehicle-stops/${id}`);
}

export async function notifyVehicleStopDriver(id: string) {
  return backend.post<VehicleStop>(`/api/vehicle-stops/${id}/notify-driver`);
}

/**
 * „Potvrdi prošle utovare i istovare”: confirms every unfinished stop of the vehicle dated before today, without
 * notifying the client or the driver.
 */
export async function confirmPastVehicleStops(vehicleId: string) {
  return backend.post<{ confirmedCount: number }>('/api/vehicle-stops/confirm-past', { vehicleId });
}

export async function completeVehicleStop(id: string) {
  return backend.post<VehicleStop>(`/api/vehicle-stops/${id}/complete`);
}

export async function uncompleteVehicleStop(id: string) {
  return backend.post<VehicleStop>(`/api/vehicle-stops/${id}/uncomplete`);
}

export async function uploadVehicleStopFile(id: string, file: File, fileName?: string) {
  const formData = new FormData();
  formData.append('file', file);
  return backend.post<VehicleStopDocument>(`/api/vehicle-stops/${id}/files`, formData, {
    params: fileName ? { filename: fileName } : undefined,
  });
}

export async function deleteVehicleStopFile(id: string, documentId: string) {
  return backend.delete<void>(`/api/vehicle-stops/${id}/files/${documentId}`);
}

export async function getVehicleStopFileUrl(
  id: string,
  documentId: string,
  disposition: 'inline' | 'attachment' = 'attachment'
) {
  return backend.get<string>(`/api/vehicle-stops/${id}/files/${documentId}`, { params: { disposition } });
}
