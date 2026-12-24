/* pcb-gallery.js — PCB 3D Exhibition Hall
 * A majestic museum-style hall: mirror floor, colonnade, overhead lighting truss,
 * photorealistic volumetric spotlights (Fresnel lens, GLSL beams, optical glare,
 * floor light pools), hydraulic rising pedestals, and multi-cut cinematic intro.
 * Exhibit data is loaded from assets/data/pcb-models.yaml.
 *
 * Built to scale to MANY exhibits:
 *  - Hall geometry (arc radius, floor, pillars, gantry, fog, overview camera) is
 *    computed from the number of entries — add YAML entries, hall grows.
 *  - One shared real light rig follows the focused pedestal instead of
 *    per-pedestal real lights (forward renderer stays fast at any exhibit count).
 *  - GLB models are lazy-loaded (focused + neighbors only) with an LRU cap;
 *    evicted models are disposed and fall back to the hologram.
 */
(function () {
  const container = document.getElementById('pcb-hall-container');
  if (!container) return;

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function safeUrl(u) {
    const s = String(u == null ? '' : u).replace(/[\u0000-\u001F\u007F]/g, '').trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s) || /^(\/\/|\\)/.test(s)) return '';
    return s;
  }

  const hallEl = container.closest('.pcb-hall');
  const loadingEl = document.getElementById('pcb-hall-loading');
  const curtainEl = document.getElementById('pcb-hall-curtain');
  const infoEl = document.getElementById('pcb-exhibit-info');
  const dotsEl = document.getElementById('pcb-hall-dots');
  const prevBtn = document.getElementById('pcb-hall-prev');
  const nextBtn = document.getElementById('pcb-hall-next');
  const overviewBtn = document.getElementById('pcb-hall-overview');
  const replayBtn = document.getElementById('pcb-hall-replay');
  const skipBtn = document.getElementById('pcb-hall-skip');

  if (typeof THREE === 'undefined') {
    if (loadingEl) loadingEl.innerHTML = '<p>3D 라이브러리를 불러오지 못했습니다.</p>';
    return;
  }

  const isMobile = window.innerWidth <= 768 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const isLowEnd = isMobile ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
    (navigator.deviceMemory && navigator.deviceMemory <= 4);
  const prefersReducedMotion = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  let contextLost = false;
  let animRafId = 0;

  // ── Exhibit & stage lighting constants ──
  const PEDESTAL_TOP_Y = 1.41;       // top surface of pedestal
  const MODEL_Y = 2.05;              // resting height of exhibit center
  const MODEL_SIZE = 1.15;           // normalized max dimension of exhibits
  const LIFT_DEPTH = 1.62;           // underground resting depth before hydraulic rise
  const GANTRY_Y = 6.55;             // curved overhead box-truss lighting rail height
  const FIXTURE_MOUNT_Y = GANTRY_Y - 0.12; // bottom chord of gantry where yokes attach
  const FIXTURE_YOKE_DROP = 0.37;    // vertical drop from gantry clamp to optical head pivot
  const FIXTURE_PIVOT_Y = FIXTURE_MOUNT_Y - FIXTURE_YOKE_DROP; // ~6.06m
  const BEAM_DIST = 6.38;            // volumetric shaft reach from recessed lens past floor
  const BEAM_R_TOP = 0.136;          // matches recessed Fresnel lens aperture
  const BEAM_R_BOT = 1.48;           // museum spotlight cone radius near floor
  const BEAM_SWEEP_OFFSET = 0.23;    // ~13° outward DMX lock-on sweep during ignition
  const ACCENT = 0x00e5a0;
  const CHORD = 3.4;                 // distance between neighboring pedestals
  const MAX_SPREAD = Math.PI * 1.15; // pedestals never wrap further than ~207°
  const MAX_LOADED = isMobile ? 5 : 10; // LRU cap for simultaneously loaded GLBs

  // World clipping plane so pedestals emerge seamlessly from y = 0 (mirror floor seam)
  const floorClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.002);
  const noopRaycast = function () {};

  // ── Shared geometries, textures & loaders (avoid redundant allocations) ──
  let sharedGltfLoader = null;
  let sharedHoloOuterGeo = null;
  let sharedHoloInnerGeo = null;
  let sharedSpawnRingGeo = null;
  let sharedFresnelLensTex = null;
  let sharedFloorPoolTex = null;

  // ── Priority sequential load queue (prevents main-thread stall on startup) ──
  const loadQueue = [];
  let isLoadingModel = false;
  let bgLoadTimer = null;

  function scheduleIdle(fn, delayMs) {
    if (bgLoadTimer) clearTimeout(bgLoadTimer);
    bgLoadTimer = setTimeout(function () {
      bgLoadTimer = null;
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(function () { fn(); }, { timeout: 600 });
      } else {
        fn();
      }
    }, delayMs);
  }

  // ── Hall layout (computed from exhibit count in init) ──
  let ARC_STEP = 0.85;
  let ARC_RADIUS = 4.2;
  let HALL_R = 9;                    // mirror floor radius
  let PILLAR_R = 11.5;

  let scene, camera, renderer, controls;
  let ambientLight, hemiLight, fillLight;
  let pedestals = [];
  let rig = null;                    // shared real light rig { spot, spotTarget, frontKey, frontKeyTarget, rim, nSpots }
  let dust, dustVels = [];
  let loadedOrder = [];              // pedestal indices in load order (LRU)
  let centerIndex = 0;               // pedestal of the FIRST YAML entry (hall center)
  let currentIndex = -1;             // -1 = overview
  let camTween = null;
  let idleTimer = null;
  let isInView = true;
  let lastPortraitOverview = false;
  let lastT = 0;
  const clock = new THREE.Clock();

  // ── Multi-cut cinematic pedestal entrance state ──
  const intro = {
    active: false,
    elapsed: 0,
    totalDuration: 8.45,
    shots: [],
    lastShotIdx: -1,
    activeRigIdx: -1
  };
  const _tmpCamPos = new THREE.Vector3();
  const _tmpCamTgt = new THREE.Vector3();

  // ─────────────────────────────────────────────────────────────
  // Bootstrap: load exhibit data, then build the hall
  // ─────────────────────────────────────────────────────────────
  fetch('assets/data/pcb-models.yaml')
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    })
    .then(function (t) {
      if (typeof jsyaml === 'undefined') throw new Error('js-yaml library unavailable');
      const data = jsyaml.load(t);
      const entries = (data && data.models) ? data.models : [];
      init(entries);
    })
    .catch(function (err) {
      console.error('[PCB Hall] data load error:', err);
      if (loadingEl) loadingEl.innerHTML = '<p>전시 데이터를 불러오지 못했습니다.</p>';
    });

  function init(entries) {
    computeLayout(entries.length);

    // ── Renderer ──
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050509);
    scene.fog = new THREE.Fog(0x050509, HALL_R + 1, PILLAR_R * 2.3);

    camera = new THREE.PerspectiveCamera(
      45,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.05,
      PILLAR_R * 5
    );
    camera.position.set(0, HALL_R * 0.72, HALL_R + 4);

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isLowEnd,
        powerPreference: 'high-performance'
      });
    } catch (err) {
      console.error('[PCB Hall] WebGL init error:', err);
      if (loadingEl) loadingEl.innerHTML = '<p>이 브라우저에서는 WebGL 3D 전시관을 표시할 수 없습니다.</p>';
      return;
    }
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, isLowEnd ? 1.25 : 2));
    renderer.localClippingEnabled = true;

    let hallEnvMap = null;

    // Handle GPU context loss gracefully
    let ctxNotice = null;
    renderer.domElement.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      contextLost = true;
      if (animRafId) { cancelAnimationFrame(animRafId); animRafId = 0; }
      if (!ctxNotice) {
        ctxNotice = document.createElement('div');
        ctxNotice.style.cssText = 'position:absolute;inset:0;z-index:20;display:flex;align-items:center;justify-content:center;background:rgba(10,12,20,0.82);color:#f3f7ff;font-size:14px;font-weight:600;backdrop-filter:blur(6px);';
        ctxNotice.textContent = '3D 전시관 그래픽을 복구 중입니다…';
        container.appendChild(ctxNotice);
      }
    }, false);
    renderer.domElement.addEventListener('webglcontextrestored', function () {
      contextLost = false;
      if (hallEnvMap) {
        const oldRt = hallEnvMap.userData && hallEnvMap.userData._pmremRT;
        if (oldRt) oldRt.dispose();
        else hallEnvMap.dispose();
      }
      hallEnvMap = createHallEnvMap(renderer);
      scene.environment = hallEnvMap || null;
      if (ctxNotice) { ctxNotice.remove(); ctxNotice = null; }
      startLoop();
    }, false);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.dithering = true;
    renderer.shadowMap.enabled = !isMobile;
    renderer.shadowMap.type = isLowEnd ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Procedural museum dome IBL — brings metallic vias, solder pads, pins & gold pedestal trim to life
    hallEnvMap = createHallEnvMap(renderer);
    if (hallEnvMap) {
      scene.environment = hallEnvMap;
    }

    // ── Controls ──
    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 0.7;
    controls.maxDistance = Math.max(HALL_R + 7, HALL_R * 1.65);
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minPolarAngle = Math.PI * 0.08;
    controls.target.set(0, 2.0, 0);
    controls.autoRotate = false;
    controls.autoRotateSpeed = 0.5;

    // Wheel steps between exhibits (Shift+wheel zooms)
    initWheelNav();

    // Idle → slow majestic auto-orbit
    controls.addEventListener('start', function () {
      controls.autoRotate = false;
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(function () {
        if (!camTween && !intro.active) controls.autoRotate = true;
      }, 7000);
    });

    buildLighting();
    buildLightRig();
    buildHall();
    buildPedestals(entries);

    // Re-order pedestals spatially (left → right) so that index ±1 is a
    // physical neighbor — arrows, lazy-loading and the light rig all rely on it.
    // The first YAML entry sits at angle 0 (hall center) and gets initial focus.
    pedestals.sort(function (a, b) { return a.angle - b.angle; });
    centerIndex = pedestals.findIndex(function (p) { return p.angle === 0; });
    if (centerIndex < 0) centerIndex = 0;

    // Build curved overhead box-truss gantry & photorealistic moving-head spotlight fixtures
    // after spatial sorting so color temperatures and intro stagger align symmetrically around center.
    if (pedestals.length) {
      buildLightGantry();
      attachSpotlightRigs();
      assignIntroSchedule();
    }

    // Prioritize loading the center exhibit FIRST so Shot 3's hero reveal has the real
    // A.RM.I board ready; remaining exhibits stagger in smoothly without stalling frames.
    if (pedestals.length) {
      const centerPed = pedestals[centerIndex];
      const centerHasModel = !!(centerPed && !centerPed.entry.placeholder && centerPed.entry.model);
      enqueueLoad(centerIndex, true);
      const others = [];
      for (let pi = 0; pi < pedestals.length; pi++) {
        if (pi === centerIndex) continue;
        const p = pedestals[pi];
        if (!p.entry.placeholder && p.entry.model) others.push(pi);
      }
      others.sort(function (a, b) {
        const d = Math.abs(a - centerIndex) - Math.abs(b - centerIndex);
        return d !== 0 ? d : b - a;
      });
      const bgBudget = Math.max(0, MAX_LOADED - (centerHasModel ? 1 : 0));
      others.slice(0, bgBudget).forEach(function (idx) { enqueueLoad(idx, false); });
      retargetRig(centerIndex);
    }

    buildDust();
    buildUI();

    lastPortraitOverview = isPortraitOverview();
    window.addEventListener('resize', onResize);
    initRaycast();
    initVisibilityPause();

    // Prepare opening state before first render + precompile GLSL shaders to avoid Frame-1 stall
    if (pedestals.length && !prefersReducedMotion) {
      prepareIntroState(false);
    } else if (pedestals.length) {
      setAllPedestalsSettled();
      currentIndex = centerIndex;
      const view = focusView(centerIndex);
      camera.position.copy(view.pos);
      controls.target.copy(view.target);
      controls.update();
      retargetRig(centerIndex);
      updateModelShadows(centerIndex);
      updateUI();
    }

    try {
      renderer.compile(scene, camera);
    } catch (_) { /* ignore compile hints */ }

    // Reveal: hide loading, lift curtain briskly, start the 3D multi-cut entrance!
    if (loadingEl) loadingEl.classList.add('is-hidden');
    setTimeout(function () {
      if (curtainEl) curtainEl.classList.add('is-open');
      if (pedestals.length && !prefersReducedMotion) {
        startIntroSequence(false);
      }
    }, 140);

    lastT = clock.getElapsedTime();
    animate();
  }

  // Arc + hall dimensions from exhibit count.
  // Keeps neighbor spacing at CHORD; widens the arc radius as N grows.
  function computeLayout(n) {
    if (n > 1) {
      ARC_STEP = Math.min(0.85, MAX_SPREAD / (n - 1));
      ARC_RADIUS = Math.max(4.2, CHORD / (2 * Math.sin(ARC_STEP / 2)));
    } else {
      ARC_STEP = 0;
      ARC_RADIUS = 4.2;
    }
    HALL_R = ARC_RADIUS + 5;
    PILLAR_R = HALL_R + 2.5;
  }

  // ─────────────────────────────────────────────────────────────
  // Lighting — global ambience + ONE shared real light rig
  // ─────────────────────────────────────────────────────────────
  function buildLighting() {
    // Balanced r170 physical-unit ambience (dims slightly during early intro dark shots, swells as lights ignite)
    ambientLight = new THREE.AmbientLight(0x505878, 1.15);
    scene.add(ambientLight);
    hemiLight = new THREE.HemisphereLight(0x445577, 0x0c0d14, 0.9);
    scene.add(hemiLight);

    // Cool front gallery fill so pedestals and background pillars retain architectural depth
    fillLight = new THREE.DirectionalLight(0xaabbe0, 0.65);
    fillLight.position.set(0, 4.5, 10);
    scene.add(fillLight);
  }

  function buildLightRig() {
    rig = {};

    // Primary overhead spotlight — compensates r170 physical decay across 4.85m height
    // so the pedestal top illuminates cleanly and casts a crisp PCB shadow
    rig.spot = new THREE.SpotLight(0xfff5e6, 26.0, ARC_RADIUS * 4, 0.42, 0.58, 1.2);
    rig.spotTarget = new THREE.Object3D();
    scene.add(rig.spotTarget);
    rig.spot.target = rig.spotTarget;
    if (!isMobile) {
      rig.spot.castShadow = true;
      const shadowRes = isLowEnd ? 1024 : 2048;
      rig.spot.shadow.mapSize.set(shadowRes, shadowRes);
      rig.spot.shadow.bias = -0.0004;
    }
    scene.add(rig.spot);

    // Front-angled gallery key light — balanced so black PCBs show detail without blowing out white PCBs
    rig.frontKey = new THREE.SpotLight(0xfffaf4, 7.5, 9, 0.58, 0.75, 1.0);
    rig.frontKeyTarget = new THREE.Object3D();
    scene.add(rig.frontKeyTarget);
    rig.frontKey.target = rig.frontKeyTarget;
    scene.add(rig.frontKey);

    // Subtle cool-white rim light behind the focused exhibit for clean silhouette separation
    rig.rim = new THREE.PointLight(0xd8ecff, 3.0, 5);
    scene.add(rig.rim);

    // Two spots for the immediate neighbors so the hall feels grand & three-dimensional
    rig.nSpots = [];
    for (let i = 0; i < 2; i++) {
      const s = new THREE.SpotLight(0xfff2dd, 10.0, ARC_RADIUS * 4, 0.45, 0.7, 1.3);
      const tgt = new THREE.Object3D();
      scene.add(tgt);
      s.target = tgt;
      scene.add(s);
      rig.nSpots.push({ light: s, target: tgt, pedIdx: -1 });
    }
  }

  // Aim the rig at pedestal `i` (and its neighbors). i = -1 → hall center.
  function retargetRig(i) {
    const main = (i >= 0 && pedestals[i]) ? pedestals[i].pos : new THREE.Vector3(0, 0, 0);
    const arcCenter = new THREE.Vector3(0, 0, -ARC_RADIUS);
    const outDir = (i >= 0 && pedestals[i])
      ? main.clone().sub(arcCenter).setY(0).normalize()
      : new THREE.Vector3(0, 0, 1);

    rig.spot.position.set(main.x, FIXTURE_PIVOT_Y, main.z);
    rig.spotTarget.position.set(main.x, PEDESTAL_TOP_Y, main.z);

    // Position front-angled key light on the viewer side (slightly offset for relief)
    const sideDir = new THREE.Vector3(-outDir.z, 0, outDir.x);
    rig.frontKey.position.set(
      main.x + outDir.x * 2.5 + sideDir.x * 0.7,
      3.15,
      main.z + outDir.z * 2.5 + sideDir.z * 0.7
    );
    rig.frontKeyTarget.position.set(main.x, MODEL_Y, main.z);

    rig.rim.position.set(main.x - outDir.x * 1.2, 2.2, main.z - outDir.z * 1.2);

    for (let k = 0; k < 2; k++) {
      const nbIdx = (i >= 0) ? (i + (k === 0 ? 1 : -1)) : -1;
      const nb = (nbIdx >= 0 && nbIdx < pedestals.length) ? pedestals[nbIdx] : null;
      const s = rig.nSpots[k];
      s.pedIdx = nb ? nbIdx : -1;
      if (nb) {
        s.light.visible = true;
        s.light.position.set(nb.pos.x, FIXTURE_PIVOT_Y, nb.pos.z);
        s.target.position.set(nb.pos.x, PEDESTAL_TOP_Y, nb.pos.z);
      } else {
        s.light.visible = false;
      }
    }
  }

  // ─────────────────────────────────────────────────────────────
  // The hall: mirror floor, rings, colonnade, halo rings, stars
  // ─────────────────────────────────────────────────────────────
  function buildHall() {
    // Mirror floor (desktop) or glossy dark floor (mobile / low-end)
    if (!isLowEnd && typeof THREE.Reflector !== 'undefined') {
      const mirror = new THREE.Reflector(new THREE.CircleGeometry(HALL_R, 64), {
        clipBias: 0.003,
        textureWidth: 1024,
        textureHeight: 1024,
        color: 0x778
      });
      mirror.rotation.x = -Math.PI / 2;
      mirror.position.y = 0;
      mirror.renderOrder = 0;
      scene.add(mirror);

      // Dim the reflection so it reads as polished obsidian stone, not a raw silver mirror
      const dimmer = new THREE.Mesh(
        new THREE.CircleGeometry(HALL_R, 48),
        new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.62, depthWrite: false })
      );
      dimmer.rotation.x = -Math.PI / 2;
      dimmer.position.y = 0.004;
      dimmer.renderOrder = 1;
      scene.add(dimmer);
    } else {
      const floor = new THREE.Mesh(
        new THREE.CircleGeometry(PILLAR_R + 8, 48),
        new THREE.MeshStandardMaterial({ color: 0x0a0a10, metalness: 0.6, roughness: 0.3 })
      );
      floor.rotation.x = -Math.PI / 2;
      floor.renderOrder = 0;
      scene.add(floor);
    }

    // Outer floor beyond the mirror
    const outer = new THREE.Mesh(
      new THREE.RingGeometry(HALL_R, PILLAR_R + 12, 48),
      new THREE.MeshStandardMaterial({ color: 0x07070c, metalness: 0.2, roughness: 0.9 })
    );
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.002;
    outer.renderOrder = 0;
    scene.add(outer);

    // Faint concentric accent rings on the floor
    [0.27, 0.53, 0.8].forEach(function (f, i) {
      const r = HALL_R * f;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r - 0.015, r + 0.015, 96),
        new THREE.MeshBasicMaterial({
          color: ACCENT, transparent: true, opacity: 0.10 - i * 0.02,
          blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.010;
      ring.renderOrder = 2;
      scene.add(ring);
    });

    // Colonnade — tall pillars fading into the fog around the hall
    const pillarCount = Math.max(12, Math.round(PILLAR_R * 1.1));
    const pillarGeo = new THREE.CylinderGeometry(0.38, 0.46, 10, 12);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x0e0e17, metalness: 0.3, roughness: 0.8 });
    const capGeo = new THREE.CylinderGeometry(0.55, 0.5, 0.22, 12);
    for (let i = 0; i < pillarCount; i++) {
      const a = (i / pillarCount) * Math.PI * 2 + Math.PI / pillarCount;
      const px = Math.sin(a) * PILLAR_R, pz = Math.cos(a) * PILLAR_R;
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(px, 5, pz);
      scene.add(pillar);
      const cap = new THREE.Mesh(capGeo, pillarMat);
      cap.position.set(px, 0.11, pz);
      scene.add(cap);
    }

    // Halo rings floating high above — the "dome" of the hall
    [{ r: HALL_R, y: 8.0, o: 0.10 }, { r: HALL_R * 0.6, y: 9.2, o: 0.07 }].forEach(function (h) {
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(h.r, 0.05, 8, 96),
        new THREE.MeshBasicMaterial({
          color: ACCENT, transparent: true, opacity: h.o,
          blending: THREE.AdditiveBlending, depthWrite: false
        })
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.y = h.y;
      scene.add(halo);
    });

    // Distant star specks for depth
    const starCount = isMobile ? 150 : 350;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.random() * Math.PI * 0.45;
      const rad = PILLAR_R + 5 + Math.random() * 8;
      starPos[i * 3] = Math.sin(th) * Math.cos(ph) * rad;
      starPos[i * 3 + 1] = Math.sin(ph) * rad + 1;
      starPos[i * 3 + 2] = Math.cos(th) * Math.cos(ph) * rad;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
      color: 0xaaccff, size: 0.05, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    scene.add(stars);
  }

  // ─────────────────────────────────────────────────────────────
  // Overhead Curved Box-Truss Lighting Gantry (1 merged draw call)
  // ─────────────────────────────────────────────────────────────
  function addSegmentCylinder(parts, p1, p2, radius, radialSegs) {
    const dir = new THREE.Vector3().subVectors(p2, p1);
    const len = dir.length();
    if (len < 1e-4) return;
    const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
    const g = new THREE.CylinderGeometry(radius, radius, len, radialSegs);
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    g.applyQuaternion(quat);
    g.translate(mid.x, mid.y, mid.z);
    parts.push(g);
  }

  function buildLightGantry() {
    const trussSegs = isLowEnd ? 6 : 8;
    const trussMat = new THREE.MeshStandardMaterial({
      color: 0x303646,
      metalness: 0.72,
      roughness: 0.40,
      envMapIntensity: 0.75
    });

    const minA = pedestals.length > 1 ? pedestals[0].angle - 0.16 : -0.34;
    const maxA = pedestals.length > 1 ? pedestals[pedestals.length - 1].angle + 0.16 : 0.34;
    const span = maxA - minA;
    const steps = Math.max(8, Math.round(span / 0.11));

    const halfW = 0.16;
    const halfH = 0.12;
    const chordR = 0.032;
    const braceR = 0.017;
    const parts = [];

    function arcPt(a, rOff, yOff) {
      const r = ARC_RADIUS + rOff;
      return new THREE.Vector3(
        Math.sin(a) * r,
        GANTRY_Y + yOff,
        Math.cos(a) * r - ARC_RADIUS
      );
    }

    // 4 continuous curved box-truss rails + cross-bracing ribs
    for (let s = 0; s < steps; s++) {
      const a0 = minA + (s / steps) * span;
      const a1 = minA + ((s + 1) / steps) * span;

      const it0 = arcPt(a0, -halfW, halfH), it1 = arcPt(a1, -halfW, halfH);
      const ot0 = arcPt(a0, halfW, halfH), ot1 = arcPt(a1, halfW, halfH);
      const ib0 = arcPt(a0, -halfW, -halfH), ib1 = arcPt(a1, -halfW, -halfH);
      const ob0 = arcPt(a0, halfW, -halfH), ob1 = arcPt(a1, halfW, -halfH);

      addSegmentCylinder(parts, it0, it1, chordR, trussSegs);
      addSegmentCylinder(parts, ot0, ot1, chordR, trussSegs);
      addSegmentCylinder(parts, ib0, ib1, chordR, trussSegs);
      addSegmentCylinder(parts, ob0, ob1, chordR, trussSegs);

      // Diagonal side & bottom bracing every 2 steps for authentic stage-truss silhouette
      if (s % 2 === 0) {
        addSegmentCylinder(parts, it0, ib1, braceR, 5);
        addSegmentCylinder(parts, ot0, ob1, braceR, 5);
        addSegmentCylinder(parts, ib0, ob1, braceR, 5);
      } else {
        addSegmentCylinder(parts, ib0, it1, braceR, 5);
        addSegmentCylinder(parts, ob0, ot1, braceR, 5);
      }

      // Square rib frame every 2 steps + endpoints
      if (s === 0 || s % 2 === 0) {
        addSegmentCylinder(parts, it0, ot0, braceR, 5);
        addSegmentCylinder(parts, ib0, ob0, braceR, 5);
        addSegmentCylinder(parts, it0, ib0, braceR, 5);
        addSegmentCylinder(parts, ot0, ob0, braceR, 5);
      }
      if (s === steps - 1) {
        addSegmentCylinder(parts, it1, ot1, braceR, 5);
        addSegmentCylinder(parts, ib1, ob1, braceR, 5);
        addSegmentCylinder(parts, it1, ib1, braceR, 5);
        addSegmentCylinder(parts, ot1, ob1, braceR, 5);
      }
    }

    // Slim vertical suspension cables rising into the dark museum dome
    const suspCount = Math.max(3, Math.min(7, Math.ceil(pedestals.length / 2) + 1));
    for (let k = 0; k < suspCount; k++) {
      const a = minA + (k / (suspCount - 1)) * span;
      const pBotL = arcPt(a, -halfW, halfH);
      const pTopL = arcPt(a, -halfW, 4.2);
      const pBotR = arcPt(a, halfW, halfH);
      const pTopR = arcPt(a, halfW, 4.2);
      addSegmentCylinder(parts, pBotL, pTopL, 0.014, 5);
      addSegmentCylinder(parts, pBotR, pTopR, 0.014, 5);
    }

    // Mounting C-clamp crossbars directly above every pedestal
    pedestals.forEach(function (ped) {
      const pIn = arcPt(ped.angle, -halfW, -halfH);
      const pOut = arcPt(ped.angle, halfW, -halfH);
      addSegmentCylinder(parts, pIn, pOut, 0.026, 6);
      const hub = new THREE.CylinderGeometry(0.088, 0.095, 0.065, 10);
      hub.translate(ped.pos.x, FIXTURE_MOUNT_Y, ped.pos.z);
      parts.push(hub);
    });

    const mergedGantry = mergeStaticParts(parts);
    if (mergedGantry) {
      const mesh = new THREE.Mesh(mergedGantry, trussMat);
      mesh.raycast = noopRaycast;
      scene.add(mesh);
    } else {
      parts.forEach(function (g) {
        const m = new THREE.Mesh(g, trussMat);
        m.raycast = noopRaycast;
        scene.add(m);
      });
    }
  }

  // ─────────────────────────────────────────────────────────────
  // Pedestals + Hydraulic Floor Hatch + Exhibits
  // ─────────────────────────────────────────────────────────────
  // Slot i → arc angle: entry 0 center, then sequentially left to right
  function slotAngle(i, totalCount) {
    if (i === 0) return 0;
    const leftCount = Math.ceil((totalCount - 1) / 2);
    if (i <= leftCount) {
      return -(leftCount - i + 1) * ARC_STEP;
    } else {
      return (i - leftCount) * ARC_STEP;
    }
  }

  function buildPedestals(entries) {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x1b1d28,
      metalness: 0.35,
      roughness: 0.38,
      envMapIntensity: 0.55,
      clippingPlanes: [floorClipPlane],
      clipShadows: true
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xd4ad52,
      metalness: 1.0,
      roughness: 0.22,
      envMapIntensity: 1.15,
      clippingPlanes: [floorClipPlane],
      clipShadows: true
    });
    const seg = isMobile ? 32 : 48;

    // Share geometries across all pedestals to cut startup build time & VRAM
    const baseGeo = new THREE.CylinderGeometry(0.95, 1.05, 0.16, seg);
    const colGeo = new THREE.CylinderGeometry(0.5, 0.62, 1.1, seg);
    const bandGeo = new THREE.CylinderGeometry(0.545, 0.545, 0.04, seg);
    const topGeo = new THREE.CylinderGeometry(0.62, 0.56, 0.12, seg);
    const ringGeo = new THREE.TorusGeometry(0.56, 0.018, 8, 64);
    const hatchDiscGeo = new THREE.CircleGeometry(1.07, seg);
    const hatchRingGeo = new THREE.RingGeometry(1.04, 1.13, 64);
    const topPoolGeo = new THREE.PlaneGeometry(1.32, 1.32);
    const floorPoolTex = getFloorPoolTexture();

    entries.forEach(function (entry, i) {
      const angle = slotAngle(i, entries.length);
      const px = Math.sin(angle) * ARC_RADIUS;
      const pz = (Math.cos(angle) - 1) * ARC_RADIUS;
      const pos = new THREE.Vector3(px, 0, pz);

      const group = new THREE.Group();
      group.position.copy(pos);
      scene.add(group);

      // Floor elevator hatch portal (anchored on the mirror floor while liftGroup rises through it)
      const hatchDiscMat = new THREE.MeshBasicMaterial({
        color: 0x020306, transparent: true, opacity: 0.0, depthWrite: false
      });
      const hatchDisc = new THREE.Mesh(hatchDiscGeo, hatchDiscMat);
      hatchDisc.rotation.x = -Math.PI / 2;
      hatchDisc.position.y = 0.008;
      hatchDisc.renderOrder = 1;
      hatchDisc.raycast = noopRaycast;
      group.add(hatchDisc);

      const hatchRingMat = new THREE.MeshBasicMaterial({
        color: ACCENT, transparent: true, opacity: 0.0,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, dithering: true
      });
      const hatchRing = new THREE.Mesh(hatchRingGeo, hatchRingMat);
      hatchRing.rotation.x = -Math.PI / 2;
      hatchRing.position.y = 0.013;
      hatchRing.renderOrder = 2;
      hatchRing.raycast = noopRaycast;
      group.add(hatchRing);

      // Rising hydraulic assembly (pedestal body + top ring + top glow pool + exhibit/hologram)
      const liftGroup = new THREE.Group();
      group.add(liftGroup);

      const base = new THREE.Mesh(baseGeo, stoneMat);
      base.position.y = 0.08;
      liftGroup.add(base);

      const column = new THREE.Mesh(colGeo, stoneMat);
      column.position.y = 0.71;
      column.castShadow = !isMobile;
      liftGroup.add(column);

      const band = new THREE.Mesh(bandGeo, goldMat);
      band.position.y = 1.24;
      liftGroup.add(band);

      const top = new THREE.Mesh(topGeo, stoneMat);
      top.position.y = 1.35;
      top.receiveShadow = !isMobile;
      liftGroup.add(top);

      // Soft projected spotlight pool resting on the stone pedestal top surface
      const topPoolMat = new THREE.MeshBasicMaterial({
        color: 0xf5f9ff, map: floorPoolTex, transparent: true, opacity: 0.0,
        blending: THREE.AdditiveBlending, depthWrite: false, dithering: true
      });
      const topPool = new THREE.Mesh(topPoolGeo, topPoolMat);
      topPool.rotation.x = -Math.PI / 2;
      topPool.position.y = PEDESTAL_TOP_Y + 0.004;
      topPool.renderOrder = 5;
      topPool.raycast = noopRaycast;
      liftGroup.add(topPool);

      // Glowing accent ring on the pedestal top
      const ringMat = new THREE.MeshBasicMaterial({
        color: ACCENT, transparent: true, opacity: 0.35,
        blending: THREE.AdditiveBlending, depthWrite: false, dithering: true
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = PEDESTAL_TOP_Y;
      ring.renderOrder = 5;
      ring.raycast = noopRaycast;
      liftGroup.add(ring);

      const ped = {
        entry: entry,
        group: group,
        liftGroup: liftGroup,
        column: column,
        hatchDisc: hatchDisc,
        hatchDiscMat: hatchDiscMat,
        hatchRing: hatchRing,
        hatchRingMat: hatchRingMat,
        topPoolMat: topPoolMat,
        ring: ring,
        ringMat: ringMat,
        modelGroup: null,
        holo: null,
        spot: null,
        pos: pos,
        angle: angle,
        phase: i * 1.7,
        loading: false,
        lift: 1.0,
        lightFade: 1.0,
        aimLock: 1.0,
        hatchGlow: 0.14,
        hatchWell: 0.0,
        lockBurstFired: true,
        introCue: null
      };
      pedestals.push(ped);

      // Every pedestal starts with a hologram; real models are lazy-loaded
      addHologram(ped);
    });
  }

  // ─────────────────────────────────────────────────────────────
  // Photorealistic Per-Pedestal Overhead Spotlight Fixtures
  // (ARMI PCB grade: powder-coated yoke & barrel, snoot hood,
  //  recessed Fresnel lens, GLSL Fresnel volumetric beam,
  //  view-angle optical glare & dynamic elliptical floor pool)
  // ─────────────────────────────────────────────────────────────
  function attachSpotlightRigs() {
    const bodySegs = isLowEnd ? 12 : 18;
    const beamRadialSegs = isLowEnd ? 16 : 28;
    const beamHeightSegs = isLowEnd ? 8 : 14;

    // Matte powder-coated aluminum materials (balanced metallic rim so rig reads clearly without harsh white glare)
    const clampMat = new THREE.MeshStandardMaterial({
      color: 0x1e222c, metalness: 0.46, roughness: 0.52, envMapIntensity: 0.50
    });
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x1c202a, metalness: 0.44, roughness: 0.50, envMapIntensity: 0.44
    });
    const snootMat = new THREE.MeshStandardMaterial({
      color: 0x090a0e, metalness: 0.20, roughness: 0.84, envMapIntensity: 0.14, side: THREE.DoubleSide
    });

    // Shared Moving-Head U-Yoke (local origin at gantry bottom mount, pivot at y = -FIXTURE_YOKE_DROP)
    const yokeParts = [];
    const yCollar = new THREE.CylinderGeometry(0.105, 0.115, 0.078, bodySegs);
    yCollar.translate(0, -0.039, 0);
    yokeParts.push(yCollar);
    const yCross = new THREE.BoxGeometry(0.42, 0.042, 0.145);
    yCross.translate(0, -0.088, 0);
    yokeParts.push(yCross);
    const yArmL = new THREE.BoxGeometry(0.035, 0.325, 0.112);
    yArmL.translate(-0.194, -0.235, 0);
    yokeParts.push(yArmL);
    const yArmR = new THREE.BoxGeometry(0.035, 0.325, 0.112);
    yArmR.translate(0.194, -0.235, 0);
    yokeParts.push(yArmR);
    const yCapL = new THREE.CylinderGeometry(0.048, 0.048, 0.046, 10);
    yCapL.rotateZ(Math.PI / 2);
    yCapL.translate(-0.204, -FIXTURE_YOKE_DROP, 0);
    yokeParts.push(yCapL);
    const yCapR = new THREE.CylinderGeometry(0.048, 0.048, 0.046, 10);
    yCapR.rotateZ(Math.PI / 2);
    yCapR.translate(0.204, -FIXTURE_YOKE_DROP, 0);
    yokeParts.push(yCapR);
    const sharedYokeGeo = mergeStaticParts(yokeParts);

    // Shared Optical Head Housing along +Z (matches ARMI PCB mechanical +Z forward convention)
    const headParts = [];
    const hPin = new THREE.CylinderGeometry(0.034, 0.034, 0.405, 10);
    hPin.rotateZ(Math.PI / 2);
    headParts.push(hPin);
    // Tapered rear heatsink tail (z: -0.265 .. -0.125)
    const hRear = new THREE.CylinderGeometry(0.134, 0.106, 0.140, bodySegs);
    hRear.rotateX(Math.PI / 2);
    hRear.translate(0, 0, -0.195);
    headParts.push(hRear);
    // Two rear heatsink cooling fin rings
    const hFin1 = new THREE.TorusGeometry(0.128, 0.013, 6, bodySegs);
    hFin1.translate(0, 0, -0.145);
    headParts.push(hFin1);
    const hFin2 = new THREE.TorusGeometry(0.118, 0.012, 6, bodySegs);
    hFin2.translate(0, 0, -0.205);
    headParts.push(hFin2);
    // Main optical barrel (z: -0.125 .. +0.185)
    const hBarrel = new THREE.CylinderGeometry(0.150, 0.138, 0.310, bodySegs);
    hBarrel.rotateX(Math.PI / 2);
    hBarrel.translate(0, 0, 0.030);
    headParts.push(hBarrel);
    // Front optical bezel collar (z: +0.282)
    const hBezel = new THREE.TorusGeometry(0.155, 0.015, isLowEnd ? 5 : 8, bodySegs);
    hBezel.translate(0, 0, 0.282);
    headParts.push(hBezel);
    const sharedHeadGeo = mergeStaticParts(headParts);

    // Deep recessed front snoot hood + dark matte domed rear heatsink cap
    const sharedSnootGeo = new THREE.CylinderGeometry(0.156, 0.148, 0.104, bodySegs, 1, true);
    sharedSnootGeo.rotateX(Math.PI / 2);
    sharedSnootGeo.translate(0, 0, 0.236);

    const sharedRearCapGeo = new THREE.SphereGeometry(0.106, bodySegs, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
    sharedRearCapGeo.rotateX(-Math.PI / 2);
    sharedRearCapGeo.scale(1, 1, 0.45);
    sharedRearCapGeo.translate(0, 0, -0.264);

    // Recessed Fresnel lens disc facing +Z
    const sharedLensGeo = new THREE.CircleGeometry(BEAM_R_TOP, bodySegs);
    const fresnelLensTex = getFresnelLensTexture();

    // Realistic Volumetric Beam Geometry along +Z (uv.y = 1 at lens mouth, uv.y = 0 at floor)
    const sharedBeamGeo = new THREE.CylinderGeometry(
      BEAM_R_TOP, BEAM_R_BOT, BEAM_DIST, beamRadialSegs, beamHeightSegs, true
    );
    sharedBeamGeo.rotateX(-Math.PI / 2);
    sharedBeamGeo.translate(0, 0, BEAM_DIST / 2 + 0.215);

    const sharedGlareGeo = new THREE.PlaneGeometry(1.0, 1.0);
    const sharedFloorPoolGeo = new THREE.PlaneGeometry(1.0, 1.0);
    const floorPoolTex = getFloorPoolTexture();

    const arcCenter = new THREE.Vector3(0, 0, -ARC_RADIUS);

    pedestals.forEach(function (ped, i) {
      const distFromCenter = Math.abs(i - centerIndex);
      const isHero = (i === centerIndex);
      // Realistic museum lighting color temperatures (symmetric around center hero):
      // Hero: Crisp Museum White (5400K), Tier 1: Cool Daylight (6200K),
      // Tier 2: Warm Halogen (3600K), Tier 3+: Neutral Daylight (5600K)
      let colorHex = 0xf4f9ff;
      if (isHero) colorHex = 0xf7faff;
      else if (distFromCenter % 3 === 1) colorHex = 0xdceeff;
      else if (distFromCenter % 3 === 2) colorHex = 0xffeed8;
      else colorHex = 0xf2f8ff;

      ped.topPoolMat.color.setHex(colorHex);

      // Outward radial direction from arc center so DMX lock-on sweep tilts gracefully from viewer side inward
      const outDir = ped.pos.clone().sub(arcCenter).setY(0).normalize();
      const outPan = Math.atan2(outDir.x, outDir.z);

      const fixtureGroup = new THREE.Group();
      fixtureGroup.position.set(0, FIXTURE_MOUNT_Y, 0);
      ped.group.add(fixtureGroup);

      const panGroup = new THREE.Group();
      panGroup.rotation.y = outPan;
      fixtureGroup.add(panGroup);

      if (sharedYokeGeo) {
        const ym = new THREE.Mesh(sharedYokeGeo, clampMat);
        ym.raycast = noopRaycast;
        panGroup.add(ym);
      }

      const headGroup = new THREE.Group();
      headGroup.position.y = -FIXTURE_YOKE_DROP;
      headGroup.rotation.x = Math.PI / 2; // straight down (-Y)
      panGroup.add(headGroup);

      if (sharedHeadGeo) {
        const hm = new THREE.Mesh(sharedHeadGeo, bodyMat);
        hm.raycast = noopRaycast;
        headGroup.add(hm);
      }
      const snootMesh = new THREE.Mesh(sharedSnootGeo, snootMat);
      snootMesh.raycast = noopRaycast;
      headGroup.add(snootMesh);

      const rearCapMesh = new THREE.Mesh(sharedRearCapGeo, snootMat);
      rearCapMesh.raycast = noopRaycast;
      headGroup.add(rearCapMesh);

      // Recessed Fresnel lens (dark glass when off, illuminates realistically with lightFade)
      const lensMat = new THREE.MeshStandardMaterial({
        color: 0x0f131b,
        metalness: 0.12,
        roughness: 0.14,
        envMapIntensity: 0.55,
        emissive: new THREE.Color(colorHex),
        emissiveMap: fresnelLensTex,
        emissiveIntensity: 0.0,
        side: THREE.FrontSide
      });
      const lensMesh = new THREE.Mesh(sharedLensGeo, lensMat);
      lensMesh.position.z = 0.195;
      lensMesh.raycast = noopRaycast;
      headGroup.add(lensMesh);

      // Photorealistic GLSL volumetric shaft
      const standbyIntensity = isHero ? 0.33 : 0.27;
      const focusIntensity = isHero ? 0.49 : 0.43;
      const beamMat = createHallBeamMaterial(colorHex, standbyIntensity);
      const beamMesh = new THREE.Mesh(sharedBeamGeo, beamMat);
      beamMesh.renderOrder = 10;
      beamMesh.raycast = noopRaycast;
      headGroup.add(beamMesh);

      // View-angle-responsive optical aperture glare right at the snoot mouth
      const glareMat = createHallLensGlareMaterial(colorHex, isHero ? 0.96 : 0.84, isHero ? 1.02 : 0.88);
      const glareMesh = new THREE.Mesh(sharedGlareGeo, glareMat);
      glareMesh.position.z = 0.272;
      glareMesh.renderOrder = 12;
      glareMesh.raycast = noopRaycast;
      headGroup.add(glareMesh);

      // Dynamic elliptical light pool on the polished mirror floor around the pedestal
      const floorPoolMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        map: floorPoolTex,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        dithering: true
      });
      const floorPool = new THREE.Mesh(sharedFloorPoolGeo, floorPoolMat);
      floorPool.rotation.order = 'YXZ';
      floorPool.rotation.x = -Math.PI / 2;
      floorPool.position.set(0, 0.015, 0);
      floorPool.scale.set(3.55, 3.55, 1);
      floorPool.renderOrder = 4;
      floorPool.raycast = noopRaycast;
      ped.group.add(floorPool);

      ped.spot = {
        colorHex: colorHex,
        isHero: isHero,
        outPan: outPan,
        panGroup: panGroup,
        headGroup: headGroup,
        lensMat: lensMat,
        beamMat: beamMat,
        glareMat: glareMat,
        floorPool: floorPool,
        floorPoolMat: floorPoolMat,
        standbyIntensity: standbyIntensity,
        focusIntensity: focusIntensity
      };
    });
  }

  // ─────────────────────────────────────────────────────────────
  // Multi-Cut Cinematic Pedestal Entrance Choreography
  // ─────────────────────────────────────────────────────────────
  function assignIntroSchedule() {
    const n = pedestals.length;
    if (n <= 1) {
      if (pedestals[0]) {
        pedestals[0].introCue = {
          hatchStart: 0.30,
          lightStart: 0.44,
          riseStart: 0.64,
          riseDur: 1.15
        };
      }
      return;
    }

    const maxDist = Math.max(centerIndex, n - 1 - centerIndex, 1);
    const split = Math.max(1, Math.floor(maxDist / 2));

    pedestals.forEach(function (ped, i) {
      if (i === centerIndex) {
        // Center hero pedestal rises as the climax of Shot 3 (4.12s → 6.00s)
        ped.introCue = {
          hatchStart: 4.18,
          lightStart: 4.30,
          riseStart: 4.48,
          riseDur: 1.12
        };
      } else {
        const dist = Math.abs(i - centerIndex);
        const tier = maxDist - dist; // 0 = outermost, maxDist - 1 = adjacent to center
        let hatchStart;
        if (maxDist === 1) {
          hatchStart = 0.48;
        } else if (tier < split) {
          // Outer wing tiers cascade during Shot 1 (0.00s → 2.25s)
          const frac = split > 1 ? tier / (split - 1) : 0;
          hatchStart = 0.26 + frac * 0.62;
        } else {
          // Inner wing tiers cascade during Shot 2 (2.25s → 4.12s)
          const rem = maxDist - split;
          const frac = rem > 1 ? (tier - split) / (rem - 1) : 0;
          hatchStart = 2.30 + frac * 0.60;
        }
        ped.introCue = {
          hatchStart: hatchStart,
          lightStart: hatchStart + 0.11,
          riseStart: hatchStart + 0.24,
          riseDur: 0.96
        };
      }
    });
  }

  function pedOutDir(ped) {
    const arcCenter = new THREE.Vector3(0, 0, -ARC_RADIUS);
    const v = ped.pos.clone().sub(arcCenter).setY(0);
    return v.lengthSq() > 1e-6 ? v.normalize() : new THREE.Vector3(0, 0, 1);
  }

  // Clamp a camera waypoint strictly inside the colonnade radius so pillars never block the lens
  function clampInsideColonnade(v) {
    const maxR = PILLAR_R - 1.6;
    const r = Math.hypot(v.x, v.z);
    if (r > maxR && r > 1e-4) {
      const s = maxR / r;
      v.x *= s;
      v.z *= s;
    }
    return v;
  }

  function computeIntroShots() {
    const n = pedestals.length;
    const portrait = isPortraitOverview();
    const pScale = portrait ? 1.24 : 1.0;
    const pHero = pedestals[centerIndex];
    const focus = focusView(centerIndex);
    const wide = overviewView();

    // Single-exhibit compact choreography
    if (n <= 1) {
      const heroFromPos = pHero.pos.clone().add(new THREE.Vector3(-1.35 * pScale, 0.72, 3.4 * pScale));
      const heroToPos = pHero.pos.clone().add(new THREE.Vector3(0.65 * pScale, 2.15, 3.65 * pScale));
      intro.totalDuration = 4.2;
      return [
        {
          start: 0.0, end: 2.35, ease: easeOutCubic, rigIdx: centerIndex,
          fromPos: heroFromPos, toPos: heroToPos,
          fromTarget: new THREE.Vector3(pHero.pos.x, 0.45, pHero.pos.z),
          toTarget: new THREE.Vector3(pHero.pos.x, 2.05, pHero.pos.z)
        },
        {
          start: 2.35, end: 4.2, ease: easeInOutCubic, rigIdx: centerIndex,
          fromPos: heroToPos.clone(), toPos: focus.pos.clone(),
          fromTarget: new THREE.Vector3(pHero.pos.x, 2.05, pHero.pos.z),
          toTarget: focus.target.clone()
        }
      ];
    }

    // ── Shot 1 (0.00s → 2.25s): Low Floor-Skimming Left-Wing Dolly ──
    const pLeftOuter = pedestals[0];
    const leftMidIdx = Math.min(1, Math.max(0, centerIndex - 1));
    const pLeftMid = pedestals[leftMidIdx];
    const out1 = pedOutDir(pLeftMid);
    const fwd1 = pLeftOuter.pos.clone().sub(pLeftMid.pos).setY(0);
    if (fwd1.lengthSq() > 1e-5) {
      fwd1.normalize();
    } else {
      fwd1.set(-out1.z, 0, out1.x);
    }

    const s1FromPos = clampInsideColonnade(
      pLeftMid.pos.clone()
        .addScaledVector(out1, 3.6 * pScale)
        .addScaledVector(fwd1, -4.0 * pScale)
    );
    s1FromPos.y = 0.72;

    const s1ToPos = clampInsideColonnade(
      pLeftMid.pos.clone()
        .addScaledVector(out1, 4.15 * pScale)
        .addScaledVector(fwd1, -1.25 * pScale)
    );
    s1ToPos.y = 1.48;

    const s1FromTgt = pLeftOuter.pos.clone().lerp(pLeftMid.pos, 0.42);
    s1FromTgt.y = 1.05;
    const s1ToTgt = pLeftOuter.pos.clone().lerp(pLeftMid.pos, 0.58);
    s1ToTgt.y = 1.85;

    // ── Shot 2 (2.25s → 4.12s): Elevated Right-Flank Counter-Angle (Truss, Spotlights & Inner Rise) ──
    const rightInnerIdx = Math.min(n - 1, centerIndex + 1);
    const rightMidIdx = Math.min(n - 1, centerIndex + 2);
    const pRightInner = pedestals[rightInnerIdx];
    const pRightMid = pedestals[rightMidIdx];
    const out2Mid = pedOutDir(pRightMid);
    const out2In = pedOutDir(pRightInner);
    const inArc2 = pRightInner.pos.clone().sub(pRightMid.pos).setY(0);
    if (inArc2.lengthSq() > 1e-5) {
      inArc2.normalize();
    } else {
      inArc2.set(-out2Mid.z, 0, out2Mid.x);
    }

    const s2FromPos = clampInsideColonnade(
      pRightMid.pos.clone()
        .addScaledVector(out2Mid, 4.35 * pScale)
        .addScaledVector(inArc2, -1.85 * pScale)
    );
    s2FromPos.y = 4.90;

    const s2ToPos = clampInsideColonnade(
      pRightInner.pos.clone()
        .addScaledVector(out2In, 4.55 * pScale)
        .addScaledVector(inArc2, -1.15 * pScale)
    );
    s2ToPos.y = 2.95;

    const s2FromTgt = pRightMid.pos.clone();
    s2FromTgt.y = 3.05;
    const s2ToTgt = pRightInner.pos.clone().lerp(pRightMid.pos, 0.35);
    s2ToTgt.y = 2.05;

    // ── Shot 3 (4.12s → 6.00s): Dramatic Center Hero Low-Angle Tilt-Up ──
    const heroOut = pedOutDir(pHero);
    const heroRight = new THREE.Vector3(heroOut.z, 0, -heroOut.x);
    const s3FromPos = pHero.pos.clone()
      .addScaledVector(heroOut, 3.35 * pScale)
      .addScaledVector(heroRight, -1.35 * pScale);
    s3FromPos.y = 0.72;

    const s3ToPos = pHero.pos.clone()
      .addScaledVector(heroOut, 3.65 * pScale)
      .addScaledVector(heroRight, 0.72 * pScale);
    s3ToPos.y = 2.18;

    const s3FromTgt = new THREE.Vector3(pHero.pos.x, 0.45, pHero.pos.z);
    const s3ToTgt = new THREE.Vector3(pHero.pos.x, 2.12, pHero.pos.z);

    // ── Shot 4A (6.00s → 7.05s): Grand Panoramic Hall Reveal ──
    // Pull back slightly wider/higher into overviewView() so all pedestals & volumetric columns shine
    const wideOffset = wide.pos.clone().sub(wide.target);
    const s4WideFromPos = wide.target.clone().addScaledVector(wideOffset, 1.08);
    s4WideFromPos.y += portrait ? 0.65 : 1.05;
    if (!portrait) s4WideFromPos.x -= 2.1;

    // ── Shot 4B (7.05s → 8.45s): Smooth Glide Into Center Exhibit Focus ──
    intro.totalDuration = 8.45;
    return [
      {
        start: 0.0, end: 2.25, ease: easeInOutSine, rigIdx: leftMidIdx,
        fromPos: s1FromPos, toPos: s1ToPos, fromTarget: s1FromTgt, toTarget: s1ToTgt
      },
      {
        start: 2.25, end: 4.12, ease: easeInOutSine, rigIdx: rightMidIdx,
        fromPos: s2FromPos, toPos: s2ToPos, fromTarget: s2FromTgt, toTarget: s2ToTgt
      },
      {
        start: 4.12, end: 6.00, ease: easeOutCubic, rigIdx: centerIndex,
        fromPos: s3FromPos, toPos: s3ToPos, fromTarget: s3FromTgt, toTarget: s3ToTgt
      },
      {
        start: 6.00, end: 7.05, ease: easeOutCubic, rigIdx: centerIndex,
        fromPos: s4WideFromPos, toPos: wide.pos.clone(),
        fromTarget: wide.target.clone(), toTarget: wide.target.clone()
      },
      {
        start: 7.05, end: 8.45, ease: easeInOutCubic, rigIdx: centerIndex,
        fromPos: wide.pos.clone(), toPos: focus.pos.clone(),
        fromTarget: wide.target.clone(), toTarget: focus.target.clone()
      }
    ];
  }

  function prepareIntroState(isReplay) {
    intro.shots = computeIntroShots();
    intro.elapsed = 0;
    intro.lastShotIdx = -1;
    intro.activeRigIdx = -1;
    camTween = null;
    currentIndex = -1;
    controls.enabled = false;
    controls.autoRotate = false;
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }

    if (hallEl) hallEl.classList.add('is-intro');
    if (infoEl) infoEl.classList.remove('is-visible');

    pedestals.forEach(function (ped) {
      ped.lift = 0;
      ped.lightFade = 0;
      ped.aimLock = 0;
      ped.hatchGlow = 0;
      ped.hatchWell = 0;
      ped.lockBurstFired = false;
      ped.spawnFlash = 0;
      ped.frontAlign = null;
      ped.focusProgress = 0;

      ped.liftGroup.position.y = -LIFT_DEPTH;
      ped.liftGroup.visible = false;
      if (ped.column) ped.column.castShadow = false;
      ped.hatchRingMat.opacity = 0;
      ped.hatchDiscMat.opacity = 0;
      ped.topPoolMat.opacity = 0;
      ped.ringMat.opacity = 0;

      if (ped.spawnRing) {
        ped.liftGroup.remove(ped.spawnRing);
        ped.spawnRing.material.dispose();
        ped.spawnRing = null;
      }

      if (ped.holo) {
        ped.holo.visible = false;
      }

      if (ped.modelGroup) {
        const mg = ped.modelGroup;
        mg.visible = false;
        mg.scale.setScalar(0.001);
        mg.position.y = (mg.userData.baseY || MODEL_Y) - 0.42;
        mg.rotation.x = Math.PI / 2;
        mg.rotation.y = ped.angle - Math.PI * 1.33;
        mg.userData.grow = 0;
        mg.userData.prevSpin = 0;
        mg.userData.spawnRingFired = false;
      }

      if (ped.spot) {
        ped.spot.lensMat.emissiveIntensity = 0;
        ped.spot.beamMat.uniforms.uFade.value = 0;
        ped.spot.glareMat.uniforms.uFade.value = 0;
        ped.spot.floorPoolMat.opacity = 0;
        ped.spot.floorPool.visible = false;
        ped.spot.headGroup.rotation.x = Math.PI / 2 - BEAM_SWEEP_OFFSET;
      }
    });

    if (intro.shots.length) {
      const s0 = intro.shots[0];
      camera.position.copy(s0.fromPos);
      controls.target.copy(s0.fromTarget);
      camera.lookAt(s0.fromTarget);
      if (s0.rigIdx >= 0) {
        retargetRig(s0.rigIdx);
        intro.activeRigIdx = s0.rigIdx;
      }
    }

    if (isReplay) {
      updateUI();
    }
  }

  function startIntroSequence(isReplay) {
    if (!pedestals.length) return;
    if (isReplay) {
      prepareIntroState(true);
    }
    intro.active = true;
    intro.elapsed = 0;
  }

  function setAllPedestalsSettled(preserveActiveModels) {
    pedestals.forEach(function (ped) {
      ped.lift = 1;
      ped.lightFade = 1;
      ped.aimLock = 1;
      ped.hatchGlow = 0.14;
      ped.hatchWell = 0;
      ped.lockBurstFired = true;
      ped.liftGroup.position.y = 0;
      ped.liftGroup.visible = true;
      if (ped.column) ped.column.castShadow = !isMobile;
      ped.hatchRingMat.opacity = 0.14;
      ped.hatchDiscMat.opacity = 0;
      if (ped.holo) ped.holo.visible = true;
      if (ped.modelGroup) {
        const mg = ped.modelGroup;
        const alreadyActive = mg.visible && (mg.userData.grow >= 1 || (preserveActiveModels && mg.userData.grow > 0));
        mg.visible = true;
        if (!alreadyActive) {
          mg.scale.setScalar(1);
          mg.position.y = mg.userData.baseY || MODEL_Y;
          mg.rotation.x = mg.userData.baseRotX || Math.PI / 3;
          mg.rotation.y = ped.angle;
          mg.userData.grow = 1;
          mg.userData.spawnRingFired = true;
        }
      }
      if (ped.spot) {
        ped.spot.headGroup.rotation.x = Math.PI / 2;
        ped.spot.floorPool.visible = true;
        ped.spot.floorPool.position.set(0, 0.015, 0);
        ped.spot.floorPool.scale.set(3.55, 3.55, 1);
      }
    });
    if (ambientLight) ambientLight.intensity = 1.15;
    if (hemiLight) hemiLight.intensity = 0.90;
    if (fillLight) fillLight.intensity = 0.65;
  }

  function finishIntro(snapToFocus) {
    intro.active = false;
    if (hallEl) hallEl.classList.remove('is-intro');
    setAllPedestalsSettled(Boolean(snapToFocus));
    controls.enabled = true;

    if (snapToFocus && pedestals.length) {
      currentIndex = centerIndex;
      retargetRig(centerIndex);
      updateModelShadows(centerIndex);
      ensureAround(centerIndex);
      updateUI();
    }
  }

  function skipIntro(andGoToCenter) {
    if (!intro.active) return;
    finishIntro(false);
    if (andGoToCenter && pedestals.length) {
      goTo(centerIndex, 1.0);
    }
  }

  function updateIntro(dt) {
    if (!intro.active) return;
    intro.elapsed += dt;
    const te = intro.elapsed;

    // 1. Update each pedestal's hatch ignition, spotlight ignition + DMX lock-on, and hydraulic lift
    let litSum = 0;
    pedestals.forEach(function (ped) {
      const c = ped.introCue;
      if (!c) {
        ped.lift = 1;
        ped.lightFade = 1;
        ped.aimLock = 1;
        litSum += 1;
        return;
      }

      // Spotlight ignition (crisp 0.28s smoothstep ramp with warm halogen-to-daylight bloom)
      const rawLight = Math.min(Math.max((te - c.lightStart) / 0.28, 0), 1);
      ped.lightFade = rawLight * rawLight * (3 - 2 * rawLight);
      litSum += ped.lightFade;

      // DMX servo lock-on sweep (smoothly settles straight down over 0.62s as beam illuminates pedestal)
      const rawAim = Math.min(Math.max((te - c.lightStart) / 0.62, 0), 1);
      ped.aimLock = 1 - Math.pow(1 - rawAim, 3);

      // Hydraulic vertical emergence from beneath the floor (weighty easeOutQuint cushion at lock-in)
      const rawRise = Math.min(Math.max((te - c.riseStart) / c.riseDur, 0), 1);
      const liftEase = 1 - Math.pow(1 - rawRise, 4.2);
      ped.lift = liftEase;
      ped.liftGroup.position.y = -LIFT_DEPTH * (1 - liftEase);
      ped.liftGroup.visible = rawRise > 0.001;
      if (ped.column) ped.column.castShadow = !isMobile && rawRise > 0.08;

      // Fire pedestal top + hatch lock-in burst right as the pedestal seats cleanly at y = 0
      if (rawRise >= 0.92 && !ped.lockBurstFired) {
        ped.lockBurstFired = true;
        ped.spawnFlash = Math.max(ped.spawnFlash || 0, 0.78);
      }

      // Floor elevator hatch glow & recessed dark well choreography
      if (te < c.hatchStart) {
        ped.hatchGlow = 0;
        ped.hatchWell = 0;
      } else if (te < c.riseStart) {
        // Anticipation glow before emergence
        const p = Math.min((te - c.hatchStart) / Math.max(c.riseStart - c.hatchStart, 0.01), 1);
        const e = easeOutCubic(p);
        ped.hatchGlow = e * 0.92;
        ped.hatchWell = e * 0.88;
      } else if (rawRise < 1) {
        // Glowing rim during vertical rise, dark well closes smoothly as stone base seats into floor
        ped.hatchGlow = 0.85 - 0.30 * rawRise + Math.sin(rawRise * Math.PI) * 0.15;
        ped.hatchWell = 0.88 * (1 - smoothstep(0.68, 0.96, rawRise));
      } else {
        // Settle gently into subtle architectural floor inlay around pedestal base
        const after = Math.min((te - (c.riseStart + c.riseDur)) / 0.65, 1);
        ped.hatchGlow = 0.55 + (0.14 - 0.55) * easeOutCubic(after);
        ped.hatchWell = 0;
      }
    });

    // Swell hall ambience gently from dramatic dark theater (44%) to full museum clarity (100%)
    const litRatio = pedestals.length ? (litSum / pedestals.length) : 1;
    const ambMix = 0.44 + 0.56 * litRatio;
    if (ambientLight) ambientLight.intensity = 1.15 * ambMix;
    if (hemiLight) hemiLight.intensity = 0.90 * ambMix;
    if (fillLight) fillLight.intensity = 0.65 * (0.40 + 0.60 * litRatio);

    // 2. Evaluate active cinematic camera shot (crisp cut between shots, smooth motion within each shot)
    let shotIdx = intro.shots.length - 1;
    for (let s = 0; s < intro.shots.length; s++) {
      if (te < intro.shots[s].end) {
        shotIdx = s;
        break;
      }
    }
    const shot = intro.shots[shotIdx];
    if (shot) {
      if (shotIdx !== intro.lastShotIdx) {
        intro.lastShotIdx = shotIdx;
        if (shot.rigIdx !== intro.activeRigIdx) {
          intro.activeRigIdx = shot.rigIdx;
          retargetRig(shot.rigIdx);
          updateModelShadows(shot.rigIdx);
        }
      }
      const span = Math.max(shot.end - shot.start, 0.001);
      const u = Math.min(Math.max((te - shot.start) / span, 0), 1);
      const k = shot.ease ? shot.ease(u) : u;
      _tmpCamPos.lerpVectors(shot.fromPos, shot.toPos, k);
      _tmpCamTgt.lerpVectors(shot.fromTarget, shot.toTarget, k);
      camera.position.copy(_tmpCamPos);
      controls.target.copy(_tmpCamTgt);
      camera.lookAt(_tmpCamTgt);
    }

    // 3. Finish cleanly when the final glide lands in focusView(centerIndex)
    if (te >= intro.totalDuration) {
      finishIntro(true);
    }
  }

  // "Coming Soon" hologram — also the stand-in while a GLB loads
  function addHologram(ped) {
    if (ped.holo) return;
    if (!sharedHoloOuterGeo) sharedHoloOuterGeo = new THREE.OctahedronGeometry(0.42, 0);
    if (!sharedHoloInnerGeo) sharedHoloInnerGeo = new THREE.IcosahedronGeometry(0.2, 0);
    const holo = new THREE.Group();
    const outer = new THREE.Mesh(
      sharedHoloOuterGeo,
      new THREE.MeshBasicMaterial({
        color: ACCENT, wireframe: true, transparent: true, opacity: 0.5,
        blending: THREE.AdditiveBlending, depthWrite: false
      })
    );
    const inner = new THREE.Mesh(
      sharedHoloInnerGeo,
      new THREE.MeshBasicMaterial({
        color: 0x66ffd0, wireframe: true, transparent: true, opacity: 0.7,
        blending: THREE.AdditiveBlending, depthWrite: false
      })
    );
    holo.add(outer);
    holo.add(inner);
    holo.position.y = MODEL_Y;
    holo.visible = ped.lift >= 0.72;
    ped.liftGroup.add(holo);
    ped.holo = holo;
  }

  function removeHologram(ped) {
    if (!ped.holo) return;
    ped.liftGroup.remove(ped.holo);
    ped.holo.children.forEach(function (c) { c.material.dispose(); });
    ped.holo = null;
  }

  // ─────────────────────────────────────────────────────────────
  // Lazy loading with an LRU cap — scales to any number of exhibits
  // ─────────────────────────────────────────────────────────────
  function touchLRU(i) {
    const at = loadedOrder.indexOf(i);
    if (at !== -1) loadedOrder.splice(at, 1);
    loadedOrder.push(i);
  }

  function evictIfNeeded() {
    while (loadedOrder.length > MAX_LOADED) {
      let evicted = false;
      for (let k = 0; k < loadedOrder.length; k++) {
        const idx = loadedOrder[k];
        if (Math.abs(idx - currentIndex) <= 1) continue;
        if (intro.active && idx === centerIndex) continue;
        loadedOrder.splice(k, 1);
        disposeModel(pedestals[idx]);
        evicted = true;
        break;
      }
      if (!evicted) break;
    }
  }

  function disposeModel(ped) {
    if (!ped.modelGroup) return;
    ped.liftGroup.remove(ped.modelGroup);
    ped.modelGroup.traverse(function (c) {
      if (c.isMesh) {
        if (c.geometry) c.geometry.dispose();
        (Array.isArray(c.material) ? c.material : [c.material]).forEach(function (m) {
          if (!m) return;
          ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'].forEach(function (k) {
            if (m[k]) m[k].dispose();
          });
          m.dispose();
        });
      }
    });
    ped.modelGroup = null;
    ped.armiState = null;
    addHologram(ped);
  }

  // Reuse a single GLTFLoader + DRACOLoader instance across all exhibits
  function getSharedGltfLoader() {
    if (sharedGltfLoader) return sharedGltfLoader;
    sharedGltfLoader = new THREE.GLTFLoader();
    if (typeof THREE.DRACOLoader !== 'undefined') {
      const draco = new THREE.DRACOLoader();
      draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
      sharedGltfLoader.setDRACOLoader(draco);
    }
    return sharedGltfLoader;
  }

  // Only the currently focused pedestal casts spotlight shadows (cuts shadow pass cost by ~6x)
  function setModelShadow(modelGroup, enabled) {
    if (!modelGroup || isMobile) return;
    modelGroup.traverse(function (c) {
      if (c.isMesh) c.castShadow = enabled;
    });
  }

  function updateModelShadows(focusedIndex) {
    if (isMobile) return;
    pedestals.forEach(function (ped, i) {
      if (ped.modelGroup) setModelShadow(ped.modelGroup, i === focusedIndex);
    });
  }

  // Enqueue pedestal i for sequential loading; priority=true moves it to the front
  function enqueueLoad(i, priority) {
    const ped = pedestals[i];
    if (!ped || ped.entry.placeholder || !ped.entry.model) return;
    if (ped.modelGroup) { touchLRU(i); return; }
    if (ped.loading) return;

    const existing = loadQueue.indexOf(i);
    if (existing !== -1) {
      if (!priority) return;
      loadQueue.splice(existing, 1);
    }
    if (priority) loadQueue.unshift(i);
    else loadQueue.push(i);

    if (!isLoadingModel) {
      if (priority) {
        if (bgLoadTimer) { clearTimeout(bgLoadTimer); bgLoadTimer = null; }
        processLoadQueue();
      } else if (!bgLoadTimer) {
        scheduleIdle(processLoadQueue, 280);
      }
    }
  }

  function processLoadQueue() {
    if (isLoadingModel || !loadQueue.length) return;
    const i = loadQueue.shift();
    const ped = pedestals[i];
    if (!ped || ped.entry.placeholder || !ped.entry.model || ped.modelGroup || ped.loading) {
      processLoadQueue();
      return;
    }
    isLoadingModel = true;
    ped.loading = true;
    loadExhibit(ped, function () {
      ped.loading = false;
      isLoadingModel = false;
      if (ped.modelGroup) {
        touchLRU(i);
        evictIfNeeded();
      }
      if (!loadQueue.length) return;
      const nextIdx = loadQueue[0];
      const isUrgent = (currentIndex >= 0 && Math.abs(nextIdx - currentIndex) <= 1) || nextIdx === centerIndex;
      if (isUrgent && currentIndex >= 0 && nextIdx === currentIndex) {
        scheduleIdle(processLoadQueue, 60);
      } else {
        const gap = (i === centerIndex) ? 550 : 320;
        scheduleIdle(processLoadQueue, gap);
      }
    });
  }

  // Load focused exhibit first, then its direct neighbors
  function ensureAround(i) {
    if (i - 1 >= 0) enqueueLoad(i - 1, true);
    if (i + 1 < pedestals.length) enqueueLoad(i + 1, true);
    enqueueLoad(i, true);
  }

  // Load a GLB exhibit onto its pedestal
  function loadExhibit(ped, done) {
    const loader = getSharedGltfLoader();
    const useMobileAsset = isLowEnd && ped.entry.model_mobile;
    const src = useMobileAsset ? ped.entry.model_mobile : ped.entry.model;

    function doLoad(url) {
      loader.load(url, onSuccess, undefined, function (err) {
        if (useMobileAsset && url.indexOf('-mobile.glb') !== -1) {
          doLoad(url.replace('-mobile.glb', '.glb'));
        } else {
          console.error('[PCB Hall] GLB load error:', err);
          done();
        }
      });
    }

    function onSuccess(gltf) {
      const obj = gltf.scene;
      const modelGroup = new THREE.Group();
      const pedIdx = pedestals.indexOf(ped);
      const isFocusedNow = (pedIdx === currentIndex) || (currentIndex < 0 && pedIdx === centerIndex);

      const REFERENCE_DIM = 0.10;
      const box = new THREE.Box3().setFromObject(obj);
      const center = box.getCenter(new THREE.Vector3());
      const s = (MODEL_SIZE * (ped.entry.scale || 1)) / REFERENCE_DIM;
      obj.scale.setScalar(s);
      obj.position.sub(center.multiplyScalar(s));
      modelGroup.add(obj);

      obj.traverse(function (child) {
        if (child.isMesh) {
          child.castShadow = !isMobile && isFocusedNow;
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          const maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 1);
          const isArmi = ped.entry.enhance === 'armi';
          mats.forEach(function (m) {
            if (!m) return;
            if (m.map) {
              m.map.colorSpace = THREE.SRGBColorSpace;
              if (maxAniso > 1) m.map.anisotropy = maxAniso;
            }
            if (m.emissiveMap) m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
            if (!isArmi && m.isMeshStandardMaterial) {
              if ((m.metalness || 0) < 0.35) {
                m.roughness = Math.max(m.roughness || 0.5, 0.48);
                m.envMapIntensity = 0.5;
                if (m.color) {
                  const lum = m.color.r * 0.299 + m.color.g * 0.587 + m.color.b * 0.114;
                  if (lum > 0.72) m.color.multiplyScalar(0.80);
                }
              }
            }
          });
        }
      });

      if (ped.entry.enhance === 'armi' && typeof ArmiPcbEnhance !== 'undefined') {
        ped.armiState = ArmiPcbEnhance.process(modelGroup, {
          castShadow: !isMobile && isFocusedNow,
          receiveShadow: !isMobile
        });
      }

      modelGroup.rotation.order = 'YXZ';
      modelGroup.rotation.x = Math.PI / 3;

      modelGroup.position.y = 0;
      modelGroup.scale.setScalar(1);
      modelGroup.updateMatrixWorld(true);
      const rotatedBox = new THREE.Box3().setFromObject(modelGroup);
      const FLOAT_BOTTOM = PEDESTAL_TOP_Y + 0.25;
      modelGroup.userData.baseY = FLOAT_BOTTOM - rotatedBox.min.y;
      modelGroup.position.y = modelGroup.userData.baseY;
      modelGroup.userData.baseRotX = Math.PI / 3;
      modelGroup.userData.spawnFlash = 0;

      if (prefersReducedMotion) {
        modelGroup.scale.setScalar(1);
        modelGroup.rotation.y = ped.angle;
        modelGroup.userData.grow = 1;
        modelGroup.userData.spawnRingFired = true;
        modelGroup.visible = true;
      } else {
        modelGroup.scale.setScalar(0.001);
        modelGroup.position.y = modelGroup.userData.baseY - 0.42;
        modelGroup.rotation.x = Math.PI / 2;
        modelGroup.rotation.y = ped.angle - Math.PI * 1.33;
        modelGroup.userData.grow = 0;
        modelGroup.userData.prevSpin = 0;
        modelGroup.userData.spawnRingFired = false;
        // Wait hidden until the pedestal has risen past 72% so the flourish happens above the floor!
        modelGroup.visible = ped.lift >= 0.72;
      }

      removeHologram(ped);
      ped.liftGroup.add(modelGroup);
      ped.modelGroup = modelGroup;
      done();
    }

    doLoad(src);
  }

  // ─────────────────────────────────────────────────────────────
  // Floating dust motes in the light
  // ─────────────────────────────────────────────────────────────
  function createTextTexture(text) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    ctx.font = '900 96px Arial, "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, 64, 64);
    return new THREE.CanvasTexture(canvas);
  }

  function buildDust() {
    const totalCount = isMobile ? 90 : Math.min(320, 140 + pedestals.length * 20);
    const spreadX = HALL_R * 1.6, spreadZ = HALL_R;

    const letters = ['P', 'C', 'B'];
    dust = new THREE.Group();

    letters.forEach(function (letter) {
      const count = Math.floor(totalCount / 3);
      const pos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        pos[i * 3] = (Math.random() - 0.5) * spreadX;
        pos[i * 3 + 1] = Math.random() * 6;
        pos[i * 3 + 2] = (Math.random() - 0.5) * spreadZ - 1;
        dustVels.push(0.0015 + Math.random() * 0.003);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));

      const mat = new THREE.PointsMaterial({
        color: 0xcffff0, size: 0.1, transparent: true, opacity: 0.48,
        blending: THREE.AdditiveBlending, depthWrite: false,
        map: createTextTexture(letter)
      });
      const pts = new THREE.Points(geo, mat);
      pts.renderOrder = 14;
      dust.add(pts);
    });

    scene.add(dust);
  }

  // ─────────────────────────────────────────────────────────────
  // Camera moves
  // ─────────────────────────────────────────────────────────────
  function focusView(i) {
    const ped = pedestals[i];
    const arcCenter = new THREE.Vector3(0, 0, -ARC_RADIUS);
    const dir = ped.pos.clone().sub(arcCenter).setY(0).normalize();

    const dist = isMobile ? 3.4 : 3.05;
    const camY = isMobile ? 2.1 : 2.3;
    const targetY = isMobile ? 1.35 : 1.95;

    const pos = ped.pos.clone().add(dir.multiplyScalar(dist));
    pos.y = camY;
    return { pos: pos, target: new THREE.Vector3(ped.pos.x, targetY, ped.pos.z) };
  }

  function isPortraitOverview() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    return h > 0 ? (w / h) < 0.95 : w <= 768;
  }

  function overviewView() {
    if (isPortraitOverview()) {
      const dist = Math.max(HALL_R * 1.48, HALL_R + 5.8);
      const az = -76 * (Math.PI / 180);
      const el = 33 * (Math.PI / 180);
      const target = new THREE.Vector3(0, 1.85, -ARC_RADIUS * 0.34);
      const horiz = dist * Math.cos(el);
      return {
        pos: new THREE.Vector3(
          target.x + horiz * Math.sin(az),
          target.y + dist * Math.sin(el),
          target.z + horiz * Math.cos(az)
        ),
        target: target
      };
    }

    const dist = HALL_R + 2.5;
    return {
      pos: new THREE.Vector3(0, dist * 0.42, dist),
      target: new THREE.Vector3(0, 1.6, -ARC_RADIUS * 0.35)
    };
  }

  function tweenCamera(view, dur) {
    camTween = {
      fromPos: camera.position.clone(), toPos: view.pos,
      fromTarget: controls.target.clone(), toTarget: view.target,
      start: clock.getElapsedTime(), dur: dur || 1.4
    };
    controls.enabled = false;
    controls.autoRotate = false;
  }

  function goTo(i, dur) {
    if (!pedestals.length) return;
    if (intro.active) skipIntro(false);
    currentIndex = ((i % pedestals.length) + pedestals.length) % pedestals.length;
    ensureAround(currentIndex);
    retargetRig(currentIndex);
    updateModelShadows(currentIndex);
    const tweenDur = dur || 1.4;
    tweenCamera(focusView(currentIndex), tweenDur);
    const targetPed = pedestals[currentIndex];
    if (targetPed && targetPed.modelGroup && targetPed.modelGroup.userData.grow >= 1) {
      targetPed.frontAlign = {
        fromY: null,
        toY: null,
        start: clock.getElapsedTime() + tweenDur * 0.25,
        dur: tweenDur * 0.85
      };
    }
    updateUI();
  }

  function goOverview() {
    if (intro.active) skipIntro(false);
    currentIndex = -1;
    retargetRig(-1);
    updateModelShadows(centerIndex);
    tweenCamera(overviewView(), 1.6);
    updateUI();
  }

  // ── Easing helpers ──
  function smoothstep(edge0, edge1, x) {
    const t = Math.min(Math.max((x - edge0) / Math.max(edge1 - edge0, 1e-6), 0), 1);
    return t * t * (3 - 2 * t);
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function easeInOutSine(t) {
    return -(Math.cos(Math.PI * t) - 1) * 0.5;
  }

  // ─────────────────────────────────────────────────────────────
  // UI: info panel, dots, arrows, skip, replay
  // ─────────────────────────────────────────────────────────────
  function buildUI() {
    if (dotsEl) {
      pedestals.forEach(function (_, i) {
        const dot = document.createElement('button');
        dot.className = 'pcb-hall__dot';
        dot.setAttribute('aria-label', '전시 ' + (i + 1));
        dot.addEventListener('click', function () { goTo(i); });
        dotsEl.appendChild(dot);
      });
    }
    if (prevBtn) prevBtn.addEventListener('click', function () { goTo(currentIndex < 0 ? centerIndex : currentIndex - 1); });
    if (nextBtn) nextBtn.addEventListener('click', function () { goTo(currentIndex < 0 ? centerIndex : currentIndex + 1); });
    if (overviewBtn) overviewBtn.addEventListener('click', goOverview);
    if (skipBtn) skipBtn.addEventListener('click', function () { skipIntro(true); });
    if (replayBtn) {
      replayBtn.addEventListener('click', function () {
        if (!pedestals.length) return;
        startIntroSequence(true);
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;

      if (intro.active) {
        if (e.key === 'Escape' || e.code === 'Space') {
          e.preventDefault();
          skipIntro(true);
        }
        return;
      }
      if (e.key === 'ArrowLeft' || e.code === 'KeyA') goTo(currentIndex < 0 ? centerIndex : currentIndex - 1);
      if (e.key === 'ArrowRight' || e.code === 'KeyD') goTo(currentIndex < 0 ? centerIndex : currentIndex + 1);
    });
  }

  function updateUI() {
    if (dotsEl) {
      Array.prototype.forEach.call(dotsEl.children, function (dot, i) {
        dot.classList.toggle('is-active', i === currentIndex);
      });
    }
    if (!infoEl) return;

    if (currentIndex < 0 || intro.active) {
      infoEl.classList.remove('is-visible');
      return;
    }
    const entry = pedestals[currentIndex].entry;
    let html = '';
    if (entry.year) html += '<p class="pcb-exhibit-info__year">EXHIBIT ' + String(currentIndex + 1).padStart(2, '0') + ' / ' + String(pedestals.length).padStart(2, '0') + ' — ' + esc(entry.year) + '</p>';
    else html += '<p class="pcb-exhibit-info__year">EXHIBIT ' + String(currentIndex + 1).padStart(2, '0') + ' / ' + String(pedestals.length).padStart(2, '0') + '</p>';
    html += '<h2 class="pcb-exhibit-info__title">' + esc(entry.title) + '</h2>';
    if (entry.subtitle) html += '<p class="pcb-exhibit-info__subtitle">' + esc(entry.subtitle) + '</p>';
    if (entry.description) html += '<p class="pcb-exhibit-info__desc">' + esc(entry.description).replace(/&lt;br\s*\/?&gt;/gi, '<br>') + '</p>';
    html += '<div class="pcb-exhibit-info__tags">';
    (entry.tags || []).forEach(function (tag) { html += '<span class="badge badge--accent">' + esc(tag) + '</span>'; });
    html += '</div>';
    html += '<div class="pcb-exhibit-info__actions">';
    if (entry.links) {
      const pageUrl = safeUrl(entry.links.page);
      const ghUrl = safeUrl(entry.links.github);
      const ytUrl = safeUrl(entry.links.youtube);
      const blogUrl = safeUrl(entry.links.blog);
      if (pageUrl) html += '<a href="' + esc(pageUrl) + '" class="btn btn--primary">상세 보기 →</a>';
      if (ghUrl) html += '<a href="' + esc(ghUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn--ghost">GitHub</a>';
      if (ytUrl) html += '<a href="' + esc(ytUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn--ghost">YouTube</a>';
      if (blogUrl) html += '<a href="' + esc(blogUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn--ghost">Blog</a>';
    }
    html += '</div>';
    infoEl.innerHTML = html;
    infoEl.classList.add('is-visible');
  }

  // ─────────────────────────────────────────────────────────────
  // Wheel navigation between exhibits
  // ─────────────────────────────────────────────────────────────
  function initWheelNav() {
    let acc = 0, lastNav = 0;
    renderer.domElement.addEventListener('wheel', function (e) {
      if (e.shiftKey) {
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
        return;
      }
      e.stopImmediatePropagation();
      const rect = container.getBoundingClientRect();
      if (rect.top < -12) return;
      if (intro.active) return; // let page scroll stay untouched or ignore stray wheels during intro
      const dir = e.deltaY > 0 ? 1 : -1;
      if (dir > 0 && currentIndex === pedestals.length - 1) return;
      e.preventDefault();
      const now = performance.now();
      if (camTween || now - lastNav < 650) { acc = 0; return; }
      acc = (acc * dir >= 0 ? acc : 0) + e.deltaY;
      if (Math.abs(acc) < 35) return;
      acc = 0; lastNav = now;
      if (currentIndex < 0) goTo(centerIndex);
      else if (dir > 0) goTo(Math.min(currentIndex + 1, pedestals.length - 1));
      else if (currentIndex > 0) goTo(currentIndex - 1);
    }, { capture: true, passive: false });
  }

  // ─────────────────────────────────────────────────────────────
  // Click a pedestal to walk to it
  // ─────────────────────────────────────────────────────────────
  function initRaycast() {
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0, downY = 0;

    renderer.domElement.addEventListener('pointerdown', function (e) {
      downX = e.clientX; downY = e.clientY;
    });
    renderer.domElement.addEventListener('pointerup', function (e) {
      if (intro.active) return;
      if (Math.abs(e.clientX - downX) > 6 || Math.abs(e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const groups = pedestals.map(function (p) { return p.liftGroup; });
      const hits = raycaster.intersectObjects(groups, true);
      if (!hits.length) return;
      for (let h = 0; h < hits.length; h++) {
        let obj = hits[h].object;
        while (obj) {
          const idx = groups.indexOf(obj);
          if (idx !== -1) {
            if (idx !== currentIndex) { goTo(idx); return; }
            break;
          }
          obj = obj.parent;
        }
      }
    });
  }

  // Pause rendering while the hall is scrolled out of view or tab is hidden
  function initVisibilityPause() {
    if (typeof IntersectionObserver !== 'undefined') {
      new IntersectionObserver(function (entries) {
        isInView = entries[0].isIntersecting;
        if (isInView) {
          startLoop();
        } else if (animRafId) {
          cancelAnimationFrame(animRafId);
          animRafId = 0;
        }
      }, { threshold: 0.02 }).observe(container);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (animRafId) { cancelAnimationFrame(animRafId); animRafId = 0; }
      } else {
        startLoop();
      }
    });
  }

  // ─────────────────────────────────────────────────────────────
  // Main loop
  // ─────────────────────────────────────────────────────────────
  let perfFrames = 0;
  let perfAccum = 0;
  let dprDowngraded = false;

  function startLoop() {
    if (animRafId || !isInView || contextLost || document.hidden) return;
    if (clock) lastT = clock.getElapsedTime();
    animRafId = requestAnimationFrame(animate);
  }

  function animate() {
    animRafId = 0;
    if (!isInView || contextLost || document.hidden) return;
    animRafId = requestAnimationFrame(animate);

    const t = clock.getElapsedTime();
    const rawDt = t - lastT;
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    lastT = t;

    // Runtime adaptive DPR: if sustained FPS dips below 28, step down to DPR 1.0
    if (!dprDowngraded && rawDt > 0 && rawDt < 0.25) {
      perfFrames++;
      perfAccum += rawDt;
      if (perfFrames >= 45) {
        const avgFps = perfFrames / perfAccum;
        if (avgFps < 28 && renderer.getPixelRatio() > 1) {
          renderer.setPixelRatio(1);
          dprDowngraded = true;
        }
        perfFrames = 0;
        perfAccum = 0;
      }
    }

    // Cinematic intro OR interactive camera tween
    if (intro.active) {
      updateIntro(dt);
    } else if (camTween) {
      const k = Math.min((t - camTween.start) / camTween.dur, 1);
      const e = easeInOutCubic(k);
      camera.position.lerpVectors(camTween.fromPos, camTween.toPos, e);
      controls.target.lerpVectors(camTween.fromTarget, camTween.toTarget, e);
      if (k >= 1) {
        camTween = null;
        controls.enabled = true;
      }
    }

    // Real dynamic light rig modulation (synced with spotlight fade during intro, gentle breathing in gallery)
    if (rig) {
      if (intro.active) {
        const mainPed = (intro.activeRigIdx >= 0) ? pedestals[intro.activeRigIdx] : null;
        const mainFade = mainPed ? mainPed.lightFade : 0;
        rig.spot.intensity = (26.0 + Math.sin(t * 1.0) * 1.4) * mainFade;
        rig.frontKey.intensity = 7.5 * mainFade;
        rig.rim.intensity = 3.0 * mainFade;
        for (let k = 0; k < rig.nSpots.length; k++) {
          const ns = rig.nSpots[k];
          const nbPed = (ns.pedIdx >= 0) ? pedestals[ns.pedIdx] : null;
          ns.light.intensity = 10.0 * (nbPed ? nbPed.lightFade : 0);
        }
      } else {
        rig.spot.intensity = 26.0 + Math.sin(t * 1.0) * 1.6;
        rig.frontKey.intensity = 7.5;
        rig.rim.intensity = 3.0;
        for (let k = 0; k < rig.nSpots.length; k++) {
          rig.nSpots[k].light.intensity = 10.0;
        }
      }
    }

    // Pedestals: exhibit materialization/orbit, floor hatch, photorealistic overhead spotlight
    pedestals.forEach(function (ped, i) {
      const focused = (i === currentIndex) || (intro.active && i === intro.activeRigIdx);
      const readyForExhibit = ped.lift >= 0.72;
      const topEmergence = smoothstep(0.14, 0.34, ped.lift);

      if (ped.modelGroup) {
        const mg = ped.modelGroup;
        const baseY = mg.userData.baseY || MODEL_Y;
        const bobY = Math.sin(t * 0.8 + ped.phase) * 0.045;

        if (!readyForExhibit) {
          mg.visible = false;
        } else {
          mg.visible = true;
          if (mg.userData.grow < 1) {
            mg.userData.grow = Math.min(mg.userData.grow + dt * 0.95, 1);
            if (mg.userData.grow <= 0) {
              mg.scale.setScalar(0.001);
              mg.position.y = baseY - 0.42;
            } else {
              if (!mg.userData.spawnRingFired) {
                mg.userData.spawnRingFired = true;
                ped.spawnFlash = 1.0;
                if (!ped.spawnRing) {
                  if (!sharedSpawnRingGeo) {
                    sharedSpawnRingGeo = new THREE.RingGeometry(0.45, 0.56, 36);
                    sharedSpawnRingGeo.rotateX(-Math.PI / 2);
                  }
                  const srMat = new THREE.MeshBasicMaterial({
                    color: 0x00e5a0, transparent: true, opacity: 0.55,
                    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, dithering: true
                  });
                  const srMesh = new THREE.Mesh(sharedSpawnRingGeo, srMat);
                  srMesh.position.y = PEDESTAL_TOP_Y + 0.025;
                  srMesh.renderOrder = 6;
                  srMesh.raycast = noopRaycast;
                  srMesh.userData.p = 0;
                  ped.liftGroup.add(srMesh);
                  ped.spawnRing = srMesh;
                }
              }
              const p = mg.userData.grow;
              const c1 = 1.15;
              const c3 = c1 + 1;
              const scaleEase = Math.max(0.001, 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2));
              const easeOutQuart = 1 - Math.pow(1 - p, 4);
              const easeOutCube = 1 - Math.pow(1 - p, 3);

              mg.scale.setScalar(scaleEase);
              mg.position.y = (baseY - 0.42 * (1 - easeOutCube)) + bobY * easeOutCube;
              mg.rotation.x = (Math.PI / 2) + ((mg.userData.baseRotX || Math.PI / 3) - Math.PI / 2) * easeOutCube;

              const targetSpin = Math.PI * 1.33 * easeOutQuart;
              const deltaSpin = targetSpin - (mg.userData.prevSpin || 0);
              mg.userData.prevSpin = targetSpin;
              mg.rotation.y += deltaSpin;
            }
          } else if (ped.frontAlign) {
            const fa = ped.frontAlign;
            if (t < fa.start) {
              mg.rotation.y += 0.18 * dt;
              mg.position.y = baseY + bobY;
            } else {
              if (fa.fromY === null) {
                const TWO_PI = Math.PI * 2;
                let delta = ((ped.angle - mg.rotation.y) % TWO_PI + TWO_PI) % TWO_PI;
                if (delta < 0.8) delta += TWO_PI;
                fa.fromY = mg.rotation.y;
                fa.toY = mg.rotation.y + delta;
              }
              const fk = Math.min((t - fa.start) / fa.dur, 1);
              const fe = 1 - Math.pow(1 - fk, 3);
              mg.rotation.y = fa.fromY + (fa.toY - fa.fromY) * fe;
              mg.position.y = baseY + bobY;
              if (fk >= 1) ped.frontAlign = null;
            }
          } else {
            mg.rotation.y += (focused ? 0.36 : 0.12) * dt;
            mg.position.y = baseY + bobY;
          }

          if (ped.armiState && typeof ArmiPcbEnhance !== 'undefined') {
            ArmiPcbEnhance.animate(ped.armiState, t, t);
          }
        }
      }

      // Animate & clean up pedestal spawn shockwave ring
      if (ped.spawnRing) {
        const sr = ped.spawnRing;
        sr.userData.p += dt * 1.35;
        if (sr.userData.p >= 1) {
          ped.liftGroup.remove(sr);
          sr.material.dispose();
          ped.spawnRing = null;
        } else {
          const sp = sr.userData.p;
          const ease = 1 - Math.pow(1 - sp, 3);
          sr.scale.setScalar(1 + ease * 0.95);
          sr.material.opacity = (1 - sp) * (1 - sp) * 0.52;
        }
      }
      if (ped.spawnFlash > 0) {
        ped.spawnFlash = Math.max(0, ped.spawnFlash - dt * 1.4);
      }

      if (ped.holo) {
        ped.holo.visible = readyForExhibit;
        if (readyForExhibit) {
          ped.holo.rotation.y += 0.6 * dt;
          ped.holo.children[1].rotation.y -= 1.44 * dt;
          ped.holo.children[1].rotation.x += 0.6 * dt;
          ped.holo.position.y = MODEL_Y + Math.sin(t * 1.1 + ped.phase) * 0.06;
          const pulse = 0.35 + Math.sin(t * 2 + ped.phase) * 0.2;
          ped.holo.children[0].material.opacity = pulse;
        }
      }

      if (ped.focusProgress === undefined) ped.focusProgress = focused ? 1 : 0;
      ped.focusProgress += ((focused ? 1 : 0) - ped.focusProgress) * Math.min(dt * 4.0, 1.0);

      const flash = ped.spawnFlash || 0;

      // Floor hatch portal visuals
      ped.hatchRingMat.opacity = Math.min(1, ped.hatchGlow + flash * 0.35);
      ped.hatchDiscMat.opacity = ped.hatchWell;

      // Pedestal top accent ring & projected top spotlight pool
      const ringBase = 0.28 + (0.56 - 0.28) * ped.focusProgress;
      ped.ringMat.opacity = Math.min(1, (ringBase + Math.sin(t * 1.0 + ped.phase) * 0.08 + flash * 0.45) * topEmergence);
      ped.topPoolMat.opacity = Math.min(0.65, ped.lightFade * topEmergence * (0.24 + 0.18 * ped.focusProgress + flash * 0.14));

      // Photorealistic per-pedestal overhead spotlight rig
      if (ped.spot) {
        const sp = ped.spot;
        const lf = ped.lightFade;

        // Mechanical head elevation: sweeps smoothly from outward offset into straight-down lock (-π/2)
        const curElev = -Math.PI / 2 + BEAM_SWEEP_OFFSET * (1 - ped.aimLock);
        sp.headGroup.rotation.x = -curElev;

        // Recessed Fresnel lens emission
        sp.lensMat.emissiveIntensity = (2.5 + 1.15 * ped.focusProgress + flash * 0.75) * lf;

        // GLSL volumetric shaft uniforms
        const breath = Math.sin(t * 0.9 + ped.phase) * 0.022;
        const beamInt = sp.standbyIntensity + (sp.focusIntensity - sp.standbyIntensity) * ped.focusProgress + breath + flash * 0.14;
        sp.beamMat.uniforms.uFade.value = lf;
        sp.beamMat.uniforms.uIntensity.value = Math.max(0.05, beamInt);
        sp.beamMat.uniforms.uTime.value = t;

        // Optical aperture glare billboard
        sp.glareMat.uniforms.uFade.value = lf * (0.76 + 0.24 * ped.focusProgress + flash * 0.18);

        // Dynamic elliptical light pool projected onto the mirror floor
        if (lf > 0.005) {
          const cosE = Math.cos(curElev);
          const dy = Math.sin(curElev); // negative (downward)
          const dx = Math.sin(sp.outPan) * cosE;
          const dz = Math.cos(sp.outPan) * cosE;
          const hitDist = (0.015 - FIXTURE_PIVOT_Y) / dy;
          const hitX = dx * hitDist;
          const hitZ = dz * hitDist;
          const stretch = 1.0 / Math.max(0.45, -dy);
          const baseDiam = 3.55;
          sp.floorPool.visible = true;
          sp.floorPool.position.set(hitX, 0.015, hitZ);
          sp.floorPool.rotation.y = sp.outPan;
          sp.floorPool.scale.set(baseDiam, baseDiam * stretch, 1);
          sp.floorPoolMat.opacity = Math.min(0.55, lf * (0.28 + 0.16 * ped.focusProgress + flash * 0.12));
        } else {
          sp.floorPool.visible = false;
        }
      }
    });

    // Dust drifts upward
    if (dust) {
      let vIdx = 0;
      dust.children.forEach(function (points) {
        const arr = points.geometry.attributes.position.array;
        const count = arr.length / 3;
        for (let i = 0; i < count; i++) {
          arr[i * 3 + 1] += dustVels[vIdx++] * dt * 60;
          if (arr[i * 3 + 1] > 6) arr[i * 3 + 1] = -1;
        }
        points.geometry.attributes.position.needsUpdate = true;
      });
    }

    if (!intro.active) {
      controls.update();
    }
    renderer.render(scene, camera);
  }

  // ─────────────────────────────────────────────────────────────
  // Procedural Museum IBL, Geometry Merge, Fresnel Lens & GLSL Shaders
  // ─────────────────────────────────────────────────────────────
  function mergeStaticParts(geometries) {
    if (typeof THREE.mergeGeometries !== 'function' || !geometries || geometries.length === 0) {
      return null;
    }
    const normalized = geometries.map(function (raw) {
      const g = raw.index ? raw.toNonIndexed() : raw.clone();
      Object.keys(g.attributes).forEach(function (attr) {
        if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
          g.deleteAttribute(attr);
        }
      });
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) {
        const count = g.attributes.position.count;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }
      return g;
    });
    const merged = THREE.mergeGeometries(normalized, false);
    normalized.forEach(function (g) { g.dispose(); });
    if (merged) {
      geometries.forEach(function (g) { g.dispose(); });
    }
    return merged;
  }

  function createHallEnvMap(targetRenderer) {
    if (typeof THREE.PMREMGenerator === 'undefined') return null;
    try {
      const pmrem = new THREE.PMREMGenerator(targetRenderer);
      pmrem.compileEquirectangularShader();
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x06070d);

      const dome = new THREE.Mesh(
        new THREE.PlaneGeometry(8, 8),
        new THREE.MeshBasicMaterial({ color: 0xfff0d8, side: THREE.DoubleSide })
      );
      dome.position.set(0, 5.5, 0);
      dome.rotation.x = Math.PI / 2;
      envScene.add(dome);

      const leftPanel = new THREE.Mesh(
        new THREE.PlaneGeometry(5, 2.2),
        new THREE.MeshBasicMaterial({ color: 0xa8ccff, side: THREE.DoubleSide })
      );
      leftPanel.position.set(-5, 2.2, 2);
      leftPanel.lookAt(0, 0, 0);
      envScene.add(leftPanel);

      const rightPanel = new THREE.Mesh(
        new THREE.PlaneGeometry(5, 2.2),
        new THREE.MeshBasicMaterial({ color: 0xffe4c4, side: THREE.DoubleSide })
      );
      rightPanel.position.set(5, 2.2, 2);
      rightPanel.lookAt(0, 0, 0);
      envScene.add(rightPanel);

      const rearRim = new THREE.Mesh(
        new THREE.PlaneGeometry(6, 1.8),
        new THREE.MeshBasicMaterial({ color: 0xdbe8ff, side: THREE.DoubleSide })
      );
      rearRim.position.set(0, 2.0, -5.5);
      rearRim.lookAt(0, 0, 0);
      envScene.add(rearRim);

      const envRT = pmrem.fromScene(envScene, 0.04);
      [dome, leftPanel, rightPanel, rearRim].forEach(function (m) {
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

  function getFresnelLensTexture() {
    if (sharedFresnelLensTex) return sharedFresnelLensTex;
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    const half = size / 2;

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);

    const g = ctx.createRadialGradient(half, half, 2, half, half, half);
    g.addColorStop(0.0, '#ffffff');
    g.addColorStop(0.32, '#f2f2f2');
    g.addColorStop(0.65, '#9a9a9a');
    g.addColorStop(0.88, '#383838');
    g.addColorStop(1.0, '#000000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    // Concentric Fresnel prism grooves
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

  // Photorealistic GLSL volumetric spotlight cone (adapted from ARMI PCB to museum hall scale)
  function createHallBeamMaterial(hexColor, intensity) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(hexColor) },
        uIntensity: { value: intensity },
        uFade: { value: 0.0 },
        uTime: { value: 0.0 }
      },
      vertexShader: [
        'varying vec2 vUv;',
        'varying vec3 vWorldPos;',
        'varying vec3 vWorldNormal;',
        'varying vec3 vBeamAxis;',
        'void main() {',
        '  vUv = uv;',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vWorldPos = wp.xyz;',
        '  vWorldNormal = normalize(mat3(modelMatrix) * normal);',
        '  vBeamAxis = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uColor;',
        'uniform float uIntensity;',
        'uniform float uFade;',
        'uniform float uTime;',
        'varying vec2 vUv;',
        'varying vec3 vWorldPos;',
        'varying vec3 vWorldNormal;',
        'varying vec3 vBeamAxis;',
        'void main() {',
        '  if (uFade <= 0.001) discard;',
        '  // t = 0 at lens aperture, t = 1 near floor',
        '  float t = clamp(1.0 - vUv.y, 0.0, 1.0);',
        '  // Smooth aperture entry + physical museum-height atmospheric decay staying vivid through PCB height',
        '  float nearFade = smoothstep(0.0, 0.028, t);',
        '  float farFade = smoothstep(1.0, 0.78, t);',
        '  float distFalloff = pow(1.0 - t * 0.56, 1.55) * farFade / (1.0 + t * 1.45);',
        '  float axial = nearFade * distFalloff;',
        '  // View-dependent Fresnel soft edge + collimated hot center spine (eliminates hard cone edges)',
        '  vec3 N = normalize(vWorldNormal);',
        '  vec3 V = normalize(cameraPosition - vWorldPos);',
        '  float ndv = clamp(dot(N, V), 0.0, 1.0);',
        '  float softEdge = pow(ndv, 2.25);',
        '  float hotCore = pow(ndv, 5.2) * exp(-t * 2.0);',
        '  // Dissolve cylinder wall when viewed steeply down/up the axis so no rim artifact appears',
        '  float axisAlign = abs(dot(normalize(vBeamAxis), V));',
        '  float angleFade = 1.0 - smoothstep(0.62, 0.92, axisAlign);',
        '  // Soft floor termination right above mirror plane (no razor-sharp intersection seam)',
        '  float floorClip = smoothstep(-0.02, 0.44, vWorldPos.y);',
        '  // Subtle drifting museum haze shimmer inside the beam',
        '  float haze = 0.90 + 0.10 * sin(vWorldPos.y * 2.0 - uTime * 0.75 + vWorldPos.x * 1.35 + vWorldPos.z * 1.15)',
        '                    * cos(vWorldPos.x * 1.05 + vWorldPos.z * 1.55 + uTime * 0.45);',
        '  float profile = softEdge * 0.64 + hotCore * 0.86;',
        '  float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;',
        '  float alpha = clamp(axial * profile * angleFade * floorClip * haze * uIntensity * uFade + dither, 0.0, 0.85);',
        '  if (alpha <= 0.001) discard;',
        '  // Warm tungsten filament ignition tint transitioning to crisp gallery color temperature',
        '  float warmShift = (1.0 - smoothstep(0.0, 0.48, uFade)) * 0.36;',
        '  vec3 baseCol = mix(uColor, vec3(1.0, 0.82, 0.56), warmShift);',
        '  float coreRatio = hotCore / max(profile, 0.001);',
        '  vec3 col = mix(baseCol, vec3(1.0), clamp(coreRatio * 0.58, 0.0, 0.72));',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide
    });
  }

  // View-angle-responsive optical aperture glare billboard at the snoot mouth
  function createHallLensGlareMaterial(hexColor, size, strength) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(hexColor) },
        uSize: { value: size },
        uStrength: { value: strength },
        uFade: { value: 0.0 }
      },
      vertexShader: [
        'uniform float uSize;',
        'uniform float uFade;',
        'varying vec2 vUv;',
        'varying float vFacing;',
        'void main() {',
        '  vUv = uv;',
        '  vec3 centerWorld = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;',
        '  vec3 beamDir = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));',
        '  vec3 toCam = normalize(cameraPosition - centerWorld);',
        '  float facing = dot(beamDir, toCam);',
        '  vFacing = facing;',
        '  float sz = uSize * mix(0.62, 1.28, smoothstep(-0.08, 0.95, facing)) * (0.45 + 0.55 * uFade);',
        '  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);',
        '  vec3 camUp    = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);',
        '  vec3 worldPos = centerWorld + toCam * 0.06 + (camRight * position.x + camUp * position.y) * sz;',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uColor;',
        'uniform float uStrength;',
        'uniform float uFade;',
        'varying vec2 vUv;',
        'varying float vFacing;',
        'void main() {',
        '  if (uFade <= 0.001) discard;',
        '  float vis = smoothstep(-0.10, 0.42, vFacing);',
        '  if (vis <= 0.001) discard;',
        '  vec2 p = (vUv - 0.5) * 2.0;',
        '  float r = length(p);',
        '  if (r >= 1.0) discard;',
        '  float core = exp(-r * r * 14.0);',
        '  float halo = exp(-r * 3.8) * (1.0 - smoothstep(0.62, 1.0, r));',
        '  float rayH = exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 3.2);',
        '  float rayV = exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 3.2);',
        '  float glint = (rayH + rayV * 0.65) * 0.24 * smoothstep(0.22, 0.95, vFacing);',
        '  float alpha = clamp((core * 0.95 + halo * 0.42 + glint) * vis * uFade * uStrength, 0.0, 0.92);',
        '  if (alpha <= 0.001) discard;',
        '  vec3 col = mix(uColor, vec3(1.0), clamp(core * 0.85, 0.0, 1.0));',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending
    });
  }

  // ─────────────────────────────────────────────────────────────
  function onResize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (w <= 0 || h <= 0) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);

    if (intro.active && pedestals.length) {
      intro.shots = computeIntroShots();
    }

    const nowPortrait = isPortraitOverview();
    if (nowPortrait !== lastPortraitOverview) {
      lastPortraitOverview = nowPortrait;
      if (currentIndex === -1 && !intro.active) {
        tweenCamera(overviewView(), 0.9);
      }
    }
  }
})();
