/**
 * Utilidades de formato, detección de especialidad, completitud, Excel (SheetJS) y exportación.
 */

export const ESPECIALIDADES = [
  { name: 'Laboral', color: '#007AFF', bg: 'rgba(0, 122, 255, 0.12)' },
  { name: 'Civil', color: '#34C759', bg: 'rgba(52, 199, 89, 0.14)' },
  { name: 'Familia', color: '#FF9500', bg: 'rgba(255, 149, 0, 0.14)' },
  { name: 'Penal', color: '#FF3B30', bg: 'rgba(255, 59, 48, 0.12)' },
  { name: 'Contencioso Adm.', color: '#AF52DE', bg: 'rgba(175, 82, 222, 0.14)' },
  { name: 'Constitucional', color: '#5856D6', bg: 'rgba(88, 86, 214, 0.14)' },
  { name: 'Otros', color: '#8E8E93', bg: 'rgba(142, 142, 147, 0.14)' }
];

const EXTRA_ESPECIALIDADES = [
  { name: 'AVITRASA', color: '#0D9488', bg: 'rgba(13, 148, 136, 0.12)' }
];

export function getEspecialidadMeta(name) {
  return (
    ESPECIALIDADES.find((e) => e.name === name) ||
    EXTRA_ESPECIALIDADES.find((e) => e.name === name) ||
    ESPECIALIDADES[ESPECIALIDADES.length - 1]
  );
}

export function isAvitrasaItem(item) {
  if (!item || item.archivado) return false;
  return [item.especialidad, item.grupo, item.demandante, item.demandado].some((val) =>
    String(val || '').toUpperCase().includes('AVITRASA')
  );
}

export function isCarpetaFiscalItem(item) {
  if (!item || item.archivado) return false;
  if (String(item.especialidad || '').trim().toLowerCase() === 'carpetas fiscales') return true;
  const exp = stripAccentsUpper(item.expediente);
  const juz = stripAccentsUpper(item.juzgado_sala);
  if (exp.includes('-PE-')) return false;
  return exp.startsWith('CF') || exp.startsWith('C.F.') || /^\d{8,}/.test(exp) || juz.includes('FISCALIA');
}

export function matchesGrupoSection(item, grupoName) {
  if (!item || item.archivado || !grupoName) return false;
  const target = String(grupoName).trim().toLowerCase();
  if (String(item.grupo || '').trim().toLowerCase() === target) {
    return true;
  }
  if (target === 'avitrasa') {
    return isAvitrasaItem(item);
  }
  if (target === 'carpetas fiscales') {
    return isCarpetaFiscalItem(item);
  }
  return false;
}

function stripAccentsUpper(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

const PENAL_KEYWORDS = [
  'ESTAFA',
  'USURPACION',
  'COLUSION',
  'SECUESTRO',
  'QUERELLA',
  'APROPIACION',
  'VIOLACION',
  'ORGANIZACION CRIMINAL'
];

/**
 * Detecta automáticamente la especialidad general leyendo la nomenclatura del expediente,
 * la materia y el juzgado/fiscalía.
 */
export function detectEspecialidad(expediente = '', materia = '', juzgado = '') {
  const exp = stripAccentsUpper(expediente);
  const mat = stripAccentsUpper(materia);
  const juz = stripAccentsUpper(juzgado);

  const isLongFiscalCode = /^\d{8,}/.test(exp);
  const isPenalByCode = exp.includes('-PE-') || exp.startsWith('CF') || exp.startsWith('C.F.') || isLongFiscalCode;
  const isPenalByJuzgado = juz.includes('FISCALIA') || juz.includes('PENAL');
  const isPenalByMateria = PENAL_KEYWORDS.some((kw) => mat.includes(kw));

  if (isPenalByCode || isPenalByJuzgado || isPenalByMateria) {
    return 'Penal';
  }

  if (exp.includes('-LA-')) {
    if (mat.includes('CONTENCIOSO') || mat.includes('ADMINISTRATIV')) {
      return 'Contencioso Adm.';
    }
    return 'Laboral';
  }
  if (exp.includes('-CI-')) return 'Civil';
  if (exp.includes('-FC-') || exp.includes('-FT-') || exp.includes('-FA-')) return 'Familia';
  if (exp.includes('-CA-')) return 'Contencioso Adm.';
  if (exp.includes('-DC-') || exp.includes('-CO-')) return 'Constitucional';
  return 'Otros';
}

const COMPLETENESS_FIELDS = [
  'expediente',
  'materia',
  'juzgado_sala',
  'especialista_legal',
  'demandante',
  'demandado',
  'ultima_resolucion'
];

export function normalizeExpedienteKey(texto) {
  return String(texto || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function getCompletenessScore(item) {
  let score = 0;
  for (const field of COMPLETENESS_FIELDS) {
    if (String(item?.[field] ?? '').trim() !== '') {
      score += 1;
    }
  }
  return score;
}

function parseTimestampMs(val) {
  const ms = Date.parse(val || '');
  return Number.isFinite(ms) ? ms : 0;
}

export function findDuplicateGroups(records) {
  const buckets = new Map();
  for (const item of records || []) {
    const key = normalizeExpedienteKey(item?.expediente);
    if (!key) continue;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(item);
  }

  const groups = [];
  let extraCount = 0;
  for (const [key, items] of buckets.entries()) {
    if (items.length < 2) continue;
    const sorted = [...items].sort((a, b) => {
      const scoreDiff = getCompletenessScore(b) - getCompletenessScore(a);
      if (scoreDiff !== 0) return scoreDiff;
      return parseTimestampMs(b.updated_at) - parseTimestampMs(a.updated_at);
    });
    extraCount += sorted.length - 1;
    groups.push({
      key,
      expediente: sorted[0].expediente,
      items: sorted
    });
  }

  return { groups, extraCount };
}

export function analyzeImportDuplicates(incomingRecords, existingRecords) {
  const existingKeys = new Set();
  for (const item of existingRecords || []) {
    const key = normalizeExpedienteKey(item?.expediente);
    if (key) existingKeys.add(key);
  }

  const seenInFile = new Set();
  let newCount = 0;
  let existingCount = 0;
  let internalDupCount = 0;

  for (const rec of incomingRecords || []) {
    const key = normalizeExpedienteKey(rec?.expediente);
    if (!key) {
      newCount += 1;
      continue;
    }
    if (seenInFile.has(key)) {
      internalDupCount += 1;
      continue;
    }
    seenInFile.add(key);
    if (existingKeys.has(key)) {
      existingCount += 1;
    } else {
      newCount += 1;
    }
  }

  return { newCount, existingCount, internalDupCount };
}

export function getTodayFormatted() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDateInputMask(value) {
  const digits = String(value || '').replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildWhatsAppUrl(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  const normalized = digits.length === 9 && digits.startsWith('9') ? `51${digits}` : digits;
  return `https://wa.me/${normalized}`;
}

export function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `exp_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/* =========================================================
   LECTURA Y MAPEO FLEXIBLE DE EXCEL (SheetJS)
   ========================================================= */
function normalizeHeader(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[/_°.\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const HEADER_ALIASES = {
  // Expediente
  'expediente': 'expediente',
  'n expediente': 'expediente',
  'no expediente': 'expediente',
  'numero de expediente': 'expediente',
  'carpeta fiscal': 'expediente',
  'codigo': 'expediente',

  // Materia
  'materia': 'materia',
  'delito': 'materia',
  'proceso': 'materia',

  // Juzgado / Sala / Fiscalía
  'juzgado sala': 'juzgado_sala',
  'juzgado sala fiscalia': 'juzgado_sala',
  'juzgado': 'juzgado_sala',
  'sala': 'juzgado_sala',
  'juez': 'juzgado_sala',
  'fiscalia': 'juzgado_sala',
  'dependencia': 'juzgado_sala',
  'organo jurisdiccional': 'juzgado_sala',

  // Especialista / Fiscal
  'especialista legal': 'especialista_legal',
  'especialista fiscal': 'especialista_legal',
  'especialista': 'especialista_legal',
  'fiscal': 'especialista_legal',

  // Demandante / Agraviado
  'demandante': 'demandante',
  'demandante agraviado': 'demandante',
  'agraviado': 'demandante',
  'denunciante': 'demandante',

  // Demandado / Imputado
  'demandado': 'demandado',
  'demandado imputado': 'demandado',
  'imputado': 'demandado',
  'denunciado': 'demandado',
  'investigado': 'demandado',

  // Teléfono
  'telefono demandante': 'telefono_demandante',
  'telefono': 'telefono_demandante',
  'celular': 'telefono_demandante',

  // Estados y seguimiento
  'revisado': 'revisado',
  'pendiente': 'pendiente',
  'fecha de revision': 'fecha_revision',
  'fecha revision': 'fecha_revision',
  'ultima resolucion': 'ultima_resolucion',
  'fecha de la ultima': 'fecha_ultima',
  'fecha ultima': 'fecha_ultima',
  'fecha ultima resolucion': 'fecha_ultima',
  'notas': 'notas',
  'observaciones': 'notas'
};

export function parseExcelBoolean(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  const str = String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  return ['true', 'verdadero', 'si', '1', 'x', '✓', '✔', '☑'].includes(str);
}

export function parseExcelDate(value) {
  if (value === null || value === undefined || value === '') return '';

  if (typeof value === 'number' && value > 0 && window.XLSX?.SSF?.parse_date_code) {
    const parsed = window.XLSX.SSF.parse_date_code(value);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.d).padStart(2, '0')}/${String(parsed.m).padStart(2, '0')}/${parsed.y}`;
    }
  }

  if (value instanceof Date && !isNaN(value.getTime())) {
    const dd = String(value.getDate()).padStart(2, '0');
    const mm = String(value.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${value.getFullYear()}`;
  }

  const str = String(value).trim();
  if (!str) return '';

  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[3].padStart(2, '0')}/${isoMatch[2].padStart(2, '0')}/${isoMatch[1]}`;
  }

  const slashMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (slashMatch) {
    const year = slashMatch[3].length === 2 ? `20${slashMatch[3]}` : slashMatch[3];
    return `${slashMatch[1].padStart(2, '0')}/${slashMatch[2].padStart(2, '0')}/${year}`;
  }

  return str;
}

export async function readExcelWorkbook(file) {
  if (!window.XLSX) {
    throw new Error('La librería SheetJS (xlsx) no está disponible.');
  }
  const buffer = await file.arrayBuffer();
  const workbook = window.XLSX.read(buffer, { type: 'array', cellDates: false });
  return {
    workbook,
    sheetNames: workbook.SheetNames || []
  };
}

function parseSingleWorksheet(sheet, sheetName, { activePersonaId, includeGrupo }) {
  const colsMeta = sheet['!cols'] || [];
  const rows = window.XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
  if (!rows.length) return [];

  let headerRowIdx = -1;
  let colMap = {};

  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const candidate = rows[r];
    const tempMap = {};
    let matches = 0;

    candidate.forEach((cell, cIdx) => {
      if (colsMeta[cIdx]?.hidden) return;
      const norm = normalizeHeader(cell);
      if (!norm) return;
      const mapped = HEADER_ALIASES[norm];
      if (mapped && !(mapped in tempMap)) {
        tempMap[mapped] = cIdx;
        matches += 1;
      }
    });

    if (matches >= 2) {
      headerRowIdx = r;
      colMap = tempMap;
      break;
    }
  }

  if (headerRowIdx === -1) {
    return [];
  }

  // Si Demandante está mapeado y la columna inmediatamente siguiente no tiene encabezado, mapearla como Demandado
  if (colMap.demandante !== undefined && colMap.demandado === undefined) {
    const nextColIdx = colMap.demandante + 1;
    const headerRow = rows[headerRowIdx];
    const nextHeader = normalizeHeader(headerRow[nextColIdx]);
    if (!nextHeader && !colsMeta[nextColIdx]?.hidden) {
      colMap.demandado = nextColIdx;
    }
  }

  const imported = [];
  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;

    const getVal = (field) => {
      const idx = colMap[field];
      return idx !== undefined ? row[idx] : '';
    };

    const expediente = String(getVal('expediente') ?? '').trim();
    const demandante = String(getVal('demandante') ?? '').trim();

    if (!expediente && !demandante) continue;

    const materia = String(getVal('materia') ?? '').trim();
    const juzgado_sala = String(getVal('juzgado_sala') ?? '').trim();

    imported.push({
      id: generateId(),
      encargado: activePersonaId || 'gabriel',
      grupo: includeGrupo ? sheetName : '',
      expediente,
      especialidad: detectEspecialidad(expediente, materia, juzgado_sala),
      materia,
      juzgado_sala,
      especialista_legal: String(getVal('especialista_legal') ?? '').trim(),
      demandante,
      demandado: String(getVal('demandado') ?? '').trim(),
      telefono_demandante: String(getVal('telefono_demandante') ?? '').trim(),
      revisado: parseExcelBoolean(getVal('revisado')),
      pendiente: parseExcelBoolean(getVal('pendiente')),
      fecha_revision: parseExcelDate(getVal('fecha_revision')),
      ultima_resolucion: String(getVal('ultima_resolucion') ?? '').trim(),
      fecha_ultima: parseExcelDate(getVal('fecha_ultima')),
      notas: String(getVal('notas') ?? '').trim()
    });
  }

  return imported;
}

export function parseWorkbookSheets(workbook, { sheetSelection = '__ALL__', activePersonaId }) {
  const sheetNames = workbook.SheetNames || [];
  const hasMultipleSheets = sheetNames.length > 1;
  const targetNames = sheetSelection === '__ALL__' ? sheetNames : [sheetSelection];

  let allRecords = [];
  for (const name of targetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;
    const records = parseSingleWorksheet(sheet, name, {
      activePersonaId,
      includeGrupo: hasMultipleSheets
    });
    allRecords = allRecords.concat(records);
  }
  return allRecords;
}

/* =========================================================
   EXPORTACIÓN (XLSX, CSV, JSON)
   ========================================================= */
const EXPORT_FIELDS = [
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
  'patrocinado',
  'archivado',
  'notas'
];

export function exportAsXlsx(records) {
  if (!window.XLSX) {
    throw new Error('La librería SheetJS (xlsx) no está disponible.');
  }

  const rows = records.map((item) => ({
    'Expediente': item.expediente || '',
    'Especialidad': item.especialidad || '',
    'Carpeta / Hoja': item.grupo || '',
    'Materia': item.materia || '',
    'Juzgado / Sala': item.juzgado_sala || '',
    'Especialista/Fiscal': item.especialista_legal || '',
    'Demandante/Agraviado': item.demandante || '',
    'Demandado/Imputado': item.demandado || '',
    'Teléfono Demandante/Agraviado': item.telefono_demandante || '',
    'Revisado': item.revisado ? 'Sí' : 'No',
    'Pendiente': item.pendiente ? 'Sí' : 'No',
    'Fecha de Revisión': item.fecha_revision || '',
    'Última Resolución': item.ultima_resolucion || '',
    'Fecha de la Última': item.fecha_ultima || '',
    'Patrocinado': item.patrocinado || '',
    'Archivado': item.archivado ? 'Sí' : 'No',
    'Notas': item.notas || ''
  }));

  const worksheet = window.XLSX.utils.json_to_sheet(rows);
  const workbook = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(workbook, worksheet, 'Expedientes');
  window.XLSX.writeFile(workbook, `expedientes_${getDateSlug()}.xlsx`);
}

export function exportAsJson(records) {
  const clean = records.map((item) => {
    const obj = {};
    EXPORT_FIELDS.forEach((field) => {
      obj[field] = item[field] ?? '';
    });
    return obj;
  });

  const blob = new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json;charset=utf-8' });
  triggerDownload(blob, `expedientes_${getDateSlug()}.json`);
}

export function exportAsCsv(records) {
  const header = EXPORT_FIELDS.join(',');
  const rows = records.map((item) =>
    EXPORT_FIELDS.map((field) => {
      const val = item[field];
      const str = typeof val === 'boolean' ? (val ? 'SI' : 'NO') : String(val ?? '');
      return `"${str.replace(/"/g, '""')}"`;
    }).join(',')
  );

  const csvContent = '\uFEFF' + [header, ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `expedientes_${getDateSlug()}.csv`);
}

function getDateSlug() {
  return getTodayFormatted().split('/').reverse().join('-');
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}