/**
 * Motor de Motion Graphics (GSAP + ScrollTrigger + Lenis) y feedback táctil Android.
 * Anima exclusivamente transform, opacity y clip-path para mantener 60fps estables en GPU.
 */

import { initScannerUI } from './scanner.js?v=20261221-6';

let lenisInstance = null;
let initialized = false;
let modalObserver = null;

function ensureScannerStylesheet() {
  if (typeof document === 'undefined') return;
  if (document.querySelector('link[data-scanner-css]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'scanner.css?v=20261221-6';
  link.dataset.scannerCss = '1';
  document.head.appendChild(link);
}

function isAnyModalOpen() {
  return Boolean(
    document.querySelector(
      '.wide-modal:not(.hidden), .mini-modal:not(.hidden), .backdrop:not(.hidden)'
    )
  );
}

function syncBackgroundScrollLock() {
  const locked = isAnyModalOpen();
  document.documentElement.classList.toggle('modal-scroll-locked', locked);
  document.body.classList.toggle('modal-scroll-locked', locked);
  if (lenisInstance) {
    if (locked) {
      lenisInstance.stop();
    } else {
      lenisInstance.start();
    }
  }
}

function initModalScrollLockObserver() {
  if (modalObserver || typeof MutationObserver === 'undefined') return;
  modalObserver = new MutationObserver(() => {
    syncBackgroundScrollLock();
  });
  document
    .querySelectorAll('.wide-modal, .mini-modal, .backdrop')
    .forEach((el) => {
      modalObserver.observe(el, { attributes: true, attributeFilter: ['class'] });
    });
  syncBackgroundScrollLock();
}

export function setThemeColor(hexColor) {
  const meta = document.getElementById('metaThemeColor');
  if (meta && hexColor) {
    meta.setAttribute('content', hexColor);
  }
}

export function initMotionEngine() {
  if (initialized) return;
  initialized = true;

  ensureScannerStylesheet();
  try {
    initScannerUI();
  } catch (err) {
    console.warn('No se pudo inicializar el escáner IA:', err);
  }

  const gsap = window.gsap;
  const ScrollTrigger = window.ScrollTrigger;
  const Lenis = window.Lenis;

  if (gsap && ScrollTrigger) {
    gsap.registerPlugin(ScrollTrigger);
  }

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (Lenis && !prefersReduced) {
    lenisInstance = new Lenis({
      lerp: 0.1,
      smoothWheel: true,
      syncTouch: false,
      prevent: (node) =>
        Boolean(
          node &&
            node.closest &&
            node.closest(
              '#aiPanel, .ai-panel, #aiMessages, #aiScannerThread, .wide-modal, .wide-modal-body, .mini-modal, .mini-modal-body, .backdrop, [role="dialog"], [data-lenis-prevent]'
            )
        )
    });

    if (gsap && ScrollTrigger) {
      lenisInstance.on('scroll', ScrollTrigger.update);
      gsap.ticker.add((time) => {
        lenisInstance.raf(time * 1000);
      });
      gsap.ticker.lagSmoothing(0);
    } else {
      const raf = (time) => {
        lenisInstance.raf(time);
        requestAnimationFrame(raf);
      };
      requestAnimationFrame(raf);
    }
  }

  initModalScrollLockObserver();
  initTactileFeedback();
  initWorkspaceScrollChoreography();
}

function initTactileFeedback() {
  const gsap = window.gsap;
  if (!gsap) return;

  const SELECTOR =
    '.persona-card, .btn-primary, .btn-secondary, .sidebar-item, .mobile-nav-btn, .ai-quick-btn, .ai-fab, .btn-welcome-edit, .ai-tab-btn, .ai-scanner-pill-btn, .scan-action-btn';

  let activeEl = null;

  document.addEventListener(
    'pointerdown',
    (e) => {
      const target = e.target.closest(SELECTOR);
      if (!target || target.disabled) return;
      activeEl = target;
      gsap.to(target, {
        scale: 0.96,
        duration: 0.12,
        ease: 'power2.out',
        overwrite: 'auto'
      });
    },
    { passive: true }
  );

  const release = () => {
    if (!activeEl) return;
    const el = activeEl;
    activeEl = null;
    gsap.to(el, {
      scale: 1,
      duration: 0.36,
      ease: 'elastic.out(1, 0.55)',
      overwrite: 'auto',
      clearProps: 'transform'
    });
  };

  document.addEventListener('pointerup', release, { passive: true });
  document.addEventListener('pointercancel', release, { passive: true });
}

function initWorkspaceScrollChoreography() {
  const gsap = window.gsap;
  const ScrollTrigger = window.ScrollTrigger;
  if (!gsap || !ScrollTrigger) return;

  const topbar = document.querySelector('.topbar');
  if (!topbar) return;

  const mm = gsap.matchMedia();
  mm.add('(prefers-reduced-motion: no-preference)', () => {
    ScrollTrigger.create({
      start: 'top -12',
      end: 'max',
      onToggle: (self) => {
        topbar.classList.toggle('is-scrolled', self.isActive);
      }
    });
  });
}

export function playWelcomeChoreography() {
  setThemeColor('#0B192C');
  const gsap = window.gsap;
  if (!gsap) return;

  const mm = gsap.matchMedia();
  mm.add('(prefers-reduced-motion: no-preference)', () => {
    const tl = gsap.timeline({ defaults: { ease: 'power4.out' } });
    const brandLogo = document.querySelector('.welcome-brand-logo');
    const brandWave = document.querySelector('.welcome-brand-wave');
    const title = document.querySelector('.welcome-title');
    const editBtn = document.querySelector('.btn-welcome-edit');
    const cards = document.querySelectorAll('#personasGrid .persona-card');

    if (brandLogo) {
      tl.fromTo(
        brandLogo,
        { opacity: 0, scale: 0.92, y: 14 },
        { opacity: 1, scale: 1, y: 0, duration: 0.65 },
        0
      );
    }
    if (brandWave) {
      tl.fromTo(
        brandWave,
        { opacity: 0, x: -16 },
        { opacity: 1, x: 0, duration: 0.6 },
        0.06
      );
    }
    if (title) {
      tl.fromTo(
        title,
        { opacity: 0, y: 16 },
        { opacity: 1, y: 0, duration: 0.5 },
        0.08
      );
    }
    if (editBtn) {
      tl.fromTo(
        editBtn,
        { opacity: 0, y: -10 },
        { opacity: 1, y: 0, duration: 0.4 },
        0.12
      );
    }
    if (cards.length) {
      tl.fromTo(
        cards,
        { opacity: 0, y: 18, scale: 0.96 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.48,
          stagger: 0.045,
          clearProps: 'transform'
        },
        0.14
      );
    }
  });
}

export function playWorkspaceReveal() {
  setThemeColor('#FFFFFF');
  if (lenisInstance) {
    lenisInstance.scrollTo(0, { immediate: true });
  } else {
    window.scrollTo(0, 0);
  }

  const gsap = window.gsap;
  const ScrollTrigger = window.ScrollTrigger;
  if (!gsap) return;

  const mm = gsap.matchMedia();
  mm.add('(prefers-reduced-motion: no-preference)', () => {
    const kpis = document.querySelectorAll('.kpi-card');
    const toolbar = document.querySelector('.toolbar');
    const rows = document.querySelectorAll('#tableBody tr, #mobileCards .mobile-card');

    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
    if (kpis.length) {
      tl.fromTo(
        kpis,
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: 0.38, stagger: 0.04, clearProps: 'transform' },
        0
      );
    }
    if (toolbar) {
      tl.fromTo(
        toolbar,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.35, clearProps: 'transform' },
        0.06
      );
    }
    if (rows.length) {
      tl.fromTo(
        Array.from(rows).slice(0, 14),
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.34, stagger: 0.02, clearProps: 'transform' },
        0.1
      );
    }
    if (ScrollTrigger) {
      setTimeout(() => ScrollTrigger.refresh(), 120);
    }
  });
}
