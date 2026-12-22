/**
 * ============================================================================
 *  pcb-scrollbar.js — Embedded PCB Signal Bus & Oscilloscope Scrollbar
 *                     + Nav-Docked Live Oscilloscope + Technician Pixel Bear
 * ============================================================================
 *  [ON / OFF 스위치]
 *  true  : 전자공학 PCB 오실로스코프 + 픽셀 곰돌이 커스텀 스크롤바 활성화
 *  false : 비활성화 (브라우저 기본 스크롤바로 즉시 복원)
 *
 *  런타임 제어:
 *    window.pcbScrollbar.setEnabled(true | false)
 *    window.pcbScrollbar.toggle()
 *    teddy.scrollbar()
 * ============================================================================
 */
const ENABLE_PCB_SCROLLBAR = true;

(function () {
  'use strict';

  const BEAR_CHIPS = [
    '3.3V STABLE!',
    'CLK 168MHz',
    'DMA SYNC OK',
    'NO SHORT!',
    'SPI 42MHz',
    'GND OK ʕ•ᴥ•ʔ',
    'ADC READY',
    'PCB GOOD!'
  ];

  const INITIAL_ENABLED = typeof window.ENABLE_PCB_SCROLLBAR === 'boolean'
    ? window.ENABLE_PCB_SCROLLBAR
    : ENABLE_PCB_SCROLLBAR;

  const isReducedMotion = () =>
    Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const isCompactViewport = () =>
    Boolean(
      window.innerWidth <= 768 ||
      (window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches)
    );

  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

  // Pages that have their own dedicated bear actor (Home pixel-pet, Contact Easter Egg)
  // omit the scrollbar bear entirely so there is strictly 1 bear & the Contact Easter Egg stays a surprise.
  function shouldOmitScrollbarBear() {
    return Boolean(
      window.__pixelPet ||
      document.querySelector(
        '.pixel-pet, .bento-grid, script[src*="pixel-pet.js"], #contact-3d-container, script[src*="contact-bear-easter-egg.js"]'
      )
    );
  }

  // Active external bear owners (e.g. 'about-scroll') persisted across ON/OFF toggles
  const externalBearOwners = new Set();

  // Active runtime instance (null when disabled)
  let instance = null;

  function createScrollbarInstance() {
    const bearEnabledOnPage = !shouldOmitScrollbarBear();

    // ── Build Slim Right-Edge PCB Rail DOM (Zero Content Intrusion) ──
    const root = document.createElement('aside');
    root.className = 'pcb-sb is-hidden' +
      (bearEnabledOnPage ? '' : ' is-no-bear') +
      (externalBearOwners.size > 0 ? ' is-bear-ceded' : '');
    root.setAttribute('aria-label', 'PCB 페이지 스크롤바');
    root.setAttribute('data-pcb-scrollbar', '1');

    const canvas = document.createElement('canvas');
    canvas.className = 'pcb-sb__canvas';
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');

    const rail = document.createElement('div');
    rail.className = 'pcb-sb__rail';
    rail.setAttribute('role', 'scrollbar');
    rail.setAttribute('aria-orientation', 'vertical');
    rail.setAttribute('aria-valuemin', '0');
    rail.setAttribute('aria-valuemax', '100');
    rail.setAttribute('aria-valuenow', '0');

    const thumb = document.createElement('div');
    thumb.className = 'pcb-sb__thumb';
    thumb.setAttribute('aria-hidden', 'true');

    const chipCore = document.createElement('div');
    chipCore.className = 'pcb-sb__chip-core';
    const pin1 = document.createElement('span');
    pin1.className = 'pcb-sb__pin1';
    const led = document.createElement('span');
    led.className = 'pcb-sb__led';
    const notch = document.createElement('span');
    notch.className = 'pcb-sb__notch';
    chipCore.append(pin1, led, notch);
    thumb.appendChild(chipCore);

    const bearAnchor = document.createElement('div');
    bearAnchor.className = 'pcb-sb__bear-anchor';

    const bearBtn = document.createElement('button');
    bearBtn.type = 'button';
    bearBtn.className = 'pcb-sb__bear-btn';
    bearBtn.setAttribute('aria-label', '회로 점검 곰돌이');
    bearBtn.title = 'PCB 테크니션 곰돌이 (클릭해 보세요!)';

    const bearSprite = document.createElement('span');
    bearSprite.className = 'pcb-sb__bear-sprite pose-idle';
    bearSprite.setAttribute('aria-hidden', 'true');
    bearBtn.appendChild(bearSprite);
    bearAnchor.append(bearBtn);

    const viaTip = document.createElement('div');
    viaTip.className = 'pcb-sb__via-tip';
    viaTip.setAttribute('aria-hidden', 'true');
    const viaTipTag = document.createElement('span');
    viaTipTag.className = 'pcb-sb__via-tag';
    const viaTipText = document.createElement('span');
    viaTip.append(viaTipTag, viaTipText);

    root.append(canvas, rail, thumb, bearAnchor, viaTip);
    document.body.appendChild(root);

    // ── Build Nav-Docked Live Oscilloscope Strip (Zero Content Overlap) ──
    const navEl = document.querySelector('.nav');
    const dock = document.createElement('div');
    dock.className = 'pcb-sb-dock is-hidden';
    dock.setAttribute('aria-hidden', 'true');

    const scopeCanvas = document.createElement('canvas');
    scopeCanvas.className = 'pcb-sb-dock__scope';
    scopeCanvas.width = 144;
    scopeCanvas.height = 36;
    const scopeCtx = scopeCanvas.getContext('2d');

    const dockAddr = document.createElement('span');
    dockAddr.className = 'pcb-sb-dock__addr';
    dockAddr.textContent = '0x0000';

    const sepAddr = document.createElement('span');
    sepAddr.className = 'pcb-sb-dock__sep pcb-sb-dock__sep--addr';

    const dockVolt = document.createElement('span');
    dockVolt.className = 'pcb-sb-dock__volt';
    dockVolt.textContent = '0.00V';

    const sepVolt = document.createElement('span');
    sepVolt.className = 'pcb-sb-dock__sep pcb-sb-dock__sep--volt';

    const dockPct = document.createElement('span');
    dockPct.className = 'pcb-sb-dock__pct';
    dockPct.textContent = '0%';

    const sepStatus = document.createElement('span');
    sepStatus.className = 'pcb-sb-dock__sep pcb-sb-dock__sep--status';

    const dockStatus = document.createElement('span');
    dockStatus.className = 'pcb-sb-dock__status';
    dockStatus.textContent = 'IDLE';

    dock.append(scopeCanvas, dockAddr, sepAddr, dockVolt, sepVolt, dockPct, sepStatus, dockStatus);
    if (navEl) {
      navEl.appendChild(dock);
    }

    document.documentElement.classList.add('pcb-scrollbar-on');

    // ── State & Physics ──
    let destroyed = false;
    let rafId = 0;
    let lastTime = 0;

    let canvasW = 84;
    let canvasH = 600;
    let trackTopPad = 24;
    let trackBottomPad = 20;
    let trackLen = 556;
    let trackX = 71; // center X of main copper bus inside canvas
    let compact = isCompactViewport();

    let docH = 1;
    let winH = 1;
    let maxScroll = 0;
    let scrollY = window.scrollY;
    let lastScrollY = scrollY;
    let lastScrollTs = performance.now();
    let progress = 0;
    let thumbH = 64;
    let thumbTop = 24;
    let thumbCenterY = 56;

    // Velocity & Oscilloscope physics
    let instVel = 0;
    let smoothVel = 0;
    let waveEnergy = 0;
    let wavePhase = 0;
    let isOverclock = false;

    // Jelly stretch spring on IC chip thumb
    let stretchVal = 0;
    let stretchVel = 0;

    // Bear physics & state machine
    let bearOffsetY = 0;
    let bearVelY = 0;
    let bearPose = 'idle';
    let bearFacing = -1;
    let bearBackflipUntil = 0;
    let bearCelebrateUntil = 0;
    let bearInspectUntil = 0;
    let lastInspectAt = performance.now();
    let lastInteractionAt = performance.now();
    let statusFlashText = '';
    let statusFlashTimer = null;
    let scrollIdleTimer = null;
    let dockActiveTimer = null;
    let sectionRescanTimer = null;
    let viaSettleTimer = null;

    // Interaction states
    let isHovered = false;
    let hoverAlpha = 0;
    let pointerY = -999;
    let isDragging = false;
    let dragPointerId = null;
    let dragGrabOffsetY = 0;
    let isScrollingActive = false;
    let dockFitVisible = true;
    let externalBearActive = document.documentElement.dataset.bearScrollbar === '1';

    // Boundary bounce tracking
    let wasAtTop = scrollY <= 2;
    let wasAtBottom = false;

    // Section Vias
    let sections = [];
    let activeSectionIdx = -1;
    let hoveredViaIdx = -1;
    let lastPassedViaIdx = -1;

    // Visual Particle Pools (bounded for crisp 60fps)
    const pulses = [];
    const sparks = [];
    const ripples = [];
    const afterimages = [];
    const scopeSamples = new Float32Array(44);
    let scopeWriteAccum = 0;
    let pulseSpawnAccum = 0;
    let sparkSpawnAccum = 0;
    let afterimageAccum = 0;

    let lastDockKey = '';

    // ── Theme Palette Reader ──
    function getPalette() {
      const isLight = document.body.classList.contains('light-mode') ||
        document.documentElement.classList.contains('light-mode-init');
      if (isLight) {
        return {
          accent: '#00a36c',
          accentRgb: '0, 163, 108',
          secondary: '#2563eb',
          secondaryRgb: '37, 99, 235',
          gold: '#d97706',
          goldRgb: '217, 119, 6',
          copperDim: 'rgba(0, 130, 86, 0.22)',
          subTrace: 'rgba(0, 130, 86, 0.16)',
          viaHole: '#f5f5fa',
          tickColor: 'rgba(17, 24, 39, 0.26)',
          silkText: 'rgba(0, 122, 82, 0.56)',
          glowAlpha: 0.45
        };
      }
      return {
        accent: '#00e5a0',
        accentRgb: '0, 229, 160',
        secondary: '#38bdf8',
        secondaryRgb: '56, 189, 248',
        gold: '#fbbf24',
        goldRgb: '251, 191, 36',
        copperDim: 'rgba(0, 229, 160, 0.20)',
        subTrace: 'rgba(0, 229, 160, 0.14)',
        viaHole: '#0a0a0f',
        tickColor: 'rgba(240, 240, 245, 0.24)',
        silkText: 'rgba(0, 229, 160, 0.46)',
        glowAlpha: 0.85
      };
    }

    // ── Particle Spawners ──
    function spawnPulse(y, dir, opts) {
      if (isReducedMotion() || pulses.length > 26) return;
      const o = opts || {};
      pulses.push({
        y: y,
        vy: dir * (o.speed || (240 + Math.random() * 240)),
        lane: o.lane !== undefined ? o.lane : (Math.random() < 0.35 ? 1 : 0),
        life: 0,
        maxLife: o.maxLife || (0.45 + Math.random() * 0.4),
        len: o.len || (18 + Math.random() * 18),
        color: o.color || null
      });
    }

    function spawnSparks(x, y, count, opts) {
      if (isReducedMotion()) return;
      const o = opts || {};
      const speedMin = o.speedMin || 36;
      const speedMax = o.speedMax || 135;
      for (let i = 0; i < count; i++) {
        if (sparks.length > 64) sparks.shift();
        const angle = o.angle !== undefined
          ? o.angle + (Math.random() - 0.5) * (o.spread || Math.PI * 1.1)
          : Math.PI * 0.55 + Math.random() * Math.PI * 0.9;
        const spd = speedMin + Math.random() * (speedMax - speedMin);
        sparks.push({
          x: x + (Math.random() - 0.5) * 4,
          y: y + (Math.random() - 0.5) * 4,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd + (o.vyBias || 0),
          life: 0,
          maxLife: 0.26 + Math.random() * 0.34,
          size: o.size || (1.3 + Math.random() * 1.6),
          gravity: o.gravity !== undefined ? o.gravity : 240,
          color: o.color || (Math.random() < 0.48 ? 'gold' : 'accent'),
          bit: o.noBit ? null : (Math.random() < 0.22 ? (Math.random() < 0.5 ? '0' : '1') : null)
        });
      }
    }

    function spawnRipple(x, y, opts) {
      if (isReducedMotion() || ripples.length > 14) return;
      const o = opts || {};
      ripples.push({
        x: x,
        y: y,
        r: o.startR || 3,
        maxR: o.maxR || 20,
        life: 0,
        maxLife: o.maxLife || 0.48,
        color: o.color || 'accent'
      });
    }

    function spawnAfterimage(y) {
      if (isReducedMotion() || compact || afterimages.length > 8) return;
      afterimages.push({
        y: y,
        life: 0,
        maxLife: 0.24
      });
    }

    // ── Nav-Dock Status Flash (Replaces floating speech bubbles that covered content) ──
    function flashDockStatus(text, durationMs) {
      if (!navEl || !text) return;
      statusFlashText = text;
      dock.classList.add('is-status-flash', 'is-active');
      updateDockReadout();
      if (statusFlashTimer) clearTimeout(statusFlashTimer);
      statusFlashTimer = setTimeout(() => {
        statusFlashText = '';
        dock.classList.remove('is-status-flash');
        if (!isHovered && !isDragging && !isScrollingActive) {
          dock.classList.remove('is-active');
        }
        updateDockReadout();
        statusFlashTimer = null;
      }, durationMs || 1500);
    }

    function wakeDockTemporarily(ms) {
      if (!navEl) return;
      dock.classList.add('is-active');
      if (dockActiveTimer) clearTimeout(dockActiveTimer);
      dockActiveTimer = setTimeout(() => {
        if (!isHovered && !isDragging && !statusFlashText) {
          dock.classList.remove('is-active');
        }
        dockActiveTimer = null;
      }, ms || 1200);
    }

    // Dynamically measure space between .nav__links and .nav__actions so dock NEVER collides
    function layoutNavDock() {
      if (!navEl || compact) {
        dockFitVisible = false;
        dock.classList.add('is-fit-hidden');
        return;
      }
      const linksEl = navEl.querySelector('.nav__links');
      const actionsEl = navEl.querySelector('.nav__actions');
      if (!linksEl || !actionsEl) {
        dockFitVisible = false;
        dock.classList.add('is-fit-hidden');
        return;
      }
      const navRect = navEl.getBoundingClientRect();
      const linksRect = linksEl.getBoundingClientRect();
      const actionsRect = actionsEl.getBoundingClientRect();
      const gap = actionsRect.left - linksRect.right - 16;
      const rightOffset = Math.max(54, Math.round(navRect.right - actionsRect.left + 10));

      dock.style.right = rightOffset + 'px';

      if (gap < 84) {
        dockFitVisible = false;
        dock.classList.add('is-fit-hidden');
      } else {
        dockFitVisible = true;
        dock.classList.remove('is-fit-hidden');
        dock.classList.toggle('is-compact', gap < 270);
        dock.classList.toggle('is-mini', gap < 148);
      }
    }

    function syncBearCededClass() {
      const ceded = externalBearOwners.size > 0 || externalBearActive;
      root.classList.toggle('is-bear-ceded', ceded);
      if (ceded) {
        updateViaTooltip(-1);
      }
    }

    function getBearAnchorViewportPos() {
      const rect = root.getBoundingClientRect();
      const bearH = compact ? 24 : 30;
      const restingY = thumbTop - bearH + 4;
      const clampedY = Math.max(0, Math.min(canvasH - bearH, restingY));
      return {
        x: rect.right - (compact ? 12 : 16),
        y: rect.top + clampedY + bearH,
        size: bearH
      };
    }

    function getThumbViewportMetrics(targetScrollY) {
      const curDocH = Math.max(1, document.documentElement.scrollHeight);
      const curWinH = Math.max(1, window.innerHeight);
      const curMax = Math.max(0, curDocH - curWinH);
      const r = curMax > 0 ? clamp(targetScrollY / curMax, 0, 1) : 0;
      const travel = Math.max(0, trackLen - thumbH);
      const tTopLocal = trackTopPad + r * travel;
      const rect = root.getBoundingClientRect();
      const tTopViewport = rect.top + tTopLocal;
      return {
        thumbTop: tTopViewport,
        thumbH: thumbH,
        thumbCenterY: tTopViewport + thumbH * 0.5,
        thumbLeftX: rect.right - (compact ? 12 : 21)
      };
    }

    function canReceiveBear() {
      return !destroyed && bearEnabledOnPage && !compact && maxScroll > 6;
    }

    function onBearClaimed(opts) {
      syncBearCededClass();
      if (opts && opts.burst && !isReducedMotion()) {
        const launchY = Math.max(12, thumbTop - 4);
        spawnSparks(trackX - 4, launchY, 10, {
          angle: Math.PI * 0.85,
          spread: 1.1,
          speedMin: 40,
          speedMax: 120,
          color: 'accent'
        });
        spawnRipple(trackX, launchY, { maxR: 22, color: 'accent' });
        startLoop();
      }
    }

    function onBearReleased(opts) {
      syncBearCededClass();
      if (externalBearOwners.size === 0 && bearEnabledOnPage) {
        if (opts && opts.landBounce && !isReducedMotion()) {
          bearVelY = -115;
          stretchVel = -1.8;
          const landY = Math.max(12, thumbTop - 2);
          spawnSparks(trackX - 4, landY, 12, {
            angle: Math.PI,
            spread: 1.3,
            speedMin: 38,
            speedMax: 125,
            color: 'gold'
          });
          spawnRipple(trackX, landY, { maxR: 24, color: 'gold' });
          spawnPulse(thumbCenterY, 1, { speed: 360, color: 'accent' });
          startLoop();
        }
        if (opts && opts.badge && !compact) {
          flashDockStatus(opts.badge, 1500);
        }
      }
    }

    // ── Bear Pose Helper ──
    function setBearPose(nextPose) {
      if (bearPose === nextPose) return;
      bearPose = nextPose;
      bearSprite.className = 'pcb-sb__bear-sprite pose-' + nextPose;
    }

    // ── Smart Section Via Scanner ──
    function cleanLabel(raw) {
      const s = String(raw || '').replace(/\s+/g, ' ').trim();
      if (!s) return '';
      return s.length > 20 ? s.slice(0, 19).trim() + '…' : s;
    }

    function extractSectionLabel(el, idx) {
      const custom = el.getAttribute('data-scrollbar-label');
      if (custom) return cleanLabel(custom);

      const heading = el.querySelector('h1, h2, .section-title, .section-label, h3');
      if (heading) {
        const raw = (heading.innerText && heading.innerText.trim()) || heading.textContent || '';
        const txt = cleanLabel(raw);
        if (txt) return txt;
      }

      if (el.id) {
        return cleanLabel(el.id.replace(/[-_]+/g, ' ').toUpperCase());
      }

      return 'SECTION ' + (idx + 1);
    }

    function scanSections() {
      const main = document.querySelector('main') || document.body;
      let nodes = Array.from(main.querySelectorAll(':scope > section, :scope > article, :scope > .container > section'));
      if (nodes.length < 2) {
        nodes = Array.from(main.querySelectorAll('section[id], h2[id], .project-section, .detail-section'));
      }
      if (nodes.length < 2) {
        nodes = Array.from(main.querySelectorAll('h2')).slice(0, 10);
      }

      const curScroll = window.scrollY;
      const curMax = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const navH = navEl ? navEl.getBoundingClientRect().height : 64;

      const rawList = [];
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        const rect = el.getBoundingClientRect();
        if (rect.height < 24 && el.tagName === 'SECTION') continue;
        const absTop = rect.top + curScroll;
        const targetScroll = clamp(absTop - navH - 12, 0, curMax);
        const ratio = clamp(targetScroll / curMax, 0.015, 0.975);
        const label = extractSectionLabel(el, rawList.length);
        if (!label) continue;
        rawList.push({
          el: el,
          label: label,
          targetScroll: targetScroll,
          ratio: ratio,
          tag: 'U' + (rawList.length + 1),
          ping: 0
        });
      }

      rawList.sort((a, b) => a.ratio - b.ratio);
      const filtered = [];
      for (let i = 0; i < rawList.length; i++) {
        const item = rawList[i];
        if (filtered.length > 0 && (item.ratio - filtered[filtered.length - 1].ratio) < 0.055) {
          continue;
        }
        item.tag = 'U' + (filtered.length + 1);
        filtered.push(item);
        if (filtered.length >= 9) break;
      }

      sections = filtered;
      updateActiveSection();
    }

    function updateActiveSection() {
      if (!sections.length) {
        activeSectionIdx = -1;
        return;
      }
      let best = 0;
      for (let i = 0; i < sections.length; i++) {
        if (progress >= sections[i].ratio - 0.03) {
          best = i;
        }
      }
      if (best !== activeSectionIdx) {
        activeSectionIdx = best;
        if (lastPassedViaIdx !== -1 && lastPassedViaIdx !== best && isScrollingActive) {
          const viaY = ratioToY(sections[best].ratio);
          sections[best].ping = 1;
          spawnRipple(trackX, viaY, { maxR: 18, color: 'gold', maxLife: 0.45 });
          spawnPulse(viaY, smoothVel >= 0 ? 1 : -1, { speed: 340, lane: 1, color: 'gold' });
        }
        lastPassedViaIdx = best;
      }
    }

    // ── Geometry & Metrics ──
    function ratioToY(r) {
      return trackTopPad + clamp(r, 0, 1) * trackLen;
    }

    function resizeCanvas() {
      compact = isCompactViewport();
      const rect = root.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvasW = compact ? 48 : 84;
      canvasH = Math.max(120, Math.round(rect.height || (window.innerHeight - 84)));
      canvas.width = Math.round(canvasW * dpr);
      canvas.height = Math.round(canvasH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      trackTopPad = compact ? 14 : (bearEnabledOnPage ? 34 : 22);
      trackBottomPad = compact ? 16 : 20;
      trackLen = Math.max(40, canvasH - trackTopPad - trackBottomPad);
      trackX = compact ? canvasW - 7 : canvasW - 13;
    }

    function refreshMetrics() {
      docH = Math.max(1, document.documentElement.scrollHeight);
      winH = Math.max(1, window.innerHeight);
      maxScroll = Math.max(0, docH - winH);
      scrollY = clamp(window.scrollY, 0, maxScroll);
      progress = maxScroll > 0 ? clamp(scrollY / maxScroll, 0, 1) : 0;

      const hasOverflow = maxScroll > 6;
      root.classList.toggle('is-hidden', !hasOverflow);
      dock.classList.toggle('is-hidden', !hasOverflow);
      if (!hasOverflow) return;

      resizeCanvas();
      layoutNavDock();

      const viewRatio = clamp(winH / docH, 0.06, 0.55);
      thumbH = clamp(Math.round(trackLen * viewRatio), compact ? 36 : 48, compact ? 84 : 112);
      thumb.style.height = thumbH + 'px';

      const travel = Math.max(0, trackLen - thumbH);
      thumbTop = trackTopPad + progress * travel;
      thumbCenterY = thumbTop + thumbH * 0.5;

      rail.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
      updateActiveSection();
      updateDomTransforms();
      drawFrame(0);
    }

    // ── Update Nav-Dock Telemetry Readout ──
    function updateDockReadout() {
      if (!navEl) return;
      const pct = Math.round(progress * 100);
      const hexAddr = '0x' + Math.round(progress * 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
      const volt = (progress * 3.3).toFixed(2) + 'V';
      const absVel = Math.abs(smoothVel);

      let statusText = '';
      if (statusFlashText) {
        statusText = statusFlashText;
      } else if (isOverclock) {
        statusText = '⚡168MHz';
      } else if (absVel > 1200) {
        statusText = (absVel * 0.042).toFixed(0) + 'kHz';
      } else if (absVel > 40) {
        statusText = (absVel * 0.85).toFixed(0) + 'Hz';
      } else if (isDragging) {
        statusText = 'MANUAL';
      } else if (activeSectionIdx >= 0 && sections[activeSectionIdx]) {
        statusText = sections[activeSectionIdx].tag + '·' + sections[activeSectionIdx].label;
      } else {
        statusText = 'IDLE';
      }

      const key = hexAddr + '|' + pct + '|' + statusText;
      if (key !== lastDockKey) {
        lastDockKey = key;
        dockAddr.textContent = hexAddr;
        dockVolt.textContent = volt;
        dockPct.textContent = pct + '%';
        dockStatus.textContent = statusText;
      }
    }

    // ── Update DOM Transforms ──
    function updateDomTransforms() {
      const travel = Math.max(0, trackLen - thumbH);
      thumbTop = trackTopPad + progress * travel;
      thumbCenterY = thumbTop + thumbH * 0.5;

      // Apply subtle jelly velocity stretch to IC chip thumb
      const sy = 1 + clamp(stretchVal, -0.14, 0.24);
      const sx = 1 - clamp(stretchVal, -0.1, 0.24) * 0.34;
      thumb.style.transform = `translate3d(0, ${thumbTop.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;

      // Position pixel bear neatly riding atop the IC chip thumb (skipped on Home or while ceded)
      if (bearEnabledOnPage) {
        const bearH = compact ? 24 : 30;
        const restingY = thumbTop - bearH + 4;
        const clampedBearY = Math.max(0, Math.min(canvasH - bearH, restingY + bearOffsetY));
        const tiltDeg = isDragging ? 0 : clamp(smoothVel * 0.004, -10, 10);
        bearAnchor.style.transform = `translate3d(0, ${clampedBearY.toFixed(1)}px, 0)`;
        bearBtn.style.transform = `scaleX(${bearFacing}) rotate(${tiltDeg.toFixed(1)}deg)`;
      }

      updateDockReadout();
    }

    // ── Canvas PCB & Oscilloscope Renderer ──
    function drawFrame(dt) {
      if (!ctx || canvasW <= 0 || canvasH <= 0) return;
      const pal = getPalette();

      ctx.clearRect(0, 0, canvasW, canvasH);

      const topY = trackTopPad;
      const botY = trackTopPad + trackLen;
      const activeY = clamp(thumbCenterY, topY, botY);

      // 1. Secondary 45° Mitered PCB Copper Bus Lanes (Desktop)
      if (!compact) {
        const subX1 = trackX - 8;
        const subX2 = trackX - 15;
        const segTop1 = topY + 26;
        const segBot1 = botY - 26;
        const midSplit1 = topY + trackLen * 0.34;
        const midSplit2 = topY + trackLen * 0.68;

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        ctx.beginPath();
        ctx.moveTo(trackX, topY + 8);
        ctx.lineTo(subX1, topY + 16);
        ctx.lineTo(subX1, midSplit1 - 12);
        ctx.lineTo(subX2, midSplit1 - 4);
        ctx.lineTo(subX2, midSplit2);
        ctx.lineTo(subX1, midSplit2 + 8);
        ctx.lineTo(subX1, segBot1);
        ctx.lineTo(trackX, botY - 8);
        ctx.strokeStyle = isOverclock
          ? `rgba(${pal.goldRgb}, ${0.24 + hoverAlpha * 0.25})`
          : `rgba(${pal.accentRgb}, ${0.14 + hoverAlpha * 0.24 + Math.min(0.2, waveEnergy * 0.14)})`;
        ctx.lineWidth = 1.15;
        ctx.stroke();

        // Short stub branches with decorative micro-vias (kept slim within right margin)
        const stubs = [
          { y0: segTop1 + 14, dx: -10 },
          { y0: midSplit1 + 26, dx: -9 },
          { y0: midSplit2 - 22, dx: -9 },
          { y0: segBot1 - 18, dx: -10 }
        ];
        for (let i = 0; i < stubs.length; i++) {
          const st = stubs[i];
          if (st.y0 < topY + 18 || st.y0 > botY - 18) continue;
          const energized = st.y0 <= activeY;
          ctx.beginPath();
          ctx.moveTo(subX1, st.y0);
          ctx.lineTo(subX1 + st.dx * 0.45, st.y0 + 5);
          ctx.lineTo(subX1 + st.dx, st.y0 + 5);
          ctx.strokeStyle = energized
            ? `rgba(${pal.accentRgb}, ${0.28 + hoverAlpha * 0.22})`
            : pal.subTrace;
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(subX1 + st.dx - 1.5, st.y0 + 5, 2.0, 0, Math.PI * 2);
          ctx.fillStyle = energized
            ? `rgba(${pal.goldRgb}, ${0.55 + hoverAlpha * 0.35})`
            : `rgba(${pal.goldRgb}, 0.24)`;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(subX1 + st.dx - 1.5, st.y0 + 5, 0.85, 0, Math.PI * 2);
          ctx.fillStyle = pal.viaHole;
          ctx.fill();
        }

        // Compact PCB Silkscreen labels aligned tightly within the rail margin
        ctx.font = '600 6.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = pal.silkText;
        // Hide VCC briefly only when the bear stands directly over the top pad at 0%
        if (!bearEnabledOnPage || externalBearOwners.size > 0 || progress > 0.04) {
          ctx.fillText('VCC', trackX, topY - 8);
        }
        ctx.fillText('GND', trackX, botY + 13);

        // Hover Precision Caliper Ruler Ticks
        if (hoverAlpha > 0.02) {
          ctx.strokeStyle = pal.tickColor;
          ctx.globalAlpha = hoverAlpha * 0.9;
          for (let t = 0; t <= 20; t++) {
            const ty = topY + (t / 20) * trackLen;
            const major = t % 2 === 0;
            const len = major ? 5 : 2.5;
            ctx.beginPath();
            ctx.moveTo(trackX + 5, ty);
            ctx.lineTo(trackX + 5 + len, ty);
            ctx.lineWidth = major ? 1 : 0.75;
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 2. Top & Bottom Terminal Via Pads
      const drawTerminalPad = (y, lit) => {
        ctx.beginPath();
        ctx.arc(trackX, y, compact ? 2.5 : 3.5, 0, Math.PI * 2);
        ctx.fillStyle = lit ? pal.gold : `rgba(${pal.goldRgb}, 0.45)`;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(trackX, y, compact ? 1 : 1.4, 0, Math.PI * 2);
        ctx.fillStyle = pal.viaHole;
        ctx.fill();
      };
      drawTerminalPad(topY, true);
      drawTerminalPad(botY, progress >= 0.985);

      // 3. Main Copper Signal Bus + Dual-Channel Live Oscilloscope Waveform
      const reduced = isReducedMotion();
      const ampBase = reduced ? 0 : Math.min(compact ? 11 : 20, waveEnergy * (compact ? 10 : 17));
      const squareBlend = clamp((waveEnergy - 0.75) * 1.4, 0, 1);

      const waveOffsetAt = (y, phaseShift, ampMul) => {
        if (ampBase < 0.2) return 0;
        const dist = y - activeY;
        const sigma = compact ? 75 : 135;
        const env = Math.exp(-(dist * dist) / (2 * sigma * sigma));
        if (env < 0.015) return 0;
        const freq1 = compact ? 0.085 : 0.068;
        const freq2 = freq1 * 2.15;
        const s1 = Math.sin(y * freq1 - wavePhase + phaseShift);
        const s2 = Math.sin(y * freq2 + wavePhase * 1.6 + phaseShift) * 0.35;
        const analog = s1 + s2;
        const digital = Math.tanh(3.8 * Math.sin(y * (freq1 * 1.4) - wavePhase * 1.3 + phaseShift));
        const mixed = analog * (1 - squareBlend) + digital * squareBlend;
        return (mixed * ampBase * ampMul - env * ampBase * 0.35 * ampMul) * env;
      };

      // Un-energized lower trace
      ctx.save();
      ctx.beginPath();
      if (ampBase < 0.2) {
        ctx.moveTo(trackX, activeY);
        ctx.lineTo(trackX, botY);
      } else {
        for (let y = activeY; y <= botY; y += 3) {
          const x = trackX + waveOffsetAt(y, 0, 0.75);
          if (y === activeY) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.lineTo(trackX, botY);
      }
      ctx.strokeStyle = pal.copperDim;
      ctx.lineWidth = compact ? 1.5 : 2;
      ctx.stroke();

      // CH2 Secondary Blue Phosphor Ghost Waveform
      if (ampBase > 0.6) {
        ctx.beginPath();
        const yStart = Math.max(topY, activeY - 220);
        const yEnd = Math.min(botY, activeY + 220);
        for (let y = yStart; y <= yEnd; y += 3) {
          const x = trackX + waveOffsetAt(y, 1.35, 0.82);
          if (y === yStart) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `rgba(${pal.secondaryRgb}, ${Math.min(0.65, waveEnergy * 0.45)})`;
        ctx.lineWidth = compact ? 1.1 : 1.5;
        ctx.stroke();
      }

      // CH1 Energized Main Copper Bus
      ctx.beginPath();
      if (ampBase < 0.2) {
        ctx.moveTo(trackX, topY);
        ctx.lineTo(trackX, activeY);
      } else {
        for (let y = topY; y <= activeY; y += 2.5) {
          const x = trackX + waveOffsetAt(y, 0, 1);
          if (y === topY) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.lineTo(trackX + waveOffsetAt(activeY, 0, 1), activeY);
      }
      const grad = ctx.createLinearGradient(0, topY, 0, Math.max(topY + 1, activeY));
      if (isOverclock) {
        grad.addColorStop(0, `rgba(${pal.accentRgb}, 0.85)`);
        grad.addColorStop(0.65, `rgba(${pal.secondaryRgb}, 0.95)`);
        grad.addColorStop(1, pal.gold);
      } else {
        grad.addColorStop(0, `rgba(${pal.secondaryRgb}, 0.55)`);
        grad.addColorStop(1, pal.accent);
      }
      ctx.strokeStyle = grad;
      ctx.lineWidth = compact ? 1.8 : (2.2 + hoverAlpha * 0.5);
      if (ampBase > 0.4 || isHovered || isDragging || externalBearActive) {
        ctx.shadowColor = isOverclock ? pal.gold : pal.accent;
        ctx.shadowBlur = isOverclock ? 12 : (7 * pal.glowAlpha);
      }
      ctx.stroke();
      ctx.restore();

      // 4. Overclock Plasma Lightning Arc under Bear/Thumb
      if ((isOverclock || externalBearActive) && !reduced && !compact) {
        ctx.save();
        const dir = smoothVel >= 0 ? -1 : 1;
        const arcLen = 28 + Math.min(34, Math.abs(smoothVel) * 0.008);
        const startY = thumbCenterY + dir * (thumbH * 0.35);
        ctx.beginPath();
        ctx.moveTo(trackX, startY);
        const steps = 6;
        for (let s = 1; s <= steps; s++) {
          const u = s / steps;
          const jitter = (Math.random() - 0.5) * 14 * (1 - u * 0.4);
          ctx.lineTo(trackX + jitter - 4 * u, startY + dir * arcLen * u);
        }
        ctx.strokeStyle = externalBearActive ? pal.accent : pal.gold;
        ctx.lineWidth = 1.6;
        ctx.shadowColor = externalBearActive ? pal.accent : pal.gold;
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.restore();
      }

      // 5. Overclock Afterimage Hologram Bars
      for (let i = afterimages.length - 1; i >= 0; i--) {
        const af = afterimages[i];
        af.life += dt;
        if (af.life >= af.maxLife) {
          afterimages.splice(i, 1);
          continue;
        }
        const alpha = (1 - af.life / af.maxLife) * 0.42;
        ctx.save();
        ctx.fillStyle = `rgba(${pal.secondaryRgb}, ${alpha})`;
        ctx.fillRect(trackX - 8, af.y - 10, 16, 20);
        ctx.strokeStyle = `rgba(${pal.goldRgb}, ${alpha * 1.2})`;
        ctx.lineWidth = 1;
        ctx.strokeRect(trackX - 8, af.y - 10, 16, 20);
        ctx.restore();
      }

      // 6. Section Via Pads
      if (!compact && sections.length > 0) {
        for (let i = 0; i < sections.length; i++) {
          const sec = sections[i];
          const vy = ratioToY(sec.ratio);
          const isPassed = progress >= sec.ratio - 0.015;
          const isCurrent = i === activeSectionIdx;
          const isViaHover = i === hoveredViaIdx;

          if (sec.ping > 0) {
            sec.ping = Math.max(0, sec.ping - dt * 2.4);
          }

          const distCursor = isHovered ? Math.abs(pointerY - vy) : 999;
          const proximity = clamp(1 - distCursor / 34, 0, 1);
          const baseR = isCurrent ? 3.8 : 3.0;
          const r = baseR + proximity * 2.1 + sec.ping * 1.8;

          if (isViaHover && externalBearOwners.size === 0 && !externalBearActive) {
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(trackX - r - 2, vy);
            ctx.lineTo(trackX - 18, vy);
            ctx.strokeStyle = pal.gold;
            ctx.lineWidth = 1.2;
            ctx.setLineDash([2, 2]);
            ctx.stroke();
            ctx.restore();
          }

          ctx.save();
          ctx.beginPath();
          ctx.arc(trackX, vy, r, 0, Math.PI * 2);
          ctx.fillStyle = isViaHover
            ? pal.gold
            : isCurrent
              ? pal.accent
              : isPassed
                ? `rgba(${pal.goldRgb}, 0.85)`
                : `rgba(${pal.goldRgb}, ${0.32 + hoverAlpha * 0.35})`;
          if (isCurrent || isViaHover || sec.ping > 0.1) {
            ctx.shadowColor = isViaHover ? pal.gold : pal.accent;
            ctx.shadowBlur = 8;
          }
          ctx.fill();

          ctx.beginPath();
          ctx.arc(trackX, vy, r * 0.45, 0, Math.PI * 2);
          ctx.fillStyle = isCurrent || isViaHover ? '#ffffff' : pal.viaHole;
          ctx.fill();
          ctx.restore();
        }
      }

      // 7. Traveling Current Signal Packets
      for (let i = pulses.length - 1; i >= 0; i--) {
        const p = pulses[i];
        p.life += dt;
        p.y += p.vy * dt;
        if (p.life >= p.maxLife || p.y < topY - 12 || p.y > botY + 12) {
          pulses.splice(i, 1);
          continue;
        }
        const fade = Math.sin((p.life / p.maxLife) * Math.PI);
        const px = p.lane === 1 && !compact ? (trackX - 8) : (trackX + waveOffsetAt(p.y, 0, 0.9));
        const tailY = p.y - Math.sign(p.vy) * p.len;
        const rgb = p.color === 'gold' ? pal.goldRgb : (p.color === 'blue' ? pal.secondaryRgb : pal.accentRgb);

        ctx.save();
        const pg = ctx.createLinearGradient(px, p.y, px, tailY);
        pg.addColorStop(0, `rgba(${rgb}, ${(0.95 * fade).toFixed(3)})`);
        pg.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.strokeStyle = pg;
        ctx.lineWidth = p.lane === 1 ? 1.8 : 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px, p.y);
        ctx.lineTo(px, tailY);
        ctx.stroke();

        ctx.fillStyle = `rgba(255, 255, 255, ${(0.9 * fade).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, p.y, p.lane === 1 ? 1.3 : 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 8. Electromagnetic Via/Impact Ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.life += dt;
        if (rp.life >= rp.maxLife) {
          ripples.splice(i, 1);
          continue;
        }
        const u = rp.life / rp.maxLife;
        const ease = 1 - Math.pow(1 - u, 3);
        const r = rp.r + (rp.maxR - rp.r) * ease;
        const alpha = (1 - u) * 0.78;
        const rgb = rp.color === 'gold' ? pal.goldRgb : pal.accentRgb;

        ctx.save();
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.4 * (1 - u * 0.5);
        ctx.stroke();
        ctx.restore();
      }

      // 9. ESD Spark & Binary Bit Particles
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        const prevX = sp.x;
        const prevY = sp.y;
        sp.vy += sp.gravity * dt;
        sp.vx *= Math.pow(0.25, dt);
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;

        const alpha = 1 - (sp.life / sp.maxLife);
        const rgb = sp.color === 'gold' ? pal.goldRgb : (sp.color === 'blue' ? pal.secondaryRgb : pal.accentRgb);

        ctx.save();
        if (sp.bit) {
          ctx.font = '700 8px "JetBrains Mono", monospace';
          ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.92).toFixed(3)})`;
          ctx.fillText(sp.bit, sp.x, sp.y);
        } else {
          ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 0.95).toFixed(3)})`;
          ctx.lineWidth = sp.size;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(prevX, prevY);
          ctx.lineTo(sp.x, sp.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 10. Nav-Docked Live 2-Channel Mini Oscilloscope Monitor
      if (dockFitVisible && !compact && scopeCtx) {
        drawMiniScope(pal);
      }
    }

    function drawMiniScope(pal) {
      const w = scopeCanvas.width;
      const h = scopeCanvas.height;
      const midY = h * 0.5;
      scopeCtx.clearRect(0, 0, w, h);

      // Subtle CRT graticule grid
      scopeCtx.strokeStyle = `rgba(${pal.accentRgb}, 0.16)`;
      scopeCtx.lineWidth = 1;
      scopeCtx.beginPath();
      scopeCtx.moveTo(0, midY);
      scopeCtx.lineTo(w, midY);
      for (let gx = 36; gx < w; gx += 36) {
        scopeCtx.moveTo(gx, 0);
        scopeCtx.lineTo(gx, h);
      }
      scopeCtx.stroke();

      // CH2 phase-shifted blue trace
      const len = scopeSamples.length;
      const stepX = w / (len - 1);
      scopeCtx.beginPath();
      for (let i = 0; i < len; i++) {
        const s = scopeSamples[(i + 3) % len] * 0.65;
        const x = i * stepX;
        const y = midY - s * (h * 0.36);
        if (i === 0) scopeCtx.moveTo(x, y);
        else scopeCtx.lineTo(x, y);
      }
      scopeCtx.strokeStyle = `rgba(${pal.secondaryRgb}, 0.48)`;
      scopeCtx.lineWidth = 1.5;
      scopeCtx.stroke();

      // CH1 primary live voltage/velocity trace
      scopeCtx.beginPath();
      for (let i = 0; i < len; i++) {
        const x = i * stepX;
        const y = midY - scopeSamples[i] * (h * 0.42);
        if (i === 0) scopeCtx.moveTo(x, y);
        else scopeCtx.lineTo(x, y);
      }
      scopeCtx.strokeStyle = isOverclock ? pal.gold : pal.accent;
      scopeCtx.lineWidth = 2.1;
      scopeCtx.stroke();

      // Live trigger beam dot
      const lastY = midY - scopeSamples[len - 1] * (h * 0.42);
      scopeCtx.fillStyle = '#ffffff';
      scopeCtx.beginPath();
      scopeCtx.arc(w - 2.5, lastY, 2.2, 0, Math.PI * 2);
      scopeCtx.fill();
    }

    // ── Main Physics & Animation Loop (Zero Idle Wakeups) ──
    function startLoop() {
      if (destroyed || rafId || document.hidden) return;
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }

    function tick(now) {
      rafId = 0;
      if (destroyed || document.hidden) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      instVel *= Math.pow(0.004, dt);
      smoothVel += (instVel - smoothVel) * Math.min(1, dt * 14);
      if (Math.abs(smoothVel) < 4) smoothVel = 0;

      const targetWave = isDragging
        ? Math.max(0.28, Math.min(1.1, Math.abs(smoothVel) / 1800))
        : externalBearActive
          ? 0.72
          : Math.min(1.5, Math.abs(smoothVel) / 1550);

      if (targetWave > waveEnergy) {
        waveEnergy += (targetWave - waveEnergy) * Math.min(1, dt * 18);
      } else {
        waveEnergy *= Math.pow(0.045, dt);
        if (waveEnergy < 0.003) waveEnergy = 0;
      }

      const phaseSpeed = 8 + Math.min(28, Math.abs(smoothVel) * 0.012);
      const phaseDir = smoothVel >= 0 ? 1 : -1;
      wavePhase += dt * phaseSpeed * phaseDir;

      // Push live samples into nav-docked oscilloscope ring buffer
      scopeWriteAccum += dt * 60;
      while (scopeWriteAccum >= 1) {
        scopeWriteAccum -= 1;
        scopeSamples.copyWithin(0, 1);
        const amp = isReducedMotion() ? 0 : Math.min(1, waveEnergy * 0.85);
        let sample = 0;
        if (amp > 0.01) {
          const sq = clamp((waveEnergy - 0.72) * 1.4, 0, 1);
          const sWave = Math.sin(wavePhase * 1.15) * 0.75 + Math.sin(wavePhase * 2.6) * 0.25;
          const dWave = Math.tanh(4.2 * Math.sin(wavePhase * 1.4));
          sample = (sWave * (1 - sq) + dWave * sq) * amp;
        }
        scopeSamples[scopeSamples.length - 1] = sample;
      }

      // Overclock mode detection
      const nextOverclock = !isReducedMotion() && (Math.abs(smoothVel) > 2100 || waveEnergy > 1.02);
      if (nextOverclock !== isOverclock) {
        isOverclock = nextOverclock;
        root.classList.toggle('is-overclock', isOverclock);
        dock.classList.toggle('is-overclock', isOverclock);
        if (isOverclock && !compact) {
          flashDockStatus('⚡ OVERCLOCK', 900);
        }
      }

      // Jelly velocity stretch spring
      const targetStretch = isReducedMotion() ? 0 : clamp(Math.abs(smoothVel) / 6500, 0, 0.22);
      const springForce = (targetStretch - stretchVal) * 210 - stretchVel * 17;
      stretchVel += springForce * dt;
      stretchVal += stretchVel * dt;

      // Bear spring offset physics
      const targetBearY = isReducedMotion() ? 0 : clamp(-smoothVel * 0.0022, -6, 6);
      const bearForce = (targetBearY - bearOffsetY) * 190 - bearVelY * 14;
      bearVelY += bearForce * dt;
      bearOffsetY += bearVelY * dt;

      const targetHover = (isHovered || isDragging) ? 1 : 0;
      hoverAlpha += (targetHover - hoverAlpha) * Math.min(1, dt * 14);
      if (Math.abs(hoverAlpha - targetHover) < 0.005) hoverAlpha = targetHover;

      if ((Math.abs(smoothVel) > 120 || externalBearActive) && !isReducedMotion()) {
        pulseSpawnAccum += dt * (externalBearActive ? 14 : Math.min(18, Math.abs(smoothVel) / 140));
        while (pulseSpawnAccum >= 1) {
          pulseSpawnAccum -= 1;
          const pDir = smoothVel >= 0 ? 1 : -1;
          spawnPulse(thumbCenterY, pDir, {
            color: isOverclock ? 'gold' : (Math.random() < 0.28 ? 'blue' : 'accent')
          });
        }
      }

      if (isOverclock && !isReducedMotion()) {
        sparkSpawnAccum += dt * 28;
        while (sparkSpawnAccum >= 1) {
          sparkSpawnAccum -= 1;
          const exhaustAngle = smoothVel >= 0 ? -Math.PI * 0.62 : Math.PI * 0.62;
          spawnSparks(trackX - 4, thumbCenterY, 1, {
            angle: exhaustAngle,
            spread: 0.9,
            speedMin: 55,
            speedMax: 150,
            color: Math.random() < 0.6 ? 'gold' : 'blue'
          });
        }
        afterimageAccum += dt * 16;
        if (afterimageAccum >= 1) {
          afterimageAccum = 0;
          spawnAfterimage(thumbCenterY);
        }
      }

      // Bear Pose State Machine
      if (bearEnabledOnPage && externalBearOwners.size === 0) {
        if (now < bearBackflipUntil) {
          setBearPose('backflip');
        } else if (now < bearCelebrateUntil) {
          setBearPose('celebrate');
        } else if (isDragging) {
          setBearPose('grab');
          bearFacing = 1;
        } else if (isOverclock) {
          setBearPose('overclock');
          bearFacing = -1;
        } else if (Math.abs(smoothVel) > 650) {
          setBearPose(smoothVel > 0 ? 'surf' : 'climb');
          bearFacing = -1;
        } else if (Math.abs(smoothVel) > 55) {
          setBearPose('walk');
          bearFacing = -1;
        } else if (now < bearInspectUntil) {
          setBearPose('inspect');
          bearFacing = 1;
        } else {
          setBearPose('idle');
          bearFacing = -1;
        }
      }

      updateDomTransforms();
      drawFrame(dt);

      // Check if mini-scope still has non-zero samples to flush cleanly back to flat line
      let scopeActive = false;
      for (let i = 0; i < scopeSamples.length; i++) {
        if (Math.abs(scopeSamples[i]) > 0.008) {
          scopeActive = true;
          break;
        }
      }

      const needsMoreFrames =
        waveEnergy > 0.004 ||
        scopeActive ||
        Math.abs(smoothVel) > 4 ||
        Math.abs(stretchVal) > 0.002 ||
        Math.abs(stretchVel) > 0.015 ||
        Math.abs(bearOffsetY) > 0.15 ||
        Math.abs(bearVelY) > 0.6 ||
        Math.abs(hoverAlpha - targetHover) > 0.008 ||
        pulses.length > 0 ||
        sparks.length > 0 ||
        ripples.length > 0 ||
        afterimages.length > 0 ||
        isDragging ||
        externalBearActive ||
        now < bearBackflipUntil ||
        now < bearCelebrateUntil ||
        now < bearInspectUntil ||
        sections.some((s) => s.ping > 0.01);

      if (needsMoreFrames && !document.hidden) {
        rafId = requestAnimationFrame(tick);
      }
    }

    // ── Scroll Event Handler ──
    function onScroll() {
      const now = performance.now();
      const nextY = clamp(window.scrollY, 0, Math.max(0, document.documentElement.scrollHeight - window.innerHeight));
      const dtSec = Math.max(0.008, (now - lastScrollTs) / 1000);
      const dy = nextY - lastScrollY;

      lastScrollTs = now;
      lastScrollY = nextY;
      scrollY = nextY;
      lastInteractionAt = now;

      docH = Math.max(1, document.documentElement.scrollHeight);
      winH = Math.max(1, window.innerHeight);
      maxScroll = Math.max(0, docH - winH);
      progress = maxScroll > 0 ? clamp(scrollY / maxScroll, 0, 1) : 0;

      if (Math.abs(dy) > 0.5) {
        const rawVel = clamp(dy / dtSec, -9500, 9500);
        instVel = instVel * 0.35 + rawVel * 0.65;
      }

      const atTop = scrollY <= 2;
      const atBottom = maxScroll > 20 && scrollY >= maxScroll - 2;
      if (atTop && !wasAtTop && Math.abs(smoothVel) > 180) {
        bearVelY = -125;
        stretchVel = -2.2;
        spawnSparks(trackX, trackTopPad, 12, { angle: Math.PI * 0.72, spread: 1.0, vyBias: 30 });
        spawnRipple(trackX, trackTopPad, { maxR: 22, color: 'accent' });
      } else if (atBottom && !wasAtBottom && Math.abs(smoothVel) > 180) {
        bearVelY = -155;
        stretchVel = -2.6;
        bearCelebrateUntil = now + 820;
        spawnSparks(trackX, trackTopPad + trackLen, 16, { angle: -Math.PI * 0.72, spread: 1.1, vyBias: -45 });
        spawnRipple(trackX, trackTopPad + trackLen, { maxR: 26, color: 'gold' });
        if (!compact) flashDockStatus('100% · EOF ✨', 1300);
      }
      wasAtTop = atTop;
      wasAtBottom = atBottom;

      isScrollingActive = true;
      root.classList.add('is-scrolling');
      rail.setAttribute('aria-valuenow', String(Math.round(progress * 100)));

      if (scrollIdleTimer) clearTimeout(scrollIdleTimer);
      scrollIdleTimer = setTimeout(() => {
        isScrollingActive = false;
        root.classList.remove('is-scrolling');
        scrollIdleTimer = null;
      }, compact ? 1100 : 750);

      wakeDockTemporarily(1200);
      updateActiveSection();
      startLoop();
    }

    // ── Pointer & Via Hover / Click / Drag Interactions ──
    function findNearestVia(localY) {
      if (compact || !sections.length) return -1;
      if (externalBearOwners.size > 0 || externalBearActive) return -1;
      let bestIdx = -1;
      let bestDist = 20;
      for (let i = 0; i < sections.length; i++) {
        const d = Math.abs(localY - ratioToY(sections[i].ratio));
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      return bestIdx;
    }

    function updateViaTooltip(idx) {
      if (idx === hoveredViaIdx) return;
      hoveredViaIdx = idx;
      if (idx >= 0 && sections[idx] && externalBearOwners.size === 0 && !externalBearActive) {
        const sec = sections[idx];
        const vy = ratioToY(sec.ratio);
        viaTipTag.textContent = sec.tag;
        viaTipText.textContent = sec.label;
        viaTip.style.transform = `translate3d(0, ${clamp(vy - 11, 4, canvasH - 26).toFixed(1)}px, 0)`;
        viaTip.classList.add('is-visible');
      } else {
        viaTip.classList.remove('is-visible');
      }
    }

    function onRootPointerEnter() {
      if (compact) return;
      isHovered = true;
      lastInteractionAt = performance.now();
      root.classList.add('is-hovered');
      dock.classList.add('is-active');
      startLoop();
    }

    function onRootPointerLeave() {
      if (compact) return;
      isHovered = false;
      pointerY = -999;
      updateViaTooltip(-1);
      if (!isDragging) {
        root.classList.remove('is-hovered');
        if (!isScrollingActive && !statusFlashText) wakeDockTemporarily(450);
      }
      startLoop();
    }

    function onRailPointerMove(e) {
      if (compact) return;
      const rect = root.getBoundingClientRect();
      pointerY = e.clientY - rect.top;
      lastInteractionAt = performance.now();
      if (!isDragging) {
        updateViaTooltip(findNearestVia(pointerY));
      }
      startLoop();
    }

    function scrollToTrackY(localY, smooth) {
      if (maxScroll <= 0) return;
      const travel = Math.max(1, trackLen - thumbH);
      const r = clamp((localY - trackTopPad - thumbH * 0.5) / travel, 0, 1);
      const target = Math.round(r * maxScroll);
      window.scrollTo({
        top: target,
        behavior: smooth && !isReducedMotion() ? 'smooth' : 'instant'
      });
    }

    function onRailPointerDown(e) {
      if (compact || e.button !== 0) return;
      e.preventDefault();
      const rect = root.getBoundingClientRect();
      const localY = e.clientY - rect.top;
      lastInteractionAt = performance.now();

      const viaIdx = findNearestVia(localY);
      if (viaIdx >= 0 && sections[viaIdx]) {
        const sec = sections[viaIdx];
        const vy = ratioToY(sec.ratio);
        sec.ping = 1;
        spawnRipple(trackX, vy, { maxR: 24, color: 'gold' });
        spawnPulse(vy, -1, { speed: 420, color: 'gold' });
        spawnPulse(vy, 1, { speed: 420, color: 'accent' });
        spawnSparks(trackX, vy, 8, { color: 'gold' });

        const computeLiveSectionTop = () => {
          const navH = navEl ? navEl.getBoundingClientRect().height : 64;
          const liveMax = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
          if (sec.el && sec.el.isConnected) {
            return clamp(Math.round(sec.el.getBoundingClientRect().top + window.scrollY - navH - 12), 0, liveMax);
          }
          return sec.targetScroll;
        };

        const smoothBehavior = isReducedMotion() ? 'auto' : 'smooth';
        window.scrollTo({ top: computeLiveSectionTop(), behavior: smoothBehavior });

        if (viaSettleTimer) clearTimeout(viaSettleTimer);
        let userInterrupted = false;
        const cancelSettle = () => { userInterrupted = true; };
        window.addEventListener('wheel', cancelSettle, { passive: true, once: true });
        window.addEventListener('touchstart', cancelSettle, { passive: true, once: true });
        viaSettleTimer = setTimeout(() => {
          window.removeEventListener('wheel', cancelSettle);
          window.removeEventListener('touchstart', cancelSettle);
          viaSettleTimer = null;
          if (destroyed || userInterrupted || isDragging) return;
          const correctedTop = computeLiveSectionTop();
          if (Math.abs(correctedTop - window.scrollY) > 64) {
            window.scrollTo({ top: correctedTop, behavior: smoothBehavior });
          }
        }, 580);

        flashDockStatus('JUMP → ' + sec.tag, 1200);
        startLoop();
        return;
      }

      spawnRipple(trackX, localY, { maxR: 20, color: 'accent' });
      spawnPulse(localY, -1, { speed: 380, color: 'accent' });
      spawnPulse(localY, 1, { speed: 380, color: 'accent' });
      scrollToTrackY(localY, true);
      startLoop();
    }

    function onThumbPointerDown(e) {
      if (compact || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const rect = root.getBoundingClientRect();
      const localY = e.clientY - rect.top;
      isDragging = true;
      dragPointerId = e.pointerId;
      dragGrabOffsetY = localY - thumbTop;
      lastInteractionAt = performance.now();

      updateViaTooltip(-1);
      root.classList.add('is-dragging');
      dock.classList.add('is-active');
      document.documentElement.classList.add('pcb-scrollbar-dragging');

      if (thumb.setPointerCapture) {
        try { thumb.setPointerCapture(e.pointerId); } catch (_) {}
      }

      spawnRipple(trackX, thumbCenterY, { maxR: 18, color: 'accent' });
      startLoop();
    }

    function onThumbPointerMove(e) {
      if (!isDragging || e.pointerId !== dragPointerId) return;
      e.preventDefault();
      const rect = root.getBoundingClientRect();
      const localY = e.clientY - rect.top;
      const travel = Math.max(1, trackLen - thumbH);
      const nextTop = clamp(localY - dragGrabOffsetY, trackTopPad, trackTopPad + travel);
      const r = clamp((nextTop - trackTopPad) / travel, 0, 1);
      window.scrollTo({ top: r * maxScroll, behavior: 'instant' });
      lastInteractionAt = performance.now();
    }

    function endDrag(e) {
      if (!isDragging) return;
      if (e && dragPointerId !== null && e.pointerId !== undefined && e.pointerId !== dragPointerId) return;
      isDragging = false;
      if (thumb.releasePointerCapture && dragPointerId !== null) {
        try { thumb.releasePointerCapture(dragPointerId); } catch (_) {}
      }
      dragPointerId = null;
      root.classList.remove('is-dragging');
      document.documentElement.classList.remove('pcb-scrollbar-dragging');
      if (!isHovered) {
        root.classList.remove('is-hovered');
        wakeDockTemporarily(650);
      }
      startLoop();
    }

    // ── Bear Click Easter Egg (Backflip + ESD Burst + Nav-Dock Status Flash) ──
    function onBearClick(e) {
      if (compact || !bearEnabledOnPage || externalBearOwners.size > 0) return;
      e.preventDefault();
      e.stopPropagation();
      const now = performance.now();
      lastInteractionAt = now;
      bearBackflipUntil = now + 560;
      bearVelY = -140;

      const msg = BEAR_CHIPS[Math.floor(Math.random() * BEAR_CHIPS.length)];
      flashDockStatus('⚡ ' + msg, 1650);
      spawnSparks(trackX - 4, Math.max(12, thumbTop - 6), 16, {
        angle: Math.PI,
        spread: Math.PI * 1.4,
        speedMin: 45,
        speedMax: 155
      });
      spawnRipple(trackX, Math.max(12, thumbTop), { maxR: 26, color: 'gold' });
      spawnPulse(thumbCenterY, -1, { speed: 440, color: 'gold' });
      spawnPulse(thumbCenterY, 1, { speed: 440, color: 'accent' });
      startLoop();
    }

    // ── Periodic Idle Maintenance Easter Egg (Bear Solder Check) ──
    const inspectIntervalId = setInterval(() => {
      if (destroyed || document.hidden || compact || isReducedMotion()) return;
      if (!bearEnabledOnPage || externalBearOwners.size > 0) return;
      if (isDragging || isScrollingActive || externalBearActive || maxScroll <= 6) return;
      const now = performance.now();
      if (now - lastInteractionAt < 10000) return;
      if (now - lastInspectAt < 18000) return;

      lastInspectAt = now;
      bearInspectUntil = now + 1500;
      spawnSparks(trackX - 2, Math.max(14, thumbTop + 6), 5, {
        angle: Math.PI * 0.85,
        spread: 0.9,
        speedMin: 28,
        speedMax: 75,
        color: 'gold'
      });
      spawnPulse(thumbCenterY, 1, { speed: 220, lane: 1, color: 'gold' });
      startLoop();
    }, 3500);

    // ── Observe External Bear (`about-bear-scroll.js`) & Dynamic Content/Theme ──
    const htmlAttrObserver = new MutationObserver(() => {
      const nextExt = document.documentElement.dataset.bearScrollbar === '1';
      if (nextExt !== externalBearActive) {
        externalBearActive = nextExt;
        root.classList.toggle('is-external-bear', externalBearActive);
        syncBearCededClass();
        if (externalBearActive) {
          spawnRipple(trackX, thumbCenterY, { maxR: 28, color: 'accent' });
          startLoop();
        }
      }
      drawFrame(0);
    });
    htmlAttrObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-bear-scrollbar', 'class']
    });

    const bodyThemeObserver = new MutationObserver(() => {
      drawFrame(0);
    });
    bodyThemeObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['class']
    });

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        refreshMetrics();
        if (sectionRescanTimer) clearTimeout(sectionRescanTimer);
        sectionRescanTimer = setTimeout(() => {
          scanSections();
          drawFrame(0);
          sectionRescanTimer = null;
        }, 220);
      });
      resizeObserver.observe(document.documentElement);
    }

    function onResize() {
      refreshMetrics();
      scanSections();
      drawFrame(0);
    }

    function onVisibilityChange() {
      if (document.hidden && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    // ── Attach Listeners ──
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('load', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);

    rail.addEventListener('pointerenter', onRootPointerEnter);
    rail.addEventListener('pointerleave', onRootPointerLeave);
    rail.addEventListener('pointermove', onRailPointerMove);
    rail.addEventListener('pointerdown', onRailPointerDown);

    thumb.addEventListener('pointerenter', onRootPointerEnter);
    thumb.addEventListener('pointerleave', onRootPointerLeave);
    thumb.addEventListener('pointerdown', onThumbPointerDown);
    thumb.addEventListener('pointermove', onThumbPointerMove);
    thumb.addEventListener('pointerup', endDrag);
    thumb.addEventListener('pointercancel', endDrag);

    bearBtn.addEventListener('pointerenter', onRootPointerEnter);
    bearBtn.addEventListener('pointerleave', onRootPointerLeave);
    bearBtn.addEventListener('click', onBearClick);

    // ── Initial Boot ──
    scanSections();
    refreshMetrics();
    if (!isReducedMotion() && maxScroll > 6) {
      spawnPulse(trackTopPad, 1, { speed: 520, len: 34, color: 'accent', maxLife: 0.75 });
      startLoop();
    }

    // ── Clean Teardown (for ON -> OFF switch) ──
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      clearInterval(inspectIntervalId);
      if (statusFlashTimer) clearTimeout(statusFlashTimer);
      if (scrollIdleTimer) clearTimeout(scrollIdleTimer);
      if (dockActiveTimer) clearTimeout(dockActiveTimer);
      if (sectionRescanTimer) clearTimeout(sectionRescanTimer);
      if (viaSettleTimer) clearTimeout(viaSettleTimer);

      htmlAttrObserver.disconnect();
      bodyThemeObserver.disconnect();
      if (resizeObserver) resizeObserver.disconnect();

      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('load', onResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);

      document.documentElement.classList.remove('pcb-scrollbar-on', 'pcb-scrollbar-dragging');
      if (root.parentNode) root.parentNode.removeChild(root);
      if (dock.parentNode) dock.parentNode.removeChild(dock);
    }

    return {
      destroy,
      bearEnabledOnPage,
      canReceiveBear,
      getBearAnchorViewportPos,
      getThumbViewportMetrics,
      onBearClaimed,
      onBearReleased,
      refreshSections() {
        scanSections();
        refreshMetrics();
      }
    };
  }

  function setEnabled(nextState) {
    const want = Boolean(nextState);
    if (want) {
      if (!instance) {
        if (document.body) {
          instance = createScrollbarInstance();
        } else {
          document.addEventListener('DOMContentLoaded', () => {
            if (api.enabled && !instance) {
              instance = createScrollbarInstance();
            }
          }, { once: true });
        }
      }
    } else if (instance) {
      instance.destroy();
      instance = null;
    }
    return want;
  }

  let currentEnabled = Boolean(INITIAL_ENABLED);

  const api = {
    get enabled() {
      return currentEnabled;
    },
    set enabled(val) {
      currentEnabled = setEnabled(val);
    },
    isEnabled() {
      return currentEnabled;
    },
    setEnabled(val) {
      currentEnabled = setEnabled(val);
      return currentEnabled;
    },
    toggle() {
      return api.setEnabled(!currentEnabled);
    },
    hasBear() {
      return Boolean(instance && instance.bearEnabledOnPage && externalBearOwners.size === 0);
    },
    canReceiveBear() {
      return Boolean(instance && instance.canReceiveBear());
    },
    isBearCeded() {
      return externalBearOwners.size > 0;
    },
    claimBear(ownerId, opts) {
      const id = String(ownerId || 'external');
      const pos = instance && instance.canReceiveBear() ? instance.getBearAnchorViewportPos() : null;
      externalBearOwners.add(id);
      if (instance) instance.onBearClaimed(opts);
      return pos;
    },
    releaseBear(ownerId, opts) {
      const id = String(ownerId || 'external');
      externalBearOwners.delete(id);
      if (instance) instance.onBearReleased(opts);
    },
    getBearAnchorViewportPos() {
      return instance ? instance.getBearAnchorViewportPos() : null;
    },
    getThumbViewportMetrics(targetScrollY) {
      return instance ? instance.getThumbViewportMetrics(targetScrollY) : null;
    },
    refreshSections() {
      if (instance) instance.refreshSections();
    }
  };

  window.pcbScrollbar = api;

  function boot() {
    if (currentEnabled) {
      setEnabled(true);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
