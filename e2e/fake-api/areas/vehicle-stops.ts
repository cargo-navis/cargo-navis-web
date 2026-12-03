import type { VehicleStop, VehicleStopCargo, VehicleStopsOverview, VehicleStopsPlan } from '@/lib/api/vehicleStops.d';

import { at, day, serverNow } from '../../support/time';
import type { Db } from '../db';
import { fail, formField, noContent, notFound, ok, paginated, route } from '../http';
import { newId, uuid } from '../ids';
import { DRIVER } from './employees';
import { POSTAL_CODES } from './misc';
import { CARGO, type StoredShipment } from './shipments';
import { sessionUserId, USER_ID } from './user';
import { VEHICLE } from './vehicles';

/**
 * Vehicle stops (loadings / unloadings). A vehicle's route is a linked list (`previousStopId`). Stops keep
 * cargo ids only; the cargo objects are built from shipments.ts on every read, so both sides always agree.
 */
export const STOP = {
  /** ZG-1234-AB, Ivan: loading of 2026/0101 in Koprivnica today. */
  podravkaLoading: uuid(701),
  /** ZG-1234-AB, Ivan: unloading of 2026/0101 in Split tomorrow. */
  podravkaUnloading: uuid(702),
  /** ZG-5678-CD, Petra: 2026/0099 last week, both completed. */
  krasLoading: uuid(703),
  krasUnloading: uuid(704),
};

export type StoredStop = Omit<VehicleStop, 'loadingCargos' | 'unloadingCargos'> & {
  loadingCargoIds: string[];
  unloadingCargoIds: string[];
};

function stop(fields: Partial<StoredStop> & Pick<StoredStop, 'id' | 'vehicleId'>): StoredStop {
  return {
    createdAt: at(-2, 15),
    previousStopId: null,
    address: null,
    date: null,
    driverId: null,
    trailerId: null,
    disponentId: USER_ID,
    documents: [],
    messageSentAt: null,
    loadingCargoIds: [],
    unloadingCargoIds: [],
    ...fields,
  };
}

export const stopAddress = (streetName: string, code: string) => {
  const found = POSTAL_CODES.find((entry) => entry.postalCode === code)!;
  return {
    streetName,
    postalCodeId: found.id,
    postalCode: found.postalCode,
    countryCode: found.countryCode,
    placeName: found.placeName,
  };
};

export function seedVehicleStops() {
  const stops: StoredStop[] = [
    stop({
      id: STOP.podravkaLoading,
      vehicleId: VEHICLE.truck1,
      driverId: DRIVER.ivan,
      trailerId: VEHICLE.trailer1,
      address: stopAddress('Ante Starčevića 32', '48000'),
      date: day(0),
      loadingCargoIds: [CARGO.podravka],
    }),
    stop({
      id: STOP.podravkaUnloading,
      vehicleId: VEHICLE.truck1,
      previousStopId: STOP.podravkaLoading,
      driverId: DRIVER.ivan,
      trailerId: VEHICLE.trailer1,
      address: stopAddress('Domovinskog rata 2', '21000'),
      date: day(1),
      unloadingCargoIds: [CARGO.podravka],
    }),
    stop({
      id: STOP.krasLoading,
      vehicleId: VEHICLE.truck2,
      driverId: DRIVER.petra,
      address: stopAddress('Ravnice 48', '10000'),
      date: day(-7),
      messageSentAt: at(-8, 16),
      completedAt: at(-7, 10),
      loadingCargoIds: [CARGO.kras],
      createdAt: at(-9, 12),
    }),
    stop({
      id: STOP.krasUnloading,
      vehicleId: VEHICLE.truck2,
      previousStopId: STOP.krasLoading,
      driverId: DRIVER.petra,
      address: stopAddress('Industriestraße 1', '80331'),
      date: day(-6),
      messageSentAt: at(-8, 16),
      completedAt: at(-6, 15),
      unloadingCargoIds: [CARGO.kras],
      createdAt: at(-9, 12),
    }),
  ];
  return { stops };
}

function cargoById(db: Db, cargoId: string): { shipment: StoredShipment; cargo: StoredShipment['cargo'][number] } {
  for (const shipment of db.shipments) {
    const cargo = shipment.cargo.find((item) => item.id === cargoId);
    if (cargo) return { shipment, cargo };
  }
  throw new Error(`E2E data: stop points at unknown cargo ${cargoId}`);
}

function toStopCargo(db: Db, cargoId: string, position: number): VehicleStopCargo {
  const { shipment, cargo } = cargoById(db, cargoId);
  return {
    id: cargo.id,
    shipment: { id: shipment.id, orderNumber: shipment.orderNumber, clientId: shipment.clientId ?? null },
    weight: cargo.weight,
    ldm: cargo.ldm,
    description: cargo.description ?? null,
    metadata: cargo.metadata,
    position,
    loadingAddress: cargo.loadingAddress ?? null,
    loadingCompanyName: cargo.loadingCompanyName ?? null,
    loadingReadyDate: cargo.loadingReadyDate ?? null,
    loadingDescription: cargo.loadingDescription ?? null,
    loadingReference: cargo.loadingReference ?? null,
    unloadingAddress: cargo.unloadingAddress ?? null,
    unloadingCompanyName: cargo.unloadingCompanyName ?? null,
    unloadingDueDate: cargo.unloadingDueDate ?? null,
    unloadingDescription: cargo.unloadingDescription ?? null,
    unloadingReference: cargo.unloadingReference ?? null,
  };
}

/** The stop as the API returns it. */
export function toStop(db: Db, stored: StoredStop): VehicleStop {
  const { loadingCargoIds, unloadingCargoIds, ...rest } = stored;
  return {
    ...rest,
    loadingCargos: loadingCargoIds.map((id, index) => toStopCargo(db, id, index)),
    unloadingCargos: unloadingCargoIds.map((id, index) => toStopCargo(db, id, index)),
  };
}

/** One vehicle's stops in route order (following previousStopId from the stop without one). */
export function routeOf(db: Db, vehicleId: string): StoredStop[] {
  const own = db.vehicleStops.stops.filter((item) => item.vehicleId === vehicleId);
  const ordered: StoredStop[] = [];
  let current = own.find((item) => !item.previousStopId || !own.some((other) => other.id === item.previousStopId));
  while (current) {
    ordered.push(current);
    const previousId: string = current.id;
    current = own.find((item) => item.previousStopId === previousId);
  }
  // Anything not reachable (broken data) still shows, at the end.
  return [...ordered, ...own.filter((item) => !ordered.includes(item))];
}

/** A vehicle's stops as the API lists them: newest (last on the route) first. */
const newestFirst = (db: Db, vehicleId: string) =>
  routeOf(db, vehicleId)
    .toReversed()
    .map((item) => toStop(db, item));

/** Stops that load or unload any cargo of this shipment. */
export function stopsOfShipment(db: Db, shipment: StoredShipment): VehicleStop[] {
  const cargoIds = new Set(shipment.cargo.map((item) => item.id));
  return db.vehicleStops.stops
    .filter((item) => [...item.loadingCargoIds, ...item.unloadingCargoIds].some((id) => cargoIds.has(id)))
    .map((item) => toStop(db, item));
}

/** The Zagreb day of the fake server's clock (summer, UTC+2), as the backend computes „today”. */
const serverToday = () => new Date(Date.parse(serverNow()) + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** Unfinished and dated before today: nobody confirmed it. */
const isOverdue = (stop: VehicleStop, today: string) => !stop.completedAt && !!stop.date && stop.date < today;

const vehicleIdsWithStops = (db: Db) => [...new Set(db.vehicleStops.stops.map((item) => item.vehicleId))];

/** What the backend picks from (as `groupBy=vehicle`): every unfinished stop + the last 5 finished ones, newest first. */
function pickSet(db: Db, vehicleId: string): VehicleStop[] {
  const stops = newestFirst(db, vehicleId);
  const lastDone = new Set(
    stops
      .filter((item) => item.completedAt)
      .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
      .slice(0, 5)
      .map((item) => item.id)
  );
  return stops.filter((item) => !item.completedAt || lastDone.has(item.id));
}

/** The backend's overview: the list's `pickTimeline` over the pick set. */
function overviewOf(db: Db, vehicleId: string, today: string, size: number): VehicleStopsOverview {
  const all = pickSet(db, vehicleId);
  const ordered = all.toReversed();
  const lastDone = ordered.findLastIndex((item) => !!item.completedAt);
  const shown = lastDone >= 0 ? [ordered[lastDone]] : [];
  for (let i = lastDone + 1; i < ordered.length && shown.length < size; i++) shown.push(ordered[i]);
  for (let i = lastDone - 1; i >= 0 && shown.length < size; i--) shown.unshift(ordered[i]);
  const shownLast = shown.length ? ordered.indexOf(shown[shown.length - 1]) : -1;
  const next = ordered.find((item) => !item.completedAt);
  const people = (key: 'driverId' | 'disponentId') => [
    ...new Set(all.map((item) => item[key]).filter((id): id is string => !!id)),
  ];
  return {
    vehicleId,
    stops: shown.toReversed(),
    moreCount: ordered.slice(shownLast + 1).filter((item) => !item.completedAt).length,
    driverId: next?.driverId ?? ordered.findLast((item) => !!item.completedAt)?.driverId ?? null,
    driverIds: people('driverId'),
    disponentIds: people('disponentId'),
    overdueCount: newestFirst(db, vehicleId).filter((item) => isOverdue(item, today)).length,
  };
}

/** The backend's plan: the assign page's `timelineOf` window over the pick set. */
function planOf(
  db: Db,
  vehicleId: string,
  range: { from: string | null; to: string | null; loadDay: string; before: number; after: number },
  today: string
): VehicleStopsPlan {
  const { from, to, loadDay, before, after: afterCount } = range;
  const all = pickSet(db, vehicleId);
  const ordered = all.toReversed().sort((a, b) => (a.date ?? '9999-12-31').localeCompare(b.date ?? '9999-12-31'));
  const day = (item: VehicleStop) => item.date?.slice(0, 10) ?? null;
  const [earlier, within, later] =
    from && to
      ? [
          ordered.filter((item) => day(item) && day(item)! < from),
          ordered.filter((item) => day(item) && day(item)! >= from && day(item)! <= to),
          ordered.filter((item) => !day(item) || day(item)! > to),
        ]
      : [ordered.filter((item) => item.completedAt), [], ordered.filter((item) => !item.completedAt)];
  const shown = new Set([...earlier.slice(-before), ...within, ...later.slice(0, afterCount)].map((item) => item.id));
  return {
    vehicleId,
    stops: all.filter((item) => shown.has(item.id)),
    earlierCount: Math.max(0, earlier.length - before),
    laterCount: Math.max(0, later.length - afterCount),
    driverId: all[0]?.driverId ?? null,
    where: ordered.filter((item) => day(item) && day(item)! <= loadDay).at(-1) ?? null,
    overdueCount: newestFirst(db, vehicleId).filter((item) => isOverdue(item, today)).length,
  };
}

const findStop = (db: Db, id: string) => db.vehicleStops.stops.find((item) => item.id === id);

/** Appends a stop at the end of its vehicle's route. */
function append(db: Db, fields: Partial<StoredStop> & Pick<StoredStop, 'vehicleId'>): StoredStop {
  const last = routeOf(db, fields.vehicleId).at(-1);
  const created = stop({ id: newId(), createdAt: serverNow(), previousStopId: last?.id ?? null, ...fields });
  db.vehicleStops.stops.push(created);
  return created;
}

const addressFromRequest = (value: { streetName: string | null; postalCodeId: string } | null | undefined) => {
  if (!value) return null;
  const found = POSTAL_CODES.find((entry) => entry.id === value.postalCodeId);
  return {
    streetName: value.streetName,
    postalCodeId: value.postalCodeId,
    postalCode: found?.postalCode ?? '',
    countryCode: found?.countryCode ?? null,
    placeName: found?.placeName ?? null,
  };
};

export const vehicleStopsRoutes = [
  route('GET', '/api/vehicle-stops/available-cargos', (_, db) => {
    const assignedLoading = new Set(db.vehicleStops.stops.flatMap((item) => item.loadingCargoIds));
    const assignedUnloading = new Set(db.vehicleStops.stops.flatMap((item) => item.unloadingCargoIds));
    const all = db.shipments.flatMap((shipment) =>
      shipment.cargo.map((cargo) => ({
        ...cargo,
        loadStatus: 'not_yet_loaded',
        shipment: { id: shipment.id, orderNumber: shipment.orderNumber, clientId: shipment.clientId ?? null },
      }))
    );
    return ok({
      loadingCargos: all.filter((cargo) => !assignedLoading.has(cargo.id)),
      unloadingCargos: all.filter((cargo) => !assignedUnloading.has(cargo.id)),
    });
  }),
  route('GET', '/api/vehicle-stops/overview', ({ query }, db) => {
    const today = serverToday();
    const size = Number(query.get('size') ?? 5);
    return ok(vehicleIdsWithStops(db).map((id) => overviewOf(db, id, today, size)));
  }),
  route('GET', '/api/vehicle-stops/plan', ({ query }, db) => {
    const from = query.get('from');
    const to = query.get('to');
    if (!from !== !to || (from && to && to < from))
      return fail(400, "'from' and 'to' go together, 'to' not before 'from'");
    const today = serverToday();
    const range = {
      from,
      to,
      loadDay: query.get('loadDay') ?? today,
      before: Number(query.get('before') ?? 2),
      after: Number(query.get('after') ?? 1),
    };
    return ok(vehicleIdsWithStops(db).map((id) => planOf(db, id, range, today)));
  }),
  route('POST', '/api/vehicle-stops/confirm-past', ({ body }, db) => {
    const today = serverToday();
    const past = db.vehicleStops.stops.filter(
      (item) => item.vehicleId === body.vehicleId && !item.completedAt && !!item.date && item.date < today
    );
    const now = serverNow();
    for (const item of past) item.completedAt = now;
    return ok({ confirmedCount: past.length });
  }),
  route('GET', '/api/vehicle-stops', ({ query }, db) => {
    const vehicleId = query.get('vehicleId');
    if (vehicleId) {
      return paginated(newestFirst(db, vehicleId), query);
    }
    return fail(400, 'vehicleId is required');
  }),
  route('POST', '/api/vehicle-stops/assign-shipment', ({ body }, db) => {
    const shipment = db.shipments.find((item) => item.id === body.shipmentId);
    if (!shipment) return notFound('Shipment');
    const created: StoredStop[] = [];
    for (const { cargoId, loadingDate, unloadingDate } of body.cargoStopDates ?? []) {
      const { cargo } = cargoById(db, cargoId);
      // Like the backend: new stops inherit the vehicle's latest driver and trailer unless the request names a driver.
      const latest = routeOf(db, body.vehicleId).at(-1);
      const common = {
        vehicleId: body.vehicleId,
        driverId: body.driverId ?? latest?.driverId ?? null,
        trailerId: latest?.trailerId ?? null,
      };
      created.push(
        append(db, { ...common, address: cargo.loadingAddress, date: loadingDate, loadingCargoIds: [cargoId] }),
        append(db, { ...common, address: cargo.unloadingAddress, date: unloadingDate, unloadingCargoIds: [cargoId] })
      );
    }
    return ok(
      created.map((item) => toStop(db, item)),
      201
    );
  }),
  route('POST', '/api/vehicle-stops', ({ body }, db) => {
    const created = (body as any[]).map(
      ({ address, loadingCargoIds = [], unloadingCargoIds = [], sendMessage, ...rest }) =>
        append(db, {
          ...rest,
          address: addressFromRequest(address),
          loadingCargoIds,
          unloadingCargoIds,
          messageSentAt: sendMessage ? serverNow() : null,
        })
    );
    return ok(
      created.map((item) => toStop(db, item)),
      201
    );
  }),
  route('GET', '/api/vehicle-stops/:id', ({ params }, db) => {
    const found = findStop(db, params.id);
    return found ? ok(toStop(db, found)) : notFound('Vehicle stop');
  }),
  route('PATCH', '/api/vehicle-stops/:id', ({ params, body }, db) => {
    const found = findStop(db, params.id);
    if (!found) return notFound('Vehicle stop');
    const { address, ...rest } = body ?? {};
    Object.assign(found, rest);
    if (address !== undefined) found.address = addressFromRequest(address);
    return ok(toStop(db, found));
  }),
  // Moves the stop after `previousStopId` (null = first) and closes the gap it left.
  route('PATCH', '/api/vehicle-stops/:id/rearrange', ({ params, body }, db) => {
    const moved = findStop(db, params.id);
    if (!moved) return notFound('Vehicle stop');
    const order = routeOf(db, moved.vehicleId).filter((item) => item.id !== moved.id);
    const index = body.previousStopId ? order.findIndex((item) => item.id === body.previousStopId) + 1 : 0;
    order.splice(index, 0, moved);
    order.forEach((item, position) => (item.previousStopId = position === 0 ? null : order[position - 1].id));
    return ok(toStop(db, moved));
  }),
  route('DELETE', '/api/vehicle-stops/:id', ({ params }, db) => {
    const found = findStop(db, params.id);
    if (!found) return notFound('Vehicle stop');
    const next = db.vehicleStops.stops.find((item) => item.previousStopId === found.id);
    if (next) next.previousStopId = found.previousStopId;
    db.vehicleStops.stops.splice(db.vehicleStops.stops.indexOf(found), 1);
    return noContent();
  }),
  // Stop documents (CMR, photos): the driver portal and the dashboard both upload here. `filename` comes in the query.
  route('POST', '/api/vehicle-stops/:id/files', (request, db) => {
    const found = findStop(db, request.params.id);
    if (!found) return notFound('Vehicle stop');
    const name = request.query.get('filename') ?? formField(request, 'file') ?? 'dokument.pdf';
    const document = {
      id: newId(),
      createdAt: serverNow(),
      name,
      mimeType: name.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg',
      status: 'UPLOADED',
      publicUrl: null,
      uploadedBy: sessionUserId(request.headers) ?? null,
    };
    found.documents = [...found.documents, document];
    return ok(document, 201);
  }),
  route('GET', '/api/vehicle-stops/:id/files/:documentId', ({ params }) =>
    ok(`http://localhost/e2e-files/vehicle-stops/${params.id}/${params.documentId}`)
  ),
  route('DELETE', '/api/vehicle-stops/:id/files/:documentId', ({ params }, db) => {
    const found = findStop(db, params.id);
    if (!found) return notFound('Vehicle stop');
    found.documents = found.documents.filter((document) => document.id !== params.documentId);
    return noContent();
  }),
  route('POST', '/api/vehicle-stops/:id/notify-driver', ({ params }, db) => {
    const found = findStop(db, params.id);
    if (!found) return notFound('Vehicle stop');
    if (!found.driverId) return fail(422, 'No driver', 'VEHICLE_STOP_NO_DRIVER');
    found.messageSentAt = serverNow();
    return ok(toStop(db, found));
  }),
  route('POST', '/api/vehicle-stops/:id/complete', ({ params }, db) => {
    const found = findStop(db, params.id);
    if (!found) return notFound('Vehicle stop');
    found.completedAt = serverNow();
    return ok(toStop(db, found));
  }),
  route('POST', '/api/vehicle-stops/:id/uncomplete', ({ params }, db) => {
    const found = findStop(db, params.id);
    if (!found) return notFound('Vehicle stop');
    delete found.completedAt;
    return ok(toStop(db, found));
  }),
  route('POST', '/api/shipments/:id/notify-drivers', ({ params }, db) => {
    const shipment = db.shipments.find((item) => item.id === params.id);
    if (!shipment) return notFound('Shipment');
    const cargoIds = new Set(shipment.cargo.map((item) => item.id));
    const stops = db.vehicleStops.stops.filter(
      (item) => item.driverId && [...item.loadingCargoIds, ...item.unloadingCargoIds].some((id) => cargoIds.has(id))
    );
    const now = serverNow();
    stops.forEach((item) => (item.messageSentAt = now));
    return ok(stops.map((item) => toStop(db, item)));
  }),
];

/**
 * Inserts a stop into a vehicle's route right after `afterId` (null = first) and relinks the stop that followed it.
 * For tests that need a particular route shape (same-day stops, undated stops).
 */
export function insertStop(
  db: Db,
  fields: Partial<StoredStop> & Pick<StoredStop, 'id' | 'vehicleId'>,
  afterId: string | null
): StoredStop {
  const created = stop({ ...fields, previousStopId: afterId });
  const next = db.vehicleStops.stops.find(
    (item) => item.vehicleId === fields.vehicleId && item.previousStopId === afterId
  );
  if (next) next.previousStopId = created.id;
  db.vehicleStops.stops.push(created);
  return created;
}
