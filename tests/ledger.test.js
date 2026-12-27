import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addTrips,
  applyInbox,
  balance,
  canReopen,
  closeMonth,
  emptyState,
  readState,
  removeTrip,
  reopenMonth,
  statement,
  summaryText,
  updateTrip,
} from '../src/ledger.js';
import {
  formatMoney,
  formatNumber,
  parseCents,
  parseNumber,
  shiftDay,
  shiftMonth,
} from '../src/format.js';

const base = () => ({
  ...emptyState(),
  cars: [
    {
      id: 'c',
      name: 'Ibiza',
      energy: 'gasolina',
      rates: [
        {
          from: '2026-01-01',
          consumption: 6,
          annualKm: 15000,
          insurance: 45000,
          itv: 0,
          itvEvery: 1,
          tax: 0,
          wear: 4,
          depreciation: 7,
          include: { wear: true, fixed: true, depreciation: false },
        },
      ],
      fills: [{ id: 'f', date: '2026-01-01', cents: 6000, quantity: 40 }],
    },
  ],
  people: [
    { id: 'a', name: 'Ana', active: true },
    { id: 'b', name: 'Bruno', active: true },
  ],
  routes: [
    {
      id: 'r',
      name: 'Trabajo',
      stops: ['Casa', 'Polígono'],
      legs: [20000],
      riders: { a: { from: 0, to: 1, detour: 0, usual: true }, b: { from: 0, to: 1, detour: 0, usual: false } },
    },
  ],
});
// 0,16 €/km × 20 km = 3,20 € por sentido.
const add = (state, date, riders = ['a'], directions = ['ida', 'vuelta']) =>
  addTrips(state, { date, routeId: 'r', directions, riders }).state;

test('cuentas del mes y saldo tras un pago parcial', () => {
  let s = add(add(base(), '2026-03-02'), '2026-03-03', ['a', 'b'], ['ida']);
  const m = statement(s, '2026-03');
  assert.equal(m.people.a.total, 160 + 160 + 107);
  assert.equal(m.people.b.total, 107);
  assert.equal(m.total, 960);
  assert.equal(m.driver, 960 - 427 - 107);
  assert.equal(
    m.people.a.lines.reduce((t, l) => t + l.cents, 0),
    m.people.a.total,
  );
  s = { ...s, payments: [{ id: 'p', personId: 'a', date: '2026-03-04', cents: 500 }] };
  assert.equal(balance(s, 'a'), -73);
});

test('no duplica el mismo día, ruta y sentido', () => {
  const s = add(base(), '2026-03-02');
  assert.equal(add(s, '2026-03-02').trips.length, 2);
});

test('un mes cerrado no cambia aunque cambien coche, ruta o depósito', () => {
  let s = closeMonth(add(base(), '2026-03-02'), '2026-03', '2026-04-01');
  const before = balance(s, 'a');
  s = {
    ...s,
    cars: [{ ...s.cars[0], fills: [{ id: 'g', date: '2026-01-01', cents: 9000, quantity: 40 }] }],
    routes: [{ ...s.routes[0], legs: [90000] }],
  };
  assert.equal(balance(s, 'a'), before);
  assert.throws(() => removeTrip(s, s.trips[0].id), /closed/);
});

test('un viaje olvidado de un mes cerrado entra en el siguiente abierto', () => {
  let s = closeMonth(add(base(), '2026-12-02'), '2026-12', 'x');
  s = add(s, '2026-12-03', ['a'], ['ida']);
  assert.equal(statement(s, '2026-12').people.a.total, 320);
  const next = statement(s, '2027-01').people.a;
  assert.equal(next.total, 160);
  assert.equal(next.lines[0].late, true);
  assert.equal(balance(s, 'a'), 480);
  assert.match(summaryText(s, '2027-01', 'a'), /jue 3\/12 ida \(olvidado\): 1,60 €/);
});

test('corregir un viaje cambia los ocupantes y conserva la ruta apuntada', () => {
  let s = add(base(), '2026-03-02', ['a'], ['ida']);
  s = { ...s, routes: [{ ...s.routes[0], legs: [50000] }] };
  s = updateTrip(s, s.trips[0].id, {
    riders: ['a', 'b'],
    extras: [{ label: 'Peaje', cents: 300 }],
  });
  const m = statement(s, '2026-03');
  assert.equal(m.total, 620);
  assert.equal(m.people.b.total, 207);
});

test('solo se reabre el último mes cerrado', () => {
  let s = add(add(base(), '2026-03-02'), '2026-04-02');
  s = closeMonth(closeMonth(s, '2026-03', 'x'), '2026-04', 'x');
  assert.equal(canReopen(s, '2026-03'), false);
  assert.throws(() => reopenMonth(s, '2026-03'));
  assert.equal(reopenMonth(s, '2026-04').closings.length, 1);
});

test('no se cierra un mes sin precio de combustible', () => {
  const s = add({ ...base(), cars: [{ ...base().cars[0], fills: [] }] }, '2026-03-02');
  assert.equal(statement(s, '2026-03').missingFuel.length, 2);
  assert.throws(() => closeMonth(s, '2026-03', 'x'), /missingFuel/);
});

test('la notificación apunta a los habituales una sola vez', () => {
  const entry = { id: 'n1', date: '2026-03-02', routeId: 'r' };
  const once = applyInbox(base(), [entry, entry]);
  assert.equal(once.added, 2);
  assert.deepEqual(once.state.trips[0].riders.map((r) => r.id), ['a']);
  assert.equal(applyInbox(once.state, [entry]).added, 0);
  assert.equal(applyInbox(base(), [{ ...entry, routeId: 'otra' }]).added, 0);
});

test('una copia válida se recupera igual y una ajena se rechaza', () => {
  const s = closeMonth(add(base(), '2026-03-02'), '2026-03', 'x');
  assert.deepEqual(readState(JSON.parse(JSON.stringify(s))), s);
  for (const bad of [null, {}, { version: 9 }, { ...s, trips: 3 }, { ...s, cars: [] }])
    assert.throws(() => readState(bad), /invalid/);
});

test('el resumen se puede comprobar sumando sus líneas', () => {
  const text = summaryText(add(base(), '2026-03-02'), '2026-03', 'a');
  assert.match(text, /Coche · marzo de 2026 · Ana/);
  assert.match(text, /lun 2\/3 ida: 1,60 € · 2 en el coche/);
  assert.match(text, /Total del mes: 3,20 € \(2 viajes\)/);
  assert.match(text, /Pendiente a día de hoy: 3,20 €/);
});

test('números y fechas en español', () => {
  assert.equal(parseNumber('1.234,56'), 1234.56);
  assert.equal(parseNumber('1.234'), 1234);
  assert.equal(parseNumber('1.5'), 1.5);
  assert.equal(parseCents('62,35 €'), 6235);
  for (const bad of ['', '-3', 'abc', '1,2,3']) assert.equal(parseNumber(bad), null);
  assert.equal(formatNumber(1234567.5), '1.234.567,50');
  assert.equal(formatMoney(-73), '-0,73 €');
  assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
});
