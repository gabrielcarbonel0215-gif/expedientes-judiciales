import {
  bulkImportExpedientes,
  clearExpedientesForPersona,
  createExpediente,
  createFullBackupPayload,
  createGrupo,
  createPersona,
  deleteExpediente,
  deleteMultipleExpedientes,
  deletePersona,
  fetchGrupos,
  fetchPersonas,
  getCachedExpedientes,
  getDriveConfig,
  getGruposForPersona,
  getSyncState,
  isDriveConfigured,
  restoreFromBackupPayload,
  saveDriveConfig,
  subscribeSyncStatus,
  syncWithCloud,
  testDriveConnection,
  trashActuacionFile,
  undoLastImport,
  updateExpediente,
  updatePersonaAvatar,
  updatePersonaProfile,
  uploadActuacionFile,
  sendAiChat
} from './api.js?v=20261214-2';
import {
  AVATAR_ICONS,
  AVATAR_PASTEL_SWATCHES,
  applyAvatarToElement,
  getEffectiveResoluciones,
  parseAvatarConfig,
  renderActuacionesModalList,
  renderDuplicatesModal,
  renderExpedientes,
  renderKpis,
  renderPersonasGrid,
  renderSidebar,
  showToast
} from './ui.js?v=20261214-2';
import {
  analyzeImportDuplicates,
  buildWhatsAppUrl,
  detectEspecialidad,
  escapeHtml,
  findDuplicateGroups,
  formatDateInputMask,
  generateId,
  getCompletenessScore,
  getEspecialidadMeta,
  getTodayFormatted,
  matchesGrupoSection,
  normalizeExpedienteKey,
  parseWorkbookSheets,
  readExcelWorkbook
} from './utils.js?v=20261214-2';
import {
  initMotionEngine,
  playWelcomeChoreography,
  playWorkspaceReveal
} from './motion.js?v=20261214-2';

// PIN de seguridad para eliminar perfiles de encargado desde la pantalla inicial
const DELETE_PROFILE_PIN = '1234';

// Contraseñas de Modo Editor por perfil (insensible a mayúsculas; vacío = sin contraseña)
const DEFAULT_EDITOR_PIN = '';
const EDITOR_PINS_BY_PERSONA = {
  adriana: '1432'
};

const EDITOR_SESSION_KEY = 'expedientes_editor_unlocked_v1';
const ADMIN_SETTINGS_KEY = 'expedientes_admin_settings_v1';
const ADMIN_PIN = '1234';
const DEFAULT_ADMIN_SETTINGS = {
  showSortToggle: false,
  showDriveConfig: false,
  showEstadoCol: false
};
let adminUnlockedInSession = false;
const AUTO_SYNC_INTERVAL_MS = 20000;
const FOCUS_SYNC_THROTTLE_MS = 2000;

const state = {
  personas: [],
  grupos: [],
  activePersonaId: null,
  editorMode: false,
  expedientes: [],
  especialidad: 'Todas',
  activeGrupo: null,
  filter: 'todos',
  search: '',
  sortMode: 'completeness',
  editingId: null,
  manualSpecialtyOverride: false,
  pendingWorkbook: null,
  pendingImportRecords: [],
  pendingDeletePersonaId: null
};

// Views
const welcomeScreen = document.getElementById('welcomeScreen');
const appShell = document.getElementById('appShell');
const personasGrid = document.getElementById('personasGrid');

// Add Persona Modal
const personaBackdrop = document.getElementById('personaBackdrop');
const addPersonaModal = document.getElementById('addPersonaModal');
const addPersonaForm = document.getElementById('addPersonaForm');

// Topbar & Sidebar
const syncStatus = document.getElementById('syncStatus');
const syncSpinner = document.getElementById('syncSpinner');
const syncStatusText = document.getElementById('syncStatusText');
const welcomeSyncStatus = document.getElementById('welcomeSyncStatus');
const welcomeSyncSpinner = document.getElementById('welcomeSyncSpinner');
const welcomeSyncText = document.getElementById('welcomeSyncText');
const sidebarSyncStatus = document.getElementById('sidebarSyncStatus');
const sidebarSyncSpinner = document.getElementById('sidebarSyncSpinner');
const sidebarSyncText = document.getElementById('sidebarSyncText');
const sidebarSyncMeta = document.getElementById('sidebarSyncMeta');
const personaSwitcher = document.getElementById('personaSwitcher');
const btnSwitchPersona = document.getElementById('btnSwitchPersona');
const personaDropdown = document.getElementById('personaDropdown');
const personaDropdownList = document.getElementById('personaDropdownList');
const activePersonaAvatar = document.getElementById('activePersonaAvatar');
const activePersonaName = document.getElementById('activePersonaName');
const activePersonaCount = document.getElementById('activePersonaCount');
const sidebar = document.getElementById('sidebar');
const sidebarBackdrop = document.getElementById('sidebarBackdrop');
const sidebarNav = document.getElementById('sidebarNav');
const workspaceTitle = document.getElementById('workspaceTitle');
const workspaceSubtitle = document.getElementById('workspaceSubtitle');

// Toolbar & List
const searchInput = document.getElementById('searchInput');
const btnClearSearch = document.getElementById('btnClearSearch');
const segmentButtons = document.querySelectorAll('.segment-btn');
const loadingBar = document.getElementById('loadingBar');

// Wide Modal (Create / Edit)
const modalBackdrop = document.getElementById('modalBackdrop');
const expedienteModal = document.getElementById('expedienteModal');
const expedienteForm = document.getElementById('expedienteForm');
const modalTitle = document.getElementById('modalTitle');
const modalSubtitle = document.getElementById('modalSubtitle');
const modalSpecialtyBadge = document.getElementById('modalSpecialtyBadge');
const btnSubmitModal = document.getElementById('btnSubmitModal');

const fieldId = document.getElementById('field_id');
const fieldExpediente = document.getElementById('field_expediente');
const fieldEspecialidad = document.getElementById('field_especialidad');
const fieldMateria = document.getElementById('field_materia');
const fieldJuzgado = document.getElementById('field_juzgado_sala');
const fieldEspecialista = document.getElementById('field_especialista_legal');
const fieldGrupo = document.getElementById('field_grupo');
const fieldDemandante = document.getElementById('field_demandante');
const fieldDemandado = document.getElementById('field_demandado');
const patrocinadoSegmented = document.getElementById('patrocinadoSegmented');
const fieldTelefono = document.getElementById('field_telefono_demandante');
const fieldUltimaRes = document.getElementById('field_ultima_resolucion');
const fieldFechaUltima = document.getElementById('field_fecha_ultima');
const fieldFechaRevision = document.getElementById('field_fecha_revision');
const fieldNotas = document.getElementById('field_notas');
const fieldRevisado = document.getElementById('field_revisado');
const fieldPendiente = document.getElementById('field_pendiente');
const fieldArchivado = document.getElementById('field_archivado');

const modalCopyPhone = document.getElementById('modalCopyPhone');
const modalWhatsapp = document.getElementById('modalWhatsapp');

// Delete Controls
const modalDeleteZone = document.getElementById('modalDeleteZone');
const btnAskDelete = document.getElementById('btnAskDelete');
const deleteConfirm = document.getElementById('deleteConfirm');
const btnCancelDelete = document.getElementById('btnCancelDelete');
const btnConfirmDelete = document.getElementById('btnConfirmDelete');

// Import Excel Modal Controls
const importBackdrop = document.getElementById('importBackdrop');
const importModal = document.getElementById('importModal');
const dropZone = document.getElementById('dropZone');
const excelFileInput = document.getElementById('excelFileInput');
const importSummary = document.getElementById('importSummary');
const importFileName = document.getElementById('importFileName');
const importFileCount = document.getElementById('importFileCount');
const importSheetGroup = document.getElementById('importSheetGroup');
const importSheetSelect = document.getElementById('importSheetSelect');
const btnConfirmImport = document.getElementById('btnConfirmImport');
const btnToggleSort = document.getElementById('btnToggleSort');
const sortToggleLabel = document.getElementById('sortToggleLabel');
const btnDuplicatesPill = document.getElementById('btnDuplicatesPill');
const duplicatesPillLabel = document.getElementById('duplicatesPillLabel');
const expDupWarnings = document.getElementById('expDupWarnings');
const importDupBanner = document.getElementById('importDupBanner');

// Duplicates Scanner Modal Controls
const duplicatesBackdrop = document.getElementById('duplicatesBackdrop');
const duplicatesModal = document.getElementById('duplicatesModal');
const duplicatesListContainer = document.getElementById('duplicatesListContainer');
const btnCleanAllDuplicates = document.getElementById('btnCleanAllDuplicates');

// Actuaciones (Resoluciones & Escritos) Modal Controls
const actuacionesBackdrop = document.getElementById('actuacionesBackdrop');
const actuacionesModal = document.getElementById('actuacionesModal');
const actuacionesModalSubtitle = document.getElementById('actuacionesModalSubtitle');
const actuacionesTabBar = document.getElementById('actuacionesTabBar');
const actuacionForm = document.getElementById('actuacionForm');
const actTituloInput = document.getElementById('act_titulo');
const actFechaInput = document.getElementById('act_fecha');
const actSumillaInput = document.getElementById('act_sumilla');
const btnActFechaHoy = document.getElementById('btnActFechaHoy');
const btnCancelActEdit = document.getElementById('btnCancelActEdit');
const btnSubmitActuacion = document.getElementById('btnSubmitActuacion');
const actuacionesList = document.getElementById('actuacionesList');
const btnOpenDriveConfig = document.getElementById('btnOpenDriveConfig');
const driveStatusDot = document.getElementById('driveStatusDot');
const actFileInput = document.getElementById('actFileInput');
const btnChooseActFile = document.getElementById('btnChooseActFile');
const btnChooseActFileText = document.getElementById('btnChooseActFileText');
const actFileChip = document.getElementById('actFileChip');
const actFileName = document.getElementById('actFileName');
const actFileSize = document.getElementById('actFileSize');
const btnRemoveActFile = document.getElementById('btnRemoveActFile');
const actDriveHint = document.getElementById('actDriveHint');
const btnDriveHintConfig = document.getElementById('btnDriveHintConfig');

// Document Viewer Modal Controls
const docViewerBackdrop = document.getElementById('docViewerBackdrop');
const docViewerModal = document.getElementById('docViewerModal');
const docViewerTitle = document.getElementById('docViewerTitle');
const docViewerSubtitle = document.getElementById('docViewerSubtitle');
const docViewerLoading = document.getElementById('docViewerLoading');
const docViewerFrame = document.getElementById('docViewerFrame');
const btnDocDownload = document.getElementById('btnDocDownload');
const btnDocOpenTab = document.getElementById('btnDocOpenTab');

// Drive Config Modal Controls
const driveConfigBackdrop = document.getElementById('driveConfigBackdrop');
const driveConfigModal = document.getElementById('driveConfigModal');
const driveConfigForm = document.getElementById('driveConfigForm');
const driveScriptUrlInput = document.getElementById('drive_script_url');
const driveScriptSecretInput = document.getElementById('drive_script_secret');
const driveConfigStatusBanner = document.getElementById('driveConfigStatusBanner');
const driveConfigStatusText = document.getElementById('driveConfigStatusText');
const btnTestDriveConfig = document.getElementById('btnTestDriveConfig');

const actuacionesState = {
  expedienteId: null,
  tab: 'resoluciones',
  editingEntryId: null,
  pendingFile: null,
  existingArchivo: null,
  originalArchivoId: ''
};

// Backup & Restore Controls
const btnDownloadBackup = document.getElementById('btnDownloadBackup');
const btnOpenRestoreBackup = document.getElementById('btnOpenRestoreBackup');
const restoreBackupBackdrop = document.getElementById('restoreBackupBackdrop');
const restoreBackupModal = document.getElementById('restoreBackupModal');
const restoreBackupForm = document.getElementById('restoreBackupForm');
const restoreBackupFile = document.getElementById('restore_backup_file');
const restoreFileSummary = document.getElementById('restoreFileSummary');
const restoreBackupPin = document.getElementById('restore_backup_pin');
const restoreBackupError = document.getElementById('restoreBackupError');
const btnConfirmRestoreBackup = document.getElementById('btnConfirmRestoreBackup');
let pendingRestorePayload = null;

// Clear List Modal Controls
const clearBackdrop = document.getElementById('clearBackdrop');
const clearListModal = document.getElementById('clearListModal');
const clearModalText = document.getElementById('clearModalText');

// Delete Persona Modal Controls
const deletePersonaBackdrop = document.getElementById('deletePersonaBackdrop');
const deletePersonaModal = document.getElementById('deletePersonaModal');
const deletePersonaTitle = document.getElementById('deletePersonaTitle');
const deletePersonaWarning = document.getElementById('deletePersonaWarning');
const deletePersonaForm = document.getElementById('deletePersonaForm');
const deletePersonaPin = document.getElementById('delete_persona_pin');
const deletePersonaError = document.getElementById('deletePersonaError');
const btnConfirmDeletePersona = document.getElementById('btnConfirmDeletePersona');

// Add Grupo Modal Controls
const grupoBackdrop = document.getElementById('grupoBackdrop');
const addGrupoModal = document.getElementById('addGrupoModal');
const addGrupoForm = document.getElementById('addGrupoForm');
const grupoNombreInput = document.getElementById('grupo_nombre');

// Editor Mode & PIN Modal Controls
const btnModeRead = document.getElementById('btnModeRead');
const btnModeEdit = document.getElementById('btnModeEdit');
const btnCancelModal = document.getElementById('btnCancelModal');
const btnFechaHoy = document.getElementById('btnFechaHoy');
const editorPinBackdrop = document.getElementById('editorPinBackdrop');
const editorPinModal = document.getElementById('editorPinModal');
const editorPinTitle = document.getElementById('editorPinTitle');
const editorPinSubtitle = document.getElementById('editorPinSubtitle');
const editorPinForm = document.getElementById('editorPinForm');
const editorPinInput = document.getElementById('editor_pin_input');
const editorPinError = document.getElementById('editorPinError');

// Admin Panel Controls
const adminPanelBackdrop = document.getElementById('adminPanelBackdrop');
const adminPanelModal = document.getElementById('adminPanelModal');
const adminPanelSubtitle = document.getElementById('adminPanelSubtitle');
const adminPinForm = document.getElementById('adminPinForm');
const adminPinInput = document.getElementById('admin_pin_input');
const adminPinError = document.getElementById('adminPinError');
const adminControlsBody = document.getElementById('adminControlsBody');
const adminToggleSort = document.getElementById('adminToggleSort');
const adminToggleDrive = document.getElementById('adminToggleDrive');
const adminToggleEstado = document.getElementById('adminToggleEstado');

function loadAdminSettings() {
  try {
    const raw = localStorage.getItem(ADMIN_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_ADMIN_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      showSortToggle: Boolean(parsed?.showSortToggle),
      showDriveConfig: Boolean(parsed?.showDriveConfig),
      showEstadoCol: Boolean(parsed?.showEstadoCol)
    };
  } catch {
    return { ...DEFAULT_ADMIN_SETTINGS };
  }
}

function saveAdminSettings(settings) {
  try {
    localStorage.setItem(ADMIN_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignorar si localStorage no está disponible
  }
}

function applyAdminSettings(settings = loadAdminSettings()) {
  document.body.classList.toggle('hide-sort-toggle', !settings.showSortToggle);
  document.body.classList.toggle('hide-drive-config', !settings.showDriveConfig);
  document.body.classList.toggle('hide-estado-col', !settings.showEstadoCol);
  if (!settings.showEstadoCol && state.filter !== 'todos') {
    state.filter = 'todos';
    segmentButtons.forEach((b) => {
      const isTodos = b.dataset.filter === 'todos';
      b.classList.toggle('active', isTodos);
      b.setAttribute('aria-selected', isTodos ? 'true' : 'false');
    });
  }
  if (adminToggleSort) adminToggleSort.checked = Boolean(settings.showSortToggle);
  if (adminToggleDrive) adminToggleDrive.checked = Boolean(settings.showDriveConfig);
  if (adminToggleEstado) adminToggleEstado.checked = Boolean(settings.showEstadoCol);
}

function showAdminControlsView() {
  const settings = loadAdminSettings();
  applyAdminSettings(settings);
  adminPinForm?.classList.add('hidden');
  adminControlsBody?.classList.remove('hidden');
  if (adminPanelSubtitle) {
    adminPanelSubtitle.textContent = 'Activa o desactiva funciones visibles en la interfaz';
  }
}

function openAdminPanelModal() {
  if (!adminPanelModal || !adminPanelBackdrop) return;
  adminPinForm?.reset();
  adminPinError?.classList.add('hidden');
  adminPinInput?.classList.remove('is-shaking');

  if (adminUnlockedInSession) {
    showAdminControlsView();
  } else {
    adminControlsBody?.classList.add('hidden');
    adminPinForm?.classList.remove('hidden');
    if (adminPanelSubtitle) {
      adminPanelSubtitle.textContent = 'Ingresa el PIN para administrar opciones visibles';
    }
  }

  adminPanelBackdrop.classList.remove('hidden');
  adminPanelModal.classList.remove('hidden');
  pushModalHistory('adminPanel');
  if (!adminUnlockedInSession) {
    setTimeout(() => adminPinInput?.focus(), 20);
  }
}

function closeAdminPanelModal(silent = false) {
  adminPanelBackdrop?.classList.add('hidden');
  adminPanelModal?.classList.add('hidden');
  if (!silent) popModalHistory('adminPanel');
}

function getEditorPinForPersona(persona) {
  const keys = [
    String(persona?.id || '').trim().toLowerCase(),
    String(persona?.nombre || '').trim().toLowerCase()
  ].filter(Boolean);
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(EDITOR_PINS_BY_PERSONA, key)) {
      return EDITOR_PINS_BY_PERSONA[key];
    }
  }
  return DEFAULT_EDITOR_PIN;
}

function isEditorUnlockedInSession(personaId) {
  if (!personaId) return false;
  try {
    return sessionStorage.getItem(EDITOR_SESSION_KEY) === String(personaId).toLowerCase();
  } catch {
    return false;
  }
}

function setEditorUnlockedInSession(personaId) {
  try {
    if (personaId) {
      sessionStorage.setItem(EDITOR_SESSION_KEY, String(personaId).toLowerCase());
    }
  } catch {
    // Ignorar si sessionStorage no está disponible
  }
}

function clearEditorUnlockedSession() {
  try {
    sessionStorage.removeItem(EDITOR_SESSION_KEY);
  } catch {
    // Ignorar
  }
}

function applyModeUiState() {
  const isReadOnly = !state.editorMode;
  appShell.classList.toggle('is-read-mode', isReadOnly);
  btnModeRead.classList.toggle('active', isReadOnly);
  btnModeRead.setAttribute('aria-selected', String(isReadOnly));
  btnModeEdit.classList.toggle('active', !isReadOnly);
  btnModeEdit.setAttribute('aria-selected', String(!isReadOnly));
}

const STATUS_CLASSES = ['is-synced', 'is-syncing', 'is-pending', 'is-error'];

function applyStatusClasses(el, mode) {
  if (!el) return;
  el.classList.remove(...STATUS_CLASSES);
  el.classList.add(`is-${mode}`);
}

function updateSyncUi(syncState) {
  const isSyncing = syncState.mode === 'syncing';

  [
    { el: syncStatus, spinner: syncSpinner, text: syncStatusText },
    { el: welcomeSyncStatus, spinner: welcomeSyncSpinner, text: welcomeSyncText },
    { el: sidebarSyncStatus, spinner: sidebarSyncSpinner, text: sidebarSyncText }
  ].forEach(({ el, spinner, text }) => {
    if (!el) return;
    applyStatusClasses(el, syncState.mode);
    const dot = el.querySelector('.sync-dot');
    if (dot) dot.classList.toggle('hidden', isSyncing);
    if (spinner) spinner.classList.toggle('hidden', !isSyncing);
    if (text) text.textContent = syncState.message;
  });

  if (sidebarSyncMeta) {
    sidebarSyncMeta.textContent =
      syncState.mode === 'syncing'
        ? 'Actualizando...'
        : syncState.mode === 'pending'
          ? 'Cambios locales'
          : syncState.mode === 'error'
            ? 'Sin conexión'
            : 'Sincronizado';
  }
}

function getPersonaExpedientes() {
  return state.expedientes.filter((item) => item.encargado === state.activePersonaId);
}

function getSpecialtyExpedientes() {
  const personaItems = getPersonaExpedientes();
  if (!state.activeGrupo && state.especialidad === 'Archivados') {
    return personaItems.filter((item) => item.archivado);
  }
  const activeItems = personaItems.filter((item) => !item.archivado);
  if (state.activeGrupo) {
    return activeItems.filter((item) => matchesGrupoSection(item, state.activeGrupo));
  }
  if (state.especialidad === 'Todas') return activeItems;
  return activeItems.filter((item) => item.especialidad === state.especialidad);
}

function getFilteredExpedientes() {
  const scoped = getSpecialtyExpedientes();
  const isArchiveView = state.especialidad === 'Archivados';
  const query = state.search.trim().toLowerCase();

  const filtered = scoped.filter((item) => {
    if (!isArchiveView) {
      if (state.filter === 'pendientes' && !item.pendiente) return false;
      if (state.filter === 'revisados' && !item.revisado) return false;
      if (state.filter === 'sin_revisar' && item.revisado) return false;
    }

    if (!query) return true;

    const searchable = [
      item.expediente,
      item.especialidad,
      item.grupo,
      item.demandante,
      item.demandado,
      item.materia,
      item.juzgado_sala
    ]
      .join(' ')
      .toLowerCase();

    return searchable.includes(query);
  });

  if (state.sortMode === 'completeness') {
    return [...filtered].sort((a, b) => getCompletenessScore(b) - getCompletenessScore(a));
  }
  return filtered;
}

// ==========================================================================
// Asistente Jurídico IA Flotante (solo en sesión de perfil activo)
// ==========================================================================

const AI_QUICK_PROMPTS = [
  'Resume mis pendientes',
  'Priorizar expedientes',
  'Borrador de impulso procesal'
];

const aiFab = document.getElementById('aiFab');
const aiFabIconOpen = document.getElementById('aiFabIconOpen');
const aiFabIconClose = document.getElementById('aiFabIconClose');
const aiPanel = document.getElementById('aiPanel');
const btnAiClose = document.getElementById('btnAiClose');
const btnAiClear = document.getElementById('btnAiClear');
const btnAiAttach = document.getElementById('btnAiAttach');
const aiContextDropdown = document.getElementById('aiContextDropdown');
const aiContextTrigger = document.getElementById('aiContextTrigger');
const aiContextListbox = document.getElementById('aiContextListbox');
const aiContextLabel = document.getElementById('aiContextLabel');
const aiContextChevron = document.getElementById('aiContextChevron');
const aiMessages = document.getElementById('aiMessages');
const aiChatForm = document.getElementById('aiChatForm');
const aiInput = document.getElementById('aiInput');
const btnAiSend = document.getElementById('btnAiSend');

const aiState = {
  open: false,
  loading: false,
  contextOpen: false,
  focusedExpedienteId: '',
  messages: []
};

function getAiStorageKey(personaId) {
  return `expedientes_ai_chat_v1_${String(personaId || '').trim().toLowerCase()}`;
}

function loadAiHistory(personaId) {
  aiState.messages = [];
  aiState.focusedExpedienteId = '';
  if (!personaId) return;
  try {
    const raw = sessionStorage.getItem(getAiStorageKey(personaId));
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      aiState.messages = parsed.slice(-20);
    }
  } catch {
    aiState.messages = [];
  }
}

function saveAiHistory(personaId) {
  if (!personaId) return;
  try {
    sessionStorage.setItem(
      getAiStorageKey(personaId),
      JSON.stringify(aiState.messages.slice(-20))
    );
  } catch {
    // Ignorar límite de sessionStorage
  }
}

function stripActuacionesMarker(text) {
  return String(text || '').replace(/<!--ACTUACIONES:[\s\S]*?-->/g, '').trim();
}

function getActiveProfileExpedientes() {
  if (!state.activePersonaId) return [];
  return getPersonaExpedientes().filter((item) => !item.archivado && !item.deleted);
}

function setAiContextOpen(open) {
  aiState.contextOpen = Boolean(open);
  if (aiContextTrigger) aiContextTrigger.setAttribute('aria-expanded', String(aiState.contextOpen));
  if (aiContextListbox) aiContextListbox.classList.toggle('hidden', !aiState.contextOpen);
  if (aiContextChevron) aiContextChevron.style.transform = aiState.contextOpen ? 'rotate(180deg)' : 'rotate(0deg)';
}

function refreshAiContextOptions() {
  if (!aiContextListbox || !aiContextLabel) return;
  const activeItems = getActiveProfileExpedientes();
  const prevId = aiState.focusedExpedienteId;
  const matched = prevId ? activeItems.find((item) => item.id === prevId) : null;
  aiState.focusedExpedienteId = matched ? matched.id : '';
  aiContextLabel.textContent = matched ? (matched.expediente || 'Sin número') : 'Todos los expedientes';

  const allSelected = !aiState.focusedExpedienteId;
  const options = [
    `<li role="option" data-value="" data-label="Todos los expedientes" aria-selected="${allSelected}" class="ai-context-option">
      <div class="ai-context-option-left">
        <span class="material-symbols-outlined" aria-hidden="true">folder_copy</span>
        <span class="ai-context-option-text">Todos los expedientes</span>
      </div>
      <span class="ai-context-option-check material-symbols-outlined${allSelected ? '' : ' hidden'}" aria-hidden="true">check</span>
    </li>`,
    ...activeItems.map((item) => {
      const selected = aiState.focusedExpedienteId === item.id;
      const label = item.expediente || 'Sin número';
      const detail = item.demandante || item.materia || '';
      const fullLabel = detail ? `${label} — ${detail}` : label;
      return `<li role="option" data-value="${escapeHtml(item.id)}" data-label="${escapeHtml(label)}" aria-selected="${selected}" class="ai-context-option">
        <div class="ai-context-option-left">
          <span class="material-symbols-outlined" aria-hidden="true">gavel</span>
          <span class="ai-context-option-text" title="${escapeHtml(fullLabel)}">${escapeHtml(fullLabel)}</span>
        </div>
        <span class="ai-context-option-check material-symbols-outlined${selected ? '' : ' hidden'}" aria-hidden="true">check</span>
      </li>`;
    })
  ];

  aiContextListbox.innerHTML = options.join('');
}

function serializeExpedienteSummary(item) {
  const resList = getEffectiveResoluciones(item);
  const escList = Array.isArray(item.escritos) ? item.escritos : [];
  return {
    expediente: item.expediente || '',
    especialidad: item.especialidad || '',
    materia: item.materia || '',
    demandante: item.demandante || '',
    demandado: item.demandado || '',
    juzgado_sala: item.juzgado_sala || '',
    especialista_legal: item.especialista_legal || '',
    ultima_resolucion: item.ultima_resolucion || '',
    fecha_ultima: item.fecha_ultima || '',
    revisado: Boolean(item.revisado),
    pendiente: Boolean(item.pendiente),
    grupo: item.grupo || '',
    notas: stripActuacionesMarker(item.notas),
    resoluciones_count: resList.length,
    ultimas_resoluciones: resList.slice(0, 3).map((r) => `${r.titulo}${r.fecha ? ` (${r.fecha})` : ''}`),
    escritos_count: escList.length,
    ultimos_escritos: escList.slice(0, 3).map((w) => `${w.titulo}${w.fecha ? ` (${w.fecha})` : ''}`)
  };
}

function formatCompactExpedienteLine(item, idx) {
  const resList = getEffectiveResoluciones(item);
  const escList = Array.isArray(item.escritos) ? item.escritos : [];
  const cleanNotas = stripActuacionesMarker(item.notas).replace(/\s+/g, ' ').slice(0, 120);
  const parts = [`#${idx + 1}`];
  parts.push(item.expediente || 'Sin número');
  if (item.especialidad) parts.push(item.especialidad);
  if (item.materia) parts.push(item.materia);
  if (item.demandante) parts.push(`DTE:${item.demandante}`);
  if (item.demandado) parts.push(`DDO:${item.demandado}`);
  if (item.juzgado_sala) parts.push(`Juz:${item.juzgado_sala}`);
  if (item.especialista_legal) parts.push(`EspLegal:${item.especialista_legal}`);
  if (item.ultima_resolucion) {
    parts.push(`UltRes:${item.ultima_resolucion}${item.fecha_ultima ? ` (${item.fecha_ultima})` : ''}`);
  } else if (item.fecha_ultima) {
    parts.push(`FechaUlt:${item.fecha_ultima}`);
  }
  parts.push(`Rev:${item.revisado ? 'Sí' : 'No'}`);
  parts.push(`Pend:${item.pendiente ? 'Sí' : 'No'}`);
  if (item.grupo) parts.push(`Grp:${item.grupo}`);
  if (resList.length) {
    const latestRes = resList[0]?.titulo ? ` (${resList[0].titulo})` : '';
    parts.push(`Res:${resList.length}${latestRes}`);
  }
  if (escList.length) {
    const latestEsc = escList[0]?.titulo ? ` (${escList[0].titulo})` : '';
    parts.push(`Esc:${escList.length}${latestEsc}`);
  }
  if (cleanNotas) parts.push(`Notas:${cleanNotas}`);
  return parts.join(' | ');
}

function buildAiContextPayload() {
  const MAX_AI_CHARS = 32000;
  const activeItems = getActiveProfileExpedientes();
  const focusedId = aiState.focusedExpedienteId;

  if (focusedId) {
    const target = activeItems.find((item) => item.id === focusedId);
    if (target) {
      const fullPayload = {
        ...serializeExpedienteSummary(target),
        telefono_demandante: target.telefono_demandante || '',
        patrocinado: target.patrocinado || '',
        fecha_revision: target.fecha_revision || '',
        resoluciones_detalle: getEffectiveResoluciones(target),
        escritos_detalle: Array.isArray(target.escritos) ? target.escritos : []
      };
      return JSON.stringify(fullPayload).slice(0, MAX_AI_CHARS);
    }
  }

  const espCounts = {};
  let pendientesCount = 0;
  let revisadosCount = 0;
  let incompletosCount = 0;

  activeItems.forEach((item) => {
    const esp = item.especialidad || 'Otros';
    espCounts[esp] = (espCounts[esp] || 0) + 1;
    if (item.pendiente) pendientesCount += 1;
    if (item.revisado) revisadosCount += 1;
    if (getCompletenessScore(item) < 100) incompletosCount += 1;
  });

  const sinRevisarCount = activeItems.length - revisadosCount;
  const visibleGrupos = getGruposForPersona(state.grupos, state.activePersonaId);
  const sectionCounts = {};
  visibleGrupos.forEach((grupo) => {
    sectionCounts[grupo] = activeItems.filter((item) => matchesGrupoSection(item, grupo)).length;
  });

  const summaryLines = [
    `RESUMEN EXACTO (${activeItems.length} expedientes activos):`,
    `- Por especialidad: ${Object.entries(espCounts).map(([k, v]) => `${k}: ${v}`).join(', ') || 'ninguno'}`,
    `- Estado: Pendientes: ${pendientesCount}, Revisados: ${revisadosCount}, Sin revisar: ${sinRevisarCount}, Incompletos: ${incompletosCount}`,
    visibleGrupos.length
      ? `- Por sección: ${Object.entries(sectionCounts).map(([k, v]) => `${k}: ${v}`).join(', ')}`
      : null,
    '',
    'LISTADO DE EXPEDIENTES:'
  ].filter((line) => line !== null);

  let result = summaryLines.join('\n');
  let omitted = 0;
  const reserveFooter = 110;

  for (let i = 0; i < activeItems.length; i += 1) {
    const line = formatCompactExpedienteLine(activeItems[i], i);
    if (result.length + 1 + line.length + reserveFooter > MAX_AI_CHARS) {
      omitted = activeItems.length - i;
      break;
    }
    result += `\n${line}`;
  }

  if (omitted > 0) {
    result += `\n[Nota: se omitieron ${omitted} registros por límite de tamaño; el resumen superior refleja el total exacto.]`;
  }

  return result;
}

function formatAiMessageHtml(rawText) {
  const escaped = escapeHtml(String(rawText || ''));
  const lines = escaped.split(/\r?\n/);
  const blocks = [];
  let listItems = [];

  const flushList = () => {
    if (listItems.length) {
      blocks.push(`<ul>${listItems.join('')}</ul>`);
      listItems = [];
    }
  };

  for (const line of lines) {
    const withBold = line.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    const bulletMatch = withBold.match(/^\s*[-*•]\s+(.*)$/);
    if (bulletMatch) {
      listItems.push(`<li>${bulletMatch[1]}</li>`);
    } else {
      flushList();
      if (withBold.trim()) {
        blocks.push(`<p>${withBold}</p>`);
      }
    }
  }
  flushList();

  return blocks.join('') || `<p>${escaped}</p>`;
}

function syncAiSendDisabled() {
  if (!btnAiSend || !aiInput) return;
  const hasText = Boolean(aiInput.value.trim());
  btnAiSend.disabled = aiState.loading || !hasText;
}

function renderAiMessages() {
  if (!aiMessages) return;

  if (!aiState.messages.length && !aiState.loading) {
    aiMessages.innerHTML = `
      <div class="ai-empty-state">
        <div class="ai-hero-greeting">
          <svg width="36" height="36" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="gemini-grad-hero" x1="2" y1="2" x2="26" y2="26" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#EA4335"></stop>
                <stop offset="32%" stop-color="#FBBC04"></stop>
                <stop offset="65%" stop-color="#34A853"></stop>
                <stop offset="100%" stop-color="#4285F4"></stop>
              </linearGradient>
              <radialGradient id="gemini-blue-hero" cx="80%" cy="25%" r="65%">
                <stop offset="0%" stop-color="#4285F4"></stop>
                <stop offset="100%" stop-color="#4285F4" stop-opacity="0"></stop>
              </radialGradient>
            </defs>
            <path d="M14 0C14 7.732 7.732 14 0 14C7.732 14 14 20.268 14 28C14 20.268 20.268 14 28 14C20.268 14 14 7.732 14 0Z" fill="url(#gemini-grad-hero)"></path>
            <path d="M14 0C14 7.732 7.732 14 0 14C7.732 14 14 20.268 14 28C14 20.268 20.268 14 28 14C20.268 14 14 7.732 14 0Z" fill="url(#gemini-blue-hero)"></path>
          </svg>
          <h3>¿En qué te ayudo hoy?</h3>
        </div>
        <div class="ai-quick-list">
          ${AI_QUICK_PROMPTS.map(
            (prompt) =>
              `<button type="button" class="ai-quick-btn" data-ai-quick="${escapeHtml(prompt)}">${escapeHtml(prompt)}</button>`
          ).join('')}
        </div>
      </div>
    `;
    syncAiSendDisabled();
    return;
  }

  const msgsHtml = aiState.messages
    .map((msg, idx) => {
      if (msg.role === 'user') {
        return `
          <div class="ai-msg ai-msg-user">
            <div class="ai-msg-bubble">${escapeHtml(msg.text)}</div>
          </div>
        `;
      }
      if (msg.role === 'error') {
        return `
          <div class="ai-msg ai-msg-error">
            <div class="ai-msg-bubble">${escapeHtml(msg.text)}</div>
          </div>
        `;
      }

      const targetExpId = aiState.focusedExpedienteId || msg.focusedExpedienteId || '';
      const targetExists =
        targetExpId && getActiveProfileExpedientes().some((item) => item.id === targetExpId);
      const canSaveEscrito = state.editorMode && targetExists;

      return `
        <div class="ai-msg ai-msg-model">
          <div class="ai-msg-bubble">${formatAiMessageHtml(msg.text)}</div>
          <div class="ai-msg-actions">
            <button type="button" class="ai-action-btn" data-ai-copy="${idx}">
              <span class="material-symbols-outlined" aria-hidden="true">content_copy</span>
              <span>Copiar</span>
            </button>
            ${
              canSaveEscrito
                ? `<button type="button" class="ai-action-btn" data-ai-save-escrito="${idx}" data-ai-exp-id="${escapeHtml(targetExpId)}">
                     <span class="material-symbols-outlined" aria-hidden="true">post_add</span>
                     <span>Guardar en Escritos</span>
                   </button>`
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');

  const typingHtml = aiState.loading
    ? `<div class="ai-typing"><span>Analizando</span><span class="ai-typing-dots"><span></span><span></span><span></span></span></div>`
    : '';

  aiMessages.innerHTML = msgsHtml + typingHtml;
  aiMessages.scrollTop = aiMessages.scrollHeight;
  syncAiSendDisabled();
}

function openAiPanel() {
  if (!aiPanel || !state.activePersonaId) return;
  aiState.open = true;
  refreshAiContextOptions();
  renderAiMessages();
  aiPanel.classList.remove('hidden');
  if (aiFab) aiFab.setAttribute('aria-expanded', 'true');
  if (aiFabIconOpen) aiFabIconOpen.classList.add('hidden');
  if (aiFabIconClose) aiFabIconClose.classList.remove('hidden');
  setTimeout(() => {
    if (aiInput) aiInput.focus();
  }, 20);
}

function closeAiPanel() {
  if (!aiPanel) return;
  setAiContextOpen(false);
  aiState.open = false;
  aiPanel.classList.add('hidden');
  if (aiFab) aiFab.setAttribute('aria-expanded', 'false');
  if (aiFabIconOpen) aiFabIconOpen.classList.remove('hidden');
  if (aiFabIconClose) aiFabIconClose.classList.add('hidden');
}

function detectAiPromptMode(text) {
  return /\b(whatsapp|mensaje corto|mensaje breve|extrae.*sinoe|sinoe)\b/i.test(text)
    ? 'lite'
    : 'default';
}

async function submitAiPrompt(rawText) {
  const promptText = String(rawText || '').trim();
  if (!promptText || aiState.loading || !state.activePersonaId) return;

  const focusedId = aiState.focusedExpedienteId;
  aiState.messages.push({ role: 'user', text: promptText });
  saveAiHistory(state.activePersonaId);

  if (aiInput) {
    aiInput.value = '';
    aiInput.style.height = 'auto';
  }

  aiState.loading = true;
  renderAiMessages();

  const conversationForApi = aiState.messages
    .filter((m) => m.role === 'user' || m.role === 'model')
    .slice(-10)
    .map((m) => ({ role: m.role, text: m.text }));

  try {
    const context = buildAiContextPayload();
    const mode = detectAiPromptMode(promptText);
    const res = await sendAiChat({ messages: conversationForApi, context, mode });
    aiState.messages.push({
      role: 'model',
      text: res.reply,
      focusedExpedienteId: focusedId
    });
    saveAiHistory(state.activePersonaId);
  } catch (err) {
    aiState.messages.push({
      role: 'error',
      text: err instanceof Error ? err.message : 'No se pudo obtener respuesta de la IA.'
    });
    saveAiHistory(state.activePersonaId);
  } finally {
    aiState.loading = false;
    renderAiMessages();
  }
}

async function saveAiDraftToEscritos(msgIndex, expedienteId) {
  if (!state.editorMode) {
    showToast('Activa el Modo Editor para guardar en Escritos.', 'error');
    return;
  }
  const msg = aiState.messages[msgIndex];
  if (!msg || msg.role !== 'model') return;

  const idx = state.expedientes.findIndex((item) => item.id === expedienteId && !item.deleted);
  if (idx === -1) {
    showToast('No se encontró el expediente seleccionado.', 'error');
    return;
  }

  const target = state.expedientes[idx];
  const today = getTodayFormatted();
  const currentEscritos = Array.isArray(target.escritos) ? [...target.escritos] : [];
  currentEscritos.unshift({
    id: generateId(),
    titulo: `Borrador IA — ${today}`,
    fecha: today,
    sumilla: msg.text
  });

  const updated = {
    ...target,
    escritos: currentEscritos
  };

  state.expedientes[idx] = updated;
  refreshWorkspace();

  try {
    const res = await updateExpediente(updated.id, updated);
    state.expedientes = getCachedExpedientes();
    refreshWorkspace();
    applySyncFeedback(res, 'Borrador guardado en Escritos');
  } catch (err) {
    showToast(err instanceof Error ? err.message : 'No se pudo guardar el borrador.', 'error');
  }
}

function refreshWorkspace() {
  if (!state.activePersonaId) return;
  const persona = state.personas.find((p) => p.id === state.activePersonaId);
  const personaItems = getPersonaExpedientes();
  const activePersonaItems = personaItems.filter((item) => !item.archivado);
  const specialtyItems = getSpecialtyExpedientes();
  const isArchiveView = !state.activeGrupo && state.especialidad === 'Archivados';

  workspaceTitle.textContent = state.activeGrupo
    ? state.activeGrupo
    : state.especialidad === 'Todas'
      ? 'Todas las especialidades'
      : state.especialidad;
  workspaceSubtitle.textContent = persona
    ? isArchiveView
      ? `Expedientes archivados de ${persona.nombre}`
      : `Gestionando procesos de ${persona.nombre}`
    : '';

  const activeCount = personaItems.filter((item) => !item.archivado).length;
  if (activePersonaCount) activePersonaCount.textContent = String(activeCount);

  applyModeUiState();
  const visibleGrupos = getGruposForPersona(state.grupos, state.activePersonaId);
  if (
    state.activeGrupo &&
    !visibleGrupos.some((g) => g.toLowerCase() === state.activeGrupo.toLowerCase())
  ) {
    state.activeGrupo = null;
  }
  renderSidebar(personaItems, state.especialidad, {
    grupos: visibleGrupos,
    activeGrupo: state.activeGrupo
  });
  renderKpis(isArchiveView ? activePersonaItems : specialtyItems);
  renderExpedientes(getFilteredExpedientes(), {
    hasAnyInPersona: activePersonaItems.length > 0,
    isArchiveView,
    isReadOnly: !state.editorMode
  });

  const { groups: dupGroups, extraCount: dupExtraCount } = findDuplicateGroups(personaItems);
  if (btnDuplicatesPill && duplicatesPillLabel) {
    btnDuplicatesPill.classList.toggle('hidden', dupExtraCount === 0);
    if (dupExtraCount > 0) {
      duplicatesPillLabel.textContent =
        dupExtraCount === 1 ? '⚠️ 1 duplicado' : `⚠️ ${dupExtraCount} duplicados`;
    }
  }
  if (duplicatesModal && !duplicatesModal.classList.contains('hidden')) {
    renderDuplicatesModal(dupGroups, { isReadOnly: !state.editorMode });
  }
  if (actuacionesModal && !actuacionesModal.classList.contains('hidden')) {
    renderActuacionesModal();
  }
  refreshAiContextOptions();
  if (aiState.open) {
    renderAiMessages();
  }
}

function buildProfileHash(persona) {
  return `#/perfil/${encodeURIComponent(persona.nombre.trim())}`;
}

function pushModalHistory(modalName) {
  const currentState = window.history.state || {
    view: state.activePersonaId ? 'workspace' : 'welcome',
    personaId: state.activePersonaId
  };
  if (currentState.modal === modalName) return;
  window.history.pushState(
    { ...currentState, modal: modalName },
    '',
    window.location.hash || '#/'
  );
}

function popModalHistory(modalName) {
  if (window.history.state?.modal === modalName) {
    window.history.back();
  }
}

function isAnyModalOpen() {
  return [
    expedienteModal,
    addPersonaModal,
    importModal,
    clearListModal,
    deletePersonaModal,
    addGrupoModal,
    editorPinModal,
    avatarModal,
    duplicatesModal,
    restoreBackupModal,
    actuacionesModal,
    adminPanelModal
  ].some((modal) => modal && !modal.classList.contains('hidden'));
}

function renderPersonaDropdownList() {
  if (!personaDropdownList) return;
  personaDropdownList.innerHTML = '';
  const others = state.personas.filter((p) => p.id !== state.activePersonaId);
  others.forEach((persona, idx) => {
    const count = state.expedientes.filter((e) => e.encargado === persona.id && !e.archivado).length;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `owner-option${count === 0 ? ' zero' : ''}`;
    btn.style.transitionDelay = `${(others.length - 1 - idx) * 22}ms`;
    btn.dataset.switchPersonaId = persona.id;

    const avEl = document.createElement('span');
    avEl.className = 'option-av';
    applyAvatarToElement(avEl, persona);

    const nameEl = document.createElement('span');
    nameEl.textContent = persona.nombre;

    const countEl = document.createElement('span');
    countEl.className = 'option-count';
    countEl.textContent = String(count);

    btn.append(avEl, nameEl, countEl);
    personaDropdownList.appendChild(btn);
  });

  if (others.length > 0) {
    const divider = document.createElement('span');
    divider.className = 'tray-divider';
    personaDropdownList.appendChild(divider);
  }
}

function isPersonaDropdownOpen() {
  return Boolean(personaSwitcher && personaSwitcher.classList.contains('is-open'));
}

function openPersonaDropdown() {
  if (!personaDropdown || !personaSwitcher || !btnSwitchPersona || !personaDropdownList) return;
  renderPersonaDropdownList();
  personaDropdown.style.maxWidth = `${personaDropdownList.scrollWidth}px`;
  personaSwitcher.classList.add('is-open');
  btnSwitchPersona.setAttribute('aria-expanded', 'true');
  personaDropdown.setAttribute('aria-hidden', 'false');
}

function closePersonaDropdown() {
  if (!personaDropdown || !personaSwitcher || !btnSwitchPersona) return;
  personaDropdown.style.maxWidth = '0px';
  personaSwitcher.classList.remove('is-open');
  btnSwitchPersona.setAttribute('aria-expanded', 'false');
  personaDropdown.setAttribute('aria-hidden', 'true');
}

function togglePersonaDropdown() {
  if (isPersonaDropdownOpen()) {
    closePersonaDropdown();
  } else {
    openPersonaDropdown();
  }
}

function closeAllModalsSilently() {
  closePersonaDropdown();
  if (!expedienteModal.classList.contains('hidden')) closeExpedienteModal(true);
  if (!addPersonaModal.classList.contains('hidden')) closeAddPersonaModal(true);
  if (!importModal.classList.contains('hidden')) closeImportModal(true);
  if (!clearListModal.classList.contains('hidden')) closeClearModal(true);
  if (!deletePersonaModal.classList.contains('hidden')) closeDeletePersonaModal(true);
  if (!addGrupoModal.classList.contains('hidden')) closeAddGrupoModal(true);
  if (!editorPinModal.classList.contains('hidden')) closeEditorPinModal(true);
  if (avatarModal && !avatarModal.classList.contains('hidden')) closeAvatarModal(true);
  if (duplicatesModal && !duplicatesModal.classList.contains('hidden')) closeDuplicatesModal(true);
  if (restoreBackupModal && !restoreBackupModal.classList.contains('hidden')) closeRestoreBackupModal(true);
  if (docViewerModal && !docViewerModal.classList.contains('hidden')) closeDocViewerModal(true);
  if (driveConfigModal && !driveConfigModal.classList.contains('hidden')) closeDriveConfigModal(true);
  if (actuacionesModal && !actuacionesModal.classList.contains('hidden')) closeActuacionesModal(true);
  if (adminPanelModal && !adminPanelModal.classList.contains('hidden')) closeAdminPanelModal(true);
}

const avatarModal = document.getElementById('avatarModal');
const avatarBackdrop = document.getElementById('avatarBackdrop');
const avatarPreviewCircle = document.getElementById('avatarPreviewCircle');
const avatarPreviewName = document.getElementById('avatarPreviewName');
const avatarNameInput = document.getElementById('avatarNameInput');
const avatarModeSegmented = document.getElementById('avatarModeSegmented');
const avatarTabPhoto = document.getElementById('avatarTabPhoto');
const avatarTabMonogram = document.getElementById('avatarTabMonogram');
const avatarTabEmoji = document.getElementById('avatarTabEmoji');
const avatarFileInput = document.getElementById('avatarFileInput');
const avatarPastelPalette = document.getElementById('avatarPastelPalette');
const avatarMonogramInput = document.getElementById('avatarMonogramInput');
const avatarEmojiGrid = document.getElementById('avatarEmojiGrid');
const avatarCustomEmoji = document.getElementById('avatarCustomEmoji');
const btnToggleWelcomeEdit = document.getElementById('btnToggleWelcomeEdit');
const btnToggleWelcomeEditIcon = document.getElementById('btnToggleWelcomeEditIcon');
const btnToggleWelcomeEditText = document.getElementById('btnToggleWelcomeEditText');

let welcomeEditMode = false;

function setWelcomeEditMode(enabled) {
  welcomeEditMode = Boolean(enabled);
  welcomeScreen.classList.toggle('is-editing-personas', welcomeEditMode);
  if (btnToggleWelcomeEdit) {
    btnToggleWelcomeEdit.classList.toggle('is-active', welcomeEditMode);
    btnToggleWelcomeEdit.setAttribute('aria-pressed', String(welcomeEditMode));
  }
  if (btnToggleWelcomeEditIcon) {
    btnToggleWelcomeEditIcon.textContent = welcomeEditMode ? 'check' : 'edit';
  }
  if (btnToggleWelcomeEditText) {
    btnToggleWelcomeEditText.textContent = welcomeEditMode ? 'Listo' : 'Editar';
  }
}

const avatarDraft = {
  personaId: null,
  nombre: '',
  tab: 'emoji',
  photoDataUrl: '',
  bg: 'pastel-slate',
  monogramText: '',
  icon: 'pets',
  customEmoji: '',
  resetRequested: false
};

function buildAvatarValueFromDraft() {
  if (avatarDraft.resetRequested) return '';
  if (avatarDraft.tab === 'photo') {
    return avatarDraft.photoDataUrl || '';
  }
  if (avatarDraft.tab === 'monogram') {
    const cleanText = String(avatarDraft.monogramText || '').trim().slice(0, 2).toUpperCase();
    return JSON.stringify({
      type: 'monogram',
      ...(cleanText ? { text: cleanText } : {}),
      bg: avatarDraft.bg || 'pastel-slate'
    });
  }
  if (avatarDraft.customEmoji) {
    return JSON.stringify({
      type: 'emoji',
      emoji: String(avatarDraft.customEmoji).trim(),
      bg: avatarDraft.bg || 'pastel-slate'
    });
  }
  return JSON.stringify({
    type: 'icon',
    icon: avatarDraft.icon || 'pets',
    bg: avatarDraft.bg || 'pastel-slate'
  });
}

function renderAvatarModalUI() {
  const persona = state.personas.find((p) => p.id === avatarDraft.personaId);
  if (!persona) return;

  const displayName = avatarDraft.nombre.trim() || persona.nombre;
  avatarPreviewName.textContent = displayName;
  applyAvatarToElement(
    avatarPreviewCircle,
    { ...persona, nombre: displayName },
    buildAvatarValueFromDraft()
  );

  avatarModeSegmented.querySelectorAll('[data-avatar-tab]').forEach((btn) => {
    const active = btn.dataset.avatarTab === avatarDraft.tab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  avatarTabPhoto.classList.toggle('hidden', avatarDraft.tab !== 'photo');
  avatarTabMonogram.classList.toggle('hidden', avatarDraft.tab !== 'monogram');
  avatarTabEmoji.classList.toggle('hidden', avatarDraft.tab !== 'emoji');

  avatarPastelPalette.innerHTML = AVATAR_PASTEL_SWATCHES.map((g) => {
    const active = g.id === avatarDraft.bg ? ' active' : '';
    return `<button type="button" class="avatar-color-swatch${active}" data-swatch-bg="${g.id}" style="background:${g.css}" title="${g.label}" aria-label="${g.label}" aria-pressed="${Boolean(active)}"></button>`;
  }).join('');

  avatarEmojiGrid.innerHTML = AVATAR_ICONS.map((ic) => {
    const active = !avatarDraft.customEmoji && ic.id === avatarDraft.icon ? ' active' : '';
    return `<button type="button" class="avatar-emoji-btn${active}" data-icon-choice="${ic.id}" aria-label="${ic.label}" aria-selected="${Boolean(active)}"><span class="material-symbols-outlined" aria-hidden="true">${ic.id}</span></button>`;
  }).join('');

  avatarMonogramInput.value = avatarDraft.monogramText;
  avatarCustomEmoji.value = avatarDraft.customEmoji;
}

function openAvatarModal(personaId, { focusName = false } = {}) {
  const persona = state.personas.find((p) => p.id === personaId);
  if (!persona) return;

  const cfg = parseAvatarConfig(persona.avatar || '');
  const defaultInitials = persona.nombre.trim().slice(0, 2).toUpperCase() || 'G';
  avatarDraft.personaId = persona.id;
  avatarDraft.nombre = persona.nombre;
  avatarDraft.resetRequested = false;
  avatarDraft.photoDataUrl = cfg.type === 'photo' ? cfg.src : '';
  avatarDraft.bg = cfg.bg || 'pastel-slate';
  avatarDraft.monogramText = cfg.type === 'monogram' && cfg.text ? cfg.text : defaultInitials;
  avatarDraft.icon = cfg.type === 'icon' ? cfg.icon : 'pets';
  avatarDraft.customEmoji = cfg.type === 'emoji' ? cfg.emoji : '';
  avatarDraft.tab =
    cfg.type === 'photo'
      ? 'photo'
      : cfg.type === 'monogram' || cfg.type === 'default'
        ? 'monogram'
        : 'emoji';

  avatarNameInput.value = persona.nombre;
  avatarFileInput.value = '';
  renderAvatarModalUI();

  avatarBackdrop.classList.remove('hidden');
  avatarModal.classList.remove('hidden');
  if (history.state?.modal !== 'avatar') {
    history.pushState({ ...(history.state || {}), modal: 'avatar' }, '');
  }
  if (focusName) {
    setTimeout(() => {
      avatarNameInput.focus();
      avatarNameInput.select();
    }, 20);
  }
}

function closeAvatarModal(skipHistory = false) {
  avatarModal.classList.add('hidden');
  avatarBackdrop.classList.add('hidden');
  avatarDraft.personaId = null;
  if (!skipHistory && history.state?.modal === 'avatar') {
    history.back();
  }
}

function cropAndCompressAvatarFile(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const size = Math.min(img.width, img.height);
        const sx = (img.width - size) / 2;
        const sy = (img.height - size) / 2;
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, sx, sy, size, size, 0, 0, 256, 256);

        let dataUrl = canvas.toDataURL('image/webp', 0.8);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        }
        resolve(dataUrl);
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo leer la imagen seleccionada.'));
    };
    img.src = objectUrl;
  });
}

function triggerInputShake(inputEl) {
  inputEl.classList.remove('is-shaking');
  void inputEl.offsetWidth;
  inputEl.classList.add('is-shaking');
}

function openDeletePersonaModal(personaId, personaName) {
  state.pendingDeletePersonaId = personaId;
  const count = state.expedientes.filter((e) => e.encargado === personaId).length;
  const countLabel = count === 1 ? '1 expediente asociado' : `${count} expedientes asociados`;

  deletePersonaTitle.textContent = `¿Eliminar a ${personaName}?`;
  deletePersonaWarning.textContent = count > 0
    ? `También se borrarán sus ${countLabel} de este dispositivo y de la nube.`
    : 'Este perfil no tiene expedientes registrados.';

  deletePersonaForm.reset();
  deletePersonaError.classList.add('hidden');
  deletePersonaPin.classList.remove('is-shaking');
  deletePersonaBackdrop.classList.remove('hidden');
  deletePersonaModal.classList.remove('hidden');
  pushModalHistory('deletePersona');
  setTimeout(() => deletePersonaPin.focus(), 20);
}

function closeDeletePersonaModal(silent = false) {
  state.pendingDeletePersonaId = null;
  deletePersonaBackdrop.classList.add('hidden');
  deletePersonaModal.classList.add('hidden');
  if (!silent) popModalHistory('deletePersona');
}

function enterWorkspace(personaId, { skipHistory = false } = {}) {
  const persona = state.personas.find((p) => p.id === personaId);
  if (!persona) return;

  state.activePersonaId = persona.id;
  const requiresEditorPin = Boolean(getEditorPinForPersona(persona));
  if (!requiresEditorPin) {
    state.editorMode = true;
    setEditorUnlockedInSession(persona.id);
  } else if (skipHistory) {
    state.editorMode = isEditorUnlockedInSession(persona.id);
  } else {
    clearEditorUnlockedSession();
    state.editorMode = false;
  }
  state.especialidad = 'Todas';
  state.activeGrupo = null;
  state.filter = 'todos';
  state.search = '';
  searchInput.value = '';
  btnClearSearch.classList.add('hidden');
  segmentButtons.forEach((b) => {
    const isAll = b.dataset.filter === 'todos';
    b.classList.toggle('active', isAll);
    b.setAttribute('aria-selected', String(isAll));
  });

  applyAvatarToElement(activePersonaAvatar, persona);
  activePersonaName.textContent = persona.nombre;
  setWelcomeEditMode(false);
  loadAiHistory(persona.id);
  closeAiPanel();

  welcomeScreen.classList.add('hidden');
  appShell.classList.remove('hidden');
  refreshWorkspace();
  playWorkspaceReveal();

  if (!skipHistory) {
    window.history.pushState(
      { view: 'workspace', personaId: persona.id, fromWelcome: true },
      '',
      buildProfileHash(persona)
    );
  }
}

function returnToWelcome({ skipHistory = false } = {}) {
  closeAllModalsSilently();
  closeSidebarMobile();
  closeAiPanel();

  state.activePersonaId = null;
  state.editorMode = false;
  clearEditorUnlockedSession();
  appShell.classList.add('hidden');
  renderPersonasGrid(state.personas, state.expedientes);
  welcomeScreen.classList.remove('hidden');
  playWelcomeChoreography();

  if (!skipHistory) {
    window.history.pushState({ view: 'welcome' }, '', '#/');
  }
}

function openSidebarMobile() {
  sidebar.classList.add('is-open');
  sidebarBackdrop.classList.remove('hidden');
}

function closeSidebarMobile() {
  sidebar.classList.remove('is-open');
  sidebarBackdrop.classList.add('hidden');
}

// Add Persona Modal
function openAddPersonaModal() {
  addPersonaForm.reset();
  personaBackdrop.classList.remove('hidden');
  addPersonaModal.classList.remove('hidden');
  pushModalHistory('addPersona');
  document.getElementById('persona_nombre').focus();
}

function closeAddPersonaModal(silent = false) {
  personaBackdrop.classList.add('hidden');
  addPersonaModal.classList.add('hidden');
  if (!silent) popModalHistory('addPersona');
}

function openAddGrupoModal() {
  addGrupoForm.reset();
  grupoBackdrop.classList.remove('hidden');
  addGrupoModal.classList.remove('hidden');
  pushModalHistory('addGrupo');
  setTimeout(() => grupoNombreInput.focus(), 20);
}

function closeAddGrupoModal(silent = false) {
  grupoBackdrop.classList.add('hidden');
  addGrupoModal.classList.add('hidden');
  if (!silent) popModalHistory('addGrupo');
}

function openEditorPinModal() {
  const persona = state.personas.find((p) => p.id === state.activePersonaId);
  editorPinTitle.textContent = persona ? `Modo Editor · ${persona.nombre}` : 'Modo Editor';
  editorPinSubtitle.textContent = persona
    ? `Ingresa la contraseña de ${persona.nombre} para habilitar la edición.`
    : 'Ingresa tu contraseña para habilitar la edición.';
  editorPinForm.reset();
  editorPinError.classList.add('hidden');
  editorPinInput.classList.remove('is-shaking');
  editorPinBackdrop.classList.remove('hidden');
  editorPinModal.classList.remove('hidden');
  pushModalHistory('editorPin');
  setTimeout(() => editorPinInput.focus(), 20);
}

function closeEditorPinModal(silent = false) {
  editorPinBackdrop.classList.add('hidden');
  editorPinModal.classList.add('hidden');
  if (!silent) popModalHistory('editorPin');
}

function setExpedienteModalReadOnly(isReadOnly) {
  expedienteModal.classList.toggle('is-read-mode', isReadOnly);
  expedienteForm.querySelectorAll('input, textarea').forEach((el) => {
    if (el.type === 'checkbox' || el.type === 'radio') {
      el.disabled = isReadOnly;
    } else {
      el.readOnly = isReadOnly;
    }
  });
  expedienteForm.querySelectorAll('select').forEach((el) => {
    el.disabled = isReadOnly;
  });
  btnFechaHoy.disabled = isReadOnly;
  btnCancelModal.textContent = isReadOnly ? 'Cerrar' : 'Cancelar';
}

function renderGrupoSelectOptions(selectedValue = '') {
  const options = ['<option value="">Ninguna</option>'];
  const list = getGruposForPersona(state.grupos, state.activePersonaId);
  if (selectedValue && !list.some((g) => g.toLowerCase() === selectedValue.toLowerCase())) {
    list.push(selectedValue);
  }
  for (const g of list) {
    const safe = g.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    options.push(`<option value="${safe}">${safe}</option>`);
  }
  fieldGrupo.innerHTML = options.join('');
  fieldGrupo.value = selectedValue || '';
}

// Wide Modal (Create / Edit)
function updateModalSpecialtyBadge(espName) {
  const meta = getEspecialidadMeta(espName);
  modalSpecialtyBadge.textContent = meta.name;
  modalSpecialtyBadge.style.background = meta.bg;
  modalSpecialtyBadge.style.color = meta.color;
}

function updateModalPhoneActions(phone) {
  const clean = String(phone || '').trim();
  if (clean) {
    modalCopyPhone.classList.remove('hidden');
    modalWhatsapp.classList.remove('hidden');
    modalWhatsapp.href = buildWhatsAppUrl(clean);
  } else {
    modalCopyPhone.classList.add('hidden');
    modalWhatsapp.classList.add('hidden');
    modalWhatsapp.removeAttribute('href');
  }
}

function resetDeleteConfirmation() {
  btnAskDelete.classList.remove('hidden');
  deleteConfirm.classList.add('hidden');
}

function setPatrocinadoSelection(value) {
  const normalized = value === 'demandante' || value === 'demandado' ? value : '';
  patrocinadoSegmented.querySelectorAll('input[name="patrocinado"]').forEach((radio) => {
    radio.checked = radio.value === normalized;
  });
}

function getPatrocinadoSelection() {
  const checked = patrocinadoSegmented.querySelector('input[name="patrocinado"]:checked');
  return checked ? checked.value : '';
}

function updateExpedienteDuplicateWarnings() {
  if (!expDupWarnings) return;
  const key = normalizeExpedienteKey(fieldExpediente.value);
  if (!key) {
    expDupWarnings.innerHTML = '';
    expDupWarnings.classList.add('hidden');
    return;
  }

  const allExpedientes =
    Array.isArray(state.expedientes) && state.expedientes.length > 0
      ? state.expedientes
      : getCachedExpedientes();
  const allPersonas =
    Array.isArray(state.personas) && state.personas.length > 0
      ? state.personas
      : fetchPersonas();

  const matches = allExpedientes.filter(
    (item) => item.id !== state.editingId && normalizeExpedienteKey(item.expediente) === key
  );

  if (!matches.length) {
    expDupWarnings.innerHTML = '';
    expDupWarnings.classList.add('hidden');
    return;
  }

  const samePersonaMatches = matches.filter((m) => m.encargado === state.activePersonaId);
  const otherPersonaMatches = matches.filter((m) => m.encargado !== state.activePersonaId);
  const banners = [];

  if (samePersonaMatches.length > 0) {
    const hasActive = samePersonaMatches.some((m) => !m.archivado);
    const hasArchived = samePersonaMatches.some((m) => m.archivado);
    const whereText =
      hasActive && hasArchived
        ? 'Activos y Archivados'
        : hasArchived
          ? 'Archivados'
          : 'Activos';
    const targetItem = samePersonaMatches[0];
    const demandanteName = String(targetItem.demandante || '').trim();
    const demandanteInfo = demandanteName
      ? ` (Demandante: ${escapeHtml(demandanteName)})`
      : '';
    banners.push(`
      <div class="exp-dup-banner is-warning">
        <span>⚠️ Este expediente ya existe en ${whereText}${demandanteInfo}</span>
        <button type="button" class="exp-dup-link" data-action="view-duplicate" data-id="${escapeHtml(targetItem.id)}">Abrir existente</button>
      </div>
    `);
  }

  if (otherPersonaMatches.length > 0) {
    const otherNames = Array.from(
      new Set(
        otherPersonaMatches.map((m) => {
          const p = allPersonas.find((per) => per.id === m.encargado);
          return p ? p.nombre : m.encargado;
        })
      )
    );
    banners.push(`
      <div class="exp-dup-banner is-info">
        <span>ℹ️ Este expediente ya está registrado en la lista de ${escapeHtml(otherNames.join(', '))}</span>
      </div>
    `);
  }

  expDupWarnings.innerHTML = banners.join('');
  expDupWarnings.classList.remove('hidden');
}

function openCreateModal() {
  if (!state.editorMode) return;
  if (!state.expedientes.length) {
    state.expedientes = getCachedExpedientes();
  }
  state.editingId = null;
  state.manualSpecialtyOverride = false;
  expedienteForm.reset();
  setExpedienteModalReadOnly(false);
  fieldId.value = '';
  setPatrocinadoSelection('');
  fieldArchivado.checked = false;
  updateExpedienteDuplicateWarnings();

  const defaultEsp =
    state.especialidad !== 'Todas' && state.especialidad !== 'Archivados'
      ? state.especialidad
      : 'Otros';
  fieldEspecialidad.value = defaultEsp;
  updateModalSpecialtyBadge(defaultEsp);
  renderGrupoSelectOptions(state.activeGrupo || '');

  modalTitle.textContent = 'Nuevo Expediente';
  modalSubtitle.textContent = 'Completa los datos del proceso judicial';
  btnSubmitModal.textContent = 'Guardar expediente';
  modalDeleteZone.classList.add('hidden');
  updateModalPhoneActions('');

  modalBackdrop.classList.remove('hidden');
  expedienteModal.classList.remove('hidden');
  pushModalHistory('expediente');
  fieldExpediente.focus();
}

function openEditModal(id) {
  const item = state.expedientes.find((exp) => exp.id === id);
  if (!item) return;

  state.editingId = id;
  state.manualSpecialtyOverride = false;
  resetDeleteConfirmation();

  modalTitle.textContent = item.expediente || 'Editar Expediente';
  modalSubtitle.textContent = item.materia || 'Detalles y seguimiento del proceso';
  btnSubmitModal.textContent = 'Guardar cambios';
  modalDeleteZone.classList.remove('hidden');

  fieldId.value = item.id;
  fieldExpediente.value = item.expediente;
  fieldEspecialidad.value = item.especialidad || detectEspecialidad(item.expediente, item.materia);
  updateModalSpecialtyBadge(fieldEspecialidad.value);

  fieldMateria.value = item.materia;
  fieldJuzgado.value = item.juzgado_sala;
  fieldEspecialista.value = item.especialista_legal;
  renderGrupoSelectOptions(item.grupo || '');
  fieldDemandante.value = item.demandante;
  fieldDemandado.value = item.demandado;
  setPatrocinadoSelection(item.patrocinado || '');
  fieldTelefono.value = item.telefono_demandante;
  fieldUltimaRes.value = item.ultima_resolucion;
  fieldFechaUltima.value = item.fecha_ultima;
  fieldFechaRevision.value = item.fecha_revision;
  fieldNotas.value = item.notas;
  fieldRevisado.checked = Boolean(item.revisado);
  fieldPendiente.checked = Boolean(item.pendiente);
  fieldArchivado.checked = Boolean(item.archivado);

  const isReadOnly = !state.editorMode;
  setExpedienteModalReadOnly(isReadOnly);
  if (isReadOnly) {
    modalSubtitle.textContent = 'Solo lectura · Cambia a Editor para modificar';
    modalDeleteZone.classList.add('hidden');
  }

  updateModalPhoneActions(item.telefono_demandante);
  updateExpedienteDuplicateWarnings();

  modalBackdrop.classList.remove('hidden');
  expedienteModal.classList.remove('hidden');
  pushModalHistory('expediente');
}

function closeExpedienteModal(silent = false) {
  state.editingId = null;
  modalBackdrop.classList.add('hidden');
  expedienteModal.classList.add('hidden');
  resetDeleteConfirmation();
  if (!silent) popModalHistory('expediente');
}

// Import Excel Modal
function openImportModal() {
  state.pendingWorkbook = null;
  state.pendingImportRecords = [];
  excelFileInput.value = '';
  importSummary.classList.add('hidden');
  importSheetGroup.classList.add('hidden');
  importSheetSelect.innerHTML = '';
  btnConfirmImport.disabled = true;
  btnConfirmImport.textContent = 'Importar';

  importBackdrop.classList.remove('hidden');
  importModal.classList.remove('hidden');
  pushModalHistory('import');
}

function closeImportModal(silent = false) {
  state.pendingWorkbook = null;
  state.pendingImportRecords = [];
  if (importDupBanner) {
    importDupBanner.classList.add('hidden');
    importDupBanner.textContent = '';
  }
  importBackdrop.classList.add('hidden');
  importModal.classList.add('hidden');
  if (!silent) popModalHistory('import');
}

function openDuplicatesModal() {
  const { groups } = findDuplicateGroups(getPersonaExpedientes());
  renderDuplicatesModal(groups, { isReadOnly: !state.editorMode });
  duplicatesBackdrop.classList.remove('hidden');
  duplicatesModal.classList.remove('hidden');
  pushModalHistory('duplicates');
}

function closeDuplicatesModal(silent = false) {
  duplicatesBackdrop.classList.add('hidden');
  duplicatesModal.classList.add('hidden');
  if (!silent) popModalHistory('duplicates');
}

function formatFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function updateDriveStatusIndicator() {
  const configured = isDriveConfigured();
  if (driveStatusDot) {
    driveStatusDot.classList.toggle('is-connected', configured);
  }
  if (actDriveHint) {
    const showHint = !configured && Boolean(actuacionesState.pendingFile);
    actDriveHint.classList.toggle('hidden', !showHint);
  }
}

function renderActFileSelection() {
  if (!actFileChip || !btnChooseActFileText) return;
  const file = actuacionesState.pendingFile;
  const existing = actuacionesState.existingArchivo;

  if (file) {
    actFileName.textContent = file.name;
    actFileSize.textContent = formatFileSize(file.size);
    actFileChip.classList.remove('hidden');
    btnChooseActFileText.textContent = 'Cambiar archivo';
  } else if (existing) {
    actFileName.textContent = existing.fileName || 'Documento adjunto';
    actFileSize.textContent = formatFileSize(existing.size);
    actFileChip.classList.remove('hidden');
    btnChooseActFileText.textContent = 'Reemplazar archivo';
  } else {
    actFileName.textContent = '';
    actFileSize.textContent = '';
    actFileChip.classList.add('hidden');
    btnChooseActFileText.textContent = 'Subir PDF / Word / Imagen';
  }
  updateDriveStatusIndicator();
}

function resetActuacionForm() {
  actuacionesState.editingEntryId = null;
  actuacionesState.pendingFile = null;
  actuacionesState.existingArchivo = null;
  actuacionesState.originalArchivoId = '';
  actuacionForm.reset();
  if (actFileInput) actFileInput.value = '';
  btnCancelActEdit.classList.add('hidden');
  const isEscritos = actuacionesState.tab === 'escritos';
  actTituloInput.placeholder = isEscritos ? 'Ej: Escrito N° 03' : 'Ej: Res. 16';
  actSumillaInput.placeholder = isEscritos
    ? 'Ej: Solicita programación de audiencia'
    : 'Ej: Admite demanda y corre traslado';
  btnSubmitActuacion.textContent = isEscritos ? 'Agregar escrito' : 'Agregar resolución';
  renderActFileSelection();
}

function renderActuacionesModal() {
  const item = state.expedientes.find((exp) => exp.id === actuacionesState.expedienteId);
  if (!item) {
    closeActuacionesModal(true);
    return;
  }
  const isReadOnly = !state.editorMode;
  actuacionesModal.classList.toggle('is-read-mode', isReadOnly);
  const subtitleParts = [item.expediente, item.demandante].filter(Boolean);
  actuacionesModalSubtitle.textContent = subtitleParts.join(' · ');
  updateDriveStatusIndicator();
  renderActuacionesModalList(item, {
    activeTab: actuacionesState.tab,
    isReadOnly
  });
}

function openActuacionesModal(expedienteId, tab = 'resoluciones') {
  const item = state.expedientes.find((exp) => exp.id === expedienteId);
  if (!item) return;

  actuacionesState.expedienteId = item.id;
  actuacionesState.tab = tab === 'escritos' ? 'escritos' : 'resoluciones';
  resetActuacionForm();
  renderActuacionesModal();

  actuacionesBackdrop.classList.remove('hidden');
  actuacionesModal.classList.remove('hidden');
  pushModalHistory('actuaciones');
}

function closeActuacionesModal(silent = false) {
  actuacionesState.expedienteId = null;
  actuacionesState.editingEntryId = null;
  actuacionesState.pendingFile = null;
  actuacionesState.existingArchivo = null;
  actuacionesState.originalArchivoId = '';
  actuacionesBackdrop.classList.add('hidden');
  actuacionesModal.classList.add('hidden');
  if (!silent) popModalHistory('actuaciones');
}

function openDocViewerModal(entry, expedienteCode = '') {
  const archivo = entry?.archivo;
  if (!archivo?.previewUrl) return;

  docViewerTitle.textContent = entry.titulo || archivo.fileName || 'Documento';
  const subParts = [expedienteCode, archivo.fileName, entry.fecha].filter(Boolean);
  docViewerSubtitle.textContent = subParts.join(' · ');

  btnDocDownload.href = archivo.downloadUrl || archivo.previewUrl;
  btnDocOpenTab.href = archivo.viewUrl || archivo.previewUrl;

  docViewerLoading.classList.remove('hidden');
  docViewerFrame.src = archivo.previewUrl;

  docViewerBackdrop.classList.remove('hidden');
  docViewerModal.classList.remove('hidden');
}

function closeDocViewerModal() {
  docViewerBackdrop.classList.add('hidden');
  docViewerModal.classList.add('hidden');
  docViewerFrame.src = 'about:blank';
}

function updateDriveConfigBanner(mode, text) {
  if (!driveConfigStatusBanner || !driveConfigStatusText) return;
  driveConfigStatusBanner.classList.remove('is-synced', 'is-error', 'is-pending');
  if (mode) driveConfigStatusBanner.classList.add(`is-${mode}`);
  driveConfigStatusText.textContent = text;
}

function openDriveConfigModal() {
  const cfg = getDriveConfig();
  driveScriptUrlInput.value = cfg.url || '';
  driveScriptSecretInput.value = cfg.secret || 'EXPEDIENTES_DRIVE_2026';
  updateDriveConfigBanner(
    cfg.url ? 'synced' : '',
    cfg.url ? 'Google Drive conectado' : 'Sin configurar — pega la URL de tu Apps Script'
  );
  driveConfigBackdrop.classList.remove('hidden');
  driveConfigModal.classList.remove('hidden');
  setTimeout(() => driveScriptUrlInput.focus(), 50);
}

function closeDriveConfigModal() {
  driveConfigBackdrop.classList.add('hidden');
  driveConfigModal.classList.add('hidden');
}

function openRestoreBackupModal() {
  pendingRestorePayload = null;
  restoreBackupForm.reset();
  restoreFileSummary.textContent = '';
  restoreFileSummary.classList.add('hidden');
  restoreBackupError.classList.add('hidden');
  restoreBackupPin.classList.remove('is-shaking');
  restoreBackupBackdrop.classList.remove('hidden');
  restoreBackupModal.classList.remove('hidden');
  pushModalHistory('restoreBackup');
}

function closeRestoreBackupModal(silent = false) {
  pendingRestorePayload = null;
  restoreBackupBackdrop.classList.add('hidden');
  restoreBackupModal.classList.add('hidden');
  if (!silent) popModalHistory('restoreBackup');
}

function downloadFullBackupFile() {
  const payload = createFullBackupPayload();
  const dateSlug = getTodayFormatted().split('/').reverse().join('-');
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `respaldo-expedientes-${dateSlug}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Respaldo completo descargado');
}

function updateImportSelection(sheetSelection) {
  if (!state.pendingWorkbook) return;
  const records = parseWorkbookSheets(state.pendingWorkbook, {
    sheetSelection,
    activePersonaId: state.activePersonaId
  });
  state.pendingImportRecords = records;

  if (!records.length) {
    importFileCount.textContent = '0 expedientes';
    if (importDupBanner) importDupBanner.classList.add('hidden');
    btnConfirmImport.disabled = true;
    btnConfirmImport.textContent = 'Importar';
    showToast('No se encontraron expedientes válidos en la hoja seleccionada');
    return;
  }

  const { newCount, existingCount, internalDupCount } = analyzeImportDuplicates(
    records,
    getPersonaExpedientes()
  );

  if (importDupBanner) {
    const parts = [`${newCount} ${newCount === 1 ? 'nuevo' : 'nuevos'}`];
    if (existingCount > 0) {
      parts.push(`${existingCount} ya ${existingCount === 1 ? 'existente' : 'existentes'}`);
    }
    if (internalDupCount > 0) {
      parts.push(`${internalDupCount} ${internalDupCount === 1 ? 'repetido' : 'repetidos'} en el Excel`);
    }
    importDupBanner.textContent = parts.join(' · ');
    importDupBanner.classList.toggle('has-duplicates', existingCount > 0 || internalDupCount > 0);
    importDupBanner.classList.remove('hidden');
  }

  importFileCount.textContent =
    records.length === 1 ? '1 expediente' : `${records.length} expedientes`;
  btnConfirmImport.disabled = false;
  btnConfirmImport.textContent = `Importar (${records.length})`;
}

async function handleExcelFileSelected(file) {
  if (!file) return;
  try {
    const { workbook, sheetNames } = await readExcelWorkbook(file);
    if (!sheetNames.length) {
      showToast('El archivo Excel no contiene hojas');
      return;
    }

    state.pendingWorkbook = workbook;
    importFileName.textContent = file.name;

    if (sheetNames.length > 1) {
      const optionsHtml = [
        `<option value="__ALL__">Todas las pestañas (${sheetNames.length})</option>`,
        ...sheetNames.map((name) => `<option value="${name.replace(/"/g, '&quot;')}">${name}</option>`)
      ].join('');
      importSheetSelect.innerHTML = optionsHtml;
      importSheetGroup.classList.remove('hidden');
      updateImportSelection('__ALL__');
    } else {
      importSheetGroup.classList.add('hidden');
      updateImportSelection(sheetNames[0]);
    }

    importSummary.classList.remove('hidden');
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Error al leer el archivo Excel');
  }
}

// Clear List Modal
function openClearModal() {
  const personaItems = getPersonaExpedientes();
  if (!personaItems.length) {
    showToast('La lista ya está vacía');
    return;
  }
  const persona = state.personas.find((p) => p.id === state.activePersonaId);
  clearModalText.textContent = `¿Seguro que deseas vaciar los ${personaItems.length} expedientes de ${persona ? persona.nombre : 'esta lista'}? Podrás volver a cargar un archivo Excel cuando quieras.`;
  clearBackdrop.classList.remove('hidden');
  clearListModal.classList.remove('hidden');
  pushModalHistory('clear');
}

function closeClearModal(silent = false) {
  clearBackdrop.classList.add('hidden');
  clearListModal.classList.add('hidden');
  if (!silent) popModalHistory('clear');
}

function applySyncFeedback(res, successMessage) {
  if (res?.hadConflicts && Array.isArray(res.records)) {
    state.expedientes = res.records;
    refreshWorkspace();
    showToast('Se conservó una versión más reciente desde la nube');
    return;
  }
  if (res && !res.synced) {
    showToast(`${successMessage} (pendiente de sincronizar)`);
    return;
  }
  showToast(successMessage);
}

// Inline Table/Card Actions
async function handleToggleRevisado(id, checked) {
  if (!state.editorMode) return;
  const idx = state.expedientes.findIndex((exp) => exp.id === id);
  if (idx === -1) return;

  const updated = {
    ...state.expedientes[idx],
    revisado: checked,
    fecha_revision: checked ? getTodayFormatted() : state.expedientes[idx].fecha_revision
  };

  state.expedientes[idx] = updated;
  refreshWorkspace();

  try {
    const res = await updateExpediente(updated);
    if (res?.record) {
      const pos = state.expedientes.findIndex((exp) => exp.id === res.record.id);
      if (pos !== -1) state.expedientes[pos] = res.record;
    }
    applySyncFeedback(
      res,
      checked ? `Revisado hoy (${updated.fecha_revision})` : 'Marcado como sin revisar'
    );
  } catch (err) {
    console.error(err);
    showToast('Error al actualizar estado');
  }
}

async function handleTogglePendiente(id) {
  if (!state.editorMode) return;
  const idx = state.expedientes.findIndex((exp) => exp.id === id);
  if (idx === -1) return;

  const updated = {
    ...state.expedientes[idx],
    pendiente: !state.expedientes[idx].pendiente
  };

  state.expedientes[idx] = updated;
  refreshWorkspace();

  try {
    const res = await updateExpediente(updated);
    if (res?.record) {
      const pos = state.expedientes.findIndex((exp) => exp.id === res.record.id);
      if (pos !== -1) state.expedientes[pos] = res.record;
    }
    applySyncFeedback(
      res,
      updated.pendiente ? 'Marcado como pendiente' : 'Pendiente desactivado'
    );
  } catch (err) {
    console.error(err);
    showToast('Error al actualizar pendiente');
  }
}

function copyTextToClipboard(text, label = '', el = null) {
  const value = String(text || '').trim();
  if (!value) return;

  if (el) {
    el.classList.add('is-copied');
    setTimeout(() => el.classList.remove('is-copied'), 320);
  }
  showToast(label ? `${label} copiado: ${value}` : `Copiado: ${value}`, { duration: 1800 });

  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(value).catch(() => {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(ta);
      }
    });
    return;
  }

  const ta = document.createElement('textarea');
  ta.value = value;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
  } finally {
    document.body.removeChild(ta);
  }
}

async function copyPhoneToClipboard(phone) {
  await copyTextToClipboard(phone, 'Teléfono');
}

async function handleUnarchiveExpediente(id) {
  if (!state.editorMode) return;
  const idx = state.expedientes.findIndex((exp) => exp.id === id);
  if (idx === -1) return;

  const updated = {
    ...state.expedientes[idx],
    archivado: false
  };

  state.expedientes[idx] = updated;
  refreshWorkspace();

  try {
    const res = await updateExpediente(updated);
    if (res?.record) {
      const pos = state.expedientes.findIndex((exp) => exp.id === res.record.id);
      if (pos !== -1) state.expedientes[pos] = res.record;
    }
    applySyncFeedback(res, 'Expediente desarchivado');
  } catch (err) {
    console.error(err);
    showToast('Error al desarchivar expediente');
  }
}

function setupListInteractions(container) {
  container.addEventListener('click', (e) => {
    const actBtn = e.target.closest('[data-action="open-actuaciones"]');
    if (actBtn) {
      e.stopPropagation();
      openActuacionesModal(actBtn.dataset.id, actBtn.dataset.tab);
      return;
    }

    const unarchiveBtn = e.target.closest('[data-action="unarchive"]');
    if (unarchiveBtn) {
      e.stopPropagation();
      handleUnarchiveExpediente(unarchiveBtn.dataset.id);
      return;
    }

    const copyBtn = e.target.closest('[data-action="copy-phone"]');
    if (copyBtn) {
      e.stopPropagation();
      copyPhoneToClipboard(copyBtn.dataset.phone);
      return;
    }

    const waLink = e.target.closest('[data-action="whatsapp"]');
    if (waLink) {
      e.stopPropagation();
      return;
    }

    const pendienteBtn = e.target.closest('[data-action="toggle-pendiente"]');
    if (pendienteBtn) {
      e.stopPropagation();
      handleTogglePendiente(pendienteBtn.dataset.id);
      return;
    }

    const switchWrapper = e.target.closest('[data-action="switch-wrapper"]');
    if (switchWrapper) {
      e.stopPropagation();
      return;
    }

    const editBtn = e.target.closest('[data-action="edit-expediente"]');
    if (editBtn) {
      e.stopPropagation();
      openEditModal(editBtn.dataset.id);
      return;
    }

    const copyEl = e.target.closest('[data-copy]');
    if (copyEl) {
      if (window.getSelection()?.toString().trim()) return;
      e.stopPropagation();
      copyTextToClipboard(copyEl.dataset.copy, copyEl.dataset.copyLabel || '', copyEl);
    }
  });

  container.addEventListener('change', (e) => {
    const toggle = e.target.closest('[data-action="toggle-revisado"]');
    if (toggle) {
      e.stopPropagation();
      handleToggleRevisado(toggle.dataset.id, toggle.checked);
    }
  });
}

function refreshActiveView() {
  if (state.activePersonaId) {
    const activePersona = state.personas.find((p) => p.id === state.activePersonaId);
    if (!activePersona) {
      returnToWelcome({ skipHistory: true });
      return;
    }
    applyAvatarToElement(activePersonaAvatar, activePersona);
    refreshWorkspace();
  } else {
    renderPersonasGrid(state.personas, state.expedientes);
  }
}

let lastBackgroundSyncAt = 0;

async function runBackgroundSync() {
  if (document.hidden || isAnyModalOpen()) return;
  const now = Date.now();
  if (now - lastBackgroundSyncAt < FOCUS_SYNC_THROTTLE_MS) return;
  lastBackgroundSyncAt = now;

  const res = await syncWithCloud({ silent: true });
  if (res.synced && !isAnyModalOpen()) {
    state.personas = res.personas || fetchPersonas();
    state.grupos = res.grupos || fetchGrupos();
    state.expedientes = res.records;
    refreshActiveView();
  }
}

function startAutoSyncLoop() {
  setInterval(() => {
    runBackgroundSync();
  }, AUTO_SYNC_INTERVAL_MS);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      runBackgroundSync();
    }
  });

  window.addEventListener('focus', () => {
    runBackgroundSync();
  });
}

async function loadData() {
  // 1. Carga instantánea desde caché localStorage
  state.personas = fetchPersonas();
  state.grupos = fetchGrupos();
  state.expedientes = getCachedExpedientes();
  renderPersonasGrid(state.personas, state.expedientes);

  const hash = window.location.hash || '';
  const profileMatch = hash.match(/^#\/perfil\/(.+)$/);
  let enteredFromHash = false;
  if (profileMatch) {
    const targetName = decodeURIComponent(profileMatch[1]).trim().toLowerCase();
    const matchedPersona = state.personas.find(
      (p) => p.nombre.trim().toLowerCase() === targetName || p.id.toLowerCase() === targetName
    );
    if (matchedPersona) {
      window.history.replaceState(
        { view: 'workspace', personaId: matchedPersona.id, fromWelcome: false },
        '',
        buildProfileHash(matchedPersona)
      );
      enterWorkspace(matchedPersona.id, { skipHistory: true });
      enteredFromHash = true;
    }
  }

  if (!enteredFromHash) {
    window.history.replaceState({ view: 'welcome' }, '', '#/');
  }

  // 2. Sincronización automática en segundo plano con Cloudflare Worker + D1
  const showInitialBar = state.expedientes.length === 0 && Boolean(state.activePersonaId);
  if (showInitialBar) loadingBar.classList.remove('hidden');

  try {
    const res = await syncWithCloud();
    lastBackgroundSyncAt = Date.now();
    state.personas = res.personas || fetchPersonas();
    state.grupos = res.grupos || fetchGrupos();
    state.expedientes = res.records;
    refreshActiveView();
  } finally {
    if (showInitialBar) loadingBar.classList.add('hidden');
  }
}

function bindEvents() {
  // Welcome Screen: Toggle Edit Mode, Select Persona, Edit Avatar, Delete Persona or Add Persona
  btnToggleWelcomeEdit.addEventListener('click', () => {
    setWelcomeEditMode(!welcomeEditMode);
  });

  personasGrid.addEventListener('click', (e) => {
    const editNameBtn = e.target.closest('[data-action="edit-persona-name"]');
    if (editNameBtn) {
      e.stopPropagation();
      openAvatarModal(editNameBtn.dataset.personaId, { focusName: true });
      return;
    }
    const editAvatarBtn = e.target.closest('[data-action="edit-avatar"]');
    if (editAvatarBtn) {
      e.stopPropagation();
      openAvatarModal(editAvatarBtn.dataset.personaId);
      return;
    }
    const deleteBtn = e.target.closest('[data-action="delete-persona"]');
    if (deleteBtn) {
      e.stopPropagation();
      openDeletePersonaModal(deleteBtn.dataset.personaId, deleteBtn.dataset.personaName);
      return;
    }
    if (e.target.closest('#btnOpenAddPersona')) {
      openAddPersonaModal();
      return;
    }
    const card = e.target.closest('[data-persona-id]');
    if (card) {
      if (welcomeEditMode && e.target.closest('.persona-name-row')) {
        openAvatarModal(card.dataset.personaId, { focusName: true });
        return;
      }
      if (welcomeEditMode && e.target.closest('.persona-avatar-wrap')) {
        openAvatarModal(card.dataset.personaId);
        return;
      }
      enterWorkspace(card.dataset.personaId);
    }
  });

  personasGrid.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (e.target.closest('[data-action="delete-persona"], [data-action="edit-avatar"]')) return;
    const card = e.target.closest('.persona-card[data-persona-id]');
    if (card) {
      e.preventDefault();
      enterWorkspace(card.dataset.personaId);
    }
  });

  // Avatar Customizer Flow
  document.getElementById('btnCloseAvatarModal').addEventListener('click', () => closeAvatarModal());
  document.getElementById('btnCancelAvatar').addEventListener('click', () => closeAvatarModal());
  avatarBackdrop.addEventListener('click', () => closeAvatarModal());

  avatarModeSegmented.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('[data-avatar-tab]');
    if (!tabBtn) return;
    avatarDraft.tab = tabBtn.dataset.avatarTab;
    avatarDraft.resetRequested = false;
    renderAvatarModalUI();
  });

  document.getElementById('btnChooseAvatarPhoto').addEventListener('click', () => {
    avatarFileInput.click();
  });

  avatarFileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await cropAndCompressAvatarFile(file);
      avatarDraft.photoDataUrl = dataUrl;
      avatarDraft.tab = 'photo';
      avatarDraft.resetRequested = false;
      renderAvatarModalUI();
    } catch (err) {
      showToast(err.message || 'No se pudo procesar la imagen.', 'error');
    }
  });

  avatarPastelPalette.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-swatch-bg]');
    if (!btn) return;
    avatarDraft.bg = btn.dataset.swatchBg;
    avatarDraft.resetRequested = false;
    renderAvatarModalUI();
  });

  avatarMonogramInput.addEventListener('input', (e) => {
    avatarDraft.monogramText = String(e.target.value || '').toUpperCase().slice(0, 2);
    avatarDraft.resetRequested = false;
    const persona = state.personas.find((p) => p.id === avatarDraft.personaId);
    if (!persona) return;
    const displayName = avatarDraft.nombre.trim() || persona.nombre;
    applyAvatarToElement(
      avatarPreviewCircle,
      { ...persona, nombre: displayName },
      buildAvatarValueFromDraft()
    );
  });

  avatarEmojiGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-icon-choice]');
    if (!btn) return;
    avatarDraft.icon = btn.dataset.iconChoice;
    avatarDraft.customEmoji = '';
    avatarDraft.resetRequested = false;
    renderAvatarModalUI();
  });

  avatarCustomEmoji.addEventListener('input', (e) => {
    const val = String(e.target.value || '').trim();
    avatarDraft.customEmoji = val;
    avatarDraft.resetRequested = false;
    const persona = state.personas.find((p) => p.id === avatarDraft.personaId);
    if (persona) {
      applyAvatarToElement(avatarPreviewCircle, persona, buildAvatarValueFromDraft());
    }
    avatarEmojiGrid.querySelectorAll('.avatar-emoji-btn').forEach((b) => {
      b.classList.toggle('active', !val && b.dataset.iconChoice === avatarDraft.icon);
    });
  });

  document.getElementById('btnResetAvatar').addEventListener('click', () => {
    const persona = state.personas.find((p) => p.id === avatarDraft.personaId);
    avatarDraft.resetRequested = true;
    avatarDraft.photoDataUrl = '';
    avatarDraft.customEmoji = '';
    avatarDraft.icon = 'pets';
    avatarDraft.bg = 'pastel-slate';
    avatarDraft.tab = 'monogram';
    avatarDraft.monogramText = (persona?.nombre || 'G').trim().slice(0, 2).toUpperCase();
    renderAvatarModalUI();
    if (persona) {
      applyAvatarToElement(avatarPreviewCircle, persona, '');
    }
  });

  avatarNameInput.addEventListener('input', (e) => {
    avatarDraft.nombre = e.target.value;
    const persona = state.personas.find((p) => p.id === avatarDraft.personaId);
    if (!persona) return;
    const displayName = avatarDraft.nombre.trim() || persona.nombre;
    avatarPreviewName.textContent = displayName;
    applyAvatarToElement(
      avatarPreviewCircle,
      { ...persona, nombre: displayName },
      buildAvatarValueFromDraft()
    );
  });

  document.getElementById('btnSaveAvatar').addEventListener('click', async () => {
    if (!avatarDraft.personaId) return;
    const cleanName = avatarNameInput.value.trim();
    if (!cleanName) {
      showToast('El nombre no puede estar vacío.', 'error');
      avatarNameInput.focus();
      return;
    }
    if (avatarDraft.tab === 'photo' && !avatarDraft.photoDataUrl && !avatarDraft.resetRequested) {
      showToast('Elige una foto primero o selecciona Monograma/Emoji.', 'error');
      return;
    }
    const saveBtn = document.getElementById('btnSaveAvatar');
    saveBtn.disabled = true;
    try {
      const oldId = avatarDraft.personaId;
      const oldPersona = state.personas.find((p) => p.id === oldId);
      const nameChanged = oldPersona && oldPersona.nombre !== cleanName;
      const nextValue = buildAvatarValueFromDraft();
      const updated = await updatePersonaProfile(oldId, {
        nombre: cleanName,
        avatar: nextValue
      });
      state.personas = fetchPersonas();
      state.expedientes = getCachedExpedientes();
      state.grupos = fetchGrupos();
      renderPersonasGrid(state.personas, state.expedientes);
      if (state.activePersonaId === oldId || state.activePersonaId === updated.id) {
        state.activePersonaId = updated.id;
        activePersonaName.textContent = updated.nombre;
        applyAvatarToElement(activePersonaAvatar, updated);
      }
      closeAvatarModal();
      showToast(nameChanged ? 'Perfil actualizado.' : nextValue ? 'Avatar actualizado.' : 'Avatar restablecido.');
    } catch (err) {
      showToast(err.message || 'No se pudo guardar el perfil.', 'error');
    } finally {
      saveBtn.disabled = false;
    }
  });

  // Add Persona Flow
  document.getElementById('btnClosePersonaModal').addEventListener('click', () => closeAddPersonaModal());
  document.getElementById('btnCancelPersonaModal').addEventListener('click', () => closeAddPersonaModal());
  personaBackdrop.addEventListener('click', () => closeAddPersonaModal());

  addPersonaForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const formData = new FormData(addPersonaForm);
    const nombre = String(formData.get('nombre') || '').trim();
    if (!nombre) return;

    const created = await createPersona({
      nombre,
      rol: formData.get('rol')
    });
    state.personas = fetchPersonas();
    renderPersonasGrid(state.personas, state.expedientes);
    closeAddPersonaModal();
    showToast(`Encargado "${created.nombre}" agregado`);
  });

  // Switch Persona Dropdown, Top-left Brand Back Button & Mode Selector
  btnSwitchPersona?.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePersonaDropdown();
  });

  personaDropdownList?.addEventListener('click', (e) => {
    const itemBtn = e.target.closest('[data-switch-persona-id]');
    if (!itemBtn) return;
    const targetId = itemBtn.dataset.switchPersonaId;
    closePersonaDropdown();
    if (targetId && targetId !== state.activePersonaId) {
      enterWorkspace(targetId);
    }
  });

  document.addEventListener('click', (e) => {
    if (isPersonaDropdownOpen() && personaSwitcher && !personaSwitcher.contains(e.target)) {
      closePersonaDropdown();
    }
  });

  document.getElementById('btnBrandBack').addEventListener('click', () => returnToWelcome());
  document.getElementById('btnBrandTitleBack').addEventListener('click', () => returnToWelcome());

  btnModeRead.addEventListener('click', () => {
    if (!state.editorMode) return;
    state.editorMode = false;
    clearEditorUnlockedSession();
    refreshWorkspace();
    showToast('Modo Lectura activado');
  });

  btnModeEdit.addEventListener('click', () => {
    if (state.editorMode) return;
    const persona = state.personas.find((p) => p.id === state.activePersonaId);
    const expectedPin = getEditorPinForPersona(persona);
    if (!expectedPin) {
      state.editorMode = true;
      setEditorUnlockedInSession(state.activePersonaId);
      refreshWorkspace();
      showToast('Modo Editor activado');
      return;
    }
    openEditorPinModal();
  });

  document.getElementById('btnCloseEditorPinModal').addEventListener('click', () => closeEditorPinModal());
  document.getElementById('btnCancelEditorPin').addEventListener('click', () => closeEditorPinModal());
  editorPinBackdrop.addEventListener('click', () => closeEditorPinModal());

  editorPinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const persona = state.personas.find((p) => p.id === state.activePersonaId);
    const expectedPin = getEditorPinForPersona(persona);
    const enteredPin = editorPinInput.value.trim();

    if (enteredPin !== expectedPin) {
      editorPinError.classList.remove('hidden');
      triggerInputShake(editorPinInput);
      editorPinInput.focus();
      editorPinInput.select();
      return;
    }

    state.editorMode = true;
    setEditorUnlockedInSession(state.activePersonaId);
    closeEditorPinModal();
    refreshWorkspace();
    showToast('Modo Editor activado');
  });

  // Delete Persona Modal Flow (PIN protegido)
  document.getElementById('btnCloseDeletePersonaModal').addEventListener('click', () => closeDeletePersonaModal());
  document.getElementById('btnCancelDeletePersona').addEventListener('click', () => closeDeletePersonaModal());
  deletePersonaBackdrop.addEventListener('click', () => closeDeletePersonaModal());

  deletePersonaForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.pendingDeletePersonaId) return;

    const pin = deletePersonaPin.value.trim();
    if (pin !== DELETE_PROFILE_PIN) {
      deletePersonaError.classList.remove('hidden');
      triggerInputShake(deletePersonaPin);
      deletePersonaPin.focus();
      deletePersonaPin.select();
      return;
    }

    btnConfirmDeletePersona.disabled = true;
    btnConfirmDeletePersona.textContent = 'Eliminando...';
    try {
      const result = await deletePersona(state.pendingDeletePersonaId);
      state.personas = result.personas;
      state.expedientes = result.expedientes;
      renderPersonasGrid(state.personas, state.expedientes);
      closeDeletePersonaModal();
      showToast('Perfil y expedientes eliminados');
    } catch (err) {
      console.error(err);
      showToast('Error al eliminar perfil');
    } finally {
      btnConfirmDeletePersona.disabled = false;
      btnConfirmDeletePersona.textContent = 'Eliminar';
    }
  });

  // Sidebar Navigation & Mobile Toggle
  document.getElementById('btnToggleSidebar').addEventListener('click', openSidebarMobile);
  sidebarBackdrop.addEventListener('click', closeSidebarMobile);

  sidebarNav.addEventListener('click', (e) => {
    if (e.target.closest('#btnAddGrupo')) {
      openAddGrupoModal();
      return;
    }
    const grupoBtn = e.target.closest('[data-grupo]');
    if (grupoBtn) {
      state.activeGrupo = grupoBtn.dataset.grupo;
      state.especialidad = 'Todas';
      closeSidebarMobile();
      refreshWorkspace();
      return;
    }
    const btn = e.target.closest('[data-especialidad]');
    if (!btn) return;
    state.activeGrupo = null;
    state.especialidad = btn.dataset.especialidad;
    closeSidebarMobile();
    refreshWorkspace();
  });

  // Add Grupo Modal Flow
  document.getElementById('btnCloseGrupoModal').addEventListener('click', () => closeAddGrupoModal());
  document.getElementById('btnCancelGrupoModal').addEventListener('click', () => closeAddGrupoModal());
  grupoBackdrop.addEventListener('click', () => closeAddGrupoModal());

  addGrupoForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.editorMode) return;
    const nombre = grupoNombreInput.value.trim();
    if (!nombre) return;

    const createdName = await createGrupo(nombre, state.activePersonaId);
    state.grupos = fetchGrupos();
    if (createdName) {
      state.activeGrupo = createdName;
      state.especialidad = 'Todas';
    }
    refreshWorkspace();
    closeAddGrupoModal();
    showToast(`Sección "${createdName || nombre}" agregada`);
  });

  // Search
  searchInput.addEventListener('input', (e) => {
    state.search = e.target.value;
    btnClearSearch.classList.toggle('hidden', !state.search);
    refreshWorkspace();
  });

  btnClearSearch.addEventListener('click', () => {
    searchInput.value = '';
    state.search = '';
    btnClearSearch.classList.add('hidden');
    refreshWorkspace();
    searchInput.focus();
  });

  // Segmented Control
  segmentButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      segmentButtons.forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      state.filter = btn.dataset.filter;
      refreshWorkspace();
    });
  });

  // Open Create Modal
  document.getElementById('btnNewExpediente').addEventListener('click', openCreateModal);
  document.getElementById('fabMobile').addEventListener('click', openCreateModal);

  // Close Wide Modal
  document.getElementById('btnCloseModal').addEventListener('click', () => closeExpedienteModal());
  document.getElementById('btnCancelModal').addEventListener('click', () => closeExpedienteModal());
  modalBackdrop.addEventListener('click', () => closeExpedienteModal());

  // Auto-detect Specialty when typing Expediente, Materia or Juzgado
  const handleAutoDetectSpecialty = () => {
    if (state.manualSpecialtyOverride) return;
    const detected = detectEspecialidad(
      fieldExpediente.value,
      fieldMateria.value,
      fieldJuzgado.value
    );
    if (detected && detected !== 'Otros') {
      fieldEspecialidad.value = detected;
      updateModalSpecialtyBadge(detected);
    }
  };

  fieldExpediente.addEventListener('input', () => {
    handleAutoDetectSpecialty();
    updateExpedienteDuplicateWarnings();
  });
  fieldExpediente.addEventListener('paste', () => {
    setTimeout(() => {
      handleAutoDetectSpecialty();
      updateExpedienteDuplicateWarnings();
    }, 0);
  });
  expDupWarnings.addEventListener('click', (e) => {
    const viewBtn = e.target.closest('[data-action="view-duplicate"]');
    if (viewBtn) {
      openEditModal(viewBtn.dataset.id);
    }
  });
  fieldMateria.addEventListener('input', handleAutoDetectSpecialty);
  fieldJuzgado.addEventListener('input', handleAutoDetectSpecialty);

  fieldEspecialidad.addEventListener('change', () => {
    state.manualSpecialtyOverride = true;
    updateModalSpecialtyBadge(fieldEspecialidad.value);
  });

  // Auto-fill today's date when toggling Revisado in Modal
  fieldRevisado.addEventListener('change', () => {
    if (fieldRevisado.checked) {
      fieldFechaRevision.value = getTodayFormatted();
    }
  });

  document.getElementById('btnFechaHoy').addEventListener('click', () => {
    fieldFechaRevision.value = getTodayFormatted();
  });

  // Date mask
  document.querySelectorAll('.date-input').forEach((input) => {
    input.addEventListener('input', (e) => {
      e.target.value = formatDateInputMask(e.target.value);
    });
  });

  // Phone actions inside Modal
  fieldTelefono.addEventListener('input', (e) => {
    updateModalPhoneActions(e.target.value);
  });

  modalCopyPhone.addEventListener('click', () => {
    copyPhoneToClipboard(fieldTelefono.value.trim());
  });

  // Save Create / Edit
  expedienteForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.editorMode) return;
    const payload = {
      id: fieldId.value || undefined,
      encargado: state.activePersonaId || 'gabriel',
      expediente: fieldExpediente.value,
      especialidad: fieldEspecialidad.value,
      materia: fieldMateria.value,
      juzgado_sala: fieldJuzgado.value,
      especialista_legal: fieldEspecialista.value,
      grupo: fieldGrupo.value,
      demandante: fieldDemandante.value,
      demandado: fieldDemandado.value,
      patrocinado: getPatrocinadoSelection(),
      telefono_demandante: fieldTelefono.value,
      revisado: fieldRevisado.checked,
      pendiente: fieldPendiente.checked,
      archivado: fieldArchivado.checked,
      fecha_revision: fieldFechaRevision.value,
      ultima_resolucion: fieldUltimaRes.value,
      fecha_ultima: fieldFechaUltima.value,
      notas: fieldNotas.value
    };

    try {
      if (state.editingId) {
        const res = await updateExpediente(payload);
        const updated = res.record;
        const idx = state.expedientes.findIndex((exp) => exp.id === updated.id);
        if (idx !== -1) state.expedientes[idx] = updated;
        refreshWorkspace();
        closeExpedienteModal();
        applySyncFeedback(res, 'Cambios guardados');
      } else {
        const res = await createExpediente(payload);
        state.expedientes.unshift(res.record);
        refreshWorkspace();
        closeExpedienteModal();
        applySyncFeedback(res, 'Expediente agregado');
      }
    } catch (err) {
      console.error(err);
      showToast('Error al guardar expediente');
    }
  });

  // Delete inside Modal
  btnAskDelete.addEventListener('click', () => {
    btnAskDelete.classList.add('hidden');
    deleteConfirm.classList.remove('hidden');
  });

  btnCancelDelete.addEventListener('click', resetDeleteConfirmation);

  btnConfirmDelete.addEventListener('click', async () => {
    if (!state.editorMode || !state.editingId) return;
    const idToDelete = state.editingId;
    try {
      const res = await deleteExpediente(idToDelete);
      state.expedientes = state.expedientes.filter((exp) => exp.id !== idToDelete);
      refreshWorkspace();
      closeExpedienteModal();
      applySyncFeedback(res, 'Expediente eliminado');
    } catch (err) {
      console.error(err);
      showToast('Error al eliminar expediente');
    }
  });

  // Import Excel Triggers
  document.getElementById('btnImportExcel').addEventListener('click', openImportModal);
  document.getElementById('btnEmptyImport').addEventListener('click', openImportModal);
  document.getElementById('btnEmptyNew').addEventListener('click', openCreateModal);
  document.getElementById('btnCloseImportModal').addEventListener('click', () => closeImportModal());
  document.getElementById('btnCancelImportModal').addEventListener('click', () => closeImportModal());
  importBackdrop.addEventListener('click', () => closeImportModal());

  dropZone.addEventListener('click', () => excelFileInput.click());
  dropZone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      excelFileInput.click();
    }
  });
  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('is-dragover');
  });
  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('is-dragover');
  });
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('is-dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) handleExcelFileSelected(file);
  });

  excelFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleExcelFileSelected(file);
  });

  importSheetSelect.addEventListener('change', (e) => {
    updateImportSelection(e.target.value);
  });

  btnToggleSort.addEventListener('click', () => {
    state.sortMode = state.sortMode === 'completeness' ? 'original' : 'completeness';
    sortToggleLabel.textContent =
      state.sortMode === 'completeness' ? 'Más completos primero' : 'Orden original';
    refreshWorkspace();
  });

  btnConfirmImport.addEventListener('click', async () => {
    if (!state.pendingImportRecords.length) return;
    const mode = document.querySelector('input[name="importMode"]:checked')?.value || 'skip';
    const { newCount } = analyzeImportDuplicates(state.pendingImportRecords, getPersonaExpedientes());
    const count = mode === 'skip' ? newCount : state.pendingImportRecords.length;

    btnConfirmImport.disabled = true;
    btnConfirmImport.textContent = 'Importando...';
    try {
      state.expedientes = await bulkImportExpedientes(state.pendingImportRecords, {
        personaId: state.activePersonaId || 'gabriel',
        mode
      });
      refreshWorkspace();
      closeImportModal();
      const baseMsg =
        mode === 'skip' && count === 0
          ? 'No hubo expedientes nuevos por importar (duplicados omitidos)'
          : count === 1
            ? 'Se importó 1 expediente correctamente'
            : `Se importaron ${count} expedientes correctamente`;
      const syncMode = getSyncState().mode;
      const fullMsg =
        syncMode === 'pending' || syncMode === 'error'
          ? `${baseMsg} (pendiente de sincronizar)`
          : baseMsg;

      showToast(fullMsg, {
        duration: 15000,
        actionLabel: 'Deshacer',
        onAction: async () => {
          try {
            const undoRes = await undoLastImport();
            state.expedientes = undoRes.records;
            refreshWorkspace();
            showToast('Se deshizo la última importación');
          } catch (undoErr) {
            console.error(undoErr);
            showToast(undoErr.message || 'No se pudo deshacer la importación');
          }
        }
      });
    } catch (err) {
      console.error(err);
      showToast('Error al importar expedientes');
      btnConfirmImport.disabled = false;
      btnConfirmImport.textContent = `Importar (${state.pendingImportRecords.length})`;
    }
  });

  // Full Backup & Restore Triggers
  btnDownloadBackup.addEventListener('click', downloadFullBackupFile);
  btnOpenRestoreBackup.addEventListener('click', openRestoreBackupModal);
  document.getElementById('btnCloseRestoreBackupModal').addEventListener('click', () => closeRestoreBackupModal());
  document.getElementById('btnCancelRestoreBackup').addEventListener('click', () => closeRestoreBackupModal());
  restoreBackupBackdrop.addEventListener('click', () => closeRestoreBackupModal());

  // Admin Panel Triggers
  document.getElementById('btnOpenAdminWelcome')?.addEventListener('click', openAdminPanelModal);
  document.getElementById('btnOpenAdminTopbar')?.addEventListener('click', openAdminPanelModal);
  document.getElementById('btnCloseAdminPanel')?.addEventListener('click', () => closeAdminPanelModal());
  document.getElementById('btnCancelAdminPin')?.addEventListener('click', () => closeAdminPanelModal());
  document.getElementById('btnDoneAdminPanel')?.addEventListener('click', () => closeAdminPanelModal());
  adminPanelBackdrop?.addEventListener('click', () => closeAdminPanelModal());

  adminPinForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const entered = adminPinInput?.value.trim() || '';
    if (entered !== ADMIN_PIN) {
      adminPinError?.classList.remove('hidden');
      if (adminPinInput) {
        triggerInputShake(adminPinInput);
        adminPinInput.focus();
        adminPinInput.select();
      }
      return;
    }
    adminUnlockedInSession = true;
    showAdminControlsView();
  });

  const handleAdminToggleChange = () => {
    const filterWasActive = state.filter !== 'todos';
    const next = {
      showSortToggle: Boolean(adminToggleSort?.checked),
      showDriveConfig: Boolean(adminToggleDrive?.checked),
      showEstadoCol: Boolean(adminToggleEstado?.checked)
    };
    saveAdminSettings(next);
    applyAdminSettings(next);
    if (!next.showEstadoCol && filterWasActive) {
      refreshWorkspace();
    }
  };
  adminToggleSort?.addEventListener('change', handleAdminToggleChange);
  adminToggleDrive?.addEventListener('change', handleAdminToggleChange);
  adminToggleEstado?.addEventListener('change', handleAdminToggleChange);

  restoreBackupFile.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    pendingRestorePayload = null;
    restoreFileSummary.classList.add('hidden');
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || !Array.isArray(parsed.personas) || !Array.isArray(parsed.expedientes)) {
        throw new Error('Formato inválido');
      }
      pendingRestorePayload = parsed;
      restoreFileSummary.textContent = `Archivo listo: ${parsed.personas.length} perfiles y ${parsed.expedientes.length} expedientes.`;
      restoreFileSummary.classList.remove('hidden');
    } catch {
      showToast('El archivo seleccionado no es un respaldo válido');
      restoreBackupFile.value = '';
    }
  });

  restoreBackupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!pendingRestorePayload) {
      showToast('Selecciona un archivo de respaldo válido primero');
      return;
    }
    const pin = restoreBackupPin.value.trim();
    if (pin !== DELETE_PROFILE_PIN) {
      restoreBackupError.classList.remove('hidden');
      triggerInputShake(restoreBackupPin);
      restoreBackupPin.focus();
      restoreBackupPin.select();
      return;
    }

    btnConfirmRestoreBackup.disabled = true;
    btnConfirmRestoreBackup.textContent = 'Restaurando...';
    try {
      const restored = await restoreFromBackupPayload(pendingRestorePayload);
      state.personas = restored.personas;
      state.grupos = restored.grupos;
      state.expedientes = restored.expedientes;
      renderPersonasGrid(state.personas, state.expedientes);
      closeRestoreBackupModal();
      showToast('Respaldo restaurado correctamente');
    } catch (err) {
      console.error(err);
      showToast(err.message || 'Error al restaurar el respaldo');
    } finally {
      btnConfirmRestoreBackup.disabled = false;
      btnConfirmRestoreBackup.textContent = 'Restaurar';
    }
  });

  // Actuaciones (Resoluciones & Escritos) Modal Triggers
  document.getElementById('btnCloseActuacionesModal').addEventListener('click', () => closeActuacionesModal());
  actuacionesBackdrop.addEventListener('click', () => closeActuacionesModal());

  actuacionesTabBar.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('[data-act-tab]');
    if (!tabBtn) return;
    const nextTab = tabBtn.dataset.actTab === 'escritos' ? 'escritos' : 'resoluciones';
    if (actuacionesState.tab === nextTab) return;
    actuacionesState.tab = nextTab;
    resetActuacionForm();
    renderActuacionesModal();
  });

  btnActFechaHoy.addEventListener('click', () => {
    actFechaInput.value = getTodayFormatted();
  });

  btnCancelActEdit.addEventListener('click', () => {
    resetActuacionForm();
  });

  actuacionForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.editorMode || !actuacionesState.expedienteId) return;
    const idx = state.expedientes.findIndex((exp) => exp.id === actuacionesState.expedienteId);
    if (idx === -1) return;

    const titulo = actTituloInput.value.trim();
    const fecha = actFechaInput.value.trim();
    const sumilla = actSumillaInput.value.trim();
    if (!titulo) {
      actTituloInput.focus();
      return;
    }

    const currentItem = state.expedientes[idx];
    const isEscritos = actuacionesState.tab === 'escritos';

    let finalArchivo = actuacionesState.existingArchivo || null;
    if (actuacionesState.pendingFile) {
      if (!isDriveConfigured()) {
        showToast('Configura primero la URL de Google Drive para subir archivos');
        openDriveConfigModal();
        return;
      }

      const prevBtnText = btnSubmitActuacion.textContent;
      btnSubmitActuacion.disabled = true;
      btnSubmitActuacion.textContent = 'Subiendo a Drive...';
      try {
        finalArchivo = await uploadActuacionFile({
          file: actuacionesState.pendingFile,
          expediente: currentItem.expediente || '',
          tipo: isEscritos ? 'escritos' : 'resoluciones',
          titulo
        });
      } catch (uploadErr) {
        console.error(uploadErr);
        showToast(uploadErr.message || 'No se pudo subir el archivo a Google Drive');
        btnSubmitActuacion.disabled = false;
        btnSubmitActuacion.textContent = prevBtnText;
        return;
      }
      btnSubmitActuacion.disabled = false;
      btnSubmitActuacion.textContent = prevBtnText;
    }

    // Si al editar se reemplazó o quitó el archivo anterior, enviarlo a la papelera de Drive
    if (
      actuacionesState.originalArchivoId &&
      actuacionesState.originalArchivoId !== (finalArchivo?.fileId || '')
    ) {
      trashActuacionFile(actuacionesState.originalArchivoId);
    }

    const currentList = isEscritos
      ? [...(Array.isArray(currentItem.escritos) ? currentItem.escritos : [])]
      : getEffectiveResoluciones(currentItem).map((entry) => ({
          id: entry.isLegacy ? generateId() : entry.id,
          titulo: entry.titulo,
          fecha: entry.fecha || '',
          sumilla: entry.sumilla || '',
          ...(entry.archivo ? { archivo: entry.archivo } : {})
        }));

    const buildEntry = (id) => {
      const next = { id, titulo, fecha, sumilla };
      if (finalArchivo) next.archivo = finalArchivo;
      return next;
    };

    const wasEditing = Boolean(actuacionesState.editingEntryId);
    if (wasEditing) {
      const targetId = actuacionesState.editingEntryId;
      const editIdx =
        targetId === '__legacy__'
          ? 0
          : currentList.findIndex((entry) => entry.id === targetId);
      if (editIdx !== -1) {
        currentList[editIdx] = buildEntry(currentList[editIdx].id);
      } else {
        currentList.unshift(buildEntry(generateId()));
      }
    } else {
      currentList.unshift(buildEntry(generateId()));
    }

    const updated = {
      ...currentItem,
      ...(isEscritos
        ? { escritos: currentList }
        : {
            resoluciones: currentList,
            ultima_resolucion: currentList[0]?.titulo || '',
            fecha_ultima: currentList[0]?.fecha || ''
          })
    };

    state.expedientes[idx] = updated;
    resetActuacionForm();
    refreshWorkspace();

    try {
      const res = await updateExpediente(updated);
      if (res?.record) {
        const pos = state.expedientes.findIndex((exp) => exp.id === res.record.id);
        if (pos !== -1) state.expedientes[pos] = res.record;
      }
      refreshWorkspace();
      applySyncFeedback(
        res,
        wasEditing
          ? isEscritos
            ? 'Escrito actualizado'
            : 'Resolución actualizada'
          : isEscritos
            ? 'Escrito agregado'
            : 'Resolución agregada'
      );
    } catch (err) {
      console.error(err);
      showToast('Error al guardar actuación');
    }
  });

  // Actuaciones File Upload & Drive Config Events
  btnChooseActFile?.addEventListener('click', () => {
    actFileInput?.click();
  });

  actFileInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      showToast('El archivo supera el límite de 20 MB');
      actFileInput.value = '';
      return;
    }
    actuacionesState.pendingFile = file;
    // Si el título está vacío, sugerir el nombre del archivo sin extensión
    if (!actTituloInput.value.trim()) {
      actTituloInput.value = file.name.replace(/\.[^.]+$/, '');
    }
    renderActFileSelection();
  });

  btnRemoveActFile?.addEventListener('click', () => {
    actuacionesState.pendingFile = null;
    actuacionesState.existingArchivo = null;
    if (actFileInput) actFileInput.value = '';
    renderActFileSelection();
  });

  btnOpenDriveConfig?.addEventListener('click', openDriveConfigModal);
  btnDriveHintConfig?.addEventListener('click', openDriveConfigModal);
  document.getElementById('btnCloseDriveConfig')?.addEventListener('click', closeDriveConfigModal);
  document.getElementById('btnCancelDriveConfig')?.addEventListener('click', closeDriveConfigModal);
  driveConfigBackdrop?.addEventListener('click', closeDriveConfigModal);

  btnTestDriveConfig?.addEventListener('click', async () => {
    const url = driveScriptUrlInput.value.trim();
    const secret = driveScriptSecretInput.value.trim();
    btnTestDriveConfig.disabled = true;
    btnTestDriveConfig.textContent = 'Probando...';
    updateDriveConfigBanner('pending', 'Conectando con Google Drive...');
    try {
      await testDriveConnection({ url, secret });
      updateDriveConfigBanner('synced', 'Conexión exitosa con Google Drive');
      showToast('Conexión exitosa con Google Drive');
    } catch (err) {
      updateDriveConfigBanner('error', err.message || 'No se pudo conectar');
      showToast(err.message || 'No se pudo conectar con Google Drive');
    } finally {
      btnTestDriveConfig.disabled = false;
      btnTestDriveConfig.textContent = 'Probar conexión';
    }
  });

  driveConfigForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const url = driveScriptUrlInput.value.trim();
    const secret = driveScriptSecretInput.value.trim();
    saveDriveConfig({ url, secret });
    updateDriveStatusIndicator();
    closeDriveConfigModal();
    showToast('Configuración de Google Drive guardada');
  });

  // Document Viewer Modal Events
  document.getElementById('btnCloseDocViewer')?.addEventListener('click', closeDocViewerModal);
  docViewerBackdrop?.addEventListener('click', closeDocViewerModal);
  docViewerFrame?.addEventListener('load', () => {
    docViewerLoading?.classList.add('hidden');
  });

  actuacionesList.addEventListener('click', async (e) => {
    if (!actuacionesState.expedienteId) return;
    const idx = state.expedientes.findIndex((exp) => exp.id === actuacionesState.expedienteId);
    if (idx === -1) return;

    const previewBtn = e.target.closest('[data-action="preview-actuacion-file"]');
    if (previewBtn) {
      const entryId = previewBtn.dataset.entryId;
      const currentItem = state.expedientes[idx];
      const list =
        actuacionesState.tab === 'escritos'
          ? Array.isArray(currentItem.escritos)
            ? currentItem.escritos
            : []
          : getEffectiveResoluciones(currentItem);
      const entry = list.find((item) => item.id === entryId);
      if (entry?.archivo?.previewUrl) {
        openDocViewerModal(entry, currentItem.expediente || '');
      }
      return;
    }

    if (!state.editorMode) return;

    const editBtn = e.target.closest('[data-action="edit-actuacion"]');
    if (editBtn) {
      const entryId = editBtn.dataset.entryId;
      const currentItem = state.expedientes[idx];
      const list =
        actuacionesState.tab === 'escritos'
          ? Array.isArray(currentItem.escritos)
            ? currentItem.escritos
            : []
          : getEffectiveResoluciones(currentItem);
      const entry = list.find((item) => item.id === entryId);
      if (!entry) return;

      actuacionesState.editingEntryId = entry.id;
      actuacionesState.pendingFile = null;
      actuacionesState.existingArchivo = entry.archivo ? { ...entry.archivo } : null;
      actuacionesState.originalArchivoId = entry.archivo?.fileId || '';
      if (actFileInput) actFileInput.value = '';
      actTituloInput.value = entry.titulo || '';
      actFechaInput.value = entry.fecha || '';
      actSumillaInput.value = entry.sumilla || '';
      btnCancelActEdit.classList.remove('hidden');
      btnSubmitActuacion.textContent = 'Guardar cambios';
      renderActFileSelection();
      actTituloInput.focus();
      return;
    }

    const delBtn = e.target.closest('[data-action="delete-actuacion"]');
    if (delBtn) {
      const entryId = delBtn.dataset.entryId;
      const currentItem = state.expedientes[idx];
      const isEscritos = actuacionesState.tab === 'escritos';
      const sourceList = isEscritos
        ? Array.isArray(currentItem.escritos)
          ? currentItem.escritos
          : []
        : getEffectiveResoluciones(currentItem);
      const removedEntry = sourceList.find((item) => item.id === entryId);
      if (removedEntry?.archivo?.fileId) {
        trashActuacionFile(removedEntry.archivo.fileId);
      }

      const nextList = isEscritos
        ? sourceList.filter((item) => item.id !== entryId)
        : sourceList
            .filter((item) => item.id !== entryId)
            .map((entry) => ({
              id: entry.isLegacy ? generateId() : entry.id,
              titulo: entry.titulo,
              fecha: entry.fecha || '',
              sumilla: entry.sumilla || '',
              ...(entry.archivo ? { archivo: entry.archivo } : {})
            }));

      if (actuacionesState.editingEntryId === entryId) {
        resetActuacionForm();
      }

      const updated = {
        ...currentItem,
        ...(isEscritos
          ? { escritos: nextList }
          : {
              resoluciones: nextList,
              ultima_resolucion: nextList[0]?.titulo || '',
              fecha_ultima: nextList[0]?.fecha || ''
            })
      };

      state.expedientes[idx] = updated;
      refreshWorkspace();

      try {
        const res = await updateExpediente(updated);
        if (res?.record) {
          const pos = state.expedientes.findIndex((exp) => exp.id === res.record.id);
          if (pos !== -1) state.expedientes[pos] = res.record;
        }
        refreshWorkspace();
        applySyncFeedback(res, isEscritos ? 'Escrito eliminado' : 'Resolución eliminada');
      } catch (err) {
        console.error(err);
        showToast('Error al eliminar actuación');
      }
    }
  });

  // Duplicates Scanner Triggers
  btnDuplicatesPill.addEventListener('click', openDuplicatesModal);
  document.getElementById('btnCloseDuplicatesModal').addEventListener('click', () => closeDuplicatesModal());
  duplicatesBackdrop.addEventListener('click', () => closeDuplicatesModal());

  duplicatesListContainer.addEventListener('click', async (e) => {
    const delBtn = e.target.closest('[data-action="delete-dup-copy"]');
    if (!delBtn || !state.editorMode) return;
    const idToDelete = delBtn.dataset.id;
    const { groups } = findDuplicateGroups(getPersonaExpedientes());
    const parentGroup = groups.find((g) => g.items.some((i) => i.id === idToDelete));
    if (!parentGroup || parentGroup.items.length <= 1) {
      showToast('Debe conservarse al menos una copia del expediente');
      return;
    }

    delBtn.disabled = true;
    delBtn.textContent = 'Eliminando...';
    try {
      const res = await deleteExpediente(idToDelete);
      state.expedientes = state.expedientes.filter((exp) => exp.id !== idToDelete);
      refreshWorkspace();
      applySyncFeedback(res, 'Copia duplicada eliminada');
    } catch (err) {
      console.error(err);
      showToast('Error al eliminar copia');
      delBtn.disabled = false;
      delBtn.textContent = 'Eliminar copia';
    }
  });

  btnCleanAllDuplicates.addEventListener('click', async () => {
    if (!state.editorMode) return;
    const { groups } = findDuplicateGroups(getPersonaExpedientes());
    const idsToDelete = groups.flatMap((g) => g.items.slice(1).map((item) => item.id));
    if (!idsToDelete.length) return;

    btnCleanAllDuplicates.disabled = true;
    btnCleanAllDuplicates.textContent = 'Limpiando...';
    try {
      const res = await deleteMultipleExpedientes(idsToDelete);
      state.expedientes = res.records || state.expedientes.filter((exp) => !idsToDelete.includes(exp.id));
      refreshWorkspace();
      const count = idsToDelete.length;
      applySyncFeedback(
        res,
        count === 1 ? 'Se eliminó 1 copia duplicada' : `Se eliminaron ${count} copias duplicadas`
      );
    } catch (err) {
      console.error(err);
      showToast('Error al limpiar duplicados');
    } finally {
      btnCleanAllDuplicates.disabled = false;
      btnCleanAllDuplicates.textContent = 'Limpiar todos (conservar el más completo)';
    }
  });

  // Clear List Triggers
  document.getElementById('btnClearList').addEventListener('click', openClearModal);
  document.getElementById('btnCloseClearModal').addEventListener('click', () => closeClearModal());
  document.getElementById('btnCancelClearModal').addEventListener('click', () => closeClearModal());
  clearBackdrop.addEventListener('click', () => closeClearModal());

  document.getElementById('btnConfirmClearList').addEventListener('click', async () => {
    try {
      state.expedientes = await clearExpedientesForPersona(state.activePersonaId || 'gabriel');
      state.especialidad = 'Todas';
      refreshWorkspace();
      closeClearModal();
      const syncMode = getSyncState().mode;
      showToast(
        syncMode === 'pending' || syncMode === 'error'
          ? 'Lista vaciada localmente (pendiente de sincronizar)'
          : 'Lista vaciada correctamente'
      );
    } catch (err) {
      console.error(err);
      showToast('Error al vaciar la lista');
    }
  });

  // Table & Mobile Card interactions
  setupListInteractions(document.getElementById('tableBody'));
  setupListInteractions(document.getElementById('mobileCards'));

  // Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (aiPanel && !aiPanel.classList.contains('hidden')) {
        closeAiPanel();
        return;
      }
      if (isPersonaDropdownOpen()) {
        closePersonaDropdown();
        return;
      }
      if (!expedienteModal.classList.contains('hidden')) closeExpedienteModal();
      if (!addPersonaModal.classList.contains('hidden')) closeAddPersonaModal();
      if (!importModal.classList.contains('hidden')) closeImportModal();
      if (!clearListModal.classList.contains('hidden')) closeClearModal();
      if (!deletePersonaModal.classList.contains('hidden')) closeDeletePersonaModal();
      if (!addGrupoModal.classList.contains('hidden')) closeAddGrupoModal();
      if (!editorPinModal.classList.contains('hidden')) closeEditorPinModal();
      if (!avatarModal.classList.contains('hidden')) closeAvatarModal();
      if (!duplicatesModal.classList.contains('hidden')) closeDuplicatesModal();
      if (!restoreBackupModal.classList.contains('hidden')) closeRestoreBackupModal();
      if (!docViewerModal.classList.contains('hidden')) {
        closeDocViewerModal();
        return;
      }
      if (!driveConfigModal.classList.contains('hidden')) {
        closeDriveConfigModal();
        return;
      }
      if (!actuacionesModal.classList.contains('hidden')) closeActuacionesModal();
      if (adminPanelModal && !adminPanelModal.classList.contains('hidden')) closeAdminPanelModal();
    }
  });

  // Asistente IA Flotante
  if (aiFab) {
    aiFab.addEventListener('click', () => {
      if (aiState.open) {
        closeAiPanel();
      } else {
        openAiPanel();
      }
    });
  }

  if (btnAiClose) {
    btnAiClose.addEventListener('click', () => closeAiPanel());
  }

  if (btnAiClear) {
    btnAiClear.addEventListener('click', () => {
      if (!state.activePersonaId || aiState.loading) return;
      aiState.messages = [];
      saveAiHistory(state.activePersonaId);
      renderAiMessages();
    });
  }

  if (aiContextTrigger) {
    aiContextTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      setAiContextOpen(!aiState.contextOpen);
    });
  }

  if (btnAiAttach) {
    btnAiAttach.addEventListener('click', (e) => {
      e.stopPropagation();
      setAiContextOpen(!aiState.contextOpen);
    });
  }

  if (aiContextListbox) {
    aiContextListbox.addEventListener('click', (e) => {
      const opt = e.target.closest('[role="option"]');
      if (!opt) return;
      aiState.focusedExpedienteId = String(opt.dataset.value || '');
      refreshAiContextOptions();
      setAiContextOpen(false);
      if (aiState.open) {
        renderAiMessages();
      }
    });
  }

  document.addEventListener('click', (e) => {
    if (aiState.contextOpen && aiContextDropdown && !aiContextDropdown.contains(e.target) && e.target !== btnAiAttach) {
      setAiContextOpen(false);
    }
  });

  if (aiInput) {
    aiInput.addEventListener('input', () => {
      aiInput.style.height = 'auto';
      aiInput.style.height = `${Math.min(aiInput.scrollHeight, 104)}px`;
      syncAiSendDisabled();
    });

    aiInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (!aiState.loading && aiInput.value.trim()) {
          submitAiPrompt(aiInput.value);
        }
      }
    });
  }

  if (aiChatForm) {
    aiChatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!aiState.loading && aiInput && aiInput.value.trim()) {
        submitAiPrompt(aiInput.value);
      }
    });
  }

  if (aiMessages) {
    aiMessages.addEventListener('click', async (e) => {
      const quickBtn = e.target.closest('[data-ai-quick]');
      if (quickBtn) {
        submitAiPrompt(quickBtn.dataset.aiQuick);
        return;
      }

      const copyBtn = e.target.closest('[data-ai-copy]');
      if (copyBtn) {
        const msg = aiState.messages[Number(copyBtn.dataset.aiCopy)];
        if (msg?.text) {
          try {
            await navigator.clipboard.writeText(msg.text);
            showToast('Respuesta copiada');
          } catch {
            showToast('No se pudo copiar al portapapeles.', 'error');
          }
        }
        return;
      }

      const saveBtn = e.target.closest('[data-ai-save-escrito]');
      if (saveBtn) {
        saveBtn.disabled = true;
        try {
          await saveAiDraftToEscritos(
            Number(saveBtn.dataset.aiSaveEscrito),
            saveBtn.dataset.aiExpId
          );
        } finally {
          saveBtn.disabled = false;
        }
      }
    });
  }

  // Android / Mobile Bottom Bar
  const btnMobileNavSidebar = document.getElementById('btnMobileNavSidebar');
  const btnMobileNavPending = document.getElementById('btnMobileNavPending');
  const btnMobileNavNew = document.getElementById('btnMobileNavNew');
  const btnMobileNavAi = document.getElementById('btnMobileNavAi');

  if (btnMobileNavSidebar) {
    btnMobileNavSidebar.addEventListener('click', () => openSidebarMobile());
  }
  if (btnMobileNavPending) {
    btnMobileNavPending.addEventListener('click', () => {
      state.filter = state.filter === 'pendientes' ? 'todos' : 'pendientes';
      btnMobileNavPending.classList.toggle('is-active', state.filter === 'pendientes');
      segmentButtons.forEach((b) => {
        const active = b.dataset.filter === state.filter;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      refreshWorkspace();
    });
  }
  if (btnMobileNavNew) {
    btnMobileNavNew.addEventListener('click', () => {
      if (!state.editorMode) {
        showToast('Activa el Modo Editor para crear expedientes.', 'error');
        return;
      }
      openCreateModal();
    });
  }
  if (btnMobileNavAi) {
    btnMobileNavAi.addEventListener('click', () => {
      if (aiState.open) {
        closeAiPanel();
      } else {
        openAiPanel();
      }
    });
  }

  // Browser Back / Forward navigation (popstate)
  window.addEventListener('popstate', (e) => {
    const nextState = e.state;
    closeAllModalsSilently();

    if (nextState?.view === 'workspace' && nextState.personaId) {
      if (state.activePersonaId !== nextState.personaId) {
        enterWorkspace(nextState.personaId, { skipHistory: true });
      }
      return;
    }

    if (state.activePersonaId) {
      returnToWelcome({ skipHistory: true });
    }
  });
}

// Init
applyAdminSettings();
initMotionEngine();
subscribeSyncStatus(updateSyncUi);
bindEvents();
loadData();
playWelcomeChoreography();
startAutoSyncLoop();