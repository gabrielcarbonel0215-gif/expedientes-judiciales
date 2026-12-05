# Gestión y Seguimiento de Expedientes Judiciales

Aplicación web minimalista estilo Apple / iOS diseñada para desplegarse directamente en **GitHub Pages**, con caché instantánea en `localStorage`, almacenamiento en la nube con **Cloudflare Workers + D1** y **sincronización bidireccional en tiempo real con Google Sheets** usando la regla *Last-Write-Wins* (el cambio más reciente gana, y en caso de empate exacto gana Google Sheets).

## Estructura del Proyecto

- `index.html`: Estructura principal, selector de encargados, barra superior con estado de nube y modal de **Configuración de Nube**, tabla/tarjetas, modal de edición e importador de Excel.
- `styles.css`: Sistema de diseño minimalista estilo Apple / iOS.
- `js/api.js`: Caché instantánea en `localStorage`, cola de cambios pendientes (`outbox`), configuración segura por dispositivo y sincronización con Cloudflare Worker.
- `js/ui.js`: Renderizado de KPIs, tabla de escritorio, tarjetas móviles y notificaciones toast.
- `js/utils.js`: Formato de fechas `DD/MM/YYYY`, enlace WhatsApp, detección de especialidad y exportación/importación Excel.
- `js/app.js`: Estado de la aplicación, filtros, búsqueda instantánea y eventos.
- `backend/cloudflare-worker/`: API en Cloudflare Workers (`src/index.js`), esquema SQLite/D1 (`schema.sql`) y configuración (`wrangler.toml`).
- `backend/google-sheets/Code.gs`: Script de Google Apps Script con menú **"⚖️ Sincronizar Web"**, `doPost(e)` y disparador instalable `onEdit`.

## Despliegue del Backend (Cloudflare Workers + D1)

1. Entra a `backend/cloudflare-worker/` e inicia sesión en Wrangler:
   ```bash
   cd backend/cloudflare-worker
   npx wrangler login
   ```
2. Crea la base de datos D1 y copia el `database_id` generado en `wrangler.toml`:
   ```bash
   npx wrangler d1 create expedientes-judiciales-db
   ```
3. Crea la tabla `expedientes` en D1:
   ```bash
   npx wrangler d1 execute expedientes-judiciales-db --remote --file=./schema.sql
   ```
4. Configura los secretos de Cloudflare (sin guardarlos en el código):
   ```bash
   npx wrangler secret put API_SECRET
   npx wrangler secret put SHEETS_WEBHOOK_URL
   ```
5. Despliega el Worker:
   ```bash
   npx wrangler deploy
   ```

## Conexión Bidireccional con Google Sheets

1. Abre tu Google Sheet y ve a **Extensiones → Apps Script**.
2. Pega el contenido de `backend/google-sheets/Code.gs` y completa `WORKER_URL` y `API_SECRET` al inicio del archivo.
3. Haz clic en **Implementar → Nueva implementación → Aplicación web**:
   - **Ejecutar como:** Yo
   - **Quién tiene acceso:** Cualquier usuario
4. Copia la URL de la aplicación web y guárdala en Cloudflare con `npx wrangler secret put SHEETS_WEBHOOK_URL`.
5. Recarga tu Google Sheet y abre el menú **⚖️ Sincronizar Web → ⚡ Activar sincronización automática (onEdit)**.
6. Cuando pegues varias filas nuevas, usa **⚖️ Sincronizar Web → Empujar todos los cambios ahora**.

## Conexión desde la Web (GitHub Pages)

1. Abre la web desplegada en GitHub Pages (`https://gabrielcarbonel0215-gif.github.io/expedientes-judiciales/`).
2. Haz clic en **"Modo Local"** (debajo del logo o en la pantalla inicial) para abrir **Configuración de Nube**.
3. Pega la **URL de tu Worker** y tu **`API_SECRET`**, y haz clic en **Guardar y sincronizar**.
