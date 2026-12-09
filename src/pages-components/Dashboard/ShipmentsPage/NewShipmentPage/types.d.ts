export interface ShipmentFields {
  externalOrderReference?: string;
  clientId: string;
  /** Picked client address; '' when the client is the tenant. */
  clientAddressId: string;
  transportContractorId: string;
  /** Picked contractor address; '' when the tenant drives. */
  transportContractorAddressId: string;
  price?: number;
  internalNote?: string;
  externalNote?: string;
  isAgency?: boolean;
  agencyPrice?: number;
  notificationEmails: string[];
  cargo: Cargo[];
}

export interface Cargo {
  id?: string;
  weight?: number;
  description?: string;
  ldm: number;
  metadata: CargoMetadata;
  loadingAddress: Address;
  loadingCompanyName?: string;
  loadingReadyDate?: string;
  loadingDescription?: string;
  loadingReference?: string;
  unloadingAddress: Address;
  unloadingCompanyName?: string;
  unloadingDueDate?: string;
  unloadingDescription?: string;
  unloadingReference?: string;
}

export type CargoType = 'standard' | 'nonstandard';

export interface CargoMetadata {
  type: CargoType;
  width?: number;
  height?: number;
  length?: number;
  palleteType?: PalleteType;
  palleteAmount?: number;
  hasKolete?: boolean;
}

interface Address {
  streetName: string;
  countryCode?: string;
  postalCodeId: {
    label?: string;
    value?: string;
  };
}
