// Conversor, materiales y consumo del coche.
import { T, fill } from '../texts.js';
import { UNITS, convert, paint, tiles, consumption, tripCost, parseNumber, formatNumber } from '../core/calc.js';
import { h, button, card, field, select, reading } from '../dom.js';

export function conversor(root) {
  const t = T.converter;
  const value = field(t.value, { value: '1' });
  const result = reading(T.common.result);
  const kind = select(t.kind, Object.entries(t.kinds), () => fillUnits());
  const from = select(t.from, [], () => update());
  const to = select(t.to, [], () => update());

  function fillUnits() {
    const units = Object.keys(UNITS[kind.input.value]);
    for (const [control, index] of [[from, 0], [to, 1]]) {
      control.input.replaceChildren(...units.map((u) => h('option', { value: u }, t.units[u])));
      control.input.value = units[index];
    }
    update();
  }
  function update() {
    const out = convert(kind.input.value, parseNumber(value.input.value), from.input.value, to.input.value);
    result.set(out === null ? '—' : formatNumber(out, 4));
  }
  value.input.addEventListener('input', update);
  root.append(card(kind.el, value.el, from.el, to.el, result.el));
  fillUnits();
}

/** Formulario: campos [clave, etiqueta, valor inicial] y un cálculo que devuelve el texto o null. */
function form(title, fields, action, compute) {
  const inputs = fields.map(([key, label, initial = '']) => [key, field(label, { value: initial })]);
  const result = h('p', { class: 'result', role: 'status', 'aria-live': 'polite' });
  const submit = button(action, null, { primary: true, type: 'submit' });
  return card(
    h('h2', {}, title),
    h('form', {
      novalidate: true,
      onsubmit: (e) => {
        e.preventDefault();
        const values = Object.fromEntries(inputs.map(([key, f]) => [key, f.input.value.trim() ? parseNumber(f.input.value) : 0]));
        const text = compute(values);
        result.textContent = text ?? T.common.invalid;
        result.classList.toggle('error', text === null);
      },
    }, ...inputs.map(([, f]) => f.el), submit, result),
  );
}

export function materiales(root) {
  const t = T.materials;
  root.append(
    form(t.paint, [['perimeter', t.perimeter], ['height', t.height, '2,5'], ['openings', t.openings, '0'], ['coats', t.coats, '2'], ['yieldPerLiter', t.yield, '10']], t.calculatePaint, (v) => {
      const out = paint(v);
      return out && fill(t.paintResult, { liters: formatNumber(out.liters, 1), area: formatNumber(out.area, 1) });
    }),
    form(t.tiles, [['area', t.area], ['tileWidth', t.tileWidth], ['tileHeight', t.tileHeight], ['waste', t.waste, '10'], ['perBox', t.perBox]], t.calculateTiles, (v) => {
      const out = tiles(v);
      if (!out) return null;
      return fill(out.boxes === null ? t.tilesResult : t.boxesResult, out);
    }),
  );
}

export function consumo(root) {
  const t = T.fuel;
  const euros = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
  root.append(
    form(t.consumption, [['liters', t.liters], ['km', t.km]], t.calculateConsumption, ({ liters, km }) => {
      const out = consumption(liters, km);
      return out === null ? null : fill(t.consumptionResult, { value: formatNumber(out, 1) });
    }),
    form(t.trip, [['km', t.tripKm], ['per100', t.per100], ['price', t.price]], t.calculateTrip, (v) => {
      const out = tripCost(v);
      return out && fill(t.tripResult, { liters: formatNumber(out.liters, 1), cost: euros.format(out.cost) });
    }),
  );
}
