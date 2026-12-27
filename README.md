# Navaja

Caja de herramientas para el iPhone (bricolaje, coche, emergencias) que funciona sin conexión. PWA sin dependencias; los datos se quedan en el móvil.

## Instalar en el iPhone
1. Con conexión, abre `https://hector-yago.github.io/navaja/` en Safari.
2. Compartir → **Añadir a pantalla de inicio**.
3. Ábrela una vez desde el icono con conexión. Después funciona sin red.

Cámara, micrófono, ubicación y movimiento piden permiso al activarlos.

## Herramientas
Brújula, consumo del coche, conversor, coordenadas, cronómetro y temporizador, detector de golpes, dónde aparqué, generador de tonos, inclinómetro, linterna, lupa, luz SOS, materiales, medidor de luz, metro, nivel, sonómetro, velocímetro y vibrómetro.

## Requisitos (desarrollo)
Node 22 o superior y Edge o Chrome para la prueba de extremo a extremo.

## Comandos
| Acción | Comando |
|---|---|
| Arrancar en local (`http://localhost:8101/`) | `npm start` |
| Tests | `npm test` |
| Extremo a extremo | `node tests/e2e/e2e.mjs` |
| Iconos | `npm run icons` |
| Versión | `npm run version:sync` |

## Documentación
- [Datos y migraciones](docs/datos-y-migraciones.md) · [Decisiones](docs/adr/0001-pwa-sin-dependencias.md) · [Prueba en iPhone](docs/pruebas.md)

## Qué no hace
- No hay radio, LiDAR, barómetro, Bluetooth, NFC ni vibración: Safari no da acceso.
- No mide en segundo plano.
- Sonómetro, medidor de luz y distancias con cámara son orientativos.
