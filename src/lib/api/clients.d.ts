export interface ClientNotificationEmail {
  email: string;
  /** Added to every new shipment of this client automatically. */
  alwaysNotify: boolean;
}

/** A branch / warehouse / seat of a client or contractor. Shared with Contractor. */
export interface CompanyAddress {
  id: string;
  label: string | null;
  streetName: string;
  postalCodeId: string;
  postalCode: string;
  placeName: string;
  countryCode: string;
}

/** An entry in `addresses` as the create/update endpoints accept it. */
export interface CompanyAddressInput {
  /** Edit: the existing row's id; omit to add a new one. */
  id?: string;
  label?: string | null;
  streetName: string;
  postalCodeId: string;
}

export interface Client {
  id: string;
  name: string;
  /**
   * @deprecated Kept for a transition. New code reads `addresses` / `suggestedAddressId`.
   * Backend still returns it pointing at one of the addresses.
   */
  address: ClientAddress;
  /** All active addresses of the client; order is authoritative, no primary one. */
  addresses: CompanyAddress[];
  /** The address last used on a shipment with this client, or the only one. */
  suggestedAddressId: string | null;
  taxId: string;
  termsOfPayment: string;
  notificationEmails: ClientNotificationEmail[];
}

interface ClientAddress {
  streetName: string;
  postalCodeId: string;
  postalCode: string;
  placeName: string;
  countryCode: string;
}

export type CreateClientParams = {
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
  notificationEmails?: ClientNotificationEmail[];
};

/** Omitting `notificationEmails` keeps the current list; sending one replaces it. */
export type UpdateClientParams = Partial<CreateClientParams>;
