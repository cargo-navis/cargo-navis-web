import { useDebouncedValue } from '@mantine/hooks';
import { keepPreviousData } from '@tanstack/react-query';
import { useMemo, useRef } from 'react';

import type { Shipment } from '@/lib/api';
import type { VehicleStop } from '@/lib/api/vehicleStops';
import { useClients, useShipments } from '@/lib/hooks';

import { buildAddressKey, formatAddressLabel, parseAddressKey } from './addressHelpers';
import { type FormCargo, type FormPostalCode, toFormCargo } from './formValues';

/** Up to this many active shipments the whole list loads at once and filters as you type (as before). */
export const FULL_LIST_LIMIT = 100;
/** Above FULL_LIST_LIMIT, typing this many characters searches the server instead. */
export const MIN_SEARCH_CHARS = 2;
/** Shipments per server search. */
export const SEARCH_LIMIT = 20;
const SEARCH_DEBOUNCE_MS = 300;

export interface AddressOption {
  value: string;
  label: string;
  /** „2041/2026 · Podravka d.d.”. */
  helper?: string;
}

export interface PickedAddress {
  streetName: string;
  countryCode: string;
  postalCode: FormPostalCode;
  loading: FormCargo[];
  unloading: FormCargo[];
}

/**
 * Addresses to pick from (today's AddressSearchSelect): the loading / unloading addresses of the active shipments, plus
 * the stop's own address when editing. Picking one fills the address and the cargo that loads / unloads there.
 *
 * A tenant with up to FULL_LIST_LIMIT active shipments gets all of them at once, filtered in the browser, so the
 * dropdown is full before typing. Above that (a few tenants with years of never-closed shipments) the dropdown starts
 * with the FULL_LIST_LIMIT newest ones and `query` (MIN_SEARCH_CHARS+) searches the server (`?q=`), SEARCH_LIMIT at a
 * time — instead of downloading every active shipment with its cargo.
 */
export function useAddressOptions(stop: VehicleStop | undefined, query: string) {
  const first = useShipments({ params: { isActive: true, size: FULL_LIST_LIMIT } });
  const partial = (first.data?.totalElements ?? 0) > FULL_LIST_LIMIT;

  const [debouncedQuery] = useDebouncedValue(query.trim(), SEARCH_DEBOUNCE_MS);
  const searching = partial && debouncedQuery.length >= MIN_SEARCH_CHARS;
  const search = useShipments({
    params: { isActive: true, q: debouncedQuery, size: SEARCH_LIMIT },
    enabled: searching,
    placeholderData: keepPreviousData,
  });
  const { data: clients = [] } = useClients();

  const shipments = useMemo(
    () => (searching ? (search.data?.data ?? []) : (first.data?.data ?? [])),
    [searching, search.data, first.data]
  );

  // Every shipment / option seen so far: the picked address keeps its label and cargo after the search moves on.
  const seenShipments = useRef(new Map<string, Shipment>());
  const seenOptions = useRef(new Map<string, AddressOption>());

  const options = useMemo<AddressOption[]>(() => {
    const clientsById = new Map(clients.map((client) => [client.id, client.name]));
    const result = new Map<string, AddressOption>();
    shipments.forEach((shipment) => {
      seenShipments.current.set(shipment.id, shipment);
      const clientName = shipment.clientId ? clientsById.get(shipment.clientId) : undefined;
      const helper = [shipment.orderNumber, clientName].filter(Boolean).join(' · ');
      shipment.cargo.forEach((cargo) => {
        [cargo.loadingAddress, cargo.unloadingAddress].forEach((address) => {
          if (!address) return;
          const key = buildAddressKey(shipment.id, address.postalCodeId);
          if (!result.has(key)) result.set(key, { value: key, label: formatAddressLabel(address), helper });
        });
      });
    });
    if (stop?.address) {
      const key = buildAddressKey(stop.id, stop.address.postalCodeId);
      if (!result.has(key)) result.set(key, { value: key, label: formatAddressLabel(stop.address) });
    }
    result.forEach((option, key) => seenOptions.current.set(key, option));
    return Array.from(result.values());
  }, [shipments, clients, stop]);

  /** The option behind a key, also one no longer in `options` (picked before the search changed). */
  function findOption(key: string | null): AddressOption | null {
    return key ? (seenOptions.current.get(key) ?? null) : null;
  }

  /** The address and cargo behind an option; null for the stop's own address (nothing to fill). */
  function resolve(key: string): PickedAddress | null {
    const { shipmentId, addressId } = parseAddressKey(key);
    const shipment = seenShipments.current.get(shipmentId);
    if (!shipment) return null;
    const cargo = shipment.cargo.find(
      (item) => item.loadingAddress?.postalCodeId === addressId || item.unloadingAddress?.postalCodeId === addressId
    );
    const address = cargo?.loadingAddress?.postalCodeId === addressId ? cargo.loadingAddress : cargo?.unloadingAddress;
    if (!address) return null;
    const ref = { id: shipment.id, orderNumber: shipment.orderNumber, clientId: shipment.clientId ?? null };
    return {
      streetName: address.streetName ?? '',
      countryCode: address.countryCode ?? '',
      postalCode: {
        id: address.postalCodeId,
        postalCode: address.postalCode,
        placeName: address.placeName,
        countryCode: address.countryCode,
      },
      loading: shipment.cargo
        .filter((item) => item.loadingAddress?.postalCodeId === addressId)
        .map((item) => toFormCargo(item, ref)),
      unloading: shipment.cargo
        .filter((item) => item.unloadingAddress?.postalCodeId === addressId)
        .map((item) => toFormCargo(item, ref)),
    };
  }

  return {
    options,
    findOption,
    resolve,
    /** More active shipments than FULL_LIST_LIMIT: the list is the newest ones until the user types. */
    partial,
    /** The server results are filtered already (by fields the label doesn't show, e.g. the contractor). */
    serverFiltered: searching,
    /** Typed MIN_SEARCH_CHARS+ and the results for it aren't in yet. */
    isSearching:
      partial && query.trim().length >= MIN_SEARCH_CHARS && (query.trim() !== debouncedQuery || search.isFetching),
  };
}
