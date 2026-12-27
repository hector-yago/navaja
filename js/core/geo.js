// Geografía pura: distancias, rumbos y acumulación de recorrido.
const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;

export function distanceMeters(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Rumbo inicial de `a` a `b` en grados (0 = norte). */
export function bearing(a, b) {
  const dLon = rad(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
export const cardinal = (deg) => CARDINALS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** Grados decimales → «40° 25' 12,3" N». */
export function toDms(value, positive, negative) {
  const tenths = Math.round(Math.abs(value) * 36000);
  const d = Math.floor(tenths / 36000);
  const m = Math.floor((tenths % 36000) / 600);
  const s = ((tenths % 600) / 10).toFixed(1).replace('.', ',');
  return `${d}° ${m}' ${s}" ${value < 0 ? negative : positive}`;
}

export const emptyTrip = () => ({ last: null, meters: 0, speed: 0, max: 0 });

/**
 * Añade una lectura GPS {lat, lon, accuracy, speed (m/s o null), time (ms)} al recorrido.
 * Se ignoran las lecturas poco precisas y los movimientos menores que el error del GPS.
 */
export function addFix(trip, fix) {
  if (!(fix.accuracy <= 40)) return trip;
  if (!trip.last) return { ...trip, last: fix, speed: fix.speed > 0 ? fix.speed : 0 };
  const moved = distanceMeters(trip.last, fix);
  const seconds = (fix.time - trip.last.time) / 1000;
  const significant = moved >= Math.max(5, fix.accuracy / 2);
  let speed = fix.speed;
  if (speed == null || !(speed >= 0)) speed = significant && seconds > 0 ? moved / seconds : 0;
  if (speed < 0.5) speed = 0;
  return {
    last: significant ? fix : trip.last,
    meters: trip.meters + (significant ? moved : 0),
    speed,
    max: Math.max(trip.max, speed),
  };
}
