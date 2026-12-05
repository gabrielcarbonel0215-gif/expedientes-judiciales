/**
 * Google Apps Script para sincronizar la app de Expedientes Judiciales con Google Sheets.
 *
 * INSTRUCCIONES:
 * 1. Abre tu Google Sheet -> Extensiones -> Apps Script.
 * 2. Pega este código en Code.gs y guarda.
 * 3. Haz clic en "Implementar" -> "Nueva implementación" -> Tipo: "Aplicación web".
 *    - Ejecutar como: "Yo"
 *    - Quién tiene acceso: "Cualquier usuario"
 * 4. Copia la URL generada y pégala en `GOOGLE_SCRIPT_URL` dentro de `js/api.js`.
 */

const SHEET_NAME = 'Expedientes';
const HEADERS = [
  'id',
  'encargado',
  'expediente',
  'especialidad',
  'materia',
  'juzgado_sala',
  'especialista_legal',
  'demandante',
  'demandado',
  'telefono_demandante',
  'revisado',
  'pendiente',
  'fecha_revision',
  'ultima_resolucion',
  'fecha_ultima',
  'notas'
];

function getTargetSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.getActiveSheet();
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  }
  return sheet;
}

function formatCellValue(key, value, tz) {
  if (key === 'revisado' || key === 'pendiente') {
    return value === true || value === 'true' || value === 'SI' || value === 'TRUE';
  }
  if ((key === 'fecha_revision' || key === 'fecha_ultima') && value instanceof Date) {
    return Utilities.formatDate(value, tz, 'dd/MM/yyyy');
  }
  return value === null || value === undefined ? '' : String(value);
}

function jsonResponse(ok, data, error) {
  const payload = ok ? { ok: true, data: data } : { ok: false, error: String(error) };
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    const sheet = getTargetSheet();
    const values = sheet.getDataRange().getValues();
    if (values.length <= 1) {
      return jsonResponse(true, []);
    }

    const tz = Session.getScriptTimeZone() || 'America/Lima';
    const headers = values[0].map(function (h) { return String(h).trim(); });
    const rows = [];

    for (var i = 1; i < values.length; i++) {
      var row = values[i];
      if (row.join('').trim() === '') continue;

      var obj = {};
      for (var c = 0; c < headers.length; c++) {
        var key = headers[c];
        obj[key] = formatCellValue(key, row[c], tz);
      }
      if (!obj.id) {
        obj.id = 'row-' + (i + 1);
      }
      rows.push(obj);
    }

    return jsonResponse(true, rows);
  } catch (err) {
    return jsonResponse(false, null, err.message || err);
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const action = body.action;
    const payload = body.payload || {};
    const sheet = getTargetSheet();

    if (action === 'create') {
      const rowValues = HEADERS.map(function (key) {
        return payload[key] !== undefined && payload[key] !== null ? payload[key] : '';
      });
      sheet.appendRow(rowValues);
      return jsonResponse(true, payload);
    }

    if (action === 'update') {
      const rowIndex = findRowIndexById(sheet, payload.id);
      if (rowIndex === -1) {
        return jsonResponse(false, null, 'Expediente no encontrado para actualizar');
      }
      const rowValues = HEADERS.map(function (key) {
        return payload[key] !== undefined && payload[key] !== null ? payload[key] : '';
      });
      sheet.getRange(rowIndex, 1, 1, HEADERS.length).setValues([rowValues]);
      return jsonResponse(true, payload);
    }

    if (action === 'delete') {
      const rowIndex = findRowIndexById(sheet, payload.id);
      if (rowIndex === -1) {
        return jsonResponse(false, null, 'Expediente no encontrado para eliminar');
      }
      sheet.deleteRow(rowIndex);
      return jsonResponse(true, { id: payload.id });
    }

    return jsonResponse(false, null, 'Acción no soportada: ' + action);
  } catch (err) {
    return jsonResponse(false, null, err.message || err);
  } finally {
    lock.releaseLock();
  }
}

function findRowIndexById(sheet, id) {
  if (!id) return -1;
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;

  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) {
      return i + 2;
    }
  }
  return -1;
}
