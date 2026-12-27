# navaja

- perfil: web-spa (sin build ni dependencias, JS plano) · estándares: v0.3.0
- Tipo: nuevo · Contexto: personal. Caja de herramientas PWA para iPhone 17, sin conexión; se instala desde GitHub Pages y se abre en el PC desde My Tools (puerto 8101).

## Stack y comandos
- js-plano (`standards/stacks/js-plano/general.md`). `npm test` · `node tests/e2e/e2e.mjs [--shots=carpeta]` · `npm start` · `npm run icons` · `npm run version:sync`.
- Lógica pura en `js/core/`; herramientas en `js/tools/`; textos en `js/texts.js`; datos en `js/store.js` (`docs/datos-y-migraciones.md`).

## Reglas propias
- Herramienta nueva: entrada en `js/registry.js`, texto en `js/texts.js`, fichero en el shell de `sw.js`.
- Todo sensor, cámara o micrófono se libera con la señal de la herramienta (`js/device.js`).
- `js/icons.js` se copia del catálogo común de iconos; colores de `design-tokens.json`.

## Excepciones cerradas
- Portada (pedida por el usuario el 2026-12-27): cuadrito entero pulsable y, aparte, estrella de favorita (dos controles por card).
- Linterna y SOS usan blanco, rojo y negro puros, sin depender del tema.
