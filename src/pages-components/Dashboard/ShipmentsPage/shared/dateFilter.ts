/**
 * The Shipments date filter (lab /date-filter, option C, 2026-11-25): one range + one type in the toolbar's date
 * control. „Utovar ili istovar” (default) = a shipment with any cargo's „spremno za utovar” or „rok istovara” in the
 * range (backend `activityDate*`, an OR); „Utovar” / „Istovar” = only that date (`loadingReadyDate*` /
 * `unloadingDueDate*`). One pair at a time: setting one clears the others. Stored and sent under the API names, so the
 * home page links (?loadingReadyDateFrom=…) open with the right type.
 */

import type { ShipmentFilters } from '../providers/ShipmentsFiltersProvider';

export type DateFilterType = 'any' | 'loading' | 'unloading';

type DateKey = keyof ShipmentFilters;

/** The [from, to] filter keys (= API params) of each type; earlier wins if an old saved set has several. */
export const DATE_FILTER_KEYS: Record<DateFilterType, readonly [DateKey, DateKey]> = {
  any: ['activityDateFrom', 'activityDateTo'],
  loading: ['loadingReadyDateFrom', 'loadingReadyDateTo'],
  unloading: ['unloadingDueDateFrom', 'unloadingDueDateTo'],
};

const TYPES = Object.keys(DATE_FILTER_KEYS) as DateFilterType[];

export const DATE_FILTER_TYPE_LABEL: Record<DateFilterType, string> = {
  any: 'Utovar ili istovar',
  loading: 'Utovar',
  unloading: 'Istovar',
};

/** The sort field of each type (any: the date that matched). */
const DATE_FILTER_SORT_FIELD: Record<DateFilterType, string> = {
  any: 'activityDate',
  loading: 'loadingReadyDate',
  unloading: 'unloadingDueDate',
};

export interface DateFilter {
  type: DateFilterType;
  /** YYYY-MM-DD; one may be missing (old links: „from 14.11.”). */
  from?: string;
  to?: string;
}

/**
 * While a range is on and no sort was picked: by date, earliest first. With an end only („Do 1.11.”) latest first, so
 * the first page shows the days just before that end; earliest first, every end date opened on the same oldest
 * shipments.
 */
export function dateFilterSort(filter: DateFilter): string {
  return `${DATE_FILTER_SORT_FIELD[filter.type]},${filter.to && !filter.from ? 'desc' : 'asc'}`;
}

/** The active date filter, if any. */
export function readDateFilter(filters: Partial<ShipmentFilters>): DateFilter | undefined {
  for (const type of TYPES) {
    const [fromKey, toKey] = DATE_FILTER_KEYS[type];
    if (filters[fromKey] || filters[toKey]) return { type, from: filters[fromKey], to: filters[toKey] };
  }
  return undefined;
}

/** The filter patch for a type + range; every other date pair is cleared (no range = no date filter at all). */
export function dateFilterPatch(type: DateFilterType, from?: string, to?: string): Partial<ShipmentFilters> {
  return Object.fromEntries(
    TYPES.flatMap((each) => {
      const [fromKey, toKey] = DATE_FILTER_KEYS[each];
      return [
        [fromKey, each === type ? from : undefined],
        [toKey, each === type ? to : undefined],
      ];
    })
  );
}

/** Keeps only the active pair (an old saved set may hold a loading and an unloading range: the loading one stays). */
export function withOneDateFilter<T extends Partial<ShipmentFilters>>(filters: T): T {
  const active = readDateFilter(filters);
  return active ? { ...filters, ...dateFilterPatch(active.type, active.from, active.to) } : filters;
}

/** Is a date (ISO, a time part is ignored) inside the filter's range? */
export function isInDateFilter(date: string | null | undefined, filter: DateFilter) {
  const day = date?.slice(0, 10);
  return !!day && (!filter.from || day >= filter.from) && (!filter.to || day <= filter.to);
}
