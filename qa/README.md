# QA Suite Independiente — React & TS Architecture Lab

Este directorio contiene las dependencias y pruebas pesadas (`vitest`, `playwright`, `axe-core`) completamente **aisladas** del `package.json` raíz para mantener la imagen de producción de Cloud Run / Google Cloud por debajo del presupuesto de 200 MB.

## Ejecución local
```bash
cd qa
npm install
npm run test:coverage
npx playwright install chromium
npm run test:e2e
```

## Auto-verificación sin terminal (AI Studio / Navegador)
Abre `/react/selfcheck` dentro de la aplicación y pulsa **"Ejecutar 10 checks"** para validar compilación real en Web Worker, `hiddenTests`, 8 reglas AST, Watchdog, seguridad XSS/sandbox, CRDT y aislamiento de recursos.
