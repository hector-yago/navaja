// Cálculos puros (sin DOM, reloj ni red).

/** Factores respecto a la unidad base de cada magnitud (m, kg, Pa). La temperatura se trata aparte. */
export const UNITS = {
  length: { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, mi: 1609.344 },
  weight: { g: 0.001, kg: 1, t: 1000, oz: 0.028349523125, lb: 0.45359237 },
  pressure: { bar: 100000, psi: 6894.757293168, kPa: 1000, kgcm2: 98066.5, atm: 101325 },
  temperature: { C: null, F: null, K: null },
};

const toCelsius = { C: (v) => v, F: (v) => ((v - 32) * 5) / 9, K: (v) => v - 273.15 };
const fromCelsius = { C: (v) => v, F: (v) => (v * 9) / 5 + 32, K: (v) => v + 273.15 };

export function convert(kind, value, from, to) {
  if (!Number.isFinite(value)) return null;
  if (kind === 'temperature') return fromCelsius[to](toCelsius[from](value));
  return (value * UNITS[kind][from]) / UNITS[kind][to];
}

const positive = (...values) => values.every((v) => Number.isFinite(v) && v > 0);

/** Litros de pintura para paredes de `perimeter` × `height` metros, menos huecos (m²). */
export function paint({ perimeter, height, openings = 0, coats, yieldPerLiter }) {
  if (!positive(perimeter, height, coats, yieldPerLiter) || !(openings >= 0)) return null;
  const area = Math.max(0, perimeter * height - openings);
  return { area, liters: (area * coats) / yieldPerLiter };
}

/** Azulejos para una superficie en m², con pieza en cm, merma en % y piezas por caja (opcional). */
export function tiles({ area, tileWidth, tileHeight, waste = 10, perBox = 0 }) {
  if (!positive(area, tileWidth, tileHeight) || !(waste >= 0)) return null;
  const exact = (area / ((tileWidth / 100) * (tileHeight / 100))) * (1 + waste / 100);
  const count = Math.ceil(exact - 1e-9);
  return { count, boxes: perBox > 0 ? Math.ceil(count / perBox) : null };
}

/** Consumo en l/100 km. */
export const consumption = (liters, km) => (positive(liters, km) ? (liters / km) * 100 : null);

export function tripCost({ km, per100, price }) {
  if (!positive(km, per100, price)) return null;
  const liters = (km * per100) / 100;
  return { liters, cost: liters * price };
}

/** Secuencia SOS como tramos [encendido, unidades]: punto 1, raya 3, entre letras 3, entre palabras 7. */
export function sosPattern() {
  const letters = ['...', '---', '...'];
  const out = [];
  letters.forEach((letter, li) => {
    [...letter].forEach((sign, si) => {
      out.push([true, sign === '.' ? 1 : 3]);
      const lastSign = si === letter.length - 1;
      out.push([false, !lastSign ? 1 : li === letters.length - 1 ? 7 : 3]);
    });
  });
  return out;
}

/** Milisegundos → «m:ss,d» o «h:mm:ss,d». */
export function formatDuration(ms, { tenths = true } = {}) {
  const total = Math.max(0, tenths ? Math.floor(ms / 100) : Math.ceil(ms / 1000) * 10);
  const d = total % 10;
  const s = Math.floor(total / 10) % 60;
  const m = Math.floor(total / 600) % 60;
  const h = Math.floor(total / 36000);
  const two = (n) => String(n).padStart(2, '0');
  const base = h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
  return tenths ? `${base},${d}` : base;
}

/** Admite coma o punto decimal. Devuelve NaN si el texto está vacío o no es un número. */
export function parseNumber(text) {
  const clean = String(text ?? '').trim().replace(',', '.');
  return /^-?(\d+(\.\d*)?|\.\d+)$/.test(clean) ? Number(clean) : NaN;
}

export function formatNumber(value, decimals = 2) {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: decimals, useGrouping: 'always' }).format(value);
}
