/**
 * Google Apps Script — Almacenamiento automático en Google Drive
 * para Resoluciones y Escritos de "Expedientes Judiciales".
 *
 * INSTALACIÓN (una sola vez, ~2 minutos):
 * 1. Ve a https://script.google.com y haz clic en "Nuevo proyecto".
 * 2. Borra el contenido inicial y pega todo este archivo.
 * 3. Opcional: cambia API_SECRET abajo (debe coincidir con el que pongas en la app).
 * 4. Haz clic en "Implementar" -> "Nueva implementación" -> tipo "Aplicación web":
 *    - Descripción: Expedientes Drive API
 *    - Ejecutar como: Yo
 *    - Quién tiene acceso: Cualquier persona
 * 5. Autoriza los permisos de Google Drive cuando te lo pida.
 * 6. Copia la "URL de la aplicación web" (termina en /exec) y pégala en la app
 *    dentro de Actuaciones -> Configurar Google Drive.
 */

const DRIVE_CONFIG = {
  ROOT_FOLDER_NAME: 'Expedientes Judiciales',
  API_SECRET: 'EXPEDIENTES_DRIVE_2026',
  MAX_FILE_BYTES: 22 * 1024 * 1024 // ~22 MB
};

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function sanitizeFolderName(name, fallback) {
  const clean = String(name || '')
    .replace(/[\\/:*?"<>|#%]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return clean || fallback;
}

function getOrCreateFolder(parent, name) {
  const iter = parent.getFoldersByName(name);
  if (iter.hasNext()) {
    return iter.next();
  }
  return parent.createFolder(name);
}

function getOrCreateRootFolder() {
  const iter = DriveApp.getFoldersByName(DRIVE_CONFIG.ROOT_FOLDER_NAME);
  if (iter.hasNext()) {
    return iter.next();
  }
  return DriveApp.createFolder(DRIVE_CONFIG.ROOT_FOLDER_NAME);
}

function doGet(e) {
  return jsonResponse({
    ok: true,
    service: 'expedientes-drive',
    version: '1.0',
    rootFolder: DRIVE_CONFIG.ROOT_FOLDER_NAME
  });
}

function doPost(e) {
  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const data = JSON.parse(rawBody);

    if (DRIVE_CONFIG.API_SECRET && String(data.secret || '') !== DRIVE_CONFIG.API_SECRET) {
      return jsonResponse({ ok: false, error: 'Clave secreta incorrecta.' });
    }

    const action = String(data.action || 'upload').toLowerCase();

    if (action === 'ping') {
      return jsonResponse({ ok: true, service: 'expedientes-drive' });
    }

    if (action === 'trash') {
      const fileId = String(data.fileId || '').trim();
      if (!fileId) {
        return jsonResponse({ ok: false, error: 'Falta fileId.' });
      }
      try {
        const file = DriveApp.getFileById(fileId);
        file.setTrashed(true);
      } catch (err) {
        // Si ya fue eliminado, devolver ok igualmente
      }
      return jsonResponse({ ok: true, trashed: true, fileId: fileId });
    }

    if (action === 'upload') {
      const base64 = String(data.base64 || '').trim();
      if (!base64) {
        return jsonResponse({ ok: false, error: 'No se recibió contenido del archivo.' });
      }

      const bytes = Utilities.base64Decode(base64);
      if (bytes.length > DRIVE_CONFIG.MAX_FILE_BYTES) {
        return jsonResponse({
          ok: false,
          error: 'El archivo excede el tamaño máximo permitido (20 MB).'
        });
      }

      const mimeType = String(data.mimeType || 'application/octet-stream').trim();
      const rawFileName = String(data.fileName || 'documento.pdf').trim();
      const cleanFileName = sanitizeFolderName(rawFileName, 'documento.pdf');

      const expFolderName = sanitizeFolderName(data.expediente, 'Sin Expediente');
      const tipoFolderName =
        String(data.tipo || '').toLowerCase() === 'escritos' ? 'Escritos' : 'Resoluciones';

      const rootFolder = getOrCreateRootFolder();
      const expFolder = getOrCreateFolder(rootFolder, expFolderName);
      const tipoFolder = getOrCreateFolder(expFolder, tipoFolderName);

      const blob = Utilities.newBlob(bytes, mimeType, cleanFileName);
      const file = tipoFolder.createFile(blob);

      // Permite que el visor integrado en la app muestre el archivo sin pedir login de Google
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

      const fileId = file.getId();
      return jsonResponse({
        ok: true,
        fileId: fileId,
        fileName: file.getName(),
        mimeType: file.getMimeType(),
        size: file.getSize(),
        previewUrl: 'https://drive.google.com/file/d/' + fileId + '/preview',
        viewUrl: 'https://drive.google.com/file/d/' + fileId + '/view',
        downloadUrl: 'https://drive.google.com/uc?export=download&id=' + fileId
      });
    }

    return jsonResponse({ ok: false, error: 'Acción no reconocida: ' + action });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}
