// Coordenadas, dónde aparqué y velocímetro.
import { T, fill } from '../texts.js';
import { toDms, distanceMeters, bearing, cardinal, addFix, emptyTrip } from '../core/geo.js';
import { formatNumber } from '../core/calc.js';
import { h, button, card, note, row, reading, field, status, confirmDialog } from '../dom.js';
import { watchPosition, watchHeading, keepAwake } from '../device.js';
import { activation, svg } from './common.js';

const meters = (m) => (m < 1000 ? `${Math.round(m)} m` : `${formatNumber(m / 1000, 2)} km`);
const dateTime = (iso) => new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Madrid' }).format(new Date(iso));

/** Activa el GPS y resuelve con la primera lectura; las siguientes llegan a `onFix`. */
function startGps(signal, message, onFix) {
  return new Promise((resolve, reject) => {
    let first = true;
    watchPosition(signal, (fix) => {
      message.info('');
      onFix(fix);
      if (first) { first = false; resolve(); }
    }, (error) => {
      if (first) reject(error);
      else message.error(error.message);
    });
    message.info(T.coords.searching);
  });
}

export function coordenadas(root, { signal }) {
  const t = T.coords;
  const lat = reading(t.lat);
  const lon = reading(t.lon);
  const accuracy = reading(t.accuracy);
  const altitude = reading(t.altitude);
  const dms = reading(t.dms);
  const copied = status();
  let text = '';
  const copy = button(T.common.copy, async () => {
    try {
      await navigator.clipboard.writeText(text);
      copied.info(T.common.copied);
    } catch (error) {
      console.warn(error);
      copied.error(text);
    }
  }, { ic: 'copy', disabled: true });
  const share = button(T.common.share, () => navigator.share({ text }).catch((error) => console.warn(error)), { ic: 'share', disabled: true, hidden: !navigator.share });
  const access = activation((message) => startGps(signal, message, (fix) => {
    lat.set(fix.lat.toFixed(6));
    lon.set(fix.lon.toFixed(6));
    accuracy.set(`± ${Math.round(fix.accuracy)} m`);
    altitude.set(fix.altitude == null ? '—' : `${Math.round(fix.altitude)} m`);
    dms.set(`${toDms(fix.lat, 'N', 'S')}  ${toDms(fix.lon, 'E', 'O')}`);
    text = fill(t.message, { lat: fix.lat.toFixed(6), lon: fix.lon.toFixed(6), accuracy: Math.round(fix.accuracy) });
    copy.disabled = false;
    share.disabled = false;
  }));
  root.append(note(t.note), access.el, card(lat.el, lon.el, accuracy.el, altitude.el, dms.el), row(copy, share), copied.el, note(t.emergency));
}

export function aparcar(root, { signal, store }) {
  const t = T.parking;
  const body = h('div', {});
  let view = new AbortController();
  signal.addEventListener('abort', () => view.abort());

  function render() {
    view.abort();
    view = new AbortController();
    const parking = store.data.parking;
    body.replaceChildren(...(parking ? savedView(parking) : [h('p', { class: 'note' }, t.empty)]), saveBlock());
  }

  function saveBlock() {
    const noteInput = field(t.noteLabel, { inputmode: 'text', maxlength: '200' });
    const scope = view.signal;
    const access = activation(async (message) => {
      const attempt = new AbortController();
      scope.addEventListener('abort', () => attempt.abort());
      try {
        const fix = await new Promise((resolve, reject) => {
          let best = null;
          const finish = () => resolve(best);
          // Se queda con la lectura más precisa de los primeros segundos.
          watchPosition(attempt.signal, (f) => {
            if (!best) setTimeout(finish, 4000);
            if (!best || f.accuracy < best.accuracy) best = f;
            if (best.accuracy <= 8) finish();
          }, reject);
          message.info(t.saving);
        });
        if (scope.aborted) return;
        await store.update((d) => {
          d.parking = { lat: fix.lat, lon: fix.lon, accuracy: Math.round(fix.accuracy), at: new Date().toISOString(), note: noteInput.input.value.trim() };
        });
        render();
      } finally {
        attempt.abort();
      }
    }, t.save);
    return card(noteInput.el, access.el);
  }

  function savedView(parking) {
    const distance = reading(t.distance);
    const direction = reading(t.direction);
    const arrow = svg('svg', { viewBox: '0 0 100 100', class: 'dial small', role: 'img', 'aria-label': t.arrow },
      svg('circle', { cx: '50', cy: '50', r: '46' }), svg('path', { d: 'M50 12 L68 66 L50 56 L32 66 Z', class: 'needle' }));
    arrow.setAttribute('hidden', '');
    let target = null;
    let heading = null;
    const turn = () => {
      if (target === null || heading === null) return;
      arrow.removeAttribute('hidden');
      arrow.querySelector('path').setAttribute('transform', `rotate(${target - heading} 50 50)`);
    };
    const scope = view.signal;
    const access = activation(async (message) => {
      // La brújula se pide primero: iOS exige que sea dentro de la pulsación. Sin ella se muestra solo el rumbo.
      const compass = watchHeading(scope, (deg) => { heading = deg; turn(); }).catch((error) => console.warn(error));
      await Promise.all([compass, startGps(scope, message, (fix) => {
        target = bearing(fix, parking);
        distance.set(meters(distanceMeters(fix, parking)));
        direction.set(fill(t.directionText, { deg: Math.round(target) % 360, cardinal: cardinal(target) }));
        turn();
      })]);
      keepAwake(scope);
    }, t.find);
    return [
      card(
        h('h2', {}, t.saved),
        h('p', { class: 'note' }, fill(t.savedAt, { date: parking.at ? dateTime(parking.at) : '—', accuracy: parking.accuracy })),
        parking.note && h('p', {}, parking.note),
        distance.el, direction.el, arrow, access.el,
      ),
      row(button(t.remove, async () => {
        if (!(await confirmDialog(t.confirmRemove, t.removeAction))) return;
        await store.update((d) => { d.parking = null; });
        render();
      }, { danger: true, ic: 'trash' })),
    ];
  }

  root.append(note(t.note), body);
  render();
}

export function velocimetro(root, { signal }) {
  const t = T.speed;
  let trip = emptyTrip();
  const speed = reading(t.speed);
  speed.el.classList.add('big');
  const max = reading(t.max);
  const distance = reading(t.distance);
  const accuracy = reading(t.accuracy);
  const show = () => {
    speed.set(String(Math.round(trip.speed * 3.6)));
    max.set(String(Math.round(trip.max * 3.6)));
    distance.set(formatNumber(trip.meters / 1000, 2));
  };
  const access = activation(async (message) => {
    await startGps(signal, message, (fix) => {
      trip = addFix(trip, fix);
      accuracy.set(`± ${Math.round(fix.accuracy)} m`);
      show();
    });
    keepAwake(signal);
  });
  root.append(note(t.note), access.el, card(speed.el, max.el, distance.el, accuracy.el), row(button(T.common.reset, () => {
    trip = emptyTrip();
    show();
  })));
  show();
}
