import { detectEspecialidad, generateId } from './utils.js';

export const DEFAULT_WORKER_URL = 'https://expedientes-judiciales-api.savialex.workers.dev';
export const PUBLIC_APP_URL = 'https://gabrielcarbonel0215-gif.github.io/expedientes-judiciales/';

const STORAGE_KEY = 'expedientes_app_v2';
const OUTBOX_KEY = 'expedientes_sync_outbox_v1';
const CLOUD_CONFIG_KEY = 'expedientes_cloud_config_v1';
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

const syncListeners = new Set();
let currentSyncState = {
  mode: 'local', // 'local' | 'synced' | 'syncing' | 'pending' | 'error'
  message: 'Modo Local',
  lastSyncAt: null,
  pendingCount: 0
};

let cloudChain = Promise.resolve();

function runQueuedCloudTask(fn) {
  const next = cloudChain.then(fn, fn);
  cloudChain = next.catch(() => {});
  return next;
}

export function normalizePersonaId(value) {
  const normalized = String(value || 'gabriel')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || 'gabriel';
}

function formatPersonaDisplayName(raw) {
  const clean = String(raw || '').trim();
  if (!clean) return 'Gabriel';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function parseBoolValue(value) {
  if (value === true || value === 1 || value === '1') return true;
  if (typeof value === 'string') {
    const clean = value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();
    return ['true', 'verdadero', 'si', '1', 'x'].includes(clean);
  }
  return false;
}

function normalizeIsoDate(value) {
  if (value) {
    const ms = Date.parse(String(value).trim());
    if (!Number.isNaN(ms)) {
      return new Date(ms).toISOString();
    }
  }
  return new Date().toISOString();
}

function parseEpochMs(value) {
  if (!value) return 0;
  const ms = Date.parse(String(value).trim());
  return Number.isNaN(ms) ? 0 : ms;
}

export function getCloudConfig() {
  try {
    const raw = localStorage.getItem(CLOUD_CONFIG_KEY);
    if (!raw) return { workerUrl: DEFAULT_WORKER_URL, apiKey: '', lastSyncAt: '' };
    const parsed = JSON.parse(raw);
    const savedUrl = String(parsed?.workerUrl || '').trim().replace(/\/+$/, '');
    return {
      workerUrl: savedUrl || DEFAULT_WORKER_URL,
      apiKey: String(parsed?.apiKey || '').trim(),
      lastSyncAt: String(parsed?.lastSyncAt || '').trim()
    };
  } catch {
    return { workerUrl: DEFAULT_WORKER_URL, apiKey: '', lastSyncAt: '' };
  }
}

export function buildMagicShareLink(apiKey = getCloudConfig().apiKey) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) return '';
  return `${PUBLIC_APP_URL}#key=${encodeURIComponent(cleanKey)}`;
}

/**
 * Extrae `#key=...` o `?key=...` de la URL actual, limpia la barra de direcciones
 * inmediatamente con `history.replaceState` y guarda la clave en `localStorage`.
 */
export function consumeMagicKeyFromUrl() {
  if (typeof window === 'undefined') return '';

  const searchParams = new URLSearchParams(window.location.search || '');
  let magicKey = (searchParams.get('key') || '').trim();

  let nextHash = window.location.hash || '';
  if (!magicKey && nextHash) {
    const rawHash = nextHash.startsWith('#') ? nextHash.slice(1) : nextHash;
    const hashParams = new URLSearchParams(rawHash.startsWith('/') ? '' : rawHash);
    const fromHash = (hashParams.get('key') || '').trim();
    if (fromHash) {
      magicKey = fromHash;
      hashParams.delete('key');
      const remainingHash = hashParams.toString();
      nextHash = remainingHash ? `#${remainingHash}` : '#/';
    }
  }

  if (!magicKey) return '';

  if (searchParams.has('key')) {
    searchParams.delete('key');
  }
  const remainingSearch = searchParams.toString();
  const cleanUrl = `${window.location.pathname}${remainingSearch ? `?${remainingSearch}` : ''}${nextHash || '#/'}`;
  window.history.replaceState(window.history.state, '', cleanUrl);

  const existingLocal = readLocal();
  const currentCfg = getCloudConfig();
  setCloudConfigStorage({
    workerUrl: currentCfg.workerUrl || DEFAULT_WORKER_URL,
    apiKey: magicKey,
    lastSyncAt: ''
  });
  if (existingLocal.length > 0) {
    queueOutboxRecords(existingLocal);
  }
  initInitialSyncState();
  return magicKey;
}

export function isCloudMode() {
  const cfg = getCloudConfig();
  return Boolean(cfg.workerUrl && cfg.workerUrl.startsWith('http') && cfg.apiKey);
}

// Compatibilidad con nombre anterior
export function isGoogleSheetsMode() {
  return isCloudMode();
}

export function getSyncState() {
  return { ...currentSyncState };
}

export function subscribeSyncStatus(listener) {
  syncListeners.add(listener);
  listener(getSyncState());
  return () => syncListeners.delete(listener);
}

function emitSyncState(patch) {
  const outboxCount = Object.keys(readOutbox()).length;
  currentSyncState = {
    ...currentSyncState,
    ...patch,
    pendingCount: outboxCount
  };
  const snapshot = getSyncState();
  syncListeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch {
      // No propagar errores de listeners UI
    }
  });
}

function initInitialSyncState() {
  const cfg = getCloudConfig();
  const pendingCount = Object.keys(readOutbox()).length;
  if (!isCloudMode()) {
    currentSyncState = {
      mode: 'local',
      message: 'Modo Local',
      lastSyncAt: null,
      pendingCount: 0
    };
    return;
  }
  currentSyncState = {
    mode: pendingCount > 0 ? 'pending' : 'synced',
    message: pendingCount > 0 ? `Pendiente (${pendingCount})` : 'Sincronizado',
    lastSyncAt: cfg.lastSyncAt || null,
    pendingCount
  };
}

function setCloudConfigStorage(nextConfig) {
  localStorage.setItem(CLOUD_CONFIG_KEY, JSON.stringify(nextConfig));
}

export function clearCloudConfig() {
  localStorage.removeItem(CLOUD_CONFIG_KEY);
  localStorage.removeItem(OUTBOX_KEY);
  emitSyncState({
    mode: 'local',
    message: 'Modo Local',
    lastSyncAt: null,
    pendingCount: 0
  });
}

export function fetchPersonas() {
  const stored = localStorage.getItem(PERSONAS_KEY);
  if (stored === null) {
    localStorage.setItem(PERSONAS_KEY, JSON.stringify(DEFAULT_PERSONAS));
    return [...DEFAULT_PERSONAS];
  }
  try {
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed : [...DEFAULT_PERSONAS];
  } catch {
    return [...DEFAULT_PERSONAS];
  }
}

export function createPersona({ nombre, rol }) {
  const personas = fetchPersonas();
  const cleanName = String(nombre || '').trim();
  const baseId = normalizePersonaId(cleanName) || 'persona';
  const uniqueId = personas.some((p) => p.id === baseId)
    ? `${baseId}-${Date.now().toString(36)}`
    : baseId;
  const newPersona = {
    id: uniqueId,
    nombre: cleanName,
    rol: String(rol || '').trim() || 'Encargado de procesos'
  };
  personas.push(newPersona);
  localStorage.setItem(PERSONAS_KEY, JSON.stringify(personas));
  return newPersona;
}

export async function deletePersona(personaId) {
  const targetNorm = normalizePersonaId(personaId);
  const personas = fetchPersonas();
  const nextPersonas = personas.filter(
    (p) => p.id !== personaId && normalizePersonaId(p.id) !== targetNorm
  );
  localStorage.setItem(PERSONAS_KEY, JSON.stringify(nextPersonas));
  const remainingExpedientes = await clearExpedientesForPersona(personaId);
  return { personas: nextPersonas, expedientes: remainingExpedientes };
}

function resolvePersonaId(rawEncargado, personasList) {
  const normId = normalizePersonaId(rawEncargado);
  const rawLower = String(rawEncargado || '').trim().toLowerCase();
  const match = personasList.find(
    (p) =>
      p.id.toLowerCase() === rawLower ||
      p.id === normId ||
      normalizePersonaId(p.nombre) === normId
  );
  return match ? match.id : normId;
}

function discoverPersonasFromRecords(rawRecords) {
  if (!Array.isArray(rawRecords) || !rawRecords.length) return fetchPersonas();
  const personas = fetchPersonas();
  let changed = false;

  for (const raw of rawRecords) {
    const rawEnc = String(raw?.encargado || '').trim();
    if (!rawEnc) continue;
    const normId = normalizePersonaId(rawEnc);
    const exists = personas.some(
      (p) =>
        p.id.toLowerCase() === rawEnc.toLowerCase() ||
        p.id === normId ||
        normalizePersonaId(p.nombre) === normId
    );
    if (!exists) {
      personas.push({
        id: normId,
        nombre: formatPersonaDisplayName(rawEnc),
        rol: 'Encargado de procesos'
      });
      changed = true;
    }
  }

  if (changed) {
    localStorage.setItem(PERSONAS_KEY, JSON.stringify(personas));
  }
  return personas;
}

function normalizeRecord(raw, personas = null) {
  const activePersonas = personas || fetchPersonas();
  const expediente = String(raw.expediente ?? '').trim();
  const materia = String(raw.materia ?? '').trim();
  const juzgado_sala = String(raw.juzgado_sala ?? '').trim();
  const especialidad =
    String(raw.especialidad ?? '').trim() ||
    detectEspecialidad(expediente, materia, juzgado_sala);

  return {
    id: raw.id ? String(raw.id).trim() : generateId(),
    encargado: resolvePersonaId(raw.encargado, activePersonas),
    grupo: String(raw.grupo ?? '').trim(),
    expediente,
    especialidad,
    materia,
    juzgado_sala,
    especialista_legal: String(raw.especialista_legal ?? '').trim(),
    demandante: String(raw.demandante ?? '').trim(),
    demandado: String(raw.demandado ?? '').trim(),
    telefono_demandante: String(raw.telefono_demandante ?? '').trim(),
    revisado: parseBoolValue(raw.revisado),
    pendiente: parseBoolValue(raw.pendiente),
    fecha_revision: String(raw.fecha_revision ?? '').trim(),
    ultima_resolucion: String(raw.ultima_resolucion ?? '').trim(),
    fecha_ultima: String(raw.fecha_ultima ?? '').trim(),
    notas: String(raw.notas ?? '').trim(),
    updated_at: normalizeIsoDate(raw.updated_at),
    deleted: parseBoolValue(raw.deleted) ? 1 : 0
  };
}

function toWorkerPayload(record) {
  return {
    id: record.id,
    encargado: record.encargado,
    grupo: record.grupo || '',
    expediente: record.expediente || '',
    especialidad: record.especialidad || 'Otros',
    materia: record.materia || '',
    juzgado_sala: record.juzgado_sala || '',
    especialista_legal: record.especialista_legal || '',
    demandante: record.demandante || '',
    demandado: record.demandado || '',
    telefono_demandante: record.telefono_demandante || '',
    revisado: record.revisado ? 1 : 0,
    pendiente: record.pendiente ? 1 : 0,
    fecha_revision: record.fecha_revision || '',
    ultima_resolucion: record.ultima_resolucion || '',
    fecha_ultima: record.fecha_ultima || '',
    notas: record.notas || '',
    updated_at: normalizeIsoDate(record.updated_at),
    deleted: record.deleted ? 1 : 0
  };
}

function readLocal() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return [];
  try {
    const parsed = JSON.parse(stored);
    const personas = fetchPersonas();
    return Array.isArray(parsed)
      ? parsed.map((r) => normalizeRecord(r, personas)).filter((r) => !r.deleted)
      : [];
  } catch {
    return [];
  }
}

function writeLocal(items) {
  const clean = items.filter((item) => !item.deleted);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
}

function readOutbox() {
  try {
    const raw = localStorage.getItem(OUTBOX_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeOutbox(map) {
  localStorage.setItem(OUTBOX_KEY, JSON.stringify(map));
}

function queueOutboxRecords(records) {
  const outbox = readOutbox();
  for (const rec of records) {
    const payload = toWorkerPayload(rec);
    const prev = outbox[payload.id];
    if (!prev || parseEpochMs(payload.updated_at) >= parseEpochMs(prev.updated_at)) {
      outbox[payload.id] = payload;
    }
  }
  writeOutbox(outbox);
}

async function workerFetch(path, { method = 'GET', body = null, workerUrl, apiKey } = {}) {
  const cfg = getCloudConfig();
  const baseUrl = String(workerUrl || cfg.workerUrl || '').trim().replace(/\/+$/, '');
  const key = String(apiKey || cfg.apiKey || '').trim();

  if (!baseUrl || !key) {
    throw new Error('Falta configurar la URL del Worker o la API Key');
  }

  const headers = {
    'X-API-Key': key
  };
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok || (data && data.ok === false)) {
    const err = new Error(data?.error || `Error HTTP ${response.status} del Worker`);
    err.status = response.status;
    throw err;
  }

  return data;
}

function applyServerReconciliation(serverActiveRecords) {
  const personas = discoverPersonasFromRecords(serverActiveRecords);
  const byId = new Map();

  for (const raw of serverActiveRecords) {
    const norm = normalizeRecord(raw, personas);
    if (!norm.deleted) {
      byId.set(norm.id, norm);
    }
  }

  // Preservar cambios locales todavía en outbox si son más recientes que D1
  const outbox = readOutbox();
  for (const pending of Object.values(outbox)) {
    const normPending = normalizeRecord(pending, personas);
    const serverItem = byId.get(normPending.id);
    if (!serverItem || parseEpochMs(normPending.updated_at) >= parseEpochMs(serverItem.updated_at)) {
      if (normPending.deleted) {
        byId.delete(normPending.id);
      } else {
        byId.set(normPending.id, normPending);
      }
    }
  }

  const merged = Array.from(byId.values());
  writeLocal(merged);
  return merged;
}

async function flushOutboxInternal() {
  const outbox = readOutbox();
  const pendingList = Object.values(outbox);
  if (!pendingList.length) return { applied: [], skipped: [] };

  const sentTimestamps = new Map();
  for (const item of pendingList) {
    sentTimestamps.set(item.id, parseEpochMs(item.updated_at));
  }

  const result = await workerFetch('/api/expedientes/sync', {
    method: 'POST',
    body: {
      source: 'web',
      records: pendingList
    }
  });

  // Limpiar de la cola únicamente las versiones ya enviadas (conservar ediciones posteriores en vuelo)
  const latestOutbox = readOutbox();
  for (const [id, sentMs] of sentTimestamps.entries()) {
    const currentPending = latestOutbox[id];
    if (currentPending && parseEpochMs(currentPending.updated_at) <= sentMs) {
      delete latestOutbox[id];
    }
  }
  writeOutbox(latestOutbox);

  // Si D1 devolvió versiones ganadoras (p. ej. Sheets tenía un cambio más reciente), actualizar caché local
  if (Array.isArray(result?.skipped) && result.skipped.length > 0) {
    const personas = discoverPersonasFromRecords(result.skipped);
    const localItems = readLocal();
    const map = new Map(localItems.map((i) => [i.id, i]));
    for (const rawWinner of result.skipped) {
      const winner = normalizeRecord(rawWinner, personas);
      if (winner.deleted) {
        map.delete(winner.id);
      } else {
        map.set(winner.id, winner);
      }
    }
    writeLocal(Array.from(map.values()));
  }

  return result;
}

export async function syncWithCloud({ throwOnError = false } = {}) {
  if (!isCloudMode()) {
    emitSyncState({ mode: 'local', message: 'Modo Local' });
    return { records: readLocal(), synced: false };
  }

  return runQueuedCloudTask(async () => {
    emitSyncState({ mode: 'syncing', message: 'Sincronizando...' });
    try {
      await flushOutboxInternal();
      const res = await workerFetch('/api/expedientes', { method: 'GET' });
      const serverRecords = Array.isArray(res?.data) ? res.data : [];
      const merged = applyServerReconciliation(serverRecords);

      const nowIso = res?.synced_at || new Date().toISOString();
      const cfg = getCloudConfig();
      setCloudConfigStorage({ ...cfg, lastSyncAt: nowIso });
      emitSyncState({
        mode: 'synced',
        message: 'Sincronizado',
        lastSyncAt: nowIso
      });

      return { records: merged, synced: true, syncedAt: nowIso };
    } catch (err) {
      const pendingCount = Object.keys(readOutbox()).length;
      const isAuthErr = err?.status === 401 || err?.status === 403;
      emitSyncState({
        mode: isAuthErr ? 'error' : pendingCount > 0 ? 'pending' : 'error',
        message: isAuthErr ? 'API Key inválida' : 'Sin conexión'
      });
      if (throwOnError) throw err;
      return { records: readLocal(), synced: false, error: err };
    }
  });
}

async function pushPendingChanges(label = 'Guardando...') {
  if (!isCloudMode()) {
    emitSyncState({ mode: 'local', message: 'Modo Local' });
    return { synced: false, localOnly: true };
  }

  return runQueuedCloudTask(async () => {
    emitSyncState({ mode: 'syncing', message: label });
    try {
      const res = await flushOutboxInternal();
      const nowIso = res?.synced_at || new Date().toISOString();
      const cfg = getCloudConfig();
      setCloudConfigStorage({ ...cfg, lastSyncAt: nowIso });

      const remaining = Object.keys(readOutbox()).length;
      emitSyncState({
        mode: remaining > 0 ? 'pending' : 'synced',
        message: remaining > 0 ? `Pendiente (${remaining})` : 'Sincronizado',
        lastSyncAt: nowIso
      });
      return {
        synced: true,
        hadConflicts: Array.isArray(res?.skipped) && res.skipped.length > 0,
        records: readLocal()
      };
    } catch (err) {
      const isAuthErr = err?.status === 401 || err?.status === 403;
      emitSyncState({
        mode: isAuthErr ? 'error' : 'pending',
        message: isAuthErr ? 'API Key inválida' : 'Pendiente de sync'
      });
      return { synced: false, error: err, isAuthError: isAuthErr };
    }
  });
}

/**
 * Prueba conexión contra el Worker, guarda credenciales en localStorage,
 * sube expedientes locales existentes si los hubiera y descarga estado D1.
 */
export async function testAndSaveCloudConfig({ workerUrl = '', apiKey }) {
  const cleanUrl = String(workerUrl || DEFAULT_WORKER_URL).trim().replace(/\/+$/, '');
  const cleanKey = String(apiKey || '').trim();

  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
    throw new Error('Ingresa una URL válida de Cloudflare Worker (https://...)');
  }
  if (!cleanKey) {
    throw new Error('Ingresa tu API Key');
  }

  // 1. Verificar conectividad y API Key antes de persistir
  await workerFetch('/api/expedientes', {
    method: 'GET',
    workerUrl: cleanUrl,
    apiKey: cleanKey
  });

  // 2. Guardar credenciales localmente y encolar registros locales existentes para no perderlos
  const existingLocal = readLocal();
  setCloudConfigStorage({
    workerUrl: cleanUrl,
    apiKey: cleanKey,
    lastSyncAt: ''
  });

  if (existingLocal.length > 0) {
    queueOutboxRecords(existingLocal);
  }

  // 3. Ejecutar sincronización bidireccional inmediata
  return await syncWithCloud({ throwOnError: true });
}

export function getCachedExpedientes() {
  return readLocal();
}

export async function fetchExpedientes() {
  if (isCloudMode()) {
    const result = await syncWithCloud();
    return result.records;
  }
  return readLocal();
}

export async function createExpediente(data) {
  const nowIso = new Date().toISOString();
  const record = normalizeRecord({
    ...data,
    id: generateId(),
    updated_at: nowIso,
    deleted: 0
  });

  const items = readLocal();
  items.unshift(record);
  writeLocal(items);

  if (isCloudMode()) {
    queueOutboxRecords([record]);
    const pushResult = await pushPendingChanges('Guardando...');
    return { record, ...pushResult };
  }

  return { record, synced: false, localOnly: true };
}

export async function updateExpediente(data) {
  const nowIso = new Date().toISOString();
  const record = normalizeRecord({
    ...data,
    updated_at: nowIso,
    deleted: 0
  });

  const items = readLocal();
  const idx = items.findIndex((item) => item.id === record.id);
  if (idx !== -1) {
    items[idx] = record;
  } else {
    items.unshift(record);
  }
  writeLocal(items);

  if (isCloudMode()) {
    queueOutboxRecords([record]);
    const pushResult = await pushPendingChanges('Guardando...');
    const finalRecord = readLocal().find((i) => i.id === record.id) || record;
    return { record: finalRecord, ...pushResult };
  }

  return { record, synced: false, localOnly: true };
}

export async function deleteExpediente(id) {
  const items = readLocal();
  const existing = items.find((item) => item.id === id);
  const remaining = items.filter((item) => item.id !== id);
  writeLocal(remaining);

  if (isCloudMode() && existing) {
    const tombstone = {
      ...existing,
      deleted: 1,
      updated_at: new Date().toISOString()
    };
    queueOutboxRecords([tombstone]);
    return await pushPendingChanges('Eliminando...');
  }

  return { synced: false, localOnly: true };
}

export async function clearExpedientesForPersona(personaId) {
  const targetId = normalizePersonaId(personaId);
  const all = readLocal();
  const toDelete = all.filter((item) => normalizePersonaId(item.encargado) === targetId);
  const remaining = all.filter((item) => normalizePersonaId(item.encargado) !== targetId);

  writeLocal(remaining);

  if (isCloudMode() && toDelete.length > 0) {
    const nowIso = new Date().toISOString();
    const tombstones = toDelete.map((item) => ({
      ...item,
      deleted: 1,
      updated_at: nowIso
    }));
    queueOutboxRecords(tombstones);
    await pushPendingChanges('Vaciando...');
    return readLocal();
  }

  return remaining;
}

export async function bulkImportExpedientes(importedRecords, { personaId, mode }) {
  const targetPersona = normalizePersonaId(personaId);
  const nowIso = new Date().toISOString();
  const personas = fetchPersonas();

  const normalizedIncoming = importedRecords.map((r) =>
    normalizeRecord(
      {
        ...r,
        encargado: targetPersona,
        updated_at: nowIso,
        deleted: 0
      },
      personas
    )
  );

  const current = readLocal();
  const changedForCloud = [];
  let next = [];

  if (mode === 'replace') {
    const existingForPersona = current.filter(
      (item) => normalizePersonaId(item.encargado) === targetPersona
    );
    const others = current.filter(
      (item) => normalizePersonaId(item.encargado) !== targetPersona
    );

    // Reutilizar ID cuando coincide número de expediente para no duplicar en D1/Sheets
    const existingByExp = new Map();
    for (const item of existingForPersona) {
      const key = item.expediente.toLowerCase();
      if (key && !existingByExp.has(key)) {
        existingByExp.set(key, item);
      }
    }

    const keptIds = new Set();
    const replacedRecords = normalizedIncoming.map((rec) => {
      const key = rec.expediente.toLowerCase();
      const prev = key ? existingByExp.get(key) : null;
      if (prev) {
        keptIds.add(prev.id);
        return { ...rec, id: prev.id };
      }
      return rec;
    });

    for (const prev of existingForPersona) {
      if (!keptIds.has(prev.id)) {
        changedForCloud.push({ ...prev, deleted: 1, updated_at: nowIso });
      }
    }
    changedForCloud.push(...replacedRecords);
    next = [...replacedRecords, ...others];
  } else {
    // Modo merge: agregar / actualizar sin duplicar (comparando por número de expediente)
    next = [...current];

    for (const incoming of normalizedIncoming) {
      const key = incoming.expediente.toLowerCase();
      const existingIdx = key
        ? next.findIndex(
            (item) =>
              normalizePersonaId(item.encargado) === targetPersona &&
              item.expediente.toLowerCase() === key
          )
        : -1;

      if (existingIdx !== -1) {
        const merged = normalizeRecord(
          {
            ...incoming,
            id: next[existingIdx].id,
            notas: incoming.notas || next[existingIdx].notas,
            updated_at: nowIso,
            deleted: 0
          },
          personas
        );
        next[existingIdx] = merged;
        changedForCloud.push(merged);
      } else {
        next.unshift(incoming);
        changedForCloud.push(incoming);
      }
    }
  }

  writeLocal(next);

  if (isCloudMode() && changedForCloud.length > 0) {
    queueOutboxRecords(changedForCloud);
    await pushPendingChanges('Subiendo Excel...');
    return readLocal();
  }

  return next;
}

initInitialSyncState();
