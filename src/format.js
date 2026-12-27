const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];
const DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

const pad = (n) => String(n).padStart(2, '0');

/** Número con coma decimal y puntos de millar, sin depender de Intl en Hermes. */
export function formatNumber(value, decimals = 2) {
  const [int, dec] = Math.abs(value).toFixed(decimals).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const text = dec ? `${grouped},${dec}` : grouped;
  return value < 0 && Number(Math.abs(value).toFixed(decimals)) !== 0 ? `-${text}` : text;
}

export const formatMoney = (cents) => `${formatNumber(cents / 100)} €`;
export const formatRate = (centsPerKm) => `${formatNumber(centsPerKm / 100, 3)} €/km`;
export const formatKm = (meters) =>
  `${formatNumber(meters / 1000, meters % 1000 ? 1 : 0)} km`;

/** Admite '1.234,56', '1234,56' y '1234.56'. Devuelve null si no es un número ≥ 0. */
export function parseNumber(text) {
  let raw = String(text).trim().replace(/[€\s]/g, '');
  if (raw.includes(',')) raw = raw.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(raw)) raw = raw.replace(/\./g, '');
  return /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : null;
}

export const parseCents = (text) => {
  const value = parseNumber(text);
  return value === null ? null : Math.round(value * 100);
};

/** Para rellenar un campo editable con un valor guardado. */
export const editable = (value) =>
  value === null || value === undefined ? '' : String(value).replace('.', ',');

export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => isoDate(new Date());

const parts = (date) => date.split('-').map(Number);

export function shiftDay(date, days) {
  const [y, m, d] = parts(date);
  return isoDate(new Date(y, m - 1, d + days));
}

export function shiftMonth(month, delta) {
  const [y, m] = parts(month);
  return isoDate(new Date(y, m - 1 + delta, 1)).slice(0, 7);
}

export function shortDate(date) {
  const [y, m, d] = parts(date);
  return `${DAYS[new Date(y, m - 1, d).getDay()]} ${d}/${m}`;
}

export function longDate(date) {
  const [y, m, d] = parts(date);
  return `${DAYS[new Date(y, m - 1, d).getDay()]}, ${d} de ${MONTHS[m - 1]}`;
}

export function monthLabel(month) {
  const [y, m] = parts(month);
  return `${MONTHS[m - 1]} de ${y}`;
}
