import type { CompanyAddress, CompanyAddressInput } from './clients.d';

export interface Contractor {
  id: string;
  name: string;
  /**
   * @deprecated Kept for a transition. New code reads `addresses` / `suggestedAddressId`.
   * Backend still returns it pointing at one of the addresses.
   */
  address: ContractorAddress;
  /** All active addresses of the contractor; order is authoritative, no primary one. */
  addresses: CompanyAddress[];
  /** The address last used on a shipment with this contractor, or the only one. */
  suggestedAddressId: string | null;
  taxId: string;
  termsOfPayment: string;
  email?: string;
}

interface ContractorAddress {
  streetName: string;
  postalCodeId: string;
  postalCode: string;
  placeName: string;
  countryCode: string;
}

export type CreateContractorParams = {
  name: string;
  /** @deprecated Legacy single-address field; send `addresses` instead. */
  addressName?: string;
  /** @deprecated Legacy single-address field; send `addresses` instead. */
  addressPostalCodeId?: string;
  /** Authoritative list on update: an entry with `id` is edited, one without is added, omitted entries are removed. */
  addresses?: CompanyAddressInput[];
  taxId: string;
  /** Days; the forms send a number (0 = none). */
  termsOfPayment: string | number;
  email?: string;
};

export type UpdateContractorParams = Partial<CreateContractorParams>;
