// Utilidades de interfaz. Nunca se usa innerHTML con datos: todo texto va como nodo de texto.
import { ICONS } from './icons.js';

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key in el && typeof value !== 'string') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}

export function icon(name, cls = 'ic') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  // El contenido es el catálogo fijo de la app, no datos del usuario.
  svg.innerHTML = ICONS[name] ?? '';
  return svg;
}

export const button = (label, onclick, { primary = false, danger = false, ic = null, ...attrs } = {}) =>
  h('button', { type: 'button', class: `btn${primary ? ' primary' : ''}${danger ? ' danger' : ''}`, onclick, ...attrs }, ic && icon(ic), h('span', {}, label));

export const card = (...children) => h('section', { class: 'card' }, ...children);
export const note = (text) => h('p', { class: 'note' }, text);
export const row = (...children) => h('div', { class: 'row' }, ...children);

/** Aviso de error o de estado, anunciado por VoiceOver. */
export function status() {
  const el = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
  return {
    el,
    info: (text) => { el.textContent = text; el.classList.remove('error'); },
    error: (text) => { el.textContent = text; el.classList.add('error'); },
  };
}

export function reading(label) {
  const value = h('span', { class: 'value' }, '—');
  return { el: h('p', { class: 'reading' }, h('span', { class: 'label' }, label), value), set: (text) => { value.textContent = text; } };
}

let fieldId = 0;
export function field(label, attrs = {}) {
  const id = `f${++fieldId}`;
  const input = h('input', { id, inputmode: 'decimal', autocomplete: 'off', type: 'text', ...attrs });
  return { el: h('div', { class: 'field' }, h('label', { for: id }, label), input), input };
}

export function select(label, options, onchange) {
  const id = `f${++fieldId}`;
  const el = h('select', { id, onchange }, options.map(([value, text]) => h('option', { value }, text)));
  return { el: h('div', { class: 'field' }, h('label', { for: id }, label), el), input: el };
}

/** Pide confirmación con un diálogo nativo. Resuelve a true si se acepta. */
export function confirmDialog(title, confirmLabel) {
  return new Promise((resolve) => {
    const dialog = h('dialog', {});
    const close = (ok) => { dialog.close(); dialog.remove(); resolve(ok); };
    dialog.append(
      h('h2', {}, title),
      row(button('Cancelar', () => close(false)), button(confirmLabel, () => close(true), { danger: true })),
    );
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(false); });
    document.body.append(dialog);
    dialog.showModal();
  });
}
