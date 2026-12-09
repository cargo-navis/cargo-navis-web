import { describe, expect, it } from 'vitest';

import type { Client, CompanyAddress, Contractor } from '@/lib/api';
import { plural } from '@/lib/utils/plural';

import {
  fromClient,
  fromContractor,
  normalizeSearch,
  type Partner,
  PARTNER_WORDS,
  partnerEditHref,
  partnerHref,
  partnerNewOrderHref,
  partnerSearchText,
  toClientPartners,
  toContractorPartners,
} from './partners';

const legacyAddress = (patch: Partial<Client['address']> = {}): Client['address'] => ({
  streetName: 'Ulica grada Vukovara 1',
  postalCodeId: 'pc-10000',
  postalCode: '10000',
  placeName: 'Zagreb',
  countryCode: 'HR',
  ...patch,
});

const companyAddress = (patch: Partial<CompanyAddress> = {}): CompanyAddress => ({
  id: 'addr-1',
  label: null,
  streetName: 'Ulica grada Vukovara 1',
  postalCodeId: 'pc-10000',
  postalCode: '10000',
  placeName: 'Zagreb',
  countryCode: 'HR',
  ...patch,
});

const client = (patch: Partial<Client> = {}): Client => ({
  id: 'c1',
  name: 'Kraš d.d.',
  address: legacyAddress(),
  addresses: [companyAddress()],
  suggestedAddressId: 'addr-1',
  taxId: 'HR12345678901',
  termsOfPayment: '30',
  notificationEmails: [
    { email: 'nabava@kras.hr', alwaysNotify: true },
    { email: 'racuni@kras.hr', alwaysNotify: false },
  ],
  ...patch,
});

const contractor = (patch: Partial<Contractor> = {}): Contractor => ({
  id: 'k1',
  name: 'Đuro Prijevozi d.o.o.',
  address: legacyAddress({ postalCodeId: 'pc-31400', postalCode: '31400', placeName: 'Đakovo' }),
  addresses: [companyAddress({ id: 'addr-k1', postalCodeId: 'pc-31400', postalCode: '31400', placeName: 'Đakovo' })],
  suggestedAddressId: 'addr-k1',
  taxId: '98765432109',
  termsOfPayment: '15',
  email: 'dispo@duro.hr',
  ...patch,
});

const partner = (patch: Partial<Partner> = {}): Partner => ({
  ...fromClient(client()),
  ...patch,
});

const matches = (value: Partner, query: string) => partnerSearchText(value).includes(normalizeSearch(query));

describe('fromClient', () => {
  it('maps a client to a partner with its addresses', () => {
    expect(fromClient(client())).toEqual({
      id: 'c1',
      name: 'Kraš d.d.',
      taxId: 'HR12345678901',
      termsOfPayment: 30,
      addresses: [
        {
          id: 'addr-1',
          label: null,
          streetName: 'Ulica grada Vukovara 1',
          postalCode: { id: 'pc-10000', postalCode: '10000', placeName: 'Zagreb', countryCode: 'HR' },
          countryCode: 'HR',
        },
      ],
      suggestedAddressId: 'addr-1',
      emails: ['nabava@kras.hr', 'racuni@kras.hr'],
    });
  });

  it.each([
    ['30', 30],
    [45, 45],
    ['0', null],
    [0, null],
    ['', null],
    [null, null],
    [undefined, null],
    ['-5', null],
    ['nikad', null],
  ])('terms %j → %j', (termsOfPayment, terms) => {
    expect(fromClient(client({ termsOfPayment: termsOfPayment as string })).termsOfPayment).toBe(terms);
  });

  it('carries multiple addresses in order', () => {
    const result = fromClient(
      client({
        addresses: [
          companyAddress({ id: 'addr-1', label: 'Sjedište' }),
          companyAddress({ id: 'addr-2', label: 'Skladište', streetName: 'Jankomir 2', postalCodeId: 'pc-10000' }),
        ],
        suggestedAddressId: 'addr-2',
      })
    );
    expect(result.addresses.map((address) => address.id)).toEqual(['addr-1', 'addr-2']);
    expect(result.suggestedAddressId).toBe('addr-2');
  });

  it('turns a numeric id into a string', () => {
    expect(fromClient(client({ id: 42 as never })).id).toBe('42');
  });
});

describe('fromContractor', () => {
  it('maps a contractor to a partner with its one email', () => {
    expect(fromContractor(contractor())).toMatchObject({
      id: 'k1',
      name: 'Đuro Prijevozi d.o.o.',
      termsOfPayment: 15,
      addresses: [{ postalCode: { postalCode: '31400', placeName: 'Đakovo' } }],
      emails: ['dispo@duro.hr'],
    });
  });

  it.each([
    ['15', 15],
    ['0', 0],
    [0, 0],
    ['', null],
    [null, null],
    ['-1', null],
  ])('terms %j → %j (0 = „Odmah”)', (termsOfPayment, terms) => {
    expect(fromContractor(contractor({ termsOfPayment: termsOfPayment as string })).termsOfPayment).toBe(terms);
  });

  it('has no emails without an email', () => {
    expect(fromContractor(contractor({ email: undefined })).emails).toEqual([]);
    expect(fromContractor(contractor({ email: '' })).emails).toEqual([]);
  });

  it('maps lists', () => {
    expect(toContractorPartners([contractor(), contractor({ id: 'k2' })]).map((item) => item.id)).toEqual(['k1', 'k2']);
    expect(toClientPartners([])).toEqual([]);
  });
});

describe('normalizeSearch', () => {
  it.each([
    ['Čakovec', 'cakovec'],
    ['ŠIBENIK', 'sibenik'],
    ['Žminj', 'zminj'],
    ['ćevapi', 'cevapi'],
    ['Đakovo', 'dakovo'],
    ['đuro', 'duro'],
    ['München', 'munchen'],
    ['  Kraš d.d.  ', 'kras d.d.'],
    ['', ''],
  ])('%j → %j', (value, normalized) => expect(normalizeSearch(value)).toBe(normalized));

  it('treats composed and decomposed letters alike', () => {
    expect(normalizeSearch('Kraš')).toBe(normalizeSearch('Kraš'));
  });
});

describe('partner search', () => {
  it('joins name, tax id, address bits and emails', () => {
    expect(partnerSearchText(partner())).toBe(
      'kras d.d. hr12345678901 ulica grada vukovara 1 zagreb 10000 nabava@kras.hr racuni@kras.hr'
    );
  });

  it('skips what is missing', () => {
    expect(partnerSearchText(partner({ addresses: [], taxId: '', emails: [] }))).toBe('kras d.d.');
  });

  it.each([
    ['name without diacritics', 'kras'],
    ['name in capitals', 'KRAŠ'],
    ['place', 'zagreb'],
    ['postal code', '10000'],
    ['tax id', '12345678901'],
    ['street', 'vukovara'],
    ['second contact', 'racuni@'],
    ['part of a word', 'agr'],
  ])('finds a client by %s', (_, query) => expect(matches(partner(), query)).toBe(true));

  it('finds a partner by any of its addresses', () => {
    const value = partner({
      addresses: [
        {
          id: 'addr-1',
          label: 'Sjedište',
          streetName: 'Ilica 1',
          postalCode: { id: 'pc-10000', postalCode: '10000', placeName: 'Zagreb', countryCode: 'HR' },
          countryCode: 'HR',
        },
        {
          id: 'addr-2',
          label: null,
          streetName: 'Riva 7',
          postalCode: { id: 'pc-21000', postalCode: '21000', placeName: 'Split', countryCode: 'HR' },
          countryCode: 'HR',
        },
      ],
    });
    expect(matches(value, 'split')).toBe(true);
    expect(matches(value, 'riva')).toBe(true);
    expect(matches(value, 'sjedi')).toBe(true);
  });

  it('finds a contractor by its place with đ typed as d', () => {
    const value = fromContractor(contractor());
    expect(matches(value, 'dakovo')).toBe(true);
    expect(matches(value, 'Đakovo')).toBe(true);
    expect(matches(value, 'dispo@duro')).toBe(true);
  });

  it.each([
    ['another place', 'split'],
    ['the country', 'hrvatska'],
  ])('does not find a client by %s', (_, query) => expect(matches(partner(), query)).toBe(false));
});

describe('PARTNER_WORDS', () => {
  it.each([
    ['client', 1, 'klijent'],
    ['client', 3, 'klijenta'],
    ['client', 5, 'klijenata'],
    ['client', 21, 'klijent'],
    ['contractor', 1, 'podvozar'],
    ['contractor', 2, 'podvozara'],
    ['contractor', 11, 'podvozara'],
  ] as const)('%s × %i → %s', (kind, count, word) => {
    expect(plural(count, PARTNER_WORDS[kind].count)).toBe(word);
  });

  it('names each kind', () => {
    expect(PARTNER_WORDS.client).toMatchObject({
      one: 'Klijent',
      many: 'Klijenti',
      accusative: 'klijenta',
      add: 'Dodaj klijenta',
      search: 'Pretraži klijente…',
      emptyTitle: 'Još nema klijenata',
    });
    expect(PARTNER_WORDS.contractor).toMatchObject({
      one: 'Podvozar',
      many: 'Podvozari',
      accusative: 'podvozara',
      add: 'Dodaj podvozara',
      search: 'Pretraži podvozare…',
      newOrder: 'Novi agencijski nalog',
      emptyTitle: 'Još nema podvozara',
    });
  });
});

describe('partner links', () => {
  it.each([
    ['client', '/dashboard/clients/c1', '/dashboard/clients/c1/edit'],
    ['contractor', '/dashboard/contractors/c1', '/dashboard/contractors/c1/edit'],
  ] as const)('%s detail and edit', (kind, href, editHref) => {
    expect(partnerHref(kind, 'c1')).toBe(href);
    expect(partnerEditHref(kind, 'c1')).toBe(editHref);
  });

  it('opens a new shipment with the partner filled in', () => {
    expect(partnerNewOrderHref('client', 'c1')).toBe('/dashboard/shipments/new?clientId=c1');
    expect(partnerNewOrderHref('contractor', 'a b&c')).toBe('/dashboard/shipments/new?contractorId=a%20b%26c');
  });
});
