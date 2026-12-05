import {
  DEFAULT_WORKER_URL,
  buildMagicShareLink,
  bulkImportExpedientes,
  clearCloudConfig,
  clearExpedientesForPersona,
  consumeMagicKeyFromUrl,
  createExpediente,
  createPersona,
  deleteExpediente,
  deletePersona,
  fetchPersonas,
  getCachedExpedientes,
  getCloudConfig,
  getSyncState,
  isCloudMode,
  subscribeSyncStatus,
  syncWithCloud,
  testAndSaveCloudConfig,
  updateExpediente
} from './api.js';
import {
  renderExpedientes,
  renderKpis,
  renderPersonasGrid,
  renderSidebar,
  showToast
} from './ui.js';
import {
  buildWhatsAppUrl,
  detectEspecialidad,
  exportAsCsv,
  exportAsJson,
  exportAsXlsx,
  formatDateInputMask,
  getCompletenessScore,
  getEspecialidadMeta,
  getTodayFormatted,
  parseWorkbookSheets,
  readExcelWorkbook
} from './utils.js';

// PIN de seguridad para eliminar perfiles de encargado desde la pantalla inicial
const DELETE_PROFILE_PIN = '1234';

const state = {
  personas: [],
  activePersonaId: null,
  expedientes: [],
  especialidad: 'Todas',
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
const btnCloudConfig = document.getElementById('btnCloudConfig');
const syncSpinner = document.getElementById('syncSpinner');
const syncStatusText = document.getElementById('syncStatusText');
const btnManualSync = document.getElementById('btnManualSync');
const btnWelcomeCloudConfig = document.getElementById('btnWelcomeCloudConfig');
const welcomeSyncSpinner = document.getElementById('welcomeSyncSpinner');
const welcomeSyncText = document.getElementById('welcomeSyncText');
const btnWelcomeManualSync = document.getElementById('btnWelcomeManualSync');
const activePersonaAvatar = document.getElementById('activePersonaAvatar');
const activePersonaName = document.getElementById('activePersonaName');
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
const fieldDemandante = document.getElementById('field_demandante');
const fieldDemandado = document.getElementById('field_demandado');
const fieldTelefono = document.getElementById('field_telefono_demandante');
const fieldUltimaRes = document.getElementById('field_ultima_resolucion');
const fieldFechaUltima = document.getElementById('field_fecha_ultima');
const fieldFechaRevision = document.getElementById('field_fecha_revision');
const fieldNotas = document.getElementById('field_notas');
const fieldRevisado = document.getElementById('field_revisado');
const fieldPendiente = document.getElementById('field_pendiente');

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

// Clear List Modal Controls
const clearBackdrop = document.getElementById('clearBackdrop');
const clearListModal = document.getElementById('clearListModal');
const clearModalText = document.getElementById('clearModalText');

// Cloud Config Modal Controls
const cloudBackdrop = document.getElementById('cloudBackdrop');
const cloudModal = document.getElementById('cloudModal');
const cloudConfigForm = document.getElementById('cloudConfigForm');
const cloudConnectionInfo = document.getElementById('cloudConnectionInfo');
const modalCloudSummary = document.getElementById('modalCloudSummary');
const btnCopyMagicLink = document.getElementById('btnCopyMagicLink');
const cloudWorkerUrl = document.getElementById('cloud_worker_url');
const cloudApiKey = document.getElementById('cloud_api_key');
const btnToggleApiKey = document.getElementById('btnToggleApiKey');
const btnDisconnectCloud = document.getElementById('btnDisconnectCloud');
const btnSaveCloudConfig = document.getElementById('btnSaveCloudConfig');

// Studio Access Modal Controls (sin enlace mágico)
const studioAccessBackdrop = document.getElementById('studioAccessBackdrop');
const studioAccessModal = document.getElementById('studioAccessModal');
const studioAccessForm = document.getElementById('studioAccessForm');
const studioAccessKey = document.getElementById('studio_access_key');
const studioAccessError = document.getElementById('studioAccessError');
const btnSubmitStudioAccess = document.getElementById('btnSubmitStudioAccess');

// Delete Persona Modal Controls
const deletePersonaBackdrop = document.getElementById('deletePersonaBackdrop');
const deletePersonaModal = document.getElementById('deletePersonaModal');
const deletePersonaTitle = document.getElementById('deletePersonaTitle');
const deletePersonaWarning = document.getElementById('deletePersonaWarning');
const deletePersonaForm = document.getElementById('deletePersonaForm');
const deletePersonaPin = document.getElementById('delete_persona_pin');
const deletePersonaError = document.getElementById('deletePersonaError');
const btnConfirmDeletePersona = document.getElementById('btnConfirmDeletePersona');

const STATUS_CLASSES = ['is-local', 'is-synced', 'is-syncing', 'is-pending', 'is-error'];

function applyStatusClasses(el, mode) {
  if (!el) return;
  el.classList.remove(...STATUS_CLASSES);
  el.classList.add(`is-${mode}`);
}

function formatLastSyncLabel(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function updateSyncUi(syncState) {
  const configured = isCloudMode();
  const isSyncing = syncState.mode === 'syncing';

  applyStatusClasses(btnCloudConfig, syncState.mode);
  const dot = btnCloudConfig.querySelector('.sync-dot');
  if (dot) dot.classList.toggle('hidden', isSyncing);
  syncSpinner.classList.toggle('hidden', !isSyncing);
  syncStatusText.textContent = syncState.message;

  applyStatusClasses(btnWelcomeCloudConfig, syncState.mode);
  const welcomeDot = btnWelcomeCloudConfig.querySelector('.sync-dot');
  if (welcomeDot) welcomeDot.classList.toggle('hidden', isSyncing);
  welcomeSyncSpinner.classList.toggle('hidden', !isSyncing);
  welcomeSyncText.textContent =
    syncState.mode === 'local' ? 'Modo Local · Configurar Nube' : syncState.message;

  [btnManualSync, btnWelcomeManualSync].forEach((btn) => {
    btn.classList.toggle('hidden', !configured);
    btn.classList.toggle('is-spinning', isSyncing);
    btn.disabled = isSyncing;
  });

  applyStatusClasses(cloudConnectionInfo, syncState.mode);
  if (!configured) {
    modalCloudSummary.textContent = 'Sin conexión configurada (Modo Local)';
  } else {
    const timeLabel = formatLastSyncLabel(syncState.lastSyncAt);
    modalCloudSummary.textContent = timeLabel
      ? `${syncState.message} · Última sync: ${timeLabel}`
      : syncState.message;
  }
}

function getPersonaExpedientes() {
  return state.expedientes.filter((item) => item.encargado === state.activePersonaId);
}

function getSpecialtyExpedientes() {
  const personaItems = getPersonaExpedientes();
  if (state.especialidad === 'Todas') return personaItems;
  return personaItems.filter((item) => item.especialidad === state.especialidad);
}

function getFilteredExpedientes() {
  const scoped = getSpecialtyExpedientes();
  const query = state.search.trim().toLowerCase();

  const filtered = scoped.filter((item) => {
    if (state.filter === 'pendientes' && !item.pendiente) return false;
    if (state.filter === 'revisados' && !item.revisado) return false;
    if (state.filter === 'sin_revisar' && item.revisado) return false;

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

function refreshWorkspace() {
  if (!state.activePersonaId) return;
  const persona = state.personas.find((p) => p.id === state.activePersonaId);
  const personaItems = getPersonaExpedientes();
  const specialtyItems = getSpecialtyExpedientes();

  workspaceTitle.textContent =
    state.especialidad === 'Todas' ? 'Todas las especialidades' : state.especialidad;
  workspaceSubtitle.textContent = persona
    ? `Gestionando procesos de ${persona.nombre}`
    : '';

  renderSidebar(personaItems, state.especialidad);
  renderKpis(specialtyItems);
  renderExpedientes(getFilteredExpedientes(), {
    hasAnyInPersona: personaItems.length > 0
  });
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

function closeAllModalsSilently() {
  if (!expedienteModal.classList.contains('hidden')) closeExpedienteModal(true);
  if (!addPersonaModal.classList.contains('hidden')) closeAddPersonaModal(true);
  if (!importModal.classList.contains('hidden')) closeImportModal(true);
  if (!clearListModal.classList.contains('hidden')) closeClearModal(true);
  if (!cloudModal.classList.contains('hidden')) closeCloudModal(true);
  if (!studioAccessModal.classList.contains('hidden')) closeStudioAccessModal(true);
  if (!deletePersonaModal.classList.contains('hidden')) closeDeletePersonaModal(true);
}

function triggerInputShake(inputEl) {
  inputEl.classList.remove('is-shaking');
  void inputEl.offsetWidth;
  inputEl.classList.add('is-shaking');
}

function openCloudModal() {
  const cfg = getCloudConfig();
  cloudWorkerUrl.value = cfg.workerUrl || DEFAULT_WORKER_URL;
  cloudApiKey.value = cfg.apiKey || '';
  cloudApiKey.type = 'password';
  btnToggleApiKey.textContent = 'Ver';
  const configured = isCloudMode();
  btnDisconnectCloud.classList.toggle('hidden', !configured);
  btnCopyMagicLink.classList.toggle('hidden', !configured);

  cloudBackdrop.classList.remove('hidden');
  cloudModal.classList.remove('hidden');
  pushModalHistory('cloud');
  cloudApiKey.focus();
}

function closeCloudModal(silent = false) {
  cloudBackdrop.classList.add('hidden');
  cloudModal.classList.add('hidden');
  if (!silent) popModalHistory('cloud');
}

function openStudioAccessModal() {
  studioAccessForm.reset();
  studioAccessError.classList.add('hidden');
  studioAccessKey.classList.remove('is-shaking');
  studioAccessBackdrop.classList.remove('hidden');
  studioAccessModal.classList.remove('hidden');
  pushModalHistory('studioAccess');
  setTimeout(() => studioAccessKey.focus(), 20);
}

function closeStudioAccessModal(silent = false) {
  studioAccessBackdrop.classList.add('hidden');
  studioAccessModal.classList.add('hidden');
  if (!silent) popModalHistory('studioAccess');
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
  state.especialidad = 'Todas';
  state.filter = 'todos';
  state.search = '';
  searchInput.value = '';
  btnClearSearch.classList.add('hidden');
  segmentButtons.forEach((b) => {
    const isAll = b.dataset.filter === 'todos';
    b.classList.toggle('active', isAll);
    b.setAttribute('aria-selected', String(isAll));
  });

  activePersonaAvatar.textContent = persona.nombre.trim().charAt(0).toUpperCase();
  activePersonaName.textContent = persona.nombre;

  welcomeScreen.classList.add('hidden');
  appShell.classList.remove('hidden');
  refreshWorkspace();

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

  if (!skipHistory && window.history.state?.view === 'workspace' && window.history.state?.fromWelcome) {
    window.history.back();
    return;
  }

  state.activePersonaId = null;
  appShell.classList.add('hidden');
  renderPersonasGrid(state.personas, state.expedientes);
  welcomeScreen.classList.remove('hidden');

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

function openCreateModal() {
  state.editingId = null;
  state.manualSpecialtyOverride = false;
  expedienteForm.reset();
  fieldId.value = '';

  const defaultEsp = state.especialidad !== 'Todas' ? state.especialidad : 'Otros';
  fieldEspecialidad.value = defaultEsp;
  updateModalSpecialtyBadge(defaultEsp);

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
  state.manualSpecialtyOverride = true;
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
  fieldDemandante.value = item.demandante;
  fieldDemandado.value = item.demandado;
  fieldTelefono.value = item.telefono_demandante;
  fieldUltimaRes.value = item.ultima_resolucion;
  fieldFechaUltima.value = item.fecha_ultima;
  fieldFechaRevision.value = item.fecha_revision;
  fieldNotas.value = item.notas;
  fieldRevisado.checked = Boolean(item.revisado);
  fieldPendiente.checked = Boolean(item.pendiente);

  updateModalPhoneActions(item.telefono_demandante);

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
  importBackdrop.classList.add('hidden');
  importModal.classList.add('hidden');
  if (!silent) popModalHistory('import');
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
    btnConfirmImport.disabled = true;
    btnConfirmImport.textContent = 'Importar';
    showToast('No se encontraron expedientes válidos en la hoja seleccionada');
    return;
  }

  importFileCount.textContent =
    records.length === 1 ? '1 expediente' : `${records.length} expedientes`;
  btnConfirmImport.disabled = false;
  btnConfirmImport.textContent = `Importar ${records.length} expedientes`;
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
  if (res?.isAuthError) {
    showToast('API Key inválida: revisa la Configuración de Nube');
    return;
  }
  if (res && !res.synced && !res.localOnly) {
    showToast(`${successMessage} (pendiente de sincronizar)`);
    return;
  }
  showToast(successMessage);
}

// Inline Table/Card Actions
async function handleToggleRevisado(id, checked) {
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

async function copyPhoneToClipboard(phone) {
  if (!phone) return;
  try {
    await navigator.clipboard.writeText(phone);
    showToast(`Teléfono copiado: ${phone}`);
  } catch {
    showToast('No se pudo copiar el teléfono');
  }
}

function setupListInteractions(container) {
  container.addEventListener('click', (e) => {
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

    const rowOrCard = e.target.closest('[data-id]');
    if (rowOrCard) {
      openEditModal(rowOrCard.dataset.id);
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
    refreshWorkspace();
  } else {
    renderPersonasGrid(state.personas, state.expedientes);
  }
}

async function triggerManualSync() {
  if (!isCloudMode()) {
    openCloudModal();
    return;
  }
  try {
    const res = await syncWithCloud({ throwOnError: true });
    state.personas = fetchPersonas();
    state.expedientes = res.records;
    refreshActiveView();
    showToast(`Sincronizado (${res.records.length} expedientes)`);
  } catch (err) {
    console.error(err);
    showToast(err?.message || 'Error al sincronizar con la nube');
  }
}

async function loadData() {
  // 0. Auto-conexión por Enlace Mágico (#key=... o ?key=...)
  const magicKey = consumeMagicKeyFromUrl();

  // 1. Carga instantánea desde caché localStorage
  state.personas = fetchPersonas();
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

  // 2. Si no hay clave guardada ni enlace mágico, solicitar clave de acceso del estudio
  if (!isCloudMode()) {
    let dismissedLocal = false;
    try {
      dismissedLocal = sessionStorage.getItem('expedientes_local_dismissed') === '1';
    } catch {
      dismissedLocal = false;
    }
    if (!dismissedLocal) {
      openStudioAccessModal();
    }
    return;
  }

  // 3. Sincronización automática en segundo plano con Cloudflare Worker + D1
  const showInitialBar = state.expedientes.length === 0 && Boolean(state.activePersonaId);
  if (showInitialBar) loadingBar.classList.remove('hidden');

  try {
    const res = await syncWithCloud();
    state.personas = fetchPersonas();
    state.expedientes = res.records;
    refreshActiveView();

    if (res.error && (res.error.status === 401 || res.error.status === 403)) {
      showToast('Clave inválida: ingresa nuevamente la clave del estudio');
      openStudioAccessModal();
    } else if (magicKey && res.synced) {
      showToast('Conectado automáticamente al estudio');
    }
  } finally {
    if (showInitialBar) loadingBar.classList.add('hidden');
  }
}

function bindEvents() {
  // Welcome Screen: Select Persona, Delete Persona or Add Persona
  personasGrid.addEventListener('click', (e) => {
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
      enterWorkspace(card.dataset.personaId);
    }
  });

  personasGrid.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (e.target.closest('[data-action="delete-persona"]')) return;
    const card = e.target.closest('.persona-card[data-persona-id]');
    if (card) {
      e.preventDefault();
      enterWorkspace(card.dataset.personaId);
    }
  });

  // Add Persona Flow
  document.getElementById('btnClosePersonaModal').addEventListener('click', () => closeAddPersonaModal());
  document.getElementById('btnCancelPersonaModal').addEventListener('click', () => closeAddPersonaModal());
  personaBackdrop.addEventListener('click', () => closeAddPersonaModal());

  addPersonaForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const formData = new FormData(addPersonaForm);
    const nombre = String(formData.get('nombre') || '').trim();
    if (!nombre) return;

    const created = createPersona({
      nombre,
      rol: formData.get('rol')
    });
    state.personas.push(created);
    renderPersonasGrid(state.personas, state.expedientes);
    closeAddPersonaModal();
    showToast(`Encargado "${created.nombre}" agregado`);
  });

  // Switch Persona / Top-left Brand Back Button & Cloud Config
  document.getElementById('btnSwitchPersona').addEventListener('click', () => returnToWelcome());
  document.getElementById('btnBrandBack').addEventListener('click', () => returnToWelcome());
  document.getElementById('btnBrandTitleBack').addEventListener('click', () => returnToWelcome());

  btnCloudConfig.addEventListener('click', openCloudModal);
  btnWelcomeCloudConfig.addEventListener('click', openCloudModal);
  btnManualSync.addEventListener('click', triggerManualSync);
  btnWelcomeManualSync.addEventListener('click', triggerManualSync);

  document.getElementById('btnCloseCloudModal').addEventListener('click', () => closeCloudModal());
  document.getElementById('btnCancelCloudModal').addEventListener('click', () => closeCloudModal());
  cloudBackdrop.addEventListener('click', () => closeCloudModal());

  btnToggleApiKey.addEventListener('click', () => {
    const isHidden = cloudApiKey.type === 'password';
    cloudApiKey.type = isHidden ? 'text' : 'password';
    btnToggleApiKey.textContent = isHidden ? 'Ocultar' : 'Ver';
  });

  btnDisconnectCloud.addEventListener('click', () => {
    clearCloudConfig();
    closeCloudModal();
    showToast('Nube desconectada. Usando almacenamiento local');
  });

  btnCopyMagicLink.addEventListener('click', async () => {
    const link = buildMagicShareLink();
    if (!link) {
      showToast('Primero guarda tu clave de acceso');
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      showToast('Enlace copiado, compártelo solo con tu equipo');
    } catch {
      showToast('No se pudo copiar el enlace al portapapeles');
    }
  });

  // Studio Access Modal Flow
  document.getElementById('btnCloseStudioAccessModal').addEventListener('click', () => closeStudioAccessModal());
  studioAccessBackdrop.addEventListener('click', () => closeStudioAccessModal());
  document.getElementById('btnUseLocalOnly').addEventListener('click', () => {
    try {
      sessionStorage.setItem('expedientes_local_dismissed', '1');
    } catch {
      // Ignorar si sessionStorage no está disponible
    }
    closeStudioAccessModal();
  });

  studioAccessForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const keyVal = studioAccessKey.value.trim();
    if (!keyVal) return;

    studioAccessError.classList.add('hidden');
    btnSubmitStudioAccess.disabled = true;
    btnSubmitStudioAccess.textContent = 'Conectando...';
    try {
      const res = await testAndSaveCloudConfig({
        workerUrl: DEFAULT_WORKER_URL,
        apiKey: keyVal
      });
      state.personas = fetchPersonas();
      state.expedientes = res.records;
      refreshActiveView();
      closeStudioAccessModal();
      showToast(`Conectado al estudio (${res.records.length} expedientes)`);
    } catch (err) {
      console.error(err);
      studioAccessError.textContent =
        err?.status === 401 || err?.status === 403
          ? 'Clave incorrecta. Verifica con tu equipo.'
          : err?.message || 'No se pudo conectar con la nube';
      studioAccessError.classList.remove('hidden');
      triggerInputShake(studioAccessKey);
      studioAccessKey.focus();
      studioAccessKey.select();
    } finally {
      btnSubmitStudioAccess.disabled = false;
      btnSubmitStudioAccess.textContent = 'Ingresar';
    }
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

  cloudConfigForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    btnSaveCloudConfig.disabled = true;
    btnSaveCloudConfig.textContent = 'Conectando...';
    try {
      const res = await testAndSaveCloudConfig({
        workerUrl: cloudWorkerUrl.value,
        apiKey: cloudApiKey.value
      });
      state.personas = fetchPersonas();
      state.expedientes = res.records;
      refreshActiveView();
      closeCloudModal();
      showToast(`Conectado y sincronizado (${res.records.length} expedientes)`);
    } catch (err) {
      console.error(err);
      showToast(err?.message || 'No se pudo conectar al Cloudflare Worker');
    } finally {
      btnSaveCloudConfig.disabled = false;
      btnSaveCloudConfig.textContent = 'Guardar y sincronizar';
    }
  });

  // Sidebar Navigation & Mobile Toggle
  document.getElementById('btnToggleSidebar').addEventListener('click', openSidebarMobile);
  sidebarBackdrop.addEventListener('click', closeSidebarMobile);

  sidebarNav.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-especialidad]');
    if (!btn) return;
    state.especialidad = btn.dataset.especialidad;
    closeSidebarMobile();
    refreshWorkspace();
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
    fieldEspecialidad.value = detected;
    updateModalSpecialtyBadge(detected);
  };

  fieldExpediente.addEventListener('input', handleAutoDetectSpecialty);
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
    const payload = {
      id: fieldId.value || undefined,
      encargado: state.activePersonaId || 'gabriel',
      expediente: fieldExpediente.value,
      especialidad: fieldEspecialidad.value,
      materia: fieldMateria.value,
      juzgado_sala: fieldJuzgado.value,
      especialista_legal: fieldEspecialista.value,
      demandante: fieldDemandante.value,
      demandado: fieldDemandado.value,
      telefono_demandante: fieldTelefono.value,
      revisado: fieldRevisado.checked,
      pendiente: fieldPendiente.checked,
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
    if (!state.editingId) return;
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

  // Exports (exporta los expedientes del encargado activo)
  document.getElementById('btnExportXlsx').addEventListener('click', () => {
    exportAsXlsx(getPersonaExpedientes());
    showToast('Archivo Excel (.xlsx) descargado');
  });

  document.getElementById('btnExportJson').addEventListener('click', () => {
    exportAsJson(getPersonaExpedientes());
    showToast('Respaldo JSON descargado');
  });

  document.getElementById('btnExportCsv').addEventListener('click', () => {
    exportAsCsv(getPersonaExpedientes());
    showToast('Archivo CSV descargado');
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
    const mode = document.querySelector('input[name="importMode"]:checked')?.value || 'merge';
    const count = state.pendingImportRecords.length;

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
        count === 1
          ? 'Se importó 1 expediente correctamente'
          : `Se importaron ${count} expedientes correctamente`;
      const syncMode = getSyncState().mode;
      showToast(
        syncMode === 'pending' || syncMode === 'error'
          ? `${baseMsg} (pendiente de sincronizar)`
          : baseMsg
      );
    } catch (err) {
      console.error(err);
      showToast('Error al importar expedientes');
      btnConfirmImport.disabled = false;
      btnConfirmImport.textContent = `Importar ${count} expedientes`;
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
      if (!expedienteModal.classList.contains('hidden')) closeExpedienteModal();
      if (!addPersonaModal.classList.contains('hidden')) closeAddPersonaModal();
      if (!importModal.classList.contains('hidden')) closeImportModal();
      if (!clearListModal.classList.contains('hidden')) closeClearModal();
      if (!cloudModal.classList.contains('hidden')) closeCloudModal();
      if (!studioAccessModal.classList.contains('hidden')) closeStudioAccessModal();
      if (!deletePersonaModal.classList.contains('hidden')) closeDeletePersonaModal();
    }
  });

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
subscribeSyncStatus(updateSyncUi);
bindEvents();
loadData();