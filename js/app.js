import {
  createExpediente,
  deleteExpediente,
  fetchExpedientes,
  isGoogleSheetsMode,
  updateExpediente
} from './api.js';
import { renderExpedientes, renderKpis, showToast } from './ui.js';
import {
  buildWhatsAppUrl,
  exportAsCsv,
  exportAsJson,
  formatDateInputMask,
  getTodayFormatted
} from './utils.js';

const state = {
  expedientes: [],
  filter: 'todos',
  search: '',
  selectedId: null
};

// DOM Elements
const searchInput = document.getElementById('searchInput');
const btnClearSearch = document.getElementById('btnClearSearch');
const segmentButtons = document.querySelectorAll('.segment-btn');
const loadingBar = document.getElementById('loadingBar');
const syncStatus = document.getElementById('syncStatus');
const syncStatusText = document.getElementById('syncStatusText');

// New Modal Elements
const modalBackdrop = document.getElementById('modalBackdrop');
const newModal = document.getElementById('newModal');
const newForm = document.getElementById('newForm');
const newRevisadoInput = document.getElementById('new_revisado');
const newFechaRevisionInput = document.getElementById('new_fecha_revision');

// Edit Drawer Elements
const drawerBackdrop = document.getElementById('drawerBackdrop');
const editDrawer = document.getElementById('editDrawer');
const editForm = document.getElementById('editForm');
const editRevisadoInput = document.getElementById('edit_revisado');
const editFechaRevisionInput = document.getElementById('edit_fecha_revision');
const editPhoneInput = document.getElementById('edit_telefono_demandante');
const drawerCopyPhone = document.getElementById('drawerCopyPhone');
const drawerWhatsapp = document.getElementById('drawerWhatsapp');

// Delete Confirmation Elements
const btnAskDelete = document.getElementById('btnAskDelete');
const deleteConfirm = document.getElementById('deleteConfirm');
const btnCancelDelete = document.getElementById('btnCancelDelete');
const btnConfirmDelete = document.getElementById('btnConfirmDelete');

function initSyncBadge() {
  if (isGoogleSheetsMode()) {
    syncStatus.classList.add('is-sheets');
    syncStatusText.textContent = 'Google Sheets';
  } else {
    syncStatus.classList.remove('is-sheets');
    syncStatusText.textContent = 'Modo Local';
  }
}

function getFilteredExpedientes() {
  const query = state.search.trim().toLowerCase();

  return state.expedientes.filter((item) => {
    if (state.filter === 'pendientes' && !item.pendiente) return false;
    if (state.filter === 'revisados' && !item.revisado) return false;
    if (state.filter === 'sin_revisar' && item.revisado) return false;

    if (!query) return true;

    const searchable = [
      item.expediente,
      item.demandante,
      item.demandado,
      item.materia,
      item.juzgado_sala
    ]
      .join(' ')
      .toLowerCase();

    return searchable.includes(query);
  });
}

function refreshView() {
  renderKpis(state.expedientes);
  renderExpedientes(getFilteredExpedientes());
}

async function loadData() {
  loadingBar.classList.remove('hidden');
  try {
    state.expedientes = await fetchExpedientes();
    refreshView();
  } catch (err) {
    console.error(err);
    showToast('Error al cargar expedientes');
  } finally {
    loadingBar.classList.add('hidden');
  }
}

// Modal Controls
function openNewModal() {
  newForm.reset();
  modalBackdrop.classList.remove('hidden');
  newModal.classList.remove('hidden');
  document.getElementById('new_expediente').focus();
}

function closeNewModal() {
  modalBackdrop.classList.add('hidden');
  newModal.classList.add('hidden');
}

// Drawer Controls
function updateDrawerPhoneActions(phone) {
  const clean = String(phone || '').trim();
  if (clean) {
    drawerCopyPhone.classList.remove('hidden');
    drawerWhatsapp.classList.remove('hidden');
    drawerWhatsapp.href = buildWhatsAppUrl(clean);
  } else {
    drawerCopyPhone.classList.add('hidden');
    drawerWhatsapp.classList.add('hidden');
    drawerWhatsapp.removeAttribute('href');
  }
}

function resetDeleteConfirmation() {
  btnAskDelete.classList.remove('hidden');
  deleteConfirm.classList.add('hidden');
}

function openEditDrawer(id) {
  const item = state.expedientes.find((exp) => exp.id === id);
  if (!item) return;

  state.selectedId = id;
  resetDeleteConfirmation();

  document.getElementById('drawerTitle').textContent = item.expediente || 'Editar Expediente';
  document.getElementById('edit_id').value = item.id;
  document.getElementById('edit_expediente').value = item.expediente;
  document.getElementById('edit_materia').value = item.materia;
  document.getElementById('edit_juzgado_sala').value = item.juzgado_sala;
  document.getElementById('edit_especialista_legal').value = item.especialista_legal;
  document.getElementById('edit_demandante').value = item.demandante;
  document.getElementById('edit_demandado').value = item.demandado;
  editPhoneInput.value = item.telefono_demandante;
  document.getElementById('edit_ultima_resolucion').value = item.ultima_resolucion;
  document.getElementById('edit_fecha_ultima').value = item.fecha_ultima;
  editFechaRevisionInput.value = item.fecha_revision;
  editRevisadoInput.checked = Boolean(item.revisado);
  document.getElementById('edit_pendiente').checked = Boolean(item.pendiente);
  document.getElementById('edit_notas').value = item.notas;

  updateDrawerPhoneActions(item.telefono_demandante);

  drawerBackdrop.classList.remove('hidden');
  editDrawer.classList.remove('hidden');
}

function closeEditDrawer() {
  state.selectedId = null;
  drawerBackdrop.classList.add('hidden');
  editDrawer.classList.add('hidden');
  resetDeleteConfirmation();
}

// Inline Actions
async function handleToggleRevisado(id, checked) {
  const idx = state.expedientes.findIndex((exp) => exp.id === id);
  if (idx === -1) return;

  const updated = {
    ...state.expedientes[idx],
    revisado: checked,
    fecha_revision: checked ? getTodayFormatted() : state.expedientes[idx].fecha_revision
  };

  state.expedientes[idx] = updated;
  refreshView();

  try {
    await updateExpediente(updated);
    showToast(checked ? `Revisado hoy (${updated.fecha_revision})` : 'Marcado como sin revisar');
  } catch (err) {
    console.error(err);
    showToast('Error al actualizar estado');
    await loadData();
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
  refreshView();

  try {
    await updateExpediente(updated);
    showToast(updated.pendiente ? 'Marcado como pendiente' : 'Pendiente desactivado');
  } catch (err) {
    console.error(err);
    showToast('Error al actualizar pendiente');
    await loadData();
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

// Event Delegation for Table & Mobile Cards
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
      openEditDrawer(rowOrCard.dataset.id);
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

function bindEvents() {
  // Search
  searchInput.addEventListener('input', (e) => {
    state.search = e.target.value;
    btnClearSearch.classList.toggle('hidden', !state.search);
    refreshView();
  });

  btnClearSearch.addEventListener('click', () => {
    searchInput.value = '';
    state.search = '';
    btnClearSearch.classList.add('hidden');
    refreshView();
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
      refreshView();
    });
  });

  // New Expediente Triggers
  document.getElementById('btnNewExpediente').addEventListener('click', openNewModal);
  document.getElementById('fabMobile').addEventListener('click', openNewModal);
  document.getElementById('btnCloseNewModal').addEventListener('click', closeNewModal);
  document.getElementById('btnCancelNewModal').addEventListener('click', closeNewModal);
  modalBackdrop.addEventListener('click', closeNewModal);

  // Auto-fill today's date when toggling Revisado inside New Modal or Drawer
  newRevisadoInput.addEventListener('change', () => {
    if (newRevisadoInput.checked) {
      newFechaRevisionInput.value = getTodayFormatted();
    }
  });

  editRevisadoInput.addEventListener('change', () => {
    if (editRevisadoInput.checked) {
      editFechaRevisionInput.value = getTodayFormatted();
    }
  });

  // "Hoy" inline date buttons
  document.querySelectorAll('.btn-inline-today').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.target);
      if (target) target.value = getTodayFormatted();
    });
  });

  // Date mask DD/MM/YYYY
  document.querySelectorAll('.date-input').forEach((input) => {
    input.addEventListener('input', (e) => {
      e.target.value = formatDateInputMask(e.target.value);
    });
  });

  // Submit New Expediente
  newForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const formData = new FormData(newForm);
    const payload = {
      expediente: formData.get('expediente'),
      materia: formData.get('materia'),
      juzgado_sala: formData.get('juzgado_sala'),
      especialista_legal: formData.get('especialista_legal'),
      demandante: formData.get('demandante'),
      demandado: formData.get('demandado'),
      telefono_demandante: formData.get('telefono_demandante'),
      revisado: newRevisadoInput.checked,
      pendiente: document.getElementById('new_pendiente').checked,
      fecha_revision: formData.get('fecha_revision'),
      ultima_resolucion: formData.get('ultima_resolucion'),
      fecha_ultima: formData.get('fecha_ultima'),
      notas: formData.get('notas')
    };

    try {
      const created = await createExpediente(payload);
      state.expedientes.unshift(created);
      refreshView();
      closeNewModal();
      showToast('Expediente agregado');
    } catch (err) {
      console.error(err);
      showToast('Error al guardar expediente');
    }
  });

  // Drawer Controls
  document.getElementById('btnCloseDrawer').addEventListener('click', closeEditDrawer);
  document.getElementById('btnCancelDrawer').addEventListener('click', closeEditDrawer);
  drawerBackdrop.addEventListener('click', closeEditDrawer);

  editPhoneInput.addEventListener('input', (e) => {
    updateDrawerPhoneActions(e.target.value);
  });

  drawerCopyPhone.addEventListener('click', () => {
    copyPhoneToClipboard(editPhoneInput.value.trim());
  });

  // Submit Edit Expediente
  editForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const formData = new FormData(editForm);
    const payload = {
      id: formData.get('id'),
      expediente: formData.get('expediente'),
      materia: formData.get('materia'),
      juzgado_sala: formData.get('juzgado_sala'),
      especialista_legal: formData.get('especialista_legal'),
      demandante: formData.get('demandante'),
      demandado: formData.get('demandado'),
      telefono_demandante: formData.get('telefono_demandante'),
      revisado: editRevisadoInput.checked,
      pendiente: document.getElementById('edit_pendiente').checked,
      fecha_revision: formData.get('fecha_revision'),
      ultima_resolucion: formData.get('ultima_resolucion'),
      fecha_ultima: formData.get('fecha_ultima'),
      notas: formData.get('notas')
    };

    try {
      const updated = await updateExpediente(payload);
      const idx = state.expedientes.findIndex((exp) => exp.id === updated.id);
      if (idx !== -1) state.expedientes[idx] = updated;
      refreshView();
      closeEditDrawer();
      showToast('Cambios guardados');
    } catch (err) {
      console.error(err);
      showToast('Error al guardar cambios');
    }
  });

  // Delete Flow
  btnAskDelete.addEventListener('click', () => {
    btnAskDelete.classList.add('hidden');
    deleteConfirm.classList.remove('hidden');
  });

  btnCancelDelete.addEventListener('click', resetDeleteConfirmation);

  btnConfirmDelete.addEventListener('click', async () => {
    if (!state.selectedId) return;
    const idToDelete = state.selectedId;

    try {
      await deleteExpediente(idToDelete);
      state.expedientes = state.expedientes.filter((exp) => exp.id !== idToDelete);
      refreshView();
      closeEditDrawer();
      showToast('Expediente eliminado');
    } catch (err) {
      console.error(err);
      showToast('Error al eliminar expediente');
    }
  });

  // Exports
  document.getElementById('btnExportJson').addEventListener('click', () => {
    exportAsJson(state.expedientes);
    showToast('Respaldo JSON descargado');
  });

  document.getElementById('btnExportCsv').addEventListener('click', () => {
    exportAsCsv(state.expedientes);
    showToast('Archivo CSV descargado');
  });

  // Table & Mobile Card Delegation
  setupListInteractions(document.getElementById('tableBody'));
  setupListInteractions(document.getElementById('mobileCards'));

  // Escape key closes overlays
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!newModal.classList.contains('hidden')) closeNewModal();
      if (!editDrawer.classList.contains('hidden')) closeEditDrawer();
    }
  });
}

// Init
initSyncBadge();
bindEvents();
loadData();
