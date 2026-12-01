import type { IconType } from '@/ui';

/**
 * One icon per concept (decided 2026-11-23, lab /entity-icons). Use these instead of naming the icon, so a client and
 * a contractor never share one again.
 * - client: client (sidebar, ⌘K, shipment header).
 * - contractor: contractor — also the „Agencijski” badge (an agency shipment = a contractor drives it).
 * - company: our own company (Settings › Company, its warnings).
 * Fixed elsewhere: Fleet IconTruck, Vehicle stops IconTruckDelivery, documents / licences IconLicense.
 */
export const ENTITY_ICON = {
  client: 'IconBriefcase',
  contractor: 'IconTruckLoading',
  agency: 'IconTruckLoading',
  company: 'IconBuilding',
} as const satisfies Record<string, IconType>;
