import { buildWhatsAppUrl, ESPECIALIDADES, escapeHtml, getCompletenessScore, getEspecialidadMeta, matchesGrupoSection } from './utils.js?v=20261207-4';

export const AVATAR_PASTEL_SWATCHES = [
  { id: 'pastel-sky', label: 'Azul cielo', css: '#DCE9FF', textColor: '#191B23' },
  { id: 'pastel-slate', label: 'Gris pizarra', css: '#E2E5EC', textColor: '#191B23' },
  { id: 'pastel-mint', label: 'Verde menta', css: '#D7F2E3', textColor: '#191B23' },
  { id: 'pastel-rose', label: 'Rosa coral', css: '#FFE0DC', textColor: '#191B23' },
  { id: 'pastel-lavender', label: 'Lavanda', css: '#EBDFFF', textColor: '#191B23' },
  { id: 'pastel-amber', label: 'Ámbar suave', css: '#FFEBC6', textColor: '#191B23' },
  { id: 'pastel-blush', label: 'Rubor pastel', css: '#FFDDF0', textColor: '#191B23' },
  { id: 'pastel-aqua', label: 'Agua marina', css: '#D4F0F7', textColor: '#191B23' }
];

export const AVATAR_GRADIENTS = [
  { id: 'apple-blue', label: 'Azul clásico', css: 'linear-gradient(135deg, #007AFF 0%, #0A58CA 100%)', textColor: '#ffffff' },
  { id: 'graphite', label: 'Grafito', css: 'linear-gradient(135deg, #8E8E93 0%, #48484A 100%)', textColor: '#ffffff' },
  { id: 'emerald', label: 'Esmeralda', css: 'linear-gradient(135deg, #34C759 0%, #1E8E3E 100%)', textColor: '#ffffff' },
  { id: 'coral', label: 'Coral', css: 'linear-gradient(135deg, #FF6961 0%, #E03E36 100%)', textColor: '#ffffff' },
  { id: 'lavender', label: 'Lavanda', css: 'linear-gradient(135deg, #AF52DE 0%, #7B2CBF 100%)', textColor: '#ffffff' },
  { id: 'amber', label: 'Ámbar', css: 'linear-gradient(135deg, #FF9F0A 0%, #D97706 100%)', textColor: '#ffffff' },
  { id: 'pastel-pink', label: 'Rosa pastel', css: 'linear-gradient(135deg, #FF85A1 0%, #E0527B 100%)', textColor: '#ffffff' },
  { id: 'sky', label: 'Cielo', css: 'linear-gradient(135deg, #5AC8FA 0%, #0077B6 100%)', textColor: '#ffffff' }
];

export const AVATAR_ICONS = [
  { id: 'pets', label: 'Mascota' },
  { id: 'balance', label: 'Balanza' },
  { id: 'work', label: 'Maletín' },
  { id: 'folder', label: 'Carpeta' },
  { id: 'account_balance', label: 'Institución' },
  { id: 'description', label: 'Documento' },
  { id: 'search', label: 'Lupa' },
  { id: 'edit', label: 'Lápiz' },
  { id: 'article', label: 'Artículo' },
  { id: 'bar_chart', label: 'Gráfica' },
  { id: 'push_pin', label: 'Pin' },
  { id: 'auto_awesome', label: 'Estrellas' },
  { id: 'local_fire_department', label: 'Fuego' },
  { id: 'diamond', label: 'Diamante' },
  { id: 'track_changes', label: 'Objetivo' },
  { id: 'emoji_events', label: 'Trofeo' },
  { id: 'rocket_launch', label: 'Cohete' },
  { id: 'lightbulb', label: 'Idea' }
];

export const AVATAR_EMOJIS = [];

export function getAvatarBgMeta(bgId) {
  return (
    AVATAR_PASTEL_SWATCHES.find((g) => g.id === bgId) ||
    AVATAR_GRADIENTS.find((g) => g.id === bgId) ||
    AVATAR_PASTEL_SWATCHES[1]
  );
}

export function getAvatarGradientCss(bgId) {
  return getAvatarBgMeta(bgId).css;
}

export function parseAvatarConfig(avatarStr) {
  const raw = typeof avatarStr === 'string' ? avatarStr.trim() : '';
  if (!raw) return { type: 'default' };
  if (raw.startsWith('data:image/')) {
    return { type: 'photo', src: raw };
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed && parsed.type === 'monogram') {
      return {
        type: 'monogram',
        text: typeof parsed.text === 'string' ? parsed.text.trim().slice(0, 2).toUpperCase() : '',
        bg: parsed.bg || 'pastel-slate'
      };
    }
    if (parsed && parsed.type === 'icon') {
      return {
        type: 'icon',
        icon: String(parsed.icon || 'pets').trim() || 'pets',
        bg: parsed.bg || 'pastel-slate'
      };
    }
    if (parsed && parsed.type === 'emoji') {
      return { type: 'emoji', emoji: String(parsed.emoji || '⚖️').trim() || '⚖️', bg: parsed.bg || 'pastel-slate' };
    }
  } catch {
    // Ignore invalid JSON
  }
  return { type: 'default' };
}

export function applyAvatarToElement(el, persona, avatarOverride = undefined) {
  if (!el) return;
  const fallbackInitial = (persona?.nombre || 'G').trim().charAt(0).toUpperCase() || 'G';
  const raw = avatarOverride !== undefined ? avatarOverride : (persona?.avatar || '');
  const cfg = parseAvatarConfig(raw);

  el.classList.remove('has-photo', 'has-emoji', 'has-monogram', 'has-icon');
  el.style.background = '';
  el.style.color = '';

  if (cfg.type === 'photo') {
    el.classList.add('has-photo');
    el.innerHTML = `<img class="avatar-img" src="${escapeHtml(cfg.src)}" alt="" />`;
  } else if (cfg.type === 'monogram') {
    const bgMeta = getAvatarBgMeta(cfg.bg);
    el.classList.add('has-monogram');
    el.style.background = bgMeta.css;
    el.style.color = bgMeta.textColor;
    el.textContent = cfg.text || fallbackInitial;
  } else if (cfg.type === 'icon') {
    const bgMeta = getAvatarBgMeta(cfg.bg);
    el.classList.add('has-icon');
    el.style.background = bgMeta.css;
    el.style.color = bgMeta.textColor;
    el.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">${escapeHtml(cfg.icon)}</span>`;
  } else if (cfg.type === 'emoji') {
    const bgMeta = getAvatarBgMeta(cfg.bg);
    el.classList.add('has-emoji');
    el.style.background = bgMeta.css;
    el.style.color = bgMeta.textColor;
    el.innerHTML = `<span class="avatar-emoji">${escapeHtml(cfg.emoji)}</span>`;
  } else {
    el.textContent = fallbackInitial;
  }
}

function renderPersonaAvatarMarkup(persona) {
  const fallbackInitial = (persona?.nombre || 'G').trim().charAt(0).toUpperCase() || 'G';
  const cfg = parseAvatarConfig(persona?.avatar || '');
  if (cfg.type === 'photo') {
    return `<div class="persona-avatar has-photo"><img class="avatar-img" src="${escapeHtml(cfg.src)}" alt="" /></div>`;
  }
  if (cfg.type === 'monogram') {
    const bgMeta = getAvatarBgMeta(cfg.bg);
    return `<div class="persona-avatar has-monogram" style="background:${escapeHtml(bgMeta.css)};color:${escapeHtml(bgMeta.textColor)}">${escapeHtml(cfg.text || fallbackInitial)}</div>`;
  }
  if (cfg.type === 'icon') {
    const bgMeta = getAvatarBgMeta(cfg.bg);
    return `<div class="persona-avatar has-icon" style="background:${escapeHtml(bgMeta.css)};color:${escapeHtml(bgMeta.textColor)}"><span class="material-symbols-outlined" aria-hidden="true">${escapeHtml(cfg.icon)}</span></div>`;
  }
  if (cfg.type === 'emoji') {
    const bgMeta = getAvatarBgMeta(cfg.bg);
    return `<div class="persona-avatar has-emoji" style="background:${escapeHtml(bgMeta.css)};color:${escapeHtml(bgMeta.textColor)}"><span class="avatar-emoji">${escapeHtml(cfg.emoji)}</span></div>`;
  }
  return `<div class="persona-avatar">${escapeHtml(fallbackInitial)}</div>`;
}

const PERSONA_DISPLAY_PRIORITY = {
  gabriel: 0,
  adriana: 1
};

function getPersonaSortRank(persona) {
  const key = String(persona?.id || persona?.nombre || '').trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(PERSONA_DISPLAY_PRIORITY, key)
    ? PERSONA_DISPLAY_PRIORITY[key]
    : 2;
}

export function renderPersonasGrid(personas, allExpedientes) {
  const grid = document.getElementById('personasGrid');
  const orderedPersonas = [...personas].sort((a, b) => getPersonaSortRank(a) - getPersonaSortRank(b));
  const cardsHtml = orderedPersonas
    .map((p) => {
      const count = allExpedientes.filter((e) => e.encargado === p.id).length;
      const label = count === 1 ? '1 expediente' : `${count} expedientes`;

      return `
        <article class="persona-card" role="button" tabindex="0" data-persona-id="${escapeHtml(p.id)}">
          <button
            type="button"
            class="btn-delete-persona"
            data-action="delete-persona"
            data-persona-id="${escapeHtml(p.id)}"
            data-persona-name="${escapeHtml(p.nombre)}"
            title="Eliminar perfil"
            aria-label="Eliminar perfil de ${escapeHtml(p.nombre)}"
          >
            <span class="material-symbols-outlined" aria-hidden="true">delete</span>
          </button>
          <div class="persona-avatar-wrap">
            ${renderPersonaAvatarMarkup(p)}
            <button
              type="button"
              class="btn-edit-avatar"
              data-action="edit-avatar"
              data-persona-id="${escapeHtml(p.id)}"
              data-persona-name="${escapeHtml(p.nombre)}"
              title="Personalizar avatar"
              aria-label="Personalizar avatar de ${escapeHtml(p.nombre)}"
            >
              <span class="material-symbols-outlined" aria-hidden="true">edit</span>
            </button>
          </div>
          <div class="persona-meta-stack">
            <div class="persona-name-row">
              <h2 class="persona-name">${escapeHtml(p.nombre)}</h2>
            </div>
            <span class="persona-count-pill">${label}</span>
          </div>
        </article>
      `;
    })
    .join('');

  const addCardHtml = `
    <button type="button" class="persona-card persona-card-add" id="btnOpenAddPersona">
      <span class="persona-add-icon" aria-hidden="true">
        <span class="material-symbols-outlined">person_add</span>
      </span>
      <span class="persona-add-copy">
        <span class="persona-add-title">Agregar persona</span>
        <span class="persona-add-subtitle">Crea un nuevo perfil para el equipo</span>
      </span>
    </button>
  `;

  grid.innerHTML = cardsHtml + addCardHtml;
}

const SIDEBAR_ICONS = {
  Todas: '<svg class="sidebar-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
  Laboral: '<svg class="sidebar-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>',
  Civil: '<svg class="sidebar-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18"/><path d="M5 7h14"/><path d="M3 14l2-7 2 7a2 2 0 0 1-4 0z"/><path d="M17 14l2-7 2 7a2 2 0 0 1-4 0z"/></svg>',
  Familia: '<svg class="sidebar-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  Penal: '<svg class="sidebar-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  'Contencioso Adm.': '<svg class="sidebar-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/></svg>',
  Constitucional: '<svg class="sidebar-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  Otros: '<svg class="sidebar-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
  Tag: '<svg class="sidebar-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>',
  FolderPlus: '<svg class="sidebar-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/></svg>',
  Archivados: '<svg class="sidebar-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg>'
};

const SIDEBAR_PASTEL_THEMES = {
  Todas: { color: '#2563EB', iconBg: '#DBEAFE', activeBg: '#EFF6FF', pillBg: '#DBEAFE' },
  Laboral: { color: '#0284C7', iconBg: '#E0F2FE', activeBg: '#F0F9FF', pillBg: '#BAE6FD' },
  Civil: { color: '#16A34A', iconBg: '#DCFCE7', activeBg: '#F0FDF4', pillBg: '#BBF7D0' },
  Familia: { color: '#D97706', iconBg: '#FEF3C7', activeBg: '#FFFBEB', pillBg: '#FDE68A' },
  Penal: { color: '#E11D48', iconBg: '#FFE4E6', activeBg: '#FFF1F2', pillBg: '#FECDD3' },
  'Contencioso Adm.': { color: '#9333EA', iconBg: '#F3E8FF', activeBg: '#FAF5FF', pillBg: '#E9D5FF' },
  Constitucional: { color: '#4F46E5', iconBg: '#E0E7FF', activeBg: '#EEF2FF', pillBg: '#C7D2FE' },
  Otros: { color: '#64748B', iconBg: '#F1F5F9', activeBg: '#F8FAFC', pillBg: '#E2E8F0' },
  AVITRASA: { color: '#0D9488', iconBg: '#CCFBF1', activeBg: '#F0FDFA', pillBg: '#99F6E4' },
  'Carpetas Fiscales': { color: '#B45309', iconBg: '#FFEDD5', activeBg: '#FFF7ED', pillBg: '#FED7AA' },
  Archivados: { color: '#64748B', iconBg: '#E2E8F0', activeBg: '#F1F5F9', pillBg: '#CBD5E1' }
};

const CUSTOM_SECTION_PASTELS = [
  { color: '#0D9488', iconBg: '#CCFBF1', activeBg: '#F0FDFA', pillBg: '#99F6E4' },
  { color: '#7C3AED', iconBg: '#EDE9FE', activeBg: '#F5F3FF', pillBg: '#DDD6FE' },
  { color: '#DB2777', iconBg: '#FCE7F3', activeBg: '#FDF2F8', pillBg: '#FBCFE8' },
  { color: '#0891B2', iconBg: '#CFFAFE', activeBg: '#ECFEFF', pillBg: '#A5F3FC' },
  { color: '#CA8A04', iconBg: '#FEF9C3', activeBg: '#FEFCE8', pillBg: '#FEF08A' }
];

function getSidebarTheme(name, isCarpeta = false) {
  const key = String(name || '').trim();
  if (SIDEBAR_PASTEL_THEMES[key]) return SIDEBAR_PASTEL_THEMES[key];
  const lower = key.toLowerCase();
  const matchedKey = Object.keys(SIDEBAR_PASTEL_THEMES).find((k) => k.toLowerCase() === lower);
  if (matchedKey) return SIDEBAR_PASTEL_THEMES[matchedKey];
  if (isCarpeta) return SIDEBAR_PASTEL_THEMES['Carpetas Fiscales'];

  let hash = 0;
  for (let i = 0; i < lower.length; i += 1) {
    hash = (hash * 31 + lower.charCodeAt(i)) >>> 0;
  }
  return CUSTOM_SECTION_PASTELS[hash % CUSTOM_SECTION_PASTELS.length];
}

function buildSidebarThemeStyle(theme) {
  return `--item-color:${theme.color};--item-icon-bg:${theme.iconBg};--item-active-bg:${theme.activeBg};--item-pill-bg:${theme.pillBg};`;
}

function renderSidebarCount(count) {
  return count > 0
    ? `<span class="sidebar-pill">${count}</span>`
    : `<span class="sidebar-count-zero">0</span>`;
}

export function renderSidebar(
  personaExpedientes,
  activeEspecialidad,
  { grupos = [], activeGrupo = null } = {}
) {
  const nav = document.getElementById('sidebarNav');
  const activeItems = personaExpedientes.filter((item) => !item.archivado);
  const archivedCount = personaExpedientes.filter((item) => item.archivado).length;
  const total = activeItems.length;

  const counts = {};
  ESPECIALIDADES.forEach((esp) => {
    counts[esp.name] = 0;
  });
  activeItems.forEach((item) => {
    const key = counts[item.especialidad] !== undefined ? item.especialidad : 'Otros';
    counts[key] += 1;
  });

  const isAllActive = !activeGrupo && activeEspecialidad === 'Todas';
  const allTheme = getSidebarTheme('Todas');
  const allItemHtml = `
    <button type="button" class="sidebar-item ${isAllActive ? 'active' : ''}" data-especialidad="Todas" style="${buildSidebarThemeStyle(allTheme)}">
      <span class="sidebar-item-left">
        <span class="sidebar-icon-badge">${SIDEBAR_ICONS.Todas}</span>
        <span class="sidebar-label">Todas</span>
      </span>
      ${renderSidebarCount(total)}
    </button>
  `;

  const espItemsHtml = ESPECIALIDADES.filter((esp) => esp.name !== 'Otros' || counts['Otros'] > 0)
    .map((esp) => {
      const count = counts[esp.name];
      const isActive = !activeGrupo && activeEspecialidad === esp.name;
      const mutedClass = count === 0 && !isActive ? ' muted' : '';
      const iconSvg = SIDEBAR_ICONS[esp.name] || SIDEBAR_ICONS.Otros;
      const theme = getSidebarTheme(esp.name);
      return `
        <button type="button" class="sidebar-item${isActive ? ' active' : ''}${mutedClass}" data-especialidad="${escapeHtml(esp.name)}" title="${escapeHtml(esp.name)}" style="${buildSidebarThemeStyle(theme)}">
          <span class="sidebar-item-left">
            <span class="sidebar-icon-badge">${iconSvg}</span>
            <span class="sidebar-label">${escapeHtml(esp.name)}</span>
          </span>
          ${renderSidebarCount(count)}
        </button>
      `;
    })
    .join('');

  const gruposItemsHtml = (grupos || [])
    .map((grupo) => {
      const count = activeItems.filter((item) => matchesGrupoSection(item, grupo)).length;
      const isActive = activeGrupo && activeGrupo.toLowerCase() === grupo.toLowerCase();
      const mutedClass = count === 0 && !isActive ? ' muted' : '';
      const isCarpeta = grupo.toLowerCase().includes('carpeta') || grupo.toLowerCase().includes('fiscal');
      const iconSvg = isCarpeta ? SIDEBAR_ICONS.FolderPlus : SIDEBAR_ICONS.Tag;
      const theme = getSidebarTheme(grupo, isCarpeta);
      return `
        <button type="button" class="sidebar-item${isActive ? ' active' : ''}${mutedClass}" data-grupo="${escapeHtml(grupo)}" title="${escapeHtml(grupo)}" style="${buildSidebarThemeStyle(theme)}">
          <span class="sidebar-item-left">
            <span class="sidebar-icon-badge">${iconSvg}</span>
            <span class="sidebar-label">${escapeHtml(grupo)}</span>
          </span>
          ${renderSidebarCount(count)}
        </button>
      `;
    })
    .join('');

  const seccionesHtml = `
    <div class="sidebar-divider" role="separator"></div>
    <div class="sidebar-heading-row">
      <span class="sidebar-heading-inline">Secciones</span>
      <button type="button" class="btn-sidebar-add" id="btnAddGrupo" title="Agregar sección o carpeta" aria-label="Agregar sección o carpeta">+</button>
    </div>
    ${gruposItemsHtml}
  `;

  const isArchActive = !activeGrupo && activeEspecialidad === 'Archivados';
  const archMuted = archivedCount === 0 && !isArchActive ? ' muted' : '';
  const archTheme = getSidebarTheme('Archivados');
  const archiveHtml = `
    <div class="sidebar-divider" role="separator"></div>
    <button type="button" class="sidebar-item sidebar-item-archive${isArchActive ? ' active' : ''}${archMuted}" data-especialidad="Archivados" style="${buildSidebarThemeStyle(archTheme)}">
      <span class="sidebar-item-left">
        <span class="sidebar-icon-badge">${SIDEBAR_ICONS.Archivados}</span>
        <span class="sidebar-label">Archivados</span>
      </span>
      ${renderSidebarCount(archivedCount)}
    </button>
  `;

  nav.innerHTML = allItemHtml + espItemsHtml + seccionesHtml + archiveHtml;
}

function renderPhoneActions(phone) {
  if (!phone) return '';
  const safePhone = escapeHtml(phone);
  const waUrl = buildWhatsAppUrl(phone);

  return `
    <div class="phone-actions">
      <button type="button" class="phone-chip" data-action="copy-phone" data-phone="${safePhone}" title="Copiar teléfono">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
        </svg>
        <span>${safePhone}</span>
      </button>
      <a href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer" class="phone-chip phone-chip-wa" data-action="whatsapp" title="Abrir WhatsApp">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
        </svg>
        <span>WA</span>
      </a>
    </div>
  `;
}

function renderSpecialtyChip(especialidad) {
  const meta = getEspecialidadMeta(especialidad);
  return `
    <span class="specialty-chip">${escapeHtml(meta.name)}</span>
  `;
}

function renderFechaRevision(fecha) {
  if (!fecha) {
    return '<span class="date-pill-empty">—</span>';
  }
  return `<span class="date-pill">${escapeHtml(fecha)}</span>`;
}

function renderPendienteBadge(item, isReadOnly = false) {
  const cls = item.pendiente ? 'is-active' : 'is-inactive';
  const label = item.pendiente ? 'Pendiente' : 'Al día';
  const disabledAttr = isReadOnly ? 'disabled aria-disabled="true"' : '';
  const titleText = isReadOnly ? 'Modo Lectura' : 'Clic para cambiar estado Pendiente';
  return `
    <button type="button" class="badge-pendiente ${cls}" data-action="toggle-pendiente" data-id="${escapeHtml(item.id)}" title="${titleText}" ${disabledAttr}>
      <span class="status-dot" aria-hidden="true"></span>
      <span>${label}</span>
    </button>
  `;
}

function renderRevisadoSwitch(item, isReadOnly = false) {
  const checked = item.revisado ? 'checked' : '';
  const disabledAttr = isReadOnly ? 'disabled' : '';
  const lockedCls = isReadOnly ? 'is-locked' : '';
  const titleText = isReadOnly ? 'Modo Lectura' : 'Marcar como revisado';
  return `
    <label class="ios-switch ${lockedCls}" data-action="switch-wrapper" title="${titleText}">
      <input type="checkbox" data-action="toggle-revisado" data-id="${escapeHtml(item.id)}" ${checked} ${disabledAttr} />
      <span class="ios-slider"></span>
    </label>
  `;
}

export function renderKpis(scopedItems) {
  const total = scopedItems.length;
  const pendientes = scopedItems.filter((i) => i.pendiente).length;
  const revisados = scopedItems.filter((i) => i.revisado).length;
  const sinRevisar = total - revisados;

  document.getElementById('kpiTotal').textContent = total;
  document.getElementById('kpiPendientes').textContent = pendientes;
  document.getElementById('kpiRevisados').textContent = revisados;
  document.getElementById('kpiSinRevisar').textContent = sinRevisar;
}

function renderParteName(name, isPatrocinado, secondaryClass = '', copyLabel = '') {
  const clean = String(name || '').trim();
  const safeName = escapeHtml(clean || '—');
  const copyAttrs = clean
    ? ` data-copy="${escapeHtml(clean)}"${copyLabel ? ` data-copy-label="${escapeHtml(copyLabel)}"` : ''} title="Clic para copiar"`
    : '';
  const copyCls = clean ? ' copyable-field' : '';
  if (isPatrocinado && clean) {
    return `<span class="patrocinado-badge${copyCls}"${copyAttrs}>${safeName}</span>`;
  }
  const cls = [secondaryClass, copyCls.trim()].filter(Boolean).join(' ');
  return cls ? `<span class="${cls}"${copyAttrs}>${safeName}</span>` : `<span${copyAttrs}>${safeName}</span>`;
}

function renderUnarchiveButton(item) {
  return `
    <button type="button" class="btn-unarchive" data-action="unarchive" data-id="${escapeHtml(item.id)}" title="Sacar de archivados">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline points="21 8 21 21 3 21 3 8"></polyline>
        <rect x="1" y="3" width="22" height="5" rx="1"></rect>
        <polyline points="9.5 14 12 11.5 14.5 14"></polyline>
        <line x1="12" y1="11.5" x2="12" y2="17"></line>
      </svg>
      <span>Desarchivar</span>
    </button>
  `;
}

export function getEffectiveResoluciones(item) {
  if (Array.isArray(item?.resoluciones) && item.resoluciones.length > 0) {
    return item.resoluciones;
  }
  const legacyTitle = String(item?.ultima_resolucion || '').trim();
  if (legacyTitle) {
    return [
      {
        id: '__legacy__',
        titulo: legacyTitle,
        fecha: String(item?.fecha_ultima || '').trim(),
        sumilla: '',
        isLegacy: true
      }
    ];
  }
  return [];
}

function renderActuacionesCell(item) {
  const id = escapeHtml(item.id);
  const resList = getEffectiveResoluciones(item);
  const escList = Array.isArray(item.escritos) ? item.escritos : [];

  const latestRes = resList[0];
  const latestEsc = escList[0];

  const resLabel = 'Resoluciones';
  const escLabel = 'Escritos';

  const resTitle = latestRes
    ? `Resoluciones (${resList.length}) · Última: ${latestRes.titulo}${latestRes.fecha ? ` (${latestRes.fecha})` : ''}`
    : 'Abrir lista de resoluciones';
  const escTitle = latestEsc
    ? `Escritos (${escList.length}) · Último: ${latestEsc.titulo}${latestEsc.fecha ? ` (${latestEsc.fecha})` : ''}`
    : 'Abrir lista de escritos';

  return `
    <div class="actuaciones-stack">
      <button type="button" class="actuacion-chip is-resoluciones${resList.length ? ' has-items' : ''}" data-action="open-actuaciones" data-tab="resoluciones" data-id="${id}" title="${escapeHtml(resTitle)}">
        <span class="actuacion-chip-main">
          <span class="material-symbols-outlined actuacion-chip-icon" aria-hidden="true">description</span>
          <span class="actuacion-chip-label">${resLabel}</span>
        </span>
        <span class="actuacion-chip-count">${resList.length}</span>
      </button>
      <button type="button" class="actuacion-chip is-escritos${escList.length ? ' has-items' : ''}" data-action="open-actuaciones" data-tab="escritos" data-id="${id}" title="${escapeHtml(escTitle)}">
        <span class="actuacion-chip-main">
          <span class="material-symbols-outlined actuacion-chip-icon" aria-hidden="true">edit_note</span>
          <span class="actuacion-chip-label">${escLabel}</span>
        </span>
        <span class="actuacion-chip-count">${escList.length}</span>
      </button>
    </div>
  `;
}

export function renderExpedientes(
  items,
  { hasAnyInPersona = true, isArchiveView = false, isReadOnly = true } = {}
) {
  const tableBody = document.getElementById('tableBody');
  const mobileCards = document.getElementById('mobileCards');
  const emptyState = document.getElementById('emptyState');
  const emptyTitle = document.getElementById('emptyStateTitle');
  const emptyText = document.getElementById('emptyStateText');
  const emptyActions = document.getElementById('emptyStateActions');

  if (!items.length) {
    tableBody.innerHTML = '';
    mobileCards.innerHTML = '';
    emptyState.classList.remove('hidden');

    if (isArchiveView) {
      emptyTitle.textContent = 'No hay expedientes archivados';
      emptyText.textContent = 'Los procesos que marques como archivados aparecerán aquí para consulta rápida.';
      emptyActions.classList.add('hidden');
    } else if (hasAnyInPersona) {
      emptyTitle.textContent = 'No se encontraron expedientes';
      emptyText.textContent = 'Prueba con otra búsqueda o cambia el filtro de estado.';
      emptyActions.classList.add('hidden');
    } else {
      emptyTitle.textContent = 'No hay expedientes registrados';
      emptyText.textContent = 'Importa tu archivo de Excel o crea un nuevo expediente para comenzar.';
      emptyActions.classList.remove('hidden');
    }
    return;
  }

  emptyState.classList.add('hidden');

  tableBody.innerHTML = items
    .map((item) => {
      const id = escapeHtml(item.id);
      const revLabel = item.revisado
        ? `Rev. ${escapeHtml(item.fecha_revision || 'Hoy')}`
        : 'Sin revisar';
      const isDtePat = item.patrocinado === 'demandante';
      const isDdoPat = item.patrocinado === 'demandado';

      return `
        <tr data-id="${id}">
          <td>
            <div class="cell-exp-code copyable-field" data-copy="${escapeHtml(item.expediente)}" data-copy-label="Expediente" title="Clic para copiar">${escapeHtml(item.expediente)}</div>
            <div class="tags-row">
              ${renderSpecialtyChip(item.especialidad)}
              ${item.grupo ? `<span class="grupo-tag copyable-field" data-copy="${escapeHtml(item.grupo)}" data-copy-label="Sección" title="Clic para copiar">${escapeHtml(item.grupo)}</span>` : ''}
              ${item.materia ? `<span class="materia-inline copyable-field" data-copy="${escapeHtml(item.materia)}" data-copy-label="Materia" title="Clic para copiar">${escapeHtml(item.materia)}</span>` : ''}
            </div>
          </td>
          <td>
            <div class="partes-stack">
              <div class="parte-line">
                <span class="parte-role">DTE</span>
                ${renderParteName(item.demandante, isDtePat, 'parte-dte-name', 'Demandante')}
              </div>
              <div class="parte-line">
                <span class="parte-role">DDO</span>
                ${renderParteName(item.demandado, isDdoPat, 'cell-secondary', 'Demandado')}
              </div>
              ${renderPhoneActions(item.telefono_demandante)}
            </div>
          </td>
          <td>
            <div class="juzgado-stack">
              <div class="cell-primary${item.juzgado_sala ? ' copyable-field' : ''}"${item.juzgado_sala ? ` data-copy="${escapeHtml(item.juzgado_sala)}" data-copy-label="Juzgado" title="Clic para copiar"` : ''}>${escapeHtml(item.juzgado_sala || '—')}</div>
              <div class="cell-secondary${item.especialista_legal ? ' copyable-field' : ''}"${item.especialista_legal ? ` data-copy="${escapeHtml(item.especialista_legal)}" data-copy-label="Especialista" title="Clic para copiar"` : ''}>${escapeHtml(item.especialista_legal || 'Sin especialista/fiscal')}</div>
            </div>
          </td>
          <td>
            ${renderActuacionesCell(item)}
          </td>
          <td class="col-estado-revision">
            <div class="estado-cell">
              ${
                item.archivado
                  ? renderUnarchiveButton(item)
                  : `
                    <div class="estado-meta">
                      ${renderPendienteBadge(item, isReadOnly)}
                      <span class="rev-date-text">${revLabel}</span>
                    </div>
                    ${renderRevisadoSwitch(item, isReadOnly)}
                  `
              }
            </div>
          </td>
          <td class="col-row-actions">
            <div class="row-actions-center">
              <button type="button" class="btn-row-edit" data-action="edit-expediente" data-id="${id}" title="Editar expediente" aria-label="Editar expediente">
                <span class="material-symbols-outlined" aria-hidden="true">edit</span>
              </button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  mobileCards.innerHTML = items
    .map((item) => {
      const id = escapeHtml(item.id);
      const isDtePat = item.patrocinado === 'demandante';
      const isDdoPat = item.patrocinado === 'demandado';

      return `
        <article class="mobile-card" data-id="${id}">
          <div class="mobile-card-top">
            <div>
              <div class="cell-primary copyable-field" data-copy="${escapeHtml(item.expediente)}" data-copy-label="Expediente" title="Clic para copiar">${escapeHtml(item.expediente)}</div>
              <div class="tags-row">
                ${renderSpecialtyChip(item.especialidad)}
                ${item.grupo ? `<span class="grupo-tag copyable-field" data-copy="${escapeHtml(item.grupo)}" data-copy-label="Sección" title="Clic para copiar">${escapeHtml(item.grupo)}</span>` : ''}
                ${item.materia ? `<span class="materia-tag copyable-field" data-copy="${escapeHtml(item.materia)}" data-copy-label="Materia" title="Clic para copiar">${escapeHtml(item.materia)}</span>` : ''}
              </div>
            </div>
            <div class="mobile-card-top-actions">
              ${renderFechaRevision(item.fecha_revision)}
              <button type="button" class="btn-row-edit" data-action="edit-expediente" data-id="${id}" title="Editar expediente" aria-label="Editar expediente">
                <span class="material-symbols-outlined" aria-hidden="true">edit</span>
              </button>
            </div>
          </div>

          <div class="mobile-card-meta">
            <div><strong>Juzgado:</strong> <span${item.juzgado_sala ? ` class="copyable-field" data-copy="${escapeHtml(item.juzgado_sala)}" data-copy-label="Juzgado" title="Clic para copiar"` : ''}>${escapeHtml(item.juzgado_sala || '—')}</span></div>
            <div><strong>Demandante/Agraviado:</strong> ${renderParteName(item.demandante, isDtePat, '', 'Demandante')}</div>
            <div><strong>Demandado/Imputado:</strong> ${renderParteName(item.demandado, isDdoPat, '', 'Demandado')}</div>
            ${renderActuacionesCell(item)}
            ${renderPhoneActions(item.telefono_demandante)}
          </div>

          <div class="mobile-card-footer">
            ${
              item.archivado
                ? `<div>${renderUnarchiveButton(item)}</div>`
                : `
                  <div>${renderPendienteBadge(item, isReadOnly)}</div>
                  <div class="mobile-card-toggles">
                    <span class="cell-secondary">Revisado</span>
                    ${renderRevisadoSwitch(item, isReadOnly)}
                  </div>
                `
            }
          </div>
        </article>
      `;
    })
    .join('');
}

function formatUpdatedDateLabel(iso) {
  if (!iso) return 'Sin fecha';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Sin fecha';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function renderDuplicatesModal(groups, { isReadOnly = true } = {}) {
  const container = document.getElementById('duplicatesListContainer');
  const cleanAllBtn = document.getElementById('btnCleanAllDuplicates');
  const subtitle = document.getElementById('duplicatesModalSubtitle');

  if (!groups.length) {
    if (cleanAllBtn) cleanAllBtn.classList.add('hidden');
    if (subtitle) subtitle.textContent = 'No hay expedientes duplicados en este perfil';
    container.innerHTML = `
      <div class="duplicates-empty">
        <span class="material-symbols-outlined" aria-hidden="true">check_circle</span>
        <p>¡Todo limpio! No se encontraron expedientes repetidos.</p>
      </div>
    `;
    return;
  }

  const totalExtra = groups.reduce((acc, g) => acc + (g.items.length - 1), 0);
  if (subtitle) {
    subtitle.textContent = `${groups.length} ${groups.length === 1 ? 'expediente repetido' : 'expedientes repetidos'} · ${totalExtra} ${totalExtra === 1 ? 'copia extra' : 'copias extras'}`;
  }
  if (cleanAllBtn) {
    cleanAllBtn.classList.toggle('hidden', isReadOnly);
  }

  container.innerHTML = groups
    .map((group) => {
      const copiesHtml = group.items
        .map((item, idx) => {
          const isBest = idx === 0;
          const score = getCompletenessScore(item);
          const statusLabel = item.archivado ? 'Archivado' : 'Activo';
          const revLabel = item.revisado ? `Revisado${item.fecha_revision ? ` (${escapeHtml(item.fecha_revision)})` : ''}` : 'Sin revisar';
          const updatedLabel = formatUpdatedDateLabel(item.updated_at);
          const partes = [item.demandante, item.demandado].filter(Boolean).join(' vs. ') || 'Sin partes registradas';

          return `
            <div class="dup-copy-card${isBest ? ' is-best' : ''}">
              <div class="dup-copy-top">
                <div class="dup-copy-badges">
                  ${isBest ? '<span class="dup-badge dup-badge-best">Más completo</span>' : ''}
                  <span class="dup-badge">${escapeHtml(item.especialidad || 'Otros')}</span>
                  <span class="dup-badge ${item.archivado ? 'dup-badge-archived' : 'dup-badge-active'}">${statusLabel}</span>
                  <span class="dup-badge">${revLabel}</span>
                </div>
                ${
                  !isReadOnly
                    ? `<button type="button" class="btn-delete-dup-copy" data-action="delete-dup-copy" data-id="${escapeHtml(item.id)}">Eliminar copia</button>`
                    : ''
                }
              </div>
              <div class="dup-copy-meta">
                <div><strong>Materia:</strong> ${escapeHtml(item.materia || '—')}</div>
                <div><strong>Partes:</strong> ${escapeHtml(partes)}</div>
                <div><strong>Última res.:</strong> ${escapeHtml(item.ultima_resolucion || '—')} · <strong>Act.:</strong> ${updatedLabel} · <strong>Campos:</strong> ${score}/7</div>
              </div>
            </div>
          `;
        })
        .join('');

      return `
        <section class="dup-group-card">
          <header class="dup-group-header">
            <span class="dup-group-code">${escapeHtml(group.expediente)}</span>
            <span class="dup-group-count">${group.items.length} copias</span>
          </header>
          <div class="dup-group-copies">
            ${copiesHtml}
          </div>
        </section>
      `;
    })
    .join('');
}

export function renderActuacionesModalList(item, { activeTab = 'resoluciones', isReadOnly = true } = {}) {
  const listEl = document.getElementById('actuacionesList');
  const countResEl = document.getElementById('actCountRes');
  const countEscEl = document.getElementById('actCountEsc');
  const tabBar = document.getElementById('actuacionesTabBar');

  const resList = getEffectiveResoluciones(item);
  const escList = Array.isArray(item?.escritos) ? item.escritos : [];

  if (countResEl) countResEl.textContent = String(resList.length);
  if (countEscEl) countEscEl.textContent = String(escList.length);

  if (tabBar) {
    tabBar.querySelectorAll('[data-act-tab]').forEach((btn) => {
      const isActive = btn.dataset.actTab === activeTab;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });
  }

  const entries = activeTab === 'escritos' ? escList : resList;
  const emptyLabel =
    activeTab === 'escritos'
      ? 'No hay escritos registrados en este expediente.'
      : 'No hay resoluciones registradas en este expediente.';

  if (!entries.length) {
    listEl.innerHTML = `
      <div class="actuaciones-empty">
        <span class="material-symbols-outlined" aria-hidden="true">${activeTab === 'escritos' ? 'edit_note' : 'description'}</span>
        <p>${emptyLabel}</p>
      </div>
    `;
    return;
  }

  listEl.innerHTML = entries
    .map((entry) => {
      const entryId = escapeHtml(entry.id);
      const fechaHtml = entry.fecha
        ? `<span class="actuacion-item-date">${escapeHtml(entry.fecha)}</span>`
        : '';
      const sumillaHtml = entry.sumilla
        ? `<p class="actuacion-item-sumilla">${escapeHtml(entry.sumilla)}</p>`
        : '';
      const archivo = entry.archivo;
      const archivoHtml = archivo?.previewUrl
        ? `
          <div class="actuacion-file-bar">
            <button
              type="button"
              class="btn-act-file-preview"
              data-action="preview-actuacion-file"
              data-entry-id="${entryId}"
              title="Ver ${escapeHtml(archivo.fileName || 'documento')} dentro de la app"
            >
              <span class="material-symbols-outlined" aria-hidden="true">description</span>
              <span class="act-file-preview-name">${escapeHtml(archivo.fileName || 'Documento adjunto')}</span>
              <span class="act-file-preview-cta">Ver</span>
            </button>
            ${
              archivo.downloadUrl
                ? `<a
                    href="${escapeHtml(archivo.downloadUrl)}"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn-act-icon"
                    title="Descargar archivo"
                    aria-label="Descargar archivo"
                  >
                    <span class="material-symbols-outlined" aria-hidden="true">download</span>
                  </a>`
                : ''
            }
          </div>
        `
        : '';
      const actionsHtml = !isReadOnly
        ? `
          <div class="actuacion-item-actions">
            <button type="button" class="btn-act-icon" data-action="edit-actuacion" data-entry-id="${entryId}" title="Editar" aria-label="Editar">
              <span class="material-symbols-outlined" aria-hidden="true">edit</span>
            </button>
            <button type="button" class="btn-act-icon is-danger" data-action="delete-actuacion" data-entry-id="${entryId}" title="Eliminar" aria-label="Eliminar">
              <span class="material-symbols-outlined" aria-hidden="true">delete</span>
            </button>
          </div>
        `
        : '';

      return `
        <article class="actuacion-item-card">
          <div class="actuacion-item-header">
            <div class="actuacion-item-title-group">
              <span class="actuacion-item-title">${escapeHtml(entry.titulo)}</span>
              ${fechaHtml}
            </div>
            ${actionsHtml}
          </div>
          ${sumillaHtml}
          ${archivoHtml}
        </article>
      `;
    })
    .join('');
}

let toastTimer = null;
let activeToastAction = null;

export function showToast(message, { duration = 2600, actionLabel = '', onAction = null } = {}) {
  const toast = document.getElementById('toast');
  const toastText = document.getElementById('toastText');
  const toastActionBtn = document.getElementById('toastActionBtn');

  if (toastText) {
    toastText.textContent = message;
  } else {
    toast.textContent = message;
  }

  activeToastAction = typeof onAction === 'function' ? onAction : null;
  if (toastActionBtn) {
    if (actionLabel && activeToastAction) {
      toastActionBtn.textContent = actionLabel;
      toastActionBtn.classList.remove('hidden');
      toastActionBtn.onclick = () => {
        const fn = activeToastAction;
        activeToastAction = null;
        if (toastTimer) clearTimeout(toastTimer);
        toast.classList.add('hidden');
        if (fn) fn();
      };
    } else {
      toastActionBtn.textContent = '';
      toastActionBtn.classList.add('hidden');
      toastActionBtn.onclick = null;
    }
  }

  toast.classList.remove('hidden');

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
    activeToastAction = null;
  }, duration);
}