# Gestión y Seguimiento de Expedientes Judiciales

Aplicación web minimalista estilo Apple / iOS diseñada para desplegarse directamente en **GitHub Pages**, con persistencia inmediata en `localStorage` y soporte opcional para sincronización en tiempo real con **Google Sheets**.

## Estructura del Proyecto

- `index.html`: Estructura principal, barra superior translúcida, KPIs, tabla/tarjetas responsivas, modal de creación y panel lateral de edición.
- `styles.css`: Sistema de diseño minimalista estilo Apple / iOS.
- `js/api.js`: Capa de datos desacoplada (`localStorage` por defecto + integración con Google Apps Script mediante `GOOGLE_SCRIPT_URL`).
- `js/ui.js`: Renderizado de KPIs, tabla de escritorio, tarjetas móviles y notificaciones toast.
- `js/utils.js`: Formato de fechas `DD/MM/YYYY`, enlace WhatsApp y exportación a JSON / CSV.
- `js/app.js`: Estado de la aplicación, filtros, búsqueda instantánea y eventos.
- `Code.gs`: Script de Google Apps Script listo para copiar en tu Google Sheet.

## Despliegue en GitHub Pages

1. Sube estos archivos a un repositorio en GitHub.
2. Ve a **Settings → Pages**.
3. En **Source**, selecciona **Deploy from a branch**, elige `main` y la carpeta `/ (root)`.
4. Guarda y abre la URL pública generada.

## Conexión con Google Sheets (Opcional)

1. Abre tu hoja de cálculo en Google Sheets y ve a **Extensiones → Apps Script**.
2. Copia el contenido de `Code.gs` y guárdalo.
3. Haz clic en **Implementar → Nueva implementación → Aplicación web**.
   - **Ejecutar como:** Yo
   - **Quién tiene acceso:** Cualquier usuario
4. Copia la URL de la aplicación web y pégala en `GOOGLE_SCRIPT_URL` dentro de `js/api.js`.
