// Matemática pura de sensores. El vector `u` apunta hacia arriba en ejes del móvil:
// x = hacia la derecha de la pantalla, y = hacia el borde superior, z = saliendo de la pantalla.
const deg = (r) => (r * 180) / Math.PI;

export function normalize(u) {
  const n = Math.hypot(u.x, u.y, u.z);
  return n > 0 ? { x: u.x / n, y: u.y / n, z: u.z / n } : null;
}

/** Móvil tumbado: inclinación lateral (x, + si sube el lado derecho) y longitudinal (y, + si sube el borde superior). */
export function flatTilt(u) {
  const n = normalize(u);
  return n && { x: deg(Math.asin(n.x)), y: deg(Math.asin(n.y)) };
}

/** Móvil de canto, mirando la pantalla: giro respecto al borde más cercano a la horizontal. */
export function edgeAngle(u) {
  const roll = deg(Math.atan2(u.x, u.y));
  const nearest = Math.round(roll / 90) * 90;
  return roll - nearest;
}

/** Inclinación (0–90°) de un lado largo del móvil apoyado, con la pantalla hacia quien mide. */
export const longEdgeAngle = (u) => deg(Math.atan2(Math.abs(u.y), Math.abs(u.x)));

/** Pendiente en % para un ángulo en grados; null cerca de la vertical. */
export const slopePercent = (angle) => (Math.abs(angle) < 89 ? Math.tan((angle * Math.PI) / 180) * 100 : null);

/** Elevación de la cámara trasera sobre el horizonte, en grados (negativa si mira al suelo). */
export function cameraElevation(u) {
  const n = normalize(u);
  return n && deg(Math.asin(-n.z));
}

/** Distancia horizontal hasta un punto del suelo visto con esa elevación desde `height` metros. */
export function groundDistance(height, elevation) {
  if (!(height > 0) || !(elevation < -2 && elevation > -88)) return null;
  return height / Math.tan((-elevation * Math.PI) / 180);
}

/** Altura del punto que se ve con `elevation` a `distance` metros, desde `height` metros. */
export function objectHeight(height, distance, elevation) {
  if (!(height > 0) || !(distance > 0) || !(Math.abs(elevation) < 85)) return null;
  return height + distance * Math.tan((elevation * Math.PI) / 180);
}

export function rms(samples) {
  if (!samples.length) return 0;
  return Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
}

/** Decibelios orientativos: nivel digital (dBFS) más el ajuste del usuario. */
export function decibels(amplitude, offset) {
  return Math.max(0, 20 * Math.log10(Math.max(amplitude, 1e-6)) + offset);
}

/** Frecuencia principal aproximada por cruces por cero de una serie de {t (ms), v}. */
export function dominantFrequency(series) {
  if (series.length < 8) return null;
  const mean = series.reduce((s, p) => s + p.v, 0) / series.length;
  let crossings = 0;
  for (let i = 1; i < series.length; i++) {
    if (series[i - 1].v - mean < 0 !== series[i].v - mean < 0) crossings++;
  }
  const seconds = (series.at(-1).t - series[0].t) / 1000;
  return seconds > 0 ? crossings / 2 / seconds : null;
}

/** Brillo medio (0–100) de píxeles RGBA. */
export function brightness(rgba) {
  let sum = 0;
  for (let i = 0; i < rgba.length; i += 4) sum += 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
  return rgba.length ? (sum / (rgba.length / 4) / 255) * 100 : 0;
}
