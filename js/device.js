// Acceso al hardware. Todo se libera al abortarse `signal` (al salir de la herramienta).
import { T } from './texts.js';

/** iOS exige pedir el permiso desde una pulsación. */
async function askPermission(type) {
  if (typeof type?.requestPermission !== 'function') return;
  let result;
  try {
    result = await type.requestPermission();
  } catch {
    result = 'denied';
  }
  if (result !== 'granted') throw new Error(T.errors.motionDenied);
}

/** Llama a `onSample({u, a, t})`: u = vertical hacia arriba con gravedad, a = aceleración sin gravedad. */
export async function watchMotion(signal, onSample) {
  if (!('DeviceMotionEvent' in window)) throw new Error(T.errors.noMotion);
  await askPermission(window.DeviceMotionEvent);
  // iOS entrega el vector de gravedad con el signo contrario al estándar.
  const sign = navigator.vendor.startsWith('Apple') ? -1 : 1;
  window.addEventListener('devicemotion', (e) => {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x == null) return;
    const a = e.acceleration;
    onSample({
      u: { x: sign * g.x, y: sign * g.y, z: sign * g.z },
      a: a && a.x != null ? { x: a.x, y: a.y, z: a.z } : null,
      t: e.timeStamp,
    });
  }, { signal });
}

/** Llama a `onHeading(grados)` con 0 = norte. */
export async function watchHeading(signal, onHeading) {
  if (!('DeviceOrientationEvent' in window)) throw new Error(T.errors.noCompass);
  await askPermission(window.DeviceOrientationEvent);
  const handle = (e) => {
    if (Number.isFinite(e.webkitCompassHeading)) onHeading(e.webkitCompassHeading);
    else if (e.absolute && e.alpha != null) onHeading((360 - e.alpha) % 360);
  };
  window.addEventListener('deviceorientation', handle, { signal });
  window.addEventListener('deviceorientationabsolute', handle, { signal });
}

export function watchPosition(signal, onFix, onError) {
  if (!navigator.geolocation) return onError(new Error(T.errors.noGeo));
  const id = navigator.geolocation.watchPosition(
    ({ coords, timestamp }) => onFix({
      lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy,
      altitude: coords.altitude, speed: coords.speed, heading: coords.heading, time: timestamp,
    }),
    (e) => onError(new Error(e.code === 1 ? T.errors.geoDenied : T.errors.geoSignal)),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 },
  );
  signal.addEventListener('abort', () => navigator.geolocation.clearWatch(id));
}

async function media(signal, constraints, message) {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia(constraints);
  } catch {
    throw new Error(message);
  }
  const stop = () => stream.getTracks().forEach((t) => t.stop());
  if (signal.aborted) stop();
  else signal.addEventListener('abort', stop);
  return stream;
}

export async function openCamera(signal, video) {
  const stream = await media(signal, { video: { facingMode: 'environment' }, audio: false }, T.errors.camera);
  const track = stream.getVideoTracks()[0];
  if (video) {
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play().catch(() => { if (!signal.aborted) throw new Error(T.errors.camera); });
  }
  return track;
}

/** Enciende o apaga el LED. Devuelve false si el dispositivo no lo permite. */
export async function setTorch(track, on) {
  if (!track.getCapabilities?.().torch) return false;
  try {
    await track.applyConstraints({ advanced: [{ torch: on }] });
    return true;
  } catch {
    return false;
  }
}

export function audioContext(signal) {
  const Ctx = window.AudioContext ?? window.webkitAudioContext;
  const ctx = new Ctx();
  ctx.resume();
  signal?.addEventListener('abort', () => ctx.close());
  return ctx;
}

export async function openMicrophone(signal) {
  const ctx = audioContext(signal); // se crea dentro de la pulsación
  const stream = await media(signal, { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }, T.errors.mic);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  ctx.createMediaStreamSource(stream).connect(analyser);
  return analyser;
}

export function beep(ctx, { frequency = 880, seconds = 0.2, at = 0 } = {}) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = frequency;
  gain.gain.value = 0.3;
  osc.connect(gain).connect(ctx.destination);
  osc.start(ctx.currentTime + at);
  osc.stop(ctx.currentTime + at + seconds);
}

/** Evita que la pantalla se apague mientras `signal` siga activa. */
export function keepAwake(signal) {
  let lock = null;
  const request = async () => {
    if (signal.aborted || document.visibilityState !== 'visible') return;
    try {
      lock = await navigator.wakeLock?.request('screen');
      if (signal.aborted) await lock?.release();
    } catch (error) {
      console.warn('No se pudo mantener la pantalla encendida', error);
    }
  };
  document.addEventListener('visibilitychange', request, { signal });
  signal.addEventListener('abort', () => lock?.release());
  request();
}
