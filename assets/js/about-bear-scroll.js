/* about-bear-scroll.js — Interactive Pixel Bear Scroll Alignment Helper for Home IoT 3D Studio
 *
 * When the user scrolls into #home-iot (.iot-studio__sticky) but stops short so the bottom
 * of the 3D studio is clipped below the viewport:
 *  1. The pixel bear leaps up from below the bottom edge of the window and lands on the bottom rim,
 *     holding a clickable speech bubble prompt.
 *  2. Clicking the bear (or bubble) triggers a choreographed sequence:
 *     - Bear sprints across the bottom edge toward the right browser scrollbar.
 *     - Bear jumps up to the real scrollbar thumb's vertical coordinate and latches on.
 *     - Bear performs a pulling/dragging motion while smoothly dragging the real scrollbar & page
 *       down until the 3D studio fits completely with zero clipping.
 *     - Bear celebrates with a happy spin-hop ("딱 맞췄어요!") and leaps back off the bottom edge.
 */
(function () {
  'use strict';

  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const section = document.getElementById('home-iot');
  const stickyEl = section ? section.querySelector('.iot-studio__sticky') : null;
  if (!section || !stickyEl) return;

  const BEAR_SIZE = 48;
  const REST_BOTTOM_MARGIN = 6;
  const CLIP_THRESHOLD_PX = 24;
  const TOP_GAP_THRESHOLD_PX = 14;

  // Build DOM stage & actor
  const stage = document.createElement('div');
  stage.className = 'iot-bear-stage';
  stage.setAttribute('aria-hidden', 'false');

  const rail = document.createElement('div');
  rail.className = 'iot-bear-rail';
  rail.setAttribute('aria-hidden', 'true');
  rail.innerHTML = '<div class="iot-bear-rail__track"></div><div class="iot-bear-rail__thumb"></div>';
  const railThumb = rail.querySelector('.iot-bear-rail__thumb');

  const actor = document.createElement('button');
  actor.type = 'button';
  actor.id = 'iotBearGuide';
  actor.className = 'iot-bear-actor';
  actor.setAttribute('aria-label', '화면이 잘리지 않도록 3D 스튜디오 위치로 스크롤 맞추기');
  actor.setAttribute('aria-hidden', 'true');
  actor.tabIndex = -1;

  const bubble = document.createElement('span');
  bubble.className = 'iot-bear-bubble';

  const bubbleText = document.createElement('span');
  bubbleText.className = 'iot-bear-bubble__text';

  const bubbleArrow = document.createElement('span');
  bubbleArrow.className = 'iot-bear-bubble__arrow';
  bubbleArrow.setAttribute('aria-hidden', 'true');
  bubbleArrow.textContent = '↓';

  bubble.appendChild(bubbleText);
  bubble.appendChild(bubbleArrow);

  const spriteWrap = document.createElement('span');
  spriteWrap.className = 'iot-bear-sprite-wrap';
  spriteWrap.setAttribute('aria-hidden', 'true');

  const sprite = document.createElement('span');
  sprite.className = 'iot-bear-sprite pose-idle';
  spriteWrap.appendChild(sprite);

  actor.appendChild(bubble);
  actor.appendChild(spriteWrap);
  stage.appendChild(rail);
  stage.appendChild(actor);
  document.body.appendChild(stage);

  // State machine: 'hidden' | 'entering' | 'waiting' | 'acting' | 'exiting'
  let state = 'hidden';
  let animRafId = 0;
  let scrollCheckTimer = null;
  let idleWaveTimer = null;
  let exitTimer = null;
  let cooldownUntil = 0;
  let bearX = 0;       // center X of bear sprite in viewport px
  let bearY = 0;       // bottom Y of bear sprite in viewport px
  let bearDir = 1;     // 1 = right, -1 = left
  let activeCancel = null;

  function getNavHeight() {
    const nav = document.querySelector('.nav');
    if (nav) {
      const h = nav.getBoundingClientRect().height;
      if (h > 0) return h;
    }
    return window.innerWidth <= 768 ? 56 : 64;
  }

  function isStudioBlockedByOverlay() {
    if (section.classList.contains('tv-tour-active')) return true;
    const haPhone = document.getElementById('iotHaPhone');
    if (haPhone && haPhone.classList.contains('open')) return true;
    return false;
  }

  // Evaluate whether the 3D studio is prominently visible yet clipped at the bottom
  function evaluateAlignment() {
    const rect = stickyEl.getBoundingClientRect();
    const winH = window.innerHeight;
    const navH = getNavHeight();
    const availH = Math.max(1, winH - navH);

    // Visible vertical slice inside viewport below navbar
    const visibleTop = Math.max(navH, rect.top);
    const visibleBottom = Math.min(winH, rect.bottom);
    const visibleH = Math.max(0, visibleBottom - visibleTop);
    const visibleRatio = visibleH / Math.max(1, Math.min(rect.height, availH));

    const clippedBottom = rect.bottom - winH;
    const idealTop = navH + Math.max(0, (availH - rect.height) * 0.5);
    const scrollableUpDelta = rect.top - idealTop;

    const maxScroll = Math.max(0, document.documentElement.scrollHeight - winH);
    const extraSnap = window.innerWidth > 768 ? 4 : 0;
    const targetScrollY = Math.max(0, Math.min(maxScroll, Math.round(window.scrollY + scrollableUpDelta + extraSnap)));
    const actualDelta = targetScrollY - window.scrollY;

    const shouldShow =
      !isStudioBlockedByOverlay() &&
      visibleRatio >= 0.42 &&
      rect.top < winH * 0.56 &&
      clippedBottom > CLIP_THRESHOLD_PX &&
      scrollableUpDelta > TOP_GAP_THRESHOLD_PX &&
      actualDelta > 20;

    return { shouldShow, targetScrollY, actualDelta, clippedBottom };
  }

  function getPcbApi() {
    return window.pcbScrollbar && window.pcbScrollbar.isEnabled && window.pcbScrollbar.isEnabled()
      ? window.pcbScrollbar
      : null;
  }

  function canHandoffPcbBear() {
    const api = getPcbApi();
    return Boolean(api && api.canReceiveBear && api.canReceiveBear());
  }

  function releasePcbBear(opts) {
    if (window.pcbScrollbar && window.pcbScrollbar.releaseBear) {
      window.pcbScrollbar.releaseBear('about-scroll', opts);
    }
  }

  function shouldUseVirtualRail() {
    if (getPcbApi()) return false;
    const nativeGutter = window.innerWidth - document.documentElement.clientWidth;
    if (nativeGutter >= 4) return false;
    return Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }

  function getScrollbarMetrics(scrollY) {
    const api = getPcbApi();
    if (api && api.getThumbViewportMetrics) {
      const m = api.getThumbViewportMetrics(scrollY);
      if (m) return m;
    }
    const docH = Math.max(1, document.documentElement.scrollHeight);
    const winH = Math.max(1, window.innerHeight);
    const maxScroll = Math.max(1, docH - winH);
    const progress = Math.max(0, Math.min(1, scrollY / maxScroll));
    const thumbH = Math.max(40, Math.min(winH * 0.45, (winH / docH) * winH));
    const travel = Math.max(0, winH - thumbH);
    const thumbTop = progress * travel;
    const thumbCenterY = thumbTop + thumbH * 0.5;
    return { thumbTop, thumbH, thumbCenterY };
  }

  function updateRailThumb(scrollY) {
    const m = getScrollbarMetrics(scrollY);
    railThumb.style.height = `${m.thumbH.toFixed(1)}px`;
    railThumb.style.transform = `translate3d(0, ${m.thumbTop.toFixed(1)}px, 0)`;
    return m;
  }

  function setPose(poseName, dir) {
    if (typeof dir === 'number') {
      bearDir = dir;
      sprite.style.setProperty('--bear-dir', String(dir));
    }
    sprite.className = `iot-bear-sprite pose-${poseName}`;
    if (poseName === 'jump' || poseName === 'fall' || poseName === 'idle' || poseName === 'run') {
      sprite.style.transform = `scaleX(${bearDir})`;
    } else {
      sprite.style.transform = '';
    }
  }

  // Position fixed 48x48 actor so bottom-center sits at (x, y) — zero layout reads per frame
  function placeActor(x, y, scaleX = 1, scaleY = 1) {
    bearX = x;
    bearY = y;
    const tx = x - BEAR_SIZE * 0.5;
    const ty = y - BEAR_SIZE;
    actor.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
    spriteWrap.style.transform = (scaleX === 1 && scaleY === 1)
      ? ''
      : `scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
  }

  function setBubble(text, { showArrow = false, side = false, shown = true } = {}) {
    bubbleText.textContent = text;
    bubbleArrow.style.display = showArrow ? 'inline-flex' : 'none';
    bubble.classList.toggle('is-side', side);
    bubble.classList.toggle('is-shown', shown);
  }

  function spawnDust(x, y, count = 4, dirBias = 0) {
    if (typeof Element.prototype.animate !== 'function') return;
    for (let i = 0; i < count; i++) {
      const puff = document.createElement('span');
      puff.className = 'iot-bear-dust';
      puff.style.left = `${(x + (Math.random() - 0.5) * 14).toFixed(1)}px`;
      puff.style.top = `${(y - 3 + (Math.random() - 0.5) * 5).toFixed(1)}px`;
      stage.appendChild(puff);
      const dx = (Math.random() - 0.5) * 28 + dirBias * 16;
      const dy = -(8 + Math.random() * 18);
      puff.animate([
        { transform: 'translate(0, 0) scale(1)', opacity: 0.9 },
        { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(0.2)`, opacity: 0 }
      ], {
        duration: 280 + Math.random() * 160,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        fill: 'forwards'
      }).onfinish = () => puff.remove();
    }
  }

  function clearIdleWave() {
    if (idleWaveTimer) {
      clearTimeout(idleWaveTimer);
      idleWaveTimer = null;
    }
  }

  function scheduleIdleWave() {
    clearIdleWave();
    idleWaveTimer = setTimeout(() => {
      if (state !== 'waiting') return;
      setPose('wave', bearDir);
      idleWaveTimer = setTimeout(() => {
        if (state !== 'waiting') return;
        setPose('idle', bearDir);
        scheduleIdleWave();
      }, 1050);
    }, 2400);
  }

  function stopAnimRaf() {
    if (animRafId) {
      cancelAnimationFrame(animRafId);
      animRafId = 0;
    }
    if (exitTimer) {
      clearTimeout(exitTimer);
      exitTimer = null;
    }
  }

  function runRafTween(durationMs, onStep, onDone) {
    stopAnimRaf();
    const start = performance.now();
    let cancelled = false;
    function frame(now) {
      if (cancelled) return;
      const t = Math.min(1, (now - start) / Math.max(1, durationMs));
      onStep(t);
      if (t < 1) {
        animRafId = requestAnimationFrame(frame);
      } else {
        animRafId = 0;
        if (onDone) onDone();
      }
    }
    animRafId = requestAnimationFrame(frame);
    return () => {
      cancelled = true;
      stopAnimRaf();
    };
  }

  function getRestPos() {
    const clientW = document.documentElement.clientWidth;
    const winH = window.innerHeight;
    return {
      x: clientW * 0.5,
      y: winH - REST_BOTTOM_MARGIN
    };
  }

  function getPromptText() {
    return window.innerWidth <= 520
      ? '눌러서 화면 딱 맞추기'
      : '아래가 잘렸어요! 클릭하면 내려드릴게요';
  }

  // ── STAGE 1: Leap down from the PCB scrollbar thumb (or up from bottom rim if PCB bar is off) ──
  function enterBear() {
    if (state !== 'hidden') return;
    state = 'entering';
    clearIdleWave();

    const rest = getRestPos();
    const api = getPcbApi();
    const usePcbHandoff = canHandoffPcbBear();
    // Claim bear ownership immediately so only 1 bear ever exists on screen
    const handoffPos = api && api.claimBear
      ? api.claimBear('about-scroll', { burst: usePcbHandoff })
      : null;

    setBubble(getPromptText(), { showArrow: true, side: false, shown: false });
    actor.classList.add('is-visible');
    actor.classList.remove('is-interactive');
    actor.setAttribute('aria-hidden', 'false');
    actor.tabIndex = 0;

    if (usePcbHandoff && handoffPos) {
      // Same bear leaps off the right PCB IC thumb in a parabolic arc down to the bottom center
      const sx0 = handoffPos.x;
      const sy0 = handoffPos.y;
      const startScale = handoffPos.size / BEAR_SIZE;
      const arcLift = Math.max(48, Math.min(110, Math.abs(rest.y - sy0) * 0.25 + 42));
      setPose('jump', -1);
      placeActor(sx0, sy0, startScale, startScale);

      runRafTween(580, (t) => {
        if (t < 0.82) {
          const u = t / 0.82;
          const easeX = 1 - Math.pow(1 - u, 2.2);
          const x = sx0 + (rest.x - sx0) * easeX;
          const baseY = sy0 + (rest.y - sy0) * u;
          const y = baseY - Math.sin(u * Math.PI) * arcLift;
          const sc = startScale + (1 - startScale) * u;
          setPose(u < 0.48 ? 'jump' : 'fall', -1);
          placeActor(x, y, sc * (u < 0.48 ? 0.94 : 1.02), sc * (u < 0.48 ? 1.08 : 0.98));
        } else {
          const u = (t - 0.82) / 0.18;
          const squash = Math.sin(u * Math.PI);
          setPose('idle', 1);
          placeActor(rest.x, rest.y, 1 + 0.2 * squash, 1 - 0.18 * squash);
        }
      }, () => {
        if (state !== 'entering') return;
        state = 'waiting';
        placeActor(rest.x, rest.y, 1, 1);
        spawnDust(rest.x, rest.y, 6, 0);
        actor.classList.add('is-interactive');
        setBubble(getPromptText(), { showArrow: true, side: false, shown: true });
        setPose('wave', 1);
        idleWaveTimer = setTimeout(() => {
          if (state !== 'waiting') return;
          setPose('idle', 1);
          scheduleIdleWave();
        }, 950);
      });
      return;
    }

    const startY = window.innerHeight + BEAR_SIZE + 14;
    const peakY = rest.y - 46;
    setPose('jump', 1);
    placeActor(rest.x, startY, 0.88, 1.16);

    runRafTween(540, (t) => {
      if (t < 0.56) {
        // Shoot up from below the window
        const u = t / 0.56;
        const ease = 1 - Math.pow(1 - u, 3);
        const y = startY + (peakY - startY) * ease;
        const sx = 0.88 + 0.12 * ease;
        const sy = 1.16 - 0.16 * ease;
        setPose('jump', 1);
        placeActor(rest.x, y, sx, sy);
      } else if (t < 0.84) {
        // Drop onto the bottom rim
        const u = (t - 0.56) / 0.28;
        const ease = u * u;
        const y = peakY + (rest.y - peakY) * ease;
        setPose('fall', 1);
        placeActor(rest.x, y, 0.96, 1.06);
      } else {
        // Cute squash & bounce settle on landing
        const u = (t - 0.84) / 0.16;
        const squash = Math.sin(u * Math.PI);
        setPose('idle', 1);
        placeActor(rest.x, rest.y, 1 + 0.22 * squash, 1 - 0.2 * squash);
      }
    }, () => {
      if (state !== 'entering') return;
      state = 'waiting';
      placeActor(rest.x, rest.y, 1, 1);
      spawnDust(rest.x, rest.y, 6, 0);
      actor.classList.add('is-interactive');
      setBubble(getPromptText(), { showArrow: true, side: false, shown: true });
      setPose('wave', 1);
      idleWaveTimer = setTimeout(() => {
        if (state !== 'waiting') return;
        setPose('idle', 1);
        scheduleIdleWave();
      }, 950);
    });
  }

  function setBearScrollbarActive(active) {
    if (active) {
      document.documentElement.dataset.bearScrollbar = '1';
      document.documentElement.classList.add('scrollbar-active');
    } else {
      delete document.documentElement.dataset.bearScrollbar;
      document.documentElement.classList.remove('scrollbar-active');
    }
  }

  // ── Dismiss: leap right back onto the PCB IC thumb (or off the bottom edge if PCB bar is off) ──
  function exitBear(quickHop = false, opts = {}) {
    if (state === 'hidden' || state === 'exiting') return;
    if (activeCancel) {
      activeCancel();
      activeCancel = null;
    }
    state = 'exiting';
    clearIdleWave();
    actor.classList.remove('is-interactive');
    if (document.activeElement === actor) actor.blur();
    actor.setAttribute('aria-hidden', 'true');
    actor.tabIndex = -1;
    bubble.classList.remove('is-shown');
    rail.classList.remove('is-active');
    setBearScrollbarActive(false);

    const startX = bearX;
    const startY = bearY;
    const api = getPcbApi();
    const usePcbReturn = canHandoffPcbBear();

    if (usePcbReturn && api) {
      const initTarget = api.getBearAnchorViewportPos();
      const dist = initTarget ? Math.hypot(initTarget.x - startX, initTarget.y - startY) : 200;
      const dur = Math.max(300, Math.min(540, 240 + dist * 0.42));
      const arcLift = Math.max(36, Math.min(95, dist * 0.18 + 26));
      const dir = (initTarget ? initTarget.x : window.innerWidth) >= startX ? 1 : -1;

      spawnDust(startX, startY, 4, -dir);
      runRafTween(dur, (t) => {
        const liveTarget = api.getBearAnchorViewportPos() || initTarget;
        const tx = liveTarget ? liveTarget.x : startX;
        const ty = liveTarget ? liveTarget.y : startY;
        const endScale = liveTarget ? (liveTarget.size / BEAR_SIZE) : 0.625;
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const x = startX + (tx - startX) * ease;
        const y = startY + (ty - startY) * ease - Math.sin(t * Math.PI) * arcLift;
        const sc = 1 + (endScale - 1) * t;
        setPose(t < 0.58 ? 'jump' : 'fall', dir);
        placeActor(x, y, sc, sc);
      }, () => {
        state = 'hidden';
        actor.classList.remove('is-visible');
        spriteWrap.style.transform = '';
        bubble.classList.remove('is-side');
        releasePcbBear({
          landBounce: true,
          badge: opts && opts.completed ? '✨ 정렬 완료!' : null
        });
      });
      return;
    }

    const endY = window.innerHeight + BEAR_SIZE + 28;
    const hopPeakY = quickHop ? startY - 34 : startY - 14;

    runRafTween(quickHop ? 420 : 300, (t) => {
      if (t < 0.32) {
        const u = t / 0.32;
        const ease = 1 - Math.pow(1 - u, 2);
        setPose('jump', bearDir);
        placeActor(startX, startY + (hopPeakY - startY) * ease);
      } else {
        const u = (t - 0.32) / 0.68;
        const ease = u * u;
        setPose('fall', bearDir);
        placeActor(startX, hopPeakY + (endY - hopPeakY) * ease);
      }
    }, () => {
      state = 'hidden';
      actor.classList.remove('is-visible');
      spriteWrap.style.transform = '';
      bubble.classList.remove('is-side');
      releasePcbBear({ landBounce: false });
    });
  }

  // ── STAGES 2–5: Sprint to Scrollbar -> Jump to Thumb -> Drag Page -> Celebrate -> Exit ──
  function startDragSequence() {
    if (state !== 'waiting') return;

    const info = evaluateAlignment();
    if (info.actualDelta <= 8) {
      exitBear(true);
      return;
    }

    state = 'acting';
    clearIdleWave();
    actor.classList.remove('is-interactive');
    if (document.activeElement === actor) actor.blur();
    actor.setAttribute('aria-hidden', 'true');
    actor.tabIndex = -1;

    let aborted = false;
    let cancelStep = null;

    const onUserInterrupt = () => {
      if (aborted || state !== 'acting') return;
      aborted = true;
      cleanupInterrupts();
      if (cancelStep) cancelStep();
      rail.classList.remove('is-active');
      setBearScrollbarActive(false);
      cooldownUntil = performance.now() + 2600;
      exitBear(false);
    };

    const onKeyInterrupt = (e) => {
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) {
        onUserInterrupt();
      }
    };

    function cleanupInterrupts() {
      window.removeEventListener('wheel', onUserInterrupt, { passive: true });
      window.removeEventListener('touchstart', onUserInterrupt, { passive: true });
      window.removeEventListener('pointerdown', onUserInterrupt, { passive: true });
      window.removeEventListener('keydown', onKeyInterrupt);
    }

    activeCancel = () => {
      aborted = true;
      cleanupInterrupts();
      if (cancelStep) cancelStep();
    };

    // Attach interrupt listeners on next frame so the triggering click/pointerdown doesn't self-cancel
    requestAnimationFrame(() => {
      if (aborted || state !== 'acting') return;
      window.addEventListener('wheel', onUserInterrupt, { passive: true });
      window.addEventListener('touchstart', onUserInterrupt, { passive: true });
      window.addEventListener('pointerdown', onUserInterrupt, { passive: true });
      window.addEventListener('keydown', onKeyInterrupt);
    });

    const clientW = document.documentElement.clientWidth;
    const useVirtualRail = shouldUseVirtualRail();
    const startX = bearX;
    const floorY = bearY;
    // Tuck right up against the PCB IC chip thumb (or native scrollbar / virtual rail)
    const pcbMetrics = canHandoffPcbBear() ? getScrollbarMetrics(window.scrollY) : null;
    const edgeX = pcbMetrics && typeof pcbMetrics.thumbLeftX === 'number'
      ? (pcbMetrics.thumbLeftX - BEAR_SIZE * 0.3)
      : (clientW - (BEAR_SIZE * 0.5) + (useVirtualRail ? -6 : 2));
    const runDist = Math.max(1, Math.abs(edgeX - startX));
    const runDur = Math.max(260, Math.min(540, runDist * 0.95));

    // Step 2: Sprint right toward the scrollbar (bubble trails neatly behind on the left)
    setBubble('스크롤 내려드릴게요! 💨', { showArrow: false, side: true, shown: true });
    setPose('run', 1);
    let lastDustT = 0;

    cancelStep = runRafTween(runDur, (t) => {
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const x = startX + (edgeX - startX) * ease;
      const hopBob = Math.abs(Math.sin(t * Math.PI * 6)) * 3;
      placeActor(x, floorY - hopBob);
      if (t - lastDustT > 0.22) {
        lastDustT = t;
        spawnDust(x - 10, floorY, 2, -1);
      }
      if (t > 0.72) {
        bubble.classList.remove('is-shown');
      }
    }, () => {
      if (aborted) return;

      // Light up real browser scrollbar; only show virtual rail on touch devices with no native gutter
      setBearScrollbarActive(true);
      const startScrollY = window.scrollY;
      const startMetrics = getScrollbarMetrics(startScrollY);
      if (useVirtualRail) {
        updateRailThumb(startScrollY);
        rail.classList.add('is-active');
      }

      // Step 3: Jump up along the right edge to grab the real scrollbar thumb
      const grabTargetY = Math.max(
        BEAR_SIZE + 12,
        Math.min(window.innerHeight - 10, startMetrics.thumbCenterY + BEAR_SIZE * 0.45)
      );
      const jumpVert = Math.abs(floorY - grabTargetY);
      const jumpDur = Math.max(240, Math.min(440, 220 + jumpVert * 0.35));
      const arcOutX = edgeX - Math.min(34, 14 + jumpVert * 0.04);

      spawnDust(edgeX, floorY, 4, -1);
      setPose('jump', 1);

      cancelStep = runRafTween(jumpDur, (t) => {
        const ease = 1 - Math.pow(1 - t, 3);
        const y = floorY + (grabTargetY - floorY) * ease;
        const arc = Math.sin(t * Math.PI);
        const x = edgeX + (arcOutX - edgeX) * arc;
        setPose(t < 0.72 ? 'jump' : 'grab', 1);
        placeActor(x, y, 1 - 0.08 * arc, 1 + 0.1 * arc);
      }, () => {
        if (aborted) return;

        // Latch onto the scrollbar thumb
        setPose('grab', 1);
        placeActor(edgeX, grabTargetY, 1, 1);
        spawnDust(edgeX + 14, grabTargetY - BEAR_SIZE * 0.5, 4, -1);
        setBubble('영차! ↓', { showArrow: false, side: true, shown: true });

        // Brief beat so the user sees the bear grab the scrollbar before pulling
        exitTimer = setTimeout(() => {
          if (aborted) return;

          // Step 4: Pull/drag the scrollbar down in exact 1:1 sync with real page scroll
          const fresh = evaluateAlignment();
          const fromScroll = window.scrollY;
          const toScroll = fresh.targetScrollY;
          const delta = toScroll - fromScroll;
          const dragDur = Math.max(460, Math.min(920, 380 + Math.abs(delta) * 1.15));

          setPose('drag', 1);

          cancelStep = runRafTween(dragDur, (t) => {
            // Physical effort easing: smooth pull-start, steady glide, soft cushion
            const ease = t < 0.5
              ? 4 * t * t * t
              : 1 - Math.pow(-2 * t + 2, 3) / 2;
            const curScroll = fromScroll + delta * ease;
            window.scrollTo({ top: curScroll, behavior: 'instant' });
            const m = useVirtualRail ? updateRailThumb(curScroll) : getScrollbarMetrics(curScroll);
            const curY = Math.max(
              BEAR_SIZE + 12,
              Math.min(window.innerHeight - 10, m.thumbCenterY + BEAR_SIZE * 0.45)
            );
            placeActor(edgeX, curY);
          }, () => {
            if (aborted) return;
            cleanupInterrupts();
            activeCancel = null;

            // Final exact settle
            window.scrollTo({ top: toScroll, behavior: 'instant' });
            if (useVirtualRail) updateRailThumb(toScroll);

            // Step 5: Release scrollbar, hop inward & celebrate, then hop off screen!
            rail.classList.remove('is-active');
            setBearScrollbarActive(false);
            cooldownUntil = performance.now() + 4500;

            const celebStartX = edgeX;
            const celebStartY = bearY;
            const celebEndX = edgeX - 36;
            const celebEndY = Math.min(window.innerHeight - 16, Math.max(BEAR_SIZE + 48, celebStartY));

            setBubble('딱 맞췄어요! ✨', { showArrow: false, side: true, shown: true });
            setPose('celebrate', -1);
            spawnDust(celebStartX, celebStartY - 12, 6, -1);

            cancelStep = runRafTween(420, (t) => {
              const ease = 1 - Math.pow(1 - t, 3);
              const x = celebStartX + (celebEndX - celebStartX) * ease;
              const y = celebStartY + (celebEndY - celebStartY) * ease - Math.sin(t * Math.PI) * 18;
              placeActor(x, y);
            }, () => {
              if (aborted) return;
              setPose('wave', -1);
              exitTimer = setTimeout(() => {
                if (aborted) return;
                exitBear(true, { completed: true });
              }, 580);
            });
          });
        }, 150);
      });
    });
  }

  actor.addEventListener('click', (e) => {
    e.stopPropagation();
    startDragSequence();
  });

  // Re-evaluate visibility smoothly after scroll/resize settles
  function checkVisibilityNow() {
    if (document.hidden) return;
    if (state === 'acting' || state === 'exiting') return;

    const info = evaluateAlignment();
    if (info.shouldShow) {
      if (state === 'hidden' && performance.now() >= cooldownUntil) {
        enterBear();
      } else if (state === 'waiting') {
        const rest = getRestPos();
        placeActor(rest.x, rest.y);
      }
    } else if (state === 'waiting' || state === 'entering') {
      exitBear(false);
    }
  }

  function scheduleVisibilityCheck(delayMs = 200) {
    if (state === 'acting') return;
    if (scrollCheckTimer) clearTimeout(scrollCheckTimer);
    scrollCheckTimer = setTimeout(() => {
      scrollCheckTimer = null;
      checkVisibilityNow();
    }, delayMs);
  }

  let scrollEvalRaf = 0;
  window.addEventListener('scroll', () => {
    if (state === 'acting') return;
    // Batch waiting/entering alignment check via rAF to avoid per-event sync reflow
    if ((state === 'waiting' || state === 'entering') && !scrollEvalRaf) {
      scrollEvalRaf = requestAnimationFrame(() => {
        scrollEvalRaf = 0;
        if (state !== 'waiting' && state !== 'entering') return;
        const info = evaluateAlignment();
        if (!info.shouldShow) {
          exitBear(false);
        }
      });
    }
    scheduleVisibilityCheck(220);
  }, { passive: true });

  window.addEventListener('resize', () => {
    if (state === 'acting') return;
    if (state === 'waiting') {
      const rest = getRestPos();
      setBubble(getPromptText(), { showArrow: true, side: false, shown: true });
      placeActor(rest.x, rest.y);
    }
    scheduleVisibilityCheck(200);
  }, { passive: true });

  // Also react if user opens/closes TV tour or HA App overlay
  const studioObserver = new MutationObserver(() => scheduleVisibilityCheck(120));
  studioObserver.observe(section, { attributes: true, attributeFilter: ['class'] });
  const haPhoneEl = document.getElementById('iotHaPhone');
  if (haPhoneEl) {
    studioObserver.observe(haPhoneEl, { attributes: true, attributeFilter: ['class'] });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && scrollCheckTimer) {
      clearTimeout(scrollCheckTimer);
      scrollCheckTimer = null;
    } else if (!document.hidden) {
      scheduleVisibilityCheck(260);
    }
  });

  // Initial check (e.g., if user navigated directly with #home-iot or restored scroll)
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => scheduleVisibilityCheck(450), { once: true });
  } else {
    scheduleVisibilityCheck(450);
  }
})();
