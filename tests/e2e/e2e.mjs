// Extremo a extremo en Edge/Chrome sin cabeza (CDP), con cámara, micrófono, GPS y movimiento simulados.
// Uso: node tests/e2e/e2e.mjs [--shots=carpeta]
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
];
const browser = BROWSERS.find((p) => existsSync(p));
if (!browser) throw new Error('No hay Edge ni Chrome instalados.');
const shots = process.argv.find((a) => a.startsWith('--shots='))?.slice(8);
if (shots) mkdirSync(shots, { recursive: true });

const PORT = 8198;
const CDP = 9334;
const profile = mkdtempSync(join(tmpdir(), 'navaja-e2e-'));
const server = spawn(process.execPath, ['serve.mjs', String(PORT)], { stdio: 'ignore' });
const proc = spawn(browser, [`--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, '--headless=new', '--no-first-run', '--disable-gpu',
  '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanup = () => { proc.kill(); server.kill(); try { rmSync(profile, { recursive: true, force: true }); } catch { /* en uso */ } };
process.on('exit', cleanup);

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const page = (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* aún arrancando */ }
    await sleep(250);
  }
  throw new Error('No se pudo conectar con el navegador.');
}

const ws = new WebSocket(await connect());
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
const problems = [];
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.exceptionThrown') problems.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') problems.push(msg.params.args.map((a) => a.description ?? a.value).join(' '));
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') problems.push(msg.params.entry.text);
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const i = ++id;
  pending.set(i, (msg) => (msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result)));
  ws.send(JSON.stringify({ id: i, method, params }));
});
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
const shot = async (name) => {
  if (!shots) return;
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(shots, `${name}.png`), Buffer.from(data, 'base64'));
};
const text = () => evaluate('document.body.innerText');
const open = async (tool) => { await evaluate(`location.hash = '#/${tool}'`); await sleep(250); };
const press = async (label, wait = 300) => {
  const found = await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((b) => !b.hidden && b.textContent.trim() === ${JSON.stringify(label)}); b?.click(); return !!b; })()`);
  assert.ok(found, `no hay botón «${label}»`);
  await sleep(wait);
};
const type = (label, value) => evaluate(`(() => { const l = [...document.querySelectorAll('label')].find((l) => l.textContent === ${JSON.stringify(label)}); const i = document.getElementById(l.htmlFor); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); })()`);
const motion = (x, y, z, ax = 0) => evaluate(`window.dispatchEvent(new DeviceMotionEvent('devicemotion', { accelerationIncludingGravity: { x: ${x}, y: ${y}, z: ${z} }, acceleration: { x: ${ax}, y: 0, z: ${ax} } }))`);

try {
  const base = `http://localhost:${PORT}/`;
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Browser.grantPermissions', { origin: `http://localhost:${PORT}`, permissions: ['geolocation', 'videoCapture', 'audioCapture', 'sensors'] });
  await send('Emulation.setGeolocationOverride', { latitude: 40.4, longitude: -3.7, accuracy: 5 });
  await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: base });
  await sleep(1500);

  // Portada: orden alfabético y favoritas
  const names = () => evaluate(`[...document.querySelectorAll('.tile a')].map((a) => a.innerText.trim())`);
  let list = await names();
  assert.equal(list.length, 19);
  assert.equal(list[0], 'Brújula');
  await evaluate(`document.querySelector('[data-fav="nivel"]').click()`);
  await sleep(300);
  assert.equal((await names())[0], 'Nivel');
  await shot('01-portada-claro');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true, 'hay scroll horizontal');

  // Todas las herramientas y ajustes se abren sin scroll horizontal
  const ids = await evaluate(`[...document.querySelectorAll('.tile a')].map((a) => a.hash.slice(2))`);
  for (const tool of [...ids, 'ajustes']) {
    await open(tool);
    assert.equal(await evaluate(`document.querySelectorAll('h1').length`), 1, tool);
    assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true, `scroll horizontal en ${tool}`);
  }

  await open('conversor');
  await type('Valor', '2,5');
  assert.match(await text(), /0,25/);

  await open('materiales');
  await type('Largo total de las paredes (m)', '14');
  await press('Calcular pintura');
  assert.match(await text(), /7 litros para 35 m²/);

  await open('consumo');
  await type('Litros repostados', '40');
  await type('Kilómetros recorridos', '800');
  await press('Calcular consumo');
  assert.match(await text(), /5 litros a los 100 km/);

  await open('nivel');
  await press('Activar');
  await motion(0, 0, 9.8);
  assert.match(await text(), /Nivelado/);
  await motion(3, 0, 9.3);
  assert.match(await text(), /Sin nivelar/);
  await shot('02-nivel');
  await press('Calibrar aquí');
  assert.match(await text(), /Nivelado/);
  await press('Quitar calibración');

  await open('inclinometro');
  await press('Activar');
  await motion(4.9, 8.487, 0);
  assert.match(await text(), /60°/);

  await open('golpes');
  await press('Empezar', 2300);
  await motion(0, 0, 9.8, 6);
  assert.equal(await evaluate(`document.querySelectorAll('.log li').length`), 1);

  await open('vibrometro');
  await press('Activar');
  for (let i = 0; i < 20; i++) { await motion(0, 0, 9.8, i % 2); await sleep(30); }
  assert.match(await text(), /m\/s²/);

  await open('brujula');
  await press('Activar');
  await evaluate(`window.dispatchEvent(new DeviceOrientationEvent('deviceorientationabsolute', { alpha: 270, absolute: true }))`);
  assert.match(await text(), /90° E/);
  await shot('03-brujula');

  await open('coordenadas');
  await press('Activar', 800);
  assert.match(await text(), /40\.400000/);

  await open('aparcar');
  await press('Guardar mi posición', 1200);
  assert.match(await text(), /Posición guardada/);
  await send('Emulation.setGeolocationOverride', { latitude: 40.401, longitude: -3.7, accuracy: 5 });
  await press('Volver al coche', 1000);
  assert.match(await text(), /111 m/);
  assert.match(await text(), /180° \(S\)/);
  await shot('04-aparcar');

  await open('velocimetro');
  await press('Activar', 800);

  await open('cronometro');
  await press('Empezar cronómetro', 500);
  await press('Vuelta');
  assert.match(await text(), /Vuelta 1:/);
  await press('Poner a cero');
  await type('Minutos', '0');
  await type('Segundos', '1');
  await press('Empezar temporizador', 100);
  await open('conversor');
  await sleep(1300);
  await open('cronometro');
  assert.match(await text(), /Tiempo terminado/);

  await open('linterna');
  await press('Pantalla roja');
  assert.equal(await evaluate(`!!document.querySelector('.screen-light.red')`), true);
  await press('Apagar pantalla');
  await press('Encender LED', 800);

  await open('sos');
  await press('Lanzar SOS', 800);
  assert.equal(await evaluate(`!!document.querySelector('.screen-light.black')`), true);
  await press('Parar SOS');
  assert.equal(await evaluate(`!!document.querySelector('.screen-light')`), false);

  await open('tonos');
  await press('Reproducir');
  await press('Parar');

  await open('sonometro');
  await press('Activar', 1200);
  assert.doesNotMatch(await evaluate(`document.querySelector('.reading.big .value').textContent`), /—/);
  await shot('05-sonometro');

  await open('lupa');
  await press('Activar', 1000);
  assert.equal(await evaluate(`document.querySelector('video').videoWidth > 0`), true);

  await open('luz');
  await press('Activar', 1200);
  assert.doesNotMatch(await evaluate(`document.querySelector('.reading .value').textContent`), /—/);

  await open('metro');
  assert.match(await text(), /30 mm/);
  await shot('06-regla');
  await type('Modo', 'camera');
  await press('Activar', 1000);
  await motion(0, 6.93, 6.93);
  await press('Marcar base');
  assert.match(await text(), /1,4 m/);

  // Persistencia tras recargar y tema oscuro
  await open('ajustes');
  await type('Tema', 'dark');
  await sleep(300);
  await send('Page.reload');
  await sleep(1200);
  assert.equal(await evaluate('document.documentElement.dataset.theme'), 'dark');
  await shot('07-ajustes-oscuro');
  await open('');
  await evaluate(`location.hash = '#/'`);
  await sleep(300);
  assert.equal((await names())[0], 'Nivel', 'la favorita no persiste');
  await shot('08-portada-oscuro');

  // Sin conexión: con el servidor parado la app arranca igual
  assert.equal(await evaluate('navigator.serviceWorker.ready.then((r) => !!r.active)'), true);
  assert.deepEqual(problems, [], `errores en consola:\n${problems.join('\n')}`);
  server.kill();
  await sleep(500);
  await send('Page.reload', { ignoreCache: false });
  await sleep(1500);
  assert.equal((await names()).length, 19, 'no arranca sin conexión');
  await open('conversor');
  assert.match(await text(), /Magnitud/);
  console.log('E2E correcto');
} catch (error) {
  console.error(error);
  if (problems.length) console.error(problems.join('\n'));
  process.exitCode = 1;
} finally {
  cleanup();
}
process.exit();
