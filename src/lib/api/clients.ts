import { backend } from '@/lib/services/backendService';

import type { Client, CreateClientParams, UpdateClientParams } from './clients.d';
import { type CompanyAddressWire, withFlatAddresses } from './companyAddresses';

type ClientWire = Omit<Client, 'addresses'> & { addresses?: CompanyAddressWire[] };

export async function getClients() {
  const clients = await backend.get<ClientWire[]>('/api/clients');
  return clients.map((client) => withFlatAddresses<Client>(client)).sort((a, b) => a.name.localeCompare(b.name));
}

export async function createClient(data: CreateClientParams) {
  return withFlatAddresses<Client>(await backend.post<ClientWire>('/api/clients', data));
}

export async function updateClient(id: string, data: UpdateClientParams) {
  return withFlatAddresses<Client>(await backend.put<ClientWire>(`/api/clients/${id}`, data));
}

export async function deleteClient(id: string) {
  return backend.delete(`/api/clients/${id}`);
}
