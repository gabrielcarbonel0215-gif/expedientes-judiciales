/**
 * Utilidades de formato, fechas, sanitización y exportación.
 */

export function getTodayFormatted() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

/**
 * Formatea entrada numérica progresiva a DD/MM/YYYY mientras el usuario escribe.
 */
export function formatDateInputMask(value) {
  const digits = String(value || '').replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/**
 * Escapa HTML para evitar inyección XSS al renderizar texto de usuario.
 */
export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Construye URL de WhatsApp limpiando caracteres no numéricos.
 * Si tiene 9 dígitos y empieza con 9 (formato móvil Perú), antepone 51.
 */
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
  'notas'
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

  // BOM UTF-8 para compatibilidad directa con Excel en español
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
