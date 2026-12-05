import { detectEspecialidad, generateId } from './utils.js';

/**
 * URL del Web App de Google Apps Script (Code.gs).
 * Déjala vacía ("") para usar almacenamiento local (localStorage).
 */
export const GOOGLE_SCRIPT_URL = '';

const STORAGE_KEY = 'expedientes_judiciales_v1';
const PERSONAS_KEY = 'expedientes_personas_v1';

const DEFAULT_PERSONAS = [
  {
    id: 'gabriel',
    nombre: 'Gabriel',
    rol: 'Encargado de procesos'
  }
];

const SAMPLE_EXPEDIENTES = [
  {
    id: 'exp-sample-1',
    encargado: 'gabriel',
    expediente: '00011-2023-0-0102-JR-LA-02',
    especialidad: 'Laboral',
    materia: 'DERECHOS LABORALES',
    juzgado_sala: '2° SALA LABORAL',
    especialista_legal: 'Dra. Patricia Mendoza',
    demandante: 'Carlos Alberto Quispe Rojas',
    demandado: 'Municipalidad Provincial de Chachapoyas',
    telefono_demandante: '987654321',
    revisado: true,
    pendiente: false,
    fecha_revision: '04/12/2026',
    ultima_resolucion: 'Res. 16',
    fecha_ultima: '28/11/2026',
    notas: 'Sentencia de vista confirmada. Pendiente notificación de liquidación de devengados.'
  },
  {
    id: 'exp-sample-2',
    encargado: 'gabriel',
    expediente: '00452-2024-0-0101-JR-LA-01',
    especialidad: 'Laboral',
    materia: 'REPOSICION',
    juzgado_sala: 'JUZGADO MIXTO - Sede de Condorcanqui',
    especialista_legal: 'Abg. Luis Fernando Vega',
    demandante: 'María Elena Chávez Tuesta',
    demandado: 'Gobierno Regional de Amazonas',
    telefono_demandante: '942118765',
    revisado: false,
    pendiente: true,
    fecha_revision: '',
    ultima_resolucion: 'Res. 08',
    fecha_ultima: '02/12/2026',
    notas: 'Programada audiencia de vista de la causa. Presentar escrito de alegatos.'
  },
  {
    id: 'exp-sample-3',
    encargado: 'gabriel',
    expediente: '00189-2025-0-0101-JP-FC-01',
    especialidad: 'Familia',
    materia: 'ALIMENTOS',
    juzgado_sala: '1° JUZGADO DE PAZ LETRADO',
    especialista_legal: 'Abg. Sofía Torres Díaz',
    demandante: 'Lucía Fernanda Gómez Mori',
    demandado: 'Jorge Luis Paredes Cruz',
    telefono_demandante: '956332190',
    revisado: true,
    pendiente: true,
    fecha_revision: '03/12/2026',
    ultima_resolucion: 'Res. 12',
    fecha_ultima: '01/12/2026',
    notas: 'Oficiar al banco para retención judicial del 35% de haberes.'
  },
  {
    id: 'exp-sample-4',
    encargado: 'gabriel',
    expediente: '00734-2022-0-0102-JR-CI-01',
    especialidad: 'Civil',
    materia: 'DESALOJO POR OCUPACION PRECARIA',
    juzgado_sala: 'JUZGADO CIVIL TRANSITORIO',
    especialista_legal: 'Abg. Marco Antonio Ruiz',
    demandante: 'Inversiones Nororiente S.A.C.',
    demandado: 'Rosa Angélica Huamán Silva',
    telefono_demandante: '',
    revisado: false,
    pendiente: false,
    fecha_revision: '',
    ultima_resolucion: 'Res. 21',
    fecha_ultima: '19/11/2026',
    notas: 'Esperando devolución de cédulas de notificación.'
  },
  {
    id: 'exp-sample-5',
    encargado: 'gabriel',
    expediente: '00215-2024-0-0102-JR-CA-02',
    especialidad: 'Contencioso Adm.',
    materia: 'NULIDAD DE RESOLUCION ADMINISTRATIVA',
    juzgado_sala: '2° JUZGADO CONTENCIOSO ADMINISTRATIVO',
    especialista_legal: 'Dra. Patricia Mendoza',
    demandante: 'Segundo Martín Culqui Vela',
    demandado: 'Dirección Regional de Educación',
    telefono_demandante: '918445201',
    revisado: true,
    pendiente: false,
    fecha_revision: '05/12/2026',
    ultima_resolucion: 'Res. 14',
    fecha_ultima: '04/12/2026',
    notas: 'Expediente al día, sin escritos pendientes.'
  }
];

export function isGoogleSheetsMode() {
  return Boolean(GOOGLE_SCRIPT_URL && GOOGLE_SCRIPT_URL.trim().startsWith('http'));
}

export function fetchPersonas() {
  const stored = localStorage.getItem(PERSONAS_KEY);
  if (!stored) {
    localStorage.setItem(PERSONAS_KEY, JSON.stringify(DEFAULT_PERSONAS));
    return [...DEFAULT_PERSONAS];
  }
  try {
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) && parsed.length ? parsed : [...DEFAULT_PERSONAS];
  } catch {
    return [...DEFAULT_PERSONAS];
  }
}

export function createPersona({ nombre, rol }) {
  const personas = fetchPersonas();
  const cleanName = String(nombre || '').trim();
  const baseId = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'persona';
  const uniqueId = personas.some((p) => p.id === baseId) ? `${baseId}-${Date.now().toString(36)}` : baseId;
  const newPersona = {
    id: uniqueId,
    nombre: cleanName,
    rol: String(rol || '').trim() || 'Encargado de procesos'
  };
  personas.push(newPersona);
  localStorage.setItem(PERSONAS_KEY, JSON.stringify(personas));
  return newPersona;
}

function normalizeRecord(raw) {
  const expediente = String(raw.expediente ?? '').trim();
  const materia = String(raw.materia ?? '').trim();
  const especialidad = String(raw.especialidad ?? '').trim() || detectEspecialidad(expediente, materia);

  return {
    id: raw.id ? String(raw.id) : generateId(),
    encargado: String(raw.encargado ?? '').trim() || 'gabriel',
    expediente,
    especialidad,
    materia,
    juzgado_sala: String(raw.juzgado_sala ?? '').trim(),
    especialista_legal: String(raw.especialista_legal ?? '').trim(),
    demandante: String(raw.demandante ?? '').trim(),
    demandado: String(raw.demandado ?? '').trim(),
    telefono_demandante: String(raw.telefono_demandante ?? '').trim(),
    revisado: Boolean(raw.revisado === true || raw.revisado === 'true' || raw.revisado === 'SI'),
    pendiente: Boolean(raw.pendiente === true || raw.pendiente === 'true' || raw.pendiente === 'SI'),
    fecha_revision: String(raw.fecha_revision ?? '').trim(),
    ultima_resolucion: String(raw.ultima_resolucion ?? '').trim(),
    fecha_ultima: String(raw.fecha_ultima ?? '').trim(),
    notas: String(raw.notas ?? '').trim()
  };
}

function readLocal() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(SAMPLE_EXPEDIENTES));
    return SAMPLE_EXPEDIENTES.map(normalizeRecord);
  }
  try {
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed.map(normalizeRecord) : [];
  } catch {
    return [];
  }
}

function writeLocal(items) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

async function requestAppsScript(action, payload = null) {
  if (action === 'list') {
    const response = await fetch(`${GOOGLE_SCRIPT_URL}?action=list`, { method: 'GET' });
    if (!response.ok) {
      throw new Error(`Error HTTP ${response.status} al leer Google Sheets`);
    }
    const result = await response.json();
    if (!result.ok) {
      throw new Error(result.error || 'Error en Google Apps Script');
    }
    return Array.isArray(result.data) ? result.data.map(normalizeRecord) : [];
  }

  const response = await fetch(GOOGLE_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, payload })
  });
  if (!response.ok) {
    throw new Error(`Error HTTP ${response.status} al guardar en Google Sheets`);
  }
  const result = await response.json();
  if (!result.ok) {
    throw new Error(result.error || 'Error en Google Apps Script');
  }
  return result.data;
}

export async function fetchExpedientes() {
  if (isGoogleSheetsMode()) {
    return await requestAppsScript('list');
  }
  return readLocal();
}

export async function createExpediente(data) {
  const record = normalizeRecord({ ...data, id: generateId() });
  if (isGoogleSheetsMode()) {
    await requestAppsScript('create', record);
    return record;
  }
  const items = readLocal();
  items.unshift(record);
  writeLocal(items);
  return record;
}

export async function updateExpediente(data) {
  const record = normalizeRecord(data);
  if (isGoogleSheetsMode()) {
    await requestAppsScript('update', record);
    return record;
  }
  const items = readLocal();
  const idx = items.findIndex((item) => item.id === record.id);
  if (idx !== -1) {
    items[idx] = record;
    writeLocal(items);
  }
  return record;
}

export async function deleteExpediente(id) {
  if (isGoogleSheetsMode()) {
    await requestAppsScript('delete', { id });
    return true;
  }
  const items = readLocal().filter((item) => item.id !== id);
  writeLocal(items);
  return true;
}
