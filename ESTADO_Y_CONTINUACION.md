# Estado del Proyecto y Guía para Continuar

> **Última actualización:** 10 de diciembre de 2026  
> **Rama sincronizada:** `main` (`gabrielcarbonel0215-gif/expedientes-judiciales`)  
> **Web publicada:** https://gabrielcarbonel0215-gif.github.io/expedientes-judiciales/  
> **Versión de caché actual:** `v=20261210-4`

---

## 1. Dónde nos quedamos (Siguiente paso inmediato)

Acabamos de implementar toda la interfaz y lógica para **subir archivos (PDF, Word, imágenes) a Google Drive y verlos en un visor integrado dentro de la app** dentro de la columna **Actuaciones (Resoluciones y Escritos)**.

**Lo único que falta hacer para activar las subidas reales es:**

1. Abrir https://script.google.com y crear un **Nuevo proyecto**.
2. Pegar el contenido completo de `backend/google-drive/Code.gs`.
3. Ir a **Implementar → Nueva implementación → Aplicación web**:
   - **Ejecutar como:** `Yo`
   - **Quién tiene acceso:** `Cualquier persona`
4. Autorizar los permisos de Google Drive y copiar la URL generada (termina en `/exec`).
5. En la app web, abrir cualquier expediente → clic en **Resoluciones** o **Escritos** → clic en el botón **Google Drive** (arriba a la derecha del modal) → pegar la URL `/exec` → **Probar conexión** → **Guardar**.
6. Probar subir un PDF de prueba y hacer clic en **Ver** para confirmar que el visor embebido (`drive.google.com/file/d/<ID>/preview`) lo renderiza sin abrir pestañas externas.
7. **(Opcional recomendado):** Una vez probada la URL `/exec`, ponerla como valor por defecto en `DEFAULT_DRIVE_CONFIG.url` dentro de `js/api.js` (y subir la versión de caché a `v=20261210-5` en `index.html` y `js/app.js`) para que todos los perfiles y dispositivos (Adriana, Natalia, celulares) ya la tengan conectada automáticamente sin configurarla manualmente.

---

## 2. Qué ya está implementado y funcionando en `main`

- **Selector inicial ("¿Quién gestiona hoy?"):**
  - Tarjetas minimalistas, edición de nombre y avatar (**Avatar Studio** con Foto, Monograma, Íconos Material Symbols y colores pastel).
  - Respaldo completo en JSON (**Descargar respaldo completo**) y **Restaurar respaldo** protegido con PIN `1234` (incluye perfiles, avatares, secciones, patrocinados, archivados, notas y actuaciones).
- **Modos de acceso y permisos:**
  - **Modo Editor** activado por defecto para todos los perfiles, **excepto Adriana**, quien entra en **Modo Lectura** y desbloquea edición con PIN `1432`.
  - Eliminación de perfiles protegida con PIN `1234`.
  - Secciones personalizadas: `AVITRASA` es exclusiva de Adriana; toda nueva sección creada pertenece exclusivamente al perfil que la creó.
- **Tabla principal y navegación:**
  - Orden de columnas: `Expediente y materia` | `Partes procesales` | `Juzgado / Especialista/Fiscal` | `Actuaciones` | `Estado y revisión`.
  - Botón superior izquierdo (logo/flecha) para volver al selector de personas + soporte completo del botón **Atrás** del navegador (`history.pushState` / `popstate`).
  - Ordenamiento inteligente por completitud (incompletos al final) con botón para alternar a orden original.
- **Detección de duplicados e importación blindada de Excel:**
  - Advertencia en tiempo real (`input` y `paste`) al escribir/pegar un número de expediente existente (en el mismo encargado o en otro).
  - Escáner y limpiador de duplicados (`⚠️ X duplicados`).
  - Importador Excel con mapeo flexible de columnas, múltiples pestañas, solo 2 modos seguros (**Solo agregar nuevos** y **Completar datos vacíos**) y botón flotante **Deshacer** por 15 segundos.
- **Actuaciones (Resoluciones y Escritos) + Google Drive:**
  - Dos chips compactos en cada fila: **Resoluciones** (azul) y **Escritos** (morado), siempre con esas etiquetas fijas y su contador numérico.
  - Modal con pestañas Resoluciones / Escritos para agregar, editar y eliminar entradas.
  - Botón **Subir PDF / Word / Imagen** (hasta 20 MB) integrado en el formulario.
  - Visor integrado de documentos (`#docViewerModal`) accesible tanto en Modo Editor como en Modo Lectura, con botones de **Descargar** y **Abrir aparte**.
  - Al eliminar o reemplazar un archivo, el script envía el archivo anterior a la Papelera de Google Drive (recuperable por 30 días).

---

## 3. Arquitectura y notas técnicas clave

- **Frontend:** HTML/CSS/JS modular sin build step (`index.html`, `styles.css`, `js/app.js`, `js/api.js`, `js/ui.js`, `js/utils.js`). Al modificar archivos JS/CSS, recordar actualizar el query string `?v=...` en `index.html` y en los `import` de `js/app.js` para evitar caché en GitHub Pages.
- **Backend principal (datos):** Cloudflare Worker + D1 en `https://expedientes-judiciales-api.savialex.workers.dev` (código en `backend/cloudflare-worker/`).
- **Persistencia de Resoluciones, Escritos y adjuntos en D1:** Se serializan dentro del campo `notas` usando el marcador `<!--ACTUACIONES:{...}-->` (`encodeNotasForWorker` / `extractActuacionesFromRaw` en `js/api.js`), por lo que sincronizan con Cloudflare D1 sin necesidad de modificar el esquema SQL ni redesplegar el Worker.
- **Backend de archivos (Google Drive):** `backend/google-drive/Code.gs`. Recibe peticiones `POST` con `Content-Type: text/plain;charset=utf-8` (para evitar preflight CORS en Apps Script) con acciones `ping`, `upload` y `trash`, validadas con `DRIVE_CONFIG.API_SECRET` (`EXPEDIENTES_DRIVE_2026` por defecto).

---

## 4. Cómo retomar en la otra laptop

```bash
git pull origin main
```

Si vas a continuar con un asistente de IA en la otra laptop, solo dile:
> *"Lee `ESTADO_Y_CONTINUACION.md` y continuemos desde el paso de conectar Google Drive."*
