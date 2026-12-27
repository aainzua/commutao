import test from 'node:test';
import assert from 'node:assert/strict';
import { energyPriceAt, measuredConsumption, rateAt, splitTrip } from '../src/costs.js';
import { estimate, segmentFor, SEGMENTS, ENERGIES } from '../src/estimates.js';

const include = { wear: true, fixed: true, depreciation: false };
const params = {
  from: '2026-01-01',
  consumption: 6.5,
  annualKm: 15000,
  insurance: 50000,
  itv: 5000,
  itvEvery: 2,
  tax: 12000,
  wear: 4,
  depreciation: 9,
  include,
};
const car = {
  id: 'c',
  rates: [params],
  fills: [{ id: 'f', date: '2026-01-01', cents: 6400, quantity: 40 }],
};
const trip = (over = {}) => ({
  date: '2026-01-10',
  legs: [20000],
  riders: [],
  extras: [],
  ...over,
});
const rider = (id, over = {}) => ({ id, from: 0, to: 1, detour: 0, ...over });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test('tarifa por km: combustible, desgaste y fijos; la depreciación la asume el dueño', () => {
  const r = rateAt(car, '2026-01-10');
  near(r.fuel, 10.4); // 6,5 L/100 × 1,60 €
  near(r.fixed, 4.3); // (500 + 50/2 + 120) € / 15.000 km
  near(r.total, 18.7);
  near(r.kept, 9);
});

test('tronco común con peaje y desvío de una persona', () => {
  const s = splitTrip(
    car,
    trip({
      riders: [rider('a'), rider('b', { detour: 4000 })],
      extras: [{ label: 'Peaje', cents: 150 }],
    }),
  );
  assert.deepEqual(s.shares, { a: 175, b: 249 });
  assert.equal(s.total, 599); // 24 km × 0,187 + 1,50 = 5,988
  assert.equal(s.driver, 175);
  assert.equal(s.meters, 24000);
});

test('cada tramo se reparte solo entre quienes van dentro', () => {
  const flat = {
    ...car,
    rates: [{ ...params, include: { wear: false, fixed: false, depreciation: false } }],
  };
  // 0,104 €/km. Ana hace los tramos 0 y 1; Bruno el 1 y el 2.
  const s = splitTrip(
    flat,
    trip({
      legs: [6000, 12000, 2000],
      riders: [rider('ana', { from: 0, to: 2 }), rider('bruno', { from: 1, to: 3 })],
    }),
  );
  assert.equal(s.shares.ana, 73); // 62,4/2 + 124,8/3 = 72,8
  assert.equal(s.shares.bruno, 52); // 124,8/3 + 20,8/2 = 52
  assert.equal(s.total, 208);
  assert.equal(s.driver, 83);
});

test('un viaje sin pasajeros lo paga entero el conductor', () => {
  const s = splitTrip(car, trip());
  assert.equal(s.driver, s.total);
  assert.deepEqual(s.shares, {});
});

test('se conserva el total y el conductor nunca gana dinero', () => {
  for (let i = 0; i < 3000; i++) {
    const legs = Array.from({ length: 1 + (i % 4) }, (_, k) => 137 * ((i * (k + 3)) % 211) + 500);
    const riders = Array.from({ length: i % 5 }, (_, k) => {
      const from = (i + k) % legs.length;
      return { id: `p${k}`, from, to: from + 1 + ((i * k) % (legs.length - from)), detour: (i * k * 13) % 2500 };
    });
    const s = splitTrip(car, trip({ legs, riders, extras: [{ label: 'x', cents: i % 307 }] }));
    const paid = Object.values(s.shares).reduce((a, b) => a + b, 0);
    assert.equal(paid + s.driver, s.total);
    assert.ok(s.driver >= 0, `conductor ${s.driver} en ${i}`);
  }
});

test('el precio es el del depósito en uso y mezcla lo que quedaba', () => {
  const c = {
    ...car,
    fills: [
      { date: '2026-02-01', cents: 5400, quantity: 30, remaining: 10 },
      { date: '2026-01-01', cents: 6400, quantity: 40 },
    ],
  };
  near(energyPriceAt(c, '2025-12-01'), 160); // antes del primero, el primero
  near(energyPriceAt(c, '2026-01-31'), 160);
  near(energyPriceAt(c, '2026-02-01'), 175); // (10×1,60 + 30×1,80) / 40
  assert.equal(energyPriceAt({ ...car, fills: [] }, '2026-01-01'), null);
});

test('cambiar un parámetro solo afecta desde su fecha', () => {
  const c = { ...car, rates: [{ ...params, from: '2026-02-01', insurance: 80000 }, params] };
  near(rateAt(c, '2026-01-31').fixed, 4.3);
  near(rateAt(c, '2026-02-01').fixed, 6.3);
});

test('consumo medido entre depósitos llenos, contando los parciales de en medio', () => {
  const fills = [
    { date: '2026-01-01', cents: 1, quantity: 40, full: true, odometer: 10000 },
    { date: '2026-01-10', cents: 1, quantity: 10, full: false },
    { date: '2026-01-20', cents: 1, quantity: 29, full: true, odometer: 10600 },
  ];
  assert.deepEqual(measuredConsumption({ fills }), { value: 6.5, km: 600 });
  assert.equal(measuredConsumption({ fills: fills.slice(0, 2) }), null);
});

test('el modelo elige tipo de coche y todos los tipos tienen estimación', () => {
  assert.equal(segmentFor('SEAT Ibiza 1.0 TSI'), 'utilitario');
  assert.equal(segmentFor('Toyota Yaris Cross'), 'suv');
  assert.equal(segmentFor('Renault Mégane'), 'compacto');
  assert.equal(segmentFor('Nave espacial'), null);
  for (const s of Object.keys(SEGMENTS))
    for (const e of Object.keys(ENERGIES))
      assert.ok(Object.values(estimate(s, e)).every((v) => v > 0), `${s} ${e}`);
});
