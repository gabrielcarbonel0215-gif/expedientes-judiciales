-- Esquema de base de datos Cloudflare D1 para Expedientes Judiciales
-- Ejecutar localmente:  wrangler d1 execute expedientes-judiciales-db --local --file=./schema.sql
-- Ejecutar en nube:    wrangler d1 execute expedientes-judiciales-db --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS expedientes (
  id TEXT PRIMARY KEY,
  encargado TEXT NOT NULL DEFAULT 'gabriel',
  expediente TEXT NOT NULL DEFAULT '',
  especialidad TEXT NOT NULL DEFAULT 'Otros',
  materia TEXT NOT NULL DEFAULT '',
  juzgado_sala TEXT NOT NULL DEFAULT '',
  especialista_legal TEXT NOT NULL DEFAULT '',
  demandante TEXT NOT NULL DEFAULT '',
  demandado TEXT NOT NULL DEFAULT '',
  telefono_demandante TEXT NOT NULL DEFAULT '',
  revisado INTEGER NOT NULL DEFAULT 0,
  pendiente INTEGER NOT NULL DEFAULT 0,
  fecha_revision TEXT NOT NULL DEFAULT '',
  ultima_resolucion TEXT NOT NULL DEFAULT '',
  fecha_ultima TEXT NOT NULL DEFAULT '',
  notas TEXT NOT NULL DEFAULT '',
  grupo TEXT NOT NULL DEFAULT '',
  patrocinado TEXT NOT NULL DEFAULT '',
  archivado INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_expedientes_encargado_deleted
  ON expedientes (encargado, deleted);

CREATE INDEX IF NOT EXISTS idx_expedientes_expediente
  ON expedientes (expediente);

CREATE INDEX IF NOT EXISTS idx_expedientes_updated_at
  ON expedientes (updated_at);

CREATE TABLE IF NOT EXISTS personas (
  nombre TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  avatar TEXT NOT NULL DEFAULT ''
);

INSERT OR IGNORE INTO personas (nombre, created_at, deleted)
VALUES ('Gabriel', '2026-12-05T00:00:00.000Z', 0);

CREATE TABLE IF NOT EXISTS grupos (
  nombre TEXT PRIMARY KEY,
  encargado TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO grupos (nombre, encargado, created_at, deleted)
VALUES ('AVITRASA', 'adriana', '2026-12-05T00:00:00.000Z', 0),
       ('Carpetas Fiscales', '', '2026-12-05T00:00:01.000Z', 0);