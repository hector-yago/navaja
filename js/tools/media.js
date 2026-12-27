// Lupa, medidor de luz, metro y sonómetro.
import { T } from '../texts.js';
import { rms, decibels, brightness, cameraElevation, groundDistance, objectHeight } from '../core/signal.js';
import { formatNumber, parseNumber } from '../core/calc.js';
import { h, button, card, note, row, reading, field, select, status } from '../dom.js';
import { openCamera, openMicrophone, setTorch, watchMotion, keepAwake } from '../device.js';
import { activation, meter, svg } from './common.js';

export function lupa(root, { signal }) {
  const t = T.magnifier;
  const video = h('video', { class: 'view', 'aria-label': t.view });
  const slider = h('input', { type: 'range', id: 'zoom', min: '1', max: '6', step: '0.5', value: '2' });
  let track = null;
  let lit = false;
  const zoom = () => { video.style.transform = `scale(${slider.value})`; };
  slider.addEventListener('input', zoom);
  const freeze = button(t.freeze, () => {
    if (video.paused) video.play();
    else video.pause();
    freeze.querySelector('span').textContent = video.paused ? t.unfreeze : t.freeze;
  }, { disabled: true });
  const led = button(T.torch.ledOn, async () => {
    if (await setTorch(track, !lit)) {
      lit = !lit;
      led.querySelector('span').textContent = lit ? T.torch.ledOff : T.torch.ledOn;
    } else led.disabled = true;
  }, { hidden: true, ic: 'flashlight' });
  const access = activation(async () => {
    track = await openCamera(signal, video);
    zoom();
    keepAwake(signal);
    freeze.disabled = false;
    led.hidden = !track.getCapabilities?.().torch;
  });
  root.append(access.el, h('div', { class: 'viewport' }, video), h('div', { class: 'field' }, h('label', { for: 'zoom' }, t.zoom), slider), row(freeze, led));
}

export function luz(root, { signal }) {
  const t = T.light;
  const value = reading(t.value);
  const bar = meter(t.meter, 100);
  const video = h('video', { class: 'view', 'aria-label': T.magnifier.view });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const access = activation(async () => {
    await openCamera(signal, video);
    const g = canvas.getContext('2d', { willReadFrequently: true });
    const interval = setInterval(() => {
      g.drawImage(video, 0, 0, 32, 32);
      const level = brightness(g.getImageData(0, 0, 32, 32).data);
      value.set(String(Math.round(level)));
      bar.set(level);
    }, 300);
    signal.addEventListener('abort', () => clearInterval(interval));
    keepAwake(signal);
  });
  root.append(note(t.note), access.el, card(value.el, bar.el), h('div', { class: 'viewport short' }, video));
}

export function sonometro(root, { signal, store }) {
  const t = T.sound;
  const now = reading(t.now);
  now.el.classList.add('big');
  const avg = reading(t.avg);
  const max = reading(t.max);
  const offset = reading(t.offset);
  const bar = meter(t.meter, 130);
  let stats = { sum: 0, n: 0, max: 0 };
  const showOffset = () => offset.set(String(store.data.calibration.soundOffset));
  const change = (delta) => store.update((d) => { d.calibration.soundOffset += delta; }).then(showOffset);
  const access = activation(async () => {
    const analyser = await openMicrophone(signal);
    const samples = new Float32Array(analyser.fftSize);
    const interval = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      const db = decibels(rms(samples), store.data.calibration.soundOffset);
      // La media se calcula sobre la energía, no sobre los decibelios.
      stats = { sum: stats.sum + 10 ** (db / 10), n: stats.n + 1, max: Math.max(stats.max, db) };
      now.set(String(Math.round(db)));
      avg.set(String(Math.round(10 * Math.log10(stats.sum / stats.n))));
      max.set(String(Math.round(stats.max)));
      bar.set(db);
    }, 200);
    signal.addEventListener('abort', () => clearInterval(interval));
    keepAwake(signal);
  });
  root.append(
    note(t.note), access.el,
    card(now.el, bar.el, avg.el, max.el),
    card(offset.el, row(button(t.less, () => change(-1)), button(t.more, () => change(1)))),
    row(button(T.common.reset, () => { stats = { sum: 0, n: 0, max: 0 }; })),
  );
  showOffset();
}

const CARD_MM = 53.98; // alto de una tarjeta bancaria (ISO/IEC 7810 ID-1)
const RULER_MM = 90;

function screenRuler(signal, store) {
  const t = T.ruler;
  let px = store.data.calibration.pxPerMm;
  const length = reading(t.length);
  const slider = h('input', { type: 'range', id: 'cursor', min: '0', max: String(RULER_MM), step: '0.5', value: '30' });
  const holder = h('div', { class: 'ruler-holder' });
  let line = null;

  function move() {
    const mm = Number(slider.value);
    line.setAttribute('y1', String(mm * px + 10));
    line.setAttribute('y2', String(mm * px + 10));
    length.set(`${formatNumber(mm, 1)} mm`);
  }
  function draw() {
    const height = RULER_MM * px + 20;
    const ruler = svg('svg', { width: '120', height: String(height), class: 'ruler', 'aria-hidden': 'true' });
    for (let mm = 0; mm <= RULER_MM; mm++) {
      const y = String(mm * px + 10);
      const size = mm % 10 === 0 ? 34 : mm % 5 === 0 ? 24 : 14;
      ruler.append(svg('line', { x1: '0', x2: String(size), y1: y, y2: y }));
      if (mm % 10 === 0) {
        const text = svg('text', { x: '40', y: String(mm * px + 15) });
        text.textContent = String(mm / 10);
        ruler.append(text);
      }
    }
    line = svg('line', { x1: '0', x2: '120', class: 'cursor' });
    ruler.append(line);
    holder.replaceChildren(ruler);
    move();
  }
  slider.addEventListener('input', move);

  const scale = h('input', { type: 'range', id: 'scale', min: '4', max: '9', step: '0.02', value: String(px) });
  const saved = status();
  const help = note(t.calibrateNote);
  scale.addEventListener('input', () => {
    px = Number(scale.value);
    slider.value = String(CARD_MM);
    draw();
  });
  const panel = h('details', {},
    h('summary', {}, t.calibrate), help,
    h('div', { class: 'field' }, h('label', { for: 'scale' }, t.calibrate), scale),
    button(t.cardDone, async () => {
      await store.update((d) => { d.calibration.pxPerMm = px; });
      saved.info(t.calibrated);
    }),
    saved.el);

  draw();
  return [note(t.rulerNote), card(length.el, h('div', { class: 'field' }, h('label', { for: 'cursor' }, t.cursor), slider), holder), card(panel)];
}

function cameraMeasure(signal) {
  const t = T.ruler;
  const video = h('video', { class: 'view', 'aria-label': T.magnifier.view });
  const height = field(t.phoneHeight, { value: '140' });
  const distance = reading(t.distance);
  const size = reading(t.height);
  const message = status();
  let elevation = null;
  let base = null;
  const phone = () => parseNumber(height.input.value) / 100;
  const meters = (m) => `${formatNumber(m, 2)} m`;

  const markBase = button(t.markBase, () => {
    size.set('—');
    base = null;
    distance.set('—');
    if (!(phone() > 0)) return message.error(t.needHeight);
    base = groundDistance(phone(), elevation);
    if (base === null) return message.error(t.badAim);
    message.info('');
    distance.set(meters(base));
  }, { primary: true, disabled: true });
  const markTop = button(t.markTop, () => {
    if (base === null) return message.error(t.needBase);
    const out = objectHeight(phone(), base, elevation);
    if (out === null) return message.error(t.badTop);
    message.info('');
    size.set(meters(out));
  }, { disabled: true });

  const access = activation(async (info) => {
    // El permiso de movimiento va primero para que iOS lo pida dentro de la pulsación.
    await watchMotion(signal, ({ u }) => {
      const now = cameraElevation(u);
      // Suavizado para que la marca no dependa del temblor de la mano.
      elevation = elevation === null ? now : elevation * 0.8 + now * 0.2;
    });
    await openCamera(signal, video);
    keepAwake(signal);
    markBase.disabled = false;
    markTop.disabled = false;
    info.info('');
  });
  return [
    note(t.cameraNote), height.el, access.el,
    h('div', { class: 'viewport aim' }, video, h('span', { class: 'crosshair', 'aria-hidden': 'true' })),
    row(markBase, markTop), message.el, card(distance.el, size.el),
  ];
}

export function metro(root, { signal, store }) {
  const t = T.ruler;
  const body = h('div', {});
  let view = null;
  const show = (mode) => {
    view?.abort();
    view = new AbortController();
    body.replaceChildren(...(mode === 'camera' ? cameraMeasure(view.signal) : screenRuler(view.signal, store)));
  };
  signal.addEventListener('abort', () => view?.abort());
  const mode = select(t.mode, [['ruler', t.ruler], ['camera', t.camera]], () => show(mode.input.value));
  root.append(mode.el, body);
  show('ruler');
}
