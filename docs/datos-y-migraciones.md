# Datos y migraciones

Un único documento en IndexedDB (`navaja` / `kv` / `doc`), `schemaVersion: 1`. Forma y saneado: `js/store.js`.

| Dato | Finalidad | Retención |
|---|---|---|
| Tema y favoritas | preferencias | hasta que se borren |
| Calibraciones | nivel, regla y sonómetro | hasta que se borren |
| Aparcamiento (posición, fecha, nota) | volver al coche | hasta «Olvidar» o borrar todo |

- No sale del dispositivo salvo que el usuario exporte o comparta.
- Copias automáticas (`backups`, últimas 7): diaria, antes de importar y antes de restaurar. Conservan el aparcamiento anterior hasta rotar o hasta «Borrar todos los datos».
- Un cambio de forma sube `SCHEMA_VERSION` con un paso de migración, fixture y test. Un esquema más nuevo se rechaza sin modificarlo.
- Fuera del documento, en `localStorage`: copia del tema y fecha del primer uso (para avisar tras 14 días sin exportar).
