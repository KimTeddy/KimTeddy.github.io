/**
 * artistic.js — High-end artistic interactions
 * Includes: Magnetic Elements, Parallax, Custom Cursor
 */

(function() {
  // 0. Inject Background Elements
  function injectBackground() {
    if (document.querySelector('.noise-overlay')) return;
    
    const noise = document.createElement('div');
    noise.className = 'noise-overlay';
    
    const blobs = document.createElement('div');
    blobs.className = 'bg-blobs';
    blobs.innerHTML = `
      <div class="blob blob--1"></div>
      <div class="blob blob--2"></div>
      <div class="blob blob--3"></div>
    `;
    
    document.body.prepend(blobs);
    document.body.prepend(noise);
  }

  const prefersReducedMotion = () =>
    !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // 1. Magnetic Buttons
  function initMagneticElements() {
    if (prefersReducedMotion()) return;
    if (window.matchMedia && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      return;
    }
    const magneticElements = document.querySelectorAll('.btn, .nav__link, .stat-item, .tech-chip');
    
    magneticElements.forEach(el => {
      let cachedRect = null;
      let resetTransitionTimer = null;
      el.addEventListener('mouseenter', () => {
        if (resetTransitionTimer) {
          clearTimeout(resetTransitionTimer);
          resetTransitionTimer = null;
        }
        cachedRect = el.getBoundingClientRect();
      });
      el.addEventListener('mousemove', (e) => {
        const rect = cachedRect || el.getBoundingClientRect();
        const x = e.clientX - rect.left - rect.width / 2;
        const y = e.clientY - rect.top - rect.height / 2;
        
        el.style.transform = `translate(${x * 0.3}px, ${y * 0.3}px)`;
        if (el.classList.contains('btn')) {
           el.style.transition = 'transform 0.1s ease-out';
        }
      });
      
      el.addEventListener('mouseleave', () => {
        cachedRect = null;
        el.style.transform = '';
        el.style.transition = 'transform 0.5s cubic-bezier(0.23, 1, 0.32, 1)';
        if (resetTransitionTimer) clearTimeout(resetTransitionTimer);
        resetTransitionTimer = setTimeout(() => {
          resetTransitionTimer = null;
          el.style.transition = '';
        }, 520);
      });
    });
  }

  // 2. Reveal Stagger (Improved)
  function initTextReveals() {
    const targets = document.querySelectorAll('h1, .hero__greeting, .section-title');
    targets.forEach(target => {
      if (!target.hasAttribute('data-animate')) {
        target.setAttribute('data-animate', 'fade-up');
      }
    });
    if (typeof window.reinitAnimations === 'function') {
      window.reinitAnimations();
    }
  }

  // 3. Custom Cursor
  function initCustomCursor() {
    const cursor = document.createElement('div');
    cursor.className = 'custom-cursor';
    document.body.appendChild(cursor);

    const follower = document.createElement('div');
    follower.className = 'custom-cursor-follower';
    
    const cursorLabel = document.createElement('span');
    cursorLabel.className = 'cursor-label';
    follower.appendChild(cursorLabel);

    document.body.appendChild(follower);

    // SVG morph overlay for smooth Circle <-> PC Mouse Pointer transition near scrollbar
    const morphWrap = document.createElement('div');
    morphWrap.className = 'custom-cursor-morph';
    morphWrap.setAttribute('aria-hidden', 'true');
    morphWrap.innerHTML =
      '<svg viewBox="-20 -20 44 44" width="44" height="44" overflow="visible">' +
        '<path class="custom-cursor-morph__shape" d="" stroke-linejoin="round" stroke-linecap="round" />' +
        '<circle class="custom-cursor-morph__dot" cx="0" cy="0" r="4" />' +
      '</svg>';
    document.body.appendChild(morphWrap);
    const morphPathEl = morphWrap.querySelector('.custom-cursor-morph__shape');
    const morphDotEl = morphWrap.querySelector('.custom-cursor-morph__dot');

    // 9-segment matched cubic Bezier shapes (strictly clockwise, arcs <= 70 deg -> zero twist)
    const ARROW_PTS = [
      [0.0, 0.0],     // Tip (exact hotspot)
      [6.4, 6.2],     // Right diagonal midpoint
      [12.8, 12.4],   // Right wing corner
      [7.5, 12.4],    // Inner-right notch
      [10.2, 18.4],   // Stem bottom-right
      [7.8, 19.5],    // Stem bottom-left
      [5.1, 13.5],    // Inner-left notch
      [0.0, 17.2],    // Left wing corner
      [0.0, 8.6]      // Left vertical midpoint
    ];
    const CIRCLE_ANGLES_DEG = [-115, -45, 8, 30, 56, 74, 100, 136, 196];
    const CIRCLE_RADIUS = 16;

    const circleSegs = CIRCLE_ANGLES_DEG.map((deg, i) => {
      const a0 = (deg * Math.PI) / 180;
      const nextDeg = CIRCLE_ANGLES_DEG[(i + 1) % CIRCLE_ANGLES_DEG.length];
      let a1 = (nextDeg * Math.PI) / 180;
      if (a1 <= a0) a1 += Math.PI * 2;
      const dTheta = a1 - a0;
      const k = (4 / 3) * Math.tan(dTheta / 4) * CIRCLE_RADIUS;
      const x0 = Math.cos(a0) * CIRCLE_RADIUS;
      const y0 = Math.sin(a0) * CIRCLE_RADIUS;
      const x1 = Math.cos(a1) * CIRCLE_RADIUS;
      const y1 = Math.sin(a1) * CIRCLE_RADIUS;
      return [
        x0, y0,
        x0 - Math.sin(a0) * k, y0 + Math.cos(a0) * k,
        x1 + Math.sin(a1) * k, y1 - Math.cos(a1) * k,
        x1, y1
      ];
    });

    const arrowSegs = ARROW_PTS.map((pt, i) => {
      const next = ARROW_PTS[(i + 1) % ARROW_PTS.length];
      const dx = next[0] - pt[0];
      const dy = next[1] - pt[1];
      return [
        pt[0], pt[1],
        pt[0] + dx / 3, pt[1] + dy / 3,
        pt[0] + (dx * 2) / 3, pt[1] + (dy * 2) / 3,
        next[0], next[1]
      ];
    });

    const SCROLLBAR_ENTER_PX = 36;
    const SCROLLBAR_EXIT_PX = 50;
    const MORPH_TO_NATIVE_MS = 220;
    const MORPH_TO_CIRCLE_MS = 210;
    const HANDOFF_FADE_MS = 85;

    let morphMode = 'circle'; // 'circle' | 'to-native' | 'native' | 'to-circle'
    let morphP = 0;           // 0 = circle, 1 = mouse arrow
    let morphHandoff = 0;     // 0 = morph opaque, 1 = handed off to native OS cursor
    let morphOffX = 0;
    let morphOffY = 0;
    let isNearScrollbar = false;
    let pointerExitedToScrollbar = false;
    let isBlackoutActive = false;

    const isFinePointerDevice = () =>
      Boolean(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
    const prefersReducedMotion = () =>
      Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    function renderMorph(p, wrapOpacity) {
      const t = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      const offScale = Math.max(0, 1 - p * 1.45);
      const ox = morphOffX * offScale;
      const oy = morphOffY * offScale;

      const s0 = circleSegs[0];
      const a0 = arrowSegs[0];
      const sx = (s0[0] + ox) + (a0[0] - (s0[0] + ox)) * t;
      const sy = (s0[1] + oy) + (a0[1] - (s0[1] + oy)) * t;
      let d = `M${sx.toFixed(2)} ${sy.toFixed(2)}`;
      for (let i = 0; i < circleSegs.length; i++) {
        const cs = circleSegs[i];
        const as = arrowSegs[i];
        const c1x = (cs[2] + ox) + (as[2] - (cs[2] + ox)) * t;
        const c1y = (cs[3] + oy) + (as[3] - (cs[3] + oy)) * t;
        const c2x = (cs[4] + ox) + (as[4] - (cs[4] + ox)) * t;
        const c2y = (cs[5] + oy) + (as[5] - (cs[5] + oy)) * t;
        const ex = (cs[6] + ox) + (as[6] - (cs[6] + ox)) * t;
        const ey = (cs[7] + oy) + (as[7] - (cs[7] + oy)) * t;
        d += `C${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${ex.toFixed(2)} ${ey.toFixed(2)}`;
      }
      d += 'Z';
      morphPathEl.setAttribute('d', d);

      const isLight = document.body.classList.contains('light-mode');
      const ar = 0;
      const ag = isLight ? 184 : 229;
      const ab = isLight ? 122 : 160;

      // Fill: translucent accent mint circle -> crisp white OS pointer arrow
      const fillR = Math.round(ar + (255 - ar) * t);
      const fillG = Math.round(ag + (255 - ag) * t);
      const fillB = Math.round(ab + (255 - ab) * t);
      const fillA = (0.12 + (0.96 - 0.12) * t).toFixed(3);
      morphPathEl.setAttribute('fill', `rgba(${fillR},${fillG},${fillB},${fillA})`);

      // Stroke: subtle accent ring -> crisp dark pointer outline (high contrast on both dark & light themes)
      const strR = Math.round(ar + (17 - ar) * t);
      const strG = Math.round(ag + (17 - ag) * t);
      const strB = Math.round(ab + (24 - ab) * t);
      const strA = (0.45 + (0.92 - 0.45) * t).toFixed(3);
      morphPathEl.setAttribute('stroke', `rgba(${strR},${strG},${strB},${strA})`);
      morphPathEl.setAttribute('stroke-width', (1.2 + 0.35 * t).toFixed(2));

      // Center dot condenses into the emerging arrow tip
      const dotT = Math.max(0, 1 - p / 0.55);
      morphDotEl.setAttribute('r', (4 * dotT).toFixed(2));
      morphDotEl.setAttribute('fill', `rgb(${ar},${ag},${ab})`);
      morphDotEl.setAttribute('opacity', dotT.toFixed(3));

      morphWrap.style.transform = `translate3d(${mouseX - 20}px, ${mouseY - 20}px, 0)`;
      morphWrap.style.opacity = String(wrapOpacity);
    }

    function enterNativeCursor(immediate) {
      if (immediate || prefersReducedMotion()) {
        morphMode = 'native';
        morphP = 1;
        morphHandoff = 1;
        cursor.classList.add('is-morph-hidden');
        follower.classList.add('is-morph-hidden');
        morphWrap.style.opacity = '0';
        document.documentElement.classList.add('cursor-native');
        return;
      }
      if (morphMode === 'to-native' || morphMode === 'native') return;
      if (morphMode === 'circle') {
        morphOffX = Math.max(-28, Math.min(28, followerX - mouseX));
        morphOffY = Math.max(-28, Math.min(28, followerY - mouseY));
        cursor.classList.add('is-morph-hidden');
        follower.classList.add('is-morph-hidden');
      }
      morphMode = 'to-native';
      morphHandoff = 0;
      renderMorph(morphP, 1);
      startFollowerLoop();
    }

    function exitNativeCursor(immediate) {
      document.documentElement.classList.remove('cursor-native');
      if (immediate || prefersReducedMotion()) {
        morphMode = 'circle';
        morphP = 0;
        morphHandoff = 0;
        morphWrap.style.opacity = '0';
        cursor.classList.remove('is-morph-hidden');
        follower.classList.remove('is-morph-hidden');
        return;
      }
      if (morphMode === 'to-circle' || morphMode === 'circle') return;
      morphOffX = 0;
      morphOffY = 0;
      if (morphMode === 'native') {
        morphP = 1;
        morphHandoff = 0;
      }
      morphMode = 'to-circle';
      cursor.classList.add('is-morph-hidden');
      follower.classList.add('is-morph-hidden');
      renderMorph(morphP, 1);
      startFollowerLoop();
    }

    let mouseX = 0, mouseY = 0;
    let lastMouseX = 0, lastMouseY = 0;
    let mouseVelX = 0, mouseVelY = 0;
    let followerX = 0, followerY = 0;
    let firstMove = true;
    let isFalling = false;
    let velX = 0, velY = 0;
    const GRAVITY = 30;           // px/s²  (was 0.5/frame → 0.5*60=30)
    const bounce = -0.7;
    const FRICTION = 0.74;        // per-second retain  (0.995^60 ≈ 0.74)
    const GROUND_FRICTION = 0.30; // per-second retain  (0.98^60 ≈ 0.30)
    let lastFrameTime = 0;
    let followerRafId = 0;
    let touchFadeTimer = null;
    let lastTouchTime = 0;

    function startFollowerLoop() {
      if (!followerRafId && !document.hidden) {
        lastFrameTime = 0;
        followerRafId = requestAnimationFrame(animateFollower);
      }
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (followerRafId) {
          cancelAnimationFrame(followerRafId);
          followerRafId = 0;
        }
      } else if (isFalling || morphMode === 'to-native' || morphMode === 'to-circle') {
        startFollowerLoop();
      }
    });

    function showTouchCursor(clientX, clientY, autoFade) {
      lastTouchTime = performance.now();
      if (touchFadeTimer) { clearTimeout(touchFadeTimer); touchFadeTimer = null; }
      isNearScrollbar = false;
      exitNativeCursor(true);
      mouseX = clientX;
      mouseY = clientY;
      isFalling = false;
      velX = 0; velY = 0;
      if (firstMove) {
        followerX = clientX;
        followerY = clientY;
        firstMove = false;
      }
      cursor.classList.remove('is-touch-fading');
      follower.classList.remove('is-touch-fading');
      cursor.style.opacity = '1';
      follower.style.opacity = '1';
      cursor.style.transform = `translate3d(${clientX}px, ${clientY}px, 0) translate(-50%, -50%)`;
      follower.style.transform = `translate3d(${followerX}px, ${followerY}px, 0) translate(-50%, -50%)`;
      startFollowerLoop();

      if (autoFade) {
        scheduleTouchFade();
      }
    }

    function scheduleTouchFade() {
      if (touchFadeTimer) clearTimeout(touchFadeTimer);
      touchFadeTimer = setTimeout(() => {
        cursor.classList.add('is-touch-fading');
        follower.classList.add('is-touch-fading');
        cursor.style.opacity = '0';
        follower.style.opacity = '0';
        touchFadeTimer = null;
      }, 320);
    }

    // Expose cursor ball state globally for pixel-pet interaction
    window.__cursorBall = { x: 0, y: 0, vx: 0, vy: 0, isFalling: false, radius: 16,
      applyImpulse: function(dvx, dvy) {
        if (isFalling) {
          velX += dvx;
          velY += dvy;
          startFollowerLoop();
        }
      }
    };

    function animateFollower(now) {
      followerRafId = 0;
      if (document.hidden) return;
      if (!now) now = performance.now();
      const dtMs = lastFrameTime ? Math.min(now - lastFrameTime, 50) : 16.667;
      lastFrameTime = now;
      const dt = dtMs / 1000; // seconds
      const dtN = dtMs / 16.667; // normalized (1.0 at 60 fps)

      if (firstMove) {
        return;
      }

      if (isFalling) {
        const radius = 16;
        const floorY = window.innerHeight - radius;
        const viewportW = document.documentElement.clientWidth;
        const settleVel = Math.max(0.6, GRAVITY * dt * 1.2);
        const alreadyResting = followerY >= floorY - 0.5 && Math.abs(velY) < settleVel;

        if (!alreadyResting) {
          velY += GRAVITY * dt;
        }
        velX *= Math.pow(FRICTION, dt); // Air resistance
        followerX += velX * dtN;
        followerY += velY * dtN;

        // Bounce off bottom (snap to rest once rebound velocity drops below gravity-step floor)
        if (followerY >= floorY) {
          followerY = floorY;
          if (Math.abs(velY) < settleVel) {
            velY = 0;
          } else {
            velY *= bounce;
            if (Math.abs(velY) < settleVel) velY = 0;
          }
          velX *= Math.pow(GROUND_FRICTION, dt); // Ground friction
        }
        // Bounce off sides (use clientWidth so ball never clips behind scrollbar)
        if (followerX < radius) {
          followerX = radius;
          velX *= bounce;
        } else if (followerX > viewportW - radius) {
          followerX = viewportW - radius;
          velX *= bounce;
        }
        
        // Stop tiny horizontal jitters
        if (Math.abs(velX) < 0.1) {
          velX = 0;
        }
      } else {
        const lerpFactor = 1 - Math.pow(1 - 0.1, dtN);
        followerX += (mouseX - followerX) * lerpFactor;
        followerY += (mouseY - followerY) * lerpFactor;
      }
      
      let finalX = followerX;
      let finalY = followerY;

      // Clamp position strictly within viewport when message is visible
      if (cursorLabel.classList.contains('is-visible') && !isFalling) {
        const radius = 50;
        const viewportW = document.documentElement.clientWidth;
        finalX = Math.max(radius, Math.min(viewportW - radius, finalX));
        finalY = Math.max(radius, Math.min(window.innerHeight - radius, finalY));
        follower.style.background = 'rgba(10, 10, 15, 0.9)'; 
        follower.style.borderColor = 'var(--accent-primary)';
      } else if (!isFalling) {
        follower.style.background = ''; 
        follower.style.borderColor = '';
      }

      // Sync global cursor ball state for pixel-pet interaction
      window.__cursorBall.x = finalX;
      window.__cursorBall.y = finalY;
      window.__cursorBall.vx = isFalling ? velX : 0;
      window.__cursorBall.vy = isFalling ? velY : 0;
      window.__cursorBall.isFalling = isFalling;

      follower.style.transform = `translate3d(${finalX}px, ${finalY}px, 0) translate(-50%, -50%)`;
      // Cursor dot also follows physics
      if (isFalling) {
        cursor.style.transform = `translate3d(${finalX}px, ${finalY}px, 0) translate(-50%, -50%)`;
      }

      // Advance Circle <-> Mouse Pointer morph animation
      if (morphMode === 'to-native') {
        if (morphP < 1) {
          morphP = Math.min(1, morphP + dtMs / MORPH_TO_NATIVE_MS);
          renderMorph(morphP, 1);
          if (morphP >= 1) {
            document.documentElement.classList.add('cursor-native');
          }
        } else {
          morphHandoff = Math.min(1, morphHandoff + dtMs / HANDOFF_FADE_MS);
          renderMorph(1, Math.max(0, 1 - morphHandoff));
          if (morphHandoff >= 1) {
            morphMode = 'native';
            morphWrap.style.opacity = '0';
          }
        }
      } else if (morphMode === 'to-circle') {
        morphP = Math.max(0, morphP - dtMs / MORPH_TO_CIRCLE_MS);
        renderMorph(morphP, 1);
        if (morphP <= 0) {
          morphMode = 'circle';
          morphWrap.style.opacity = '0';
          followerX = mouseX;
          followerY = mouseY;
          cursor.classList.remove('is-morph-hidden');
          follower.classList.remove('is-morph-hidden');
          cursor.style.opacity = '1';
          follower.style.opacity = '1';
          cursor.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) translate(-50%, -50%)`;
          follower.style.transform = `translate3d(${followerX}px, ${followerY}px, 0) translate(-50%, -50%)`;
        }
      }

      // Pause loop when cursor or resting bouncy ball has settled (zero idle rAF wakeups)
      const isMorphing = morphMode === 'to-native' || morphMode === 'to-circle';
      const ballSettled = isFalling && velX === 0 && velY === 0 && followerY >= window.innerHeight - 16 - 1;
      const isSettled = !isMorphing && (
        isFalling
          ? ballSettled
          : (Math.abs(mouseX - followerX) < 0.25 && Math.abs(mouseY - followerY) < 0.25)
      );
      if (!isSettled && !document.hidden) {
        followerRafId = requestAnimationFrame(animateFollower);
      }
    }

    let cachedClientW = document.documentElement.clientWidth;
    let cachedHasVerticalScrollbar = document.documentElement.scrollHeight > window.innerHeight + 1;
    function refreshViewportMetrics() {
      cachedClientW = document.documentElement.clientWidth;
      cachedHasVerticalScrollbar = document.documentElement.scrollHeight > window.innerHeight + 1;
    }
    window.addEventListener('resize', refreshViewportMetrics, { passive: true });
    window.addEventListener('load', refreshViewportMetrics, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(refreshViewportMetrics).observe(document.documentElement);
    }

    function updateScrollbarProximity(clientX, immediate) {
      const clientW = cachedClientW;
      const hasVerticalScrollbar = cachedHasVerticalScrollbar;
      const canUseNative = isFinePointerDevice() && !isBlackoutActive && hasVerticalScrollbar;
      const threshold = isNearScrollbar ? SCROLLBAR_EXIT_PX : SCROLLBAR_ENTER_PX;
      const nextNear = canUseNative && clientX >= clientW - threshold;

      const bearOwnsScrollbar = document.documentElement.dataset.bearScrollbar === '1';
      document.documentElement.classList.toggle('scrollbar-active', bearOwnsScrollbar || (hasVerticalScrollbar && clientX >= clientW - SCROLLBAR_ENTER_PX));

      if (nextNear !== isNearScrollbar) {
        isNearScrollbar = nextNear;
        if (isNearScrollbar) {
          enterNativeCursor(Boolean(immediate));
        } else {
          exitNativeCursor(Boolean(immediate));
        }
      }
    }

    let touchTapState = null;

    function hideTouchCursorImmediate() {
      if (touchFadeTimer) { clearTimeout(touchFadeTimer); touchFadeTimer = null; }
      isNearScrollbar = false;
      exitNativeCursor(true);
      cursor.classList.remove('is-touch-fading');
      follower.classList.remove('is-touch-fading');
      cursor.style.opacity = '0';
      follower.style.opacity = '0';
    }

    window.addEventListener('touchstart', (e) => {
      lastTouchTime = performance.now();
      const t = e.touches && e.touches[0];
      if (!t || e.touches.length > 1) {
        touchTapState = null;
        hideTouchCursorImmediate();
        return;
      }
      // Wait for touchend to distinguish a clean tap from a scroll/swipe gesture
      touchTapState = {
        x: t.clientX,
        y: t.clientY,
        scrollX: window.scrollX,
        scrollY: window.scrollY,
        moved: false
      };
    }, { passive: true });

    window.addEventListener('touchmove', (e) => {
      lastTouchTime = performance.now();
      const t = e.touches && e.touches[0];
      if (!t || !touchTapState) return;
      if (Math.hypot(t.clientX - touchTapState.x, t.clientY - touchTapState.y) > 8) {
        touchTapState.moved = true;
        hideTouchCursorImmediate();
      }
    }, { passive: true });

    window.addEventListener('scroll', () => {
      // Suppress touch cursor whenever the page scrolls on mobile
      if (touchTapState) {
        touchTapState.moved = true;
      }
      if (performance.now() - lastTouchTime < 1200) {
        hideTouchCursorImmediate();
      }
    }, { passive: true });

    window.addEventListener('touchend', (e) => {
      lastTouchTime = performance.now();
      const state = touchTapState;
      touchTapState = null;
      if (!state || state.moved) {
        hideTouchCursorImmediate();
        return;
      }
      const scrolled = Math.abs(window.scrollY - state.scrollY) > 4 || Math.abs(window.scrollX - state.scrollX) > 4;
      if (scrolled) {
        hideTouchCursorImmediate();
        return;
      }
      const t = (e.changedTouches && e.changedTouches[0]) || null;
      const x = t ? t.clientX : state.x;
      const y = t ? t.clientY : state.y;
      // Clean tap only: snap follower to tap point and fade out smoothly
      followerX = x;
      followerY = y;
      showTouchCursor(x, y, true);
    }, { passive: true });

    window.addEventListener('touchcancel', () => {
      lastTouchTime = performance.now();
      touchTapState = null;
      hideTouchCursorImmediate();
    }, { passive: true });

    window.addEventListener('mousemove', (e) => {
      // Ignore synthetic compatibility mousemove fired right after a touch tap
      if (performance.now() - lastTouchTime < 700) return;

      if (touchFadeTimer) { clearTimeout(touchFadeTimer); touchFadeTimer = null; }
      cursor.classList.remove('is-touch-fading');
      follower.classList.remove('is-touch-fading');

      mouseVelX = e.clientX - lastMouseX;
      mouseVelY = e.clientY - lastMouseY;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;

      mouseX = e.clientX;
      mouseY = e.clientY;
      isFalling = false;
      velX = 0; velY = 0;

      pointerExitedToScrollbar = false;
      const wasFirstMove = firstMove;
      if (firstMove) {
        followerX = mouseX;
        followerY = mouseY;
        firstMove = false;
      }

      updateScrollbarProximity(e.clientX, wasFirstMove);

      if (morphMode === 'circle') {
        follower.style.opacity = '1';
        cursor.style.opacity = '1';
        cursor.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) translate(-50%, -50%)`;
      } else if (morphMode === 'to-native' || morphMode === 'to-circle') {
        morphWrap.style.transform = `translate3d(${mouseX - 20}px, ${mouseY - 20}px, 0)`;
      }
      startFollowerLoop();
    });

    function launchBouncyBall(vx, vy) {
      const wasHidden = isNearScrollbar || morphMode !== 'circle';
      pointerExitedToScrollbar = false;
      isNearScrollbar = false;
      if (document.documentElement.dataset.bearScrollbar !== '1') {
        document.documentElement.classList.remove('scrollbar-active');
      }
      if (wasHidden) {
        exitNativeCursor(true);
        const radius = 16;
        const viewportW = document.documentElement.clientWidth;
        followerX = Math.max(radius, Math.min(viewportW - radius, mouseX));
        followerY = Math.max(radius, Math.min(window.innerHeight - radius, mouseY));
        cursor.style.opacity = '1';
        follower.style.opacity = '1';
        cursor.style.transform = `translate3d(${followerX}px, ${followerY}px, 0) translate(-50%, -50%)`;
        follower.style.transform = `translate3d(${followerX}px, ${followerY}px, 0) translate(-50%, -50%)`;
      }
      isFalling = true;
      // Inherit velocity from mouse movement (Inertia)
      velX = vx;
      velY = vy;
      startFollowerLoop();
    }

    document.addEventListener('mouseleave', (e) => {
      if (document.documentElement.classList.contains('pcb-scrollbar-dragging')) {
        return;
      }
      const clientW = document.documentElement.clientWidth;
      const scrollbarW = window.innerWidth - clientW;
      const hasVerticalScrollbar = document.documentElement.scrollHeight > window.innerHeight + 1;
      // Only suppress bouncy ball when pointer rests strictly inside the native scrollbar strip;
      // any exit completely outside the viewport (top/left/bottom or past the scrollbar on the right) launches the bouncy ball.
      const exitedOntoScrollbarOnly =
        hasVerticalScrollbar &&
        scrollbarW > 0 &&
        e.clientX >= clientW - 1 &&
        e.clientX < window.innerWidth - 1 &&
        e.clientY > 1 &&
        e.clientY < window.innerHeight - 1;

      if (exitedOntoScrollbarOnly && isFinePointerDevice() && !isBlackoutActive) {
        pointerExitedToScrollbar = true;
        isNearScrollbar = true;
        document.documentElement.classList.add('scrollbar-active');
        enterNativeCursor(true);
        return;
      }

      if (!firstMove) {
        launchBouncyBall(mouseVelX, mouseVelY);
      }
    });

    document.addEventListener('mouseenter', (e) => {
      if (performance.now() - lastTouchTime < 700) return;
      pointerExitedToScrollbar = false;
      isFalling = false;
      cursor.classList.remove('is-touch-fading');
      follower.classList.remove('is-touch-fading');
      mouseX = e.clientX;
      mouseY = e.clientY;
      const wasFirstMove = firstMove;
      if (firstMove) {
        followerX = mouseX;
        followerY = mouseY;
        firstMove = false;
      }
      updateScrollbarProximity(e.clientX, wasFirstMove);
      if (morphMode === 'circle') {
        follower.style.opacity = '1';
        cursor.style.opacity = '1';
      }
      startFollowerLoop();
    });

    window.addEventListener('resize', () => {
      if (isNearScrollbar && document.documentElement.scrollHeight <= window.innerHeight + 1) {
        pointerExitedToScrollbar = false;
        isNearScrollbar = false;
        if (document.documentElement.dataset.bearScrollbar !== '1') {
          document.documentElement.classList.remove('scrollbar-active');
        }
        exitNativeCursor(false);
      }
      if (isFalling) {
        startFollowerLoop();
      }
    });

    window.addEventListener('blur', () => {
      if (document.documentElement.dataset.bearScrollbar !== '1') {
        document.documentElement.classList.remove('scrollbar-active');
      }
      if (pointerExitedToScrollbar && !isFalling && !isBlackoutActive) {
        launchBouncyBall(mouseVelX, mouseVelY);
      }
    });

    // Hover states (Event Delegation for improved reliability across all pages)
    const interactiveSelector = 'a, button, [role="button"], .nav__link, .stat-item, .project-card--linked, .project-cta__btn, .video-trigger__icon, .gallery-badge';
    let themeHoverTimers = [];
    let isThemeWarningActive = false;
    
    document.addEventListener('mouseover', (e) => {
      if (!(e.target instanceof Element)) return;
      const el = e.target.closest(interactiveSelector);
      if (el) {
        follower.classList.add('is-hovering');
        cursor.classList.add('is-hovering');
        
        // Special label & hover-overload sequence for theme toggle (PC mouse only)
        if (el.classList.contains('theme-toggle')) {
          if (performance.now() - lastTouchTime < 700) return;
          const enteredFromOutside = !(e.relatedTarget instanceof Element) || !e.relatedTarget.closest('.theme-toggle');
          if (!document.body.classList.contains('light-mode') && !isThemeWarningActive) {
            cursorLabel.textContent = '🕶️ 눈뽕 주의!';
            cursorLabel.classList.add('is-visible');
          }
          if (enteredFromOutside && !isBlackoutActive) {
            startThemeHoverSequence(el);
          }
        }
      }
    });

    document.addEventListener('mouseout', (e) => {
      if (!(e.target instanceof Element)) return;
      const el = e.target.closest(interactiveSelector);
      if (el) {
        if (e.relatedTarget instanceof Element && el.contains(e.relatedTarget)) return;
        follower.classList.remove('is-hovering');
        cursor.classList.remove('is-hovering');
        if (el.classList.contains('theme-toggle')) {
          const leftCompletely = !(e.relatedTarget instanceof Element) || !e.relatedTarget.closest('.theme-toggle');
          if (leftCompletely) {
            clearThemeHover();
            cursorLabel.classList.remove('is-visible');
          }
        } else if (!isThemeWarningActive) {
          cursorLabel.classList.remove('is-visible');
        }
      }
    });

    // Long-press (2s+) overvoltage & circuit breaker Easter egg on theme toggle
    function playBreakerSfx(type) {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;

        if (type === 'trip') {
          // Electric spark crackle (filtered noise burst)
          const bufLen = Math.floor(ctx.sampleRate * 0.14);
          const buffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
          const data = buffer.getChannelData(0);
          for (let i = 0; i < bufLen; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.35));
          }
          const noise = ctx.createBufferSource();
          noise.buffer = buffer;
          const filter = ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(1800, now);
          const nGain = ctx.createGain();
          nGain.gain.setValueAtTime(0.22, now);
          nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
          noise.connect(filter).connect(nGain).connect(ctx.destination);
          noise.start(now);

          // Power-down pitch drop hum
          const osc = ctx.createOscillator();
          const oGain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(240, now);
          osc.frequency.exponentialRampToValueAtTime(36, now + 0.42);
          oGain.gain.setValueAtTime(0.11, now);
          oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
          osc.connect(oGain).connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.46);
        } else if (type === 'restore') {
          // Crisp relay click + power-up sweep
          const osc = ctx.createOscillator();
          const oGain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(190, now);
          osc.frequency.exponentialRampToValueAtTime(560, now + 0.16);
          oGain.gain.setValueAtTime(0.12, now);
          oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
          osc.connect(oGain).connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.22);
        }

        setTimeout(() => ctx.close().catch(() => {}), 700);
      } catch (_) {}
    }

    function spawnBreakerSparks(originEl) {
      const rect = originEl.getBoundingClientRect();
      const ox = rect.left + rect.width / 2;
      const oy = rect.top + rect.height / 2;

      for (let i = 0; i < 14; i++) {
        const spark = document.createElement('span');
        spark.className = 'breaker-spark';
        spark.style.left = `${ox}px`;
        spark.style.top = `${oy}px`;
        document.body.appendChild(spark);

        const angle = (Math.PI * 2 * i) / 14 + (Math.random() - 0.5) * 0.35;
        const dist = 42 + Math.random() * 88;
        const dx = Math.cos(angle) * dist;
        const dy = Math.sin(angle) * dist + 28;
        const deg = (angle * 180) / Math.PI + 90;

        spark.animate([
          { transform: `translate(-50%, -50%) rotate(${deg}deg) scaleY(1.2)`, opacity: 1 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${deg}deg) scaleY(0.25)`, opacity: 0 }
        ], {
          duration: 380 + Math.random() * 200,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          fill: 'forwards'
        }).onfinish = () => spark.remove();
      }
    }

    function triggerBreakerBlackout(originEl) {
      if (isBlackoutActive) return;
      isBlackoutActive = true;
      isNearScrollbar = false;
      pointerExitedToScrollbar = false;
      exitNativeCursor(true);
      clearThemeHover();
      cursorLabel.classList.remove('is-visible');

      const reduced = prefersReducedMotion();
      playBreakerSfx('trip');
      if (!reduced) {
        spawnBreakerSparks(originEl);

        // 1. CRT horizontal collapse flash (Web Animations API)
        const crtFlash = document.createElement('div');
        crtFlash.className = 'breaker-crt-flash';
        document.body.appendChild(crtFlash);
        if (crtFlash.animate) {
          crtFlash.animate([
            { opacity: 0.92, transform: 'scaleY(1) scaleX(1)' },
            { opacity: 0.95, transform: 'scaleY(0.008) scaleX(1)', offset: 0.45 },
            { opacity: 0, transform: 'scaleY(0.004) scaleX(0.05)' }
          ], { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' })
            .onfinish = () => crtFlash.remove();
        } else {
          crtFlash.remove();
        }
      }

      // 2. Interactive Flashlight Blackout Overlay + Breaker HUD
      const isTouchPointer = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
        (performance.now() - lastTouchTime < 2500);
      const flashlightPrompt = isTouchPointer ? '손가락으로 손전등을 비춰보세요' : '마우스로 손전등을 비춰보세요';
      const initRect = originEl ? originEl.getBoundingClientRect() : null;
      const initFx = isTouchPointer && initRect ? (initRect.left + initRect.width / 2) : (mouseX || window.innerWidth / 2);
      const initFy = isTouchPointer && initRect ? (initRect.top + initRect.height / 2) : (mouseY || window.innerHeight / 2);

      const overlay = document.createElement('div');
      overlay.className = 'breaker-blackout';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', '차단기 복구 안내');
      overlay.style.setProperty('--fx', `${initFx}px`);
      overlay.style.setProperty('--fy', `${initFy}px`);
      overlay.innerHTML = `
        <div class="breaker-hud">
          <div class="breaker-hud__status"><span class="breaker-hud__led"></span>ERR_OVERVOLTAGE :: BREAKER TRIPPED</div>
          <div class="breaker-hud__title">차단기가 내려갔습니다</div>
          <div class="breaker-hud__sub" id="breaker-countdown">${flashlightPrompt} · 6초 후 자동 복구</div>
          <button type="button" class="breaker-hud__btn">⚡ 차단기 올리기</button>
        </div>
      `;
      document.body.appendChild(overlay);

      if (!reduced && overlay.animate) {
        overlay.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, fill: 'forwards' });
      }

      const onMove = (ev) => {
        overlay.style.setProperty('--fx', `${ev.clientX}px`);
        overlay.style.setProperty('--fy', `${ev.clientY}px`);
      };
      const onTouchMoveFlash = (ev) => {
        const t = ev.touches && ev.touches[0];
        if (!t) return;
        overlay.style.setProperty('--fx', `${t.clientX}px`);
        overlay.style.setProperty('--fy', `${t.clientY}px`);
      };
      const onKeyDown = (ev) => {
        if (ev.key === 'Escape') restorePower();
      };
      window.addEventListener('pointerdown', onMove, { passive: true });
      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('touchmove', onTouchMoveFlash, { passive: true });
      window.addEventListener('keydown', onKeyDown);

      let remaining = 6;
      const countdownEl = overlay.querySelector('#breaker-countdown');
      const countdownInterval = setInterval(() => {
        remaining--;
        if (countdownEl && remaining > 0) {
          countdownEl.textContent = `${flashlightPrompt} · ${remaining}초 후 자동 복구`;
        }
        if (remaining <= 0) restorePower();
      }, 1000);

      let restored = false;
      function restorePower() {
        if (restored) return;
        restored = true;
        clearInterval(countdownInterval);
        window.removeEventListener('pointerdown', onMove);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('touchmove', onTouchMoveFlash);
        window.removeEventListener('keydown', onKeyDown);
        playBreakerSfx('restore');

        if (prefersReducedMotion() || !overlay.animate) {
          overlay.remove();
          isBlackoutActive = false;
          if (!firstMove) updateScrollbarProximity(mouseX, true);
          if (originEl && typeof originEl.focus === 'function') originEl.focus();
          return;
        }

        // Fluorescent / LED power-on flicker recovery
        overlay.animate([
          { opacity: 1 },
          { opacity: 0.18, offset: 0.18 },
          { opacity: 0.82, offset: 0.34 },
          { opacity: 0.06, offset: 0.56 },
          { opacity: 0.45, offset: 0.72 },
          { opacity: 0 }
        ], { duration: 480, easing: 'ease-out', fill: 'forwards' }).onfinish = () => {
          overlay.remove();
          isBlackoutActive = false;
          if (!firstMove) updateScrollbarProximity(mouseX, true);
          if (originEl && typeof originEl.focus === 'function') originEl.focus();
        };
      }

      const resetBtn = overlay.querySelector('.breaker-hud__btn');
      if (resetBtn) {
        resetBtn.addEventListener('click', restorePower, { once: true });
        resetBtn.focus();
      }
    }

    function clearThemeHover() {
      themeHoverTimers.forEach(clearTimeout);
      themeHoverTimers = [];
      isThemeWarningActive = false;
    }

    function triggerThemeHoverStage(el, msg, shakePx) {
      isThemeWarningActive = true;
      cursorLabel.textContent = msg;
      cursorLabel.classList.add('is-visible');

      if (!prefersReducedMotion() && el.animate) {
        el.animate([
          { transform: 'translateX(0)' },
          { transform: `translateX(-${shakePx}px) rotate(-8deg)` },
          { transform: `translateX(${shakePx}px) rotate(8deg)` },
          { transform: `translateX(-${shakePx - 1}px) rotate(-4deg)` },
          { transform: 'translateX(0)' }
        ], { duration: 240, easing: 'ease-out' });
      }
    }

    function startThemeHoverSequence(el) {
      clearThemeHover();
      themeHoverTimers.push(
        setTimeout(() => triggerThemeHoverStage(el, '⚡ 과전압!', 3), 1000),
        setTimeout(() => triggerThemeHoverStage(el, '🔥 쇼트 직전...', 4), 1500),
        setTimeout(() => {
          triggerThemeHoverStage(el, '💥 차단기 떨어짐!', 5);
          triggerBreakerBlackout(el);
        }, 2000)
      );
    }

    // ── Mobile Long-Press Overload Easter Egg on .theme-toggle ──
    const mobileBadge = document.createElement('div');
    mobileBadge.className = 'theme-overload-badge';
    mobileBadge.setAttribute('aria-hidden', 'true');
    document.body.appendChild(mobileBadge);

    let touchHoldTimers = [];
    let touchHoldEl = null;
    let touchHoldStart = null;
    let suppressNextThemeClick = false;
    let suppressResetTimer = null;

    function clearSuppressResetTimer() {
      if (suppressResetTimer) {
        clearTimeout(suppressResetTimer);
        suppressResetTimer = null;
      }
    }

    function vibrateSafe(pattern) {
      try {
        if (navigator && typeof navigator.vibrate === 'function') {
          navigator.vibrate(pattern);
        }
      } catch (_) {}
    }

    function positionMobileBadge(el) {
      const rect = el.getBoundingClientRect();
      const top = Math.min(window.innerHeight - 44, rect.bottom + 10);
      const right = Math.max(12, window.innerWidth - rect.right);
      mobileBadge.style.top = `${top}px`;
      mobileBadge.style.right = `${right}px`;
    }

    function clearTouchHold(resetSuppress) {
      touchHoldTimers.forEach(clearTimeout);
      touchHoldTimers = [];
      if (touchHoldEl) {
        touchHoldEl.classList.remove('is-charging');
        touchHoldEl.style.removeProperty('--overload-color');
        touchHoldEl.style.removeProperty('--overload-glow');
        touchHoldEl = null;
      }
      touchHoldStart = null;
      mobileBadge.classList.remove('is-visible');
      mobileBadge.removeAttribute('data-stage');
      if (resetSuppress) {
        clearSuppressResetTimer();
        suppressNextThemeClick = false;
      }
    }

    function triggerMobileHoldStage(el, msg, stage, shakePx, vibPattern) {
      if (!touchHoldEl || touchHoldEl !== el) return;
      suppressNextThemeClick = true;
      el.classList.add('is-charging');
      if (stage === 'warn') {
        el.style.setProperty('--overload-color', '#fbbf24');
        el.style.setProperty('--overload-glow', 'rgba(251, 191, 36, 0.5)');
        mobileBadge.setAttribute('data-stage', 'warn');
      } else if (stage === 'danger') {
        el.style.setProperty('--overload-color', '#ff4d5e');
        el.style.setProperty('--overload-glow', 'rgba(255, 77, 94, 0.6)');
        mobileBadge.setAttribute('data-stage', 'danger');
      } else {
        el.style.removeProperty('--overload-color');
        el.style.removeProperty('--overload-glow');
        mobileBadge.removeAttribute('data-stage');
      }

      positionMobileBadge(el);
      mobileBadge.textContent = msg;
      mobileBadge.classList.add('is-visible');
      if (vibPattern) vibrateSafe(vibPattern);

      if (shakePx > 0 && el.animate) {
        el.animate([
          { transform: 'translateX(0)' },
          { transform: `translateX(-${shakePx}px) rotate(-8deg)` },
          { transform: `translateX(${shakePx}px) rotate(8deg)` },
          { transform: `translateX(-${shakePx - 1}px) rotate(-4deg)` },
          { transform: 'translateX(0)' }
        ], { duration: 240, easing: 'ease-out' });
      }
    }

    document.addEventListener('touchstart', (e) => {
      if (!(e.target instanceof Element)) return;
      const el = e.target.closest('.theme-toggle');
      if (!el || isBlackoutActive) return;
      const t = e.touches && e.touches[0];
      if (!t || e.touches.length > 1) return;

      clearTouchHold(true);
      touchHoldEl = el;
      touchHoldStart = { x: t.clientX, y: t.clientY };

      const firstMsg = document.body.classList.contains('light-mode') ? '⚡ 과전압 감지...' : '🕶️ 눈뽕 주의!';
      touchHoldTimers.push(
        setTimeout(() => triggerMobileHoldStage(el, firstMsg, 'info', 0, 12), 350),
        setTimeout(() => triggerMobileHoldStage(el, '⚡ 과전압!', 'warn', 3, [18, 28, 18]), 950),
        setTimeout(() => triggerMobileHoldStage(el, '🔥 쇼트 직전...', 'danger', 4, [24, 24, 34]), 1450),
        setTimeout(() => {
          triggerMobileHoldStage(el, '💥 차단기 떨어짐!', 'danger', 5, [48, 28, 76]);
          clearTouchHold(true);
          triggerBreakerBlackout(el);
        }, 1950)
      );
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
      if (!touchHoldEl || !touchHoldStart) return;
      const t = e.touches && e.touches[0];
      if (!t || Math.hypot(t.clientX - touchHoldStart.x, t.clientY - touchHoldStart.y) > 18) {
        clearTouchHold(true);
      }
    }, { passive: true });

    document.addEventListener('touchend', () => {
      if (touchHoldEl) {
        const shouldAutoClear = suppressNextThemeClick;
        clearTouchHold(false);
        if (shouldAutoClear) {
          clearSuppressResetTimer();
          suppressResetTimer = setTimeout(() => {
            suppressResetTimer = null;
            suppressNextThemeClick = false;
          }, 450);
        }
      }
    }, { passive: true });

    document.addEventListener('touchcancel', () => {
      if (touchHoldEl) {
        clearTouchHold(true);
      }
    }, { passive: true });

    document.addEventListener('contextmenu', (e) => {
      if (e.target instanceof Element && e.target.closest('.theme-toggle')) {
        e.preventDefault();
      }
    });

    // Special click handler for theme toggle (capture phase suppresses click after mobile long-press)
    document.addEventListener('click', (e) => {
      if (!(e.target instanceof Element)) return;
      const el = e.target.closest('.theme-toggle');
      if (!el) return;
      if (suppressNextThemeClick) {
        clearSuppressResetTimer();
        suppressNextThemeClick = false;
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      clearThemeHover();
      clearTouchHold(true);
      cursorLabel.classList.remove('is-visible');
      follower.classList.remove('is-hovering');
      cursor.classList.remove('is-hovering');
    }, true);
  }

  // 4. Card Tilt Effect (Smoothed & Sync with Shine)
  function initCardTilt() {
    if (prefersReducedMotion()) return;
    // Skip on touch-primary devices (no hover tilt, avoids overwriting mobile animations)
    if (window.matchMedia && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      return;
    }

    // Only apply to Home, About, Skills
    const path = window.location.pathname;
    const page = path.split("/").pop();
    const allowed = ["", "index.html", "about.html", "skills.html"];
    if (!allowed.includes(page)) return;

    document.body.classList.add('js-tilt-enabled');

    const cards = document.querySelectorAll('.card:not(.stat-item)');
    cards.forEach(card => {
      const state = {
        targetX: 0, targetY: 0,
        currentX: 0, currentY: 0,
        isHovered: false,
        rafId: 0
      };

      function startLoop() {
        if (!state.rafId) {
          state.rafId = requestAnimationFrame(update);
        }
      }

      card.addEventListener('mousemove', (e) => {
        // Do not fight active skills boot / mobile 3D showcase transforms
        if (card.closest('.is-boot-prep, .is-mobile-3d')) return;

        const rect = card.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const centerX = rect.width / 2;
        const centerY = rect.height / 2;

        state.isHovered = true;
        card.classList.add('is-tilting');
        const factor = card.classList.contains('card--tilt-subtle') ? 80 : 10;
        state.targetY = (x - centerX) / factor;
        state.targetX = (centerY - y) / factor;
        startLoop();
      });

      card.addEventListener('mouseleave', () => {
        state.isHovered = false;
        state.targetX = 0;
        state.targetY = 0;
        startLoop();
      });

      function update() {
        state.rafId = 0;

        // If boot animation took control, yield immediately
        if (card.closest('.is-boot-prep, .is-mobile-3d')) {
          state.isHovered = false;
          state.currentX = 0;
          state.currentY = 0;
          state.targetX = 0;
          state.targetY = 0;
          card.classList.remove('is-tilting');
          card._tiltState = null;
          return;
        }

        // Smoothing (lerp)
        state.currentX += (state.targetX - state.currentX) * 0.1;
        state.currentY += (state.targetY - state.currentY) * 0.1;

        const settled = !state.isHovered &&
          Math.abs(state.currentX) < 0.015 &&
          Math.abs(state.currentY) < 0.015;

        if (settled) {
          state.currentX = 0;
          state.currentY = 0;
          card.style.transform = '';
          card.classList.remove('is-tilting');
          card._tiltState = null;
          card.style.setProperty('--shine-x', '50%');
          card.style.setProperty('--shine-y', '50%');
          return;
        }

        const rotateX = state.currentX;
        const rotateY = state.currentY;
        const scale = state.isHovered ? 1.01 : 1;

        card.style.transform = `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale3d(${scale}, ${scale}, ${scale})`;
        card._tiltState = { rx: rotateX, ry: rotateY, scale: scale, p: 1000 };

        // Sync shine with the smoothed rotation
        const shineX = 50 + (rotateY * 4);
        const shineY = 50 - (rotateX * 4);
        card.style.setProperty('--shine-x', `${shineX}%`);
        card.style.setProperty('--shine-y', `${shineY}%`);

        state.rafId = requestAnimationFrame(update);
      }
    });
  }

  // 5. Page Transitions
  function initPageTransitions() {
    if (prefersReducedMotion()) return;
    const transitionOverlay = document.createElement('div');
    transitionOverlay.className = 'transition-overlay';
    document.body.appendChild(transitionOverlay);

    // Smooth entry fade-out only when arriving from an in-site page transition
    try {
      if (sessionStorage.getItem('teddy-page-transition') === '1') {
        sessionStorage.removeItem('teddy-page-transition');
        transitionOverlay.classList.add('is-active');
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            transitionOverlay.classList.remove('is-active');
          });
        });
      }
    } catch (_) {}

    const links = document.querySelectorAll('a.stat-item, a.card, .card-overlay-link, .dashboard__view-all, .card__corner-link');
    
    links.forEach(link => {
      link.addEventListener('click', (e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (link.target === '_blank' || link.hasAttribute('download')) return;

        const href = (link.getAttribute('href') || '').trim();
        if (!href || href.startsWith('#') || /^(https?:|mailto:|tel:|javascript:)/i.test(href)) return;

        e.preventDefault();
        const card = link.closest('.card, .stat-item');
        if (card) {
          card.classList.add('is-entering');
        }
        
        const wrapper = document.querySelector('.page-wrapper');
        if (wrapper) wrapper.classList.add('is-exiting');
        transitionOverlay.classList.add('is-active');
        try { sessionStorage.setItem('teddy-page-transition', '1'); } catch (_) {}
        
        setTimeout(() => {
          window.location.href = href;
        }, 450); // Faster transition to synchronize with browser loading
      });
    });

    // Restore visual state on back/forward cache navigation
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) {
        const wrapper = document.querySelector('.page-wrapper');
        if (wrapper) wrapper.classList.remove('is-exiting');
        document.querySelectorAll('.is-entering').forEach(el => el.classList.remove('is-entering'));
        transitionOverlay.classList.remove('is-active');
      }
    });
  }

  // 6. Developer Console Easter Egg (F12 Greeting & Commands)
  function initConsoleEasterEgg() {
    if (window.__teddyConsoleGreeted) return;
    window.__teddyConsoleGreeted = true;

    const hour = new Date().getHours();
    let timeGreeting = '☀️ 오늘도 즐거운 개발 되세요!';
    if (hour >= 1 && hour < 5) {
      timeGreeting = '🌙 새벽 코딩 중이신가요? 커피 한 잔 하세요 ☕';
    } else if (hour >= 5 && hour < 9) {
      timeGreeting = '🌅 이른 아침부터 부지런하시네요! 좋은 하루 되세요.';
    } else if (hour >= 18 && hour < 22) {
      timeGreeting = '🌆 저녁 시간 방문을 환영합니다!';
    } else if (hour >= 22 || hour === 0) {
      timeGreeting = '🌙 늦은 밤에도 방문해 주셔서 감사합니다!';
    }

    const bearArt = [
      '  ʕ•ᴥ•ʔ  <T/> TeddyElectronics',
      '  ─────────────────────────────'
    ].join('\n');

    console.log(
      '%c' + bearArt + '\n' +
      '%c[BOOT]%c Embedded System Engineer Portfolio v2.6\n' +
      '%c[ OK ]%c STM32 · KiCad PCB · 3D Viewer ready\n' +
      '%c[ OK ]%c PixelBear OS loaded (PC: WASD · Double Jump · Dash!)\n' +
      '%c[TIME]%c ' + timeGreeting + '\n' +
      '%c[TIP ]%c 마우스를 창 밖으로 보내면 커서 공이 떨어져 곰돌이가 공놀이를 시작합니다.\n' +
      '%c[CMD ]%c 콘솔 명령어를 실행해 보세요 → %cteddy.help()',
      'color:#00e5a0;font-weight:700;font-size:13px;font-family:monospace;',
      'color:#3b82f6;font-weight:700;font-family:monospace;', 'color:#d0d0e0;font-family:monospace;',
      'color:#00e5a0;font-weight:700;font-family:monospace;', 'color:#d0d0e0;font-family:monospace;',
      'color:#00e5a0;font-weight:700;font-family:monospace;', 'color:#d0d0e0;font-family:monospace;',
      'color:#38bdf8;font-weight:700;font-family:monospace;', 'color:#d0d0e0;font-family:monospace;',
      'color:#f59e0b;font-weight:700;font-family:monospace;', 'color:#d0d0e0;font-family:monospace;',
      'color:#a78bfa;font-weight:700;font-family:monospace;', 'color:#d0d0e0;font-family:monospace;',
      'color:#00e5a0;font-weight:700;font-family:monospace;background:rgba(0,229,160,0.12);padding:1px 5px;border-radius:4px;'
    );

    window.teddy = {
      help() {
        console.log(
          '%c<T/> Teddy Console Commands\n' +
          '%c  teddy.whoami()%c  — 엔지니어 프로필 보기\n' +
          '%c  teddy.bear()  %c  — 메인 화면 곰돌이 점프 & 공중제비!\n' +
          '%c  teddy.goal()  %c  — 미니 축구 현재 스코어 확인\n' +
          '%c  teddy.scrollbar() %c— PCB 오실로스코프 스크롤바 ON/OFF 토글\n' +
          '%c  teddy.theme() %c  — 다크/라이트 테마 전환',
          'color:#00e5a0;font-weight:700;font-size:12px;font-family:monospace;',
          'color:#38bdf8;font-weight:700;font-family:monospace;', 'color:#d0d0e0;font-family:monospace;',
          'color:#38bdf8;font-weight:700;font-family:monospace;', 'color:#d0d0e0;font-family:monospace;',
          'color:#38bdf8;font-weight:700;font-family:monospace;', 'color:#d0d0e0;font-family:monospace;',
          'color:#38bdf8;font-weight:700;font-family:monospace;', 'color:#d0d0e0;font-family:monospace;',
          'color:#38bdf8;font-weight:700;font-family:monospace;', 'color:#d0d0e0;font-family:monospace;'
        );
      },
      whoami() {
        console.log(
          '%cTeddy Kim%c — Embedded System Engineer\n' +
          '• Focus : STM32, KiCad PCB, On-Device AI, Home IoT\n' +
          '• GitHub: https://github.com/KimTeddy',
          'color:#00e5a0;font-weight:700;font-size:12px;',
          'color:#d0d0e0;'
        );
      },
      bear() {
        const pet = window.__pixelPet;
        if (!pet) {
          console.log('%cʕ•ᴥ•ʔ 곰돌이는 메인 화면(index.html)에 있어요!', 'color:#f59e0b;font-family:monospace;');
          return;
        }
        pet.isHangingSubtitle = false;
        pet.isGrounded = false;
        pet.vy = -13;
        pet.vx = (Math.random() > 0.5 ? 1 : -1) * 4;
        pet.doubleJumpAnimTimer = 0.45;
        console.log('%cʕ•ᴥ•ʔ 곰돌이가 신나게 점프했어요! (PC에서는 WASD + 더블점프 가능)', 'color:#00e5a0;font-family:monospace;');
      },
      goal() {
        const pet = window.__pixelPet;
        if (!pet) {
          console.log('%c⚽ 미니 축구는 메인 화면에서 마우스를 창 밖으로 보내면 시작됩니다!', 'color:#f59e0b;font-family:monospace;');
          return;
        }
        if (!pet.soccerGoalEnabled) {
          console.log('%c⚽ 미니 축구 골대가 현재 비활성화되어 있습니다. (pixel-pet.js: ENABLE_SOCCER_GOAL)', 'color:#8888a0;font-family:monospace;');
          return;
        }
        console.log(`%c⚽ 현재 미니 축구 스코어: ${pet.goalScore}골 (마우스를 창 밖으로 보내 공을 차보세요!)`, 'color:#00e5a0;font-family:monospace;');
      },
      scrollbar(forceState) {
        if (!window.pcbScrollbar) {
          console.log('%c⚡ PCB 스크롤바 모듈이 로드되지 않았습니다.', 'color:#f59e0b;font-family:monospace;');
          return;
        }
        const next = typeof forceState === 'boolean'
          ? window.pcbScrollbar.setEnabled(forceState)
          : window.pcbScrollbar.toggle();
        console.log(
          `%c⚡ PCB 오실로스코프 스크롤바: ${next ? 'ON (활성화)' : 'OFF (기본 스크롤바 복원)'} (pcb-scrollbar.js: ENABLE_PCB_SCROLLBAR)`,
          `color:${next ? '#00e5a0' : '#8888a0'};font-family:monospace;`
        );
        return next;
      },
      theme() {
        const btn = document.querySelector('.theme-toggle');
        if (btn) {
          const nextMode = document.body.classList.contains('light-mode') ? 'Dark' : 'Light';
          btn.click();
          console.log(`%c🌗 테마를 ${nextMode} 모드로 전환했습니다.`, 'color:#38bdf8;font-family:monospace;');
        }
      }
    };
  }

  function init() {
    injectBackground();
    initMagneticElements();
    initTextReveals();
    initCustomCursor();
    initCardTilt();
    initPageTransitions();
    initConsoleEasterEgg();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
