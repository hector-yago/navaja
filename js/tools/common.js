import { T } from '../texts.js';
import { button, h, status } from '../dom.js';

/**
 * Botón que activa un sensor, la cámara o el micrófono (iOS exige una pulsación).
 * Si falla, muestra el motivo y permite reintentar.
 */
export function activation(start, label = T.common.activate) {
  const message = status();
  const control = button(label, async () => {
    control.disabled = true;
    message.info('');
    try {
      await start(message);
      control.hidden = true;
    } catch (error) {
      console.warn(error);
      message.error(error.message);
      control.querySelector('span').textContent = T.common.retry;
      control.disabled = false;
    }
  }, { primary: true });
  return { el: h('div', { class: 'activation' }, control, message.el), message };
}

/** Indicador horizontal de 0 a `max`. */
export function meter(label, max) {
  const el = h('meter', { min: '0', max: String(max), value: '0', 'aria-label': label });
  return { el, set: (v) => { el.value = v; } };
}

export const svg = (tag, attrs = {}, ...children) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
};
