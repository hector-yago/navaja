// Catálogo de herramientas y orden de la portada (puro).
export const TOOLS = [
  { id: 'aparcar', name: 'Dónde aparqué', icon: 'car' },
  { id: 'brujula', name: 'Brújula', icon: 'compass' },
  { id: 'consumo', name: 'Consumo del coche', icon: 'fuel' },
  { id: 'conversor', name: 'Conversor', icon: 'swap' },
  { id: 'coordenadas', name: 'Coordenadas', icon: 'pin' },
  { id: 'cronometro', name: 'Cronómetro y temporizador', icon: 'timer' },
  { id: 'golpes', name: 'Detector de golpes', icon: 'impact' },
  { id: 'inclinometro', name: 'Inclinómetro', icon: 'angle' },
  { id: 'linterna', name: 'Linterna', icon: 'flashlight' },
  { id: 'lupa', name: 'Lupa', icon: 'zoom' },
  { id: 'luz', name: 'Medidor de luz', icon: 'sun' },
  { id: 'materiales', name: 'Materiales', icon: 'calculator' },
  { id: 'metro', name: 'Metro', icon: 'ruler' },
  { id: 'nivel', name: 'Nivel', icon: 'level' },
  { id: 'sonometro', name: 'Sonómetro', icon: 'mic' },
  { id: 'sos', name: 'Luz SOS', icon: 'siren' },
  { id: 'tonos', name: 'Generador de tonos', icon: 'wave' },
  { id: 'velocimetro', name: 'Velocímetro', icon: 'gauge' },
  { id: 'vibrometro', name: 'Vibrómetro', icon: 'vibrate' },
];

/** Favoritas primero; dentro de cada grupo, orden alfabético en español. */
export function orderTools(tools, favorites = []) {
  const fav = new Set(favorites);
  return [...tools].sort((a, b) => Number(fav.has(b.id)) - Number(fav.has(a.id)) || a.name.localeCompare(b.name, 'es'));
}
