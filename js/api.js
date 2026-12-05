import { detectEspecialidad, generateId } from './utils.js';

/**
 * URL del Web App de Google Apps Script (Code.gs).
 * Déjala vacía ("") para usar almacenamiento local (localStorage).
 */
export const GOOGLE_SCRIPT_URL = '';

const STORAGE_KEY = 'expedientes_app_v2';
const LEGACY_STORAGE_KEYS = ['expedientes_judiciales_v1'];
const PERSONAS_KEY = 'expedientes_personas_v1';

// Limpia claves antiguas para evitar que queden datos ficticios en caché
LEGACY_STORAGE_KEYS.forEach((legacyKey) => {
  try {
    localStorage.removeItem(legacyKey);
  } catch {
    // Ignorar si localStorage no está disponible
  }
});

const DEFAULT_PERSONAS = [
  {
    id: 'gabriel',
    nombre: 'Gabriel',
    rol: 'Encargado de procesos'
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
  const juzgado_sala = String(raw.juzgado_sala ?? '').trim();
  const especialidad =
    String(raw.especialidad ?? '').trim() ||
    detectEspecialidad(expediente, materia, juzgado_sala);

  return {
    id: raw.id ? String(raw.id) : generateId(),
    encargado: String(raw.encargado ?? '').trim() || 'gabriel',
    grupo: String(raw.grupo ?? '').trim(),
    expediente,
    especialidad,
    materia,
    juzgado_sala,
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
    return [];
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

export async function clearExpedientesForPersona(personaId) {
  const all = await fetchExpedientes();
  const toDelete = all.filter((item) => item.encargado === personaId);

  if (isGoogleSheetsMode()) {
    for (const item of toDelete) {
      await requestAppsScript('delete', { id: item.id });
    }
    return all.filter((item) => item.encargado !== personaId);
  }

  const remaining = all.filter((item) => item.encargado !== personaId);
  writeLocal(remaining);
  return remaining;
}

export async function bulkImportExpedientes(importedRecords, { personaId, mode }) {
  const normalizedIncoming = importedRecords.map((r) => normalizeRecord({ ...r, encargado: personaId }));

  if (mode === 'replace') {
    if (isGoogleSheetsMode()) {
      await clearExpedientesForPersona(personaId);
      for (const rec of normalizedIncoming) {
        await requestAppsScript('create', rec);
      }
      return await fetchExpedientes();
    }
    const others = readLocal().filter((item) => item.encargado !== personaId);
    const next = [...normalizedIncoming, ...others];
    writeLocal(next);
    return next;
  }

  // Modo merge: agregar / actualizar sin duplicar (comparando por número de expediente)
  const current = await fetchExpedientes();
  const next = [...current];

  for (const incoming of normalizedIncoming) {
    const key = incoming.expediente.toLowerCase();
    const existingIdx = key
      ? next.findIndex((item) => item.encargado === personaId && item.expediente.toLowerCase() === key)
      : -1;

    if (existingIdx !== -1) {
      const merged = normalizeRecord({
        ...incoming,
        id: next[existingIdx].id,
        notas: incoming.notas || next[existingIdx].notas
      });
      next[existingIdx] = merged;
      if (isGoogleSheetsMode()) {
        await requestAppsScript('update', merged);
      }
    } else {
      next.unshift(incoming);
      if (isGoogleSheetsMode()) {
        await requestAppsScript('create', incoming);
      }
    }
  }

  if (!isGoogleSheetsMode()) {
    writeLocal(next);
  }
  return next;
}
