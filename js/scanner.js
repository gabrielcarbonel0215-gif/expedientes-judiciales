const WORKER_EXTRACT_URL = 'https://expedientes-judiciales-api.savialex.workers.dev/api/ai/extract-expediente';
const MAX_IMAGE_DIM = 1600;
const JPEG_QUALITY = 0.84;

let activeTab = 'chat';
let selectedImage = null; // { base64, mimeType, dataUrl, fileName }
let lastExtracted = null;
let isScanning = false;

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getWorkerExtractUrl() {
  try {
    const custom = localStorage.getItem('expedientes_worker_url');
    if (custom && /^https?:\/\//i.test(custom.trim())) {
      return `${custom.trim().replace(/\/+$/, '')}/api/ai/extract-expediente`;
    }
  } catch {
    // ignore storage errors
  }
  return WORKER_EXTRACT_URL;
}

function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('Selecciona un archivo de imagen válido (JPG, PNG o WEBP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('No se pudo procesar la imagen. Prueba con otra foto.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > MAX_IMAGE_DIM || height > MAX_IMAGE_DIM) {
          const ratio = Math.min(MAX_IMAGE_DIM / width, MAX_IMAGE_DIM / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('El navegador no pudo preparar la imagen para el escáner.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
        const commaIdx = dataUrl.indexOf(',');
        const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
        if (!base64) {
          reject(new Error('No se pudo codificar la imagen.'));
          return;
        }
        resolve({
          base64,
          mimeType: 'image/jpeg',
          dataUrl,
          fileName: file.name || 'resolucion.jpg'
        });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function isEditorModeActive() {
  const btnModeEdit = document.getElementById('btnModeEdit');
  if (!btnModeEdit) return true;
  return btnModeEdit.classList.contains('active') || btnModeEdit.getAttribute('aria-selected') === 'true';
}

function initScannerUI() {
  const aiPanel = document.getElementById('aiPanel');
  const header = aiPanel?.querySelector('.ai-panel-header');
  const headerActions = header?.querySelector('.ai-panel-header-actions');
  const aiMessages = document.getElementById('aiMessages');
  const aiComposerWrap = aiPanel?.querySelector('.ai-composer-wrap');
  const btnAiClear = document.getElementById('btnAiClear');

  if (!aiPanel || !header || !aiMessages || !aiComposerWrap) return;
  if (document.getElementById('aiScannerView')) return;

  // Insertar pestañas Chat | Escáner al inicio de .ai-panel-header
  header.classList.add('has-ai-tabs');
  const tabsEl = document.createElement('div');
  tabsEl.className = 'ai-tabs';
  tabsEl.setAttribute('role', 'tablist');
  tabsEl.setAttribute('aria-label', 'Modo del asistente IA');
  tabsEl.innerHTML = `
    <button type="button" class="ai-tab-btn active" id="aiTabChat" role="tab" aria-selected="true" aria-controls="aiMessages">
      <span class="material-symbols-outlined" aria-hidden="true">chat</span>
      <span>Chat</span>
    </button>
    <button type="button" class="ai-tab-btn" id="aiTabScanner" role="tab" aria-selected="false" aria-controls="aiScannerView">
      <span class="material-symbols-outlined" aria-hidden="true">document_scanner</span>
      <span>Escáner</span>
    </button>
  `;
  header.insertBefore(tabsEl, headerActions || null);

  // Crear vista de Escáner
  const scannerView = document.createElement('div');
  scannerView.id = 'aiScannerView';
  scannerView.className = 'ai-scanner-view hidden';
  scannerView.setAttribute('role', 'tabpanel');
  scannerView.setAttribute('aria-labelledby', 'aiTabScanner');
  scannerView.innerHTML = `
    <input type="file" id="aiScannerFileInput" accept="image/*" hidden />
    <input type="file" id="aiScannerCameraInput" accept="image/*" capture="environment" hidden />

    <div class="ai-scanner-dropzone" id="aiScannerDropzone">
      <div class="ai-scanner-icon-circle" aria-hidden="true">
        <span class="material-symbols-outlined">document_scanner</span>
      </div>
      <p class="ai-scanner-title">Escanear resolución judicial</p>
      <p class="ai-scanner-hint">Sube una foto, usa la cámara o pega una captura (Ctrl + V) para autocompletar el formulario.</p>
      <div class="ai-scanner-actions-row">
        <button type="button" class="ai-scanner-btn ai-scanner-btn-primary" id="btnScannerCamera">
          <span class="material-symbols-outlined" aria-hidden="true">photo_camera</span>
          <span>Tomar foto</span>
        </button>
        <button type="button" class="ai-scanner-btn" id="btnScannerUpload">
          <span class="material-symbols-outlined" aria-hidden="true">upload_file</span>
          <span>Subir imagen</span>
        </button>
      </div>
    </div>

    <div class="ai-scanner-preview-card hidden" id="aiScannerPreviewCard">
      <div class="ai-scanner-preview-wrap">
        <img id="aiScannerPreviewImg" class="ai-scanner-preview-img" alt="Vista previa de la resolución" />
      </div>
      <div class="ai-scanner-preview-footer">
        <button type="button" class="ai-scanner-btn ai-scanner-btn-ghost" id="btnScannerReset">
          <span class="material-symbols-outlined" aria-hidden="true">refresh</span>
          <span>Cambiar foto</span>
        </button>
        <button type="button" class="ai-scanner-btn ai-scanner-btn-primary" id="btnScannerAnalyze">
          <span class="material-symbols-outlined" aria-hidden="true">auto_awesome</span>
          <span>Leer resolución</span>
        </button>
      </div>
    </div>

    <div class="ai-scanner-status hidden" id="aiScannerStatus" aria-live="polite"></div>

    <div class="ai-scanner-result-card hidden" id="aiScannerResultCard">
      <div class="ai-scanner-result-header">
        <p class="ai-scanner-result-title">
          <span class="material-symbols-outlined" aria-hidden="true">check_circle</span>
          <span>Datos detectados</span>
        </p>
      </div>
      <dl class="ai-scanner-result-list" id="aiScannerResultList"></dl>
      <div class="ai-scanner-apply-bar">
        <button type="button" class="ai-scanner-btn ai-scanner-btn-primary" id="btnScannerApply">
          <span class="material-symbols-outlined" aria-hidden="true">edit_note</span>
          <span>Llenar formulario</span>
        </button>
      </div>
    </div>

    <p class="ai-scanner-footnote">Revisa y corrige los campos antes de guardar. El Juez y litisconsortes adicionales se añaden en Notas.</p>
  `;
  aiPanel.appendChild(scannerView);

  const tabChat = document.getElementById('aiTabChat');
  const tabScanner = document.getElementById('aiTabScanner');
  const fileInput = document.getElementById('aiScannerFileInput');
  const cameraInput = document.getElementById('aiScannerCameraInput');
  const dropzone = document.getElementById('aiScannerDropzone');
  const btnCamera = document.getElementById('btnScannerCamera');
  const btnUpload = document.getElementById('btnScannerUpload');
  const previewCard = document.getElementById('aiScannerPreviewCard');
  const previewImg = document.getElementById('aiScannerPreviewImg');
  const btnReset = document.getElementById('btnScannerReset');
  const btnAnalyze = document.getElementById('btnScannerAnalyze');
  const statusEl = document.getElementById('aiScannerStatus');
  const resultCard = document.getElementById('aiScannerResultCard');
  const resultList = document.getElementById('aiScannerResultList');
  const btnApply = document.getElementById('btnScannerApply');

  function setStatus(type, message) {
    if (!message) {
      statusEl.className = 'ai-scanner-status hidden';
      statusEl.innerHTML = '';
      return;
    }
    statusEl.className = `ai-scanner-status ${type}`;
    if (type === 'loading') {
      statusEl.innerHTML = `<span class="ai-scanner-spinner" aria-hidden="true"></span><span>${escapeHtml(message)}</span>`;
    } else {
      const icon = type === 'error' ? 'error' : 'info';
      statusEl.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">${icon}</span><span>${escapeHtml(message)}</span>`;
    }
  }

  function switchTab(nextTab) {
    activeTab = nextTab === 'scanner' ? 'scanner' : 'chat';
    const isScanner = activeTab === 'scanner';

    tabChat.classList.toggle('active', !isScanner);
    tabChat.setAttribute('aria-selected', String(!isScanner));
    tabScanner.classList.toggle('active', isScanner);
    tabScanner.setAttribute('aria-selected', String(isScanner));

    aiMessages.classList.toggle('hidden', isScanner);
    aiComposerWrap.classList.toggle('hidden', isScanner);
    scannerView.classList.toggle('hidden', !isScanner);
    if (btnAiClear) {
      btnAiClear.classList.toggle('hidden', isScanner);
    }
  }

  function resetScanner() {
    selectedImage = null;
    lastExtracted = null;
    isScanning = false;
    previewImg.removeAttribute('src');
    previewCard.classList.add('hidden');
    resultCard.classList.add('hidden');
    dropzone.classList.remove('hidden');
    setStatus('', '');
    fileInput.value = '';
    cameraInput.value = '';
    btnAnalyze.disabled = false;
  }

  async function handleFileSelected(file) {
    if (!file) return;
    setStatus('loading', 'Preparando imagen...');
    resultCard.classList.add('hidden');
    lastExtracted = null;
    try {
      selectedImage = await compressImageFile(file);
      previewImg.src = selectedImage.dataUrl;
      dropzone.classList.add('hidden');
      previewCard.classList.remove('hidden');
      setStatus('', '');
    } catch (err) {
      setStatus('error', err?.message || 'No se pudo cargar la imagen.');
    }
  }

  function renderExtractedPreview(data) {
    const rows = [
      ['Expediente', data.expediente],
      ['Especialidad', data.especialidad],
      ['Materia', data.materia],
      ['Juzgado / Sala', data.juzgado_sala],
      ['Especialista', data.especialista_legal],
      ['Demandante', data.demandante],
      ['Demandado', data.demandado],
      ['Última Res.', data.ultima_resolucion],
      ['Fecha', data.fecha_ultima],
      ['Notas (IA)', data.notas]
    ].filter(([, val]) => String(val || '').trim().length > 0);

    if (!rows.length) {
      setStatus('warning', 'No se detectaron datos legibles. Intenta tomar la foto más cerca y con buena luz.');
      resultCard.classList.add('hidden');
      return;
    }

    resultList.innerHTML = rows
      .map(
        ([label, val]) => `
        <div class="ai-scanner-result-row">
          <dt>${escapeHtml(label)}</dt>
          <dd>${escapeHtml(val)}</dd>
        </div>
      `
      )
      .join('');
    resultCard.classList.remove('hidden');
  }

  async function runExtraction() {
    if (!selectedImage || isScanning) return;
    isScanning = true;
    btnAnalyze.disabled = true;
    resultCard.classList.add('hidden');
    setStatus('loading', 'Leyendo resolución con IA...');

    try {
      const res = await fetch(getWorkerExtractUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          imageBase64: selectedImage.base64,
          mimeType: selectedImage.mimeType
        })
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || `No se pudo analizar la imagen (HTTP ${res.status}).`);
      }
      lastExtracted = json.data || {};
      setStatus('', '');
      renderExtractedPreview(lastExtracted);
    } catch (err) {
      setStatus('error', err?.message || 'Error al analizar la resolución.');
    } finally {
      isScanning = false;
      btnAnalyze.disabled = false;
    }
  }

  function clearAutofillHighlights() {
    const modal = document.getElementById('expedienteModal');
    if (!modal) return;
    modal.querySelectorAll('.is-autofilled').forEach((el) => el.classList.remove('is-autofilled'));
    modal.querySelectorAll('.autofill-banner').forEach((el) => el.remove());
  }

  function markFieldAutofilled(el) {
    if (!el) return;
    el.classList.add('is-autofilled');
    const clearOnce = () => {
      el.classList.remove('is-autofilled');
      el.removeEventListener('input', clearOnce);
      el.removeEventListener('change', clearOnce);
    };
    el.addEventListener('input', clearOnce);
    el.addEventListener('change', clearOnce);
  }

  function applyExtractedToModal(data) {
    if (!data) return;

    if (!isEditorModeActive()) {
      setStatus('warning', 'Cambia a Modo Editor para poder llenar y guardar un expediente.');
      return;
    }

    const modal = document.getElementById('expedienteModal');
    const btnNew = document.getElementById('btnNewExpediente');
    if (!modal) return;

    // Si el modal no está abierto, abrir uno nuevo usando la lógica propia de la app
    const needsOpen = modal.classList.contains('hidden');
    if (needsOpen) {
      if (!btnNew) {
        setStatus('warning', 'Entra a un perfil primero para abrir el formulario.');
        return;
      }
      btnNew.click();
    }

    // Cerrar el panel IA para dejar visible el modal
    const btnAiClose = document.getElementById('btnAiClose');
    if (btnAiClose && !aiPanel.classList.contains('hidden')) {
      btnAiClose.click();
    }

    setTimeout(() => {
      clearAutofillHighlights();

      const fieldMap = [
        ['field_expediente', data.expediente],
        ['field_materia', data.materia],
        ['field_juzgado_sala', data.juzgado_sala],
        ['field_especialista_legal', data.especialista_legal],
        ['field_demandante', data.demandante],
        ['field_demandado', data.demandado],
        ['field_ultima_resolucion', data.ultima_resolucion],
        ['field_fecha_ultima', data.fecha_ultima]
      ];

      let filledCount = 0;

      for (const [id, val] of fieldMap) {
        const cleanVal = String(val || '').trim();
        if (!cleanVal) continue;
        const el = document.getElementById(id);
        if (!el) continue;
        el.value = cleanVal;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        markFieldAutofilled(el);
        filledCount++;
      }

      // Especialidad: aplicar después de los eventos input para respetar o refinar la detección
      const espEl = document.getElementById('field_especialidad');
      if (espEl && data.especialidad) {
        const hasOpt = Array.from(espEl.options).some((opt) => opt.value === data.especialidad);
        if (hasOpt) {
          espEl.value = data.especialidad;
          espEl.dispatchEvent(new Event('change', { bubbles: true }));
          markFieldAutofilled(espEl);
          filledCount++;
        }
      }

      // Notas: combinar sin borrar texto existente si el usuario ya tenía notas
      const notasEl = document.getElementById('field_notas');
      const incomingNotas = String(data.notas || '').trim();
      if (notasEl && incomingNotas) {
        const current = notasEl.value.trim();
        notasEl.value = current ? `${current}\n${incomingNotas}` : incomingNotas;
        notasEl.dispatchEvent(new Event('input', { bubbles: true }));
        markFieldAutofilled(notasEl);
        filledCount++;
      }

      if (filledCount > 0) {
        const body = modal.querySelector('.wide-modal-body');
        if (body) {
          const banner = document.createElement('div');
          banner.className = 'autofill-banner';
          banner.innerHTML = `
            <span class="material-symbols-outlined" aria-hidden="true">auto_awesome</span>
            <span>Datos autocompletados desde la foto (${filledCount} campos resaltados). Revisa y corrige antes de guardar.</span>
          `;
          body.insertBefore(banner, body.firstChild);
        }
      }

      // Enfocar el número de expediente para facilitar verificación inmediata
      const expEl = document.getElementById('field_expediente');
      if (expEl) expEl.focus();
    }, 50);
  }

  tabChat.addEventListener('click', () => switchTab('chat'));
  tabScanner.addEventListener('click', () => switchTab('scanner'));

  btnCamera.addEventListener('click', () => cameraInput.click());
  btnUpload.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => handleFileSelected(fileInput.files?.[0]));
  cameraInput.addEventListener('change', () => handleFileSelected(cameraInput.files?.[0]));
  btnReset.addEventListener('click', resetScanner);
  btnAnalyze.addEventListener('click', runExtraction);
  btnApply.addEventListener('click', () => applyExtractedToModal(lastExtracted));

  // Drag & drop
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('drag-over');
  });
  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('drag-over');
  });
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('drag-over');
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFileSelected(file);
  });

  // Pegar captura con Ctrl + V cuando el panel IA está abierto en la pestaña Escáner
  document.addEventListener('paste', (e) => {
    if (activeTab !== 'scanner' || aiPanel.classList.contains('hidden')) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          handleFileSelected(file);
          break;
        }
      }
    }
  });

  // Limpiar resaltados al cerrar/cancelar el modal
  const expModal = document.getElementById('expedienteModal');
  if (expModal) {
    const observer = new MutationObserver(() => {
      if (expModal.classList.contains('hidden')) {
        clearAutofillHighlights();
      }
    });
    observer.observe(expModal, { attributes: true, attributeFilter: ['class'] });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initScannerUI);
} else {
  initScannerUI();
}
