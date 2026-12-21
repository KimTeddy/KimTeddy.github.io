// pcb3d.js — A.RM.I PCB 3D Showcase with Elegant Card-Reveal Intro Animation
// The model fills the fullscreen, sways gracefully, then glides to its showcase position.
(function () {
  const container = document.getElementById('pcb-3d-container');
  if (!container || typeof THREE === 'undefined') return;

  // ── Mobile detection (module-level, reused throughout) ──
  // 실제 모바일 여부 — "화질"이 아니라 아래 두 가지에만 사용합니다.
  //   1) 모델 파일 선택: 경량 GLB 3.7MB vs 원본 14MB (셀룰러 데이터/첫 로딩 시간)
  //   2) 리빌 오버레이에서 트러스·무대조명 구조물 제외 (좁은 화면에서 PCB를 가림)
  const isMobileDevice = window.innerWidth <= 768 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  // 기기 성능 정보 기반 적응형 품질 판별 (성능 API 미지원 브라우저는 고화질 기본 유지)
  // 저사양 판정 시에만 AA·그림자맵(512)·세그먼트 수·DPR을 낮추고,
  // 플래그십 스마트폰·일반 PC는 기존과 동일한 최고 화질로 렌더링합니다.
  function detectLowEndDevice() {
    const hasCores = typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency > 0;
    const hasMem = typeof navigator.deviceMemory === 'number' && navigator.deviceMemory > 0;
    const saveData = Boolean(navigator.connection && navigator.connection.saveData);
    if (saveData) return true;
    if (hasCores && navigator.hardwareConcurrency <= 2) return true;
    if (isMobileDevice && ((hasCores && navigator.hardwareConcurrency <= 4) || (hasMem && navigator.deviceMemory <= 4))) {
      return true;
    }
    return false;
  }
  const isMobile = detectLowEndDevice();

  const fallbackImg = document.getElementById('pcb-fallback-img');
  const loadingEl = document.getElementById('pcb-loading');

  let scene, camera, renderer, controls;
  let pcbModel = null;
  let animationId = null;
  let isInView = false;
  let contextLost = false;
  let revealComplete = false;
  let turntableGroup; // Group for PCB and floor to rotate together

  // ARMI PCB enhancement state (shared module)
  let armiState = null;
  let stageSpots = [];      // Stage spotlight rigs for dramatic PCB showcase
  let lightIntroStartTime = null; // Track when the light intro animation starts
  let ambientDust = null;   // Subtle floating dust motes inside the spotlight cone
  let sharedBeamAlphaMap = null;

  // "Home" state — normal viewing in the showcase section
  // Y is the vertical axis in Three.js. Rotated 45 degrees in X-Z plane, and lowered.
  const homeCameraPos = new THREE.Vector3(0.42, 0.09, 0.42);
  let homeModelY = 0.06; // Base center Y (auto-adjusted above floor after tilted Box3 measurement)
  const FLOOR_Y = -0.09;
  const RING_Y = -0.088;

  // Reveal state
  let revealRunning = false;
  let revealStartTime = 0;
  let skipBtn = null;

  // ── Intro camera flight (curved zoom-in once the reveal overlay is gone) ──
  // 구면 좌표(반경·고도·방위)를 함께 보간해서 직선이 아닌 호를 그리며 들어옵니다.
  // 위에서 내려오지 않고, 옆에서 약간 멀리 떨어진 자리에서 수평으로 돌아 들어옵니다.
  const INTRO_CAM_DURATION = 2600; // ms
  const INTRO_CAM_START_DIST = 1.8;  // 시작 거리 배율 (home 대비) — 약간 멀리
  const INTRO_CAM_START_LIFT = 0.0;  // 시작 고도 오프셋 (rad) — 0 = home과 같은 눈높이
  const INTRO_CAM_START_SWING = -1.2; // 시작 방위 오프셋 (rad, ~69°) — 음수: 왼쪽에서 돌아 들어옴
  let introCamRunning = false;
  let introCamStartTime = 0;
  const introFrom = new THREE.Spherical();
  const introTo = new THREE.Spherical();

  // Reveal scene: separate scene + camera for the fullscreen intro
  let revealScene, revealCamera, revealModel;

  // Magical effects
  let revealAura, sweepLight;

  // ── REVEAL TIMING (ms) ──
  const T_APPEAR = 0;         // Model fades in
  const T_SWAY_START = 500;   // Begin elegant sway
  const T_ALIGN = 550;        // Snap showcase to top once 0.5s fade-in is opaque
  const T_SWAY_END = 2600;    // End of elegant presentation (~2.1s)
  const T_FLY_START = 2600;   // Begin fading out
  const T_FLY_END = 3400;     // Fade complete
  const T_SETTLE = 3700;      // Fully settled

  init();

  function init() {
    // ── Main Scene (used post-reveal) ──
    scene = new THREE.Scene();

    camera = new THREE.PerspectiveCamera(
      40, Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight), 0.005, 100
    );
    camera.position.copy(homeCameraPos);

    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: !isMobile });
    } catch (err) {
      console.error('[PCB 3D] WebGL init error:', err);
      if (loadingEl) loadingEl.style.display = 'none';
      if (fallbackImg) fallbackImg.style.display = 'block';
      return;
    }
    renderer.setClearColor(0x000000, 0);
    renderer.setSize(container.clientWidth, container.clientHeight);
    let isSoftwareRenderer = false;
    try {
      const glCtx = renderer.getContext();
      const dbg = glCtx && glCtx.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const gpuName = String(glCtx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
        isSoftwareRenderer = /SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(gpuName);
      }
    } catch (_) { /* ignore */ }
    renderer.setPixelRatio((isMobile || isSoftwareRenderer) ? 1 : Math.min(window.devicePixelRatio, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(renderer.domElement);

    // ── Procedural Studio Softbox IBL (gives realistic metallic reflections on gold vias, solder pads, IC pins & USB-C shield) ──
    let studioEnvMap = createStudioEnvMap(renderer);
    if (studioEnvMap) {
      scene.environment = studioEnvMap;
    }

    // Handle GPU context loss gracefully (pause loop + show fallback, resume on restore)
    let ctxNotice = null;
    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      contextLost = true;
      if (animationId) { cancelAnimationFrame(animationId); animationId = null; }
      if (fallbackImg) fallbackImg.style.display = 'block';
      if (!ctxNotice) {
        ctxNotice = document.createElement('div');
        ctxNotice.style.cssText = 'position:absolute;bottom:12px;left:50%;transform:translateX(-50%);z-index:10;padding:6px 14px;border-radius:999px;background:rgba(10,12,20,0.85);color:#f3f7ff;font-size:12px;border:1px solid rgba(0,229,160,0.4);pointer-events:none;';
        ctxNotice.textContent = '3D 그래픽 복구 중…';
        container.appendChild(ctxNotice);
      }
    }, false);
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      contextLost = false;
      if (studioEnvMap) {
        const oldRt = studioEnvMap.userData && studioEnvMap.userData._pmremRT;
        if (oldRt) oldRt.dispose();
        else studioEnvMap.dispose();
      }
      studioEnvMap = createStudioEnvMap(renderer);
      scene.environment = studioEnvMap || null;
      if (fallbackImg) fallbackImg.style.display = 'none';
      if (ctxNotice) { ctxNotice.remove(); ctxNotice = null; }
      if (isInView && revealComplete && !animationId) animate();
    }, false);

    // Controls (disabled during reveal)
    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.enableZoom = true;
    controls.enablePan = true; // 우클릭 시점 이동 허용
    controls.autoRotate = false; // 트러스가 같이 도는 것을 막기 위해 카메라 자동 회전 비활성화
    controls.autoRotateSpeed = 1.5;
    controls.maxPolarAngle = Math.PI * 0.54;
    controls.minPolarAngle = Math.PI * 0.12;
    controls.minDistance = 0.06;
    controls.maxDistance = 5.0; // Allowed to zoom out to see the whole stage

    // ── Mobile / Touch Scroll-First Protection ──
    // 터치 기기 기본값은 세로 스크롤 우선(touch-action: pan-y)으로 두어 스크롤 갇힘을 방지하고,
    // 전용 '3D 회전' 토글을 켰을 때만 1손가락 회전·2손가락 이동·핀치 줌을 활성화합니다.
    const isTouchPrimary =
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
      (isMobileDevice && ('ontouchstart' in window || navigator.maxTouchPoints > 0));
    let touchInteractEnabled = !isTouchPrimary;
    let setTouchInteract = () => {};

    if (isTouchPrimary) {
      renderer.domElement.style.touchAction = 'pan-y';

      const showcaseEl = container.closest('.pcb-showcase') || container.parentElement;
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'pcb-touch-toggle';
      toggleBtn.setAttribute('aria-pressed', 'false');
      toggleBtn.setAttribute('aria-label', '3D PCB 회전 조작 켜기');
      toggleBtn.innerHTML =
        '<svg class="pcb-touch-toggle__ring" viewBox="0 0 100 100" aria-hidden="true">' +
          '<defs><path id="pcbOrbitTextPath" d="M 50,50 m -35,0 a 35,35 0 1,1 70,0 a 35,35 0 1,1 -70,0"/></defs>' +
          '<text class="pcb-touch-toggle__ring-text" textLength="208" lengthAdjust="spacing">' +
            '<textPath href="#pcbOrbitTextPath" startOffset="0%">3D 회전 · 3D 회전 · </textPath>' +
          '</text>' +
        '</svg>' +
        '<span class="pcb-touch-toggle__core" aria-hidden="true">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M21 12a9 9 0 1 1-2.64-6.36"/>' +
            '<polyline points="21 3 21 8.5 15.5 8.5"/>' +
            '<circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/>' +
          '</svg>' +
        '</span>';

      const nudgeEl = document.createElement('span');
      nudgeEl.className = 'pcb-touch-nudge';
      nudgeEl.setAttribute('aria-hidden', 'true');
      nudgeEl.textContent = '눌러서 3D 회전 켜기';

      if (container) {
        container.appendChild(toggleBtn);
        container.appendChild(nudgeEl);
      }

      let nudgeTimer = null;
      const triggerNudge = () => {
        if (touchInteractEnabled) return;
        toggleBtn.classList.remove('is-nudging');
        void toggleBtn.offsetWidth;
        toggleBtn.classList.add('is-nudging');
        nudgeEl.classList.add('visible');
        if (nudgeTimer) clearTimeout(nudgeTimer);
        nudgeTimer = setTimeout(() => {
          toggleBtn.classList.remove('is-nudging');
          nudgeEl.classList.remove('visible');
        }, 1800);
      };

      const controlHintRef = document.getElementById('pcb-control-hint');

      setTouchInteract = (enabled) => {
        touchInteractEnabled = Boolean(enabled);
        renderer.domElement.style.touchAction = touchInteractEnabled ? 'none' : 'pan-y';
        container.classList.toggle('is-touch-interactive', touchInteractEnabled);
        toggleBtn.classList.toggle('is-active', touchInteractEnabled);
        toggleBtn.setAttribute('aria-pressed', String(touchInteractEnabled));
        toggleBtn.setAttribute('aria-label', touchInteractEnabled ? '3D PCB 회전 조작 끄고 스크롤 모드로 전환' : '3D PCB 회전 조작 켜기');
        const ringPathEl = toggleBtn.querySelector('textPath');
        if (ringPathEl) {
          ringPathEl.textContent = touchInteractEnabled ? '회전 중 · 끄기 · 회전 중 · ' : '3D 회전 · 3D 회전 · ';
        }
        if (touchInteractEnabled) {
          if (introCamRunning) endIntroFlight();
          nudgeEl.classList.remove('visible');
          toggleBtn.classList.remove('is-nudging');
        }
        if (controlHintRef) {
          controlHintRef.style.opacity = touchInteractEnabled ? '1' : '0';
          controlHintRef.style.transform = touchInteractEnabled ? 'translateY(0)' : 'translateY(8px)';
        }
      };

      toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setTouchInteract(!touchInteractEnabled);
      });

      // Capture-phase touch gate:
      // - 1-finger touch while 3D rotate is OFF: blocked from OrbitControls so native vertical scroll runs freely.
      // - 2-finger touch (pinch zoom + pan): ALWAYS enabled even when 3D rotate button is OFF!
      // - Mouse drag: always passes through to OrbitControls untouched.
      const activeTouches = new Map();
      let twoFingerPrevDist = 0;
      let twoFingerPrevMidX = 0;
      let twoFingerPrevMidY = 0;
      let tapStart = null;
      const _panRight = new THREE.Vector3();
      const _panUp = new THREE.Vector3();
      const _panOffset = new THREE.Vector3();
      const _zoomOffset = new THREE.Vector3();

      // Prevent iOS Safari browser pinch-zoom when 2 fingers touch the 3D canvas
      const preventTwoFingerNative = (e) => {
        if (e.touches && e.touches.length >= 2) {
          e.preventDefault();
        }
      };
      renderer.domElement.addEventListener('touchstart', preventTwoFingerNative, { passive: false });
      renderer.domElement.addEventListener('touchmove', preventTwoFingerNative, { passive: false });

      renderer.domElement.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'touch' || touchInteractEnabled) return;
        e.stopImmediatePropagation();
        activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activeTouches.size === 1) {
          tapStart = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
        } else if (activeTouches.size === 2) {
          tapStart = null;
          if (introCamRunning) endIntroFlight();
          const pts = Array.from(activeTouches.values());
          twoFingerPrevDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
          twoFingerPrevMidX = (pts[0].x + pts[1].x) * 0.5;
          twoFingerPrevMidY = (pts[0].y + pts[1].y) * 0.5;
        }
      }, { capture: true });

      renderer.domElement.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'touch' || touchInteractEnabled) return;
        e.stopImmediatePropagation();
        if (!activeTouches.has(e.pointerId)) return;
        activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (activeTouches.size === 2) {
          const pts = Array.from(activeTouches.values());
          const curDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
          const curMidX = (pts[0].x + pts[1].x) * 0.5;
          const curMidY = (pts[0].y + pts[1].y) * 0.5;

          // Pinch-to-zoom (same distance clamping as OrbitControls)
          _zoomOffset.copy(camera.position).sub(controls.target);
          const distScale = twoFingerPrevDist / curDist;
          const nextDist = THREE.MathUtils.clamp(_zoomOffset.length() * distScale, controls.minDistance, controls.maxDistance);
          _zoomOffset.setLength(nextDist);
          camera.position.copy(controls.target).add(_zoomOffset);

          // 2-finger screen-space pan
          const dx = curMidX - twoFingerPrevMidX;
          const dy = curMidY - twoFingerPrevMidY;
          const viewH = Math.max(1, container.clientHeight);
          const targetHalfH = nextDist * Math.tan((camera.fov * 0.5) * Math.PI / 180);
          const panX = (2 * dx * targetHalfH) / viewH;
          const panY = (2 * dy * targetHalfH) / viewH;
          _panRight.setFromMatrixColumn(camera.matrix, 0).multiplyScalar(-panX);
          _panUp.setFromMatrixColumn(camera.matrix, 1).multiplyScalar(panY);
          _panOffset.copy(_panRight).add(_panUp);
          camera.position.add(_panOffset);
          controls.target.add(_panOffset);

          twoFingerPrevDist = curDist;
          twoFingerPrevMidX = curMidX;
          twoFingerPrevMidY = curMidY;
          return;
        }

        if (tapStart && tapStart.id === e.pointerId) {
          if (Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) > 8) {
            tapStart.moved = true;
          }
        }
      }, { capture: true });

      renderer.domElement.addEventListener('pointerup', (e) => {
        if (e.pointerType !== 'touch' || touchInteractEnabled) return;
        e.stopImmediatePropagation();
        activeTouches.delete(e.pointerId);
        if (activeTouches.size === 0 && tapStart && tapStart.id === e.pointerId && !tapStart.moved && (performance.now() - tapStart.t) < 350) {
          triggerNudge();
        }
        tapStart = null;
      }, { capture: true });

      renderer.domElement.addEventListener('pointercancel', (e) => {
        if (e.pointerType !== 'touch' || touchInteractEnabled) return;
        e.stopImmediatePropagation();
        activeTouches.delete(e.pointerId);
        tapStart = null;
      }, { capture: true });

      // Auto-exit 3D mode when tapping outside the PCB showcase
      document.addEventListener('pointerdown', (e) => {
        if (!touchInteractEnabled || !showcaseEl) return;
        if (!showcaseEl.contains(e.target)) {
          setTouchInteract(false);
        }
      }, { passive: true });
    }

    renderer.domElement.addEventListener('wheel', (e) => {
      if (!e.shiftKey) {
        e.stopImmediatePropagation();
        return;
      }
      // On Windows Chrome/Edge, Shift+Wheel converts deltaY into deltaX (deltaY === 0),
      // which Three.js r128 OrbitControls ignores. Remap deltaX → deltaY so Shift+Scroll zooms reliably.
      if (e.deltaY === 0 && e.deltaX !== 0) {
        e.preventDefault();
        e.stopImmediatePropagation();
        renderer.domElement.dispatchEvent(new WheelEvent('wheel', {
          deltaY: e.deltaX,
          deltaX: 0,
          deltaMode: e.deltaMode,
          shiftKey: true,
          cancelable: true,
          bubbles: false
        }));
      }
    }, { capture: true, passive: false });

    // ── Lighting for main scene ──
    addLighting(scene, true, isMobile); // Added `true` to register stage spots for animation

    // ── Floor + precision turntable ring + soft contact shadow ──
    turntableGroup = new THREE.Group();
    scene.add(turntableGroup);

    const floorSegments = isMobile ? 32 : 56;
    const floorTex = createTurntableFloorTexture();
    const floorGeo = new THREE.CircleGeometry(0.85, floorSegments);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0b0c14,
      map: floorTex,
      metalness: 0.55,
      roughness: 0.48,
      envMapIntensity: 0.3,
      transparent: true,
      opacity: 0.92,
      dithering: true
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = FLOOR_Y;
    floor.receiveShadow = true;
    turntableGroup.add(floor);

    // Soft radial contact shadow directly beneath the levitating PCB
    const contactShadowTex = createContactShadowTexture();
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.38, 0.38),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.65,
        depthWrite: false
      })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = FLOOR_Y + 0.001;
    turntableGroup.add(contactShadow);

    // Primary crisp accent ring + outer subtle glow halo ring
    const ringGeo = new THREE.RingGeometry(0.185, 0.197, floorSegments);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00e5a0, transparent: true, opacity: 0.48,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = RING_Y;
    turntableGroup.add(ring);

    const outerRingGeo = new THREE.RingGeometry(0.205, 0.232, floorSegments);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6, transparent: true, opacity: 0.14,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = RING_Y - 0.0005;
    turntableGroup.add(outerRing);

    // Subtle floating dust motes in the stage spotlight cone
    ambientDust = createAmbientDust(isMobile ? 18 : 36);
    scene.add(ambientDust);

    // ── Reveal Scene (separate, for fullscreen intro) ──
    // Note: revealRenderer owns its own WebGL context, so its PMREM environment
    // map must be created on revealRenderer inside startReveal() rather than
    // sharing studioEnvMap across contexts.
    revealScene = new THREE.Scene();
    revealCamera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, 0.01, 100);
    // Mobile: lightweight reveal lighting (PCB model only, no truss/stage lights)
    // PC: full lighting with truss and stage structures
    // 화질(isMobile)이 아니라 기기(isMobileDevice) 기준 — 좁은 화면에서 트러스·무대조명이
    // 오버레이를 가려서, 모바일에서는 PCB만 보이도록 구조물을 뺍니다.
    if (isMobileDevice) {
      addRevealLightingMobile(revealScene);
    } else {
      addLighting(revealScene);
    }

    // Resize (only post-reveal)
    window.addEventListener('resize', onResize);

    let hasStartedLoading = false;

    // IntersectionObserver (load only when visible, then play post-reveal)
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        isInView = entry.isIntersecting;
        if (isInView) {
          if (!hasStartedLoading) {
            hasStartedLoading = true;
            loadModel();
          } else if (!animationId && revealComplete) {
            animate();
          }
        } else if (isTouchPrimary && touchInteractEnabled) {
          setTouchInteract(false);
        }
      });
    }, { threshold: 0.1 });
    observer.observe(container);

    // Control hint — 터치 기기에서는 3D 회전 모드가 켜졌을 때만 제스처 안내를 표시
    const controlHint = document.getElementById('pcb-control-hint');
    if (controlHint) {
      if (isTouchPrimary) {
        controlHint.classList.add('pcb-showcase__hint--touch');
        controlHint.innerHTML =
          'Rotate: <span class="key">1-Finger</span><span class="sep">|</span>' +
          'Pan: <span class="key">2-Fingers</span><span class="sep">|</span>' +
          'Zoom: <span class="key">Pinch</span>';
        controlHint.style.opacity = '0';
      } else {
        const showHint = () => {
          controlHint.style.opacity = '1';
          controlHint.style.transform = 'translateY(0)';
        };
        const hideHint = () => {
          controlHint.style.opacity = '0.5';
        };

        container.addEventListener('mouseenter', showHint);
        container.addEventListener('mouseleave', hideHint);
      }
    }
  }

  // ── Mobile-only: Lightweight reveal lighting (no truss, no stage lights) ──
  function addRevealLightingMobile(targetScene) {
    // Simple ambient
    targetScene.add(new THREE.AmbientLight(0x0a0b1a, 0.6));

    // Fill from below (slightly stronger for mobile to compensate missing stage lights)
    const fillBelow = new THREE.DirectionalLight(0x1a2a4a, 0.5);
    fillBelow.position.set(0, -2, 1);
    targetScene.add(fillBelow);

    // Key Light — same position as PC but no shadow (mobile reveal doesn't need it)
    const keySpot = new THREE.SpotLight(0xffffff, 9.0, 5, 0.6, 0.5, 1);
    keySpot.position.set(0.25, 0.5, 0.75);
    keySpot.target.position.set(0, 0, 0);
    keySpot.castShadow = false; // No shadows in mobile reveal
    targetScene.add(keySpot);
    targetScene.add(keySpot.target);

    // Rim light from behind for depth (replaces missing stage beams visually)
    const rimLight = new THREE.DirectionalLight(0x00e5a0, 0.4);
    rimLight.position.set(-0.3, 0.3, -0.5);
    targetScene.add(rimLight);
  }

  function addLighting(targetScene, isMainScene, isMobileScene) {
    // ── Dramatic Dark Stage Ambient ──
    targetScene.add(new THREE.AmbientLight(0x0a0b1a, 0.4)); // Darker blue ambient

    // ── Subtle fill from below ──
    const fillBelow = new THREE.DirectionalLight(0x1a2a4a, 0.3);
    fillBelow.position.set(0, -2, 1);
    targetScene.add(fillBelow);

    // ── Key Light (Diagonal from Left of Camera, ~30 degrees) ──
    const keySpot = new THREE.SpotLight(0xfffaf2, 6.5, 5, 0.56, 0.55, 1);
    keySpot.position.set(0.28, 0.52, 0.72); // ~30 degrees left of camera
    keySpot.target.position.set(0, 0.05, 0);
    keySpot.castShadow = true;
    const shadowRes = isMobileScene ? 512 : 1024;
    keySpot.shadow.mapSize.set(shadowRes, shadowRes);
    keySpot.shadow.camera.near = 0.2;
    keySpot.shadow.camera.far = 2.4;
    keySpot.shadow.bias = -0.0005;
    keySpot.shadow.normalBias = 0.01;
    targetScene.add(keySpot);
    targetScene.add(keySpot.target);

    // ── Studio 3-Point Rim & Warm Fill (carves crisp metallic edges & IC silhouettes) ──
    const emeraldRim = new THREE.DirectionalLight(0x38f2b8, 0.55);
    emeraldRim.position.set(-0.55, 0.38, -0.65);
    targetScene.add(emeraldRim);

    const warmSideFill = new THREE.DirectionalLight(0xffe6cc, 0.4);
    warmSideFill.position.set(0.65, 0.30, -0.25);
    targetScene.add(warmSideFill);

    // ── Build Square Metal Truss Structure ──
    const trussSize = 0.30; // Smaller truss at the top
    const trussY = 0.28; // Lowered slightly more
    const trussSegments = isMobileScene ? 4 : 8;
    const trussGeo = new THREE.CylinderGeometry(0.007, 0.007, trussSize + 0.02, trussSegments);
    const trussMat = new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.9, roughness: 0.4 });

    // Front, Back, Right, Left truss bars (Top and Bottom rails)
    const bars = [
      { x: 0, y: trussY + 0.02, z: trussSize / 2, rot: Math.PI / 2 },
      { x: 0, y: trussY + 0.02, z: -trussSize / 2, rot: Math.PI / 2 },
      { x: trussSize / 2, y: trussY + 0.02, z: 0, rot: 0 },
      { x: -trussSize / 2, y: trussY + 0.02, z: 0, rot: 0 },
      // Bottom rails
      { x: 0, y: trussY - 0.02, z: trussSize / 2, rot: Math.PI / 2 },
      { x: 0, y: trussY - 0.02, z: -trussSize / 2, rot: Math.PI / 2 },
      { x: trussSize / 2, y: trussY - 0.02, z: 0, rot: 0 },
      { x: -trussSize / 2, y: trussY - 0.02, z: 0, rot: 0 },
      // Diagonal crossbars to support center light
      { x: 0, y: trussY, z: 0, rot: Math.PI / 4, len: trussSize * 1.414 },
      { x: 0, y: trussY, z: 0, rot: -Math.PI / 4, len: trussSize * 1.414 }
    ];
    for (const b of bars) {
      const mesh = new THREE.Mesh(trussGeo, trussMat);
      if (b.len) mesh.scale.y = b.len / (trussSize + 0.02);
      mesh.position.set(b.x, b.y, b.z);
      mesh.rotation.x = Math.PI / 2; // lie along Z
      if (b.rot) mesh.rotation.z = b.rot; // rotate to align along X
      targetScene.add(mesh);
    }

    // ── Stage Lights ──
    const numPerSide = 6;
    const half = trussSize / 2;
    const step = trussSize / (numPerSide - 1);
    const spotConfigs = [];

    // Generate positions along the perimeter of the square
    for (let i = 0; i < numPerSide; i++) {
      const pos = -half + i * step;
      spotConfigs.push({ x: pos, z: half });
      spotConfigs.push({ x: pos, z: -half });
      if (i > 0 && i < numPerSide - 1) {
        spotConfigs.push({ x: -half, z: pos });
        spotConfigs.push({ x: half, z: pos });
      }
    }

    if (isMainScene) stageSpots = []; // Clear array

    // 3 Colors: Cool White, White, Warm White
    const colors = [0xe0f0ff, 0xffffff, 0xfff4e0];

    // Share geometries & base materials across all 20 perimeter fixtures (cuts GPU allocations ~20x)
    const bracketMat = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.8, roughness: 0.25, envMapIntensity: 0.55 });
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.8, roughness: 0.32, envMapIntensity: 0.55 });
    const bTopGeo = new THREE.BoxGeometry(0.032, 0.002, 0.016);
    const bArmGeo = new THREE.BoxGeometry(0.003, 0.035, 0.012);
    const pinGeo = new THREE.CylinderGeometry(0.003, 0.003, 0.034, 8);
    pinGeo.rotateZ(Math.PI / 2);
    const bodySegments = isMobileScene ? 8 : 12;
    const bodyGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.04, bodySegments);
    bodyGeo.rotateX(Math.PI / 2);
    const bezelGeo = new THREE.TorusGeometry(0.012, 0.0015, isMobileScene ? 4 : 6, bodySegments);
    const lensGeo = new THREE.CircleGeometry(0.01, bodySegments);
    const lensMats = colors.map((c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
    const beamDist = 3.8;
    const beamWide = 0.145;
    const beamGeo = new THREE.CylinderGeometry(0.011, beamWide, beamDist, isMobileScene ? 10 : 16, 1, true);
    beamGeo.rotateX(Math.PI / 2);
    beamGeo.translate(0, 0, -beamDist / 2 - 0.0205);
    const beamAlpha = getBeamAlphaMap();

    for (let i = 0; i < spotConfigs.length; i++) {
      const cfg = spotConfigs[i];
      const isCorner = Math.abs(cfg.x) > half - 0.01 && Math.abs(cfg.z) > half - 0.01;
      const colorIdx = i % 3;
      const color = colors[colorIdx];

      // Fixture Group
      const fixtureGroup = new THREE.Group();
      fixtureGroup.position.set(cfg.x, trussY - 0.02, cfg.z);

      const panGroup = new THREE.Group();
      fixtureGroup.add(panGroup);

      const bTop = new THREE.Mesh(bTopGeo, bracketMat);
      bTop.position.y = 0.0;
      panGroup.add(bTop);

      const bArmL = new THREE.Mesh(bArmGeo, bracketMat);
      bArmL.position.set(-0.0145, -0.0165, 0);
      panGroup.add(bArmL);
      const bArmR = new THREE.Mesh(bArmGeo, bracketMat);
      bArmR.position.set(0.0145, -0.0165, 0);
      panGroup.add(bArmR);

      const headGroup = new THREE.Group();
      headGroup.position.y = -0.03;
      panGroup.add(headGroup);

      headGroup.add(new THREE.Mesh(pinGeo, bracketMat));
      headGroup.add(new THREE.Mesh(bodyGeo, bodyMat));

      const bezel = new THREE.Mesh(bezelGeo, bodyMat);
      bezel.position.z = -0.02;
      headGroup.add(bezel);

      const lens = new THREE.Mesh(lensGeo, lensMats[colorIdx]);
      lens.position.z = -0.0205;
      headGroup.add(lens);

      // Crisp volumetric stage beam on ALL fixtures (proper luminance alphaMap keeps beams distinct without haze)
      const baseBeamOpacity = isCorner ? 0.095 : 0.068;
      const beamMat = new THREE.MeshBasicMaterial({
        color: color,
        alphaMap: beamAlpha,
        transparent: true,
        opacity: baseBeamOpacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      headGroup.add(new THREE.Mesh(beamGeo, beamMat));

      targetScene.add(fixtureGroup);

      const target = new THREE.Object3D();
      const tx = -10.0 * cfg.x;
      const tz = -10.0 * cfg.z;
      target.position.set(tx, -3.6, tz);
      targetScene.add(target);

      headGroup.lookAt(target.position);

      if (isMainScene) {
        stageSpots.push({
          target: target,
          panGroup: panGroup,
          head: headGroup,
          beamMat: beamMat,
          baseOpacity: baseBeamOpacity,
          baseX: tx,
          baseZ: tz,
          srcX: cfg.x,
          srcZ: cfg.z
        });
      }
    }

    // ── Center Spotlight Shooting Straight Down ──
    const centerGroup = new THREE.Group();
    // Center at the exact intersection of the crossbars
    centerGroup.position.set(0, trussY, 0);

    const cPanGroup = new THREE.Group();
    centerGroup.add(cPanGroup);

    // U-Bracket
    const cBracketMat = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.8, roughness: 0.2 });

    // Top plate attaching to TOP of truss crossbars
    const cbTopGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.004, 16);
    const cbTop = new THREE.Mesh(cbTopGeo, cBracketMat);
    cbTop.position.y = 0.009; // Rest on top of crossbars (radius 0.007 + half thickness 0.002)
    cPanGroup.add(cbTop);

    // Arms (reaching UPWARDS)
    const cbArmGeo = new THREE.BoxGeometry(0.003, 0.045, 0.012);
    const cbArmL = new THREE.Mesh(cbArmGeo, cBracketMat);
    cbArmL.position.set(-0.0145, 0.0335, 0);
    cPanGroup.add(cbArmL);
    const cbArmR = new THREE.Mesh(cbArmGeo, cBracketMat);
    cbArmR.position.set(0.0145, 0.0335, 0);
    cPanGroup.add(cbArmR);

    const headGroup = new THREE.Group();
    headGroup.position.y = 0.054; // Upper pivot point clears the arms
    cPanGroup.add(headGroup);

    // Pivot pins
    const cPinGeo = new THREE.CylinderGeometry(0.003, 0.003, 0.034, 8);
    cPinGeo.rotateZ(Math.PI / 2);
    const cPin = new THREE.Mesh(cPinGeo, cBracketMat);
    headGroup.add(cPin);

    const cBodyMat = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.8, roughness: 0.3 });

    const cBodySegments = isMobileScene ? 8 : 16;
    const cBodyGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.04, cBodySegments);
    cBodyGeo.rotateX(Math.PI / 2);
    const cBody = new THREE.Mesh(cBodyGeo, cBodyMat);
    headGroup.add(cBody);

    const cBezelGeo = new THREE.TorusGeometry(0.012, 0.0015, isMobileScene ? 4 : 8, isMobileScene ? 8 : 16);
    const cBezel = new THREE.Mesh(cBezelGeo, cBodyMat);
    cBezel.position.z = -0.02;
    headGroup.add(cBezel);

    const cLensGeo = new THREE.CircleGeometry(0.01, isMobileScene ? 8 : 16);
    const cLensMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const cLens = new THREE.Mesh(cLensGeo, cLensMat);
    cLens.position.z = -0.0205;
    headGroup.add(cLens);

    // Center beam (volumetric light straight down onto the PCB)
    const cDist = 3.8;
    const cWide = 0.145;
    const cBeamGeo = new THREE.CylinderGeometry(0.011, cWide, cDist, isMobileScene ? 12 : 20, 1, true);
    cBeamGeo.rotateX(Math.PI / 2);
    cBeamGeo.translate(0, 0, -cDist / 2 - 0.0205);
    const cBeamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      alphaMap: getBeamAlphaMap(),
      transparent: true,
      opacity: 0.065,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const cBeam = new THREE.Mesh(cBeamGeo, cBeamMat);
    headGroup.add(cBeam); // added to headGroup so it rotates with head

    targetScene.add(centerGroup);

    const cTarget = new THREE.Object3D();
    cTarget.position.set(0, -3.6, 0); // straight down to PCB
    targetScene.add(cTarget);
    headGroup.lookAt(cTarget.position); // Only head looks down, bracket stays fixed

    // Real center SpotLight removed to enhance diagonal shadows

    if (isMainScene) {
      stageSpots.push({
        target: cTarget,
        panGroup: cPanGroup,
        head: headGroup,
        beamMat: cBeamMat,
        baseOpacity: 0.04,
        baseX: 0,
        baseZ: 0,
        srcX: 0,
        srcZ: 0
      });

      // Sort lights counter-clockwise
      stageSpots.sort((a, b) => {
        if (a.srcX === 0 && a.srcZ === 0) return 1; // Center light goes last
        if (b.srcX === 0 && b.srcZ === 0) return -1;
        const angleA = Math.atan2(a.srcZ, a.srcX);
        const angleB = Math.atan2(b.srcZ, b.srcX);
        return angleA - angleB;
      });
    }
  }

  function loadModel() {
    const loader = new THREE.GLTFLoader();

    // Always attach DRACOLoader so both desktop and mobile Draco-compressed GLBs decode smoothly
    if (typeof THREE.DRACOLoader !== 'undefined') {
      const dracoLoader = new THREE.DRACOLoader();
      dracoLoader.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
      loader.setDRACOLoader(dracoLoader);
    }

    // Mobile: use lightweight mobile GLB, PC: use full-quality GLB
    // (렌더링 품질은 PC와 동일하고, 데이터 절약을 위해 모델 파일만 경량으로 씁니다)
    const defaultModel = isMobileDevice ? 'assets/models/armi-pcb-mobile.glb' : 'assets/models/armi-pcb.glb';
    const modelSrc = container.getAttribute('data-model-src') || defaultModel;

    // Progress callback
    function onProgress(progress) {
      if (loadingEl && progress.total > 0) {
        const pct = Math.round((progress.loaded / progress.total) * 100);
        loadingEl.textContent = `PCB 모델 로딩 중... ${pct}%`;
      }
    }

    // Error callback (with fallback for mobile)
    function onError(error) {
      console.error('GLB load error:', error);
      if (loadingEl) loadingEl.style.display = 'none';
      if (fallbackImg) fallbackImg.style.display = 'block';
      renderer.domElement.style.display = 'none';
    }

    // Try loading the model. If mobile GLB fails (e.g., not yet generated), fall back to original.
    function doLoad(src) {
      loader.load(src, onSuccess, onProgress, (error) => {
        if (isMobileDevice && src.includes('-mobile.glb')) {
          console.warn('[PCB3D] Mobile GLB not found, falling back to full-quality GLB');
          const fallbackSrc = src.replace('-mobile.glb', '.glb');
          doLoad(fallbackSrc);
        } else {
          onError(error);
        }
      });
    }

    function onSuccess(gltf) {
      const originalScene = gltf.scene;
      pcbModel = new THREE.Group(); // wrapper to rotate around center

      const box = new THREE.Box3().setFromObject(originalScene);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const scale = 0.25 / maxDim; // PCB 본래 크기 유지
      originalScene.scale.setScalar(scale);

      const scaledCenter = center.multiplyScalar(scale);
      originalScene.position.sub(scaledCenter);

      pcbModel.add(originalScene);

      // Tilt like a smartphone on a display stand (60 degrees back)
      pcbModel.rotation.x = Math.PI / 3;
      pcbModel.position.y = 0;
      pcbModel.updateMatrixWorld(true);
      const tiltedBox = new THREE.Box3().setFromObject(pcbModel);
      // Guarantee the lowest corner of the tilted PCB always floats clear above the floor & glow ring
      const minCenterY = (RING_Y + 0.03) - tiltedBox.min.y;
      homeModelY = Math.max(homeModelY, minCenterY);
      pcbModel.position.y = homeModelY;
      controls.target.set(0, homeModelY, 0);

      // Apply ARMI PCB material enhancements, LED detection, and via splitting
      if (typeof ArmiPcbEnhance !== 'undefined') {
        armiState = ArmiPcbEnhance.process(pcbModel);
      }

      // Boost anisotropic filtering so angled silkscreen text & traces stay razor-sharp on close-up
      const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
      if (maxAniso > 1) {
        pcbModel.traverse((c) => {
          if (!c.isMesh || !c.material) return;
          const mats = Array.isArray(c.material) ? c.material : [c.material];
          mats.forEach((m) => {
            if (m && m.map) { m.map.anisotropy = maxAniso; m.map.needsUpdate = true; }
          });
        });
      }

      if (pcbModel) {
        turntableGroup.add(pcbModel);
      }



      // Precompile shaders for the main scene (after via split adds new materials)
      renderer.compile(scene, camera);

      if (loadingEl) loadingEl.style.display = 'none';

      // Check reduced motion OR armi project page (skip reveal on project detail page)
      const isArmiPage = /projects\/armi\.html/i.test(window.location.pathname);
      if (isArmiPage || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        renderer.domElement.style.opacity = '1';
        revealComplete = true;
        controls.enabled = true;
        if (isInView) animate();
      } else {
        startReveal();
      }
    } // end onSuccess

    // Start loading
    doLoad(modelSrc);
  }
  // ─────────────────────────────────────────────
  //  REVEAL ANIMATION — Fullscreen, Elegant Sway
  // ─────────────────────────────────────────────

  function getShowcaseTargetScrollY() {
    const showcaseEl = container.closest('.pcb-showcase') || container;
    if (!showcaseEl) return null;
    // Walk offsetParent chain so CSS transforms (e.g. [data-animate="fade-up"] translateY(30px))
    // never skew the resting top coordinate of the showcase section.
    let top = 0;
    let node = showcaseEl;
    while (node) {
      top += node.offsetTop;
      node = node.offsetParent;
      if (node) top += node.clientTop || 0;
    }
    const navEl = document.querySelector('.nav');
    const navHeight = navEl ? navEl.getBoundingClientRect().height : 0;
    return Math.max(0, Math.round(top - navHeight));
  }

  function alignShowcaseToTop() {
    const showcaseEl = container.closest('.pcb-showcase') || container;
    if (!showcaseEl) return;
    // Reveal the section immediately so it never stays hidden behind the fading overlay
    if (showcaseEl.hasAttribute('data-animate')) {
      showcaseEl.classList.add('is-visible');
    }
    const rawTargetY = getShowcaseTargetScrollY();
    if (rawTargetY === null) return;
    const maxScrollY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const targetY = Math.min(rawTargetY, maxScrollY);
    if (Math.abs(window.scrollY - targetY) <= 1) return;

    const rootStyle = document.documentElement.style;
    const prevBehavior = rootStyle.scrollBehavior;
    rootStyle.scrollBehavior = 'auto';
    try {
      window.scrollTo({ top: targetY, left: 0, behavior: 'instant' });
    } catch (_) {
      window.scrollTo(0, targetY);
    }
    rootStyle.scrollBehavior = prevBehavior;
  }

  function startReveal() {
    revealRunning = true;
    controls.enabled = false;
    controls.autoRotate = false;

    // Lock page scrolling while compensating scrollbar width so layout/offsetTop never shifts
    const scrollbarW = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
    const prevBodyPaddingRight = document.body.style.paddingRight;
    if (scrollbarW > 0) {
      document.body.style.paddingRight = `${scrollbarW}px`;
    }
    document.body.classList.add('pcb-reveal-active');

    // Clone the model into the reveal scene
    revealModel = pcbModel.clone();
    // Scale up for fullscreen visibility
    revealModel.scale.copy(pcbModel.scale);
    revealModel.position.set(0, 0, 0);
    // Set rotation order to YXZ so Y-axis rotation spins it horizontally like a card
    revealModel.rotation.order = 'YXZ';
    revealScene.add(revealModel);

    // Position reveal camera for standing card-like PCB
    const aspect = window.innerWidth / window.innerHeight;
    revealCamera.aspect = aspect;
    revealCamera.fov = 32;
    revealCamera.updateProjectionMatrix();

    // Adjust camera distance for mobile (portrait) so the PCB is not cut off
    // Base distance is 0.45. If aspect < 1.2, move camera further back proportionally.
    let zDist = 0.45;
    if (aspect < 1.2) {
      zDist = 0.45 * (1.2 / aspect);
    }
    revealCamera.position.set(0, 0, zDist);
    revealCamera.lookAt(0, 0, 0);

    // Create a separate fullscreen canvas for the reveal
    const revealCanvas = document.createElement('canvas');
    revealCanvas.id = 'pcb-reveal-canvas';
    revealCanvas.style.cssText = `
      position: fixed; top: 0; left: 0;
      width: 100vw; height: 100vh;
      z-index: 990;
      pointer-events: auto;
      touch-action: none;
      opacity: 0;
      transition: opacity 0.5s ease;
      ${isMobile ? '' : 'backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);'}
    `;
    document.body.appendChild(revealCanvas);

    // Create a second renderer for the reveal canvas
    // Mobile: disable antialias and shadows for faster reveal rendering
    const revealRenderer = new THREE.WebGLRenderer({
      canvas: revealCanvas,
      alpha: true,
      antialias: !isMobile
    });
    // Semi-transparent background
    revealRenderer.setClearColor(0x08080f, 0.75);
    revealRenderer.setSize(window.innerWidth, window.innerHeight);
    revealRenderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.0 : 2));
    revealRenderer.outputColorSpace = THREE.SRGBColorSpace;
    if (isMobile) {
      // Mobile: no shadows in reveal (lightweight scene)
      revealRenderer.shadowMap.enabled = false;
    } else {
      // PC: full quality shadows
      revealRenderer.shadowMap.enabled = true;
      revealRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    // Generate context-local studio PMREM IBL on revealRenderer (WebGL render targets cannot be shared across contexts)
    const revealEnvMap = createStudioEnvMap(revealRenderer);
    if (revealEnvMap) {
      revealScene.environment = revealEnvMap;
    }

    // Precompile reveal shaders (skip on mobile — JIT compile is fast enough for simple scene)
    if (!isMobile) {
      revealRenderer.compile(revealScene, revealCamera);
    }

    // Fade in the reveal canvas
    requestAnimationFrame(() => {
      revealCanvas.style.opacity = '1';
    });

    // Create skip button
    skipBtn = document.createElement('button');
    skipBtn.className = 'pcb-reveal-skip';
    skipBtn.textContent = 'SKIP →';
    skipBtn.setAttribute('aria-label', 'Skip animation');
    document.body.appendChild(skipBtn);

    // Set initial model rotation: standing upright like a card facing camera, slight backward lean
    // X = ~1.3 radians (approx 75 degrees) tilts the top face towards the camera but slightly leaned back
    // Y = slight turn for 3D perspective
    revealModel.rotation.set(1.2, -0.15, 0.05);

    // ─── MAGICAL EFFECTS SETUP ───

    // 1. Create a soft radial gradient texture for aura and particles
    const texCanvas = document.createElement('canvas');
    texCanvas.width = 64; texCanvas.height = 64;
    const ctx = texCanvas.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.2, 'rgba(0, 229, 160, 0.8)'); // brand cyan/mint
    grad.addColorStop(0.6, 'rgba(59, 130, 246, 0.3)'); // brand blue
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const glowTexture = new THREE.CanvasTexture(texCanvas);

    // 2. Background Aura
    const auraGeo = new THREE.PlaneGeometry(0.8, 0.8);
    const auraMat = new THREE.MeshBasicMaterial({
      map: glowTexture, transparent: true, blending: THREE.AdditiveBlending,
      opacity: 0, depthWrite: false
    });
    revealAura = new THREE.Mesh(auraGeo, auraMat);
    revealAura.position.z = -0.1;
    revealScene.add(revealAura);

    // 3. Sweeping "Holographic" Light
    sweepLight = new THREE.PointLight(0xffffff, 0, 0.5);
    revealScene.add(sweepLight);

    // Store references for the reveal tick
    const REVEAL_GRACE_MS = 700;
    const revealState = {
      canvas: revealCanvas,
      renderer: revealRenderer,
      baseZ: zDist,
      aligned: false,
      prevBodyPaddingRight: prevBodyPaddingRight,
      dismissing: false,
      dismissStart: 0,
      flingX: 0,
      flingY: -0.85,
      flingSpinDir: 1,
      startPosX: 0,
      startPosY: 0,
      startRotX: 1.25,
      startRotY: -0.15,
      dragOffsetX: 0,
      dragOffsetY: 0,
      scrollProgress: 0,
      detachListeners: null
    };
    revealCanvas.__renderer = revealRenderer;
    revealCanvas.__state = revealState;

    function triggerDismiss(flingX, flingY, spinDir) {
      if (!revealRunning || revealState.dismissing) return;
      if (!revealState.aligned) {
        revealState.aligned = true;
        alignShowcaseToTop();
      }
      revealState.dismissing = true;
      revealState.dismissStart = performance.now();
      revealState.flingX = flingX;
      revealState.flingY = flingY;
      revealState.flingSpinDir = spinDir || 1;
      revealState.startPosX = revealModel ? revealModel.position.x : 0;
      revealState.startPosY = revealModel ? revealModel.position.y : 0;
      revealState.startRotX = revealModel ? revealModel.rotation.x : 1.25;
      revealState.startRotY = revealModel ? revealModel.rotation.y : -0.15;
    }

    // Skip button triggers the same smooth fling-away dismissal immediately
    skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      triggerDismiss(0, -0.9, 1);
    });

    // Interactive dismiss handlers (active after grace period so scroll inertia doesn't cancel reveal)
    let scrollAccum = 0;
    let dragActive = false;
    let dragStartX = 0;
    let dragStartY = 0;

    function canInteract() {
      return revealRunning && !revealState.dismissing && (performance.now() - revealStartTime >= REVEAL_GRACE_MS);
    }

    const onKeyDown = (e) => {
      if (!canInteract()) return;
      if (e.key === 'Escape' || e.code === 'Space') {
        e.preventDefault();
        triggerDismiss(0, -0.9, 1);
      }
    };

    const onWheel = (e) => {
      if (!canInteract()) return;
      scrollAccum += Math.abs(e.deltaY);
      revealState.scrollProgress = Math.min(1, scrollAccum / 160);
      if (scrollAccum >= 160) {
        const dirY = e.deltaY >= 0 ? -0.95 : 0.95;
        triggerDismiss(0, dirY, e.deltaY >= 0 ? 1 : -1);
      }
    };

    const onPointerDown = (e) => {
      if (e.target && e.target.closest && e.target.closest('.pcb-reveal-skip')) return;
      if (!canInteract()) return;
      dragActive = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
    };

    const onPointerMove = (e) => {
      if (!dragActive || revealState.dismissing) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      // Subtle tactile drag feedback on the 3D PCB
      revealState.dragOffsetX = Math.max(-0.18, Math.min(0.18, dx / window.innerWidth * 0.45));
      revealState.dragOffsetY = Math.max(-0.18, Math.min(0.18, -dy / window.innerHeight * 0.45));
    };

    const onPointerUp = (e) => {
      if (!dragActive || revealState.dismissing) return;
      dragActive = false;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      const dist = Math.hypot(dx, dy);

      if (dist >= 55) {
        // Swipe fling in the user's swipe direction!
        const nx = dx / dist;
        const ny = -dy / dist; // screen Y down -> 3D Y up
        triggerDismiss(nx * 1.1, ny * 1.1, dx >= 0 ? 1 : -1);
      } else {
        // Simple click / tap anywhere -> dive smoothly into the 3D viewer below
        triggerDismiss(0, -0.9, 1);
      }
    };

    const onPointerCancel = () => {
      dragActive = false;
      revealState.dragOffsetX = 0;
      revealState.dragOffsetY = 0;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('wheel', onWheel, { passive: true });
    revealCanvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);

    revealState.detachListeners = () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('wheel', onWheel);
      revealCanvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    };

    revealStartTime = performance.now();
    revealTick(revealState);
  }

  function revealTick(state) {
    if (!revealRunning) return;

    const now = performance.now();

    // ─── Interactive Dismiss / Fling-Away Animation ───
    if (state.dismissing) {
      const DISMISS_DURATION = 420;
      const raw = Math.min((now - state.dismissStart) / DISMISS_DURATION, 1);
      const fp = easeInOutCubic(raw);
      const fallP = fp * fp;

      state.canvas.style.transition = 'none';
      state.canvas.style.opacity = String(1 - fp);

      if (revealModel) {
        revealModel.rotation.y = state.startRotY + fallP * Math.PI * 5 * state.flingSpinDir;
        revealModel.rotation.x = state.startRotX + fallP * 0.65;
        revealModel.position.x = state.startPosX + fallP * state.flingX;
        revealModel.position.y = state.startPosY + fallP * state.flingY;
        const s = Math.max(0.0001, pcbModel.scale.x * (1 - fallP));
        revealModel.scale.setScalar(s);
      }

      if (revealAura) revealAura.material.opacity = 0.5 * (1 - fp);
      if (sweepLight) sweepLight.intensity = 1.5 * (1 - fp);
      if (skipBtn) skipBtn.style.opacity = String(1 - fp);
      renderer.domElement.style.opacity = String(fp);

      if (raw >= 1) {
        revealRunning = false;
        cleanupReveal(state.canvas, state.renderer);
        return;
      }

      state.renderer.render(revealScene, revealCamera);
      requestAnimationFrame(() => revealTick(state));
      return;
    }

    const t = now - revealStartTime;

    // Align the A.RM.I PCB section to the top once the overlay fade-in is opaque
    // so the revealed page underneath is already framed at the showcase section.
    if (!state.aligned && t >= T_ALIGN) {
      state.aligned = true;
      alignShowcaseToTop();
    }

    // ─── Phase 1: Appear (0 ~ 500ms) ───
    // Model fades in (CSS transition), camera settles
    if (t < T_SWAY_START) {
      const p = easeOutCubic(Math.min(t / 500, 1));

      // Camera gently settles
      revealCamera.position.set(0, 0, state.baseZ + 0.03 - p * 0.03);
      revealCamera.lookAt(0, 0, 0);

      // Model eases into standing pose
      revealModel.rotation.x = 1.1 + p * 0.15; // settles at 1.25 (leaned back)
      revealModel.rotation.y = -0.25 + p * 0.1; // settles at -0.15

      // Magic effects fade in
      if (revealAura) {
        revealAura.scale.setScalar(0.5 + p * 0.5); // aura expands
        revealAura.material.opacity = p * 0.6;
      }
    }

    // ─── Phase 2: Elegant Sway & Magic (500 ~ 2600ms) ───
    // Standing card gently sways with sparkles and light sweep
    if (t >= T_SWAY_START && t < T_SWAY_END) {
      const time = t * 0.001;

      // Standing PCB: gentle Y rotation sway (turning left-right like a card)
      const swayY = Math.sin(time * 1.2) * 0.15;
      // Very subtle X sway (nodding)
      const swayX = Math.sin(time * 0.8) * 0.03;
      // Tiny Z wobble
      const swayZ = Math.cos(time * 1.0) * 0.02;

      revealModel.rotation.x = 1.25 + swayX - state.dragOffsetY * 1.4;
      revealModel.rotation.y = -0.15 + swayY + state.dragOffsetX * 2.2;
      revealModel.rotation.z = 0.05 + swayZ - state.dragOffsetX * 0.6;

      // Subtle floating up/down + tactile drag & scroll-nudge offset
      revealModel.position.x = state.dragOffsetX;
      revealModel.position.y = Math.sin(time * 1.5) * 0.008 + state.dragOffsetY - state.scrollProgress * 0.05;

      // Sweep Light (holo effect moving across card)
      if (sweepLight) {
        sweepLight.intensity = 1.5 + Math.sin(time * 3) * 0.5;
        // Moves diagonally across the front of the card
        sweepLight.position.x = Math.sin(time * 2.5) * 0.2;
        sweepLight.position.y = Math.cos(time * 2.5) * 0.2;
        sweepLight.position.z = 0.05 + Math.sin(time * 1.5) * 0.02;
      }

      // Aura pulsing
      if (revealAura) {
        revealAura.scale.setScalar(1.0 + Math.sin(time * 2) * 0.1);
        revealAura.material.opacity = 0.5 + Math.sin(time * 3) * 0.1;
      }
    }

    // ─── Phase 3: Fade out (2600 ~ 3400ms) ───
    if (t >= T_FLY_START && t < T_FLY_END) {
      const raw = (t - T_FLY_START) / (T_FLY_END - T_FLY_START);
      const fp = easeInOutCubic(raw);

      // Fade out the reveal canvas (disable CSS transition so per-frame JS opacity isn't lagged)
      state.canvas.style.transition = 'none';
      state.canvas.style.opacity = String(1 - fp);

      // Model spins rapidly, shrinks, and falls out of view
      const time = t * 0.001;
      const currentY = -0.15 + Math.sin(time * 1.2) * 0.15;

      // Accelerating curve for falling
      const fallP = fp * fp;

      // Spin rapidly left-right around the vertical axis (YXZ order makes Y vertical)
      revealModel.rotation.y = currentY + fallP * Math.PI * 6;
      // Tilt backwards slightly more as it falls
      revealModel.rotation.x = 1.25 + fallP * 0.5;
      revealModel.rotation.z = 0.05; // cancel wobble

      // Shrink to zero
      const s = pcbModel.scale.x * (1 - fallP);
      revealModel.scale.setScalar(s);

      // Move downwards off screen
      revealModel.position.y = -fallP * 0.8;

      // Camera pulls back slightly
      revealCamera.position.z = state.baseZ + fp * 0.1;
      revealCamera.lookAt(0, -fp * 0.2, 0); // follow it down a bit

      // Fade out magic
      if (revealAura) revealAura.material.opacity = 0.5 * (1 - fp);
      if (sweepLight) sweepLight.intensity = 1.5 * (1 - fp);

      // Fade out skip button
      if (skipBtn) skipBtn.style.opacity = String(1 - fp);
    }

    // ─── Phase 4: Settle ───
    if (t >= T_FLY_END && t < T_SETTLE) {
      const raw = (t - T_FLY_END) / (T_SETTLE - T_FLY_END);
      const sp = easeOutCubic(raw);

      // Fade in the main showcase canvas
      renderer.domElement.style.opacity = String(sp);
    }

    // ─── Done ───
    if (t >= T_SETTLE) {
      revealRunning = false;
      cleanupReveal(state.canvas, state.renderer);
      return;
    }

    // Render the reveal scene
    state.renderer.render(revealScene, revealCamera);
    requestAnimationFrame(() => revealTick(state));
  }

  function cleanupReveal(revealCanvas, revealRenderer) {
    // Detach interactive dismiss listeners
    if (revealCanvas && revealCanvas.__state && revealCanvas.__state.detachListeners) {
      revealCanvas.__state.detachListeners();
      revealCanvas.__state.detachListeners = null;
    }

    // Clean up magic effects
    if (revealAura) {
      revealAura.geometry.dispose();
      revealAura.material.map.dispose();
      revealAura.material.dispose();
      revealScene.remove(revealAura);
      revealAura = null;
    }
    if (sweepLight) {
      revealScene.remove(sweepLight);
      sweepLight = null;
    }

    // Clean up reveal scene & context-local PMREM environment
    if (revealModel && revealScene) {
      revealScene.remove(revealModel);
      revealModel = null;
    }
    if (revealScene && revealScene.environment) {
      const rt = revealScene.environment.userData && revealScene.environment.userData._pmremRT;
      if (rt) rt.dispose();
      else revealScene.environment.dispose();
      revealScene.environment = null;
    }

    // Dispose reveal renderer
    if (revealRenderer) {
      revealRenderer.dispose();
    }

    // Remove reveal canvas
    if (revealCanvas && revealCanvas.parentNode) {
      revealCanvas.style.pointerEvents = 'none';
      revealCanvas.style.opacity = '0';
      setTimeout(() => {
        if (revealCanvas.parentNode) revealCanvas.parentNode.removeChild(revealCanvas);
      }, 400);
    }

    // Remove skip button
    if (skipBtn && skipBtn.parentNode) {
      skipBtn.parentNode.removeChild(skipBtn);
      skipBtn = null;
    }

    // Show the main canvas
    renderer.domElement.style.opacity = '1';

    // Unlock scrolling & restore scrollbar width, then re-verify top alignment
    document.body.classList.remove('pcb-reveal-active');
    if (revealCanvas && revealCanvas.__state) {
      document.body.style.paddingRight = revealCanvas.__state.prevBodyPaddingRight || '';
    } else {
      document.body.style.paddingRight = '';
    }
    alignShowcaseToTop();

    // Enable controls
    controls.enabled = true;
    controls.autoRotate = false; // 카메라 고정 (트러스 고정)
    controls.target.set(0, homeModelY, 0);
    controls.update();

    revealComplete = true;
    isInView = true;
    startIntroFlight();
    animate();
  }

  // ── Curved zoom-in: sweep in from above/side and settle at the home view ──
  function startIntroFlight() {
    // 목적지 = home 뷰 (타겟 기준 상대 위치를 구면 좌표로)
    introTo.setFromVector3(homeCameraPos.clone().sub(controls.target));
    // 출발점 = 더 멀리·더 높이·옆으로 돌아간 자리
    introFrom.radius = Math.min(introTo.radius * INTRO_CAM_START_DIST, controls.maxDistance);
    introFrom.phi = Math.max(0.12, introTo.phi - INTRO_CAM_START_LIFT);
    introFrom.theta = introTo.theta + INTRO_CAM_START_SWING;

    camera.position.setFromSpherical(introFrom).add(controls.target);
    camera.lookAt(controls.target);

    introCamStartTime = performance.now();
    introCamRunning = true;
    controls.enabled = false; // 비행 중에는 조작 잠금 (끝나면 해제)

    // 사용자가 만지면 즉시 중단하고 조작권을 넘김
    renderer.domElement.addEventListener('pointerdown', endIntroFlight, { once: true });
    renderer.domElement.addEventListener('wheel', endIntroFlight, { once: true, passive: true });
  }

  function endIntroFlight() {
    if (!introCamRunning) return;
    introCamRunning = false;
    renderer.domElement.removeEventListener('pointerdown', endIntroFlight);
    renderer.domElement.removeEventListener('wheel', endIntroFlight);
    controls.enabled = true;
    controls.update();
  }

  // animate()에서 매 프레임 호출 — controls.update() 뒤에 적용해야 덮어쓰기가 안 됨
  function updateIntroFlight() {
    if (!introCamRunning) return;
    const k = Math.min((performance.now() - introCamStartTime) / INTRO_CAM_DURATION, 1);
    const e = easeInOutCubic(k);
    const s = new THREE.Spherical(
      introFrom.radius + (introTo.radius - introFrom.radius) * e,
      introFrom.phi + (introTo.phi - introFrom.phi) * e,
      introFrom.theta + (introTo.theta - introFrom.theta) * e
    );
    s.makeSafe();
    camera.position.setFromSpherical(s).add(controls.target);
    camera.lookAt(controls.target);
    if (k >= 1) endIntroFlight();
  }

  // ─────────────────────────────────────────────
  //  NORMAL OPERATION (post-reveal)
  // ─────────────────────────────────────────────

  function onResize() {
    if (revealRunning && revealCamera) {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const aspect = w / h;
      revealCamera.aspect = aspect;
      revealCamera.updateProjectionMatrix();

      const canvas = document.getElementById('pcb-reveal-canvas');
      if (canvas) {
        if (canvas.__renderer) canvas.__renderer.setSize(w, h);
        if (canvas.__state) {
          let zDist = 0.45;
          if (aspect < 1.2) zDist = 0.45 * (1.2 / aspect);
          canvas.__state.baseZ = zDist;
        }
      }
    }

    if (!camera || !renderer || container.clientWidth <= 0 || container.clientHeight <= 0) return;
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  }

  var _pcb3dLastTime = 0;
  var _perfCheckDone = false;
  var _perfFrameCount = 0;
  var _perfElapsedMs = 0;
  var _perfPrevNow = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (animationId) {
        cancelAnimationFrame(animationId);
        animationId = null;
      }
      _pcb3dLastTime = 0;
      _perfPrevNow = 0;
    } else if (isInView && revealComplete && !contextLost && !animationId) {
      animate();
    }
  });

  function animate() {
    if (!isInView || !revealComplete || contextLost || document.hidden) {
      animationId = null;
      _pcb3dLastTime = 0;
      _perfPrevNow = 0;
      return;
    }
    animationId = requestAnimationFrame(animate);

    // 런타임 적응형 DPR 하향: 초기 ~2초간 평균 28fps 미만이면 DPR을 1로 낮춰 프레임 확보
    if (!_perfCheckDone && renderer && renderer.getPixelRatio() > 1) {
      const nowPerf = performance.now();
      if (_perfPrevNow > 0) {
        const dtPerf = nowPerf - _perfPrevNow;
        if (dtPerf > 0 && dtPerf < 250) {
          _perfElapsedMs += dtPerf;
          _perfFrameCount++;
          if (_perfElapsedMs >= 2000 && _perfFrameCount >= 20) {
            const avgFps = (_perfFrameCount * 1000) / _perfElapsedMs;
            if (avgFps < 28) {
              renderer.setPixelRatio(1);
            }
            _perfCheckDone = true;
          }
        }
      }
      _perfPrevNow = nowPerf;
    }

    controls.update();
    // Prevent panning or orbiting below the floor plane so the floor never clips the PCB
    if (controls.target.y < FLOOR_Y + 0.03) {
      controls.target.y = FLOOR_Y + 0.03;
    }
    if (camera.position.y < FLOOR_Y + 0.02) {
      camera.position.y = FLOOR_Y + 0.02;
    }
    updateIntroFlight(); // 컨트롤이 계산한 위치를 인트로 비행 경로로 덮어씀

    if (pcbModel) {
      if (lightIntroStartTime === null) {
        lightIntroStartTime = Date.now();
      }

      const now = Date.now();
      const time = now * 0.001;
      const dt = _pcb3dLastTime ? Math.min((now - _pcb3dLastTime) / 1000, 0.05) : 1 / 60;
      _pcb3dLastTime = now;

      const introElapsed = (now - lightIntroStartTime) / 1000.0; // in seconds

      // Phase 1: Sequential Turn-On (0.0 to 2.0 seconds)
      const turnOnProgress = Math.min(Math.max(introElapsed / 2.0, 0), 1);

      // Phase 2: Simultaneous Swing-Down (2.0 to 3.5 seconds)
      const swingElapsed = Math.max(introElapsed - 2.0, 0);
      const swingProgress = Math.min(Math.max(swingElapsed / 1.5, 0), 1);
      const ease = 1 - Math.pow(1 - swingProgress, 4);

      pcbModel.position.y = homeModelY + Math.sin(time * 1.2) * 0.005;
      if (turntableGroup) {
        turntableGroup.rotation.y += 0.18 * dt; // 바닥 원판과 PCB가 함께 회전 (시간 기반)
      }

      // ── Stage Spotlights: fade in and align animation ──
      for (let i = 0; i < stageSpots.length; i++) {
        const s = stageSpots[i];

        // Final fixed target position (criss-cross on the floor)
        const sweepX = s.baseX;
        const sweepZ = s.baseZ;
        const sweepY = -3.6;

        // Starting Keyframe: target is high up and rotated 90 degrees sideways
        // This forces the panGroup to start at a different horizontal angle and sweep smoothly!
        let startX = -s.srcZ * 5.0;
        let startY = 2.0;
        let startZ = s.srcX * 5.0;

        if (s.srcX === 0 && s.srcZ === 0) {
          // Center light finishes earlier than the others (at 60% of the animation duration)
          const centerSwingProgress = Math.min(swingProgress / 0.6, 1.0);
          const centerEase = 1 - Math.pow(1 - centerSwingProgress, 4);

          // Center light: Start pointing UP (10.0) and spiral downwards to point straight DOWN (-5.0)
          const startAngle = Math.PI; // 180 degrees opposite start
          const endAngle = Math.PI + Math.PI * 2.5; // Spins around 1.25 times
          const currentAngle = startAngle + (endAngle - startAngle) * centerEase;

          const startHeight = 10.0; // UP (180 opposite of DOWN)
          const endHeight = -5.0;   // DOWN (180 opposite of UP)
          const currentHeight = startHeight + (endHeight - startHeight) * centerEase;

          // Shrink radius to near zero at the end so it points perfectly straight down!
          const currentRadius = 2.0 * (1.0 - centerEase) + 0.001;

          s.target.position.x = Math.cos(currentAngle) * currentRadius;
          s.target.position.y = currentHeight;
          s.target.position.z = Math.sin(currentAngle) * currentRadius;
        } else {
          // Interpolate between start and sweep using the ease curve
          s.target.position.x = startX + (sweepX - startX) * ease;
          s.target.position.y = startY + (sweepY - startY) * ease;
          s.target.position.z = startZ + (sweepZ - startZ) * ease;
        }

        if (s.panGroup && s.panGroup.parent) {
          const pPos = s.panGroup.parent.position;
          if (Math.abs(s.target.position.x - pPos.x) > 0.001 || Math.abs(s.target.position.z - pPos.z) > 0.001) {
            s.panGroup.lookAt(s.target.position.x, pPos.y, s.target.position.z);
          }
        }
        s.head.lookAt(s.target.position);

        // Update fake beam opacity: sequential smooth fade in!
        if (s.beamMat) {
          const fadeDuration = 0.5; // fade over 50% of the Phase 1 duration for a softer look
          const turnOnThreshold = i * ((1.0 - fadeDuration) / Math.max(stageSpots.length - 1, 1));
          let lightFade = Math.min(Math.max((turnOnProgress - turnOnThreshold) / fadeDuration, 0), 1);
          // Apply smoothstep easing to eliminate stepped/jerky transitions
          lightFade = lightFade * lightFade * (3 - 2 * lightFade);
          s.beamMat.opacity = s.baseOpacity * lightFade;
        }
      }

      // ── ARMI PCB LED Animation (shared module) ──
      if (armiState && typeof ArmiPcbEnhance !== 'undefined') {
        ArmiPcbEnhance.animate(armiState, time, introElapsed);
      }

      // ── Subtle ambient dust drift (rotation only — zero per-frame GPU buffer upload) ──
      if (ambientDust) {
        ambientDust.rotation.y += 0.035 * dt;
      }
    } // End of if (pcbModel)

    renderer.render(scene, camera);
  }

  // ─────────────────────────────────────────────
  //  PROCEDURAL STUDIO IBL, FLOOR, BEAMS & DUST
  // ─────────────────────────────────────────────

  function createStudioEnvMap(targetRenderer) {
    if (typeof THREE.PMREMGenerator === 'undefined') return null;
    try {
      const pmrem = new THREE.PMREMGenerator(targetRenderer);
      pmrem.compileEquirectangularShader();
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x070910);

      // Overhead cool-white main softbox
      const topBox = new THREE.Mesh(
        new THREE.PlaneGeometry(6, 4),
        new THREE.MeshBasicMaterial({ color: 0xeef6ff, side: THREE.DoubleSide })
      );
      topBox.position.set(0, 4.5, 1.0);
      topBox.rotation.x = Math.PI / 2;
      envScene.add(topBox);

      // Left warm studio strip light (gives golden sheen to vias & copper pads)
      const leftStrip = new THREE.Mesh(
        new THREE.PlaneGeometry(4.5, 1.8),
        new THREE.MeshBasicMaterial({ color: 0xffe4c4, side: THREE.DoubleSide })
      );
      leftStrip.position.set(-4.2, 2.0, 2.2);
      leftStrip.lookAt(0, 0, 0);
      envScene.add(leftStrip);

      // Right-back emerald accent strip (brand rim reflection on IC edges & pins)
      const rightRim = new THREE.Mesh(
        new THREE.PlaneGeometry(4.5, 1.6),
        new THREE.MeshBasicMaterial({ color: 0x22ffbb, side: THREE.DoubleSide })
      );
      rightRim.position.set(4.2, 1.6, -2.5);
      rightRim.lookAt(0, 0, 0);
      envScene.add(rightRim);

      // Front-right cool fill panel
      const frontFill = new THREE.Mesh(
        new THREE.PlaneGeometry(3.5, 2.0),
        new THREE.MeshBasicMaterial({ color: 0x8fb8ff, side: THREE.DoubleSide })
      );
      frontFill.position.set(3.2, 1.2, 3.8);
      frontFill.lookAt(0, 0, 0);
      envScene.add(frontFill);

      const envRT = pmrem.fromScene(envScene, 0.035);
      [topBox, leftStrip, rightRim, frontFill].forEach((m) => {
        m.geometry.dispose();
        m.material.dispose();
      });
      pmrem.dispose();
      envRT.texture.userData._pmremRT = envRT;
      return envRT.texture;
    } catch (_) {
      return null;
    }
  }

  function createTurntableFloorTexture() {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    const cx = size / 2, cy = size / 2;

    // Dark radial metallic base
    const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, cx);
    grad.addColorStop(0, '#1e2230');
    grad.addColorStop(0.45, '#131520');
    grad.addColorStop(0.85, '#0b0c12');
    grad.addColorStop(1, '#07080c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Fine brushed concentric grooves
    ctx.lineWidth = 1;
    for (let r = 18; r < cx - 4; r += 5) {
      ctx.strokeStyle = (r % 25 === 0) ? 'rgba(0, 229, 160, 0.08)' : 'rgba(255, 255, 255, 0.025)';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle precision degree ticks around the inner ring
    ctx.strokeStyle = 'rgba(0, 229, 160, 0.18)';
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = deg * Math.PI / 180;
      const inner = (deg % 45 === 0) ? cx * 0.24 : cx * 0.26;
      const outer = cx * 0.29;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(rad) * inner, cy + Math.sin(rad) * inner);
      ctx.lineTo(cx + Math.cos(rad) * outer, cy + Math.sin(rad) * outer);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createContactShadowTexture() {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
    g.addColorStop(0.5, 'rgba(0, 0, 0, 0.38)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(c);
  }

  function getBeamAlphaMap() {
    if (sharedBeamAlphaMap) return sharedBeamAlphaMap;
    const c = document.createElement('canvas');
    c.width = 4; c.height = 128;
    const ctx = c.getContext('2d');
    // Three.js alphaMap reads the green channel luminance (black=0 transparent, white=255 opaque)
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 4, 128);
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0.0, '#ffffff');
    g.addColorStop(0.35, '#b0b0b0');
    g.addColorStop(0.72, '#383838');
    g.addColorStop(1.0, '#000000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 128);
    sharedBeamAlphaMap = new THREE.CanvasTexture(c);
    return sharedBeamAlphaMap;
  }

  function createAmbientDust(count) {
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.08 + Math.random() * 0.42;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = FLOOR_Y + 0.02 + Math.random() * 0.40;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xb8ffee,
      size: 0.0045,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    return new THREE.Points(geo, mat);
  }

  // ─────────────────────────────────────────────
  //  EASING
  // ─────────────────────────────────────────────

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
})();
