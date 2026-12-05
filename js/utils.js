/**
 * Utilidades de formato, detección de especialidad, fechas, sanitización y exportación.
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

export function getEspecialidadMeta(name) {
  return ESPECIALIDADES.find((e) => e.name === name) || ESPECIALIDADES[ESPECIALIDADES.length - 1];
}

/**
 * Detecta automáticamente la especialidad general leyendo la nomenclatura del expediente
 * y, en caso de -LA-, verificando si la materia indica Contencioso / Administrativa.
 */
export function detectEspecialidad(expediente = '', materia = '') {
  const exp = String(expediente).toUpperCase();
  const mat = String(materia).toUpperCase();

  if (exp.includes('-LA-')) {
    if (mat.includes('CONTENCIOSO') || mat.includes('ADMINISTRATIV')) {
      return 'Contencioso Adm.';
    }
    return 'Laboral';
  }
  if (exp.includes('-CI-')) return 'Civil';
  if (exp.includes('-FC-') || exp.includes('-FT-') || exp.includes('-FA-')) return 'Familia';
  if (exp.includes('-PE-')) return 'Penal';
  if (exp.includes('-CA-')) return 'Contencioso Adm.';
  if (exp.includes('-DC-') || exp.includes('-CO-')) return 'Constitucional';
  return 'Otros';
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

const EXPORT_FIELDS = [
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
  'notas',
  'encargado'
];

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
