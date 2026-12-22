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
  const prefersReducedMotion = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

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
  let stageKeySpot = null;  // Main scene key spotlight (subtly syncs with stage warm-up)
  let lightIntroElapsed = 0; // Accumulated clamped dt (s) so frame-1 GPU stalls never skip Phase 1/2
  let ambientDust = null;   // Subtle floating dust motes inside the spotlight cone
  let mirrorFloor = null;   // Mode 1: Dark obsidian real-time reflection floor (seamless radial fade)
  let gridFloor = null;     // Mode 2: Infinite ultra-fine CAD / radar engineering grid floor
  let contactShadowMesh = null;
  let sharedFresnelLensTex = null;
  let sharedFloorPoolTex = null;

  // "Home" state — normal viewing in the showcase section
  // Y is the vertical axis in Three.js. Rotated 45 degrees in X-Z plane, framed for tall full-stage viewport.
  const homeCameraPos = new THREE.Vector3(0.56, 0.12, 0.56);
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
  const INTRO_CAM_START_DIST = 1.65; // 시작 거리 배율 (home 대비) — 약간 멀리
  const INTRO_CAM_START_LIFT = 0.0;  // 시작 고도 오프셋 (rad) — 0 = home과 같은 눈높이
  const INTRO_CAM_START_SWING = -1.2; // 시작 방위 오프셋 (rad, ~69°) — 음수: 왼쪽에서 돌아 들어옴
  let introCamRunning = false;
  let introCamElapsed = 0; // Accumulated clamped dt (ms) synced with lightIntroElapsed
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
      44, Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight), 0.005, 100
    );
    camera.position.copy(homeCameraPos);
    applyCameraViewOffset();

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

    // ── Rotating PCB Group (floor remains anchored to overhead truss) ──
    turntableGroup = new THREE.Group();
    scene.add(turntableGroup);

    // ── Dual Switchable Stage Floors: (A) Dark Obsidian Mirror vs (B) Infinite CAD/Radar Grid ──
    const floorSegments = isMobile ? 36 : 64;
    mirrorFloor = createObsidianMirrorFloor(floorSegments, isMobile);
    scene.add(mirrorFloor);

    gridFloor = createCadGridFloor(floorSegments);
    scene.add(gridFloor);

    // Soft radial contact shadow directly beneath the levitating PCB
    const contactShadowTex = createContactShadowTexture();
    contactShadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.42),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.52,
        depthWrite: false
      })
    );
    contactShadowMesh.rotation.x = -Math.PI / 2;
    contactShadowMesh.position.y = FLOOR_Y + 0.0008;
    contactShadowMesh.renderOrder = 3;
    scene.add(contactShadowMesh);

    // Floor style selector pill (Hybrid Mirror+Grid | Mirror | Grid) so user can compare directly
    const FLOOR_STORAGE_KEY = 'teddy-pcb-floor-mode';
    let currentFloorMode = 'hybrid';
    try {
      const saved = localStorage.getItem(FLOOR_STORAGE_KEY);
      if (saved === 'hybrid' || saved === 'mirror' || saved === 'grid') currentFloorMode = saved;
    } catch (_) { /* ignore */ }

    const floorSwitchEl = document.createElement('div');
    floorSwitchEl.className = 'pcb-floor-switch';
    floorSwitchEl.setAttribute('role', 'group');
    floorSwitchEl.setAttribute('aria-label', '무대 바닥 스타일 선택');
    floorSwitchEl.innerHTML =
      '<button type="button" class="pcb-floor-switch__btn" data-floor="hybrid" aria-pressed="false">혼합</button>' +
      '<button type="button" class="pcb-floor-switch__btn" data-floor="mirror" aria-pressed="false">미러</button>' +
      '<button type="button" class="pcb-floor-switch__btn" data-floor="grid" aria-pressed="false">그리드</button>';
    container.appendChild(floorSwitchEl);

    const floorSwitchBtns = floorSwitchEl.querySelectorAll('.pcb-floor-switch__btn');
    const applyFloorMode = (mode, persist) => {
      currentFloorMode = (mode === 'mirror' || mode === 'grid') ? mode : 'hybrid';
      const isHybrid = (currentFloorMode === 'hybrid');
      const isMirror = (currentFloorMode === 'mirror');
      const isGrid = (currentFloorMode === 'grid');

      if (mirrorFloor) mirrorFloor.visible = (isHybrid || isMirror);
      if (gridFloor) {
        gridFloor.visible = (isHybrid || isGrid);
        // In hybrid mode, float etched CAD hairlines transparently over the live obsidian mirror
        gridFloor.position.y = isHybrid ? (FLOOR_Y + 0.0004) : FLOOR_Y;
        gridFloor.renderOrder = isHybrid ? 2 : 1;
        if (gridFloor.material) {
          gridFloor.material.depthWrite = !isHybrid;
          if (gridFloor.material.uniforms) {
            gridFloor.material.uniforms.uBaseAlpha.value = isHybrid ? 0.0 : 1.0;
            gridFloor.material.uniforms.uLineGain.value = isHybrid ? 0.82 : 1.0;
          }
        }
      }
      if (contactShadowMesh && contactShadowMesh.material) {
        contactShadowMesh.material.opacity = isGrid ? 0.72 : 0.50;
      }
      floorSwitchBtns.forEach((btn) => {
        const active = btn.getAttribute('data-floor') === currentFloorMode;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
      if (persist) {
        try { localStorage.setItem(FLOOR_STORAGE_KEY, currentFloorMode); } catch (_) { /* ignore */ }
      }
    };
    applyFloorMode(currentFloorMode, false);

    // Prevent clicks/touches on the switcher pill from dragging OrbitControls or triggering touch nudge
    floorSwitchEl.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
    floorSwitchEl.addEventListener('click', (e) => {
      e.stopPropagation();
      const btn = e.target && e.target.closest ? e.target.closest('.pcb-floor-switch__btn') : null;
      if (!btn) return;
      applyFloorMode(btn.getAttribute('data-floor'), true);
    });

    // Subtle floating dust motes in the stage spotlight cone
    ambientDust = createAmbientDust(isMobile ? 18 : 36);
    ambientDust.renderOrder = 14;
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
    if (isMainScene) stageKeySpot = keySpot;

    // ── Studio 3-Point Rim & Warm Fill (carves crisp metallic edges & IC silhouettes) ──
    const emeraldRim = new THREE.DirectionalLight(0x38f2b8, 0.55);
    emeraldRim.position.set(-0.55, 0.38, -0.65);
    targetScene.add(emeraldRim);

    const warmSideFill = new THREE.DirectionalLight(0xffe6cc, 0.4);
    warmSideFill.position.set(0.65, 0.30, -0.25);
    targetScene.add(warmSideFill);

    // ── Build Square Metal Box-Truss Structure (merged into a single draw call) ──
    const trussSize = 0.30;
    const trussY = 0.28;
    const half = trussSize / 2;
    const trussSegments = isMobileScene ? 6 : 10;
    const trussMat = new THREE.MeshStandardMaterial({
      color: 0x282b34,
      metalness: 0.72,
      roughness: 0.44,
      envMapIntensity: 0.42
    });

    const trussParts = [];
    const railDefs = [
      // Top square rails (rotateX(π/2) lays cylinder along Z; rotateY(π/2) turns it along X)
      { x: 0, y: trussY + 0.02, z: half, rx: Math.PI / 2, ry: Math.PI / 2, len: trussSize + 0.016, r: 0.0062 },
      { x: 0, y: trussY + 0.02, z: -half, rx: Math.PI / 2, ry: Math.PI / 2, len: trussSize + 0.016, r: 0.0062 },
      { x: half, y: trussY + 0.02, z: 0, rx: Math.PI / 2, ry: 0, len: trussSize + 0.016, r: 0.0062 },
      { x: -half, y: trussY + 0.02, z: 0, rx: Math.PI / 2, ry: 0, len: trussSize + 0.016, r: 0.0062 },
      // Bottom square rails
      { x: 0, y: trussY - 0.02, z: half, rx: Math.PI / 2, ry: Math.PI / 2, len: trussSize + 0.016, r: 0.0062 },
      { x: 0, y: trussY - 0.02, z: -half, rx: Math.PI / 2, ry: Math.PI / 2, len: trussSize + 0.016, r: 0.0062 },
      { x: half, y: trussY - 0.02, z: 0, rx: Math.PI / 2, ry: 0, len: trussSize + 0.016, r: 0.0062 },
      { x: -half, y: trussY - 0.02, z: 0, rx: Math.PI / 2, ry: 0, len: trussSize + 0.016, r: 0.0062 },
      // Diagonal crossbars supporting the center beacon
      { x: 0, y: trussY, z: 0, rx: Math.PI / 2, ry: Math.PI / 4, len: trussSize * 1.414, r: 0.0056 },
      { x: 0, y: trussY, z: 0, rx: Math.PI / 2, ry: -Math.PI / 4, len: trussSize * 1.414, r: 0.0056 },
      // 4 corner vertical posts + 4 mid-rail struts connecting top and bottom rails
      { x: half, y: trussY, z: half, rx: 0, ry: 0, len: 0.04, r: 0.0046 },
      { x: -half, y: trussY, z: half, rx: 0, ry: 0, len: 0.04, r: 0.0046 },
      { x: half, y: trussY, z: -half, rx: 0, ry: 0, len: 0.04, r: 0.0046 },
      { x: -half, y: trussY, z: -half, rx: 0, ry: 0, len: 0.04, r: 0.0046 },
      { x: 0, y: trussY, z: half, rx: 0, ry: 0, len: 0.04, r: 0.0036 },
      { x: 0, y: trussY, z: -half, rx: 0, ry: 0, len: 0.04, r: 0.0036 },
      { x: half, y: trussY, z: 0, rx: 0, ry: 0, len: 0.04, r: 0.0036 },
      { x: -half, y: trussY, z: 0, rx: 0, ry: 0, len: 0.04, r: 0.0036 }
    ];
    for (const b of railDefs) {
      const g = new THREE.CylinderGeometry(b.r, b.r, b.len, trussSegments);
      if (b.rx) g.rotateX(b.rx);
      if (b.ry) g.rotateY(b.ry);
      g.translate(b.x, b.y, b.z);
      trussParts.push(g);
    }
    const mergedTrussGeo = mergeStaticParts(trussParts);
    if (mergedTrussGeo) {
      targetScene.add(new THREE.Mesh(mergedTrussGeo, trussMat));
    } else {
      for (const g of trussParts) targetScene.add(new THREE.Mesh(g, trussMat));
    }

    // ── Stage Moving-Head Spotlights (20 Perimeter + 1 Center Crown Beacon) ──
    const numPerSide = 6;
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

    // 3 Realistic Stage Color Temperatures: Cool Daylight (6500K), Neutral White (5200K), Warm Halogen (3400K)
    const colors = [0xd6ecff, 0xf7faff, 0xffebd0];

    // Powder-coated matte-black aluminum materials (prevents harsh mirror-white specular glare on flat brackets)
    const clampMat = new THREE.MeshStandardMaterial({
      color: 0x17191f,
      metalness: 0.42,
      roughness: 0.58,
      envMapIntensity: 0.30
    });
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x161920,
      metalness: 0.40,
      roughness: 0.58,
      envMapIntensity: 0.22
    });
    const snootMat = new THREE.MeshStandardMaterial({
      color: 0x0b0c10,
      metalness: 0.22,
      roughness: 0.82,
      envMapIntensity: 0.14,
      side: THREE.DoubleSide
    });

    const bodySegments = isMobileScene ? 10 : 16;

    // Shared Perimeter Moving-Head Yoke (merged: motor collar + top crossbar + slim side arms + pivot caps)
    const yokeParts = [];
    const yCollar = new THREE.CylinderGeometry(0.0082, 0.0088, 0.006, bodySegments);
    yCollar.translate(0, -0.003, 0);
    yokeParts.push(yCollar);
    const yCross = new THREE.BoxGeometry(0.032, 0.0032, 0.011);
    yCross.translate(0, -0.0068, 0);
    yokeParts.push(yCross);
    const yArmL = new THREE.BoxGeometry(0.0026, 0.0255, 0.0085);
    yArmL.translate(-0.0148, -0.0185, 0);
    yokeParts.push(yArmL);
    const yArmR = new THREE.BoxGeometry(0.0026, 0.0255, 0.0085);
    yArmR.translate(0.0148, -0.0185, 0);
    yokeParts.push(yArmR);
    const yCapL = new THREE.CylinderGeometry(0.0036, 0.0036, 0.0034, 8);
    yCapL.rotateZ(Math.PI / 2);
    yCapL.translate(-0.0155, -0.029, 0);
    yokeParts.push(yCapL);
    const yCapR = new THREE.CylinderGeometry(0.0036, 0.0036, 0.0034, 8);
    yCapR.rotateZ(Math.PI / 2);
    yCapR.translate(0.0155, -0.029, 0);
    yokeParts.push(yCapR);
    const sharedYokeGeo = mergeStaticParts(yokeParts);

    // Shared Optical Head Housing (built cleanly along +Z so pan/tilt matches mechanical forward axis)
    const headParts = [];
    const hPin = new THREE.CylinderGeometry(0.0026, 0.0026, 0.031, 8);
    hPin.rotateZ(Math.PI / 2);
    headParts.push(hPin);
    // Tapered rear heatsink tail (z: -0.021 .. -0.010)
    const hRear = new THREE.CylinderGeometry(0.0102, 0.0082, 0.011, bodySegments);
    hRear.rotateX(Math.PI / 2);
    hRear.translate(0, 0, -0.0155);
    headParts.push(hRear);
    // Rear heatsink cooling fin ring
    const hFin = new THREE.TorusGeometry(0.0098, 0.0011, 6, bodySegments);
    hFin.translate(0, 0, -0.011);
    headParts.push(hFin);
    // Main optical barrel (z: -0.010 .. +0.014)
    const hBarrel = new THREE.CylinderGeometry(0.0114, 0.0105, 0.024, bodySegments);
    hBarrel.rotateX(Math.PI / 2);
    hBarrel.translate(0, 0, 0.002);
    headParts.push(hBarrel);
    // Front optical bezel collar (z: +0.0215)
    const hBezel = new THREE.TorusGeometry(0.0118, 0.0012, isMobileScene ? 5 : 8, bodySegments);
    hBezel.translate(0, 0, 0.0215);
    headParts.push(hBezel);
    const sharedHeadGeo = mergeStaticParts(headParts);

    // Deep recessed front snoot hood + dark matte domed rear heatsink cap
    const snootGeo = new THREE.CylinderGeometry(0.0119, 0.0113, 0.008, bodySegments, 1, true);
    snootGeo.rotateX(Math.PI / 2);
    snootGeo.translate(0, 0, 0.018);
    const rearCapGeo = new THREE.SphereGeometry(0.0082, bodySegments, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
    rearCapGeo.rotateX(-Math.PI / 2);
    rearCapGeo.scale(1, 1, 0.45);
    rearCapGeo.translate(0, 0, -0.0208);

    // Recessed Fresnel lens disc facing +Z (FrontSide only — never z-fights or bleeds through back)
    const lensGeo = new THREE.CircleGeometry(0.0104, bodySegments);
    const fresnelLensTex = getFresnelLensTexture();

    // Realistic Volumetric Beam Geometry along +Z (only built for main scene; revealScene never lights them)
    const beamDist = 2.45;
    const beamWide = 0.148;
    const beamRadialSegs = isMobileScene ? 16 : 28;
    const beamHeightSegs = isMobileScene ? 8 : 14;
    const beamGeo = isMainScene
      ? new THREE.CylinderGeometry(0.0104, beamWide, beamDist, beamRadialSegs, beamHeightSegs, true)
      : null;
    if (beamGeo) {
      beamGeo.rotateX(-Math.PI / 2);
      beamGeo.translate(0, 0, beamDist / 2 + 0.0175);
    }

    // Shared billboard quad for optical lens glare & floor light pool
    const glareGeo = isMainScene ? new THREE.PlaneGeometry(1.0, 1.0) : null;
    const floorPoolGeo = isMainScene ? new THREE.PlaneGeometry(1.0, 1.0) : null;
    const floorPoolTex = isMainScene ? getFloorPoolTexture() : null;

    // Collect static outrigger clamps across all 20 perimeter positions into 1 merged mesh
    const clampParts = [];
    const OUTRIGGER_DIST = 0.016;
    const PERIMETER_PIVOT_Y = -0.029;

    // Phase 1/2 aim angles (mechanical Pan around Y, Elevation around X; +Z forward)
    const PERIMETER_START_ELEV = -1.04; // ~-60° downward stage cone framing the PCB
    const PERIMETER_END_ELEV = 0.14;    // ~+8° outward-upward concert crown (waves +3°..+13°, clearly frames upper stage)
    const PERIMETER_SWIRL_PAN = -1.15;  // ~-66° tangential swirl in Phase 1

    for (let i = 0; i < spotConfigs.length; i++) {
      const cfg = spotConfigs[i];
      const isCorner = Math.abs(cfg.x) > half - 0.01 && Math.abs(cfg.z) > half - 0.01;
      const colorIdx = i % 3;
      const color = colors[colorIdx];

      // Outward unit normal from truss perimeter so moving heads clear the truss rails cleanly at all elevations
      let nx = 0;
      let nz = 0;
      if (Math.abs(cfg.x) > half - 0.005) nx = Math.sign(cfg.x);
      if (Math.abs(cfg.z) > half - 0.005) nz = Math.sign(cfg.z);
      const nLen = Math.hypot(nx, nz) || 1;
      nx /= nLen;
      nz /= nLen;

      const mountX = cfg.x + nx * OUTRIGGER_DIST;
      const mountY = trussY - 0.02;
      const mountZ = cfg.z + nz * OUTRIGGER_DIST;
      const outPan = Math.atan2(cfg.x, cfg.z);

      // Static C-clamp collar on rail + horizontal outrigger bar connecting rail to pan base
      const cCollar = new THREE.CylinderGeometry(0.0085, 0.0085, 0.011, 8);
      if (Math.abs(cfg.z) > half - 0.005 && Math.abs(cfg.x) < half - 0.005) {
        cCollar.rotateZ(Math.PI / 2);
      } else if (Math.abs(cfg.x) > half - 0.005 && Math.abs(cfg.z) < half - 0.005) {
        cCollar.rotateX(Math.PI / 2);
      }
      cCollar.translate(cfg.x, mountY, cfg.z);
      clampParts.push(cCollar);

      const cArm = new THREE.BoxGeometry(0.006, 0.0045, OUTRIGGER_DIST + 0.004);
      cArm.rotateY(Math.atan2(nx, nz));
      cArm.translate(cfg.x + nx * (OUTRIGGER_DIST * 0.5), mountY, cfg.z + nz * (OUTRIGGER_DIST * 0.5));
      clampParts.push(cArm);

      // Fixture assembly at outrigger tip
      const fixtureGroup = new THREE.Group();
      fixtureGroup.position.set(mountX, mountY, mountZ);

      const panGroup = new THREE.Group();
      fixtureGroup.add(panGroup);

      if (sharedYokeGeo) {
        panGroup.add(new THREE.Mesh(sharedYokeGeo, clampMat));
      } else {
        for (const yg of yokeParts) panGroup.add(new THREE.Mesh(yg, clampMat));
      }

      const headGroup = new THREE.Group();
      headGroup.position.y = PERIMETER_PIVOT_Y;
      panGroup.add(headGroup);

      if (sharedHeadGeo) {
        headGroup.add(new THREE.Mesh(sharedHeadGeo, bodyMat));
      } else {
        for (const hg of headParts) headGroup.add(new THREE.Mesh(hg, bodyMat));
      }
      headGroup.add(new THREE.Mesh(snootGeo, snootMat));
      headGroup.add(new THREE.Mesh(rearCapGeo, snootMat));

      // Recessed Fresnel lens (dark glass when OFF, illuminates smoothly with lightFade)
      const lensMat = new THREE.MeshStandardMaterial({
        color: 0x0f131b,
        metalness: 0.12,
        roughness: 0.14,
        envMapIntensity: 0.55,
        emissive: new THREE.Color(color),
        emissiveMap: fresnelLensTex,
        emissiveIntensity: 0.0,
        side: THREE.FrontSide
      });
      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.z = 0.0148;
      headGroup.add(lens);

      const baseBeamIntensity = isCorner ? 0.48 : 0.36;
      let beamMat = null;
      let glareMat = null;
      if (isMainScene) {
        // Photorealistic GLSL volumetric stage beam (FrontSide Fresnel edge falloff + soft floor fade)
        beamMat = createStageBeamMaterial(color, baseBeamIntensity, FLOOR_Y);
        const beamMesh = new THREE.Mesh(beamGeo, beamMat);
        beamMesh.renderOrder = 10;
        headGroup.add(beamMesh);

        // View-angle-responsive optical aperture glare at the snoot mouth
        glareMat = createLensGlareMaterial(color, isCorner ? 0.072 : 0.058, isCorner ? 1.02 : 0.84);
        const glareMesh = new THREE.Mesh(glareGeo, glareMat);
        glareMesh.position.z = 0.0205;
        glareMesh.renderOrder = 12;
        headGroup.add(glareMesh);
      }

      // Initialize pose: Phase 1 downward cone for main scene; settled crown (unlit) for reveal scene
      const startPan = outPan + PERIMETER_SWIRL_PAN;
      const endPan = outPan;
      panGroup.rotation.y = isMainScene ? startPan : endPan;
      headGroup.rotation.x = isMainScene ? -PERIMETER_START_ELEV : -PERIMETER_END_ELEV;

      targetScene.add(fixtureGroup);

      // Dynamic elliptical floor spotlight pool (projects softly on metallic floor while aimed downward)
      let floorPool = null;
      if (isMainScene) {
        const poolMat = new THREE.MeshBasicMaterial({
          color: color,
          map: floorPoolTex,
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: true
        });
        floorPool = new THREE.Mesh(floorPoolGeo, poolMat);
        floorPool.rotation.order = 'YXZ';
        floorPool.rotation.x = -Math.PI / 2;
        floorPool.position.y = FLOOR_Y + 0.0013;
        floorPool.renderOrder = 4;
        floorPool.visible = false;
        targetScene.add(floorPool);

        stageSpots.push({
          isCenter: false,
          panGroup: panGroup,
          head: headGroup,
          lensMat: lensMat,
          beamMat: beamMat,
          glareMat: glareMat,
          floorPool: floorPool,
          baseIntensity: baseBeamIntensity,
          pivotX: mountX,
          pivotY: mountY + PERIMETER_PIVOT_Y,
          pivotZ: mountZ,
          srcX: cfg.x,
          srcZ: cfg.z,
          startPan: startPan,
          endPan: endPan,
          startElev: PERIMETER_START_ELEV,
          endElev: PERIMETER_END_ELEV
        });
      }
    }

    const mergedClampsGeo = mergeStaticParts(clampParts);
    if (mergedClampsGeo) {
      targetScene.add(new THREE.Mesh(mergedClampsGeo, clampMat));
    } else {
      for (const cg of clampParts) targetScene.add(new THREE.Mesh(cg, clampMat));
    }

    // ── Center Crown Spotlight Mounted Atop Crossbar Intersection ──
    const centerGroup = new THREE.Group();
    centerGroup.position.set(0, trussY, 0);

    const cPanGroup = new THREE.Group();
    centerGroup.add(cPanGroup);

    // Upward-reaching powder-coated U-yoke resting cleanly atop the diagonal crossbars
    const cYokeParts = [];
    const cbBase = new THREE.CylinderGeometry(0.0155, 0.0165, 0.005, 16);
    cbBase.translate(0, 0.0085, 0);
    cYokeParts.push(cbBase);
    const cbArmL = new THREE.BoxGeometry(0.0028, 0.044, 0.0095);
    cbArmL.translate(-0.0148, 0.0315, 0);
    cYokeParts.push(cbArmL);
    const cbArmR = new THREE.BoxGeometry(0.0028, 0.044, 0.0095);
    cbArmR.translate(0.0148, 0.0315, 0);
    cYokeParts.push(cbArmR);
    const cbCapL = new THREE.CylinderGeometry(0.0038, 0.0038, 0.0036, 8);
    cbCapL.rotateZ(Math.PI / 2);
    cbCapL.translate(-0.0156, 0.052, 0);
    cYokeParts.push(cbCapL);
    const cbCapR = new THREE.CylinderGeometry(0.0038, 0.0038, 0.0036, 8);
    cbCapR.rotateZ(Math.PI / 2);
    cbCapR.translate(0.0156, 0.052, 0);
    cYokeParts.push(cbCapR);
    const mergedCenterYoke = mergeStaticParts(cYokeParts);
    if (mergedCenterYoke) {
      cPanGroup.add(new THREE.Mesh(mergedCenterYoke, clampMat));
    } else {
      for (const cyg of cYokeParts) cPanGroup.add(new THREE.Mesh(cyg, clampMat));
    }

    const cHeadGroup = new THREE.Group();
    cHeadGroup.position.y = 0.052;
    cPanGroup.add(cHeadGroup);

    if (sharedHeadGeo) {
      cHeadGroup.add(new THREE.Mesh(sharedHeadGeo, bodyMat));
    } else {
      for (const hg of headParts) cHeadGroup.add(new THREE.Mesh(hg, bodyMat));
    }
    cHeadGroup.add(new THREE.Mesh(snootGeo, snootMat));
    cHeadGroup.add(new THREE.Mesh(rearCapGeo, snootMat));

    const cLensMat = new THREE.MeshStandardMaterial({
      color: 0x0f131b,
      metalness: 0.12,
      roughness: 0.14,
      envMapIntensity: 0.55,
      emissive: new THREE.Color(0xf7faff),
      emissiveMap: fresnelLensTex,
      emissiveIntensity: 0.0,
      side: THREE.FrontSide
    });
    const cLens = new THREE.Mesh(lensGeo, cLensMat);
    cLens.position.z = 0.0148;
    cHeadGroup.add(cLens);

    let cBeamMat = null;
    let cGlareMat = null;
    if (isMainScene) {
      cBeamMat = createStageBeamMaterial(0xf7faff, 0.44, FLOOR_Y);
      const cBeam = new THREE.Mesh(beamGeo, cBeamMat);
      cBeam.renderOrder = 10;
      cHeadGroup.add(cBeam);

      cGlareMat = createLensGlareMaterial(0xf7faff, 0.068, 0.98);
      const cGlare = new THREE.Mesh(glareGeo, cGlareMat);
      cGlare.position.z = 0.0205;
      cGlare.renderOrder = 12;
      cHeadGroup.add(cGlare);
    }

    // Center beacon starts angled cleanly above the truss (+26°) so it never clips its own base or crossbars,
    // then spirals smoothly upward 1.25 turns to straight UP (+90°) during Phase 2.
    const CENTER_START_PAN = Math.PI * 0.75;
    const CENTER_END_PAN = CENTER_START_PAN + Math.PI * 2.5;
    const CENTER_START_ELEV = 0.45; // +26°
    const CENTER_END_ELEV = Math.PI * 0.5; // +90° straight up

    cPanGroup.rotation.y = isMainScene ? CENTER_START_PAN : CENTER_END_PAN;
    cHeadGroup.rotation.x = isMainScene ? -CENTER_START_ELEV : -CENTER_END_ELEV;

    targetScene.add(centerGroup);

    if (isMainScene) {
      stageSpots.push({
        isCenter: true,
        panGroup: cPanGroup,
        head: cHeadGroup,
        lensMat: cLensMat,
        beamMat: cBeamMat,
        glareMat: cGlareMat,
        floorPool: null,
        baseIntensity: 0.30,
        pivotX: 0,
        pivotY: trussY + 0.052,
        pivotZ: 0,
        srcX: 0,
        srcZ: 0,
        startPan: CENTER_START_PAN,
        endPan: CENTER_END_PAN,
        startElev: CENTER_START_ELEV,
        endElev: CENTER_END_ELEV
      });

      // Sort perimeter lights TRUE counter-clockwise from above, starting at Front-Left (-half, +half).
      // Why: Intro camera sweeps left->right (CCW orbit around Y), which makes the truss appear to rotate
      // clockwise on screen (front rail drifts right->left, back rail drifts left->right).
      // Chasing lights CCW from Front-Left -> Front-Right -> Back-Right -> Back-Left runs strictly
      // counter-current to the camera's apparent truss motion on every rail, making sequential ignition
      // immediately legible from the very first light. Center beacon always ignites last.
      const TAU = Math.PI * 2;
      const startShift = Math.PI / 4 + 0.001; // places Front-Left (-half, +half) cleanly at key ≈ 0
      stageSpots.sort((a, b) => {
        if (a.isCenter) return 1;
        if (b.isCenter) return -1;
        const keyA = (Math.atan2(a.srcX, a.srcZ) + startShift + TAU) % TAU;
        const keyB = (Math.atan2(b.srcX, b.srcZ) + startShift + TAU) % TAU;
        return keyA - keyB;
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
      if (isArmiPage || prefersReducedMotion) {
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

    // Remove reveal canvas and defer context teardown until after fade-out
    // so main-scene Frame 1 never stalls waiting on WebGL context #2 disposal.
    if (revealCanvas && revealCanvas.parentNode) {
      revealCanvas.style.pointerEvents = 'none';
      revealCanvas.style.opacity = '0';
      setTimeout(() => {
        if (revealRenderer) revealRenderer.dispose();
        if (revealCanvas.parentNode) revealCanvas.parentNode.removeChild(revealCanvas);
      }, 420);
    } else if (revealRenderer) {
      revealRenderer.dispose();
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

    introCamElapsed = 0;
    lightIntroElapsed = 0;
    _pcb3dLastTime = 0;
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
  function updateIntroFlight(dtSec) {
    if (!introCamRunning) return;
    introCamElapsed += dtSec * 1000;
    const k = Math.min(introCamElapsed / INTRO_CAM_DURATION, 1);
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

  // Lens-shift the 3D framing upward slightly on desktop/tablet where the title/CTA UI overlays
  // the bottom of the tall stage canvas, while keeping OrbitControls centered cleanly on the PCB.
  function applyCameraViewOffset() {
    if (!camera || !container) return;
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    if (window.innerWidth > 768) {
      camera.setViewOffset(w, h, 0, Math.round(h * 0.055), w, h);
    } else {
      camera.clearViewOffset();
    }
  }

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
    applyCameraViewOffset();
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

    const now = performance.now();
    const time = now * 0.001;
    // Frame 1 starts at dt = 0 so both the intro camera flight and sequential spotlight ignition
    // begin cleanly at t = 0 and never skip frames if GPU/context cleanup stalls Frame 1.
    const dt = _pcb3dLastTime ? Math.min((now - _pcb3dLastTime) / 1000, 0.05) : 0;
    _pcb3dLastTime = now;

    controls.update();
    // Prevent panning or orbiting below the floor plane so the floor never clips the PCB
    if (controls.target.y < FLOOR_Y + 0.03) {
      controls.target.y = FLOOR_Y + 0.03;
    }
    if (camera.position.y < FLOOR_Y + 0.02) {
      camera.position.y = FLOOR_Y + 0.02;
    }
    updateIntroFlight(dt); // 컨트롤이 계산한 위치를 인트로 비행 경로로 덮어씀

    if (pcbModel) {
      lightIntroElapsed += dt;
      const introElapsed = lightIntroElapsed; // clamped frame-time in seconds

      // Phase 1: Sequential Turn-On (0.0 to 2.0 seconds) with short, crisp warm-up fade per fixture
      const phase1Duration = 2.0;
      const perimeterCount = Math.max(stageSpots.length - 1, 1);

      // Phase 2: Simultaneous DMX Pan/Tilt Sweep-Up (2.0 to 3.5 seconds)
      const phase2Duration = 1.5;
      const swingElapsed = Math.max(introElapsed - phase1Duration, 0);
      const swingProgress = Math.min(Math.max(swingElapsed / phase2Duration, 0), 1);
      const ease = 1 - Math.pow(1 - swingProgress, 4);

      // Phase 3: Gentle Traveling Stage Wave (starts smoothly after Phase 2 settles at 3.5s)
      const idleElapsed = Math.max(introElapsed - (phase1Duration + phase2Duration), 0);
      const rawIdle = prefersReducedMotion ? 0 : Math.min(idleElapsed / 1.4, 1);
      const idleBlend = rawIdle * rawIdle * (3 - 2 * rawIdle);

      // Subtle synchronized stage power-up boost on the key spotlight (85% -> 100%)
      if (stageKeySpot) {
        const stagePower = Math.min(Math.max(introElapsed / phase1Duration, 0), 1);
        stageKeySpot.intensity = 5.5 + 1.0 * (stagePower * stagePower * (3 - 2 * stagePower));
      }

      pcbModel.position.y = homeModelY + Math.sin(time * 1.2) * 0.005;
      if (turntableGroup) {
        turntableGroup.rotation.y += 0.18 * dt; // 바닥 원판과 PCB가 함께 회전 (시간 기반)
      }

      // ── Stage Spotlights: mechanical pan/tilt sweep + short crisp sequential ignition ──
      const BEAM_DIST = 2.45;
      const BEAM_R_TOP = 0.0104;
      const BEAM_R_BOT = 0.148;

      for (let i = 0; i < stageSpots.length; i++) {
        const s = stageSpots[i];

        // Mechanical Pan (Y) + Tilt (-X) interpolation (zero gimbal lock, zero yoke/truss clipping)
        let curPan, curElev;
        if (s.isCenter) {
          const centerSwingProgress = Math.min(swingProgress / 0.6, 1.0);
          const centerEase = 1 - Math.pow(1 - centerSwingProgress, 4);
          curPan = s.startPan + (s.endPan - s.startPan) * centerEase;
          curElev = s.startElev + (s.endElev - s.startElev) * centerEase;
          if (idleBlend > 0) {
            // Subtle slow zenith precession (~0°..3° tilt) for the top crown beacon
            curPan += idleElapsed * 0.55;
            curElev -= (0.052 * (0.5 + 0.5 * Math.sin(idleElapsed * 1.0))) * idleBlend;
          }
        } else {
          curPan = s.startPan + (s.endPan - s.startPan) * ease;
          curElev = s.startElev + (s.endElev - s.startElev) * ease;
          if (idleBlend > 0) {
            // Smooth 2-crest traveling wave around the square truss (±4.9° tilt, ±4.3° Lissajous pan)
            const wavePhase = (i / perimeterCount) * Math.PI * 4;
            const elevWave = Math.sin(idleElapsed * 1.15 - wavePhase) * 0.085;
            const panWave = Math.cos(idleElapsed * 0.85 - wavePhase * 0.5) * 0.075;
            curElev += elevWave * idleBlend;
            curPan += panWave * idleBlend;
          }
        }

        s.panGroup.rotation.y = curPan;
        s.head.rotation.x = -curElev;

        // Short crisp fade-in per light:
        // - 20 perimeter spots stagger across 0.00s..1.56s (~82ms apart), each fading in over 0.22s
        // - Center beacon ignites last over 1.74s..2.00s (0.26s) right before Phase 2 sweep
        let lightFade;
        if (s.isCenter) {
          const raw = Math.min(Math.max((introElapsed - 1.74) / 0.26, 0), 1);
          lightFade = raw * raw * (3 - 2 * raw);
        } else {
          const fadeSec = 0.22;
          const startSec = (i / Math.max(perimeterCount - 1, 1)) * 1.56;
          const raw = Math.min(Math.max((introElapsed - startSec) / fadeSec, 0), 1);
          lightFade = raw * raw * (3 - 2 * raw);
        }

        // Synchronize recessed Fresnel lens, volumetric shaft, optical aperture glare & floor light pool
        if (s.lensMat) {
          s.lensMat.emissiveIntensity = 3.0 * lightFade;
        }
        if (s.beamMat && s.beamMat.uniforms) {
          s.beamMat.uniforms.uFade.value = lightFade;
          s.beamMat.uniforms.uTime.value = time;
        }
        if (s.glareMat && s.glareMat.uniforms) {
          s.glareMat.uniforms.uFade.value = lightFade;
        }

        // Project realistic soft elliptical light pool onto the turntable floor when aimed downward
        if (s.floorPool) {
          const cosE = Math.cos(curElev);
          const dy = Math.sin(curElev);
          if (lightFade > 0.005 && dy < -0.08) {
            const dx = Math.sin(curPan) * cosE;
            const dz = Math.cos(curPan) * cosE;
            const hitDist = (FLOOR_Y - s.pivotY) / dy;
            const hitX = s.pivotX + dx * hitDist;
            const hitZ = s.pivotZ + dz * hitDist;
            const rFloor = Math.hypot(hitX, hitZ);
            if (hitDist > 0.05 && rFloor < 1.35) {
              const beamRadius = BEAM_R_TOP + (BEAM_R_BOT - BEAM_R_TOP) * Math.min(hitDist / BEAM_DIST, 1);
              const minorDiam = beamRadius * 4.4;
              const stretch = 1.0 / Math.max(0.32, -dy);
              const edgeFade = 1.0 - Math.max(0, Math.min(1, (rFloor - 0.78) / 0.57));
              const angleFade = Math.min(1, (-dy - 0.08) / 0.30);
              s.floorPool.visible = true;
              s.floorPool.position.set(hitX, FLOOR_Y + 0.0013, hitZ);
              s.floorPool.rotation.y = curPan;
              s.floorPool.scale.set(minorDiam, minorDiam * stretch, 1);
              s.floorPool.material.opacity = lightFade * angleFade * edgeFade * 0.28;
            } else {
              s.floorPool.visible = false;
            }
          } else {
            s.floorPool.visible = false;
          }
        }
      }

      // ── ARMI PCB LED Animation (shared module) ──
      if (armiState && typeof ArmiPcbEnhance !== 'undefined') {
        ArmiPcbEnhance.animate(armiState, time, introElapsed);
      }

      // ── Update CAD/Radar Grid subtle pulse clock when active ──
      if (gridFloor && gridFloor.visible && gridFloor.material && gridFloor.material.uniforms) {
        gridFloor.material.uniforms.uTime.value = time;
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

  function createObsidianMirrorFloor(segments, lowEnd) {
    const geo = new THREE.CircleGeometry(2.4, segments);

    // Fallback glossy dark radial floor if THREE.Reflector is unavailable
    if (typeof THREE.Reflector === 'undefined') {
      const fallbackMat = new THREE.ShaderMaterial({
        uniforms: {},
        vertexShader: `
          varying vec2 vLocalPos;
          void main() {
            vLocalPos = position.xy;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec2 vLocalPos;
          void main() {
            float r = length(vLocalPos);
            float alpha = pow(1.0 - smoothstep(0.22, 1.50, r), 1.45) * 0.90;
            if (alpha <= 0.003) discard;
            vec3 col = vec3(0.025, 0.030, 0.048) + vec3(0.015, 0.025, 0.030) * exp(-r * r * 3.5);
            gl_FragColor = vec4(col, alpha);
          }
        `,
        transparent: true,
        depthWrite: true
      });
      const fallbackMesh = new THREE.Mesh(geo, fallbackMat);
      fallbackMesh.rotation.x = -Math.PI / 2;
      fallbackMesh.position.y = FLOOR_Y;
      fallbackMesh.renderOrder = 1;
      return fallbackMesh;
    }

    const obsidianShader = {
      name: 'ObsidianMirrorShader',
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null }
      },
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 vUv;
        varying vec2 vLocalPos;
        varying vec3 vWorldPos;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() {
          vUv = textureMatrix * vec4(position, 1.0);
          vLocalPos = position.xy;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: `
        uniform vec3 color;
        uniform sampler2D tDiffuse;
        varying vec4 vUv;
        varying vec2 vLocalPos;
        varying vec3 vWorldPos;
        #include <logdepthbuf_pars_fragment>
        void main() {
          #include <logdepthbuf_fragment>
          float r = length(vLocalPos);
          // Seamless radial dissolve into dark page background (no circular saucer horizon)
          float edge = 1.0 - smoothstep(0.22, 1.55, r);
          float alpha = pow(edge, 1.45) * 0.94;
          if (alpha <= 0.003) discard;

          // Subtle 5-tap satin obsidian micro-blur on the live reflection
          vec2 uv = vUv.xy / max(vUv.w, 1e-4);
          float off = 0.0018;
          vec3 refl = texture2D(tDiffuse, uv).rgb * 0.40
                    + texture2D(tDiffuse, uv + vec2( off,  off)).rgb * 0.15
                    + texture2D(tDiffuse, uv + vec2(-off,  off)).rgb * 0.15
                    + texture2D(tDiffuse, uv + vec2( off, -off)).rgb * 0.15
                    + texture2D(tDiffuse, uv + vec2(-off, -off)).rgb * 0.15;

          // Physical grazing-angle Fresnel boost on dark polished stone/glass
          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndv = clamp(abs(V.y), 0.0, 1.0);
          float fresnel = mix(0.26, 0.68, pow(1.0 - ndv, 2.0));

          // Deep obsidian studio floor base + gentle center ambient pool
          float centerGlow = exp(-r * r * 3.6);
          vec3 obsidian = vec3(0.014, 0.017, 0.028) + vec3(0.009, 0.016, 0.022) * centerGlow;
          // Attenuate reflection slightly toward outer fade so bright sky beams melt out naturally
          float reflMask = 1.0 - smoothstep(0.45, 1.38, r);
          vec3 col = obsidian + refl * color * fresnel * (0.35 + 0.65 * reflMask);

          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    };

    const texRes = lowEnd ? 512 : 1024;
    const mirror = new THREE.Reflector(geo, {
      clipBias: 0.004,
      textureWidth: texRes,
      textureHeight: texRes,
      color: 0xaab4c6,
      shader: obsidianShader
    });
    mirror.material.transparent = true;
    mirror.material.depthWrite = true;
    mirror.material.dithering = true;
    mirror.rotation.x = -Math.PI / 2;
    mirror.position.y = FLOOR_Y;
    mirror.renderOrder = 1;
    return mirror;
  }

  function createCadGridFloor(segments) {
    const geo = new THREE.CircleGeometry(2.6, segments);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0.0 },
        uReducedMotion: { value: prefersReducedMotion ? 1.0 : 0.0 },
        uBaseAlpha: { value: 1.0 },
        uLineGain: { value: 1.0 }
      },
      vertexShader: `
        varying vec2 vLocalPos;
        void main() {
          vLocalPos = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uReducedMotion;
        uniform float uBaseAlpha;
        uniform float uLineGain;
        varying vec2 vLocalPos;
        void main() {
          float r = length(vLocalPos);
          // Seamless fade into dark void — zero hard saucer edge
          float baseAlpha = pow(1.0 - smoothstep(0.18, 1.48, r), 1.55) * 0.88 * uBaseAlpha;
          float gridMask = pow(1.0 - smoothstep(0.10, 1.22, r), 1.35);
          if (baseAlpha <= 0.003 && gridMask <= 0.003) discard;

          // Ultra-fine screen-space anti-aliased Cartesian micro-grid (0.055m) & major CAD grid (0.22m)
          vec2 subCoord = vLocalPos / 0.055;
          vec2 subDist = abs(fract(subCoord - 0.5) - 0.5) / max(fwidth(subCoord), vec2(1e-4));
          float subLine = 1.0 - min(min(subDist.x, subDist.y), 1.0);

          vec2 majCoord = vLocalPos / 0.22;
          vec2 majDist = abs(fract(majCoord - 0.5) - 0.5) / max(fwidth(majCoord), vec2(1e-4));
          float majLine = 1.0 - min(min(majDist.x, majDist.y), 1.0);

          // Crisp engineering '+' crosshair marks at major intersections
          vec2 cellPos = abs(fract(majCoord + 0.5) - 0.5);
          float crossH = step(cellPos.x, 0.11) * (1.0 - smoothstep(0.0, 1.35, majDist.y));
          float crossV = step(cellPos.y, 0.11) * (1.0 - smoothstep(0.0, 1.35, majDist.x));
          float crossMark = max(crossH, crossV);

          // Two razor-thin 1px tactical radar range rings + 30° degree ticks on inner ring
          float dr = max(fwidth(r), 1e-4);
          float ring1 = 1.0 - smoothstep(0.0, 1.35, abs(r - 0.195) / dr);
          float ring2 = 1.0 - smoothstep(0.0, 1.35, abs(r - 0.420) / dr);

          float ang = atan(vLocalPos.y, vLocalPos.x);
          float tickCoord = ang / (3.14159265 / 6.0); // 12 ticks (every 30°)
          float tickDist = abs(fract(tickCoord - 0.5) - 0.5) / max(fwidth(tickCoord), 1e-4);
          float tickBand = smoothstep(0.183, 0.186, r) * (1.0 - smoothstep(0.204, 0.207, r));
          float ticks = (1.0 - min(tickDist, 1.0)) * tickBand;

          // Subtle orthogonal crosshair axes outside PCB core
          float axX = (1.0 - smoothstep(0.0, 1.25, abs(vLocalPos.y) / max(fwidth(vLocalPos.y), 1e-4)))
                    * (1.0 - smoothstep(0.24, 0.88, r));
          float axY = (1.0 - smoothstep(0.0, 1.25, abs(vLocalPos.x) / max(fwidth(vLocalPos.x), 1e-4)))
                    * (1.0 - smoothstep(0.24, 0.88, r));
          float axes = max(axX, axY) * smoothstep(0.11, 0.195, r);

          // Ultra-subtle slow A.RM.I telemetry radar pulse (disabled under reduced-motion)
          float sweepR = fract(uTime * 0.13) * 0.72;
          float pulse = exp(-pow((r - sweepR) * 26.0, 2.0))
                      * (1.0 - smoothstep(0.45, 0.72, sweepR))
                      * (1.0 - uReducedMotion);

          // Restrained dark matte editorial palette (or transparent laser-etched lines in hybrid mode)
          vec3 lineCol = vec3(0.0);
          lineCol += vec3(0.32, 0.42, 0.56) * subLine * 0.11;
          lineCol += vec3(0.30, 0.58, 0.54) * (majLine * 0.16 + crossMark * 0.28);
          lineCol += vec3(0.0, 0.90, 0.63) * (ring1 * 0.34 + ring2 * 0.16 + ticks * 0.38 + axes * 0.14);
          lineCol += vec3(0.0, 0.90, 0.63) * pulse * 0.08;
          lineCol *= gridMask * uLineGain;

          float lineAlpha = (subLine * 0.07 + majLine * 0.14 + crossMark * 0.22 + ring1 * 0.34 + ring2 * 0.15 + ticks * 0.32 + axes * 0.11 + pulse * 0.09) * gridMask * uLineGain;
          float alpha = clamp(baseAlpha + lineAlpha, 0.0, 0.94);
          if (alpha <= 0.003) discard;

          // In hybrid mode (uBaseAlpha == 0), normalize RGB by lineAlpha so etched hairlines stay vivid without dark haloing
          vec3 bgCol = vec3(0.022, 0.026, 0.042);
          vec3 col = mix(lineCol / max(lineAlpha, 0.05), bgCol + lineCol, uBaseAlpha);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: true,
      dithering: true
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = FLOOR_Y;
    mesh.renderOrder = 1;
    mesh.visible = false;
    return mesh;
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

  function mergeStaticParts(geometries) {
    if (typeof THREE.mergeGeometries !== 'function' || !geometries || geometries.length === 0) {
      return null;
    }
    const normalized = geometries.map((raw) => {
      const g = raw.index ? raw.toNonIndexed() : raw.clone();
      for (const attr of Object.keys(g.attributes)) {
        if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
          g.deleteAttribute(attr);
        }
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) {
        const count = g.attributes.position.count;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }
      return g;
    });
    const merged = THREE.mergeGeometries(normalized, false);
    normalized.forEach((g) => g.dispose());
    if (merged) {
      geometries.forEach((g) => g.dispose());
    }
    return merged;
  }

  function getFresnelLensTexture() {
    if (sharedFresnelLensTex) return sharedFresnelLensTex;
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    const half = size / 2;

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);

    // Hot optical core fading radially toward outer bevel
    const g = ctx.createRadialGradient(half, half, 2, half, half, half);
    g.addColorStop(0.0, '#ffffff');
    g.addColorStop(0.32, '#f2f2f2');
    g.addColorStop(0.65, '#9a9a9a');
    g.addColorStop(0.88, '#383838');
    g.addColorStop(1.0, '#000000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    // Subtle concentric Fresnel prism grooves
    ctx.lineWidth = 1.5;
    for (let r = 14; r < half - 4; r += 9) {
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.beginPath();
      ctx.arc(half, half, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.beginPath();
      ctx.arc(half, half, r + 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    sharedFresnelLensTex = new THREE.CanvasTexture(c);
    sharedFresnelLensTex.colorSpace = THREE.SRGBColorSpace;
    return sharedFresnelLensTex;
  }

  function getFloorPoolTexture() {
    if (sharedFloorPoolTex) return sharedFloorPoolTex;
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    const half = size / 2;
    const g = ctx.createRadialGradient(half, half, 1, half, half, half);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    g.addColorStop(0.28, 'rgba(255, 255, 255, 0.55)');
    g.addColorStop(0.62, 'rgba(255, 255, 255, 0.14)');
    g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    sharedFloorPoolTex = new THREE.CanvasTexture(c);
    sharedFloorPoolTex.colorSpace = THREE.SRGBColorSpace;
    return sharedFloorPoolTex;
  }

  function createStageBeamMaterial(hexColor, intensity, floorY) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(hexColor) },
        uIntensity: { value: intensity },
        uFade: { value: 0.0 },
        uFloorY: { value: floorY },
        uTime: { value: 0.0 }
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec3 vBeamAxis;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vBeamAxis = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uIntensity;
        uniform float uFade;
        uniform float uFloorY;
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec3 vBeamAxis;
        void main() {
          if (uFade <= 0.001) discard;
          // t = 0 at lens mouth, t = 1 at far end of beam
          float t = clamp(1.0 - vUv.y, 0.0, 1.0);

          // Analytical smooth aperture entry + physical inverse-square atmospheric decay + clean far-tip zero
          float nearFade = smoothstep(0.0, 0.022, t);
          float farFade = smoothstep(1.0, 0.58, t);
          float distFalloff = pow(1.0 - t, 2.15) * farFade / (1.0 + t * 2.55);
          float axial = nearFade * distFalloff;

          // View-dependent Fresnel soft edge + tight collimated hot core (eliminates hard cone edges)
          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float softEdge = pow(ndv, 2.35);
          float hotCore = pow(ndv, 5.2) * exp(-t * 3.0);

          // Dissolve cylinder wall when viewed obliquely/head-on so far open rim never forms an outline artifact
          float axisAlign = abs(dot(normalize(vBeamAxis), V));
          float angleFade = 1.0 - smoothstep(0.55, 0.88, axisAlign);

          // Softly dissolve beam right at the infinite stage floor plane (no razor-sharp depth cut)
          float rFloor = length(vWorldPos.xz);
          float onFloor = 1.0 - smoothstep(1.30, 1.58, rFloor);
          float floorClip = mix(1.0, smoothstep(uFloorY - 0.002, uFloorY + 0.036, vWorldPos.y), onFloor);

          // Ultra-subtle slow drifting stage haze shimmer
          float haze = 0.91 + 0.09 * sin(vWorldPos.y * 15.0 - uTime * 1.1 + vWorldPos.x * 10.0 + vWorldPos.z * 8.0)
                            * cos(vWorldPos.x * 8.5 + vWorldPos.z * 12.0 + uTime * 0.65);

          float profile = softEdge * 0.62 + hotCore * 0.82;
          float alpha = clamp(axial * profile * angleFade * floorClip * haze * uIntensity * uFade, 0.0, 0.86);
          if (alpha <= 0.001) discard;

          // Subtle filament warm-up tint during early ignition + hot white center spine
          float warmShift = (1.0 - smoothstep(0.0, 0.45, uFade)) * 0.28;
          vec3 baseCol = mix(uColor, vec3(1.0, 0.85, 0.66), warmShift);
          float coreRatio = hotCore / max(profile, 0.001);
          vec3 col = mix(baseCol, vec3(1.0), clamp(coreRatio * 0.55, 0.0, 0.65));

          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide
    });
  }

  function createLensGlareMaterial(hexColor, size, strength) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(hexColor) },
        uSize: { value: size },
        uStrength: { value: strength },
        uFade: { value: 0.0 }
      },
      vertexShader: `
        uniform float uSize;
        uniform float uFade;
        varying vec2 vUv;
        varying float vFacing;
        void main() {
          vUv = uv;
          vec3 centerWorld = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 beamDir = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
          vec3 toCam = normalize(cameraPosition - centerWorld);
          float facing = dot(beamDir, toCam);
          vFacing = facing;
          float sz = uSize * mix(0.62, 1.25, smoothstep(-0.1, 0.95, facing)) * (0.45 + 0.55 * uFade);
          vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 camUp    = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 worldPos = centerWorld + toCam * 0.004 + (camRight * position.x + camUp * position.y) * sz;
          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uStrength;
        uniform float uFade;
        varying vec2 vUv;
        varying float vFacing;
        void main() {
          if (uFade <= 0.001) discard;
          // Hidden when viewing the dark rear housing of the spotlight
          float vis = smoothstep(-0.10, 0.42, vFacing);
          if (vis <= 0.001) discard;
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r >= 1.0) discard;
          float core = exp(-r * r * 14.0);
          float halo = exp(-r * 3.8) * (1.0 - smoothstep(0.62, 1.0, r));
          float rayH = exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 3.2);
          float rayV = exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 3.2);
          float glint = (rayH + rayV * 0.65) * 0.24 * smoothstep(0.22, 0.95, vFacing);
          float alpha = clamp((core * 0.95 + halo * 0.42 + glint) * vis * uFade * uStrength, 0.0, 0.92);
          if (alpha <= 0.001) discard;
          vec3 col = mix(uColor, vec3(1.0), clamp(core * 0.85, 0.0, 1.0));
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending
    });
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
