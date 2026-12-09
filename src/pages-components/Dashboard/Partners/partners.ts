import { type Crumb, CRUMBS } from '@/components/layout/DashboardLayout';
import { ENTITY_ICON } from '@/components/shared/entity-icons';
import type { Client, Contractor, PostalCode } from '@/lib/api';
import type { PluralForms } from '@/lib/utils/plural';
import type { IconType } from '@/ui';

/**
 * Clients + contractors share one design (lab /partners): today the two are copies of each other, contractors only
 * differ in a required „Valuta plaćanja” and a plain email (clients have KAN-112 notification contacts instead).
 */
export type PartnerKind = 'client' | 'contractor';

/** One address of a partner (branch, warehouse, seat); mirrors backend's `CompanyAddress`. */
export interface PartnerAddress {
  id: string;
  label: string | null;
  streetName: string;
  postalCode: PostalCode | null;
  countryCode: string;
}

/** One shape for both, mapped from today's Client / Contractor (src/lib/api/clients.d.ts, contractors.d.ts). */
export interface Partner {
  id: string;
  name: string;
  taxId: string;
  /** Days; null when not set (today's API stores 0 / '' for „none”). Contractors: 0 = „Odmah” (the field is required
   * for them, so 0 is a real value). */
  termsOfPayment: number | null;
  /** All active addresses; order is authoritative, no primary one. */
  addresses: PartnerAddress[];
  /** The address the picker should default to: last used with this partner, or the only one. */
  suggestedAddressId: string | null;
  /** Client: its notification contacts (first = the one shown in the list). Contractor: its email. */
  emails: string[];
}

function toTerms(value: string | number | null | undefined, { zeroIsSet = false } = {}) {
  if (value === null || value === undefined || value === '') return null;
  const days = Number(value);
  return Number.isFinite(days) && (days > 0 || (zeroIsSet && days === 0)) ? days : null;
}

type ApiAddress = {
  id: string;
  label: string | null;
  streetName: string;
  postalCodeId: string;
  postalCode: string;
  placeName: string;
  countryCode: string;
};

function fromApiAddress(address: ApiAddress): PartnerAddress {
  return {
    id: address.id,
    label: address.label ?? null,
    streetName: address.streetName ?? '',
    postalCode: address.postalCodeId
      ? {
          id: address.postalCodeId,
          postalCode: address.postalCode ?? '',
          placeName: address.placeName ?? '',
          countryCode: address.countryCode ?? '',
        }
      : null,
    countryCode: address.countryCode ?? '',
  };
}

function toPartnerAddresses(addresses: ApiAddress[] | undefined): PartnerAddress[] {
  return (addresses ?? []).map(fromApiAddress);
}

export function fromClient(client: Client): Partner {
  return {
    id: String(client.id),
    name: client.name,
    taxId: client.taxId ?? '',
    termsOfPayment: toTerms(client.termsOfPayment),
    addresses: toPartnerAddresses(client.addresses),
    suggestedAddressId: client.suggestedAddressId ?? null,
    emails: (client.notificationEmails ?? []).map((contact) => contact.email),
  };
}

export function fromContractor(contractor: Contractor): Partner {
  return {
    id: String(contractor.id),
    name: contractor.name,
    taxId: contractor.taxId ?? '',
    termsOfPayment: toTerms(contractor.termsOfPayment, { zeroIsSet: true }),
    addresses: toPartnerAddresses(contractor.addresses),
    suggestedAddressId: contractor.suggestedAddressId ?? null,
    emails: contractor.email ? [contractor.email] : [],
  };
}

export const toClientPartners = (clients: Client[]) => clients.map(fromClient);
export const toContractorPartners = (contractors: Contractor[]) => contractors.map(fromContractor);

/** The address the picker should pre-select for a partner (suggested id, else the only address, else null). */
export function defaultAddressOf(partner: Partner): PartnerAddress | null {
  if (partner.suggestedAddressId) {
    const match = partner.addresses.find((address) => address.id === partner.suggestedAddressId);
    if (match) return match;
  }
  return partner.addresses.length === 1 ? partner.addresses[0] : null;
}

interface PartnerWords {
  one: string;
  many: string;
  /** Accusative („Obrisati klijenta …?”, „Uredi klijenta”). */
  accusative: string;
  count: PluralForms;
  add: string;
  newTitle: string;
  editTitle: string;
  icon: IconType;
  search: string;
  newOrder: string;
  emptyTitle: string;
  basePath: string;
  crumb: Crumb;
}

export const PARTNER_WORDS: Record<PartnerKind, PartnerWords> = {
  client: {
    one: 'Klijent',
    many: 'Klijenti',
    accusative: 'klijenta',
    count: ['klijent', 'klijenta', 'klijenata'],
    add: 'Dodaj klijenta',
    newTitle: 'Novi klijent',
    editTitle: 'Uredi klijenta',
    icon: ENTITY_ICON.client,
    search: 'Pretraži klijente…',
    newOrder: 'Novi nalog',
    emptyTitle: 'Još nema klijenata',
    basePath: '/dashboard/clients',
    crumb: CRUMBS.clients,
  },
  contractor: {
    one: 'Podvozar',
    many: 'Podvozari',
    accusative: 'podvozara',
    count: ['podvozar', 'podvozara', 'podvozara'],
    add: 'Dodaj podvozara',
    newTitle: 'Novi podvozar',
    editTitle: 'Uredi podvozara',
    icon: ENTITY_ICON.contractor,
    search: 'Pretraži podvozare…',
    newOrder: 'Novi agencijski nalog',
    emptyTitle: 'Još nema podvozara',
    basePath: '/dashboard/contractors',
    crumb: CRUMBS.contractors,
  },
};

export const partnerHref = (kind: PartnerKind, id: string) => `${PARTNER_WORDS[kind].basePath}/${id}`;
export const partnerEditHref = (kind: PartnerKind, id: string) => `${partnerHref(kind, id)}/edit`;

/**
 * „Novi nalog” with this partner filled in (client: the shipment's client; contractor: an agency shipment with them as
 * the carrier). The shipment form (PR 4) reads these params; until then the form opens empty.
 */
export const partnerNewOrderHref = (kind: PartnerKind, id: string) =>
  kind === 'client'
    ? `/dashboard/shipments/new?clientId=${encodeURIComponent(id)}`
    : `/dashboard/shipments/new?contractorId=${encodeURIComponent(id)}`;

/** Search over name / place / tax id / email (DECISIONS §5), case- and diacritic-insensitive. */
export function normalizeSearch(value: string) {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
}

export function partnerSearchText(partner: Partner) {
  const addressBits = partner.addresses.flatMap((address) => [
    address.label,
    address.streetName,
    address.postalCode?.placeName,
    address.postalCode?.postalCode,
  ]);
  return normalizeSearch([partner.name, partner.taxId, ...addressBits, ...partner.emails].filter(Boolean).join(' '));
}
