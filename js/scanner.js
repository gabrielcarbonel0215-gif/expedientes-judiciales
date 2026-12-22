const WORKER_EXTRACT_URL = 'https://expedientes-judiciales-api.savialex.workers.dev/api/ai/extract-expediente';
const SCANNER_ENGINE_KEY = 'expedientes_scanner_engine';
const MAX_IMAGE_DIM = 1600;
const JPEG_QUALITY = 0.84;

const ALLOWED_ESPECIALIDADES = [
  'Laboral',
  'Civil',
  'Familia',
  'Penal',
  'Contencioso Adm.',
  'Constitucional',
  'Otros'
];

let activeTab = 'chat';
let isScanning = false;

function getSelectedEngine() {
  try {
    const val = localStorage.getItem(SCANNER_ENGINE_KEY);
    return val === 'ocr_space' ? 'ocr_space' : 'gemini';
  } catch {
    return 'gemini';
  }
}

function setSelectedEngine(engine) {
  const clean = engine === 'ocr_space' ? 'ocr_space' : 'gemini';
  try {
    localStorage.setItem(SCANNER_ENGINE_KEY, clean);
  } catch {
    // ignore storage errors
  }
  return clean;
}

function initAdminEngineToggle() {
  const adminModal = document.getElementById('adminPanelModal');
  const body = adminModal?.querySelector('.mini-modal-body');
  if (!body || document.getElementById('adminScannerEngineRow')) return;

  const row = document.createElement('div');
  row.id = 'adminScannerEngineRow';
  row.className = 'admin-scanner-engine-row';
  const current = getSelectedEngine();
  row.innerHTML = `
    <span class="admin-scanner-engine-label">Motor del Escáner de Fotos</span>
    <p class="admin-scanner-engine-sub">Elige entre IA multimodal (Gemini) o lectura determinística SIJ (OCR.space).</p>
    <div class="admin-engine-segmented" role="radiogroup" aria-label="Motor del Escáner">
      <button type="button" class="admin-engine-btn ${current === 'gemini' ? 'active' : ''}" data-engine="gemini" role="radio" aria-checked="${current === 'gemini'}">
        Gemini IA
      </button>
      <button type="button" class="admin-engine-btn ${current === 'ocr_space' ? 'active' : ''}" data-engine="ocr_space" role="radio" aria-checked="${current === 'ocr_space'}">
        OCR.space (SIJ)
      </button>
    </div>
  `;
  body.appendChild(row);

  const btns = row.querySelectorAll('.admin-engine-btn');
  btns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = setSelectedEngine(btn.dataset.engine);
      btns.forEach((b) => {
        const isActive = b.dataset.engine === next;
        b.classList.toggle('active', isActive);
        b.setAttribute('aria-checked', String(isActive));
      });
    });
  });
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeHeaderKey(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[*_`~>•\-:°º]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizeEspecialidadValue(raw) {
  const clean = normalizeHeaderKey(raw);
  if (!clean) return '';
  if (clean.includes('laboral')) return 'Laboral';
  if (clean.includes('civil')) return 'Civil';
  if (clean.includes('familia')) return 'Familia';
  if (clean.includes('penal')) return 'Penal';
  if (clean.includes('contencioso') || clean.includes('adm')) return 'Contencioso Adm.';
  if (clean.includes('constitucional') || clean.includes('amparo') || clean.includes('habeas')) return 'Constitucional';
  if (clean.includes('otro')) return 'Otros';
  const exact = ALLOWED_ESPECIALIDADES.find((e) => e.toLowerCase() === clean);
  return exact || '';
}

function parseExpedienteText(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return {};

  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch && text.startsWith('{')) {
    try {
      const obj = JSON.parse(jsonMatch[0]);
      if (obj && typeof obj === 'object') {
        return {
          expediente: String(obj.expediente || obj.numero_expediente || '').trim(),
          especialidad: normalizeEspecialidadValue(obj.especialidad || ''),
          materia: String(obj.materia || obj.delito || '').trim(),
          juzgado_sala: String(obj.juzgado_sala || obj.juzgado || obj.fiscalia || '').trim(),
          especialista_legal: String(obj.especialista_legal || obj.especialista || obj.fiscal || '').trim(),
          demandante: String(obj.demandante || obj.agraviado || '').trim(),
          demandado: String(obj.demandado || obj.imputado || '').trim(),
          ultima_resolucion: String(obj.ultima_resolucion || obj.resolucion || '').trim(),
          fecha_ultima: String(obj.fecha_ultima || obj.fecha || '').trim()
        };
      }
    } catch {
      // Continuar con el parser por líneas
    }
  }

  const result = {
    expediente: '',
    especialidad: '',
    materia: '',
    juzgado_sala: '',
    especialista_legal: '',
    demandante: '',
    demandado: '',
    ultima_resolucion: '',
    fecha_ultima: ''
  };

  const labelRules = [
    ['expediente', ['expediente', 'n expediente', 'no expediente', 'numero de expediente', 'carpeta fiscal', 'exp']],
    ['especialidad', ['especialidad']],
    ['materia', ['materia', 'materia especifica', 'delito', 'proceso']],
    ['juzgado_sala', ['juzgado / sala', 'juzgado sala', 'juzgado', 'sala', 'fiscalia', 'organo jurisdiccional', 'dependencia']],
    ['especialista_legal', ['especialista legal', 'especialista / fiscal', 'especialista fiscal', 'especialista', 'secretario', 'fiscal responsable', 'fiscal']],
    ['demandante', ['demandante / agraviado', 'demandante agraviado', 'demandante', 'agraviado', 'denunciante']],
    ['demandado', ['demandado / imputado', 'demandado imputado', 'demandado', 'imputado', 'denunciado', 'investigado']],
    ['ultima_resolucion', ['ultima resolucion', 'ultima res', 'resolucion', 'res']],
    ['fecha_ultima', ['fecha de ultima resolucion', 'fecha ultima resolucion', 'fecha resolucion', 'fecha ultima', 'fecha']]
  ];

  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.replace(/^\s*[-*•]+\s*/, '').trim();
    if (!line) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;

    const rawLabel = line.slice(0, colonIdx);
    let rawValue = line.slice(colonIdx + 1).replace(/^\*+\s*/, '').replace(/\s*\*+$/, '').trim();
    if (!rawValue || /^(-|n\/a|no especificado|no disponible|ninguno|ninguna)$/i.test(rawValue)) continue;

    const normLabel = normalizeHeaderKey(rawLabel);
    if (!normLabel) continue;

    let matchedField = '';
    for (const [field, synonyms] of labelRules) {
      if (synonyms.some((syn) => normLabel === syn || normLabel.startsWith(`${syn} `) || normLabel.includes(syn))) {
        matchedField = field;
        break;
      }
    }

    if (!matchedField) continue;

    if (matchedField === 'especialidad') {
      const normEsp = normalizeEspecialidadValue(rawValue);
      if (normEsp) result.especialidad = normEsp;
    } else if (!result[matchedField]) {
      result[matchedField] = rawValue;
    }
  }

  if (!result.expediente) {
    const pjMatch = text.match(/\b\d{4,5}-\d{4}-\d+-\d{4}-[A-Z]{2}-[A-Z]{2}-\d{2}\b/i);
    if (pjMatch) {
      result.expediente = pjMatch[0].toUpperCase();
    } else {
      const cfMatch = text.match(/\b(?:C\.?F\.?\s*)?\d{10,}-\d{4}-\d+-\d+\b/i);
      if (cfMatch) result.expediente = cfMatch[0].trim();
    }
  }

  return result;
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

function compressImageFile(file, rotationDeg = 0) {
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
        const swapAxes = rotationDeg === 90 || rotationDeg === 270;
        const canvas = document.createElement('canvas');
        canvas.width = swapAxes ? height : width;
        canvas.height = swapAxes ? width : height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('El navegador no pudo preparar la imagen para el escáner.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.save();
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((rotationDeg * Math.PI) / 180);
        ctx.drawImage(img, -width / 2, -height / 2, width, height);
        ctx.restore();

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

function countCoreFields(data) {
  return ['expediente', 'materia', 'demandante', 'demandado', 'ultima_resolucion'].filter(
    (k) => Boolean(String(data?.[k] || '').trim())
  ).length;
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
  initAdminEngineToggle();

  const aiPanel = document.getElementById('aiPanel');
  const aiMessages = document.getElementById('aiMessages');
  const aiComposerWrap = aiPanel?.querySelector('.ai-composer-wrap');
  const btnAiClear = document.getElementById('btnAiClear');

  if (!aiPanel || !aiMessages || !aiComposerWrap) return;
  if (document.getElementById('aiScannerView')) return;

  isolateScroll(aiPanel);
  isolateScroll(aiMessages);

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
          Envía una <strong>foto</strong> o pega el <strong>texto</strong> (ej. de Gemini Web o de la resolución) y extraeré los datos para que elijas <strong>Confirmar</strong> o <strong>Descartar</strong>.
        </div>
      </div>
    </div>

    <div class="ai-scanner-composer">
      <form class="ai-scanner-composer-form" id="aiScannerForm">
        <textarea
          id="aiScannerTextInput"
          class="ai-scanner-text-input"
          rows="1"
          placeholder="Pega aquí los datos o Ctrl+V una foto..."
          aria-label="Pegar texto de resolución o datos de Gemini"
        ></textarea>
        <div class="ai-scanner-composer-footer">
          <div class="ai-scanner-composer-actions">
            <button type="button" class="ai-scanner-pill-btn" id="btnScannerUpload" title="Subir imagen">
              <span class="material-symbols-outlined" aria-hidden="true">image</span>
              <span>Subir</span>
            </button>
            <button type="button" class="ai-scanner-pill-btn" id="btnScannerCamera" title="Tomar foto">
              <span class="material-symbols-outlined" aria-hidden="true">photo_camera</span>
              <span>Foto</span>
            </button>
          </div>
          <button type="submit" class="ai-scanner-send-btn" id="btnScannerSendText" title="Analizar texto" aria-label="Analizar texto" disabled>
            <span class="material-symbols-outlined" aria-hidden="true">arrow_upward</span>
          </button>
        </div>
      </form>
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
  const scannerForm = document.getElementById('aiScannerForm');
  const textInput = document.getElementById('aiScannerTextInput');
  const btnSendText = document.getElementById('btnScannerSendText');

  isolateScroll(thread);

  function scrollThreadToBottom() {
    thread.scrollTop = thread.scrollHeight;
  }

  function syncTextInputHeight() {
    textInput.style.height = 'auto';
    textInput.style.height = `${Math.min(textInput.scrollHeight, 96)}px`;
    btnSendText.disabled = isScanning || !textInput.value.trim();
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
      <div class="scan-bubble scan-bubble-photo">
        <img src="${escapeHtml(dataUrl)}" alt="Resolución enviada" class="scan-photo-thumb" />
      </div>
    `;
    thread.appendChild(wrap);
    scrollThreadToBottom();
    return wrap;
  }

  function appendUserTextBubble(text) {
    const wrap = document.createElement('div');
    wrap.className = 'scan-msg scan-msg-user';
    const preview = text.length > 280 ? `${text.slice(0, 280)}…` : text;
    wrap.innerHTML = `
      <div class="scan-bubble">
        <div class="scan-user-text">${escapeHtml(preview)}</div>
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
      appendBotMessage(
        'No pude identificar campos en ese texto/imagen. Usa líneas como "Expediente: ...", "Materia: ...", "Demandante: ...", etc.',
        'scan-bubble-error'
      );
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
      appendBotMessage('Descartado. Envía otra foto o pega otro texto cuando quieras.', 'scan-bubble-muted');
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

  function handleTextSubmitted(raw) {
    const text = String(raw || '').trim();
    if (!text || isScanning) return;
    const userBubble = appendUserTextBubble(text);
    const parsed = parseExpedienteText(text);
    textInput.value = '';
    syncTextInputHeight();
    appendResultBubble(parsed, userBubble);
  }

  async function callExtractApi(img, engine) {
    const res = await fetch(getWorkerExtractUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        imageBase64: img.base64,
        mimeType: img.mimeType,
        engine
      })
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      throw new Error(json?.error || `No se pudo analizar la imagen (HTTP ${res.status}).`);
    }
    return json;
  }

  async function handleFileSelected(file) {
    if (!file || isScanning) return;
    isScanning = true;
    btnCamera.disabled = true;
    btnUpload.disabled = true;
    btnSendText.disabled = true;

    let userBubble = null;
    let thinkingBubble = null;
    const engine = getSelectedEngine();

    try {
      const img = await compressImageFile(file, 0);
      userBubble = appendUserImageBubble(img.dataUrl);
      thinkingBubble = appendThinkingBubble(
        engine === 'ocr_space' ? 'Leyendo resolución con OCR.space...' : 'Leyendo resolución con Gemini...'
      );

      let json = await callExtractApi(img, engine);
      let bestData = json.data || {};

      // Auto-rotación 90°/270° para fotos acostadas cuando se usa OCR.space
      if (engine === 'ocr_space' && (json.isVertical || countCoreFields(bestData) < 2)) {
        let bestScore = countCoreFields(bestData);
        for (const deg of [90, 270]) {
          const rotatedImg = await compressImageFile(file, deg);
          const retryJson = await callExtractApi(rotatedImg, engine);
          const retryData = retryJson.data || {};
          const score = countCoreFields(retryData);
          if (score > bestScore) {
            bestScore = score;
            bestData = retryData;
          }
          if (score >= 3 && !retryJson.isVertical) break;
        }
      }

      thinkingBubble.remove();
      thinkingBubble = null;
      appendResultBubble(bestData, userBubble);
    } catch (err) {
      if (thinkingBubble) thinkingBubble.remove();
      appendBotMessage(err?.message || 'Error al analizar la resolución.', 'scan-bubble-error');
    } finally {
      isScanning = false;
      btnCamera.disabled = false;
      btnUpload.disabled = false;
      syncTextInputHeight();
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

  textInput.addEventListener('input', syncTextInputHeight);
  textInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleTextSubmitted(textInput.value);
    }
  });
  scannerForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleTextSubmitted(textInput.value);
  });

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

  document.addEventListener('paste', (e) => {
    if (activeTab !== 'scanner' || aiPanel.classList.contains('hidden')) return;
    const items = e.clipboardData?.items;
    if (items) {
      for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleFileSelected(file);
            return;
          }
        }
      }
    }
    if (document.activeElement !== textInput) {
      const pastedText = e.clipboardData?.getData('text/plain');
      if (pastedText && pastedText.trim()) {
        e.preventDefault();
        textInput.value = pastedText.trim();
        syncTextInputHeight();
        textInput.focus();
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
