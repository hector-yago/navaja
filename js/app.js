// Arranque, portada, ajustes y navegación por el hash de la URL.
import { T, fill } from './texts.js';
import { TOOLS, orderTools } from './registry.js';
import { createStore, indexedDbAdapter } from './store.js';
import { VERSION } from './version.js';
import { h, icon, button, card, note, row, select, status, confirmDialog } from './dom.js';
import { conversor, materiales, consumo } from './tools/calc.js';
import { brujula, nivel, inclinometro, golpes, vibrometro } from './tools/motion.js';
import { coordenadas, aparcar, velocimetro } from './tools/location.js';
import { cronometro, linterna, sos, tonos } from './tools/time.js';
import { lupa, luz, metro, sonometro } from './tools/media.js';

const VIEWS = { conversor, materiales, consumo, brujula, nivel, inclinometro, golpes, vibrometro, coordenadas, aparcar, velocimetro, cronometro, linterna, sos, tonos, lupa, luz, metro, sonometro };
const EXPORT_DAYS = 14;

const app = document.getElementById('app');
let store;
let view = new AbortController();
let persisted = false;

const date = (iso) => new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Madrid' }).format(new Date(iso));

function applyTheme() {
  const theme = store.data.theme;
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  // Copia para aplicarlo antes de pintar en el siguiente arranque.
  localStorage.setItem('navaja-theme', theme);
}

function hasUserData() {
  const d = store.data;
  return d.favorites.length > 0 || d.parking !== null;
}

function exportOverdue() {
  const last = store.data.lastExport ?? localStorage.getItem('navaja-since');
  return hasUserData() && last !== null && Date.now() - new Date(last).getTime() > EXPORT_DAYS * 86400000;
}

async function toggleFavorite(id) {
  await store.update((d) => {
    d.favorites = d.favorites.includes(id) ? d.favorites.filter((f) => f !== id) : [...d.favorites, id];
  });
  render();
  document.querySelector(`[data-fav="${id}"]`)?.focus();
}

function home() {
  const favorites = store.data.favorites;
  const tiles = orderTools(TOOLS, favorites).map((tool) => {
    const fav = favorites.includes(tool.id);
    const label = fill(fav ? T.home.unfavorite : T.home.favorite, { name: tool.name });
    return h('li', { class: 'tile' },
      h('a', { href: `#/${tool.id}` }, icon(tool.icon, 'ic tile-ic'), h('span', {}, tool.name)),
      h('button', { type: 'button', class: 'fav', 'data-fav': tool.id, 'aria-pressed': String(fav), 'aria-label': label, onclick: () => toggleFavorite(tool.id) }, icon('star')),
    );
  });
  return [
    h('header', { class: 'top' },
      h('h1', {}, T.home.title),
      h('a', { class: 'btn icon-only', href: '#/ajustes', 'aria-label': T.home.settings }, icon('sliders'))),
    h('main', {}, exportOverdue() && h('p', { class: 'warning' }, T.home.exportReminder), h('ul', { class: 'grid' }, tiles)),
  ];
}

function page(title, content) {
  return [
    h('header', { class: 'top' },
      h('a', { class: 'btn back', href: '#/' }, icon('left'), h('span', {}, T.common.back)),
      h('h1', {}, title)),
    content,
  ];
}

function settings(root) {
  const t = T.settings;
  const message = status();
  const theme = select(t.theme, Object.entries(t.themes), async () => {
    await store.update((d) => { d.theme = theme.input.value; });
    applyTheme();
  });
  theme.input.value = store.data.theme;
  const mode = select(t.importMode, [['merge', t.merge], ['replace', t.replace]]);
  const picker = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    const file = picker.files[0];
    if (!file) return;
    try {
      if (file.size > 1_000_000) throw new Error(T.errors.badFile);
      await store.importJson(await file.text(), mode.input.value);
      applyTheme();
      render(t.imported);
    } catch (error) {
      message.error(error.message);
    }
    picker.value = '';
  } });

  const exportData = async () => {
    const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date());
    const file = new File([store.exportJson()], `navaja-${day}.json`, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else {
        const url = URL.createObjectURL(file);
        h('a', { href: url, download: file.name }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (error) {
      if (error.name !== 'AbortError') message.error(error.message);
      return;
    }
    await store.update((d) => { d.lastExport = new Date().toISOString(); });
    render(t.exported);
  };

  const backups = h('ul', { class: 'log' });
  store.backups().then((list) => {
    if (!list.length) return backups.replaceChildren(h('li', {}, t.noBackups));
    backups.replaceChildren(...list.map((b, i) => h('li', {}, button(fill(t.restore, { date: date(b.at) }), async () => {
      if (!(await confirmDialog(fill(t.confirmRestore, { date: date(b.at) }), t.restoreAction))) return;
      await store.restore(i);
      applyTheme();
      render(t.restored);
    }))));
  });

  root.append(
    card(theme.el),
    card(
      h('h2', {}, t.data), note(t.dataNote), note(persisted ? t.persisted : t.notPersisted),
      note(store.data.lastExport ? fill(t.lastExport, { date: date(store.data.lastExport) }) : t.neverExported),
      row(button(t.export, exportData, { primary: true, ic: 'download' })),
      mode.el, picker, row(button(t.importFile, () => picker.click(), { ic: 'upload' })),
      message.el,
    ),
    card(h('h2', {}, t.backups), backups),
    row(button(t.wipe, async () => {
      if (!(await confirmDialog(t.confirmWipe, t.wipe))) return;
      await store.wipe();
      applyTheme();
      render(t.wiped);
    }, { danger: true, ic: 'trash' })),
    note(fill(t.version, { version: VERSION })),
  );
  return message;
}

function render(flash) {
  view.abort();
  view = new AbortController();
  const id = location.hash.replace(/^#\//, '');
  const tool = TOOLS.find((t) => t.id === id);
  if (!tool && id !== 'ajustes') {
    document.title = T.home.title;
    app.replaceChildren(...home().filter(Boolean));
    return;
  }
  const title = tool ? tool.name : T.settings.title;
  const main = h('main', {});
  document.title = `${title} · ${T.home.title}`;
  app.replaceChildren(...page(title, main));
  if (tool) VIEWS[tool.id](main, { signal: view.signal, store });
  else {
    const message = settings(main);
    if (typeof flash === 'string') message.info(flash);
  }
  window.scrollTo(0, 0);
}

async function start() {
  try {
    store = await createStore(indexedDbAdapter());
    applyTheme();
    if (!localStorage.getItem('navaja-since')) localStorage.setItem('navaja-since', new Date().toISOString());
    window.addEventListener('hashchange', () => render());
    window.addEventListener('unhandledrejection', (e) => console.error(e.reason));
    render();
    persisted = (await navigator.storage?.persist?.()) ?? false;
    if ('serviceWorker' in navigator) await navigator.serviceWorker.register('sw.js');
  } catch (error) {
    console.error(error);
    if (!store) app.replaceChildren(h('p', { class: 'fatal', role: 'alert' }, error.message || T.common.fatal));
  }
}

start();
