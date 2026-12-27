// Motor de reparto. Funciones puras, sin React Native ni red.
// Dinero en céntimos enteros, distancias en metros enteros, fechas 'AAAA-MM-DD'.
// Las tarifas por km son céntimos con decimales: solo se redondea al repartir un viaje.

export const DRIVER = 'me';

export const monthOf = (date) => date.slice(0, 7);

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

/** Parámetros del coche vigentes en una fecha. Antes del primero se usa el primero. */
export function paramsAt(car, date) {
  const sorted = [...car.rates].sort((a, b) => (a.from < b.from ? -1 : 1));
  return sorted.filter((r) => r.from <= date).pop() || sorted[0];
}

/**
 * Céntimos por litro (o kWh) del depósito en uso en una fecha.
 * Si se anotó cuánto quedaba al repostar, mezcla el precio anterior con el nuevo.
 */
export function energyPriceAt(car, date) {
  const fills = [...car.fills].sort(byDate);
  if (!fills.length) return null;
  let price = null;
  for (const fill of fills) {
    if (price !== null && fill.date > date) break;
    const left = price === null ? 0 : fill.remaining || 0;
    price = (left * (price || 0) + fill.cents) / (left + fill.quantity);
  }
  return price;
}

/** Coste por km desglosado. `total` es lo que se reparte y `kept` lo que asume el dueño. */
export function rateAt(car, date) {
  const p = paramsAt(car, date);
  const price = energyPriceAt(car, date);
  const parts = {
    fuel: price === null ? 0 : (p.consumption / 100) * price,
    wear: p.wear,
    fixed: (p.insurance + p.itv / p.itvEvery + p.tax) / p.annualKm,
    depreciation: p.depreciation,
  };
  let total = parts.fuel;
  let kept = 0;
  for (const key of ['wear', 'fixed', 'depreciation']) {
    if (p.include[key]) total += parts[key];
    else kept += parts[key];
  }
  return { ...parts, include: p.include, price, total, kept, missingFuel: price === null };
}

/**
 * Reparte un viaje. Cada tramo se divide entre quienes van dentro, conductor incluido.
 * El desvío lo paga entero quien lo provoca. Los extras (peaje, parking), entre todos.
 * El importe de cada pasajero se redondea aquí, así las líneas suman justo el total
 * del mes. El conductor se queda con el resto: nunca se cobra más de lo que cuesta.
 */
export function splitTrip(car, trip) {
  const rate = rateAt(car, trip.date);
  const exact = Object.fromEntries(trip.riders.map((r) => [r.id, 0]));
  let meters = 0;
  let cost = 0;

  trip.legs.forEach((leg, i) => {
    const legCost = (leg / 1000) * rate.total;
    const aboard = trip.riders.filter((r) => r.from <= i && i < r.to);
    meters += leg;
    cost += legCost;
    for (const r of aboard) exact[r.id] += legCost / (aboard.length + 1);
  });

  for (const r of trip.riders) {
    const detourCost = ((r.detour || 0) / 1000) * rate.total;
    meters += r.detour || 0;
    cost += detourCost;
    exact[r.id] += detourCost;
  }

  const extras = trip.extras.reduce((sum, e) => sum + e.cents, 0);
  cost += extras;
  for (const r of trip.riders) exact[r.id] += extras / (trip.riders.length + 1);

  const total = Math.round(cost);
  const shares = {};
  let assigned = 0;
  for (const r of trip.riders) {
    // El margen absorbe el error binario: 0,5 céntimos exactos deben subir siempre.
    shares[r.id] = Math.round(exact[r.id] + 1e-9);
    assigned += shares[r.id];
  }
  return { meters, total, shares, driver: total - assigned, extras, rate };
}

/** Consumo real por 100 km entre el primer y el último depósito lleno con cuentakilómetros. */
export function measuredConsumption(car) {
  const fills = [...car.fills].sort(byDate);
  const usable = fills
    .map((f, i) => ({ f, i }))
    .filter(({ f }) => f.full && f.odometer);
  if (usable.length < 2) return null;
  const first = usable[0];
  const last = usable[usable.length - 1];
  const km = last.f.odometer - first.f.odometer;
  if (km <= 0) return null;
  const used = fills
    .slice(first.i + 1, last.i + 1)
    .reduce((sum, f) => sum + f.quantity, 0);
  return { value: (used / km) * 100, km };
}
