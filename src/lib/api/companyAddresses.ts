import type { CompanyAddress } from './clients.d';

/** How the API sends an address of a client / contractor: street and place nested under `address`. */
export interface CompanyAddressWire {
  id: string;
  label: string | null;
  address: {
    streetName: string | null;
    postalCodeId: string | null;
    postalCode: string;
    placeName: string | null;
    countryCode: string | null;
  };
}

type WithWireAddresses<T> = Omit<T, 'addresses'> & { addresses?: CompanyAddressWire[] };

function fromWire({ id, label, address }: CompanyAddressWire): CompanyAddress {
  return {
    id,
    label: label ?? null,
    streetName: address?.streetName ?? '',
    postalCodeId: address?.postalCodeId ?? '',
    postalCode: address?.postalCode ?? '',
    placeName: address?.placeName ?? '',
    countryCode: address?.countryCode ?? '',
  };
}

/** Flattens the company's addresses so the app reads `address.streetName` instead of `address.address.streetName`. */
export function withFlatAddresses<T extends { addresses: CompanyAddress[] }>(company: WithWireAddresses<T>): T;
export function withFlatAddresses<T extends { addresses: CompanyAddress[] }>(
  company: WithWireAddresses<T> | undefined | null
): T | undefined;
export function withFlatAddresses<T extends { addresses: CompanyAddress[] }>(
  company: WithWireAddresses<T> | undefined | null
): T | undefined {
  if (!company) return undefined;
  return { ...company, addresses: (company.addresses ?? []).map(fromWire) } as unknown as T;
}
