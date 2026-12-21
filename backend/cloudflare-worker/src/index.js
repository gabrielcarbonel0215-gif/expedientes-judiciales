/**
 * Cloudflare Worker + D1 API para Expedientes Judiciales.
 * Sincronización bidireccional con Google Sheets usando Last-Write-Wins (LWW):
 * - Cambios desde Web: sobrescriben D1 solo si incoming.updated_at > d1.updated_at
 *   y se replican a Google Sheets en segundo plano via ctx.waitUntil().
 * - Cambios desde Google Sheets (source: "sheets"): sobrescriben D1 si
 *   sheets.updated_at >= d1.updated_at (prioridad a Sheets en empate exacto)
 *   y NO reenvían a Sheets para evitar bucles infinitos.
 * - Perfiles (`personas`): persistidos en D1 para que no desaparezcan aunque
 *   tengan 0 expedientes.
 */

const ALLOWED_STATIC_ORIGINS = new Set([
  'https://gabrielcarbonel0215-gif.github.io'
]);

const LOCALHOST_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

const AI_DEFAULT_MODEL = 'gemini-4-hydrogen';
const AI_LITE_MODEL = 'gemini-3.5-flash-lite';
const AI_MAX_MESSAGES = 10;
const AI_MAX_CONTEXT_CHARS = 32000;
const AI_EXTRACT_MAX_BASE64_CHARS = 6000000;
const AI_ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const AI_ALLOWED_ESPECIALIDADES = new Set([
  'Laboral',
  'Civil',
  'Familia',
  'Penal',
  'Contencioso Adm.',
  'Constitucional',
  'Otros'
]);

const AI_SYSTEM_INSTRUCTION = [
  'Eres un asistente jurídico de apoyo especializado en expedientes judiciales del Perú.',
  'Responde siempre en español claro, profesional y conciso.',
  'Cita siempre el número exacto de expediente cuando te refieras a un caso.',
  'Basa tus respuestas únicamente en los datos proporcionados en el contexto; nunca inventes hechos, fechas, resoluciones ni estados procesales ausentes.',
  'Recuerda brevemente cuando corresponda que el abogado responsable debe validar plazos, datos y borradores de escritos antes de presentarlos.'
].join(' ');

const AI_EXTRACT_SYSTEM_INSTRUCTION = [
  'Eres un especialista en digitalización de resoluciones judiciales y disposiciones fiscales del Perú (Poder Judicial / Ministerio Público).',
  'Analiza la imagen de la resolución (puede estar ligeramente inclinada, con sombras, marcas de resaltador o sellos/firmas digitales impresos).',
  'Extrae ÚNICAMENTE los datos que sean legibles en la imagen; si un campo no aparece o es ilegible, devuelve cadena vacía "". Nunca inventes información.',
  'Reglas de formato estrictas:',
  '1) expediente: número exacto del expediente judicial (ej. 00215-2019-0-1101-JR-CI-02) o carpeta fiscal.',
  '2) especialidad: elige exactamente una de: Laboral, Civil, Familia, Penal, Contencioso Adm., Constitucional, Otros.',
  '3) materia: materia o delito específico (ej. DERECHOS LABORALES, USURPACIÓN, ALIMENTOS).',
  '4) juzgado_sala: nombre completo del juzgado, sala o fiscalía.',
  '5) especialista_legal: nombre del especialista legal, secretario o fiscal responsable.',
  '6) juez: nombre del juez/a si aparece en el encabezado o firma.',
  '7) demandante / demandado: si hay una sola parte, pon su nombre limpio. Si hay varios demandantes, agraviados, demandados, imputados o litisconsortes, pon únicamente el principal seguido de " y otros" (ej. "GARCÍA PÉREZ JUAN y otros") y coloca la lista completa en otros_litisconsortes.',
  '8) ultima_resolucion: número o etiqueta breve de la resolución si aparece (ej. "Res. 16", "Auto de Vista", "Disposición N° 03").',
  '9) fecha_ultima: fecha de emisión de la resolución convertida estrictamente a formato DD/MM/YYYY (incluso si está escrita en letras, ej. "dieciséis de diciembre de dos mil veintiséis" -> "16/12/2026").',
  '10) audiencias: si el cuerpo cita a una audiencia, diligencia o plazo importante con fecha y hora (incluso en letras), resúmelo brevemente en formato legible con DD/MM/YYYY y hora.',
  '11) otros_litisconsortes: lista completa de litisconsortes/partes adicionales cuando haya más de un demandante o demandado.'
].join(' ');

const AI_EXTRACT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    expediente: { type: 'STRING' },
    especialidad: {
      type: 'STRING',
      enum: ['Laboral', 'Civil', 'Familia', 'Penal', 'Contencioso Adm.', 'Constitucional', 'Otros']
    },
    materia: { type: 'STRING' },
    juzgado_sala: { type: 'STRING' },
    especialista_legal: { type: 'STRING' },
    juez: { type: 'STRING' },
    demandante: { type: 'STRING' },
    demandado: { type: 'STRING' },
    ultima_resolucion: { type: 'STRING' },
    fecha_ultima: { type: 'STRING' },
    audiencias: { type: 'STRING' },
    otros_litisconsortes: { type: 'STRING' }
  },
  required: [
    'expediente',
    'especialidad',
    'materia',
    'juzgado_sala',
    'especialista_legal',
    'juez',
    'demandante',
    'demandado',
    'ultima_resolucion',
    'fecha_ultima',
    'audiencias',
    'otros_litisconsortes'
  ]
};

const SELECT_COLUMNS = `
  id,
  encargado,
  expediente,
  especialidad,
  materia,
  juzgado_sala,
  especialista_legal,
  demandante,
  demandado,
  telefono_demandante,
  revisado,
  pendiente,
  fecha_revision,
  ultima_resolucion,
  fecha_ultima,
  notas,
  grupo,
  patrocinado,
  archivado,
  updated_at,
  deleted
`;

function isAllowedBrowserOrigin(origin) {
  if (!origin) return false;
  return ALLOWED_STATIC_ORIGINS.has(origin) || LOCALHOST_ORIGIN_RE.test(origin);
}

function buildCorsHeaders(origin) {
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-API-Key',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };

  if (origin && isAllowedBrowserOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  } else if (!origin) {
    headers['Access-Control-Allow-Origin'] = 'https://gabrielcarbonel0215-gif.github.io';
  }

  return headers;
}

function jsonResponse(payload, status = 200, origin = null) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...buildCorsHeaders(origin)
    }
  });
}

function timingSafeEqual(a, b) {
  const encoder = new TextEncoder();
  const bufA = encoder.encode(String(a || ''));
  const bufB = encoder.encode(String(b || ''));
  const len = Math.max(bufA.length, bufB.length);
  let diff = bufA.length ^ bufB.length;
  for (let i = 0; i < len; i++) {
    diff |= (bufA[i] || 0) ^ (bufB[i] || 0);
  }
  return diff === 0 && bufA.length > 0;
}

function toIntFlag(value) {
  if (value === true || value === 1 || value === '1') return 1;
  if (typeof value === 'string') {
    const clean = value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();
    if (['true', 'si', '1', 'verdadero', 'x'].includes(clean)) return 1;
  }
  return 0;
}

function normalizeIsoTimestamp(value) {
  if (value) {
    const parsed = Date.parse(String(value).trim());
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return new Date().toISOString();
}

function parseEpochMs(value) {
  if (!value) return 0;
  const parsed = Date.parse(String(value).trim());
  return Number.isNaN(parsed) ? 0 : parsed;
}

function normalizeCompositeKey(encargado, expediente) {
  const enc = String(encargado || '').trim().toLowerCase();
  const exp = String(expediente || '').trim().toLowerCase();
  if (!exp) return '';
  return `${enc}::${exp}`;
}

function normalizePatrocinado(value) {
  const clean = String(value ?? '').trim().toLowerCase();
  if (clean === 'demandante' || clean === 'demandado') return clean;
  return '';
}

function normalizeRecord(raw, forcedId = null) {
  const id = forcedId || String(raw?.id ?? '').trim();
  const encargado = String(raw?.encargado ?? '').trim() || 'gabriel';

  return {
    id,
    encargado,
    expediente: String(raw?.expediente ?? '').trim(),
    especialidad: String(raw?.especialidad ?? '').trim() || 'Otros',
    materia: String(raw?.materia ?? '').trim(),
    juzgado_sala: String(raw?.juzgado_sala ?? '').trim(),
    especialista_legal: String(raw?.especialista_legal ?? '').trim(),
    demandante: String(raw?.demandante ?? '').trim(),
    demandado: String(raw?.demandado ?? '').trim(),
    telefono_demandante: String(raw?.telefono_demandante ?? '').trim(),
    revisado: toIntFlag(raw?.revisado),
    pendiente: toIntFlag(raw?.pendiente),
    fecha_revision: String(raw?.fecha_revision ?? '').trim(),
    ultima_resolucion: String(raw?.ultima_resolucion ?? '').trim(),
    fecha_ultima: String(raw?.fecha_ultima ?? '').trim(),
    notas: String(raw?.notas ?? '').trim(),
    grupo: String(raw?.grupo ?? '').trim(),
    patrocinado: normalizePatrocinado(raw?.patrocinado),
    archivado: toIntFlag(raw?.archivado),
    updated_at: normalizeIsoTimestamp(raw?.updated_at),
    deleted: toIntFlag(raw?.deleted)
  };
}

function extractIncomingRecords(body) {
  if (Array.isArray(body)) return body;
  if (body && Array.isArray(body.records)) return body.records;
  if (body && Array.isArray(body.expedientes)) return body.expedientes;
  if (body && body.record && typeof body.record === 'object') return [body.record];
  if (body && typeof body === 'object' && ('expediente' in body || 'id' in body)) return [body];
  return null;
}

function buildUpsertStatement(db, rec) {
  return db
    .prepare(
      `INSERT INTO expedientes (
        id, encargado, expediente, especialidad, materia, juzgado_sala,
        especialista_legal, demandante, demandado, telefono_demandante,
        revisado, pendiente, fecha_revision, ultima_resolucion, fecha_ultima,
        notas, grupo, patrocinado, archivado, updated_at, deleted
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        encargado = excluded.encargado,
        expediente = excluded.expediente,
        especialidad = excluded.especialidad,
        materia = excluded.materia,
        juzgado_sala = excluded.juzgado_sala,
        especialista_legal = excluded.especialista_legal,
        demandante = excluded.demandante,
        demandado = excluded.demandado,
        telefono_demandante = excluded.telefono_demandante,
        revisado = excluded.revisado,
        pendiente = excluded.pendiente,
        fecha_revision = excluded.fecha_revision,
        ultima_resolucion = excluded.ultima_resolucion,
        fecha_ultima = excluded.fecha_ultima,
        notas = excluded.notas,
        grupo = excluded.grupo,
        patrocinado = excluded.patrocinado,
        archivado = excluded.archivado,
        updated_at = excluded.updated_at,
        deleted = excluded.deleted`
    )
    .bind(
      rec.id,
      rec.encargado,
      rec.expediente,
      rec.especialidad,
      rec.materia,
      rec.juzgado_sala,
      rec.especialista_legal,
      rec.demandante,
      rec.demandado,
      rec.telefono_demandante,
      rec.revisado,
      rec.pendiente,
      rec.fecha_revision,
      rec.ultima_resolucion,
      rec.fecha_ultima,
      rec.notas,
      rec.grupo,
      rec.patrocinado,
      rec.archivado,
      rec.updated_at,
      rec.deleted
    );
}

async function fetchActivePersonas(db) {
  const { results } = await db
    .prepare('SELECT nombre, created_at, deleted, avatar FROM personas WHERE deleted = 0 ORDER BY created_at ASC')
    .all();
  return results || [];
}

async function fetchActiveGrupos(db) {
  try {
    const { results } = await db
      .prepare('SELECT nombre, encargado, created_at, deleted FROM grupos WHERE deleted = 0 ORDER BY created_at ASC')
      .all();
    return results || [];
  } catch {
    const { results } = await db
      .prepare('SELECT nombre, created_at, deleted FROM grupos WHERE deleted = 0 ORDER BY created_at ASC')
      .all();
    return results || [];
  }
}

async function handleGetGrupos(env, origin) {
  const grupos = await fetchActiveGrupos(env.DB);
  return jsonResponse({ ok: true, data: grupos }, 200, origin);
}

async function handleUpsertGrupos(request, env, origin) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'JSON inválido' }, 400, origin);
  }

  const list = Array.isArray(body?.grupos)
    ? body.grupos
    : body?.nombre
      ? [body]
      : Array.isArray(body)
        ? body
        : null;

  if (!list) {
    return jsonResponse({ ok: false, error: 'Se esperaba "nombre" o arreglo "grupos"' }, 400, origin);
  }

  const { results: existingRows } = await env.DB.prepare(
    'SELECT nombre, encargado, created_at, deleted FROM grupos'
  ).all().catch(() => env.DB.prepare('SELECT nombre, created_at, deleted FROM grupos').all());

  const byLower = new Map();
  for (const row of existingRows || []) {
    byLower.set(String(row.nombre || '').trim().toLowerCase(), row);
  }

  const statements = [];
  for (const raw of list) {
    const cleanName = String(typeof raw === 'string' ? raw : raw?.nombre || '').trim();
    if (!cleanName) continue;

    const existing = byLower.get(cleanName.toLowerCase());
    const canonicalName = existing ? existing.nombre : cleanName;
    const createdAt = existing?.created_at || normalizeIsoTimestamp(raw?.created_at);
    const encargado =
      cleanName.toLowerCase() === 'avitrasa'
        ? 'adriana'
        : String(raw?.encargado ?? existing?.encargado ?? '').trim().toLowerCase();

    statements.push(
      env.DB.prepare(
        `INSERT INTO grupos (nombre, encargado, created_at, deleted)
         VALUES (?, ?, ?, 0)
         ON CONFLICT(nombre) DO UPDATE SET deleted = 0, encargado = COALESCE(NULLIF(excluded.encargado, ''), grupos.encargado)`
      ).bind(canonicalName, encargado, createdAt)
    );
  }

  if (statements.length) {
    await env.DB.batch(statements);
  }

  const grupos = await fetchActiveGrupos(env.DB);
  return jsonResponse({ ok: true, data: grupos }, 200, origin);
}

async function handleGetPersonas(env, origin) {
  const personas = await fetchActivePersonas(env.DB);
  return jsonResponse({ ok: true, data: personas }, 200, origin);
}

async function handleUpsertPersonas(request, env, origin) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'JSON inválido' }, 400, origin);
  }

  const list = Array.isArray(body?.personas)
    ? body.personas
    : body?.nombre
      ? [body]
      : Array.isArray(body)
        ? body
        : null;

  if (!list) {
    return jsonResponse({ ok: false, error: 'Se esperaba "nombre" o arreglo "personas"' }, 400, origin);
  }

  const { results: existingRows } = await env.DB.prepare(
    'SELECT nombre, created_at, deleted, avatar FROM personas'
  ).all();

  const byLower = new Map();
  for (const row of existingRows || []) {
    byLower.set(String(row.nombre || '').trim().toLowerCase(), row);
  }

  const statements = [];
  for (const raw of list) {
    const cleanName = String(typeof raw === 'string' ? raw : raw?.nombre || '').trim();
    if (!cleanName) continue;

    const existing = byLower.get(cleanName.toLowerCase());
    const canonicalName = existing ? existing.nombre : cleanName;
    const createdAt = existing?.created_at || normalizeIsoTimestamp(raw?.created_at);
    const hasAvatar = typeof raw === 'object' && raw !== null && Object.prototype.hasOwnProperty.call(raw, 'avatar');
    const avatarValue = hasAvatar
      ? (typeof raw.avatar === 'string' ? raw.avatar.slice(0, 65536) : '')
      : (existing?.avatar || '');

    statements.push(
      env.DB.prepare(
        `INSERT INTO personas (nombre, created_at, deleted, avatar)
         VALUES (?, ?, 0, ?)
         ON CONFLICT(nombre) DO UPDATE SET deleted = 0, avatar = excluded.avatar`
      ).bind(canonicalName, createdAt, avatarValue)
    );
  }

  if (statements.length) {
    await env.DB.batch(statements);
  }

  const personas = await fetchActivePersonas(env.DB);
  return jsonResponse({ ok: true, data: personas }, 200, origin);
}

async function handleRenamePersona(request, env, origin) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'JSON inválido' }, 400, origin);
  }

  const oldNombre = String(body?.oldNombre || '').trim();
  const newNombre = String(body?.newNombre || '').trim();
  if (!oldNombre || !newNombre) {
    return jsonResponse({ ok: false, error: 'Se requieren "oldNombre" y "newNombre"' }, 400, origin);
  }

  const oldLower = oldNombre.toLowerCase();
  const newLower = newNombre.toLowerCase();
  const nowIso = new Date().toISOString();

  const { results: existingRows } = await env.DB.prepare(
    'SELECT nombre, created_at, deleted, avatar FROM personas WHERE LOWER(TRIM(nombre)) = ?'
  )
    .bind(oldLower)
    .all();

  const oldRow = existingRows?.[0];
  const avatarValue = Object.prototype.hasOwnProperty.call(body, 'avatar')
    ? String(body.avatar || '').slice(0, 65536)
    : (oldRow?.avatar || '');
  const createdAt = oldRow?.created_at || normalizeIsoTimestamp(body?.created_at);

  if (oldLower === newLower) {
    await env.DB.prepare(
      `INSERT INTO personas (nombre, created_at, deleted, avatar)
       VALUES (?, ?, 0, ?)
       ON CONFLICT(nombre) DO UPDATE SET nombre = excluded.nombre, deleted = 0, avatar = excluded.avatar`
    )
      .bind(newNombre, createdAt, avatarValue)
      .run();
  } else {
    await env.DB.batch([
      env.DB.prepare('UPDATE personas SET deleted = 1 WHERE LOWER(TRIM(nombre)) = ?').bind(oldLower),
      env.DB.prepare(
        `INSERT INTO personas (nombre, created_at, deleted, avatar)
         VALUES (?, ?, 0, ?)
         ON CONFLICT(nombre) DO UPDATE SET deleted = 0, avatar = excluded.avatar`
      ).bind(newNombre, createdAt, avatarValue),
      env.DB.prepare(
        'UPDATE expedientes SET encargado = ?, updated_at = ? WHERE deleted = 0 AND LOWER(TRIM(encargado)) = ?'
      ).bind(newLower, nowIso, oldLower)
    ]);
  }

  const personas = await fetchActivePersonas(env.DB);
  return jsonResponse({ ok: true, data: personas }, 200, origin);
}

async function handleDeletePersona(request, env, ctx, origin) {
  let nombre = '';
  const url = new URL(request.url);
  nombre = (url.searchParams.get('nombre') || '').trim();

  if (!nombre && request.method !== 'GET') {
    try {
      const body = await request.json();
      nombre = String(body?.nombre || '').trim();
    } catch {
      nombre = '';
    }
  }

  if (!nombre) {
    return jsonResponse({ ok: false, error: 'Falta el nombre del perfil a eliminar' }, 400, origin);
  }

  const nowIso = new Date().toISOString();
  const targetLower = nombre.toLowerCase();

  // Marcar perfil como eliminado (respetando coincidencia insensible a mayúsculas)
  await env.DB.prepare(
    'UPDATE personas SET deleted = 1 WHERE LOWER(TRIM(nombre)) = ?'
  )
    .bind(targetLower)
    .run();

  // Marcar todos los expedientes del perfil como eliminados lógicamente
  const { results: expToDelete } = await env.DB.prepare(
    `SELECT ${SELECT_COLUMNS} FROM expedientes WHERE deleted = 0 AND LOWER(TRIM(encargado)) = ?`
  )
    .bind(targetLower)
    .all();

  if (expToDelete && expToDelete.length > 0) {
    await env.DB.prepare(
      'UPDATE expedientes SET deleted = 1, updated_at = ? WHERE LOWER(TRIM(encargado)) = ?'
    )
      .bind(nowIso, targetLower)
      .run();

    if (env.SHEETS_WEBHOOK_URL) {
      const tombstones = expToDelete.map((item) => ({
        ...item,
        deleted: 1,
        updated_at: nowIso
      }));
      ctx.waitUntil(pushRecordsToSheets(env, tombstones));
    }
  }

  const personas = await fetchActivePersonas(env.DB);
  return jsonResponse({ ok: true, data: personas }, 200, origin);
}

async function handleGetExpedientes(request, env, origin) {
  const url = new URL(request.url);
  const encargado = (url.searchParams.get('encargado') || '').trim();
  const includeDeleted = url.searchParams.get('include_deleted') === '1';

  const conditions = [];
  const params = [];

  if (!includeDeleted) {
    conditions.push('deleted = 0');
  }
  if (encargado) {
    conditions.push('LOWER(TRIM(encargado)) = LOWER(TRIM(?))');
    params.push(encargado);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const sql = `SELECT ${SELECT_COLUMNS} FROM expedientes ${whereClause} ORDER BY updated_at DESC`;

  const stmt = params.length ? env.DB.prepare(sql).bind(...params) : env.DB.prepare(sql);
  const [{ results }, personas, grupos] = await Promise.all([
    stmt.all(),
    fetchActivePersonas(env.DB),
    fetchActiveGrupos(env.DB)
  ]);

  return jsonResponse(
    {
      ok: true,
      data: results || [],
      personas,
      grupos,
      synced_at: new Date().toISOString()
    },
    200,
    origin
  );
}

async function pushRecordsToSheets(env, records) {
  const webhookUrl = String(env.SHEETS_WEBHOOK_URL || '').trim();
  if (!webhookUrl || !records.length) return;

  const CHUNK_SIZE = 100;
  for (let i = 0; i < records.length; i += CHUNK_SIZE) {
    const chunk = records.slice(i, i + CHUNK_SIZE);
    try {
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        redirect: 'follow',
        body: JSON.stringify({
          api_secret: env.API_SECRET,
          source: 'worker',
          records: chunk
        })
      });

      if (!response.ok) {
        const text = await response.text();
        console.error(
          JSON.stringify({
            message: 'sheets_webhook_http_error',
            status: response.status,
            detail: text.slice(0, 300)
          })
        );
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          message: 'sheets_webhook_fetch_failed',
          error: err instanceof Error ? err.message : String(err)
        })
      );
    }
  }
}

async function handleSyncExpedientes(request, env, ctx, origin) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'JSON inválido en el cuerpo de la solicitud' }, 400, origin);
  }

  const rawRecords = extractIncomingRecords(body);
  if (!rawRecords) {
    return jsonResponse(
      { ok: false, error: 'Se esperaba un registro o un arreglo en "records"' },
      400,
      origin
    );
  }

  const source = String(body?.source || 'web').trim().toLowerCase() === 'sheets' ? 'sheets' : 'web';

  // Las peticiones de Google Sheets siempre deben presentar X-API-Key válida
  if (source === 'sheets') {
    const providedKey = request.headers.get('X-API-Key') || '';
    if (!env.API_SECRET || !timingSafeEqual(providedKey, env.API_SECRET)) {
      return jsonResponse({ ok: false, error: 'No autorizado: X-API-Key inválida' }, 401, origin);
    }
  }

  if (rawRecords.length === 0) {
    return jsonResponse(
      { ok: true, source, applied_count: 0, skipped_count: 0, applied: [], skipped: [] },
      200,
      origin
    );
  }

  const { results: existingMeta } = await env.DB.prepare(
    'SELECT id, encargado, expediente, updated_at, deleted FROM expedientes'
  ).all();

  const byId = new Map();
  const byComposite = new Map();
  for (const row of existingMeta || []) {
    byId.set(row.id, row);
    const compKey = normalizeCompositeKey(row.encargado, row.expediente);
    if (compKey) {
      byComposite.set(compKey, row);
    }
  }

  const statements = [];
  const applied = [];
  const skippedIds = [];

  for (const raw of rawRecords) {
    if (!raw || typeof raw !== 'object') continue;

    const rawId = String(raw.id ?? '').trim();
    const rawEncargado = String(raw.encargado ?? '').trim() || 'gabriel';
    const rawExpediente = String(raw.expediente ?? '').trim();
    const compKey = normalizeCompositeKey(rawEncargado, rawExpediente);

    let existing = rawId ? byId.get(rawId) : null;
    if (!existing && compKey) {
      existing = byComposite.get(compKey) || null;
    }

    const canonicalId = existing ? existing.id : (rawId || crypto.randomUUID());
    const normalized = normalizeRecord(raw, canonicalId);

    if (existing) {
      const incomingMs = parseEpochMs(normalized.updated_at);
      const existingMs = parseEpochMs(existing.updated_at);
      const shouldOverwrite = source === 'sheets'
        ? incomingMs >= existingMs
        : incomingMs > existingMs;

      if (!shouldOverwrite) {
        skippedIds.push(existing.id);
        continue;
      }

      const oldCompKey = normalizeCompositeKey(existing.encargado, existing.expediente);
      if (oldCompKey && oldCompKey !== compKey) {
        byComposite.delete(oldCompKey);
      }
    }

    statements.push(buildUpsertStatement(env.DB, normalized));
    applied.push(normalized);

    byId.set(normalized.id, normalized);
    if (compKey) {
      byComposite.set(compKey, normalized);
    }
  }

  const BATCH_SIZE = 100;
  for (let i = 0; i < statements.length; i += BATCH_SIZE) {
    await env.DB.batch(statements.slice(i, i + BATCH_SIZE));
  }

  const skipped = [];
  if (skippedIds.length > 0) {
    const uniqueSkipped = [...new Set(skippedIds)];
    const FETCH_CHUNK = 50;
    for (let i = 0; i < uniqueSkipped.length; i += FETCH_CHUNK) {
      const slice = uniqueSkipped.slice(i, i + FETCH_CHUNK);
      const placeholders = slice.map(() => '?').join(', ');
      const { results: winners } = await env.DB.prepare(
        `SELECT ${SELECT_COLUMNS} FROM expedientes WHERE id IN (${placeholders})`
      )
        .bind(...slice)
        .all();
      if (winners) {
        skipped.push(...winners);
      }
    }
  }

  if (source !== 'sheets' && applied.length > 0 && env.SHEETS_WEBHOOK_URL) {
    ctx.waitUntil(pushRecordsToSheets(env, applied));
  }

  return jsonResponse(
    {
      ok: true,
      source,
      applied_count: applied.length,
      skipped_count: skipped.length,
      applied,
      skipped,
      synced_at: new Date().toISOString()
    },
    200,
    origin
  );
}

async function callGeminiModel({ apiKey, model, systemPrompt, contents, generationConfig = null, timeoutMs = 25000 }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const payload = {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents
  };
  if (generationConfig) {
    payload.generationConfig = generationConfig;
  }
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(payload),
        signal: controller.signal
      }
    );
    const data = await res.json().catch(() => null);
    return { res, data, timedOut: false, networkError: null };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      res: null,
      data: null,
      timedOut: isAbort,
      networkError: err instanceof Error ? err.message : 'Error de red al conectar con Gemini.'
    };
  } finally {
    clearTimeout(timer);
  }
}

async function handleAiChat(request, env, origin) {
  const apiKey = String(env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return jsonResponse({ ok: false, error: 'GEMINI_API_KEY no está configurada en el Worker.' }, 503, origin);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'JSON inválido en la solicitud de IA.' }, 400, origin);
  }

  const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
  const contents = rawMessages
    .slice(-AI_MAX_MESSAGES)
    .map((m) => ({
      role: m?.role === 'model' ? 'model' : 'user',
      parts: [{ text: String(m?.text || '').trim().slice(0, 4000) }]
    }))
    .filter((m) => m.parts[0].text.length > 0);

  if (!contents.length) {
    return jsonResponse({ ok: false, error: 'Se requiere al menos un mensaje para consultar a la IA.' }, 400, origin);
  }

  const rawContext = typeof body?.context === 'string' ? body.context.trim() : '';
  const clippedContext = rawContext.slice(0, AI_MAX_CONTEXT_CHARS);
  const fullSystemPrompt = clippedContext
    ? `${AI_SYSTEM_INSTRUCTION}\n\nCONTEXTO ACTUAL DE EXPEDIENTES:\n${clippedContext}`
    : AI_SYSTEM_INSTRUCTION;

  let usedModel = body?.mode === 'lite' ? AI_LITE_MODEL : AI_DEFAULT_MODEL;
  let attempt = await callGeminiModel({
    apiKey,
    model: usedModel,
    systemPrompt: fullSystemPrompt,
    contents
  });

  const shouldFallback =
    usedModel === AI_DEFAULT_MODEL &&
    (attempt.timedOut ||
      attempt.networkError ||
      (attempt.res && (attempt.res.status >= 500 || attempt.res.status === 524)));

  if (shouldFallback) {
    usedModel = AI_LITE_MODEL;
    attempt = await callGeminiModel({
      apiKey,
      model: usedModel,
      systemPrompt: fullSystemPrompt,
      contents
    });
  }

  if (attempt.timedOut || attempt.networkError || !attempt.res) {
    return jsonResponse(
      {
        ok: false,
        error: attempt.timedOut
          ? 'La consulta a Gemini tardó demasiado en responder. Intenta nuevamente.'
          : attempt.networkError || 'Error de red al conectar con Gemini.'
      },
      502,
      origin
    );
  }

  const geminiRes = attempt.res;
  const geminiData = attempt.data;

  if (!geminiRes.ok) {
    const detail = geminiData?.error?.message || `Error HTTP ${geminiRes.status} de Gemini`;
    if (geminiRes.status === 400) {
      return jsonResponse({ ok: false, error: detail }, 400, origin);
    }
    if (geminiRes.status === 401 || geminiRes.status === 403) {
      return jsonResponse({ ok: false, error: 'Clave o permisos de Gemini rechazados.' }, 403, origin);
    }
    if (geminiRes.status === 429) {
      return jsonResponse(
        { ok: false, error: 'Límite de cuota de Gemini alcanzado. Intenta nuevamente en unos segundos.' },
        429,
        origin
      );
    }
    return jsonResponse({ ok: false, error: `Servicio de Gemini temporalmente no disponible (${geminiRes.status}).` }, 502, origin);
  }

  const parts = geminiData?.candidates?.[0]?.content?.parts || [];
  const reply = parts
    .filter((p) => !p?.thought && typeof p?.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim();

  if (!reply) {
    return jsonResponse({ ok: false, error: 'La respuesta de Gemini llegó vacía.' }, 502, origin);
  }

  return jsonResponse({ ok: true, reply, model: usedModel }, 200, origin);
}

async function handleAiExtractExpediente(request, env, origin) {
  const apiKey = String(env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return jsonResponse({ ok: false, error: 'GEMINI_API_KEY no está configurada en el Worker.' }, 503, origin);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'JSON inválido en la solicitud de escaneo.' }, 400, origin);
  }

  let rawBase64 = String(body?.imageBase64 || '').trim();
  let mimeType = String(body?.mimeType || 'image/jpeg').trim().toLowerCase();

  const dataUrlMatch = rawBase64.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1].toLowerCase();
    rawBase64 = dataUrlMatch[2];
  }

  if (!rawBase64) {
    return jsonResponse({ ok: false, error: 'No se recibió ninguna imagen para analizar.' }, 400, origin);
  }

  if (!AI_ALLOWED_IMAGE_MIMES.has(mimeType)) {
    return jsonResponse(
      { ok: false, error: 'Formato de imagen no soportado. Usa JPG, PNG o WEBP.' },
      400,
      origin
    );
  }

  if (rawBase64.length > AI_EXTRACT_MAX_BASE64_CHARS) {
    return jsonResponse(
      { ok: false, error: 'La imagen es demasiado pesada. Intenta con una foto más pequeña.' },
      413,
      origin
    );
  }

  const contents = [
    {
      role: 'user',
      parts: [
        {
          text: 'Lee esta resolución judicial o disposición fiscal y extrae los datos solicitados en formato JSON estricto.'
        },
        {
          inlineData: {
            mimeType,
            data: rawBase64
          }
        }
      ]
    }
  ];

  const generationConfig = {
    responseMimeType: 'application/json',
    responseSchema: AI_EXTRACT_RESPONSE_SCHEMA,
    temperature: 0.1
  };

  let usedModel = AI_DEFAULT_MODEL;
  let attempt = await callGeminiModel({
    apiKey,
    model: usedModel,
    systemPrompt: AI_EXTRACT_SYSTEM_INSTRUCTION,
    contents,
    generationConfig,
    timeoutMs: 35000
  });

  const shouldFallback =
    attempt.timedOut ||
    attempt.networkError ||
    (attempt.res && (attempt.res.status >= 500 || attempt.res.status === 524));

  if (shouldFallback) {
    usedModel = AI_LITE_MODEL;
    attempt = await callGeminiModel({
      apiKey,
      model: usedModel,
      systemPrompt: AI_EXTRACT_SYSTEM_INSTRUCTION,
      contents,
      generationConfig,
      timeoutMs: 30000
    });
  }

  if (attempt.timedOut || attempt.networkError || !attempt.res) {
    return jsonResponse(
      {
        ok: false,
        error: attempt.timedOut
          ? 'La lectura de la imagen tardó demasiado. Intenta con una foto más clara o cercana.'
          : attempt.networkError || 'Error de red al conectar con Gemini.'
      },
      502,
      origin
    );
  }

  const geminiRes = attempt.res;
  const geminiData = attempt.data;

  if (!geminiRes.ok) {
    const detail = geminiData?.error?.message || `Error HTTP ${geminiRes.status} de Gemini`;
    if (geminiRes.status === 400) {
      return jsonResponse({ ok: false, error: detail }, 400, origin);
    }
    if (geminiRes.status === 401 || geminiRes.status === 403) {
      return jsonResponse({ ok: false, error: 'Clave o permisos de Gemini rechazados.' }, 403, origin);
    }
    if (geminiRes.status === 429) {
      return jsonResponse(
        { ok: false, error: 'Límite de cuota de Gemini alcanzado. Intenta nuevamente en unos segundos.' },
        429,
        origin
      );
    }
    return jsonResponse(
      { ok: false, error: `Servicio de Gemini temporalmente no disponible (${geminiRes.status}).` },
      502,
      origin
    );
  }

  const parts = geminiData?.candidates?.[0]?.content?.parts || [];
  const rawText = parts
    .filter((p) => !p?.thought && typeof p?.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim();

  if (!rawText) {
    return jsonResponse({ ok: false, error: 'No se pudo leer texto legible de la imagen.' }, 502, origin);
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const match = rawText.match(/\{[\s\S]*\}/);
    if (!match) {
      return jsonResponse({ ok: false, error: 'La respuesta de IA no tuvo formato JSON válido.' }, 502, origin);
    }
    try {
      parsed = JSON.parse(match[0]);
    } catch {
      return jsonResponse({ ok: false, error: 'No se pudo interpretar los datos extraídos.' }, 502, origin);
    }
  }

  const cleanStr = (v) => String(v ?? '').trim();
  const rawEsp = cleanStr(parsed?.especialidad);
  const especialidad = AI_ALLOWED_ESPECIALIDADES.has(rawEsp) ? rawEsp : 'Otros';
  const juez = cleanStr(parsed?.juez);
  const otrosLitisconsortes = cleanStr(parsed?.otros_litisconsortes);
  const audiencias = cleanStr(parsed?.audiencias);

  const noteLines = [];
  if (juez) noteLines.push(`Juez: ${juez}`);
  if (audiencias) noteLines.push(`Audiencia/Diligencia: ${audiencias}`);
  if (otrosLitisconsortes) noteLines.push(`Litisconsortes: ${otrosLitisconsortes}`);

  const extracted = {
    expediente: cleanStr(parsed?.expediente),
    especialidad,
    materia: cleanStr(parsed?.materia),
    juzgado_sala: cleanStr(parsed?.juzgado_sala),
    especialista_legal: cleanStr(parsed?.especialista_legal),
    juez,
    demandante: cleanStr(parsed?.demandante),
    demandado: cleanStr(parsed?.demandado),
    ultima_resolucion: cleanStr(parsed?.ultima_resolucion),
    fecha_ultima: cleanStr(parsed?.fecha_ultima),
    audiencias,
    otros_litisconsortes: otrosLitisconsortes,
    notas: noteLines.join('\n')
  };

  return jsonResponse({ ok: true, data: extracted, model: usedModel }, 200, origin);
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin');

    if (origin && !isAllowedBrowserOrigin(origin)) {
      return jsonResponse({ ok: false, error: 'Origen no permitido por CORS' }, 403, origin);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: buildCorsHeaders(origin)
      });
    }

    // Peticiones server-to-server sin Origin (Apps Script, curl) requieren X-API-Key
    if (!origin) {
      const providedKey = request.headers.get('X-API-Key') || '';
      if (!env.API_SECRET || !timingSafeEqual(providedKey, env.API_SECRET)) {
        return jsonResponse({ ok: false, error: 'No autorizado: X-API-Key inválida' }, 401, origin);
      }
    }

    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    try {
      if (request.method === 'GET' && pathname === '/api/expedientes') {
        return await handleGetExpedientes(request, env, origin);
      }

      if (request.method === 'POST' && pathname === '/api/expedientes/sync') {
        return await handleSyncExpedientes(request, env, ctx, origin);
      }

      if (request.method === 'GET' && pathname === '/api/personas') {
        return await handleGetPersonas(env, origin);
      }

      if (request.method === 'POST' && pathname === '/api/personas') {
        return await handleUpsertPersonas(request, env, origin);
      }

      if (request.method === 'POST' && pathname === '/api/personas/rename') {
        return await handleRenamePersona(request, env, origin);
      }

      if (
        (request.method === 'DELETE' && pathname === '/api/personas') ||
        (request.method === 'POST' && pathname === '/api/personas/delete')
      ) {
        return await handleDeletePersona(request, env, ctx, origin);
      }

      if (request.method === 'GET' && pathname === '/api/grupos') {
        return await handleGetGrupos(env, origin);
      }

      if (request.method === 'POST' && pathname === '/api/grupos') {
        return await handleUpsertGrupos(request, env, origin);
      }

      if (request.method === 'POST' && pathname === '/api/ai/chat') {
        return await handleAiChat(request, env, origin);
      }

      if (request.method === 'POST' && pathname === '/api/ai/extract-expediente') {
        return await handleAiExtractExpediente(request, env, origin);
      }

      return jsonResponse({ ok: false, error: 'Ruta no encontrada' }, 404, origin);
    } catch (err) {
      console.error(
        JSON.stringify({
          message: 'worker_unhandled_error',
          path: pathname,
          method: request.method,
          error: err instanceof Error ? err.message : String(err)
        })
      );
      return jsonResponse(
        { ok: false, error: err?.message || 'Error interno en Cloudflare Worker' },
        500,
        origin
      );
    }
  }
};
