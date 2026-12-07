/**
 * Product analytics: PostHog, EU Cloud, the dashboard and the driver portal (`app` on every event),
 * identified users grouped by company (the driver portal reads it from /api/account), no session replay.
 * Off without NEXT_PUBLIC_POSTHOG_KEY (local, or any deploy without the key), so nothing here may be required for the
 * app to work: every call is a no-op until `syncAnalyticsUser` ran with a key.
 *
 * Privacy: never send what users typed or customer data (client names, addresses, phones, notes) — events carry kinds
 * and counts only, and autocapture masks element text and attributes. The privacy policy has to mention PostHog.
 */

import posthog from 'posthog-js';

import type { Tenant } from '@/lib/api/tenant.d';
import type { User } from '@/lib/api/user.d';

import { pageNameOf } from './pageNames';

const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;

let started = false;
/** Who the events belong to now: a dispatcher and a driver can take turns in one tab (/driver after the dashboard). */
let currentUserId: string | null = null;

/** Which part of the app the user is in; registered on every event as `app`. */
export type AnalyticsApp = 'dashboard' | 'driver';

/**
 * The driver portal's link (`/driver/{token}`) signs a driver in: keep the token out of every URL sent (page views,
 * clicks, referrers).
 */
const DRIVER_LINK = /\/driver\/[^/?#\s]+/g;

export function scrubDriverLink(properties: Record<string, unknown>) {
  for (const [key, value] of Object.entries(properties)) {
    if (typeof value === 'string' && value.includes('/driver/')) {
      properties[key] = value.replace(DRIVER_LINK, '/driver/[token]');
    }
  }
}

/**
 * Registered on every event: environment, app, and for the driver portal whether it runs as the installed app (as
 * DriverPage's isInstalledApp: standalone display, or iOS's navigator.standalone).
 */
function superProperties(app: AnalyticsApp) {
  if (app !== 'driver') return { env: process.env.PROJECT_ENV, app };
  const installedApp =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return { env: process.env.PROJECT_ENV, app, installed_app: installedApp };
}

/**
 * From the dashboard shell once the user and tenant loaded, and from the driver portal once the driver's account
 * loaded (its company comes with the account: drivers can't read /api/tenant). The first call starts PostHog already as this user (memory
 * persistence forgets the ID on every load, so bootstrap rather than identify) and sets the company in `loaded`, which
 * runs before the first pageview, so that pageview carries both. Later calls only refresh person and company
 * properties. Requests go through /cn-relay on our domain (next.config rewrites; ad blockers).
 *
 * The company events are grouped by: the dashboard's tenant, or the driver's from /api/account.
 */
type AnalyticsCompany = Pick<Tenant, 'id' | 'name'>;

export function syncAnalyticsUser(user: User, tenant: AnalyticsCompany | undefined, app: AnalyticsApp) {
  if (!KEY || typeof window === 'undefined') return;
  if (started) {
    if (user.id !== currentUserId) {
      // Someone else in this tab: start over as them (reset also drops the registered properties).
      posthog.reset();
      posthog.identify(user.id);
      currentUserId = user.id;
    }
    posthog.register(superProperties(app));
    tagUser(user, tenant);
    return;
  }
  started = true;
  currentUserId = user.id;
  posthog.init(KEY, {
    api_host: '/cn-relay',
    ui_host: 'https://eu.posthog.com',
    defaults: '2025-11-30',
    // Pages router: a pageview per client-side navigation.
    capture_pageview: 'history_change',
    person_profiles: 'identified_only',
    // Nothing stored in the browser (no cookie, no localStorage): the ID lives in memory for the page. Every user is
    // signed in and bootstrapped as themselves on each load, so events still land on the right person and company — and with
    // no device storage the EU cookie rule (consent) doesn't apply. Privacy policy 5.6 says so; keep them in sync.
    persistence: 'memory',
    disable_session_recording: true,
    // Clicks are recorded, but not the text or attributes on them (table rows hold client names and places).
    mask_all_text: true,
    mask_all_element_attributes: true,
    bootstrap: { distinctID: user.id, isIdentifiedID: true },
    // A readable page name on every event („Nalozi”, „Nalog”): where a page view, an action or a click happened, for
    // breakdowns in insights (pageNames.ts).
    before_send: (event) => {
      if (event) {
        // No location from the IP (2026-12-07): for drivers it would log where they were at every action, and the
        // privacy policy (5.3) doesn't list it. On every event, so nothing slips through before `loaded`.
        event.properties.$geoip_disable = true;
        scrubDriverLink(event.properties);
        const url = event.properties.$current_url;
        const name = pageNameOf(typeof url === 'string' ? url : window.location.href);
        if (name) event.properties.page_name = name;
      }
      return event;
    },
    loaded: () => {
      posthog.register(superProperties(app));
      tagUser(user, tenant);
    },
  });
}

/** Person properties of the signed-in user, and the company every event belongs to (group analytics). */
function tagUser(user: User, tenant: AnalyticsCompany | undefined) {
  posthog.setPersonProperties({ email: user.email, name: user.fullName, positions: user.positions });
  if (tenant) posthog.group('company', tenant.id, { name: tenant.name });
}

/** On logout: the next person on this browser starts anonymous. */
export function resetAnalytics() {
  if (!started) return;
  posthog.reset();
  currentUserId = null;
}

/** Every product event (code name → its properties; kinds and counts only). PostHog names: EVENT_NAMES. */
export interface AnalyticsEvents {
  'shipment created': { source: 'manual' | 'pdf' | 'copy'; type: 'own' | 'agency'; cargo_count: number };
  'shipment updated': { type: 'own' | 'agency' };
  'shipment deleted': Record<string, never>;
  'draft uploaded': { entry: 'header' | 'sidebar' | 'search' | 'dropzone'; file_count: number };
  'vehicle assigned': { entry: 'page' | 'quick' };
  'drivers notified': { entry: 'detail' | 'quick_look' | 'row_menu' | 'assign' | 'saved'; again: boolean };
  'stop confirmed': { entry: 'detail' | 'quick_look' | 'route'; undo: boolean };
  'past stops confirmed': { stop_count: number };
  'agency status set': { status: string };
  'invoice status changed': { status: string };
  'quick look opened': Record<string, never>;
  'search used': { result_type: string; query_length: number };
  'filters applied': { filter_names: string[] };
  'route reordered': { direction: 'earlier' | 'later' };
  'partner created': { kind: 'client' | 'contractor'; via_vies: boolean };
  'employee created': Record<string, never>;
  'vehicle created': { vehicle_type: string };
  // UI usage (2026-11-27): which parts of the redesign get used.
  'sort changed': { field: string; direction: 'asc' | 'desc' | 'default' };
  'column toggled': { column: string; visible: boolean };
  'nalog tab opened': { tab: 'pregled' | 'dokumenti' | 'napomene' };
  // row_icon / row_client / row_number: the open icon (row hover), the client name, the number in the „Nalog” column;
  // row_new_tab: ⌘ / Ctrl / middle click on the row; stop_menu: the menu on a stop card.
  'nalog opened': {
    entry:
      | 'quick_look'
      | 'row_menu'
      | 'new_tab'
      | 'stop_menu'
      | 'row_icon'
      | 'row_client'
      | 'row_number'
      | 'row_new_tab';
  };
  'nalog edit opened': { entry: 'quick_look' | 'row_menu' };
  'document added': { entry: 'nalog' | 'stop'; file_count: number };
  'note saved': { kind: 'internal' | 'external'; cleared: boolean };
  'notifications opened': Record<string, never>;
  'push toggled': { on: boolean; ok: boolean };
  'theme changed': { theme: string; entry: 'user_menu' | 'settings' };
  // Documents and drafts (2026-11-27).
  'pdf downloaded': { entry: 'detail' | 'row_menu'; document: 'own' | 'client' | 'contractor'; language: string };
  'notification emails saved': { count: number };
  'draft text opened': Record<string, never>;
  'draft document opened': Record<string, never>;
  'draft to nalog': Record<string, never>;
  'draft deleted': Record<string, never>;
  'draft refreshed': Record<string, never>;
  // Partners, fleet, employees (2026-11-27).
  'partner updated': { kind: 'client' | 'contractor' };
  'partner deleted': { kind: 'client' | 'contractor' };
  'vehicle updated': { vehicle_type: string };
  'vehicle deleted': Record<string, never>;
  'employee updated': Record<string, never>;
  'employee deactivated': Record<string, never>;
  'entity document added': { entity: 'vehicle' | 'employee'; file_count: number };
  // Analytics (2026-11-27).
  'analytics view changed': { view: string };
  'analytics filter changed': { filter: 'period' | 'granularity' | 'client' | 'driver' | 'vehicle'; value?: string };
  // Driver portal (2026-12-07). stop_kind: what the stop is (loading, unloading or both).
  'driver tab opened': { tab: 'stops' | 'shipments' };
  'driver stop opened': { stop_kind: DriverStopKind; next: boolean };
  'driver stop confirmed': { stop_kind: DriverStopKind; undo: boolean };
  'driver shipment opened': { entry: 'list' | 'notification' };
  'driver document added': { file_count: number; added_count: number; too_big_count: number };
  'driver document opened': Record<string, never>;
  'driver document deleted': Record<string, never>;
  'driver navigation opened': Record<string, never>;
  'driver dispatcher called': Record<string, never>;
  'driver push enabled': { permission: NotificationPermission };
  'driver install tapped': { entry: 'gate' | 'card' };
  'driver continued in browser': Record<string, never>;
}

export type DriverStopKind = 'loading' | 'unloading' | 'both';

/**
 * The name each event has in PostHog (2026-11-27: „Action: …” in Croatian, readable next to the page names); events
 * that exist on one table only name it („Nalozi · …”), and every event also carries `page_name`. The keys stay the
 * short code names used in track(). Renaming one splits its history in PostHog: past data keeps the old name.
 */
const EVENT_NAMES: Record<keyof AnalyticsEvents, string> = {
  'shipment created': 'Action: Nalog dodan',
  'shipment updated': 'Action: Nalog ažuriran',
  'shipment deleted': 'Action: Nalog obrisan',
  'draft uploaded': 'Action: Nalozi u pripremi · PDF učitan',
  'vehicle assigned': 'Action: Vozilo dodijeljeno',
  'drivers notified': 'Action: Vozač obaviješten',
  'stop confirmed': 'Action: Utovar / istovar potvrđen',
  'past stops confirmed': 'Action: Prošli utovari i istovari potvrđeni',
  'agency status set': 'Action: Status tereta promijenjen',
  'invoice status changed': 'Action: Status fakture promijenjen',
  'quick look opened': 'Action: Nalozi · Brzi pregled otvoren',
  'search used': 'Action: Pretraga korištena',
  'filters applied': 'Action: Nalozi · Filter primijenjen',
  'route reordered': 'Action: Redoslijed rute promijenjen',
  'partner created': 'Action: Klijent / podvozar dodan',
  'employee created': 'Action: Zaposlenik dodan',
  'vehicle created': 'Action: Vozilo dodano',
  'sort changed': 'Action: Nalozi · Sortiranje promijenjeno',
  'column toggled': 'Action: Nalozi · Stupac prikazan / skriven',
  'nalog tab opened': 'Action: Kartica naloga otvorena',
  'nalog opened': 'Action: Nalog otvoren',
  'nalog edit opened': 'Action: Uređivanje naloga otvoreno',
  'document added': 'Action: Dokument dodan',
  'note saved': 'Action: Napomena spremljena',
  'notifications opened': 'Action: Obavijesti otvorene',
  'push toggled': 'Action: Push obavijesti uključene / isključene',
  'theme changed': 'Action: Izgled promijenjen',
  'pdf downloaded': 'Action: PDF naloga preuzet',
  'notification emails saved': 'Action: Emailovi za obavijesti ažurirani',
  'draft text opened': 'Action: Nalozi u pripremi · Tekst otvoren',
  'draft document opened': 'Action: Nalozi u pripremi · Dokument otvoren',
  'draft to nalog': 'Action: Nalozi u pripremi · Kreiraj nalog',
  'draft deleted': 'Action: Nalozi u pripremi · Obrisan',
  'draft refreshed': 'Action: Nalozi u pripremi · Osvježeno',
  'partner updated': 'Action: Klijent / podvozar ažuriran',
  'partner deleted': 'Action: Klijent / podvozar obrisan',
  'vehicle updated': 'Action: Vozilo ažurirano',
  'vehicle deleted': 'Action: Vozilo obrisano',
  'employee updated': 'Action: Zaposlenik ažuriran',
  'employee deactivated': 'Action: Zaposlenik deaktiviran',
  'entity document added': 'Action: Dokument dodan (vozilo / zaposlenik)',
  'analytics view changed': 'Action: Analitika · Kartica promijenjena',
  'analytics filter changed': 'Action: Analitika · Filter promijenjen',
  'driver tab opened': 'Action: Vozač · Kartica otvorena',
  'driver stop opened': 'Action: Vozač · Utovar / istovar otvoren',
  'driver stop confirmed': 'Action: Vozač · Utovar / istovar potvrđen',
  'driver shipment opened': 'Action: Vozač · Nalog otvoren',
  'driver document added': 'Action: Vozač · Dokument dodan',
  'driver document opened': 'Action: Vozač · Dokument otvoren',
  'driver document deleted': 'Action: Vozač · Dokument obrisan',
  'driver navigation opened': 'Action: Vozač · Navigacija otvorena',
  'driver dispatcher called': 'Action: Vozač · Disponent nazvan',
  'driver push enabled': 'Action: Vozač · Obavijesti uključene',
  'driver install tapped': 'Action: Vozač · Instaliraj aplikaciju',
  'driver continued in browser': 'Action: Vozač · Nastavak u pregledniku',
};

export function track<E extends keyof AnalyticsEvents>(
  event: E,
  ...[properties]: AnalyticsEvents[E] extends Record<string, never> ? [] : [AnalyticsEvents[E]]
) {
  if (started) posthog.capture(EVENT_NAMES[event], properties);
}
