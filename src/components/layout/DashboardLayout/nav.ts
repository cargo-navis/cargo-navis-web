import { ENTITY_ICON } from '@/components/shared/entity-icons';
import { PositionEnum } from '@/lib/api/employees';
import type { IconType } from '@/ui';

/** A link, or `upload`: opens the file picker for shipment PDFs (then the „Nalozi u pripremi” drafts tab). */
export type NavAction = { label: string; icon: IconType } & ({ href: string } | { upload: true });

/** One sidebar item (DECISIONS §4, lab /dashboard app-sidebar.tsx). */
export interface NavItem {
  key: NavSection;
  label: string;
  href: string;
  icon: IconType;
  /** Route prefixes (Next `router.pathname`) that mark the item active. */
  match: (pathname: string) => boolean;
  /** Always-visible sub-items („+ Novi nalog”, „Učitaj nalog”); collapsed sidebar: icons under the item. */
  actions?: NavAction[];
  /** Positions that see the item; everyone when empty. */
  allowedPositions?: PositionEnum[];
}

export type NavSection =
  | 'home'
  | 'shipments'
  | 'vehicleStops'
  | 'fleet'
  | 'clients'
  | 'contractors'
  | 'employees'
  | 'analytics';

const startsWith = (prefix: string) => (pathname: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

/**
 * Home, Shipments (+ „Novi nalog” on hover), Vehicle stops, Fleet (one item), Clients, Contractors, Employees,
 * Analytics. No „Postavke” item: Settings open from the company name (Company) and the user menu (Account).
 */
export const NAV: NavItem[] = [
  {
    key: 'home',
    label: 'Početna',
    href: '/dashboard',
    icon: 'IconHome',
    match: (pathname) => pathname === '/dashboard',
  },
  {
    key: 'shipments',
    label: 'Nalozi',
    href: '/dashboard/shipments',
    icon: 'IconFileDescription',
    match: startsWith('/dashboard/shipments'),
    actions: [
      { label: 'Novi nalog', icon: 'IconPlus', href: '/dashboard/shipments/new' },
      { label: 'Učitaj nalog', icon: 'IconUpload', upload: true },
    ],
  },
  {
    key: 'vehicleStops',
    label: 'Prijevozi',
    href: '/dashboard/vehicle-stops',
    icon: 'IconTruckDelivery',
    match: startsWith('/dashboard/vehicle-stops'),
  },
  // One item: the one-page Fleet with type tabs (the old per-type URLs redirect there, next.config.mjs).
  { key: 'fleet', label: 'Flota', href: '/dashboard/fleet', icon: 'IconTruck', match: startsWith('/dashboard/fleet') },
  {
    key: 'clients',
    label: 'Klijenti',
    href: '/dashboard/clients',
    icon: ENTITY_ICON.client,
    match: startsWith('/dashboard/clients'),
  },
  {
    key: 'contractors',
    label: 'Podvozari',
    href: '/dashboard/contractors',
    icon: ENTITY_ICON.contractor,
    match: startsWith('/dashboard/contractors'),
  },
  {
    key: 'employees',
    label: 'Zaposlenici',
    href: '/dashboard/employees',
    icon: 'IconUsers',
    match: startsWith('/dashboard/employees'),
  },
  {
    key: 'analytics',
    label: 'Analitika',
    href: '/dashboard/analytics',
    icon: 'IconChartBar',
    match: startsWith('/dashboard/analytics'),
  },
];

export function canAccessNavItem(item: NavItem, userPositions: PositionEnum[] | undefined): boolean {
  if (!item.allowedPositions || item.allowedPositions.length === 0) return true;
  if (!userPositions || userPositions.length === 0) return false;
  return item.allowedPositions.some((position) => userPositions.includes(position));
}

export const POSITION_LABELS: Record<PositionEnum, string> = {
  [PositionEnum.Ceo]: 'Direktor',
  [PositionEnum.Manager]: 'Menadžer',
  [PositionEnum.Dispatcher]: 'Disponent',
  [PositionEnum.Driver]: 'Vozač',
};

export const SETTINGS_ACCOUNT_HREF = '/dashboard/settings/account';
export const SETTINGS_COMPANY_HREF = '/dashboard/settings/company';
