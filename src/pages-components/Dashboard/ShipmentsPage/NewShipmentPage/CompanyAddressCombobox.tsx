import { CountryFlag } from '@/components/shared/country-flag';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox';
import type { CompanyAddress } from '@/lib/api';

import { normalizeSearch as normalize } from '../../Partners/partners';

function matches(address: CompanyAddress, query: string) {
  const q = normalize(query);
  if (!q) return true;
  return (
    normalize(address.label ?? '').includes(q) ||
    normalize(address.streetName).includes(q) ||
    normalize(address.placeName).includes(q) ||
    normalize(address.postalCode).includes(q)
  );
}

function AddressSummary({ address }: { address: CompanyAddress }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate">
        {address.label ? (
          <>
            <span className="font-medium">{address.label}</span>
            <span className="text-muted-foreground"> · </span>
          </>
        ) : null}
        {address.streetName || '—'}
      </span>
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        {address.countryCode && <CountryFlag code={address.countryCode} size="xxs" />}
        {[[address.postalCode, address.placeName].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}
      </span>
    </span>
  );
}

/** Address picker for a client / transport contractor with more than one address (one address is picked silently). */
export function CompanyAddressCombobox({
  id,
  addresses,
  value,
  onChange,
  placeholder = 'Odaberi adresu',
  invalid,
  onBlur,
  disabled,
}: {
  id: string;
  addresses: CompanyAddress[];
  value: string;
  onChange(id: string): void;
  placeholder?: string;
  invalid?: boolean;
  onBlur?(): void;
  disabled?: boolean;
}) {
  const selected = addresses.find((address) => address.id === value) ?? null;
  return (
    <Combobox
      autoHighlight
      disabled={disabled}
      filter={(item: CompanyAddress, query: string) => matches(item, query)}
      isItemEqualToValue={(a: CompanyAddress, b: CompanyAddress) => a.id === b.id}
      itemToStringLabel={(item: CompanyAddress) =>
        [item.label, item.streetName, item.postalCode, item.placeName].filter(Boolean).join(' · ')
      }
      items={addresses}
      value={selected}
      onValueChange={(next) => onChange((next as CompanyAddress | null)?.id ?? '')}
    >
      <ComboboxInput
        aria-invalid={invalid || undefined}
        className="w-full"
        id={id}
        placeholder={placeholder}
        showClear={!!selected}
        onBlur={onBlur}
      />
      <ComboboxContent>
        <ComboboxEmpty>Nema rezultata.</ComboboxEmpty>
        <ComboboxList>
          {(item: CompanyAddress) => (
            <ComboboxItem key={item.id} value={item}>
              <AddressSummary address={item} />
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
