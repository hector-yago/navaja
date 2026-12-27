// Cronómetro y temporizador, linterna, luz SOS y generador de tonos.
import { T, fill } from '../texts.js';
import { formatDuration, parseNumber, sosPattern } from '../core/calc.js';
import { h, button, card, note, row, field, select, status } from '../dom.js';
import { openCamera, setTorch, audioContext, beep, keepAwake } from '../device.js';

// El cronómetro y el temporizador siguen contando aunque se cambie de herramienta.
const watch = { startedAt: null, elapsed: 0, laps: [] };
const timer = { endsAt: null, remaining: null, audio: null, alarm: null, finished: false };
const watchTime = () => watch.elapsed + (watch.startedAt === null ? 0 : Date.now() - watch.startedAt);

// La alarma se programa aparte de la pantalla para que suene aunque se esté en otra herramienta.
function ring() {
  Object.assign(timer, { endsAt: null, remaining: null, finished: true });
  for (let i = 0; i < 6; i++) beep(timer.audio, { frequency: 1000, seconds: 0.3, at: i * 0.5 });
}

export function cronometro(root, { signal }) {
  const t = T.time;
  const clock = h('p', { class: 'clock', role: 'timer' });
  const laps = h('ol', { class: 'log', 'aria-label': t.laps, reversed: true });
  const toggle = button('', () => {
    if (watch.startedAt === null) watch.startedAt = Date.now();
    else { watch.elapsed = watchTime(); watch.startedAt = null; }
    draw();
  }, { primary: true });
  const lap = button(t.lap, () => {
    watch.laps.unshift(watchTime());
    drawLaps();
  });
  const clear = button(T.common.reset, () => {
    Object.assign(watch, { startedAt: null, elapsed: 0, laps: [] });
    drawLaps();
    draw();
  });
  const drawLaps = () => laps.replaceChildren(...watch.laps.map((ms, i) => h('li', {}, fill(t.lapEntry, { n: watch.laps.length - i, time: formatDuration(ms) }))));

  const minutes = field(t.minutes, { value: '5', inputmode: 'numeric' });
  const seconds = field(t.seconds, { value: '0', inputmode: 'numeric' });
  const left = h('p', { class: 'clock', role: 'timer' });
  const done = status();
  const timerToggle = button('', () => {
    if (timer.endsAt !== null) {
      clearTimeout(timer.alarm);
      timer.remaining = timer.endsAt - Date.now();
      timer.endsAt = null;
    } else {
      let ms = timer.remaining;
      if (ms === null) ms = ((parseNumber(minutes.input.value) || 0) * 60 + (parseNumber(seconds.input.value) || 0)) * 1000;
      if (!(ms > 0)) return done.error(T.common.invalid);
      done.info('');
      timer.audio ??= audioContext();
      timer.audio.resume();
      timer.endsAt = Date.now() + ms;
      timer.remaining = null;
      timer.finished = false;
      timer.alarm = setTimeout(ring, ms);
    }
    draw();
  }, { primary: true });
  const timerClear = button(T.common.reset, () => {
    clearTimeout(timer.alarm);
    Object.assign(timer, { endsAt: null, remaining: null, finished: false });
    draw();
  });

  function draw() {
    const running = watch.startedAt !== null;
    clock.textContent = formatDuration(watchTime());
    toggle.querySelector('span').textContent = running ? T.common.pause : watch.elapsed ? T.common.resume : t.startStopwatch;
    lap.disabled = !running;
    const message = timer.finished ? t.done : '';
    if (!done.el.classList.contains('error') && done.el.textContent !== message) done.info(message);
    const pending = timer.endsAt !== null ? timer.endsAt - Date.now() : timer.remaining;
    left.textContent = pending === null ? '' : formatDuration(pending, { tenths: false });
    timerToggle.querySelector('span').textContent = timer.endsAt !== null ? T.common.pause : timer.remaining !== null ? T.common.resume : t.startTimer;
  }

  const interval = setInterval(draw, 100);
  signal.addEventListener('abort', () => clearInterval(interval));
  keepAwake(signal);
  root.append(
    card(h('h2', {}, t.stopwatch), clock, row(toggle, lap, clear), laps),
    card(h('h2', {}, t.timer), note(t.note), minutes.el, seconds.el, left, row(timerToggle, timerClear), done.el),
  );
  drawLaps();
  draw();
}

/** Capa a pantalla completa de un color, con un botón para cerrarla. */
function screenLight(signal, color, label, onClose) {
  const layer = h('div', { class: `screen-light ${color}`, role: 'dialog', 'aria-label': label });
  const close = () => { layer.remove(); onClose?.(); };
  const control = button(label, close);
  layer.append(control);
  signal.addEventListener('abort', close, { once: true });
  document.body.append(layer);
  control.focus();
  return { layer, close };
}

export function linterna(root, { signal }) {
  const t = T.torch;
  const message = status();
  let track = null;
  let lit = false;
  const led = button(t.ledOn, async () => {
    led.disabled = true;
    try {
      track ??= await openCamera(signal);
      if (await setTorch(track, !lit)) {
        lit = !lit;
        led.querySelector('span').textContent = lit ? t.ledOff : t.ledOn;
        if (!lit) { track.stop(); track = null; }
        message.info('');
      } else {
        track.stop();
        track = null;
        message.error(t.noLed);
      }
    } catch (error) {
      message.error(error.message);
    }
    led.disabled = false;
  }, { ic: 'flashlight' });
  keepAwake(signal);
  root.append(
    note(t.note),
    card(
      button(t.white, () => screenLight(signal, 'white', t.close), { primary: true }),
      button(t.red, () => screenLight(signal, 'red', t.close)),
      led,
      message.el,
    ),
  );
}

export function sos(root, { signal }) {
  const t = T.sos;
  const unit = 250; // ms: como mucho 2 destellos por segundo
  const message = status();
  const sound = h('input', { type: 'checkbox', id: 'sos-sound', checked: true });
  let run = null;
  signal.addEventListener('abort', () => run?.abort());

  const start = button(t.start, async () => {
    run?.abort();
    run = new AbortController();
    const current = run.signal;
    const audio = audioContext(current);
    const screen = screenLight(current, 'black', t.stop, () => run.abort());
    keepAwake(current);
    let track = null;
    // El LED es opcional: sin permiso o sin soporte, siguen la pantalla y el sonido.
    openCamera(current).then(async (opened) => {
      if (await setTorch(opened, false)) track = opened;
      else { opened.stop(); message.info(t.noLed); }
    }).catch((error) => { console.warn(error); message.info(t.noLed); });
    const pattern = sosPattern();
    let index = 0;
    const step = () => {
      if (current.aborted) return;
      const [on, units] = pattern[index++ % pattern.length];
      screen.layer.classList.toggle('lit', on);
      if (track) setTorch(track, on);
      if (on && sound.checked) beep(audio, { frequency: 900, seconds: (units * unit) / 1000 });
      setTimeout(step, units * unit);
    };
    step();
  }, { primary: true, ic: 'siren' });

  root.append(note(t.note), card(h('label', { class: 'check', for: 'sos-sound' }, sound, t.sound), start, message.el));
}

export function tonos(root, { signal }) {
  const t = T.tones;
  let audio = null;
  let osc = null;
  let gain = null;
  const frequency = field(t.frequency, { value: '440', inputmode: 'numeric' });
  const slider = h('input', { type: 'range', min: '20', max: '20000', value: '440', 'aria-label': t.slider });
  const wave = select(t.wave, Object.entries(t.waves), () => apply());
  const volume = h('input', { type: 'range', id: 'volume', min: '0', max: '1', step: '0.05', value: '0.2' });
  const hz = () => Math.min(20000, Math.max(20, parseNumber(frequency.input.value) || 440));

  function apply() {
    if (!osc) return;
    osc.type = wave.input.value;
    osc.frequency.value = hz();
    gain.gain.value = Number(volume.value);
  }
  frequency.input.addEventListener('input', () => { slider.value = String(hz()); apply(); });
  slider.addEventListener('input', () => { frequency.input.value = slider.value; apply(); });
  volume.addEventListener('input', apply);

  const toggle = button(t.play, () => {
    const label = toggle.querySelector('span');
    if (osc) {
      osc.stop();
      osc = null;
      label.textContent = t.play;
      return;
    }
    audio ??= audioContext(signal);
    audio.resume();
    osc = audio.createOscillator();
    gain = audio.createGain();
    apply();
    osc.connect(gain).connect(audio.destination);
    osc.start();
    label.textContent = T.common.stop;
  }, { primary: true });

  root.append(note(t.note), card(frequency.el, slider, wave.el, h('div', { class: 'field' }, h('label', { for: 'volume' }, t.volume), volume), toggle));
}
