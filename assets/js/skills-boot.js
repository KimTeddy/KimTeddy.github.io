/* skills-boot.js — PCB Power-Rail Sweep, SMT Chip Mounting & Mobile 3D Perspective Runway */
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

  // Store original titles so hex decode restores exact copy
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

  function setStatus(mounted, done) {
    const total = allChips.length;
    const clamped = Math.min(total, mounted);
    const label = done
      ? `SYS READY · ${total} ICs MOUNTED`
      : `SMT MOUNT · ${String(clamped).padStart(2, '0')}/${total} ICs`;

    if (statusTextEl) statusTextEl.textContent = label;
    if (statusDotEl) statusDotEl.classList.toggle('is-ready', done);

    if (floatHudTextEl) floatHudTextEl.textContent = label;
    if (floatHudDotEl) floatHudDotEl.classList.toggle('is-ready', done);
    if (floatHudBarEl) {
      const pct = total > 0 ? Math.min(100, (clamped / total) * 100) : 100;
      floatHudBarEl.style.width = pct.toFixed(1) + '%';
    }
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
    setStatus(0, false);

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
          setStatus(mountedCount, mountedCount >= allChips.length);
        }, chipDelay));

        timers.push(setTimeout(() => {
          chip.classList.remove('is-glint');
        }, chipDelay + 420));
      });
    });

    timers.push(setTimeout(() => {
      setStatus(allChips.length, true);
      releaseBootClasses();
    }, maxFinishMs + 460));
  }

  function runMobileCinemaBoot() {
    // Only launch 3D fly-over when starting at the top of the page
    if (window.scrollY > 40) return false;

    // Measure untransformed layout metrics first so start/end frames match static layout to 0.0px
    const navEl = document.querySelector('.nav');
    const navH = navEl ? navEl.getBoundingClientRect().height : 56;
    const bentoTop = bento.getBoundingClientRect().top;
    const cardMetrics = cards.map((c) => ({
      top: c.offsetTop,
      height: c.offsetHeight,
      center: c.offsetTop + c.offsetHeight * 0.5,
      chips: Array.from(c.querySelectorAll('.skill-chip')),
      titleEl: c.querySelector('.skill-category__title')
    }));

    const lastMetric = cardMetrics[cardMetrics.length - 1];
    if (!lastMetric) return false;

    const totalStackBottom = bentoTop + lastMetric.top + lastMetric.height;
    if (totalStackBottom - window.innerHeight < 120) {
      return false; // Everything already fits on screen
    }

    const camScreenY = navH + (window.innerHeight - navH) * 0.47;
    const vpLocalY = camScreenY - bentoTop;
    const trackStart = vpLocalY;
    const trackCard0 = cardMetrics[0].center;
    const trackEnd = lastMetric.center;

    const sampleRamp = buildSpeedRamp();
    const cardTriggered = new Array(cards.length).fill(false);
    const cardPowerTime = new Float64Array(cards.length);
    const chipStepsByCard = cards.map((_, idx) => {
      const progress = idx / Math.max(1, cards.length - 1);
      return Math.max(9, Math.round(24 - 14 * Math.pow(progress, 0.85)));
    });

    // Create subtle optical horizon vignette & floating live telemetry pill
    const vignetteEl = document.createElement('div');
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

    document.documentElement.classList.add('is-skills-cinema');
    document.body.classList.add('is-skills-cinema');
    bento.style.setProperty('--cam-origin-y', vpLocalY.toFixed(1) + 'px');
    bento.classList.add('is-boot-prep', 'is-mobile-3d');

    cards.forEach((c) => c.classList.remove('is-powered', 'is-settled', 'is-cinema-focus'));
    allChips.forEach((ch) => ch.classList.remove('is-mounted', 'is-glint'));
    setStatus(0, false);

    let cancelled = false;
    let finished = false;
    let activeFocusIdx = -1;

    // Live camera state (recorded every frame for seamless interrupt landing)
    let curTrackY = trackStart;
    let curRx = 0;
    let curZBase = 0;
    let curTilt = 0;

    function mountChipImmediate(chip) {
      if (!chip.classList.contains('is-mounted')) {
        chip.classList.add('is-mounted');
        mountedCount++;
      }
    }

    function powerUpCard(idx, nowMs, immediate) {
      if (cardTriggered[idx]) return;
      cardTriggered[idx] = true;
      cardPowerTime[idx] = nowMs;

      const card = cards[idx];
      const meta = cardMetrics[idx];
      card.classList.add('is-powered');

      if (immediate) {
        if (meta.titleEl && meta.titleEl.dataset.origText) {
          meta.titleEl.textContent = meta.titleEl.dataset.origText;
        }
        meta.chips.forEach(mountChipImmediate);
        setStatus(mountedCount, mountedCount >= allChips.length);
        return;
      }

      decodeTitle(meta.titleEl, 200);
      const stepMs = chipStepsByCard[idx];

      meta.chips.forEach((chip, chipIdx) => {
        const delay = 85 + chipIdx * stepMs;
        timers.push(setTimeout(() => {
          if (finished) return;
          if (!chip.classList.contains('is-mounted')) {
            chip.classList.add('is-mounted', 'is-glint');
            mountedCount++;
            setStatus(mountedCount, mountedCount >= allChips.length);
          }
        }, delay));

        timers.push(setTimeout(() => {
          chip.classList.remove('is-glint');
        }, delay + 360));
      });
    }

    function forceMountAll(nowMs) {
      for (let i = 0; i < cards.length; i++) {
        powerUpCard(i, nowMs, true);
      }
      allChips.forEach(mountChipImmediate);
      setStatus(allChips.length, true);
    }

    function renderCamera(trackY, rxDeg, zBase, tiltAmt, nowMs) {
      curTrackY = trackY;
      curRx = rxDeg;
      curZBase = zBase;
      curTilt = tiltAmt;

      const rxRad = (rxDeg * Math.PI) / 180;
      const cosRx = Math.cos(rxRad);
      const sinRx = Math.sin(rxRad);

      // 1. Glide header smoothly upward as camera moves down the runway, returning identically at rest
      const deltaTrack = Math.max(0, trackY - trackStart);
      if (headerEl) {
        if (deltaTrack < 0.5 && tiltAmt < 0.005) {
          headerEl.style.transform = '';
          headerEl.style.opacity = '';
        } else {
          const headerShift = Math.min(340, deltaTrack * 0.94);
          const headerFade = Math.max(0, 1 - deltaTrack / 210);
          const headerScale = 1 - 0.05 * (1 - headerFade);
          headerEl.style.transform =
            `translate3d(0, ${(-headerShift).toFixed(2)}px, 0) scale(${headerScale.toFixed(4)})`;
          headerEl.style.opacity = headerFade.toFixed(3);
        }
      }

      // 2. Optical horizon vignette & floating live HUD capsule
      vignetteEl.style.opacity = Math.min(1, tiltAmt * 1.15).toFixed(3);
      if (floatHudEl) {
        const hudAlpha = Math.max(0, Math.min(1, (deltaTrack - 135) / 115)) * Math.min(1, tiltAmt * 1.4);
        const hudSlide = (1 - hudAlpha) * -10;
        floatHudEl.style.opacity = hudAlpha.toFixed(3);
        floatHudEl.style.transform = `translate3d(-50%, ${hudSlide.toFixed(2)}px, 0)`;
      }

      // 3. Per-card bounded 3D runway projection (shared camera, zero perspective singularity)
      let closestIdx = -1;
      let closestDist = Infinity;

      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        const meta = cardMetrics[i];
        const s = meta.center - trackY;
        const halfH = meta.height * 0.5;
        const sTop = s - halfH;
        const sBot = s + halfH;

        const absS = Math.abs(s);
        if (absS < closestDist) {
          closestDist = absS;
          closestIdx = i;
        }

        // Frustum cull cards strictly off-screen so nothing ever nears the camera plane
        if (tiltAmt > 0.06 && (sTop > 480 || sBot < -1050)) {
          card.style.visibility = 'hidden';
          card.style.opacity = '0';
          card.style.transform = 'translate3d(0, 0, -500px)';
          continue;
        }
        card.style.visibility = '';

        // True tilted runway coordinates
        const yTarget = vpLocalY + s * cosRx;
        const zLinear = zBase + s * sinRx;

        // Smooth foreground drum easing & asymptotic Z ceiling (guarantees every vertex stays < 0.50 * PERSP)
        let cardRxDeg = rxDeg;
        let zSafe = zLinear;
        if (s > 160 && tiltAmt > 0.01) {
          const fgT = Math.min(1, (s - 160) / 420);
          cardRxDeg = rxDeg * (1 - 0.30 * fgT);
          const cardSin = Math.sin((cardRxDeg * Math.PI) / 180);
          const maxSafeZ = (PERSP * 0.44) - halfH * cardSin;
          const knee = maxSafeZ - 64;
          if (zSafe > knee) {
            const excess = zSafe - knee;
            zSafe = knee + 64 * (excess / (excess + 64));
          }
        }

        // Subtle focal-zone elevation toward the camera lens
        const focusBell = Math.exp(-Math.pow(s / 240, 2));
        const liftZ = 16 * tiltAmt * focusBell;

        const dyPx = yTarget - meta.center;
        const zPx = zSafe + liftZ;

        card.style.transform =
          `translate3d(0, ${dyPx.toFixed(2)}px, ${zPx.toFixed(2)}px) rotateX(${cardRxDeg.toFixed(2)}deg)`;

        // Atmospheric depth-of-field + power-up illumination curve
        let poweredAlpha = 0.24;
        if (cardTriggered[i]) {
          const dt = Math.max(0, nowMs - cardPowerTime[i]);
          const pAlpha = Math.min(1, dt / 250);
          poweredAlpha = 0.24 + 0.76 * (1 - Math.pow(1 - pAlpha, 2));
        }

        let depthAlpha = 1;
        if (tiltAmt > 0.005) {
          if (s < -190) {
            const rec = Math.min(1, (-190 - s) / 720);
            depthAlpha = 1 - (0.64 * rec * tiltAmt);
          } else if (s > 240) {
            const app = Math.min(1, (s - 240) / 300);
            depthAlpha = 1 - (0.58 * app * tiltAmt);
          }
        }

        card.style.opacity = Math.max(0, Math.min(1, poweredAlpha * depthAlpha)).toFixed(3);
      }

      // Update focused card rim highlight cleanly
      const nextFocus = (tiltAmt > 0.25 && closestIdx >= 0 && cardTriggered[closestIdx]) ? closestIdx : -1;
      if (nextFocus !== activeFocusIdx) {
        if (activeFocusIdx >= 0) cards[activeFocusIdx].classList.remove('is-cinema-focus');
        if (nextFocus >= 0) cards[nextFocus].classList.add('is-cinema-focus');
        activeFocusIdx = nextFocus;
      }
    }

    function teardownCinema() {
      if (finished) return;
      finished = true;

      cleanupListeners();

      // Remove temporary overlays
      if (vignetteEl && vignetteEl.parentNode) vignetteEl.parentNode.removeChild(vignetteEl);
      if (floatHudEl && floatHudEl.parentNode) floatHudEl.parentNode.removeChild(floatHudEl);
      floatHudEl = null;
      floatHudDotEl = null;
      floatHudTextEl = null;
      floatHudBarEl = null;

      // Clear inline styles & cinema classes so static 2D layout is 100% untouched
      document.documentElement.classList.remove('is-skills-cinema');
      document.body.classList.remove('is-skills-cinema');
      bento.classList.remove('is-mobile-3d');
      bento.style.removeProperty('--cam-origin-y');

      if (headerEl) {
        headerEl.style.transform = '';
        headerEl.style.opacity = '';
      }

      cards.forEach((c) => {
        c.style.transform = '';
        c.style.opacity = '';
        c.style.visibility = '';
      });

      setStatus(allChips.length, true);
      releaseBootClasses();
      activeCleanup = null;
    }

    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
    const easeInOutQuart = (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2);

    function runSmoothCancel() {
      const fromTrack = curTrackY;
      const fromRx = curRx;
      const fromZ = curZBase;
      const fromTilt = curTilt;
      const start = performance.now();

      forceMountAll(start);

      function step(now) {
        if (finished) return;
        const p = Math.min(1, (now - start) / 280);
        const e = easeOutCubic(p);
        renderCamera(
          fromTrack + (trackStart - fromTrack) * e,
          fromRx * (1 - e),
          fromZ * (1 - e),
          fromTilt * (1 - e),
          now
        );
        if (p < 1) {
          rafIds.push(requestAnimationFrame(step));
        } else {
          teardownCinema();
        }
      }
      rafIds.push(requestAnimationFrame(step));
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

    // Unified 4-phase timeline driven by one continuous rAF clock (zero gaps between phases)
    const P1_MS = 400;   // Pitch-in + Card 1 ignition
    const P2_MS = 1520;  // Slow-start accelerating fly-over across Cards 1 -> 6
    const P3_MS = 200;   // Finale beat on Card 6 (SYS READY)
    const P4_MS = 680;   // Silky return flight & 0px-jump 2D touchdown

    const T1 = P1_MS;
    const T2 = T1 + P2_MS;
    const T3 = T2 + P3_MS;
    const T4 = T3 + P4_MS;

    const seqStart = performance.now();
    renderCamera(trackStart, 0, 0, 0, seqStart);

    function tick(now) {
      if (cancelled || finished) return;
      const elapsed = now - seqStart;

      if (elapsed < T1) {
        // Phase 1: Pitch smoothly into deep 3D perspective & ignite Card 1
        const p = elapsed / P1_MS;
        const e = easeOutCubic(p);
        const trackY = trackStart + (trackCard0 - trackStart) * e;
        if (!cardTriggered[0] && p >= 0.22) {
          powerUpCard(0, now, false);
        }
        renderCamera(trackY, 33 * e, -150 * e, e, now);
      } else if (elapsed < T2) {
        // Phase 2: Slow-start accelerating 3D sweep + speed-coupled camera pitch/dolly
        const p = (elapsed - T1) / P2_MS;
        const ramp = sampleRamp(p);
        const trackY = trackCard0 + (trackEnd - trackCard0) * ramp.pos;
        const velBlend = Math.sin(Math.min(1, p / 0.2) * (Math.PI / 2));
        const dynVel = ramp.vel * velBlend;
        const rxDeg = 33 + 8 * dynVel;
        const zBase = -150 - 38 * dynVel;

        if (!cardTriggered[0]) powerUpCard(0, now, false);
        for (let i = 1; i < cards.length; i++) {
          if (!cardTriggered[i] && trackY >= cardMetrics[i].center - 220) {
            powerUpCard(i, now, false);
          }
        }
        renderCamera(trackY, rxDeg, zBase, 1, now);
      } else if (elapsed < T3) {
        // Phase 3: Brief crisp finale beat on Card 6 while final chips glint into place
        for (let i = 0; i < cards.length; i++) {
          if (!cardTriggered[i]) powerUpCard(i, now, false);
        }
        const p = (elapsed - T2) / P3_MS;
        const e = easeOutCubic(p);
        renderCamera(trackEnd, 33 - 3 * e, -150 + 8 * e, 1, now);
      } else if (elapsed < T4) {
        // Phase 4: Silky return swoosh & seamless 2D landing at Card 1
        const p = (elapsed - T3) / P4_MS;
        const e = easeInOutQuart(p);
        const trackY = trackEnd + (trackStart - trackEnd) * e;
        renderCamera(trackY, 30 * (1 - e), -142 * (1 - e), 1 - e, now);
      } else {
        // Exact resting frame before releasing cinema layer
        renderCamera(trackStart, 0, 0, 0, now);
        teardownCinema();
        return;
      }

      rafIds.push(requestAnimationFrame(tick));
    }

    rafIds.push(requestAnimationFrame(tick));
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
      setStatus(allChips.length, true);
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
