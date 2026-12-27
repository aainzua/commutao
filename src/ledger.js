// Estado de la app y liquidación mensual. Funciones puras: reciben un estado y devuelven otro.
import { DRIVER, monthOf, splitTrip } from './costs.js';
import { formatKm, formatMoney, shortDate, monthLabel } from './format.js';

export const VERSION = 1;

export const emptyState = () => ({
  version: VERSION,
  cars: [],
  people: [],
  routes: [],
  trips: [],
  payments: [],
  closings: [],
  reminder: { enabled: false, hour: 18, minute: 30, days: [1, 2, 3, 4, 5], routeId: null },
  theme: 'system',
});

/** Valida una copia o el fichero guardado. Lanza un error si no es un estado de Commutao. */
export function readState(value) {
  if (!value || typeof value !== 'object' || value.version !== VERSION)
    throw new Error('invalid');
  const base = emptyState();
  for (const key of ['cars', 'people', 'routes', 'trips', 'payments', 'closings'])
    if (!Array.isArray(value[key])) throw new Error('invalid');
  const state = { ...base, ...value, reminder: { ...base.reminder, ...value.reminder } };
  const cars = new Set(state.cars.map((c) => c.id));
  if (state.cars.some((c) => !Array.isArray(c.fills) || !c.rates?.length))
    throw new Error('invalid');
  if (state.trips.some((t) => !cars.has(t.carId))) throw new Error('invalid');
  // Obliga a recalcular todo: si algún viaje está corrupto falla aquí y no en pantalla.
  for (const p of state.people)
    if (!Number.isFinite(balance(state, p.id))) throw new Error('invalid');
  return state;
}

export const newId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const isClosed = (state, month) => state.closings.some((c) => c.month === month);

const nextMonth = (month) => {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};

/** Mes en el que se liquida un viaje: el suyo o, si ya está cerrado, el siguiente abierto. */
export function settlementMonth(state, date) {
  let month = monthOf(date);
  while (isClosed(state, month)) month = nextMonth(month);
  return month;
}

/** Crea los viajes de un día copiando la ruta: cambiarla luego no altera lo ya apuntado. */
export function addTrips(state, { date, routeId, directions, riders, extras = [], ids }) {
  const route = state.routes.find((r) => r.id === routeId);
  const car = state.cars[0];
  if (!route || !car) throw new Error('invalid');
  const month = settlementMonth(state, date);
  const trips = directions
    .filter(
      (direction) =>
        !state.trips.some(
          (t) => t.date === date && t.routeId === routeId && t.direction === direction,
        ),
    )
    .map((direction, i) => ({
      id: ids?.[i] || newId(),
      date,
      month,
      direction,
      carId: car.id,
      driverId: DRIVER,
      routeId,
      routeName: route.name,
      stops: route.stops,
      legs: route.legs,
      riders: riders.map((id) => seatFor(id, route.legs, route.riders[id])),
      // Un peaje o parking se paga una vez por apunte, no una por sentido.
      extras: i === 0 ? extras : [],
    }));
  return { state: { ...state, trips: [...state.trips, ...trips] }, added: trips.length };
}

/** Asiento de una persona en la ruta: por defecto, el recorrido entero y sin desvío. */
const seatFor = (id, legs, seat = {}) => ({
  id,
  from: seat.from ?? 0,
  to: seat.to ?? legs.length,
  detour: seat.detour || 0,
});

/** Corrige quién iba o los extras sin tocar la ruta con la que se apuntó el viaje. */
export function updateTrip(state, tripId, { riders, extras }) {
  const trip = state.trips.find((t) => t.id === tripId);
  if (!trip || isClosed(state, trip.month)) throw new Error('closed');
  const route = state.routes.find((r) => r.id === trip.routeId);
  const sameShape = route?.legs.length === trip.legs.length;
  const seats = riders.map(
    (id) =>
      trip.riders.find((r) => r.id === id) ||
      seatFor(id, trip.legs, sameShape ? route.riders[id] : undefined),
  );
  return {
    ...state,
    trips: state.trips.map((t) => (t === trip ? { ...t, riders: seats, extras } : t)),
  };
}

/** Los que marca la ruta como habituales y siguen en el grupo. */
export const usualRiders = (state, route) =>
  state.people.filter((p) => p.active && route.riders[p.id]?.usual).map((p) => p.id);

function computeMonth(state, month) {
  const people = {};
  const missingFuel = [];
  let total = 0;
  let driver = 0;
  let meters = 0;
  const trips = state.trips
    .filter((t) => t.month === month)
    .sort((a, b) => (a.date + a.direction < b.date + b.direction ? -1 : 1));
  for (const trip of trips) {
    const split = splitTrip(
      state.cars.find((c) => c.id === trip.carId),
      trip,
    );
    if (split.rate.missingFuel) missingFuel.push(trip.id);
    total += split.total;
    driver += split.driver;
    meters += split.meters;
    for (const [id, cents] of Object.entries(split.shares)) {
      people[id] ||= { total: 0, lines: [] };
      people[id].total += cents;
      people[id].lines.push({
        tripId: trip.id,
        date: trip.date,
        direction: trip.direction,
        routeName: trip.routeName,
        aboard: trip.riders.length + 1,
        rate: split.rate.total,
        late: monthOf(trip.date) !== month,
        cents,
      });
    }
  }
  return { month, people, total, driver, meters, trips: trips.length, missingFuel };
}

/** Cuentas de un mes: congeladas si está cerrado, calculadas al momento si no. */
export function statement(state, month) {
  const closing = state.closings.find((c) => c.month === month);
  return closing ? { ...closing, closed: true } : { ...computeMonth(state, month), closed: false };
}

export function closeMonth(state, month, closedAt) {
  if (isClosed(state, month)) return state;
  const result = computeMonth(state, month);
  if (result.missingFuel.length) throw new Error('missingFuel');
  return { ...state, closings: [...state.closings, { ...result, closedAt }] };
}

/** Solo se reabre el último mes cerrado: los siguientes pueden llevar viajes olvidados suyos. */
export const canReopen = (state, month) =>
  isClosed(state, month) && state.closings.every((c) => c.month <= month);

export function reopenMonth(state, month) {
  if (!canReopen(state, month)) throw new Error('invalid');
  return { ...state, closings: state.closings.filter((c) => c.month !== month) };
}

/** Lo que debe una persona en total. Negativo si tiene saldo a favor. */
export function balance(state, personId) {
  const months = new Set([
    ...state.trips.map((t) => t.month),
    ...state.closings.map((c) => c.month),
  ]);
  let owed = 0;
  for (const month of months) owed += statement(state, month).people[personId]?.total || 0;
  for (const p of state.payments) if (p.personId === personId) owed -= p.cents;
  return owed;
}

/** Un viaje de un mes cerrado no se puede borrar sin reabrirlo. */
export function removeTrip(state, tripId) {
  const trip = state.trips.find((t) => t.id === tripId);
  if (!trip || isClosed(state, trip.month)) throw new Error('closed');
  return { ...state, trips: state.trips.filter((t) => t.id !== tripId) };
}

/** Aplica los toques en la notificación. Repetir un aviso ya aplicado no duplica viajes. */
export function applyInbox(state, entries) {
  let next = state;
  let added = 0;
  for (const entry of entries) {
    const route = next.routes.find((r) => r.id === entry.routeId);
    const riders = route ? usualRiders(next, route) : [];
    if (!riders.length || !next.cars.length) continue;
    const result = addTrips(next, {
      date: entry.date,
      routeId: entry.routeId,
      directions: ['ida', 'vuelta'],
      riders,
      ids: [`${entry.id}-ida`, `${entry.id}-vuelta`],
    });
    next = result.state;
    added += result.added;
  }
  return { state: next, added };
}

/** Resumen para WhatsApp: debe poder comprobarse sumando las líneas. */
export function summaryText(state, month, personId) {
  const person = state.people.find((p) => p.id === personId);
  const result = statement(state, month);
  const mine = result.people[personId] || { total: 0, lines: [] };
  const due = balance(state, personId);
  const lines = mine.lines.map(
    (l) =>
      `${shortDate(l.date)} ${l.direction}${l.late ? ' (olvidado)' : ''}: ${formatMoney(l.cents)}` +
      ` · ${l.aboard} en el coche`,
  );
  return [
    `Coche · ${monthLabel(month)} · ${person?.name || ''}`,
    '',
    ...lines,
    '',
    `Total del mes: ${formatMoney(mine.total)} (${mine.lines.length} viajes)`,
    due < 0
      ? `Saldo a tu favor: ${formatMoney(-due)}`
      : `Pendiente a día de hoy: ${formatMoney(due)}`,
    result.closed ? '' : 'Mes abierto: el importe puede cambiar.',
    'Calculado con Commutao',
  ]
    .filter((line, i, all) => line !== '' || all[i - 1] !== '')
    .join('\n');
}

export const tripDescription = (trip, split) =>
  `${formatKm(split.meters)} · ${trip.riders.length + 1} en el coche`;
