import { detectEspecialidad, generateId, normalizeExpedienteKey } from './utils.js?v=20261211-4';

export const DEFAULT_WORKER_URL = 'https://expedientes-judiciales-api.savialex.workers.dev';

const STORAGE_KEY = 'expedientes_app_v2';
const OUTBOX_KEY = 'expedientes_sync_outbox_v1';
const PERSONAS_OUTBOX_KEY = 'expedientes_personas_outbox_v1';
const GRUPOS_OUTBOX_KEY = 'expedientes_grupos_outbox_v1';
const IMPORT_UNDO_KEY = 'expedientes_import_undo_v1';
let sessionImportUndoSnapshot = null;
const LEGACY_STORAGE_KEYS = ['expedientes_judiciales_v1', 'expedientes_cloud_config_v1'];
const PERSONAS_KEY = 'expedientes_personas_v1';
const GRUPOS_KEY = 'expedientes_grupos_v1';
const DEFAULT_GRUPOS = [
  { nombre: 'AVITRASA', encargado: 'adriana' },
  { nombre: 'Carpetas Fiscales', encargado: '' }
];

// Limpia claves antiguas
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
  mode: 'synced', // 'synced' | 'syncing' | 'pending' | 'error'
  message: 'En línea',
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

export function getSyncState() {
  return { ...currentSyncState };
}

export function subscribeSyncStatus(listener) {
  syncListeners.add(listener);
  listener(getSyncState());
  return () => syncListeners.delete(listener);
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

function readPersonasOutbox() {
  try {
    const raw = localStorage.getItem(PERSONAS_OUTBOX_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writePersonasOutbox(map) {
  localStorage.setItem(PERSONAS_OUTBOX_KEY, JSON.stringify(map));
}

function readGruposOutbox() {
  try {
    const raw = localStorage.getItem(GRUPOS_OUTBOX_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeGruposOutbox(map) {
  localStorage.setItem(GRUPOS_OUTBOX_KEY, JSON.stringify(map));
}

function emitSyncState(patch) {
  const outboxCount =
    Object.keys(readOutbox()).length +
    Object.keys(readPersonasOutbox()).length +
    Object.keys(readGruposOutbox()).length;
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
  const pendingCount = Object.keys(readOutbox()).length + Object.keys(readPersonasOutbox()).length;
  currentSyncState = {
    mode: pendingCount > 0 ? 'pending' : 'synced',
    message: pendingCount > 0 ? 'Pendiente' : 'En línea',
    lastSyncAt: null,
    pendingCount
  };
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

function writePersonasLocal(personas) {
  localStorage.setItem(PERSONAS_KEY, JSON.stringify(personas));
}

function queuePersonaMutation(action, nombre, createdAt = null, extra = {}) {
  const outbox = readPersonasOutbox();
  const key = normalizePersonaId(nombre);
  const next = {
    action,
    nombre: String(nombre || '').trim(),
    created_at: createdAt || new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  if (Object.prototype.hasOwnProperty.call(extra, 'avatar')) {
    next.hasAvatar = true;
    next.avatar = typeof extra.avatar === 'string' ? extra.avatar : '';
  } else if (outbox[key]?.hasAvatar && action === 'upsert') {
    next.hasAvatar = true;
    next.avatar = outbox[key].avatar;
  }
  outbox[key] = next;
  writePersonasOutbox(outbox);
}

export async function updatePersonaAvatar(personaId, avatarValue) {
  return updatePersonaProfile(personaId, { avatar: avatarValue });
}

export async function updatePersonaProfile(personaId, { nombre, avatar } = {}) {
  const targetNorm = normalizePersonaId(personaId);
  const personas = fetchPersonas();
  const target = personas.find(
    (p) => p.id === targetNorm || normalizePersonaId(p.nombre) === targetNorm
  );
  if (!target) {
    throw new Error('Perfil no encontrado.');
  }

  const oldName = target.nombre;
  const oldId = target.id;
  const cleanNewName = typeof nombre === 'string' ? nombre.trim() : oldName;
  if (!cleanNewName) {
    throw new Error('El nombre no puede estar vacío.');
  }

  const newId = normalizePersonaId(cleanNewName);
  const collision = personas.find(
    (p) => p !== target && (p.id === newId || normalizePersonaId(p.nombre) === newId)
  );
  if (collision) {
    throw new Error(`Ya existe un perfil llamado "${collision.nombre}".`);
  }

  const hasAvatar = avatar !== undefined;
  const nextAvatar = hasAvatar ? (typeof avatar === 'string' ? avatar : '') : (target.avatar || '');
  const nowIso = new Date().toISOString();

  target.nombre = cleanNewName;
  target.id = newId;
  if (hasAvatar) {
    target.avatar = nextAvatar;
  }
  writePersonasLocal(personas);

  if (oldId === newId) {
    queuePersonaMutation('upsert', target.nombre, target.created_at, {
      ...(hasAvatar ? { avatar: target.avatar } : {})
    });
    await pushPendingChanges('Guardando perfil...');
    return target;
  }

  // Reasignar expedientes locales al nuevo encargado
  const localRecords = readLocal();
  const movedRecords = [];
  const nextRecords = localRecords.map((item) => {
    if (normalizePersonaId(item.encargado) === oldId) {
      const updated = { ...item, encargado: newId, updated_at: nowIso };
      movedRecords.push(updated);
      return updated;
    }
    return item;
  });
  if (movedRecords.length > 0) {
    writeLocal(nextRecords);
  }

  // Reasignar propiedad de secciones locales
  const currentGrupos = fetchGrupos();
  let gruposChanged = false;
  const nextGrupos = currentGrupos.map((g) => {
    if (g.encargado && normalizePersonaId(g.encargado) === oldId) {
      gruposChanged = true;
      return { ...g, encargado: newId };
    }
    return g;
  });
  if (gruposChanged) {
    localStorage.setItem(GRUPOS_KEY, JSON.stringify(nextGrupos));
  }

  // Sincronizar con Cloudflare Worker
  try {
    await runQueuedCloudTask(async () => {
      emitSyncState({ mode: 'syncing', message: 'Actualizando perfil...' });
      try {
        await workerFetch('/api/personas/rename', {
          method: 'POST',
          body: {
            oldNombre: oldName,
            newNombre: cleanNewName,
            avatar: nextAvatar,
            created_at: target.created_at || nowIso
          }
        });
      } catch (err) {
        if (err?.status === 404) {
          await workerFetch('/api/personas', {
            method: 'POST',
            body: {
              personas: [{ nombre: cleanNewName, created_at: target.created_at || nowIso, avatar: nextAvatar }]
            }
          });
          if (movedRecords.length > 0) {
            await workerFetch('/api/sync', {
              method: 'POST',
              body: { records: movedRecords }
            });
          }
          await workerFetch('/api/personas/delete', {
            method: 'POST',
            body: { nombre: oldName }
          });
        } else {
          throw err;
        }
      }
      emitSyncState({ mode: 'synced', message: 'En línea', lastSyncAt: new Date().toISOString() });
    });
  } catch {
    // Si falla la red, encolar en outbox local para próximo sync
    const outbox = readOutbox();
    for (const rec of movedRecords) {
      outbox[rec.id] = rec;
    }
    writeOutbox(outbox);
    queuePersonaMutation('upsert', cleanNewName, target.created_at, { avatar: nextAvatar });
    emitSyncState({ mode: 'pending', message: 'Pendiente' });
  }

  return target;
}

export async function createPersona({ nombre, rol }) {
  const personas = fetchPersonas();
  const cleanName = String(nombre || '').trim();
  const baseId = normalizePersonaId(cleanName) || 'persona';

  const existing = personas.find(
    (p) => p.id === baseId || normalizePersonaId(p.nombre) === baseId
  );
  if (existing) {
    return existing;
  }

  const nowIso = new Date().toISOString();
  const newPersona = {
    id: baseId,
    nombre: cleanName,
    rol: String(rol || '').trim() || 'Encargado de procesos',
    created_at: nowIso
  };
  personas.push(newPersona);
  writePersonasLocal(personas);

  queuePersonaMutation('upsert', cleanName, nowIso);
  await pushPendingChanges('Guardando perfil...');
  return newPersona;
}

function normalizeGrupoEntry(raw) {
  if (typeof raw === 'string') {
    const clean = raw.trim();
    if (!clean) return null;
    const lower = clean.toLowerCase();
    return {
      nombre: clean,
      encargado: lower === 'avitrasa' ? 'adriana' : '',
      created_at: ''
    };
  }
  if (!raw || typeof raw !== 'object') return null;
  const clean = String(raw.nombre || '').trim();
  if (!clean) return null;
  const lower = clean.toLowerCase();
  const rawEncargado = raw.encargado ? normalizePersonaId(raw.encargado) : '';
  return {
    nombre: clean,
    encargado: lower === 'avitrasa' ? 'adriana' : lower === 'carpetas fiscales' ? '' : rawEncargado,
    created_at: raw.created_at || ''
  };
}

export function fetchGrupos() {
  const stored = localStorage.getItem(GRUPOS_KEY);
  if (stored === null) {
    localStorage.setItem(GRUPOS_KEY, JSON.stringify(DEFAULT_GRUPOS));
    return DEFAULT_GRUPOS.map((g) => ({ ...g }));
  }
  try {
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) return DEFAULT_GRUPOS.map((g) => ({ ...g }));
    return parsed.map(normalizeGrupoEntry).filter(Boolean);
  } catch {
    return DEFAULT_GRUPOS.map((g) => ({ ...g }));
  }
}

export function getGruposForPersona(gruposList, personaId) {
  const normUser = personaId ? normalizePersonaId(personaId) : '';
  const list = Array.isArray(gruposList) ? gruposList : fetchGrupos();
  return list
    .map(normalizeGrupoEntry)
    .filter(Boolean)
    .filter((g) => {
      const lower = g.nombre.toLowerCase();
      if (lower === 'avitrasa') {
        return normUser === 'adriana';
      }
      if (g.encargado) {
        return normUser && normalizePersonaId(g.encargado) === normUser;
      }
      return true;
    })
    .map((g) => g.nombre);
}

export async function createGrupo(nombre, personaId = null) {
  const cleanName = String(nombre || '').trim();
  if (!cleanName) return null;

  const ownerId =
    cleanName.toLowerCase() === 'avitrasa'
      ? 'adriana'
      : cleanName.toLowerCase() === 'carpetas fiscales'
        ? ''
        : personaId
          ? normalizePersonaId(personaId)
          : '';

  const grupos = fetchGrupos();
  const existing = grupos.find((g) => g.nombre.toLowerCase() === cleanName.toLowerCase());
  if (existing) {
    if (ownerId && !existing.encargado) {
      existing.encargado = ownerId;
      localStorage.setItem(GRUPOS_KEY, JSON.stringify(grupos));
    }
    return existing.nombre;
  }

  const nowIso = new Date().toISOString();
  grupos.push({ nombre: cleanName, encargado: ownerId, created_at: nowIso });
  localStorage.setItem(GRUPOS_KEY, JSON.stringify(grupos));

  const outbox = readGruposOutbox();
  outbox[cleanName.toLowerCase()] = {
    nombre: cleanName,
    encargado: ownerId,
    created_at: nowIso
  };
  writeGruposOutbox(outbox);

  await pushPendingChanges('Guardando sección...');
  return cleanName;
}

function reconcileGruposFromServer(serverGrupos) {
  const localByLower = new Map();
  for (const lg of fetchGrupos()) {
    localByLower.set(lg.nombre.toLowerCase(), lg);
  }

  const byLower = new Map();
  for (const dg of DEFAULT_GRUPOS) {
    byLower.set(dg.nombre.toLowerCase(), { ...dg, created_at: '' });
  }
  for (const sg of serverGrupos || []) {
    const norm = normalizeGrupoEntry(sg);
    if (!norm) continue;
    const localMatch = localByLower.get(norm.nombre.toLowerCase());
    if (!norm.encargado && localMatch?.encargado) {
      norm.encargado = localMatch.encargado;
    }
    byLower.set(norm.nombre.toLowerCase(), norm);
  }
  for (const pending of Object.values(readGruposOutbox())) {
    const norm = normalizeGrupoEntry(pending);
    if (norm) {
      byLower.set(norm.nombre.toLowerCase(), norm);
    }
  }
  const next = Array.from(byLower.values());
  localStorage.setItem(GRUPOS_KEY, JSON.stringify(next));
  return next;
}

export async function deletePersona(personaId) {
  const targetNorm = normalizePersonaId(personaId);
  const personas = fetchPersonas();
  const targetPersona = personas.find(
    (p) => p.id === personaId || normalizePersonaId(p.id) === targetNorm
  );
  const targetName = targetPersona?.nombre || personaId;

  const nextPersonas = personas.filter(
    (p) => p.id !== personaId && normalizePersonaId(p.id) !== targetNorm
  );
  writePersonasLocal(nextPersonas);

  // Limpiar expedientes locales asociados al perfil eliminado
  const remainingExpedientes = readLocal().filter(
    (item) => normalizePersonaId(item.encargado) !== targetNorm
  );
  writeLocal(remainingExpedientes);

  // Limpiar posibles ediciones pendientes de esos expedientes en outbox
  const expOutbox = readOutbox();
  for (const [id, item] of Object.entries(expOutbox)) {
    if (normalizePersonaId(item.encargado) === targetNorm) {
      delete expOutbox[id];
    }
  }
  writeOutbox(expOutbox);

  queuePersonaMutation('delete', targetName);
  await pushPendingChanges('Eliminando perfil...');

  return {
    personas: fetchPersonas(),
    expedientes: readLocal()
  };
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

function reconcilePersonasFromServer(serverPersonas, serverExpedientes) {
  const localPersonas = fetchPersonas();
  const byNorm = new Map();

  for (const sp of serverPersonas || []) {
    const cleanName = String(sp?.nombre || '').trim();
    if (!cleanName) continue;
    const normId = normalizePersonaId(cleanName);
    const localMatch = localPersonas.find((lp) => normalizePersonaId(lp.nombre) === normId || lp.id === normId);
    byNorm.set(normId, {
      id: localMatch?.id || normId,
      nombre: cleanName,
      rol: localMatch?.rol || 'Encargado de procesos',
      avatar: typeof sp.avatar === 'string' ? sp.avatar : (localMatch?.avatar || ''),
      created_at: sp.created_at || localMatch?.created_at || new Date().toISOString()
    });
  }

  // Asegurar que perfiles usados en expedientes activos también aparezcan
  for (const raw of serverExpedientes || []) {
    const rawEnc = String(raw?.encargado || '').trim();
    if (!rawEnc) continue;
    const normId = normalizePersonaId(rawEnc);
    if (!byNorm.has(normId)) {
      byNorm.set(normId, {
        id: normId,
        nombre: formatPersonaDisplayName(rawEnc),
        rol: 'Encargado de procesos',
        created_at: new Date().toISOString()
      });
    }
  }

  // Aplicar cambios locales pendientes de perfiles que aún no suben
  const pendingPersonas = readPersonasOutbox();
  for (const [normId, entry] of Object.entries(pendingPersonas)) {
    if (entry.action === 'delete') {
      byNorm.delete(normId);
    } else if (entry.action === 'upsert' && entry.nombre) {
      if (!byNorm.has(normId)) {
        byNorm.set(normId, {
          id: normId,
          nombre: entry.nombre,
          rol: 'Encargado de procesos',
          avatar: entry.hasAvatar ? entry.avatar : '',
          created_at: entry.created_at || new Date().toISOString()
        });
      } else if (entry.hasAvatar) {
        byNorm.get(normId).avatar = entry.avatar;
      }
    }
  }

  const next = Array.from(byNorm.values());
  writePersonasLocal(next);
  return next;
}

const ACTUACIONES_MARKER_RE = /\n?<!--ACTUACIONES:([\s\S]*?)-->\s*$/;

function normalizeArchivoMeta(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const fileId = String(raw.fileId ?? raw.id ?? '').trim();
  const previewUrl = String(raw.previewUrl ?? raw.url ?? '').trim();
  const fileName = String(raw.fileName ?? raw.name ?? '').trim();
  if (!fileId && !previewUrl) return null;
  const resolvedPreview =
    previewUrl || (fileId ? `https://drive.google.com/file/d/${fileId}/preview` : '');
  const resolvedDownload =
    String(raw.downloadUrl ?? '').trim() ||
    (fileId ? `https://drive.google.com/uc?export=download&id=${fileId}` : resolvedPreview);
  const resolvedView =
    String(raw.viewUrl ?? '').trim() ||
    (fileId ? `https://drive.google.com/file/d/${fileId}/view` : resolvedPreview);
  return {
    fileId,
    fileName: fileName || 'Documento adjunto',
    mimeType: String(raw.mimeType ?? '').trim(),
    size: Number(raw.size) || 0,
    previewUrl: resolvedPreview,
    viewUrl: resolvedView,
    downloadUrl: resolvedDownload
  };
}

function normalizeActuacionEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const titulo = String(entry.titulo ?? entry.t ?? '').trim();
  const fecha = String(entry.fecha ?? entry.f ?? '').trim();
  const sumilla = String(entry.sumilla ?? entry.s ?? '').trim();
  const archivo = normalizeArchivoMeta(entry.archivo ?? entry.a);
  if (!titulo && !fecha && !sumilla && !archivo) return null;
  const normalized = {
    id: entry.id ? String(entry.id).trim() : generateId(),
    titulo: titulo || archivo?.fileName || 'Sin título',
    fecha,
    sumilla
  };
  if (archivo) {
    normalized.archivo = archivo;
  }
  return normalized;
}

function normalizeActuacionesList(list) {
  if (!Array.isArray(list)) return [];
  const result = [];
  for (const item of list) {
    const clean = normalizeActuacionEntry(item);
    if (clean) result.push(clean);
  }
  return result;
}

function extractActuacionesFromRaw(raw) {
  const rawNotasStr = String(raw?.notas ?? '');
  let cleanNotas = rawNotasStr;
  let embedded = null;

  const match = rawNotasStr.match(ACTUACIONES_MARKER_RE);
  if (match) {
    cleanNotas = rawNotasStr.replace(ACTUACIONES_MARKER_RE, '');
    try {
      embedded = JSON.parse(match[1]);
    } catch {
      embedded = null;
    }
  }

  const resoluciones = Array.isArray(raw?.resoluciones)
    ? normalizeActuacionesList(raw.resoluciones)
    : normalizeActuacionesList(embedded?.r ?? embedded?.resoluciones);

  const escritos = Array.isArray(raw?.escritos)
    ? normalizeActuacionesList(raw.escritos)
    : normalizeActuacionesList(embedded?.e ?? embedded?.escritos);

  return {
    notas: cleanNotas.trim(),
    resoluciones,
    escritos
  };
}

function encodeNotasForWorker(record) {
  const cleanNotas = String(record.notas || '').replace(ACTUACIONES_MARKER_RE, '').trim();
  const resoluciones = normalizeActuacionesList(record.resoluciones);
  const escritos = normalizeActuacionesList(record.escritos);
  if (!resoluciones.length && !escritos.length) {
    return cleanNotas;
  }
  const packed = JSON.stringify({ r: resoluciones, e: escritos });
  return cleanNotas ? `${cleanNotas}\n<!--ACTUACIONES:${packed}-->` : `<!--ACTUACIONES:${packed}-->`;
}

function normalizePatrocinado(value) {
  const clean = String(value ?? '').trim().toLowerCase();
  if (clean === 'demandante' || clean === 'demandado') return clean;
  return '';
}

function normalizeRecord(raw, personas = null) {
  const activePersonas = personas || fetchPersonas();
  const expediente = String(raw.expediente ?? '').trim();
  const materia = String(raw.materia ?? '').trim();
  const juzgado_sala = String(raw.juzgado_sala ?? '').trim();
  const especialidad =
    String(raw.especialidad ?? '').trim() ||
    detectEspecialidad(expediente, materia, juzgado_sala);
  const { notas, resoluciones, escritos } = extractActuacionesFromRaw(raw);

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
    notas,
    resoluciones,
    escritos,
    patrocinado: normalizePatrocinado(raw.patrocinado),
    archivado: parseBoolValue(raw.archivado),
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
    notas: encodeNotasForWorker(record),
    patrocinado: normalizePatrocinado(record.patrocinado),
    archivado: record.archivado ? 1 : 0,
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

async function workerFetch(path, { method = 'GET', body = null } = {}) {
  const headers = {};
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${DEFAULT_WORKER_URL}${path}`, {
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

function applyServerReconciliation(serverActiveRecords, serverPersonas, serverGrupos) {
  const personas = reconcilePersonasFromServer(serverPersonas, serverActiveRecords);
  const grupos = reconcileGruposFromServer(serverGrupos);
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
  return { records: merged, personas, grupos };
}

async function flushPersonasOutboxInternal() {
  const outbox = readPersonasOutbox();
  const entries = Object.entries(outbox);
  if (!entries.length) return;

  const upserts = [];
  const deletes = [];

  for (const [key, entry] of entries) {
    if (entry.action === 'delete') {
      deletes.push([key, entry]);
    } else if (entry.action === 'upsert' && entry.nombre) {
      upserts.push([key, entry]);
    }
  }

  if (upserts.length > 0) {
    await workerFetch('/api/personas', {
      method: 'POST',
      body: {
        personas: upserts.map(([, entry]) => {
          const payload = {
            nombre: entry.nombre,
            created_at: entry.created_at
          };
          if (entry.hasAvatar) {
            payload.avatar = entry.avatar;
          }
          return payload;
        })
      }
    });
    const latest = readPersonasOutbox();
    for (const [key, entry] of upserts) {
      if (
        latest[key]?.action === 'upsert' &&
        latest[key]?.created_at === entry.created_at &&
        latest[key]?.updated_at === entry.updated_at
      ) {
        delete latest[key];
      }
    }
    writePersonasOutbox(latest);
  }

  for (const [key, entry] of deletes) {
    await workerFetch('/api/personas/delete', {
      method: 'POST',
      body: { nombre: entry.nombre }
    });
    const latest = readPersonasOutbox();
    if (latest[key]?.action === 'delete') {
      delete latest[key];
      writePersonasOutbox(latest);
    }
  }
}

async function flushGruposOutboxInternal() {
  const outbox = readGruposOutbox();
  const entries = Object.entries(outbox);
  if (!entries.length) return;

  await workerFetch('/api/grupos', {
    method: 'POST',
    body: {
      grupos: entries.map(([, entry]) => ({
        nombre: entry.nombre,
        encargado: entry.encargado || '',
        created_at: entry.created_at
      }))
    }
  });

  const latest = readGruposOutbox();
  for (const [key] of entries) {
    delete latest[key];
  }
  writeGruposOutbox(latest);
}

async function flushOutboxInternal() {
  await flushPersonasOutboxInternal();
  await flushGruposOutboxInternal();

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

  const latestOutbox = readOutbox();
  for (const [id, sentMs] of sentTimestamps.entries()) {
    const currentPending = latestOutbox[id];
    if (currentPending && parseEpochMs(currentPending.updated_at) <= sentMs) {
      delete latestOutbox[id];
    }
  }
  writeOutbox(latestOutbox);

  if (Array.isArray(result?.skipped) && result.skipped.length > 0) {
    const personas = fetchPersonas();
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

export async function syncWithCloud({ silent = false } = {}) {
  return runQueuedCloudTask(async () => {
    if (!silent) {
      emitSyncState({ mode: 'syncing', message: 'Sincronizando...' });
    }
    try {
      await flushOutboxInternal();
      const res = await workerFetch('/api/expedientes', { method: 'GET' });
      const serverRecords = Array.isArray(res?.data) ? res.data : [];
      const serverPersonas = Array.isArray(res?.personas) ? res.personas : [];
      const serverGrupos = Array.isArray(res?.grupos) ? res.grupos : [];
      const { records, personas, grupos } = applyServerReconciliation(
        serverRecords,
        serverPersonas,
        serverGrupos
      );

      const nowIso = res?.synced_at || new Date().toISOString();
      emitSyncState({
        mode: 'synced',
        message: 'En línea',
        lastSyncAt: nowIso
      });

      return { records, personas, grupos, synced: true, syncedAt: nowIso };
    } catch (err) {
      const pendingCount =
        Object.keys(readOutbox()).length +
        Object.keys(readPersonasOutbox()).length +
        Object.keys(readGruposOutbox()).length;
      emitSyncState({
        mode: pendingCount > 0 ? 'pending' : 'error',
        message: pendingCount > 0 ? 'Pendiente' : 'Sin conexión'
      });
      return {
        records: readLocal(),
        personas: fetchPersonas(),
        grupos: fetchGrupos(),
        synced: false,
        error: err
      };
    }
  });
}

async function pushPendingChanges(label = 'Guardando...') {
  return runQueuedCloudTask(async () => {
    emitSyncState({ mode: 'syncing', message: label });
    try {
      const res = await flushOutboxInternal();
      const nowIso = res?.synced_at || new Date().toISOString();
      const remaining = Object.keys(readOutbox()).length + Object.keys(readPersonasOutbox()).length;
      emitSyncState({
        mode: remaining > 0 ? 'pending' : 'synced',
        message: remaining > 0 ? 'Pendiente' : 'En línea',
        lastSyncAt: nowIso
      });
      return {
        synced: true,
        hadConflicts: Array.isArray(res?.skipped) && res.skipped.length > 0,
        records: readLocal()
      };
    } catch (err) {
      emitSyncState({
        mode: 'pending',
        message: 'Pendiente'
      });
      return { synced: false, error: err };
    }
  });
}

export function getCachedExpedientes() {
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

  queueOutboxRecords([record]);
  const pushResult = await pushPendingChanges('Guardando...');
  return { record, ...pushResult };
}

export async function updateExpediente(data) {
  const nowIso = new Date().toISOString();
  const items = readLocal();
  const existing = data?.id ? items.find((item) => item.id === String(data.id).trim()) : null;
  const record = normalizeRecord({
    ...data,
    resoluciones: data?.resoluciones !== undefined ? data.resoluciones : existing?.resoluciones,
    escritos: data?.escritos !== undefined ? data.escritos : existing?.escritos,
    updated_at: nowIso,
    deleted: 0
  });

  const idx = items.findIndex((item) => item.id === record.id);
  if (idx !== -1) {
    items[idx] = record;
  } else {
    items.unshift(record);
  }
  writeLocal(items);

  queueOutboxRecords([record]);
  const pushResult = await pushPendingChanges('Guardando...');
  const finalRecord = readLocal().find((i) => i.id === record.id) || record;
  return { record: finalRecord, ...pushResult };
}

export async function deleteExpediente(id) {
  const items = readLocal();
  const existing = items.find((item) => item.id === id);
  const remaining = items.filter((item) => item.id !== id);
  writeLocal(remaining);

  if (existing) {
    const tombstone = {
      ...existing,
      deleted: 1,
      updated_at: new Date().toISOString()
    };
    queueOutboxRecords([tombstone]);
    return await pushPendingChanges('Eliminando...');
  }

  return { synced: true };
}

export async function deleteMultipleExpedientes(ids) {
  const targetIds = new Set((ids || []).filter(Boolean));
  if (!targetIds.size) return { records: readLocal(), synced: true };

  const items = readLocal();
  const nowIso = new Date().toISOString();
  const toDelete = items.filter((item) => targetIds.has(item.id));
  const remaining = items.filter((item) => !targetIds.has(item.id));
  writeLocal(remaining);

  if (toDelete.length > 0) {
    const tombstones = toDelete.map((item) => ({
      ...item,
      deleted: 1,
      updated_at: nowIso
    }));
    queueOutboxRecords(tombstones);
    const pushResult = await pushPendingChanges('Limpiando duplicados...');
    return { records: readLocal(), ...pushResult };
  }

  return { records: remaining, synced: true };
}

export async function clearExpedientesForPersona(personaId) {
  const targetId = normalizePersonaId(personaId);
  const all = readLocal();
  const toDelete = all.filter((item) => normalizePersonaId(item.encargado) === targetId);
  const remaining = all.filter((item) => normalizePersonaId(item.encargado) !== targetId);

  writeLocal(remaining);

  if (toDelete.length > 0) {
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

export async function bulkImportExpedientes(importedRecords, { personaId, mode = 'skip' }) {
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

  const dedupedIncoming = [];
  const seenKeys = new Set();
  for (const rec of normalizedIncoming) {
    const key = normalizeExpedienteKey(rec.expediente);
    if (key) {
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
    }
    dedupedIncoming.push(rec);
  }

  const current = readLocal();
  const existingForPersona = current.filter(
    (item) => normalizePersonaId(item.encargado) === targetPersona
  );

  const undoSnapshot = {
    personaId: targetPersona,
    created_at: nowIso,
    previousRecords: existingForPersona
  };
  sessionImportUndoSnapshot = undoSnapshot;
  try {
    localStorage.setItem(IMPORT_UNDO_KEY, JSON.stringify(undoSnapshot));
  } catch {
    // Si excede cuota, mantener en memoria de sesión
  }

  const changedForCloud = [];
  const next = [...current];

  if (mode === 'fill_empty' || mode === 'merge') {
    const FILLABLE_TEXT_FIELDS = [
      'grupo',
      'materia',
      'juzgado_sala',
      'especialista_legal',
      'demandante',
      'demandado',
      'telefono_demandante',
      'ultima_resolucion',
      'fecha_ultima',
      'notas',
      'patrocinado'
    ];

    for (const incoming of dedupedIncoming) {
      const key = normalizeExpedienteKey(incoming.expediente);
      const existingIdx = key
        ? next.findIndex(
            (item) =>
              normalizePersonaId(item.encargado) === targetPersona &&
              normalizeExpedienteKey(item.expediente) === key
          )
        : -1;

      if (existingIdx !== -1) {
        const prev = next[existingIdx];
        const patched = { ...prev };
        let hasChanges = false;

        for (const field of FILLABLE_TEXT_FIELDS) {
          const prevVal = String(prev[field] ?? '').trim();
          const incVal = String(incoming[field] ?? '').trim();
          if (!prevVal && incVal) {
            patched[field] = incVal;
            hasChanges = true;
          }
        }

        if ((!prev.especialidad || prev.especialidad === 'Otros') && incoming.especialidad && incoming.especialidad !== 'Otros') {
          patched.especialidad = incoming.especialidad;
          hasChanges = true;
        }

        if (!prev.fecha_revision && incoming.fecha_revision) {
          patched.fecha_revision = incoming.fecha_revision;
          hasChanges = true;
        }

        if (hasChanges) {
          const merged = normalizeRecord(
            {
              ...patched,
              id: prev.id,
              updated_at: nowIso,
              deleted: 0
            },
            personas
          );
          next[existingIdx] = merged;
          changedForCloud.push(merged);
        }
      } else {
        next.unshift(incoming);
        changedForCloud.push(incoming);
      }
    }
  } else {
    const existingKeys = new Set(
      existingForPersona
        .map((item) => normalizeExpedienteKey(item.expediente))
        .filter(Boolean)
    );

    for (const incoming of dedupedIncoming) {
      const key = normalizeExpedienteKey(incoming.expediente);
      if (key && existingKeys.has(key)) {
        continue;
      }
      if (key) existingKeys.add(key);
      next.unshift(incoming);
      changedForCloud.push(incoming);
    }
  }

  writeLocal(next);

  if (changedForCloud.length > 0) {
    queueOutboxRecords(changedForCloud);
    await pushPendingChanges('Subiendo Excel...');
    return readLocal();
  }

  return next;
}

export async function undoLastImport() {
  let snapshot = sessionImportUndoSnapshot;
  if (!snapshot) {
    try {
      const raw = localStorage.getItem(IMPORT_UNDO_KEY);
      if (raw) snapshot = JSON.parse(raw);
    } catch {
      snapshot = null;
    }
  }
  if (!snapshot || !snapshot.personaId || !Array.isArray(snapshot.previousRecords)) {
    throw new Error('No hay una importación reciente para deshacer.');
  }

  const targetPersona = normalizePersonaId(snapshot.personaId);
  const nowIso = new Date().toISOString();
  const personas = fetchPersonas();

  const current = readLocal();
  const currentForPersona = current.filter(
    (item) => normalizePersonaId(item.encargado) === targetPersona
  );
  const others = current.filter(
    (item) => normalizePersonaId(item.encargado) !== targetPersona
  );

  const restoredRecords = snapshot.previousRecords.map((rec) =>
    normalizeRecord({ ...rec, encargado: targetPersona, updated_at: nowIso, deleted: 0 }, personas)
  );
  const restoredIds = new Set(restoredRecords.map((r) => r.id));

  const changedForCloud = [...restoredRecords];
  for (const cur of currentForPersona) {
    if (!restoredIds.has(cur.id)) {
      changedForCloud.push({ ...cur, deleted: 1, updated_at: nowIso });
    }
  }

  const next = [...restoredRecords, ...others];
  writeLocal(next);

  sessionImportUndoSnapshot = null;
  try {
    localStorage.removeItem(IMPORT_UNDO_KEY);
  } catch {
    // Ignorar
  }

  if (changedForCloud.length > 0) {
    queueOutboxRecords(changedForCloud);
    await pushPendingChanges('Deshaciendo importación...');
    return { records: readLocal(), personaId: targetPersona };
  }

  return { records: next, personaId: targetPersona };
}

export function createFullBackupPayload() {
  return {
    version: 1,
    exported_at: new Date().toISOString(),
    personas: fetchPersonas(),
    grupos: fetchGrupos(),
    expedientes: readLocal()
  };
}

export async function restoreFromBackupPayload(payload) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.personas) || !Array.isArray(payload.expedientes)) {
    throw new Error('El archivo no tiene un formato de respaldo válido.');
  }

  const nowIso = new Date().toISOString();

  // 1. Restaurar personas (incluyendo avatar y nombre)
  const restoredPersonas = payload.personas
    .map((p) => {
      const cleanName = String(p?.nombre || '').trim();
      if (!cleanName) return null;
      return {
        id: normalizePersonaId(p.id || cleanName),
        nombre: cleanName,
        rol: String(p.rol || '').trim() || 'Encargado de procesos',
        avatar: typeof p.avatar === 'string' ? p.avatar : '',
        created_at: p.created_at || nowIso
      };
    })
    .filter(Boolean);

  if (!restoredPersonas.length) {
    throw new Error('El respaldo no contiene perfiles válidos.');
  }
  writePersonasLocal(restoredPersonas);
  for (const p of restoredPersonas) {
    queuePersonaMutation('upsert', p.nombre, p.created_at, { avatar: p.avatar || '' });
  }

  // 2. Restaurar secciones / grupos
  const restoredGrupos = Array.isArray(payload.grupos)
    ? payload.grupos.map(normalizeGrupoEntry).filter(Boolean)
    : DEFAULT_GRUPOS.map((g) => ({ ...g }));
  localStorage.setItem(GRUPOS_KEY, JSON.stringify(restoredGrupos));
  const gruposOutbox = readGruposOutbox();
  for (const g of restoredGrupos) {
    gruposOutbox[g.nombre.toLowerCase()] = {
      nombre: g.nombre,
      encargado: g.encargado || '',
      created_at: g.created_at || nowIso
    };
  }
  writeGruposOutbox(gruposOutbox);

  // 3. Restaurar expedientes (activos, archivados, patrocinado, grupo, notas, etc.)
  const currentExpedientes = readLocal();
  const restoredExpedientes = payload.expedientes.map((rec) =>
    normalizeRecord({ ...rec, updated_at: nowIso, deleted: 0 }, restoredPersonas)
  );
  const restoredIds = new Set(restoredExpedientes.map((r) => r.id));

  const tombstones = currentExpedientes
    .filter((cur) => !restoredIds.has(cur.id))
    .map((cur) => ({ ...cur, deleted: 1, updated_at: nowIso }));

  writeLocal(restoredExpedientes);
  queueOutboxRecords([...restoredExpedientes, ...tombstones]);
  await pushPendingChanges('Restaurando respaldo...');

  return {
    personas: fetchPersonas(),
    grupos: fetchGrupos(),
    expedientes: readLocal()
  };
}

/* =========================================================
   GOOGLE DRIVE (SUBIDA AUTOMÁTICA VÍA APPS SCRIPT)
   ========================================================= */
const DRIVE_CONFIG_KEY = 'expedientes_drive_config_v1';
export const DEFAULT_DRIVE_CONFIG = {
  url: 'https://script.google.com/macros/s/AKfycbxIOLj5wzSaZ76NVKJTtH31-2YS8ZIBnGynbeoYBlsOE38umcgFRDaOg38Pib-Ik9ff/exec',
  secret: 'EXPEDIENTES_DRIVE_2026'
};
const MAX_DRIVE_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB

export function getDriveConfig() {
  try {
    const raw = localStorage.getItem(DRIVE_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_DRIVE_CONFIG };
    const parsed = JSON.parse(raw);
    return {
      url: String(parsed?.url || DEFAULT_DRIVE_CONFIG.url || '').trim(),
      secret: String(parsed?.secret || DEFAULT_DRIVE_CONFIG.secret || '').trim()
    };
  } catch {
    return { ...DEFAULT_DRIVE_CONFIG };
  }
}

export function saveDriveConfig({ url = '', secret = '' } = {}) {
  const clean = {
    url: String(url || '').trim(),
    secret: String(secret || '').trim() || DEFAULT_DRIVE_CONFIG.secret
  };
  localStorage.setItem(DRIVE_CONFIG_KEY, JSON.stringify(clean));
  return clean;
}

export function isDriveConfigured() {
  const cfg = getDriveConfig();
  return Boolean(cfg.url && /^https?:\/\//i.test(cfg.url));
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

export async function testDriveConnection({ url, secret } = {}) {
  const cfg = {
    url: String(url || getDriveConfig().url || '').trim(),
    secret: String(secret || getDriveConfig().secret || '').trim()
  };
  if (!cfg.url || !/^https?:\/\//i.test(cfg.url)) {
    throw new Error('Ingresa una URL válida de Google Apps Script (termina en /exec).');
  }
  const resp = await fetch(cfg.url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'ping', secret: cfg.secret })
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.ok) {
    throw new Error(data?.error || 'No se pudo conectar con Google Drive.');
  }
  return data;
}

export async function uploadActuacionFile({ file, expediente = '', tipo = 'resoluciones', titulo = '' }) {
  if (!file) throw new Error('No se seleccionó ningún archivo.');
  if (file.size > MAX_DRIVE_UPLOAD_BYTES) {
    throw new Error('El archivo supera el límite de 20 MB.');
  }

  const cfg = getDriveConfig();
  if (!cfg.url || !/^https?:\/\//i.test(cfg.url)) {
    throw new Error('Configura primero la URL de Google Drive para subir archivos.');
  }

  const base64 = await readFileAsBase64(file);
  const resp = await fetch(cfg.url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'upload',
      secret: cfg.secret,
      expediente: String(expediente || '').trim(),
      tipo: tipo === 'escritos' ? 'escritos' : 'resoluciones',
      titulo: String(titulo || '').trim(),
      fileName: file.name || 'documento.pdf',
      mimeType: file.type || 'application/octet-stream',
      base64
    })
  });

  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.ok || !data?.fileId) {
    throw new Error(data?.error || 'No se pudo subir el archivo a Google Drive.');
  }

  return normalizeArchivoMeta(data);
}

export async function trashActuacionFile(fileId) {
  const cleanId = String(fileId || '').trim();
  if (!cleanId || !isDriveConfigured()) return;
  const cfg = getDriveConfig();
  try {
    await fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'trash',
        secret: cfg.secret,
        fileId: cleanId
      })
    });
  } catch {
    // Eliminación en Drive es best-effort para no bloquear la UI
  }
}

export async function sendAiChat({ messages, context = '', mode = 'default' }) {
  return await workerFetch('/api/ai/chat', {
    method: 'POST',
    body: { messages, context, mode }
  });
}

initInitialSyncState();