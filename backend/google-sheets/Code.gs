/**
 * Google Apps Script para sincronización bidireccional en tiempo real
 * entre Google Sheets y Cloudflare Worker + D1 (regla Last-Write-Wins).
 *
 * INSTALACIÓN RÁPIDA:
 * 1. Abre tu Google Sheet -> Extensiones -> Apps Script.
 * 2. Pega todo este código en Code.gs y completa WORKER_URL y API_SECRET abajo.
 * 3. Haz clic en Implementar -> Nueva implementación -> Aplicación web:
 *    - Ejecutar como: "Yo"
 *    - Quién tiene acceso: "Cualquier usuario"
 *    Copia esa URL y guárdala en Cloudflare como secreto `SHEETS_WEBHOOK_URL`:
 *      npx wrangler secret put SHEETS_WEBHOOK_URL
 * 4. Recarga tu Google Sheet: aparecerá el menú "⚖️ Sincronizar Web".
 * 5. Para activar el envío automático al editar celdas, usa el menú:
 *    "⚖️ Sincronizar Web" -> "⚡ Activar sincronización automática (onEdit)"
 *    (o crea manualmente en Activadores un disparador "Al editarse" para `onEditInstallable`).
 */

const CONFIG = {
  WORKER_URL: 'https://expedientes-judiciales-api.savialex.workers.dev',
  API_SECRET: 'REEMPLAZAR_CON_TU_API_SECRET',
  SHEET_NAME: 'Expedientes',
  DEFAULT_ENCARGADO: 'gabriel'
};

const DEFAULT_HEADERS = [
  'expediente',
  'especialidad',
  'grupo',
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
  'notas',
  'encargado',
  'id',
  'updated_at'
];

const HEADER_ALIASES = {
  'id': 'id',
  'encargado': 'encargado',
  'responsable': 'encargado',
  'persona': 'encargado',

  'expediente': 'expediente',
  'n expediente': 'expediente',
  'no expediente': 'expediente',
  'numero de expediente': 'expediente',
  'carpeta fiscal': 'expediente',
  'codigo': 'expediente',

  'especialidad': 'especialidad',
  'grupo': 'grupo',
  'carpeta hoja': 'grupo',
  'carpeta': 'grupo',
  'hoja': 'grupo',

  'materia': 'materia',
  'delito': 'materia',
  'proceso': 'materia',

  'juzgado sala': 'juzgado_sala',
  'juzgado sala fiscalia': 'juzgado_sala',
  'juzgado': 'juzgado_sala',
  'sala': 'juzgado_sala',
  'fiscalia': 'juzgado_sala',
  'organo jurisdiccional': 'juzgado_sala',

  'especialista legal': 'especialista_legal',
  'especialista fiscal': 'especialista_legal',
  'especialista': 'especialista_legal',
  'fiscal': 'especialista_legal',

  'demandante': 'demandante',
  'demandante agraviado': 'demandante',
  'agraviado': 'demandante',
  'denunciante': 'demandante',

  'demandado': 'demandado',
  'demandado imputado': 'demandado',
  'imputado': 'demandado',
  'denunciado': 'demandado',
  'investigado': 'demandado',

  'telefono demandante': 'telefono_demandante',
  'telefono': 'telefono_demandante',
  'celular': 'telefono_demandante',

  'revisado': 'revisado',
  'pendiente': 'pendiente',

  'fecha revision': 'fecha_revision',
  'fecha de revision': 'fecha_revision',
  'ultima resolucion': 'ultima_resolucion',
  'fecha ultima': 'fecha_ultima',
  'fecha de la ultima': 'fecha_ultima',
  'fecha ultima resolucion': 'fecha_ultima',

  'notas': 'notas',
  'observaciones': 'notas',

  'updated at': 'updated_at',
  'updated_at': 'updated_at',
  'actualizado': 'updated_at'
};

const DISPLAY_HEADERS = {
  id: 'id',
  encargado: 'encargado',
  expediente: 'Expediente',
  especialidad: 'Especialidad',
  grupo: 'Grupo',
  materia: 'Materia',
  juzgado_sala: 'Juzgado / Sala',
  especialista_legal: 'Especialista Legal',
  demandante: 'Demandante',
  demandado: 'Demandado',
  telefono_demandante: 'Teléfono Demandante',
  revisado: 'Revisado',
  pendiente: 'Pendiente',
  fecha_revision: 'Fecha de Revisión',
  ultima_resolucion: 'Última Resolución',
  fecha_ultima: 'Fecha de la Última',
  notas: 'Notas',
  updated_at: 'updated_at'
};

function getConfig_() {
  const props = PropertiesService.getScriptProperties();
  return {
    workerUrl: (props.getProperty('WORKER_URL') || CONFIG.WORKER_URL || '').trim().replace(/\/+$/, ''),
    apiSecret: (props.getProperty('API_SECRET') || CONFIG.API_SECRET || '').trim(),
    sheetName: (props.getProperty('SHEET_NAME') || CONFIG.SHEET_NAME || '').trim(),
    defaultEncargado: (props.getProperty('DEFAULT_ENCARGADO') || CONFIG.DEFAULT_ENCARGADO || 'gabriel').trim()
  };
}

function normalizeHeaderName_(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[/_°.\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeExpedienteKey_(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

function parseBool_(value) {
  if (value === true || value === 1 || value === '1') return true;
  const clean = String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  return ['true', 'verdadero', 'si', '1', 'x', '✓', '✔'].indexOf(clean) !== -1;
}

function parseTimestampMs_(value) {
  if (!value) return 0;
  if (value instanceof Date) {
    const ms = value.getTime();
    return isNaN(ms) ? 0 : ms;
  }
  const ms = Date.parse(String(value).trim());
  return isNaN(ms) ? 0 : ms;
}

function toIsoStringSafe_(value) {
  if (!value) return '';
  if (value instanceof Date) {
    return isNaN(value.getTime()) ? '' : value.toISOString();
  }
  const str = String(value).trim();
  const ms = Date.parse(str);
  return isNaN(ms) ? '' : new Date(ms).toISOString();
}

function formatDateCellForApp_(value, tz) {
  if (value === null || value === undefined || value === '') return '';
  if (value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, tz, 'dd/MM/yyyy');
  }
  return String(value).trim();
}

function getTargetSheet_() {
  const cfg = getConfig_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = cfg.sheetName ? ss.getSheetByName(cfg.sheetName) : null;
  if (!sheet) {
    sheet = ss.getActiveSheet();
  }
  if (sheet.getLastRow() === 0) {
    const headerLabels = DEFAULT_HEADERS.map(function (k) {
      return DISPLAY_HEADERS[k] || k;
    });
    sheet.appendRow(headerLabels);
    sheet.getRange(1, 1, 1, headerLabels.length).setFontWeight('bold');
  }
  return sheet;
}

/**
 * Lee el mapa de columnas desde la fila 1 y crea la columna `updated_at`
 * automáticamente al final si todavía no existe.
 */
function ensureSchemaColumns_(sheet) {
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const rawHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const colByField = {};

  for (var c = 0; c < rawHeaders.length; c++) {
    const norm = normalizeHeaderName_(rawHeaders[c]);
    if (!norm) continue;
    const canonical = HEADER_ALIASES[norm];
    if (canonical && !(canonical in colByField)) {
      colByField[canonical] = c + 1; // 1-based
    }
  }

  if (!colByField.updated_at) {
    const newCol = rawHeaders.length + 1;
    const headerCell = sheet.getRange(1, newCol);
    headerCell.setValue('updated_at');
    headerCell.setFontWeight('bold');
    colByField.updated_at = newCol;
  }

  // Asegurar formato texto (@) en updated_at para no perder milisegundos ISO
  const maxRows = Math.max(sheet.getMaxRows() - 1, 1);
  sheet.getRange(2, colByField.updated_at, maxRows, 1).setNumberFormat('@');

  return {
    colByField: colByField,
    totalCols: Math.max(sheet.getLastColumn(), colByField.updated_at)
  };
}

function rowToRecord_(rowValues, colByField, tz, defaultEncargado) {
  const getVal = function (field) {
    const col = colByField[field];
    return col ? rowValues[col - 1] : '';
  };

  const expediente = String(getVal('expediente') || '').trim();
  const encargado = String(getVal('encargado') || '').trim() || defaultEncargado;
  const updatedAt = toIsoStringSafe_(getVal('updated_at'));

  return {
    id: String(getVal('id') || '').trim(),
    encargado: encargado,
    expediente: expediente,
    especialidad: String(getVal('especialidad') || '').trim() || 'Otros',
    grupo: String(getVal('grupo') || '').trim(),
    materia: String(getVal('materia') || '').trim(),
    juzgado_sala: String(getVal('juzgado_sala') || '').trim(),
    especialista_legal: String(getVal('especialista_legal') || '').trim(),
    demandante: String(getVal('demandante') || '').trim(),
    demandado: String(getVal('demandado') || '').trim(),
    telefono_demandante: String(getVal('telefono_demandante') || '').trim(),
    revisado: parseBool_(getVal('revisado')) ? 1 : 0,
    pendiente: parseBool_(getVal('pendiente')) ? 1 : 0,
    fecha_revision: formatDateCellForApp_(getVal('fecha_revision'), tz),
    ultima_resolucion: String(getVal('ultima_resolucion') || '').trim(),
    fecha_ultima: formatDateCellForApp_(getVal('fecha_ultima'), tz),
    notas: String(getVal('notas') || '').trim(),
    updated_at: updatedAt,
    deleted: 0
  };
}

function applyRecordToRowArray_(rowArray, rec, colByField, defaultEncargado) {
  const setIfMapped = function (field, value) {
    const col = colByField[field];
    if (!col) return;
    rowArray[col - 1] = value;
  };

  setIfMapped('id', rec.id || '');
  setIfMapped('encargado', rec.encargado || defaultEncargado || CONFIG.DEFAULT_ENCARGADO);
  setIfMapped('expediente', rec.expediente || '');
  setIfMapped('especialidad', rec.especialidad || 'Otros');
  setIfMapped('grupo', rec.grupo || '');
  setIfMapped('materia', rec.materia || '');
  setIfMapped('juzgado_sala', rec.juzgado_sala || '');
  setIfMapped('especialista_legal', rec.especialista_legal || '');
  setIfMapped('demandante', rec.demandante || '');
  setIfMapped('demandado', rec.demandado || '');
  setIfMapped('telefono_demandante', rec.telefono_demandante || '');
  setIfMapped('revisado', rec.revisado === 1 || rec.revisado === true || rec.revisado === 'SI' ? 'SI' : 'NO');
  setIfMapped('pendiente', rec.pendiente === 1 || rec.pendiente === true || rec.pendiente === 'SI' ? 'SI' : 'NO');
  setIfMapped('fecha_revision', rec.fecha_revision || '');
  setIfMapped('ultima_resolucion', rec.ultima_resolucion || '');
  setIfMapped('fecha_ultima', rec.fecha_ultima || '');
  setIfMapped('notas', rec.notas || '');
  setIfMapped('updated_at', rec.updated_at || new Date().toISOString());
}

function jsonOut_(ok, payload) {
  const out = ok ? Object.assign({ ok: true }, payload || {}) : { ok: false, error: String(payload) };
  return ContentService
    .createTextOutput(JSON.stringify(out))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Webhook receptor de cambios enviados en segundo plano desde Cloudflare Worker.
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const cfg = getConfig_();
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const body = JSON.parse(rawBody);

    const incomingSecret = String(body.api_secret || body.api_key || '').trim();
    if (!cfg.apiSecret || incomingSecret !== cfg.apiSecret) {
      return jsonOut_(false, 'No autorizado: API_SECRET inválida');
    }

    let records = [];
    if (Array.isArray(body.records)) {
      records = body.records;
    } else if (body.record && typeof body.record === 'object') {
      records = [body.record];
    } else if (body.payload && typeof body.payload === 'object') {
      records = [body.payload];
    }

    if (!records.length) {
      return jsonOut_(true, { applied: 0, skipped: 0, deleted: 0 });
    }

    const sheet = getTargetSheet_();
    const schema = ensureSchemaColumns_(sheet);
    const colByField = schema.colByField;
    const totalCols = schema.totalCols;

    if (!colByField.expediente) {
      return jsonOut_(false, 'La hoja no tiene columna "Expediente"');
    }

    const lastRow = sheet.getLastRow();
    const values = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, totalCols).getValues() : [];

    // Índices de filas existentes (rowNumber 1-based)
    const rowByExp = {};
    const rowById = {};
    for (var i = 0; i < values.length; i++) {
      const rowNum = i + 2;
      const expKey = normalizeExpedienteKey_(values[i][colByField.expediente - 1]);
      if (expKey && !rowByExp[expKey]) {
        rowByExp[expKey] = { rowNum: rowNum, data: values[i] };
      }
      if (colByField.id) {
        const idKey = String(values[i][colByField.id - 1] || '').trim();
        if (idKey) {
          rowById[idKey] = { rowNum: rowNum, data: values[i] };
        }
      }
    }

    let applied = 0;
    let skipped = 0;
    let deletedCount = 0;
    const rowsToDelete = [];
    const rowsToAppend = [];

    for (var r = 0; r < records.length; r++) {
      const rec = records[r];
      if (!rec || typeof rec !== 'object') continue;

      const expKey = normalizeExpedienteKey_(rec.expediente);
      const idKey = String(rec.id || '').trim();
      const match = (idKey && rowById[idKey]) || (expKey && rowByExp[expKey]) || null;

      const incomingMs = parseTimestampMs_(rec.updated_at) || Date.now();
      const isDeleted = rec.deleted === 1 || rec.deleted === true || rec.deleted === '1';

      if (match) {
        const existingUpdated = match.data[colByField.updated_at - 1];
        const existingMs = parseTimestampMs_(existingUpdated);

        // Worker -> Sheets solo sobrescribe si el cambio entrante es estrictamente más reciente
        if (incomingMs <= existingMs) {
          skipped++;
          continue;
        }

        if (isDeleted) {
          rowsToDelete.push(match.rowNum);
          deletedCount++;
          continue;
        }

        const updatedRow = match.data.slice();
        while (updatedRow.length < totalCols) updatedRow.push('');
        applyRecordToRowArray_(updatedRow, rec, colByField, cfg.defaultEncargado);

        sheet.getRange(match.rowNum, 1, 1, totalCols).setValues([updatedRow]);
        sheet.getRange(match.rowNum, colByField.updated_at).setNumberFormat('@');
        match.data = updatedRow;
        applied++;
      } else {
        if (isDeleted) {
          skipped++;
          continue;
        }
        if (!expKey) {
          skipped++;
          continue;
        }
        const newRow = new Array(totalCols).fill('');
        applyRecordToRowArray_(newRow, rec, colByField, cfg.defaultEncargado);
        rowsToAppend.push(newRow);
        applied++;
      }
    }

    if (rowsToAppend.length > 0) {
      const startRow = sheet.getLastRow() + 1;
      sheet.getRange(startRow, 1, rowsToAppend.length, totalCols).setValues(rowsToAppend);
      sheet.getRange(startRow, colByField.updated_at, rowsToAppend.length, 1).setNumberFormat('@');
    }

    // Eliminar de abajo hacia arriba para no desplazar índices
    if (rowsToDelete.length > 0) {
      rowsToDelete.sort(function (a, b) { return b - a; });
      const uniqueDeletes = [];
      for (var d = 0; d < rowsToDelete.length; d++) {
        if (uniqueDeletes.indexOf(rowsToDelete[d]) === -1) {
          uniqueDeletes.push(rowsToDelete[d]);
        }
      }
      for (var u = 0; u < uniqueDeletes.length; u++) {
        sheet.deleteRow(uniqueDeletes[u]);
      }
    }

    SpreadsheetApp.flush();
    return jsonOut_(true, { applied: applied, skipped: skipped, deleted: deletedCount });
  } catch (err) {
    return jsonOut_(false, err && err.message ? err.message : String(err));
  } finally {
    lock.releaseLock();
  }
}

/**
 * Envía un lote de registros al Cloudflare Worker con source = "sheets".
 */
function syncBatchToWorker_(records) {
  const cfg = getConfig_();
  if (!cfg.workerUrl || cfg.workerUrl.indexOf('REEMPLAZAR') !== -1) {
    throw new Error('Configura WORKER_URL al inicio de Code.gs');
  }
  if (!cfg.apiSecret || cfg.apiSecret.indexOf('REEMPLAZAR') !== -1) {
    throw new Error('Configura API_SECRET al inicio de Code.gs');
  }

  const endpoint = cfg.workerUrl + '/api/expedientes/sync';
  const CHUNK_SIZE = 100;
  var totalApplied = 0;
  var totalSkipped = 0;
  var canonicalIds = [];

  for (var i = 0; i < records.length; i += CHUNK_SIZE) {
    const chunk = records.slice(i, i + CHUNK_SIZE);
    const response = UrlFetchApp.fetch(endpoint, {
      method: 'post',
      contentType: 'application/json',
      headers: {
        'X-API-Key': cfg.apiSecret
      },
      payload: JSON.stringify({
        source: 'sheets',
        records: chunk
      }),
      muteHttpExceptions: true
    });

    const code = response.getResponseCode();
    const text = response.getContentText();
    if (code < 200 || code >= 300) {
      throw new Error('Worker HTTP ' + code + ': ' + text);
    }

    const parsed = JSON.parse(text || '{}');
    if (!parsed.ok) {
      throw new Error(parsed.error || 'Error desconocido en Cloudflare Worker');
    }

    totalApplied += parsed.applied_count || 0;
    totalSkipped += parsed.skipped_count || 0;
    if (Array.isArray(parsed.applied)) {
      canonicalIds = canonicalIds.concat(parsed.applied);
    }
  }

  return {
    applied: totalApplied,
    skipped: totalSkipped,
    records: canonicalIds
  };
}

/**
 * Procesa ediciones manuales en Google Sheets (requiere disparador instalable).
 */
function handleSheetEdit_(e) {
  if (!e || !e.range) return;

  const cfg = getConfig_();
  const sheet = e.range.getSheet();
  if (cfg.sheetName) {
    const targetSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(cfg.sheetName);
    if (targetSheet && sheet.getSheetId() !== targetSheet.getSheetId()) {
      return;
    }
  }

  const startRow = e.range.getRow();
  const numRows = e.range.getNumRows();
  if (startRow <= 1 && numRows === 1) return; // Ignorar encabezado

  const schema = ensureSchemaColumns_(sheet);
  const colByField = schema.colByField;
  const totalCols = schema.totalCols;

  if (!colByField.expediente) return;

  // Evitar bucle si el usuario/script editó únicamente la columna updated_at
  if (e.range.getNumColumns() === 1 && e.range.getColumn() === colByField.updated_at) {
    return;
  }

  const firstDataRow = Math.max(startRow, 2);
  const lastDataRow = startRow + numRows - 1;
  if (lastDataRow < firstDataRow) return;

  const rowCount = lastDataRow - firstDataRow + 1;
  const rowsData = sheet.getRange(firstDataRow, 1, rowCount, totalCols).getValues();
  const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone() || 'America/Lima';
  const nowIso = new Date().toISOString();

  const recordsToPush = [];
  const editedRowNumbers = [];

  for (var i = 0; i < rowsData.length; i++) {
    const rowNum = firstDataRow + i;
    const rec = rowToRecord_(rowsData[i], colByField, tz, cfg.defaultEncargado);
    if (!rec.expediente) continue;

    rec.updated_at = nowIso;
    const updatedCell = sheet.getRange(rowNum, colByField.updated_at);
    updatedCell.setNumberFormat('@');
    updatedCell.setValue(nowIso);

    recordsToPush.push(rec);
    editedRowNumbers.push(rowNum);
  }

  if (!recordsToPush.length) return;

  const result = syncBatchToWorker_(recordsToPush);

  // Si la hoja tiene columna id y estaba vacía, guardar el id canónico asignado por D1
  if (colByField.id && result.records && result.records.length) {
    const idMap = {};
    for (var k = 0; k < result.records.length; k++) {
      const rItem = result.records[k];
      const expKey = normalizeExpedienteKey_(rItem.expediente);
      if (expKey && rItem.id) {
        idMap[expKey] = rItem.id;
      }
    }
    for (var j = 0; j < recordsToPush.length; j++) {
      if (!recordsToPush[j].id) {
        const expKey = normalizeExpedienteKey_(recordsToPush[j].expediente);
        if (idMap[expKey]) {
          sheet.getRange(editedRowNumbers[j], colByField.id).setValue(idMap[expKey]);
        }
      }
    }
  }
}

/**
 * Handler recomendado para el disparador instalable "Al editarse".
 */
function onEditInstallable(e) {
  handleSheetEdit_(e);
}

/**
 * Si se vincula `onEdit` como disparador instalable, ignora el disparador simple
 * (AuthMode.LIMITED, que no tiene permiso para UrlFetchApp) y solo corre en FULL.
 */
function onEdit(e) {
  if (!e || e.authMode === ScriptApp.AuthMode.LIMITED) return;
  handleSheetEdit_(e);
}

/**
 * Menú personalizado al abrir el documento de Google Sheets.
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('⚖️ Sincronizar Web')
    .addItem('Empujar todos los cambios ahora', 'pushAllToWeb')
    .addSeparator()
    .addItem('⚡ Activar sincronización automática (onEdit)', 'installOnEditTrigger')
    .addToUi();
}

/**
 * Instala el disparador instalable `onEditInstallable` sin duplicados.
 */
function installOnEditTrigger() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    const fn = triggers[i].getHandlerFunction();
    if (fn === 'onEditInstallable' || fn === 'onEdit') {
      ss.toast('La sincronización automática al editar ya estaba activada.', '⚖️ Sincronizar Web', 4);
      return;
    }
  }

  ScriptApp.newTrigger('onEditInstallable')
    .forSpreadsheet(ss)
    .onEdit()
    .create();

  SpreadsheetApp.getUi().alert(
    '✅ Sincronización automática activada.\n\nCada vez que edites una celda manualmente en esta hoja, se actualizará su fecha y se enviará al Cloudflare Worker.'
  );
}

/**
 * Empuja todas las filas válidas de la hoja al Cloudflare Worker (ideal tras pegar varias filas).
 */
function pushAllToWeb() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getTargetSheet_();
  const schema = ensureSchemaColumns_(sheet);
  const colByField = schema.colByField;
  const totalCols = schema.totalCols;

  if (!colByField.expediente) {
    SpreadsheetApp.getUi().alert('No se encontró una columna "Expediente" en la fila 1.');
    return;
  }

  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) {
    ss.toast('No hay filas de expedientes para sincronizar.', '⚖️ Sincronizar Web', 4);
    return;
  }

  const cfg = getConfig_();
  const tz = ss.getSpreadsheetTimeZone() || 'America/Lima';
  const values = sheet.getRange(2, 1, lastRow - 1, totalCols).getValues();
  const nowIso = new Date().toISOString();

  const records = [];
  const stampedRows = [];

  for (var i = 0; i < values.length; i++) {
    const rec = rowToRecord_(values[i], colByField, tz, cfg.defaultEncargado);
    if (!rec.expediente) continue;

    if (!rec.updated_at) {
      rec.updated_at = nowIso;
      stampedRows.push(i + 2);
    }
    records.push(rec);
  }

  if (!records.length) {
    ss.toast('No se encontraron expedientes válidos para enviar.', '⚖️ Sincronizar Web', 4);
    return;
  }

  // Persistir updated_at en las filas nuevas antes de enviar
  for (var s = 0; s < stampedRows.length; s++) {
    const cell = sheet.getRange(stampedRows[s], colByField.updated_at);
    cell.setNumberFormat('@');
    cell.setValue(nowIso);
  }

  ss.toast('Sincronizando ' + records.length + ' expedientes con Cloudflare...', '⚖️ Sincronizar Web', 5);
  const result = syncBatchToWorker_(records);

  // Rellenar IDs canónicos si la hoja tiene columna id y estaba vacía
  if (colByField.id && result.records && result.records.length) {
    const idMap = {};
    for (var k = 0; k < result.records.length; k++) {
      const rItem = result.records[k];
      const expKey = normalizeExpedienteKey_(rItem.expediente);
      if (expKey && rItem.id) {
        idMap[expKey] = rItem.id;
      }
    }
    for (var r = 0; r < values.length; r++) {
      const expKey = normalizeExpedienteKey_(values[r][colByField.expediente - 1]);
      const existingId = String(values[r][colByField.id - 1] || '').trim();
      if (expKey && !existingId && idMap[expKey]) {
        sheet.getRange(r + 2, colByField.id).setValue(idMap[expKey]);
      }
    }
  }

  SpreadsheetApp.getUi().alert(
    '✅ Sincronización completada.\n\n' +
    '• Filas procesadas: ' + records.length + '\n' +
    '• Aplicadas en la nube: ' + result.applied + '\n' +
    '• Omitidas (versión web más reciente): ' + result.skipped
  );
}
