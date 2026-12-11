/* skills-boot.js — PCB Power-Rail Sweep, SMT Chip Mounting & Off-Main-Thread WAAPI 3D Runway */
(function () {
  'use strict';

  const bento = document.querySelector('.skills-bento');
  if (!bento) return;

  const cards = Array.from(bento.querySelectorAll('.skill-category'));
  const allChips = Array.from(bento.querySelectorAll('.skill-chip'));
  if (!cards.length) return;

  const headerEl = document.querySelector('.skills-header');
  const statusTextEl = document.getElementById('skillsBootText');
  const statusDotEl = document.getElementById('skillsBootDot');
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobileShowcase = window.innerWidth <= 768 ||
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches && window.innerWidth <= 900);

  const HEX_CHARS = '0123456789ABCDEF';
  const PERSP = 620;

  let timers = [];
  let rafIds = [];
  let mountedCount = 0;
  let activeCleanup = null;

  // Floating HUD refs (mobile 3D cinema only)
  let floatHudEl = null;
  let floatHudDotEl = null;
  let floatHudTextEl = null;
  let floatHudBarEl = null;

  // Store original titles so desktop hex decode restores exact copy
  cards.forEach((card) => {
    card.removeAttribute('data-animate');
    card.removeAttribute('data-delay');
    const titleEl = card.querySelector('.skill-category__title');
    if (titleEl && !titleEl.dataset.origText) {
      titleEl.dataset.origText = titleEl.textContent.trim();
    }
  });

  function clearScheduled() {
    timers.forEach(clearTimeout);
    timers = [];
    rafIds.forEach(cancelAnimationFrame);
    rafIds = [];
    if (activeCleanup) {
      activeCleanup();
      activeCleanup = null;
    }
  }

  function decodeTitle(el, durationMs) {
    if (!el || !el.dataset.origText) return;
    const orig = el.dataset.origText;
    const start = performance.now();
    function step(now) {
      const p = Math.min(1, (now - start) / durationMs);
      const locked = Math.floor(p * orig.length);
      let out = '';
      for (let i = 0; i < orig.length; i++) {
        const ch = orig[i];
        if (i < locked || ch === ' ' || ch === '&' || ch === '/') {
          out += ch;
        } else {
          out += HEX_CHARS[(Math.random() * HEX_CHARS.length) | 0];
        }
      }
      el.textContent = out;
      if (p < 1) {
        rafIds.push(requestAnimationFrame(step));
      } else {
        el.textContent = orig;
      }
    }
    rafIds.push(requestAnimationFrame(step));
  }

  function setStatus(mounted, done, skipStaticHud) {
    const total = allChips.length;
    const clamped = Math.min(total, mounted);
    const label = done
      ? `SYS READY · ${total} ICs MOUNTED`
      : `SMT MOUNT · ${String(clamped).padStart(2, '0')}/${total} ICs`;

    if (!skipStaticHud) {
      if (statusTextEl) statusTextEl.textContent = label;
      if (statusDotEl) statusDotEl.classList.toggle('is-ready', done);
    }

    if (floatHudTextEl) floatHudTextEl.textContent = label;
    if (floatHudDotEl) floatHudDotEl.classList.toggle('is-ready', done);
  }

  function releaseBootClasses() {
    bento.classList.remove('is-boot-prep');
    cards.forEach((c) => {
      c.classList.remove('is-powered', 'is-settled', 'is-cinema-focus');
      const titleEl = c.querySelector('.skill-category__title');
      if (titleEl && titleEl.dataset.origText) {
        titleEl.textContent = titleEl.dataset.origText;
      }
    });
    allChips.forEach((ch) => ch.classList.remove('is-mounted', 'is-glint'));
  }

  // Smooth C1-continuous speed-ramp LUT:
  // Deliberate slow cruise on Card 1-2 -> dynamic acceleration on Cards 3-5 -> silky cushion onto Card 6
  function buildSpeedRamp() {
    const N = 128;
    const pos = new Float32Array(N + 1);
    const vel = new Float32Array(N + 1);
    let maxV = 0;
    let accum = 0;

    for (let i = 0; i <= N; i++) {
      const u = i / N;
      let v = 0.24 + 2.45 * Math.pow(u, 1.75);
      if (u > 0.80) {
        const k = (u - 0.80) / 0.20;
        const c = Math.cos((k * Math.PI) / 2);
        v *= c * c;
      }
      vel[i] = v;
      if (v > maxV) maxV = v;
      if (i > 0) {
        accum += (vel[i - 1] + v) * 0.5;
      }
      pos[i] = accum;
    }

    const total = accum || 1;
    for (let i = 0; i <= N; i++) {
      pos[i] /= total;
      vel[i] = maxV > 0 ? vel[i] / maxV : 0;
    }

    return function sample(t) {
      const clamped = Math.max(0, Math.min(1, t));
      const f = clamped * N;
      const idx = Math.min(N - 1, Math.floor(f));
      const frac = f - idx;
      return {
        pos: pos[idx] + (pos[idx + 1] - pos[idx]) * frac,
        vel: vel[idx] + (vel[idx + 1] - vel[idx]) * frac
      };
    };
  }

  function runDesktopBoot() {
    bento.classList.add('is-boot-prep');
    cards.forEach((c) => c.classList.remove('is-powered', 'is-settled'));
    allChips.forEach((ch) => ch.classList.remove('is-mounted', 'is-glint'));
    setStatus(0, false, false);

    void bento.offsetWidth;

    let maxFinishMs = 0;
    cards.forEach((card, cardIdx) => {
      const cardDelay = 70 + cardIdx * 115;
      const chips = Array.from(card.querySelectorAll('.skill-chip'));
      const titleEl = card.querySelector('.skill-category__title');

      timers.push(setTimeout(() => {
        card.classList.add('is-powered');
        decodeTitle(titleEl, 210);
      }, cardDelay));

      timers.push(setTimeout(() => {
        card.classList.add('is-settled');
      }, cardDelay + 480));

      chips.forEach((chip, chipIdx) => {
        const chipDelay = cardDelay + 120 + chipIdx * 24;
        if (chipDelay > maxFinishMs) maxFinishMs = chipDelay;
        timers.push(setTimeout(() => {
          chip.classList.add('is-mounted', 'is-glint');
          mountedCount++;
          setStatus(mountedCount, mountedCount >= allChips.length, false);
        }, chipDelay));

        timers.push(setTimeout(() => {
          chip.classList.remove('is-glint');
        }, chipDelay + 420));
      });
    });

    timers.push(setTimeout(() => {
      setStatus(allChips.length, true, false);
      releaseBootClasses();
    }, maxFinishMs + 460));
  }

  function runMobileCinemaBoot() {
    if (window.scrollY > 40 || typeof bento.animate !== 'function') return false;

    // Prep initial dimmed state without any synchronous layout reads at DOMContentLoaded
    bento.classList.add('is-boot-prep', 'is-mobile-3d');
    cards.forEach((c) => c.classList.remove('is-powered', 'is-settled', 'is-cinema-focus'));
    setStatus(0, false, false);

    // Pre-assign compositor-only row cascade delays once per card
    const cardChipCounts = new Int32Array(cards.length);
    const totalCardsSpan = Math.max(1, cards.length - 1);
    cards.forEach((card, cardIdx) => {
      cardChipCounts[cardIdx] = card.querySelectorAll('.skill-chip').length;
      const rows = card.querySelectorAll('.skill-category__items');
      const rowStep = Math.round(52 - 24 * (cardIdx / totalCardsSpan));
      for (let r = 0; r < rows.length; r++) {
        rows[r].style.setProperty('--row-delay', (45 + r * rowStep) + 'ms');
      }
    });

    let cancelled = false;
    let finished = false;
    let started = false;
    let activeFocusIdx = -1;

    let navEl = null;
    let blobsEl = null;
    let vignetteEl = null;
    let cardMetrics = null;
    let activeAnims = [];
    let masterAnim = null;

    let vpLocalY = 100;
    let trackStart = 100;
    let trackCard0 = 200;
    let trackEnd = 2000;

    const sampleRamp = buildSpeedRamp();
    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
    const easeInOutQuart = (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2);

    const P1_MS = 400;   // Pitch-in + Card 1 ignition
    const P2_MS = 1520;  // Slow-start accelerating fly-over across Cards 1 -> 6
    const P3_MS = 200;   // Finale beat on Card 6 (SYS READY)
    const P4_MS = 680;   // Silky return flight & 0px-jump 2D touchdown

    const T1 = P1_MS;
    const T2 = T1 + P2_MS;
    const T3 = T2 + P3_MS;
    const T4 = T3 + P4_MS; // 2800ms total

    function sampleCamera(ms) {
      const t = Math.max(0, Math.min(T4, ms));
      if (t < T1) {
        const e = easeOutCubic(t / P1_MS);
        return {
          trackY: trackStart + (trackCard0 - trackStart) * e,
          rxDeg: 33 * e,
          zBase: -150 * e,
          tiltAmt: e
        };
      }
      if (t < T2) {
        const p = (t - T1) / P2_MS;
        const ramp = sampleRamp(p);
        const velBlend = Math.sin(Math.min(1, p / 0.2) * (Math.PI / 2));
        const dynVel = ramp.vel * velBlend;
        return {
          trackY: trackCard0 + (trackEnd - trackCard0) * ramp.pos,
          rxDeg: 33 + 8 * dynVel,
          zBase: -150 - 38 * dynVel,
          tiltAmt: 1
        };
      }
      if (t < T3) {
        const e = easeOutCubic((t - T2) / P3_MS);
        return {
          trackY: trackEnd,
          rxDeg: 33 - 3 * e,
          zBase: -150 + 8 * e,
          tiltAmt: 1
        };
      }
      const e = easeInOutQuart((t - T3) / P4_MS);
      return {
        trackY: trackEnd + (trackStart - trackEnd) * e,
        rxDeg: 30 * (1 - e),
        zBase: -142 * (1 - e),
        tiltAmt: 1 - e
      };
    }

    function evalCardPose(i, cam, tMs, triggerMs) {
      const meta = cardMetrics[i];
      const s = meta.center - cam.trackY;
      const halfH = meta.height * 0.5;
      const sTop = s - halfH;
      const sBot = s + halfH;

      const rxRad = (cam.rxDeg * Math.PI) / 180;
      const yTarget = vpLocalY + s * Math.cos(rxRad);
      const zLinear = cam.zBase + s * Math.sin(rxRad);

      // Smooth asymptotic Z ceiling guarantees every vertex stays strictly < 0.50 * PERSP
      let cardRxDeg = cam.rxDeg;
      let zSafe = zLinear;
      if (s > 160 && cam.tiltAmt > 0.01) {
        const fgT = Math.min(1, (s - 160) / 420);
        cardRxDeg = cam.rxDeg * (1 - 0.30 * fgT);
        const cardSin = Math.sin((cardRxDeg * Math.PI) / 180);
        const maxSafeZ = (PERSP * 0.44) - halfH * cardSin;
        const knee = maxSafeZ - 64;
        if (zSafe > knee) {
          const excess = zSafe - knee;
          zSafe = knee + 64 * (excess / (excess + 64));
        }
      }

      const focusBell = Math.exp(-Math.pow(s / 240, 2));
      const liftZ = 16 * cam.tiltAmt * focusBell;

      const dyPx = yTarget - meta.center;
      const zPx = zSafe + liftZ;

      let poweredAlpha = 0.24;
      if (tMs >= triggerMs) {
        const pAlpha = Math.min(1, (tMs - triggerMs) / 240);
        poweredAlpha = 0.24 + 0.76 * (1 - Math.pow(1 - pAlpha, 2));
      }

      let depthAlpha = 1;
      if (cam.tiltAmt > 0.005) {
        if (sTop > 480 || sBot < -1050) {
          depthAlpha = 0;
        } else if (s < -190) {
          const rec = Math.min(1, (-190 - s) / 720);
          depthAlpha = 1 - (0.64 * rec * cam.tiltAmt);
        } else if (s > 240) {
          const app = Math.min(1, (s - 240) / 300);
          depthAlpha = 1 - (0.58 * app * cam.tiltAmt);
        }
      }

      return {
        transform: `translate3d(0px, ${dyPx.toFixed(1)}px, ${zPx.toFixed(1)}px) rotateX(${cardRxDeg.toFixed(2)}deg)`,
        opacity: Math.max(0, Math.min(1, poweredAlpha * depthAlpha)).toFixed(3)
      };
    }

    function evalHeaderPose(cam) {
      const deltaTrack = Math.max(0, cam.trackY - trackStart);
      const fade = Math.max(0, 1 - deltaTrack / 145);
      const shift = Math.min(340, deltaTrack * 0.94);
      const scale = 1 - 0.05 * (1 - fade);
      return {
        transform: `translate3d(0px, ${(-shift).toFixed(1)}px, 0px) scale(${scale.toFixed(4)})`,
        opacity: fade.toFixed(3)
      };
    }

    function evalFloatHudPose(cam) {
      const deltaTrack = Math.max(0, cam.trackY - trackStart);
      const alpha = Math.max(0, Math.min(1, (deltaTrack - 155) / 100)) * Math.min(1, cam.tiltAmt * 1.4);
      const slide = (1 - alpha) * -10;
      return {
        transform: `translate3d(-50%, ${slide.toFixed(1)}px, 0px)`,
        opacity: alpha.toFixed(3)
      };
    }

    function cancelActiveAnims() {
      for (let i = 0; i < activeAnims.length; i++) {
        try { activeAnims[i].cancel(); } catch (_) {}
      }
      activeAnims = [];
      masterAnim = null;
    }

    function setFocusCard(nextIdx) {
      if (nextIdx === activeFocusIdx) return;
      if (activeFocusIdx >= 0) cards[activeFocusIdx].classList.remove('is-cinema-focus');
      if (nextIdx >= 0) cards[nextIdx].classList.add('is-cinema-focus');
      activeFocusIdx = nextIdx;
    }

    function teardownCinema() {
      if (finished) return;
      finished = true;

      timers.forEach(clearTimeout);
      timers = [];
      cleanupListeners();
      cancelActiveAnims();

      if (vignetteEl && vignetteEl.parentNode) vignetteEl.parentNode.removeChild(vignetteEl);
      if (floatHudEl && floatHudEl.parentNode) floatHudEl.parentNode.removeChild(floatHudEl);
      vignetteEl = null;
      floatHudEl = null;
      floatHudDotEl = null;
      floatHudTextEl = null;
      floatHudBarEl = null;

      if (navEl) navEl.classList.remove('nav--skills-cinema');
      if (blobsEl) blobsEl.classList.remove('bg-blobs--cinema-paused');
      if (headerEl) {
        headerEl.classList.remove('is-cinema-active');
        headerEl.style.transform = '';
        headerEl.style.opacity = '';
      }

      bento.classList.remove('is-mobile-3d');
      bento.style.removeProperty('--cam-origin-y');

      cards.forEach((c) => {
        c.style.transform = '';
        c.style.opacity = '';
        c.querySelectorAll('.skill-category__items').forEach((row) => {
          row.style.removeProperty('--row-delay');
        });
      });

      setStatus(allChips.length, true, false);
      releaseBootClasses();
      activeCleanup = null;
    }

    function runSmoothCancel() {
      timers.forEach(clearTimeout);
      timers = [];

      const curTime = (masterAnim && typeof masterAnim.currentTime === 'number')
        ? Math.max(0, Math.min(T4, masterAnim.currentTime))
        : 0;

      // Immediately power all cards so nothing stays dimmed after user interrupts
      cards.forEach((c) => c.classList.add('is-powered'));
      setFocusCard(-1);
      mountedCount = allChips.length;
      setStatus(allChips.length, true, false);

      if (!started || !cardMetrics || curTime <= 10 || curTime >= T4 - 30) {
        teardownCinema();
        return;
      }

      const camNow = sampleCamera(curTime);
      cancelActiveAnims();

      const cancelOpts = { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' };
      const restIdentity = { transform: 'translate3d(0px, 0px, 0px) rotateX(0deg)', opacity: '1' };

      const newAnims = [];
      for (let i = 0; i < cards.length; i++) {
        const pose = evalCardPose(i, camNow, T4, 0);
        newAnims.push(cards[i].animate([pose, restIdentity], cancelOpts));
      }
      if (headerEl) {
        const hPose = evalHeaderPose(camNow);
        newAnims.push(headerEl.animate([
          hPose,
          { transform: 'translate3d(0px, 0px, 0px) scale(1)', opacity: '1' }
        ], cancelOpts));
      }
      if (vignetteEl) {
        const vOp = Math.min(1, camNow.tiltAmt * 1.15).toFixed(3);
        newAnims.push(vignetteEl.animate([{ opacity: vOp }, { opacity: '0' }], cancelOpts));
      }
      if (floatHudEl) {
        const hudPose = evalFloatHudPose(camNow);
        newAnims.push(floatHudEl.animate([
          hudPose,
          { transform: 'translate3d(-50%, -10px, 0px)', opacity: '0' }
        ], cancelOpts));
      }

      activeAnims = newAnims;
      masterAnim = newAnims[0] || null;
      if (masterAnim) {
        masterAnim.onfinish = teardownCinema;
      } else {
        teardownCinema();
      }
    }

    const onUserInteract = () => {
      if (cancelled || finished) return;
      cancelled = true;
      cleanupListeners();
      runSmoothCancel();
    };

    const onKeyInterrupt = (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'PageDown' || e.key === ' ') {
        onUserInteract();
      }
    };

    function cleanupListeners() {
      window.removeEventListener('touchstart', onUserInteract, { passive: true });
      window.removeEventListener('wheel', onUserInteract, { passive: true });
      window.removeEventListener('pointerdown', onUserInteract, { passive: true });
      window.removeEventListener('keydown', onKeyInterrupt);
    }

    activeCleanup = () => {
      cancelled = true;
      teardownCinema();
    };

    window.addEventListener('touchstart', onUserInteract, { passive: true });
    window.addEventListener('wheel', onUserInteract, { passive: true });
    window.addEventListener('pointerdown', onUserInteract, { passive: true });
    window.addEventListener('keydown', onKeyInterrupt);

    function setupAndLaunch() {
      if (cancelled || finished || started) return;

      // PURE READ BATCH (after browser's own natural layout & font swap — 0 forced reflow!)
      if (window.scrollY > 40) {
        teardownCinema();
        return;
      }
      navEl = document.querySelector('.nav');
      blobsEl = document.querySelector('.bg-blobs');
      const navH = navEl ? navEl.getBoundingClientRect().height : 56;
      const bentoTop = bento.getBoundingClientRect().top;
      const winH = window.innerHeight;

      cardMetrics = cards.map((c) => {
        const top = c.offsetTop;
        const height = c.offsetHeight;
        return { top, height, center: top + height * 0.5 };
      });

      const lastMetric = cardMetrics[cardMetrics.length - 1];
      if (!lastMetric || (bentoTop + lastMetric.top + lastMetric.height) - winH < 120) {
        teardownCinema();
        return;
      }

      const camScreenY = navH + (winH - navH) * 0.47;
      vpLocalY = camScreenY - bentoTop;
      trackStart = vpLocalY;
      trackCard0 = cardMetrics[0].center;
      trackEnd = lastMetric.center;

      // Precompute exact card power-up timestamps & focus intervals analytically
      const triggerMs = new Array(cards.length).fill(T2);
      triggerMs[0] = Math.round(P1_MS * 0.22); // ~88ms
      const focusEvents = [];
      let prevFocus = -1;

      for (let t = 0; t <= T4; t += 10) {
        const cam = sampleCamera(t);
        for (let i = 1; i < cards.length; i++) {
          if (triggerMs[i] === T2 && t >= T1 && cam.trackY >= cardMetrics[i].center - 220) {
            triggerMs[i] = t;
          }
        }
        let closest = -1;
        let minD = Infinity;
        for (let i = 0; i < cards.length; i++) {
          const d = Math.abs(cardMetrics[i].center - cam.trackY);
          if (d < minD) { minD = d; closest = i; }
        }
        const nextFocus = (cam.tiltAmt > 0.25 && closest >= 0 && t >= triggerMs[closest]) ? closest : -1;
        if (nextFocus !== prevFocus) {
          focusEvents.push({ time: t, idx: nextFocus });
          prevFocus = nextFocus;
        }
      }

      // Build deterministic sample timestamps (~50ms apart + exact phase boundaries)
      const timeSet = new Set([0, T1, T2, T3, T4]);
      const SAMPLES = 56;
      for (let k = 0; k <= SAMPLES; k++) {
        timeSet.add(Math.round((T4 * k) / SAMPLES));
      }
      const sampleTimes = Array.from(timeSet).sort((a, b) => a - b);

      // Precompute WAAPI keyframe arrays off-DOM (pure math, <1ms)
      const cardFrames = cards.map(() => []);
      const headerFrames = [];
      const vignetteFrames = [];
      const floatHudFrames = [];

      for (let k = 0; k < sampleTimes.length; k++) {
        const t = sampleTimes[k];
        const offset = t / T4;
        const cam = sampleCamera(t);

        for (let i = 0; i < cards.length; i++) {
          const pose = evalCardPose(i, cam, t, triggerMs[i]);
          pose.offset = offset;
          cardFrames[i].push(pose);
        }

        const hPose = evalHeaderPose(cam);
        hPose.offset = offset;
        headerFrames.push(hPose);

        vignetteFrames.push({
          offset,
          opacity: Math.min(1, cam.tiltAmt * 1.15).toFixed(3)
        });

        const hudPose = evalFloatHudPose(cam);
        hudPose.offset = offset;
        floatHudFrames.push(hudPose);
      }

      // Continuous GPU scaleX keyframes for the floating HUD progress bar
      const barFrames = [{ offset: 0, transform: 'scaleX(0)' }];
      let accumChips = 0;
      let prevBarOff = 0.01;
      const totalChips = Math.max(1, allChips.length);
      for (let i = 0; i < cards.length; i++) {
        accumChips += cardChipCounts[i];
        const off = Math.min(0.99, Math.max(prevBarOff, triggerMs[i] / T4));
        prevBarOff = off;
        barFrames.push({ offset: off, transform: `scaleX(${Math.min(1, accumChips / totalChips).toFixed(4)})` });
      }
      barFrames.push({ offset: 1, transform: 'scaleX(1)' });

      // PURE WRITE BATCH (zero layout reads after writes!)
      bento.style.setProperty('--cam-origin-y', vpLocalY.toFixed(1) + 'px');
      if (navEl) navEl.classList.add('nav--skills-cinema');
      if (blobsEl) blobsEl.classList.add('bg-blobs--cinema-paused');
      if (headerEl) headerEl.classList.add('is-cinema-active');

      vignetteEl = document.createElement('div');
      vignetteEl.className = 'skills-cinema-vignette';
      vignetteEl.setAttribute('aria-hidden', 'true');
      document.body.appendChild(vignetteEl);

      floatHudEl = document.createElement('div');
      floatHudEl.className = 'skills-cinema-hud';
      floatHudEl.setAttribute('aria-hidden', 'true');
      floatHudEl.innerHTML =
        '<span class="skills-boot-dot"></span>' +
        '<span class="skills-cinema-hud__text">SMT MOUNT · 00/' + allChips.length + ' ICs</span>' +
        '<span class="skills-cinema-hud__bar"></span>';
      document.body.appendChild(floatHudEl);
      floatHudDotEl = floatHudEl.querySelector('.skills-boot-dot');
      floatHudTextEl = floatHudEl.querySelector('.skills-cinema-hud__text');
      floatHudBarEl = floatHudEl.querySelector('.skills-cinema-hud__bar');

      // Give GPU 1 clean frame to upload textures, then launch ALL animations on the compositor thread!
      rafIds.push(requestAnimationFrame(() => {
        if (cancelled || finished || started) return;
        started = true;

        const animOpts = { duration: T4, easing: 'linear', fill: 'forwards' };
        const anims = [];

        for (let i = 0; i < cards.length; i++) {
          anims.push(cards[i].animate(cardFrames[i], animOpts));
        }
        if (headerEl) {
          anims.push(headerEl.animate(headerFrames, animOpts));
        }
        if (vignetteEl) {
          anims.push(vignetteEl.animate(vignetteFrames, animOpts));
        }
        if (floatHudEl) {
          anims.push(floatHudEl.animate(floatHudFrames, animOpts));
        }
        if (floatHudBarEl) {
          anims.push(floatHudBarEl.animate(barFrames, animOpts));
        }

        activeAnims = anims;
        masterAnim = anims[0];

        // Schedule ONLY 6 discrete card ignitions (main thread stays ~99% idle during entire 2.8s!)
        for (let i = 0; i < cards.length; i++) {
          timers.push(setTimeout(() => {
            if (cancelled || finished) return;
            cards[i].classList.add('is-powered');
            mountedCount += cardChipCounts[i];
            const done = mountedCount >= allChips.length;
            setStatus(mountedCount, done, i > 0);
          }, triggerMs[i]));
        }

        // Schedule discrete focus-bezel opacity handoffs (6 total)
        for (let f = 0; f < focusEvents.length; f++) {
          const ev = focusEvents[f];
          timers.push(setTimeout(() => {
            if (cancelled || finished) return;
            setFocusCard(ev.idx);
          }, ev.time));
        }

        // Sync static HUD text cleanly before header glides back into view in Phase 4
        timers.push(setTimeout(() => {
          if (cancelled || finished) return;
          setStatus(allChips.length, true, false);
        }, T3 + Math.round(P4_MS * 0.55)));

        masterAnim.onfinish = teardownCinema;
        // Safety guard in case tab was backgrounded
        timers.push(setTimeout(teardownCinema, T4 + 450));
      }));
    }

    // Wait for fonts (capped 220ms) + 1 rAF so artistic.js/navigation.js initial mutations settle first
    const readyPromise = (document.fonts && document.fonts.ready)
      ? Promise.race([
          document.fonts.ready,
          new Promise((resolve) => { timers.push(setTimeout(resolve, 220)); })
        ])
      : Promise.resolve();

    readyPromise.then(() => {
      if (cancelled || finished) return;
      rafIds.push(requestAnimationFrame(setupAndLaunch));
    });

    return true;
  }

  function runBootSequence() {
    clearScheduled();
    mountedCount = 0;

    if (reduceMotion) {
      bento.classList.remove('is-boot-prep');
      cards.forEach((c) => {
        c.classList.add('is-powered', 'is-settled');
        const t = c.querySelector('.skill-category__title');
        if (t && t.dataset.origText) t.textContent = t.dataset.origText;
      });
      allChips.forEach((ch) => ch.classList.add('is-mounted'));
      setStatus(allChips.length, true, false);
      return;
    }

    if (isMobileShowcase && runMobileCinemaBoot()) {
      return;
    }

    runDesktopBoot();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runBootSequence, { once: true });
  } else {
    runBootSequence();
  }
})();
