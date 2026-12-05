/**
 * Cloudflare Worker + D1 API para Expedientes Judiciales.
 * Sincronización bidireccional con Google Sheets usando Last-Write-Wins (LWW):
 * - Cambios desde Web: sobrescriben D1 solo si incoming.updated_at > d1.updated_at
 *   y se replican a Google Sheets en segundo plano via ctx.waitUntil().
 * - Cambios desde Google Sheets (source: "sheets"): sobrescriben D1 si
 *   sheets.updated_at >= d1.updated_at (prioridad a Sheets en empate exacto)
 *   y NO reenvían a Sheets para evitar bucles infinitos.
 */

const ALLOWED_STATIC_ORIGINS = new Set([
  'https://gabrielcarbonel0215-gif.github.io'
]);

const LOCALHOST_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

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
  updated_at,
  deleted
`;

function isAllowedOrigin(origin) {
  if (!origin) return true; // Server-to-server (ej. Google Apps Script, curl)
  return ALLOWED_STATIC_ORIGINS.has(origin) || LOCALHOST_ORIGIN_RE.test(origin);
}

function buildCorsHeaders(origin) {
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-API-Key',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };

  if (origin && isAllowedOrigin(origin)) {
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
        notas, grupo, updated_at, deleted
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      rec.updated_at,
      rec.deleted
    );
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
  const { results } = await stmt.all();

  return jsonResponse(
    {
      ok: true,
      data: results || [],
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

  if (rawRecords.length === 0) {
    return jsonResponse(
      { ok: true, source, applied_count: 0, skipped_count: 0, applied: [], skipped: [] },
      200,
      origin
    );
  }

  // Cargar índice ligero existente para resolver LWW y claves duplicadas en un solo query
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
      // Empate exacto: Google Sheets gana (>=); Web solo gana si es estrictamente más reciente (>)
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

  // Ejecutar escritura en lotes en D1
  const BATCH_SIZE = 100;
  for (let i = 0; i < statements.length; i += BATCH_SIZE) {
    await env.DB.batch(statements.slice(i, i + BATCH_SIZE));
  }

  // Consultar la versión ganadora de los registros omitidos para devolver estado actualizado al cliente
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

  // Si el cambio vino desde la Web, replicar a Google Sheets en segundo plano sin bloquear la respuesta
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

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin');

    if (origin && !isAllowedOrigin(origin)) {
      return jsonResponse({ ok: false, error: 'Origen no permitido por CORS' }, 403, origin);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: buildCorsHeaders(origin)
      });
    }

    if (!env.API_SECRET) {
      return jsonResponse({ ok: false, error: 'Falta configurar API_SECRET en Cloudflare' }, 500, origin);
    }

    const providedKey = request.headers.get('X-API-Key') || '';
    if (!timingSafeEqual(providedKey, env.API_SECRET)) {
      return jsonResponse({ ok: false, error: 'No autorizado: X-API-Key inválida' }, 401, origin);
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
