/**
 * What a vehicle looks like against the shipment being assigned (lab /assign `fitOf`, `timelineOf`): where it will be
 * on the loading day, what it already has on the new stops' days, and its route with the new stops slotted in by date.
 * Vehicle stops come from getVehicleStopsPlan: the window this file used to pick from every unfinished stop + the last
 * 5 finished ones per vehicle (2 before the new days, every one on them, 1 after; without new dates the last finished
 * + the next 3 unfinished), picked by the API the same way, with counts of the rest and `where` (where it will be).
 */

import dayjs from 'dayjs';

import type { StopKind } from '@/components/shared/stop-kind';
import type { VehicleStop } from '@/lib/api/vehicleStops';
import { isStopCompleted } from '@/lib/utils/vehicleStops';

/** One stop of the shipment on this page: an address with its date (prefilled, editable). */
export interface NewStop {
  key: string;
  kinds: StopKind[];
  /** 'YYYY-MM-DD' or null when not picked yet. */
  date: string | null;
}

/** Stops shown before the first and after the last new day; the plan call asks for as many (`plan?before=&after=`). */
export const WINDOW_BEFORE = 2;
export const WINDOW_AFTER = 1;
/** Without new dates: the last finished stops and the next unfinished ones shown (same call, other numbers). */
export const NO_DATES_BEFORE = 1;
export const NO_DATES_AFTER = 3;

export const dayOf = (date: string | null | undefined) => (date ? dayjs(date).format('YYYY-MM-DD') : null);

/** The new stops' days, sorted ('YYYY-MM-DD'), and the first loading day (undefined while undated). */
export function newDaysOf(newStops: NewStop[]) {
  const days = newStops
    .map((stop) => stop.date)
    .filter((date): date is string => !!date)
    .sort();
  const loadDay = newStops
    .filter((stop) => stop.kinds.includes('loading') && stop.date)
    .map((stop) => stop.date!)
    .sort()[0];
  return { days, first: days[0], last: days.at(-1), loadDay };
}

/** A stop that carries cargo of this shipment. */
export const isStopOfShipment = (stop: VehicleStop, shipmentId: string) =>
  [...stop.loadingCargos, ...stop.unloadingCargos].some((cargo) => cargo.shipment?.id === shipmentId);

/** Loading and / or unloading at this stop (a stop can be both). */
export function stopKinds(stop: Pick<VehicleStop, 'loadingCargos' | 'unloadingCargos'>): StopKind[] {
  const kinds: StopKind[] = [];
  if (stop.loadingCargos?.length) kinds.push('loading');
  if (stop.unloadingCargos?.length) kinds.push('unloading');
  return kinds.length ? kinds : ['unloading'];
}

/** The vehicle's stops oldest → newest by date (undated last), keeping the API's order within a day. */
export function chronological(stops: VehicleStop[]): VehicleStop[] {
  return [...stops].reverse().sort((a, b) => {
    const dayA = dayOf(a.date);
    const dayB = dayOf(b.date);
    if (!dayA && !dayB) return 0;
    if (!dayA) return 1;
    if (!dayB) return -1;
    return dayA.localeCompare(dayB);
  });
}

/** The loading day (else today) and the vehicle's unfinished stops on the new stops' days. Where it will be: the API. */
export function fitOf(stops: VehicleStop[], newStops: NewStop[], today: string) {
  const { days, loadDay } = newDaysOf(newStops);
  const newDays = new Set<string | null>(days);
  const conflicts = chronological(stops).filter(
    (stop) => !isStopCompleted(stop) && dayOf(stop.date) && newDays.has(dayOf(stop.date))
  );
  return { loadDay: loadDay ?? today, conflicts };
}

export type TimelineItem =
  | { type: 'stop'; stop: VehicleStop; clash: boolean }
  | { type: 'new'; stop: NewStop }
  | { type: 'today'; date: string }
  /** Later stops folded away (expand in place). */
  | { type: 'more'; count: number }
  /** Older stops exist but get no row: the line fades out (the history only grows). */
  | { type: 'history' };

/**
 * The route around the new stops (lab /assign „Prozor”, 2026-11-26), oldest → newest: 2 stops before the first new
 * date (where it comes from), every stop between the first and last new date (incl. „Isti dan”), 1 after (where it
 * goes next); later ones fold into `more` (all with `showAllLater`), older ones into `history`. No new dates: around
 * today (last finished + next 3 planned). „Danas” only inside the window. Undated stops count as the latest.
 */
export function timelineOf(
  stops: VehicleStop[],
  newStops: NewStop[],
  today: string,
  showAllLater = false,
  /** Later stops the API only counted (not in `stops`). */
  laterNotLoaded = 0,
  /** Earlier stops the API only counted (not in `stops`): the line still fades out. */
  earlierNotLoaded = 0
): TimelineItem[] {
  const ordered = chronological(stops);
  const clashDays = new Set(fitOf(stops, newStops, today).conflicts.map((stop) => dayOf(stop.date)));
  const { days: newDays, first, last } = newDaysOf(newStops);

  let before: VehicleStop[], within: VehicleStop[], after: VehicleStop[];
  let keepBefore: number, keepAfter: number;
  if (first && last) {
    const day = (stop: VehicleStop) => dayOf(stop.date);
    before = ordered.filter((stop) => day(stop) && day(stop)! < first);
    within = ordered.filter((stop) => day(stop) && day(stop)! >= first && day(stop)! <= last);
    after = ordered.filter((stop) => !day(stop) || day(stop)! > last);
    [keepBefore, keepAfter] = [WINDOW_BEFORE, WINDOW_AFTER];
  } else {
    before = ordered.filter(isStopCompleted);
    within = [];
    after = ordered.filter((stop) => !isStopCompleted(stop));
    [keepBefore, keepAfter] = [NO_DATES_BEFORE, NO_DATES_AFTER];
  }
  const shownBefore = before.slice(-keepBefore);
  const shownAfter = showAllLater ? after : after.slice(0, keepAfter);
  const shown = [...shownBefore, ...within, ...shownAfter];

  const FAR = '9999-12-31';
  const days = [...shown.map((stop) => dayOf(stop.date)).filter((date): date is string => !!date), ...newDays].sort();
  const showToday = days.length > 0 && today >= days[0] && today <= days[days.length - 1];
  const entries: { day: string; order: number; item: TimelineItem }[] = [
    ...shown.map((stop, index) => ({
      day: dayOf(stop.date) ?? FAR,
      order: index,
      item: { type: 'stop', stop, clash: !isStopCompleted(stop) && clashDays.has(dayOf(stop.date)) } as TimelineItem,
    })),
    ...newStops
      .filter((stop) => stop.date)
      .map((stop, index) => ({ day: stop.date!, order: 1000 + index, item: { type: 'new', stop } as TimelineItem })),
    ...(showToday ? [{ day: today, order: 500, item: { type: 'today', date: today } as TimelineItem }] : []),
  ];
  const later = after.length - shownAfter.length + laterNotLoaded;
  return [
    ...(before.length > shownBefore.length || earlierNotLoaded > 0 ? [{ type: 'history' } as TimelineItem] : []),
    ...entries.sort((a, b) => a.day.localeCompare(b.day) || a.order - b.order).map((entry) => entry.item),
    ...(later > 0 ? [{ type: 'more', count: later } as TimelineItem] : []),
  ];
}

/**
 * Stops of the vehicle's own route (loaded when „+ N kasnijih” opens) that come after the window and are not shown
 * yet: after the last new day (undated ones count as the latest), or without new dates the unfinished ones.
 */
export function laterStops(route: VehicleStop[], shown: VehicleStop[], newStops: NewStop[]) {
  const known = new Set(shown.map((stop) => stop.id));
  const lastNewDay = newDaysOf(newStops).last;
  return route.filter((stop) => {
    if (known.has(stop.id)) return false;
    const day = dayOf(stop.date);
    if (lastNewDay) return !day || day > lastNewDay;
    return !isStopCompleted(stop);
  });
}
