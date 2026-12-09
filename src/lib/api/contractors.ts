import { backend } from '@/lib/services/backendService';

import { type CompanyAddressWire, withFlatAddresses } from './companyAddresses';
import type { Contractor, CreateContractorParams, UpdateContractorParams } from './contractors.d';

type ContractorWire = Omit<Contractor, 'addresses'> & { addresses?: CompanyAddressWire[] };

export async function getContractors() {
  const contractors = await backend.get<ContractorWire[]>('/api/transport-contractors');
  return contractors
    .map((contractor) => withFlatAddresses<Contractor>(contractor))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function createContractor(data: CreateContractorParams) {
  return withFlatAddresses<Contractor>(await backend.post<ContractorWire>('/api/transport-contractors', data));
}

export async function updateContractor(id: string, data: UpdateContractorParams) {
  return withFlatAddresses<Contractor>(await backend.put<ContractorWire>(`/api/transport-contractors/${id}`, data));
}

export async function deleteContractor(id: string) {
  return backend.delete(`/api/transport-contractors/${id}`);
}
