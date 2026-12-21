const WORKER_EXTRACT_URL = 'https://expedientes-judiciales-api.savialex.workers.dev/api/ai/extract-expediente';
const MAX_IMAGE_DIM = 1600;
const JPEG_QUALITY = 0.84;

let activeTab = 'chat';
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
      reject(new Error('Selecciona una imagen válida (JPG, PNG o WEBP).'));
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

function isolateScroll(el) {
  if (!el) return;
  el.setAttribute('data-lenis-prevent', '');
  el.addEventListener(
    'wheel',
    (e) => {
      e.stopPropagation();
      if (el.scrollHeight <= el.clientHeight) {
        e.preventDefault();
      }
    },
    { passive: false }
  );
  el.addEventListener(
    'touchmove',
    (e) => {
      e.stopPropagation();
    },
    { passive: true }
  );
}

export function initScannerUI() {
  const aiPanel = document.getElementById('aiPanel');
  const aiMessages = document.getElementById('aiMessages');
  const aiComposerWrap = aiPanel?.querySelector('.ai-composer-wrap');
  const btnAiClear = document.getElementById('btnAiClear');

  if (!aiPanel || !aiMessages || !aiComposerWrap) return;
  if (document.getElementById('aiScannerView')) return;

  // Aislar eventos de scroll (wheel y touchmove) dentro del panel IA y del chat
  isolateScroll(aiPanel);
  isolateScroll(aiMessages);

  // Fila centrada de pestañas Chat | Escáner justo debajo del encabezado
  const tabsRow = document.createElement('div');
  tabsRow.className = 'ai-tabs-row';
  tabsRow.innerHTML = `
    <div class="ai-tabs" role="tablist" aria-label="Modo del asistente IA">
      <button type="button" class="ai-tab-btn active" id="aiTabChat" role="tab" aria-selected="true" aria-controls="aiMessages">
        <span class="material-symbols-outlined" aria-hidden="true">chat</span>
        <span>Chat</span>
      </button>
      <button type="button" class="ai-tab-btn" id="aiTabScanner" role="tab" aria-selected="false" aria-controls="aiScannerView">
        <span class="material-symbols-outlined" aria-hidden="true">document_scanner</span>
        <span>Escáner</span>
      </button>
    </div>
  `;
  aiPanel.insertBefore(tabsRow, aiMessages);

  // Vista de Escáner en formato chat
  const scannerView = document.createElement('div');
  scannerView.id = 'aiScannerView';
  scannerView.className = 'ai-scanner-view hidden';
  scannerView.setAttribute('role', 'tabpanel');
  scannerView.setAttribute('aria-labelledby', 'aiTabScanner');
  scannerView.innerHTML = `
    <input type="file" id="aiScannerFileInput" accept="image/*" hidden />
    <input type="file" id="aiScannerCameraInput" accept="image/*" capture="environment" hidden />

    <div class="ai-scanner-thread" id="aiScannerThread" data-lenis-prevent aria-live="polite">
      <div class="scan-msg scan-msg-bot">
        <div class="scan-bubble">
          Envía una foto o captura de la resolución judicial y extraeré los datos para que elijas <strong>Confirmar</strong> o <strong>Descartar</strong>.
        </div>
      </div>
    </div>

    <div class="ai-scanner-composer">
      <div class="ai-scanner-composer-bar">
        <span class="ai-scanner-composer-hint">Foto o Ctrl + V</span>
        <div class="ai-scanner-composer-actions">
          <button type="button" class="ai-scanner-pill-btn" id="btnScannerUpload" title="Subir imagen">
            <span class="material-symbols-outlined" aria-hidden="true">image</span>
            <span>Subir</span>
          </button>
          <button type="button" class="ai-scanner-pill-btn ai-scanner-pill-btn-primary" id="btnScannerCamera" title="Tomar foto">
            <span class="material-symbols-outlined" aria-hidden="true">photo_camera</span>
            <span>Foto</span>
          </button>
        </div>
      </div>
    </div>
  `;
  aiPanel.appendChild(scannerView);

  const tabChat = document.getElementById('aiTabChat');
  const tabScanner = document.getElementById('aiTabScanner');
  const thread = document.getElementById('aiScannerThread');
  const fileInput = document.getElementById('aiScannerFileInput');
  const cameraInput = document.getElementById('aiScannerCameraInput');
  const btnCamera = document.getElementById('btnScannerCamera');
  const btnUpload = document.getElementById('btnScannerUpload');

  isolateScroll(thread);

  function scrollThreadToBottom() {
    thread.scrollTop = thread.scrollHeight;
  }

  function appendBotMessage(text, extraClass = '') {
    const wrap = document.createElement('div');
    wrap.className = 'scan-msg scan-msg-bot';
    const bubble = document.createElement('div');
    bubble.className = `scan-bubble${extraClass ? ` ${extraClass}` : ''}`;
    bubble.textContent = text;
    wrap.appendChild(bubble);
    thread.appendChild(wrap);
    scrollThreadToBottom();
    return wrap;
  }

  function appendUserImageBubble(dataUrl) {
    const wrap = document.createElement('div');
    wrap.className = 'scan-msg scan-msg-user';
    wrap.innerHTML = `
      <div class="scan-bubble">
        <img src="${escapeHtml(dataUrl)}" alt="Resolución enviada" class="scan-photo-thumb" />
      </div>
    `;
    thread.appendChild(wrap);
    scrollThreadToBottom();
    return wrap;
  }

  function appendThinkingBubble(text = 'Leyendo resolución...') {
    const wrap = document.createElement('div');
    wrap.className = 'scan-msg scan-msg-bot';
    wrap.innerHTML = `
      <div class="scan-bubble">
        <span class="scan-thinking">
          <span class="scan-spinner" aria-hidden="true"></span>
          <span>${escapeHtml(text)}</span>
        </span>
      </div>
    `;
    thread.appendChild(wrap);
    scrollThreadToBottom();
    return wrap;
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
    if (!isEditorModeActive()) {
      appendBotMessage('Cambia a Modo Editor para poder ingresar este expediente en la relación.', 'scan-bubble-error');
      return false;
    }

    const modal = document.getElementById('expedienteModal');
    const btnNew = document.getElementById('btnNewExpediente');
    if (!modal) return false;

    const needsOpen = modal.classList.contains('hidden');
    if (needsOpen) {
      if (!btnNew) {
        appendBotMessage('Entra a un perfil primero para abrir el formulario.', 'scan-bubble-error');
        return false;
      }
      btnNew.click();
    }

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

      if (filledCount > 0) {
        const body = modal.querySelector('.wide-modal-body');
        if (body) {
          const banner = document.createElement('div');
          banner.className = 'autofill-banner';
          banner.innerHTML = `
            <span class="material-symbols-outlined" aria-hidden="true">auto_awesome</span>
            <span>Datos autocompletados (${filledCount} campos resaltados). Revisa y corrige antes de guardar.</span>
          `;
          body.insertBefore(banner, body.firstChild);
        }
      }

      const expEl = document.getElementById('field_expediente');
      if (expEl) expEl.focus();
    }, 50);

    return true;
  }

  function appendResultBubble(data, userBubble) {
    // Sin campo Notas en la tarjeta de revisión
    const rows = [
      ['Expediente', data.expediente],
      ['Especialidad', data.especialidad],
      ['Materia', data.materia],
      ['Juzgado / Sala', data.juzgado_sala],
      ['Especialista', data.especialista_legal],
      ['Demandante', data.demandante],
      ['Demandado', data.demandado],
      ['Última Res.', data.ultima_resolucion],
      ['Fecha', data.fecha_ultima]
    ].filter(([, val]) => String(val || '').trim().length > 0);

    if (!rows.length) {
      appendBotMessage('No encontré datos legibles en esa foto. Intenta acercarla más o con mejor iluminación.', 'scan-bubble-error');
      return;
    }

    const wrap = document.createElement('div');
    wrap.className = 'scan-msg scan-msg-bot';
    wrap.innerHTML = `
      <div class="scan-bubble scan-result-bubble">
        <div class="scan-result-header">
          <span class="material-symbols-outlined" aria-hidden="true">check_circle</span>
          <span>Datos detectados</span>
        </div>
        <dl class="scan-result-list">
          ${rows
            .map(
              ([label, val]) => `
              <div class="scan-result-row">
                <dt>${escapeHtml(label)}</dt>
                <dd>${escapeHtml(val)}</dd>
              </div>
            `
            )
            .join('')}
        </dl>
        <div class="scan-decision-bar">
          <button type="button" class="scan-action-btn scan-btn-discard">
            <span class="material-symbols-outlined" aria-hidden="true">close</span>
            <span>Descartar</span>
          </button>
          <button type="button" class="scan-action-btn scan-btn-confirm">
            <span class="material-symbols-outlined" aria-hidden="true">check</span>
            <span>Confirmar</span>
          </button>
        </div>
      </div>
    `;

    const btnConfirm = wrap.querySelector('.scan-btn-confirm');
    const btnDiscard = wrap.querySelector('.scan-btn-discard');
    const decisionBar = wrap.querySelector('.scan-decision-bar');

    btnConfirm.addEventListener('click', () => {
      const ok = applyExtractedToModal(data);
      if (!ok) return;
      decisionBar.remove();
      appendBotMessage('Listo, pasé los datos al formulario para que los revises y guardes.', 'scan-bubble-muted');
    });

    btnDiscard.addEventListener('click', () => {
      wrap.remove();
      if (userBubble) userBubble.remove();
      appendBotMessage('Descartado. Envía otra foto cuando quieras.', 'scan-bubble-muted');
    });

    thread.appendChild(wrap);
    scrollThreadToBottom();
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
    if (isScanner) {
      scrollThreadToBottom();
    }
  }

  async function handleFileSelected(file) {
    if (!file || isScanning) return;
    isScanning = true;
    btnCamera.disabled = true;
    btnUpload.disabled = true;

    let userBubble = null;
    let thinkingBubble = null;

    try {
      const img = await compressImageFile(file);
      userBubble = appendUserImageBubble(img.dataUrl);
      thinkingBubble = appendThinkingBubble('Leyendo resolución...');

      const res = await fetch(getWorkerExtractUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          imageBase64: img.base64,
          mimeType: img.mimeType
        })
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || `No se pudo analizar la imagen (HTTP ${res.status}).`);
      }

      thinkingBubble.remove();
      thinkingBubble = null;
      appendResultBubble(json.data || {}, userBubble);
    } catch (err) {
      if (thinkingBubble) thinkingBubble.remove();
      appendBotMessage(err?.message || 'Error al analizar la resolución.', 'scan-bubble-error');
    } finally {
      isScanning = false;
      btnCamera.disabled = false;
      btnUpload.disabled = false;
      fileInput.value = '';
      cameraInput.value = '';
    }
  }

  tabChat.addEventListener('click', () => switchTab('chat'));
  tabScanner.addEventListener('click', () => switchTab('scanner'));

  btnCamera.addEventListener('click', () => cameraInput.click());
  btnUpload.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => handleFileSelected(fileInput.files?.[0]));
  cameraInput.addEventListener('change', () => handleFileSelected(cameraInput.files?.[0]));

  // Drag & drop en todo el panel Escáner
  scannerView.addEventListener('dragover', (e) => {
    e.preventDefault();
    scannerView.classList.add('drag-over');
  });
  scannerView.addEventListener('dragleave', () => {
    scannerView.classList.remove('drag-over');
  });
  scannerView.addEventListener('drop', (e) => {
    e.preventDefault();
    scannerView.classList.remove('drag-over');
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
