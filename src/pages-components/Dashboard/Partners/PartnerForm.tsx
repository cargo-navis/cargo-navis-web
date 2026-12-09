import * as React from 'react';

import { AsyncCombobox } from '@/components/shared/async-combobox';
import { CountryCombobox } from '@/components/shared/country-combobox';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '@/components/ui/input-group';
import type { CompanyFormInitialValues } from '@/components/vies';
import { track } from '@/lib/analytics';
import { type PostalCode, searchPostalCodes } from '@/lib/api';
import { useClients, useContractors } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { COMPANY_NAME_MAX_LENGTH } from '@/lib/utils/companies';
import { getCountryName, getEuropeCountryOptions } from '@/lib/utils/countries';
import { isValidEmail, normalizeEmail } from '@/lib/utils/notificationEmails';
import { plural } from '@/lib/utils/plural';
import { showErrorToast, showSuccessToast } from '@/lib/utils/toast';
import { Icon } from '@/ui';

import { type SavedPartner, useAddAddressesToPartner, useSavePartner } from './hooks';
import { fromClient, fromContractor, type Partner, PARTNER_WORDS, partnerHref, type PartnerKind } from './partners';
import { ViesLookup, type ViesResult } from './ViesLookup';

interface AddressRow {
  /** React key; keeps error state stable while reordering / adding rows. */
  rowKey: string;
  /** Existing address id (edit); undefined for a newly added row. */
  id?: string;
  label: string;
  streetName: string;
  countryCode: string;
  postalCode: PostalCode | null;
}

interface Values {
  name: string;
  taxId: string;
  terms: string;
  email: string;
  addresses: AddressRow[];
}

type SimpleKey = 'name' | 'taxId' | 'terms' | 'email';
type AddressFieldKey = 'streetName' | 'countryCode' | 'postalCode';
type ErrorKey = SimpleKey | `addresses.${number}.${AddressFieldKey}`;

const DEFAULT_COUNTRY = 'HR';

let addressKeySeed = 0;
const newAddressKey = () => `addr-${++addressKeySeed}`;

const emptyAddress = (): AddressRow => ({
  rowKey: newAddressKey(),
  label: '',
  streetName: '',
  countryCode: DEFAULT_COUNTRY,
  postalCode: null,
});

const fieldId = (kind: PartnerKind, key: string) => `${kind}-${key.replace(/\./g, '-')}`;

function fromPartner(partner: Partner): Values {
  const addresses = partner.addresses.length
    ? partner.addresses.map(
        (address): AddressRow => ({
          rowKey: newAddressKey(),
          id: address.id,
          label: address.label ?? '',
          streetName: address.streetName,
          countryCode: address.countryCode,
          postalCode: address.postalCode,
        })
      )
    : [emptyAddress()];
  return {
    name: partner.name,
    taxId: partner.taxId,
    terms: partner.termsOfPayment !== null ? String(partner.termsOfPayment) : '',
    email: partner.emails[0] ?? '',
    addresses,
  };
}

/** Whatever is known up front (VIES, a draft's suggested client); the rest stays empty. */
function applyInitial(values: Values, initial: CompanyFormInitialValues): Values {
  const first = values.addresses[0] ?? emptyAddress();
  const countryCode = initial.postalCode?.countryCode || initial.countryCode || first.countryCode;
  const nextFirst: AddressRow = {
    ...first,
    streetName: initial.addressName ?? first.streetName,
    countryCode,
    postalCode: initial.postalCode ?? (countryCode === first.countryCode ? first.postalCode : null),
  };
  return {
    ...values,
    name: initial.name ?? values.name,
    taxId: initial.taxId ?? values.taxId,
    addresses: [nextFirst, ...values.addresses.slice(1)],
  };
}

const EMPTY: Values = {
  name: '',
  taxId: '',
  terms: '',
  email: '',
  addresses: [emptyAddress()],
};

function validate(values: Values, kind: PartnerKind, withEmail: boolean): Partial<Record<ErrorKey, string>> {
  const terms = values.terms.trim();
  const errors: Partial<Record<ErrorKey, string>> = {
    name: !values.name.trim()
      ? 'Upiši naziv tvrtke.'
      : values.name.length > COMPANY_NAME_MAX_LENGTH
        ? `Najviše ${COMPANY_NAME_MAX_LENGTH} znakova.`
        : undefined,
    taxId: values.taxId.trim() ? undefined : 'Upiši porezni broj.',
    terms:
      terms && !/^\d+$/.test(terms)
        ? 'Upiši broj dana, npr. 30.'
        : kind === 'contractor' && !terms
          ? 'Upiši valutu plaćanja.'
          : undefined,
    email:
      withEmail && values.email.trim() && !isValidEmail(normalizeEmail(values.email))
        ? 'Upiši ispravnu email adresu.'
        : undefined,
  };
  values.addresses.forEach((address, index) => {
    if (!address.streetName.trim()) errors[`addresses.${index}.streetName`] = 'Upiši ulicu i broj.';
    if (!address.countryCode) errors[`addresses.${index}.countryCode`] = 'Odaberi državu.';
    if (!address.postalCode) errors[`addresses.${index}.postalCode`] = 'Odaberi poštanski broj.';
  });
  return errors;
}

/** Tax ids compare without spaces, dots and dashes; a Croatian OIB also matches with or without its „HR”. */
function taxIdKeys(value: string): string[] {
  const key = value.replace(/[\s.\-/]/g, '').toUpperCase();
  if (!key) return [];
  return key.startsWith('HR') ? [key, key.slice(2)] : [key, `HR${key}`];
}

function sameTaxId(a: string, b: string) {
  const keys = new Set(taxIdKeys(a));
  return taxIdKeys(b).some((key) => keys.has(key));
}

function fieldOrderOf(values: Values): ErrorKey[] {
  const base: ErrorKey[] = ['name', 'taxId', 'terms', 'email'];
  values.addresses.forEach((_, index) => {
    base.push(`addresses.${index}.streetName`, `addresses.${index}.countryCode`, `addresses.${index}.postalCode`);
  });
  return base;
}

/**
 * New / edit client or contractor (lab /partners `PartnerForm`, decision „sections, buttons at the end”): „Tvrtka”
 * („Naziv”, „Porezni broj” + „Valuta plaćanja”, „Email”) and „Adrese” (one or more cards: optional „Oznaka”, „Ulica”,
 * „Država” + „Poštanski broj i mjesto”; „+ Dodaj adresu” at the bottom).
 * New: „Popuni iz VIES-a” on top fills the form. Validation on blur and on submit; the primary button is always
 * enabled and jumps to the first problem (DECISIONS §2). Contractor: „Valuta plaćanja” is required.
 */
export function PartnerForm({
  kind,
  partner,
  initialValues,
  onSaved,
  onCancel,
  onDirtyChange,
  inDialog = false,
}: {
  kind: PartnerKind;
  /** Edit this partner; without it the form creates one. */
  partner?: Partner;
  /** Prefill for a new partner (e.g. a draft's suggested client). */
  initialValues?: CompanyFormInitialValues;
  /** `id` is '' when a create returned no body (then go to the list). */
  onSaved(saved: SavedPartner): void;
  onCancel(): void;
  /** Reports whether anything differs from the starting values (a dialog asks „Odbaciti promjene?” then). */
  onDirtyChange?(dirty: boolean): void;
  /** Inside a Dialog (new shipment › new client / contractor): the dialog's grey footer strip, kept in view. */
  inDialog?: boolean;
}) {
  const words = PARTNER_WORDS[kind];
  const isEdit = !!partner;
  const [initial] = React.useState<Values>(() =>
    partner ? fromPartner(partner) : initialValues ? applyInitial(EMPTY, initialValues) : EMPTY
  );
  const [values, setValues] = React.useState<Values>(initial);
  /** Filled from a VIES hit (analytics only). */
  const [fromVies, setFromVies] = React.useState(false);
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  React.useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  const [touched, setTouched] = React.useState<Partial<Record<ErrorKey, boolean>>>({});
  const [triedToSave, setTriedToSave] = React.useState(false);
  const { mutateAsync: savePartner, isPending: saving } = useSavePartner(kind, partner?.id);
  const { mutateAsync: addToExisting, isPending: merging } = useAddAddressesToPartner(kind);

  // New partner: the tax id last left (blur, VIES) is looked up among the partners of the same kind, so a duplicate
  // turns into „add these addresses to the existing one” before the backend would refuse it.
  const { data: clients } = useClients({ enabled: !isEdit && kind === 'client' });
  const { data: contractors } = useContractors({ enabled: !isEdit && kind === 'contractor' });
  const [checkedTaxId, setCheckedTaxId] = React.useState('');
  const existing = React.useMemo(() => {
    if (isEdit || !checkedTaxId.trim() || !sameTaxId(checkedTaxId, values.taxId)) return undefined;
    const partners = kind === 'client' ? (clients ?? []).map(fromClient) : (contractors ?? []).map(fromContractor);
    return partners.find((candidate) => candidate.taxId && sameTaxId(candidate.taxId, checkedTaxId));
  }, [isEdit, checkedTaxId, values.taxId, kind, clients, contractors]);

  // Client email = its first notification contact (new only; contacts are edited on the client page).
  const showEmail = kind === 'contractor' || !isEdit;
  const errors = validate(values, kind, showEmail);
  const errorCount = Object.values(errors).filter(Boolean).length;
  const show = (key: ErrorKey) => (touched[key] || triedToSave ? errors[key] : undefined);
  const touch = (key: ErrorKey) => () => setTouched((current) => ({ ...current, [key]: true }));
  const setSimple = <K extends SimpleKey>(key: K, value: Values[K]) =>
    setValues((current) => ({ ...current, [key]: value }));
  const id = (key: string) => fieldId(kind, key);
  const invalid = (key: ErrorKey) => (show(key) ? true : undefined);

  function updateAddress(index: number, patch: Partial<AddressRow>) {
    setValues((current) => ({
      ...current,
      addresses: current.addresses.map((address, i) => (i === index ? { ...address, ...patch } : address)),
    }));
  }

  function addAddress() {
    setValues((current) => ({ ...current, addresses: [...current.addresses, emptyAddress()] }));
  }

  function removeAddress(index: number) {
    setValues((current) => {
      if (current.addresses.length <= 1) return current;
      return { ...current, addresses: current.addresses.filter((_, i) => i !== index) };
    });
    setTouched((current) => {
      const next = { ...current };
      for (const key of Object.keys(next)) {
        if (key.startsWith(`addresses.${index}.`)) delete next[key as ErrorKey];
      }
      return next;
    });
  }

  function handleVies(result: ViesResult) {
    if (result.kind !== 'miss') setFromVies(true);
    if (result.kind === 'miss') {
      // Keep what the user typed; only fill an empty tax id.
      setValues((current) => (current.taxId ? current : { ...current, taxId: result.values.taxId ?? '' }));
      return;
    }
    setValues((current) => applyInitial(current, result.values));
    if (result.values.taxId) setCheckedTaxId(result.values.taxId);
  }

  async function handleAddToExisting() {
    if (!existing) return;
    const firstAddressError = fieldOrderOf(values).find((key) => key.startsWith('addresses.') && errors[key]);
    if (firstAddressError) {
      setTriedToSave(true);
      document.getElementById(id(firstAddressError))?.focus();
      return;
    }
    try {
      const saved = await addToExisting({
        partner: existing,
        added: values.addresses.map((address) => ({
          label: address.label.trim() || null,
          streetName: address.streetName.trim(),
          postalCodeId: address.postalCode!.id,
        })),
      });
      track('partner updated', { kind });
      const count = values.addresses.length;
      showSuccessToast({
        title: `${count === 1 ? 'Adresa dodana' : `${count} ${plural(count, ['adresa dodana', 'adrese dodane', 'adresa dodano'])}`}: ${existing.name}`,
      });
      onSaved(saved);
    } catch {
      showErrorToast({ title: 'Adrese nisu dodane', description: 'Pokušaj ponovno.' });
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (errorCount > 0) {
      setTriedToSave(true);
      const first = fieldOrderOf(values).find((key) => errors[key]);
      if (first) document.getElementById(id(first))?.focus();
      return;
    }
    try {
      const saved = await savePartner({
        name: values.name.trim(),
        taxId: values.taxId.trim(),
        termsOfPayment: values.terms.trim() ? Number(values.terms.trim()) : null,
        addresses: values.addresses.map((address) => ({
          ...(address.id ? { id: address.id } : {}),
          label: address.label.trim() || null,
          streetName: address.streetName.trim(),
          postalCodeId: address.postalCode!.id,
        })),
        email: showEmail ? normalizeEmail(values.email) : '',
      });
      if (isEdit) track('partner updated', { kind });
      else track('partner created', { kind, via_vies: fromVies });
      showSuccessToast({ title: `${words.one} ${saved.name} ${isEdit ? 'ažuriran' : 'dodan'}` });
      onSaved(saved);
    } catch (error) {
      if (isTaxIdConflict(error)) {
        showErrorToast({
          title: taxIdConflictMessage(error) ?? `Porezni broj se već koristi na drugom ${words.accusative}.`,
          description: 'Dodaj adresu toj tvrtki umjesto novog unosa.',
        });
        return;
      }
      showErrorToast({ title: `Dogodila se greška s unosom ${words.accusative}`, description: 'Pokušaj ponovno.' });
    }
  }

  const optional = <span className="font-normal text-muted-foreground">(neobavezno)</span>;
  // One address looks like the form always did; cards with „Oznaka” and remove buttons appear from the second one on.
  const singleAddress = values.addresses.length === 1;

  function addressFields(address: AddressRow, index: number) {
    const streetKey: ErrorKey = `addresses.${index}.streetName`;
    const countryKey: ErrorKey = `addresses.${index}.countryCode`;
    const postalKey: ErrorKey = `addresses.${index}.postalCode`;
    return (
      <>
        <Field data-invalid={invalid(streetKey)}>
          <FieldLabel htmlFor={id(streetKey)}>Ulica i broj</FieldLabel>
          <Input
            aria-invalid={invalid(streetKey)}
            id={id(streetKey)}
            value={address.streetName}
            onBlur={touch(streetKey)}
            onChange={(event) => updateAddress(index, { streetName: event.target.value })}
          />
          {show(streetKey) && <FieldError>{show(streetKey)}</FieldError>}
        </Field>
        <div className="grid items-start gap-4 sm:grid-cols-[1fr_2fr]">
          <Field data-invalid={invalid(countryKey)}>
            <FieldLabel htmlFor={id(countryKey)}>Država</FieldLabel>
            <CountryCombobox
              countries={getEuropeCountryOptions()}
              id={id(countryKey)}
              invalid={!!show(countryKey)}
              value={
                address.countryCode ? { code: address.countryCode, name: getCountryName(address.countryCode) } : null
              }
              onBlur={touch(countryKey)}
              onValueChange={(country) => {
                const code = country?.code ?? '';
                // A postal code belongs to one country.
                updateAddress(index, {
                  countryCode: code,
                  postalCode: code === address.countryCode ? address.postalCode : null,
                });
              }}
            />
            {show(countryKey) && <FieldError>{show(countryKey)}</FieldError>}
          </Field>
          <Field data-invalid={invalid(postalKey)}>
            <FieldLabel htmlFor={id(postalKey)}>Poštanski broj i mjesto</FieldLabel>
            <AsyncCombobox<PostalCode>
              disabled={!address.countryCode}
              getKey={(item) => item.id}
              getLabel={(item) => [item.postalCode, item.placeName].filter(Boolean).join(' ')}
              id={id(postalKey)}
              invalid={!!show(postalKey)}
              minChars={1}
              noResults={(query) => `Nema poštanskog broja „${query}”.`}
              placeholder="Traži poštanski broj"
              renderItem={(item) => (
                <span className="flex min-w-0 gap-2">
                  <span className="tabular-nums">{item.postalCode}</span>
                  <span className="truncate text-muted-foreground">{item.placeName}</span>
                </span>
              )}
              search={(query) => searchPostalCodes(query, address.countryCode)}
              value={address.postalCode}
              onBlur={touch(postalKey)}
              onValueChange={(item) => updateAddress(index, { postalCode: item })}
            />
            {show(postalKey) ? (
              <FieldError>{show(postalKey)}</FieldError>
            ) : (
              <FieldDescription>Iz popisa poštanskih brojeva odabrane države.</FieldDescription>
            )}
          </Field>
        </div>
      </>
    );
  }

  const footerContent = (
    <>
      <span className={cn('text-sm', triedToSave && errorCount > 0 ? 'text-destructive' : 'sr-only')}>
        {triedToSave && errorCount > 0
          ? `${errorCount} ${plural(errorCount, ['polje treba', 'polja trebaju', 'polja treba'])} ispraviti`
          : ''}
      </span>
      <div className="ml-auto flex gap-2">
        <Button disabled={saving} type="button" variant="ghost" onClick={onCancel}>
          Odustani
        </Button>
        <Button loading={saving} type="submit">
          {isEdit ? 'Spremi promjene' : words.add}
        </Button>
      </div>
    </>
  );

  return (
    // Page: capped at 2xl. Dialog: the dialog sets the width, so the footer strip reaches both edges.
    <div className={cn('flex w-full flex-col gap-6', !inDialog && 'max-w-2xl')}>
      {!isEdit && <ViesLookup onResult={handleVies} />}
      <form className="flex flex-col gap-6" noValidate onSubmit={(event) => void handleSubmit(event)}>
        <FieldSet>
          <FieldLegend className="font-heading font-bold tracking-tight">Tvrtka</FieldLegend>
          <FieldGroup className="gap-4">
            <Field data-invalid={invalid('name')}>
              <FieldLabel htmlFor={id('name')}>Naziv tvrtke</FieldLabel>
              <Input
                aria-invalid={invalid('name')}
                id={id('name')}
                value={values.name}
                onBlur={touch('name')}
                onChange={(event) => setSimple('name', event.target.value)}
              />
              {show('name') && <FieldError>{show('name')}</FieldError>}
            </Field>
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <Field data-invalid={invalid('taxId')}>
                <FieldLabel htmlFor={id('taxId')}>Porezni broj</FieldLabel>
                <Input
                  aria-invalid={invalid('taxId')}
                  id={id('taxId')}
                  value={values.taxId}
                  onBlur={() => {
                    touch('taxId')();
                    setCheckedTaxId(values.taxId);
                  }}
                  onChange={(event) => setSimple('taxId', event.target.value)}
                />
                {show('taxId') && <FieldError>{show('taxId')}</FieldError>}
              </Field>
              <Field data-invalid={invalid('terms')}>
                <FieldLabel htmlFor={id('terms')}>Valuta plaćanja {kind === 'client' && optional}</FieldLabel>
                <InputGroup>
                  <InputGroupInput
                    aria-invalid={invalid('terms')}
                    className="tabular-nums"
                    id={id('terms')}
                    inputMode="numeric"
                    placeholder="30"
                    value={values.terms}
                    onBlur={touch('terms')}
                    onChange={(event) => setSimple('terms', event.target.value)}
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupText>dana</InputGroupText>
                  </InputGroupAddon>
                </InputGroup>
                {show('terms') ? (
                  <FieldError>{show('terms')}</FieldError>
                ) : (
                  kind === 'contractor' && <FieldDescription>0 = plaćanje odmah</FieldDescription>
                )}
              </Field>
            </div>
            {existing && (
              <Alert variant="warning">
                <AlertTitle>{`${words.one} s ovim poreznim brojem već postoji`}</AlertTitle>
                <AlertDescription>
                  {`${existing.name} već ima porezni broj ${existing.taxId}. Umjesto nove tvrtke dodaj ${
                    values.addresses.length === 1 ? 'ovu adresu' : 'ove adrese'
                  } toj tvrtki.`}
                </AlertDescription>
                <AlertAction>
                  <Button loading={merging} size="sm" type="button" onClick={() => void handleAddToExisting()}>
                    Dodaj na {existing.name}
                  </Button>
                  <a
                    className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                    href={partnerHref(kind, existing.id)}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Otvori {words.accusative}
                  </a>
                </AlertAction>
              </Alert>
            )}
            {showEmail && (
              <Field data-invalid={invalid('email')}>
                <FieldLabel htmlFor={id('email')}>
                  {kind === 'client' ? 'Email za obavijesti' : 'Email za račune'} {optional}
                </FieldLabel>
                <Input
                  aria-invalid={invalid('email')}
                  id={id('email')}
                  type="email"
                  value={values.email}
                  onBlur={touch('email')}
                  onChange={(event) => setSimple('email', event.target.value)}
                />
                {show('email') ? (
                  <FieldError>{show('email')}</FieldError>
                ) : (
                  kind === 'client' && (
                    <FieldDescription>
                      Prvi kontakt za obavijesti o utovaru i istovaru. Ostale dodaješ na stranici klijenta.
                    </FieldDescription>
                  )
                )}
              </Field>
            )}
          </FieldGroup>
        </FieldSet>
        <FieldSet>
          <FieldLegend className="font-heading font-bold tracking-tight">
            {singleAddress ? 'Adresa sjedišta' : 'Adrese'}
          </FieldLegend>
          <FieldGroup className="gap-4">
            {singleAddress
              ? addressFields(values.addresses[0], 0)
              : values.addresses.map((address, index) => (
                  <div className="flex flex-col gap-4 rounded-lg border bg-card p-4" key={address.rowKey}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                        Adresa {index + 1}
                      </span>
                      <Button
                        aria-label={`Makni adresu ${index + 1}`}
                        size="icon-sm"
                        type="button"
                        variant="ghost"
                        onClick={() => removeAddress(index)}
                      >
                        <Icon icon="IconX" size="s" />
                      </Button>
                    </div>
                    <Field>
                      <FieldLabel htmlFor={id(`addresses.${index}.label`)}>Oznaka {optional}</FieldLabel>
                      <Input
                        id={id(`addresses.${index}.label`)}
                        placeholder="npr. „Sjedište”, „Skladište Jankomir”"
                        value={address.label}
                        onChange={(event) => updateAddress(index, { label: event.target.value })}
                      />
                    </Field>
                    {addressFields(address, index)}
                  </div>
                ))}
            <Button
              className="self-start"
              size="sm"
              type="button"
              variant={singleAddress ? 'link' : 'outline'}
              onClick={addAddress}
            >
              <Icon data-icon="inline-start" icon="IconPlus" size="s" /> Dodaj adresu
            </Button>
          </FieldGroup>
        </FieldSet>
        {inDialog ? (
          // The dialog's footer strip, edge to edge, stuck to the bottom of the scrolling dialog (-bottom-6 = over its
          // 24px padding; opaque so the fields don't show through).
          <DialogFooter className="sticky -bottom-6 z-10 items-center bg-[color-mix(in_oklab,var(--muted)_50%,var(--popover))] sm:justify-between">
            {footerContent}
          </DialogFooter>
        ) : (
          // Sticky bottom bar (DECISIONS §2 page-level forms): summary left, „Odustani” + primary right.
          <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t bg-background py-3">
            {footerContent}
          </div>
        )}
      </form>
    </div>
  );
}

function isTaxIdConflict(error: unknown): boolean {
  return (error as { response?: { status?: number } })?.response?.status === 409;
}

function taxIdConflictMessage(error: unknown): string | undefined {
  const data = (error as { response?: { data?: { message?: string } } })?.response?.data;
  return data?.message?.trim() || undefined;
}
