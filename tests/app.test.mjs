import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { convert, paint, tiles, consumption, tripCost, sosPattern, formatDuration, parseNumber, formatNumber } from '../js/core/calc.js';
import { distanceMeters, bearing, cardinal, toDms, addFix, emptyTrip } from '../js/core/geo.js';
import { flatTilt, edgeAngle, longEdgeAngle, slopePercent, cameraElevation, groundDistance, objectHeight, rms, decibels, dominantFrequency, brightness } from '../js/core/signal.js';
import { createStore, memoryAdapter, sanitize, emptyDoc, MAX_BACKUPS } from '../js/store.js';
import { TOOLS, orderTools } from '../js/registry.js';
import { ICONS } from '../js/icons.js';

const near = (a, b, tolerance = 0.01) => assert.ok(Math.abs(a - b) <= tolerance, `${a} no está cerca de ${b}`);
const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

test('conversiones', () => {
  near(convert('length', 1, 'in', 'cm'), 2.54);
  near(convert('weight', 1, 'lb', 'kg'), 0.4536, 0.0001);
  near(convert('pressure', 2.2, 'bar', 'psi'), 31.91);
  near(convert('temperature', 100, 'C', 'F'), 212);
  near(convert('temperature', 32, 'F', 'K'), 273.15);
  assert.equal(convert('length', NaN, 'm', 'cm'), null);
});

test('pintura, azulejos y consumo', () => {
  assert.deepEqual(paint({ perimeter: 14, height: 2.5, openings: 5, coats: 2, yieldPerLiter: 10 }), { area: 30, liters: 6 });
  assert.equal(paint({ perimeter: 0, height: 2.5, coats: 2, yieldPerLiter: 10 }), null);
  assert.deepEqual(tiles({ area: 10, tileWidth: 50, tileHeight: 50, waste: 10, perBox: 6 }), { count: 44, boxes: 8 });
  assert.equal(tiles({ area: 1, tileWidth: 10, tileHeight: 10, waste: 0 }).count, 100);
  near(consumption(40, 800), 5);
  assert.deepEqual(tripCost({ km: 200, per100: 5, price: 1.5 }), { liters: 10, cost: 15 });
  assert.equal(tripCost({ km: 200, per100: NaN, price: 1 }), null);
});

test('números y tiempos en formato español', () => {
  assert.equal(parseNumber(' 2,5 '), 2.5);
  assert.ok(Number.isNaN(parseNumber('2,5 m')));
  assert.equal(formatNumber(1234.5), '1.234,5');
  assert.equal(formatDuration(65432), '1:05,4');
  assert.equal(formatDuration(3600000, { tenths: false }), '1:00:00');
  assert.equal(formatDuration(100, { tenths: false }), '0:01');
});

test('el patrón SOS es punto punto punto, raya raya raya, punto punto punto', () => {
  const on = sosPattern().filter(([lit]) => lit).map(([, units]) => units);
  assert.deepEqual(on, [1, 1, 1, 3, 3, 3, 1, 1, 1]);
  assert.deepEqual(sosPattern().at(-1), [false, 7]);
});

test('distancias, rumbos y grados', () => {
  near(distanceMeters({ lat: 0, lon: 0 }, { lat: 1, lon: 0 }), 111195, 5);
  near(bearing({ lat: 40, lon: -3 }, { lat: 41, lon: -3 }), 0);
  assert.equal(cardinal(92), 'E');
  assert.equal(cardinal(350), 'N');
  assert.equal(toDms(-3.5, 'E', 'O'), `3° 30' 0,0" O`);
});

test('el recorrido ignora lecturas imprecisas y el temblor del GPS', () => {
  const at = (lat, time, accuracy = 5) => ({ lat, lon: 0, accuracy, speed: null, time });
  let trip = addFix(emptyTrip(), at(40, 0));
  trip = addFix(trip, at(40.00001, 1000)); // ~1 m: ruido
  assert.equal(trip.meters, 0);
  trip = addFix(trip, at(40.5, 2000, 500));
  assert.equal(trip.meters, 0);
  trip = addFix(trip, at(40.001, 11000));
  near(trip.meters, 111.2, 0.2);
  near(trip.speed, 10.1, 0.2);
  assert.equal(trip.max, trip.speed);
});

test('ángulos, cámara y sonido', () => {
  near(flatTilt({ x: 0, y: 0, z: 9.8 }).x, 0);
  near(flatTilt({ x: 1, y: 0, z: Math.sqrt(3) }).x, 30);
  near(edgeAngle({ x: 9.8, y: 0.1, z: 0 }), -0.58, 0.01);
  near(longEdgeAngle({ x: 1, y: Math.sqrt(3), z: 0 }), 60);
  near(slopePercent(45), 100);
  assert.equal(slopePercent(90), null);
  near(cameraElevation({ x: 0, y: 1, z: 0 }), 0);
  near(cameraElevation({ x: 0, y: 1, z: 1 }), -45);
  near(groundDistance(1.4, -45), 1.4);
  assert.equal(groundDistance(1.4, 10), null);
  near(objectHeight(1.4, 2, 45), 3.4);
  near(rms([3, -3]), 3);
  near(decibels(1, 90), 90);
  assert.equal(decibels(0, 90), 0);
  const sine = Array.from({ length: 120 }, (_, i) => ({ t: (i * 1000) / 60, v: Math.sin((2 * Math.PI * 5 * i) / 60 + 0.3) }));
  near(dominantFrequency(sine), 5, 0.3);
  near(brightness([255, 255, 255, 255]), 100);
});

test('favoritas primero y orden alfabético en español', () => {
  const names = orderTools(TOOLS).map((t) => t.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'es')));
  assert.deepEqual(orderTools(TOOLS, ['nivel', 'brujula']).slice(0, 3).map((t) => t.id), ['brujula', 'nivel', 'consumo']);
  assert.equal(TOOLS.length, 19);
  for (const tool of TOOLS) assert.ok(ICONS[tool.icon], `falta el icono ${tool.icon}`);
});

test('almacén: guardar, exportar, fusionar, reemplazar y restaurar', async () => {
  const store = await createStore(memoryAdapter());
  await store.update((d) => d.favorites.push('nivel'));
  const exported = store.exportJson();
  await store.update((d) => { d.favorites = ['metro']; });
  await store.importJson(exported, 'merge');
  assert.deepEqual(store.data.favorites, ['metro', 'nivel']);
  await store.importJson(exported, 'replace');
  assert.deepEqual(store.data.favorites, ['nivel']);
  await store.restore(0);
  assert.deepEqual(store.data.favorites, ['metro', 'nivel']);
  for (let i = 0; i < 10; i++) await store.importJson(exported, 'replace');
  assert.equal((await store.backups()).length, MAX_BACKUPS);
  await store.wipe();
  assert.deepEqual(store.data, emptyDoc());
  assert.deepEqual(await store.backups(), []);
});

test('almacén: rechaza datos ajenos o de un esquema más nuevo sin modificar nada', async () => {
  const adapter = memoryAdapter({ doc: { ...emptyDoc(), schemaVersion: 99 } });
  await assert.rejects(createStore(adapter), /versión más nueva/);
  assert.equal((await adapter.get('doc')).schemaVersion, 99);
  const store = await createStore(memoryAdapter());
  await assert.rejects(store.importJson('no es json', 'replace'), /no contiene datos/);
  await assert.rejects(store.importJson('{"app":"otra","data":{}}', 'replace'), /no contiene datos/);
});

test('saneado: descarta solo lo irrecuperable', () => {
  const doc = sanitize({ schemaVersion: 1, theme: 'rosa', favorites: ['nivel', 7, '<b>'], calibration: { edge: 2, pxPerMm: 999 }, parking: { lat: 200, lon: 0 } });
  assert.equal(doc.theme, 'auto');
  assert.deepEqual(doc.favorites, ['nivel']);
  assert.equal(doc.calibration.edge, 2);
  assert.equal(doc.calibration.pxPerMm, emptyDoc().calibration.pxPerMm);
  assert.equal(doc.parking, null);
});

test('el service worker guarda todo lo que publica la app', () => {
  const shell = new Set([...read('sw.js').match(/const SHELL = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]));
  const walk = (dir) => readdirSync(new URL(`${dir}/`, root), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
  for (const file of ['index.html', 'manifest.webmanifest', ...walk('css'), ...walk('js')]) assert.ok(shell.has(file), `falta ${file} en sw.js`);
  for (const file of shell) if (file !== './') assert.doesNotThrow(() => read(file), `sobra ${file}`);
});

test('la versión coincide en todos los sitios', () => {
  const { version } = JSON.parse(read('package.json'));
  assert.match(read('sw.js'), new RegExp(`VERSION = '${version}'`));
  assert.match(read('js/version.js'), new RegExp(`VERSION = '${version}'`));
});

test('los colores de la hoja de estilos son los de design-tokens.json', () => {
  const css = read('css/styles.css');
  const { color } = JSON.parse(read('design-tokens.json'));
  for (const theme of Object.values(color)) for (const [name, value] of Object.entries(theme)) assert.ok(css.includes(`--${name}: ${value};`), `${name}: ${value}`);
});
