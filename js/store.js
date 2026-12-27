// Un único documento JSON con `schemaVersion`, más copias de seguridad. El adaptador es intercambiable.
import { T } from './texts.js';

export const SCHEMA_VERSION = 1;
export const MAX_BACKUPS = 7;
const DEFAULT_PX_PER_MM = 6.04; // iPhone de 460 ppp a escala 3

export const emptyDoc = () => ({
  schemaVersion: SCHEMA_VERSION,
  theme: 'auto',
  favorites: [],
  calibration: { levelX: 0, levelY: 0, edge: 0, pxPerMm: DEFAULT_PX_PER_MM, soundOffset: 90 },
  parking: null,
  lastExport: null,
});

const num = (v, min, max, fallback) => (Number.isFinite(v) && v >= min && v <= max ? v : fallback);

function parkingOf(p) {
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon) || Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180) return null;
  return {
    lat: p.lat,
    lon: p.lon,
    accuracy: num(p.accuracy, 0, 100000, 0),
    at: typeof p.at === 'string' ? p.at : null,
    note: typeof p.note === 'string' ? p.note.slice(0, 200) : '',
  };
}

/** Migra y sanea un documento. Rechaza esquemas más nuevos sin tocarlos. */
export function sanitize(raw) {
  if (!raw || typeof raw !== 'object' || !Number.isInteger(raw.schemaVersion)) throw new Error(T.errors.badFile);
  if (raw.schemaVersion > SCHEMA_VERSION) throw new Error(T.errors.newerData);
  const base = emptyDoc();
  const c = raw.calibration ?? {};
  return {
    schemaVersion: SCHEMA_VERSION,
    theme: ['auto', 'light', 'dark'].includes(raw.theme) ? raw.theme : base.theme,
    favorites: Array.isArray(raw.favorites) ? [...new Set(raw.favorites.filter((f) => typeof f === 'string' && /^[a-z-]{1,40}$/.test(f)))] : [],
    calibration: {
      levelX: num(c.levelX, -45, 45, 0),
      levelY: num(c.levelY, -45, 45, 0),
      edge: num(c.edge, -45, 45, 0),
      pxPerMm: num(c.pxPerMm, 3, 12, base.calibration.pxPerMm),
      soundOffset: num(c.soundOffset, 30, 150, 90),
    },
    parking: parkingOf(raw.parking),
    lastExport: typeof raw.lastExport === 'string' ? raw.lastExport : null,
  };
}

export function mergeDocs(current, incoming) {
  const newer = [current.parking, incoming.parking].filter(Boolean).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { ...incoming, favorites: [...new Set([...current.favorites, ...incoming.favorites])], parking: newer[0] ?? null, lastExport: current.lastExport };
}

export async function createStore(adapter, now = () => new Date()) {
  const stored = await adapter.get('doc');
  let doc = stored ? sanitize(stored) : emptyDoc();
  let queue = Promise.resolve();

  async function backup(reason) {
    const list = (await adapter.get('backups')) ?? [];
    list.unshift({ at: now().toISOString(), reason, doc: structuredClone(doc) });
    await adapter.set('backups', list.slice(0, MAX_BACKUPS));
  }

  const enqueue = (task) => {
    const run = queue.then(task);
    queue = run.catch(() => {});
    return run;
  };

  const persist = async (next) => {
    await adapter.set('doc', next);
    doc = next;
  };

  if (stored) {
    const last = ((await adapter.get('backups')) ?? []).find((b) => b.reason === 'daily');
    if (!last || last.at.slice(0, 10) !== now().toISOString().slice(0, 10)) await backup('daily');
  }

  return {
    get data() {
      return doc;
    },
    update: (change) =>
      enqueue(async () => {
        const next = structuredClone(doc);
        change(next);
        await persist(sanitize(next));
      }),
    exportJson: () => JSON.stringify({ app: 'navaja', data: doc }, null, 2),
    importJson: (text, mode) =>
      enqueue(async () => {
        let parsed;
        try {
          parsed = JSON.parse(text);
        } catch {
          throw new Error(T.errors.badFile);
        }
        if (parsed?.app !== 'navaja') throw new Error(T.errors.badFile);
        const incoming = sanitize(parsed.data);
        await backup('import');
        await persist(mode === 'merge' ? mergeDocs(doc, incoming) : incoming);
      }),
    backups: async () => (await adapter.get('backups')) ?? [],
    restore: (index) =>
      enqueue(async () => {
        const item = ((await adapter.get('backups')) ?? [])[index];
        if (!item) throw new Error(T.errors.noBackup);
        const restored = sanitize(item.doc);
        await backup('restore');
        await persist(restored);
      }),
    wipe: () =>
      enqueue(async () => {
        await adapter.set('backups', []);
        await persist(emptyDoc());
      }),
  };
}

export function memoryAdapter(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    get: async (k) => structuredClone(map.get(k)),
    set: async (k, v) => void map.set(k, structuredClone(v)),
  };
}

export function indexedDbAdapter(name = 'navaja') {
  const open = new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const run = async (mode, action) => {
    const db = await open;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('kv', mode);
      const req = action(tx.objectStore('kv'));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  };
  return { get: (k) => run('readonly', (s) => s.get(k)), set: (k, v) => run('readwrite', (s) => s.put(v, k)) };
}
