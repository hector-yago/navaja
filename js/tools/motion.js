// Brújula, nivel, inclinómetro, detector de golpes y vibrómetro.
import { T, fill } from '../texts.js';
import { cardinal } from '../core/geo.js';
import { formatNumber } from '../core/calc.js';
import { flatTilt, edgeAngle, longEdgeAngle, slopePercent, rms, dominantFrequency } from '../core/signal.js';
import { h, button, card, note, row, reading, select } from '../dom.js';
import { watchMotion, watchHeading, keepAwake, audioContext, beep } from '../device.js';
import { activation, svg } from './common.js';

export function brujula(root, { signal }) {
  const t = T.compass;
  const heading = reading(t.heading);
  const rose = svg('g', {},
    ...['N', 'E', 'S', 'O'].map((letter, i) => {
      const text = svg('text', { x: '100', y: '34', transform: `rotate(${i * 90} 100 100)`, class: letter === 'N' ? 'north' : '' });
      text.textContent = letter;
      return text;
    }),
    ...Array.from({ length: 24 }, (_, i) => svg('line', { x1: '100', y1: '8', x2: '100', y2: '16', transform: `rotate(${i * 15} 100 100)` })),
  );
  const dial = svg('svg', { viewBox: '0 0 200 200', class: 'dial', 'aria-hidden': 'true' },
    svg('circle', { cx: '100', cy: '100', r: '94' }), rose, svg('path', { d: 'M100 40 L108 100 L92 100 Z', class: 'needle' }));
  const access = activation(async (message) => {
    await watchHeading(signal, (deg) => {
      message.info('');
      rose.setAttribute('transform', `rotate(${-deg} 100 100)`);
      heading.set(`${Math.round(deg) % 360}° ${cardinal(deg)}`);
    });
    keepAwake(signal);
    message.info(T.common.waiting);
  });
  root.append(note(t.note), access.el, card(dial, heading.el));
}

export function nivel(root, { signal, store }) {
  const t = T.level;
  let u = null;
  const mode = select(t.mode, [['flat', t.flat], ['edge', t.edge]], () => draw());
  const bubble = svg('circle', { cx: '100', cy: '100', r: '14', class: 'bubble' });
  const scene = svg('svg', { viewBox: '0 0 200 200', class: 'dial', 'aria-hidden': 'true' },
    svg('circle', { cx: '100', cy: '100', r: '94' }), svg('circle', { cx: '100', cy: '100', r: '18' }),
    svg('line', { x1: '6', y1: '100', x2: '194', y2: '100' }), svg('line', { x1: '100', y1: '6', x2: '100', y2: '194' }), bubble);
  const first = reading(t.side);
  const second = reading(t.long);
  const verdict = h('p', { class: 'result', 'aria-live': 'polite' });
  const clamp = (v) => Math.max(-80, Math.min(80, v));
  const current = () => (mode.input.value === 'flat' ? flatTilt(u) : { edge: edgeAngle(u) });

  function draw() {
    const flat = mode.input.value === 'flat';
    first.el.querySelector('.label').textContent = flat ? t.side : t.angle;
    second.el.hidden = !flat;
    if (!u) return;
    const c = store.data.calibration;
    const x = flat ? current().x - c.levelX : current().edge - c.edge;
    const y = flat ? current().y - c.levelY : 0;
    // La burbuja se desplaza hacia el lado que está más alto (6 unidades por grado).
    bubble.setAttribute('cx', String(100 + clamp(x * 6)));
    bubble.setAttribute('cy', String(100 - clamp(y * 6)));
    first.set(`${formatNumber(x, 1)}°`);
    second.set(`${formatNumber(y, 1)}°`);
    const ok = Math.hypot(x, y) < 0.5;
    const text = ok ? t.level : t.tilted;
    if (verdict.textContent !== text) verdict.textContent = text;
    bubble.classList.toggle('ok', ok);
  }

  const access = activation(async (message) => {
    await watchMotion(signal, (sample) => { u = sample.u; message.info(''); draw(); });
    keepAwake(signal);
    message.info(T.common.waiting);
  });
  const calibrate = (values) => store.update((d) => Object.assign(d.calibration, values)).then(draw);
  root.append(
    note(t.note), access.el,
    card(mode.el, scene, first.el, second.el, verdict),
    row(
      button(T.common.calibrate, () => {
        if (!u) return;
        const now = current();
        calibrate(mode.input.value === 'flat' ? { levelX: now.x, levelY: now.y } : { edge: now.edge });
      }),
      button(T.common.clearCalibration, () => calibrate(mode.input.value === 'flat' ? { levelX: 0, levelY: 0 } : { edge: 0 })),
    ),
  );
  draw();
}

export function inclinometro(root, { signal }) {
  const t = T.inclinometer;
  let held = false;
  const angle = reading(t.angle);
  const slope = reading(t.slope);
  const hold = button(t.hold, () => {
    held = !held;
    hold.querySelector('span').textContent = held ? t.release : t.hold;
    hold.setAttribute('aria-pressed', String(held));
  });
  const access = activation(async (message) => {
    await watchMotion(signal, ({ u }) => {
      message.info('');
      if (held) return;
      const deg = longEdgeAngle(u);
      const percent = slopePercent(deg);
      angle.set(`${formatNumber(deg, 1)}°`);
      slope.set(percent === null ? '—' : `${formatNumber(percent, 1)} %`);
    });
    keepAwake(signal);
    message.info(T.common.waiting);
  });
  root.append(note(t.note), access.el, card(angle.el, slope.el), row(hold));
}

export function golpes(root, { signal }) {
  const t = T.knocks;
  const count = reading(t.count);
  const threshold = select(t.threshold, Object.entries(t.levels));
  threshold.input.value = '2.5';
  const empty = h('p', { class: 'note' }, t.empty);
  const list = h('ul', { class: 'log' });
  let total = 0;
  let quietUntil = 0;
  let audio = null;
  count.set('0');
  const access = activation(async (message) => {
    audio = audioContext(signal);
    const started = performance.now();
    await watchMotion(signal, ({ a }) => {
      if (!a) return;
      const force = Math.hypot(a.x, a.y, a.z);
      const now = performance.now();
      // Margen inicial para soltar el móvil sin que cuente.
      if (now - started < 2000 || now < quietUntil || force < Number(threshold.input.value)) return;
      quietUntil = now + 800;
      total += 1;
      count.set(String(total));
      beep(audio, { frequency: 1200, seconds: 0.25 });
      empty.hidden = true;
      const time = new Intl.DateTimeFormat('es-ES', { timeStyle: 'medium', timeZone: 'Europe/Madrid' }).format(new Date());
      list.prepend(h('li', {}, fill(t.entry, { time, force: formatNumber(force, 1) })));
      if (list.children.length > 20) list.lastChild.remove();
    });
    keepAwake(signal);
    message.info(t.armed);
  }, T.common.start);
  root.append(note(t.note), card(threshold.el, access.el, count.el), card(h('h2', {}, t.log), empty, list));
}

export function vibrometro(root, { signal }) {
  const t = T.vibration;
  const now = reading(t.now);
  const peak = reading(t.peak);
  const freq = reading(t.freq);
  const canvas = h('canvas', { width: '600', height: '160', class: 'chart', role: 'img', 'aria-label': t.chart });
  let series = [];
  let max = 0;
  let painted = 0;
  const units = (v) => `${formatNumber(v, 2)} m/s²`;

  function paint() {
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.strokeStyle = getComputedStyle(canvas).color;
    g.lineWidth = 2;
    g.beginPath();
    const top = Math.max(1, ...series.map((p) => p.magnitude));
    series.forEach((p, i) => g.lineTo((i / 180) * canvas.width, canvas.height - 4 - (p.magnitude / top) * (canvas.height - 8)));
    g.stroke();
  }

  const access = activation(async (message) => {
    await watchMotion(signal, ({ a, t: time }) => {
      if (!a) return;
      message.info('');
      // Eje vertical del móvil apoyado para la frecuencia; módulo para la intensidad.
      series.push({ t: time, v: a.z, magnitude: Math.hypot(a.x, a.y, a.z) });
      if (series.length > 180) series.shift();
      if (time - painted < 150) return;
      painted = time;
      const level = rms(series.slice(-60).map((p) => p.magnitude));
      max = Math.max(max, ...series.slice(-12).map((p) => p.magnitude));
      now.set(units(level));
      peak.set(units(max));
      const hz = level > 0.15 ? dominantFrequency(series.slice(-120)) : null;
      freq.set(hz === null ? '—' : `${formatNumber(hz, 1)} Hz`);
      paint();
    });
    keepAwake(signal);
    message.info(T.common.waiting);
  });
  root.append(note(t.note), access.el, card(now.el, peak.el, freq.el, canvas), row(button(T.common.reset, () => {
    series = [];
    max = 0;
    peak.set(units(0));
    paint();
  })));
}
