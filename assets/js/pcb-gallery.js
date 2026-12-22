/* pcb-gallery.js — PCB 3D Exhibition Hall
 * A majestic museum-style hall: mirror floor, colonnade, spotlight beams,
 * rotating PCB models on pedestals, cinematic camera moves between exhibits.
 * Exhibit data is loaded from assets/data/pcb-models.yaml.
 *
 * Built to scale to MANY exhibits:
 *  - Hall geometry (arc radius, floor, pillars, fog, overview camera) is
 *    computed from the number of entries — add YAML entries, hall grows.
 *  - One shared light rig follows the focused pedestal instead of
 *    per-pedestal lights (forward renderer stays fast at any exhibit count).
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

  const loadingEl = document.getElementById('pcb-hall-loading');
  const curtainEl = document.getElementById('pcb-hall-curtain');
  const infoEl = document.getElementById('pcb-exhibit-info');
  const dotsEl = document.getElementById('pcb-hall-dots');
  const prevBtn = document.getElementById('pcb-hall-prev');
  const nextBtn = document.getElementById('pcb-hall-next');
  const overviewBtn = document.getElementById('pcb-hall-overview');

  if (typeof THREE === 'undefined') {
    if (loadingEl) loadingEl.innerHTML = '<p>3D 라이브러리를 불러오지 못했습니다.</p>';
    return;
  }

  const isMobile = window.innerWidth <= 768 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const isLowEnd = isMobile ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
    (navigator.deviceMemory && navigator.deviceMemory <= 4);

  let contextLost = false;
  let animRafId = 0;

  // ── Exhibit constants ──
  const PEDESTAL_TOP_Y = 1.41;     // top surface of pedestal
  const MODEL_Y = 2.05;            // resting height of exhibit center
  const MODEL_SIZE = 1.15;         // normalized max dimension of exhibits
  const ACCENT = 0x00e5a0;
  const CHORD = 3.4;               // distance between neighboring pedestals
  const MAX_SPREAD = Math.PI * 1.15; // pedestals never wrap further than ~207°
  const MAX_LOADED = isMobile ? 5 : 10; // LRU cap for simultaneously loaded GLBs

  // ── Shared geometries & loaders (avoid redundant allocations) ──
  let sharedGltfLoader = null;
  let sharedHoloOuterGeo = null;
  let sharedHoloInnerGeo = null;
  let sharedSpawnRingGeo = null;
  let sharedHallBeamAlpha = null;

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
  let HALL_R = 9;                  // mirror floor radius
  let PILLAR_R = 11.5;

  let scene, camera, renderer, controls;
  let pedestals = [];              // { entry, group, ring, ringMat, modelGroup, holo, beamMats, pos, angle, phase, loading }
  let rig = null;                  // shared light rig { spot, spotTarget, rim, nSpots: [..] }
  let dust, dustVels = [];
  let loadedOrder = [];            // pedestal indices in load order (LRU)
  let centerIndex = 0;             // pedestal of the FIRST YAML entry (hall center)
  let currentIndex = -1;           // -1 = overview
  let camTween = null;
  let idleTimer = null;
  let isInView = true;
  let lastPortraitOverview = false;
  let lastT = 0;
  const clock = new THREE.Clock();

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

    camera = new THREE.PerspectiveCamera(45, Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight), 0.05, PILLAR_R * 5);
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

    let hallEnvMap = null;

    // Handle GPU context loss gracefully
    let ctxNotice = null;
    renderer.domElement.addEventListener('webglcontextlost', (e) => {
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
    renderer.domElement.addEventListener('webglcontextrestored', () => {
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
    // Enable dithering to fix 8-bit banding/stepping artifacts on smooth subtle light breathing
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

    // Wheel steps between exhibits (Shift+wheel zooms); touch swipes navigate on mobile
    initWheelNav();

    // Idle → slow majestic auto-orbit
    controls.addEventListener('start', function () {
      controls.autoRotate = false;
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(function () { if (!camTween) controls.autoRotate = true; }, 7000);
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

    // Prioritize loading the center exhibit FIRST so the curtain reveal and
    // camera descent stay smooth at 60fps; remaining exhibits stagger in one
    // by one in the background without freezing the main thread.
    if (pedestals.length) {
      const centerPed = pedestals[centerIndex];
      const centerHasModel = !!(centerPed && !centerPed.entry.placeholder && centerPed.entry.model);
      enqueueLoad(centerIndex, true);
      const others = [];
      for (var pi = 0; pi < pedestals.length; pi++) {
        if (pi === centerIndex) continue;
        var p = pedestals[pi];
        if (!p.entry.placeholder && p.entry.model) others.push(pi);
      }
      others.sort(function (a, b) {
        const d = Math.abs(a - centerIndex) - Math.abs(b - centerIndex);
        return d !== 0 ? d : b - a;
      });
      // Cap startup background preload to MAX_LOADED so mobile does not
      // download & immediately evict closer exhibits via the LRU cap.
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

    // Reveal: hide loading, open curtain, cinematic descent to the first exhibit
    if (loadingEl) loadingEl.classList.add('is-hidden');
    setTimeout(function () {
      if (curtainEl) curtainEl.classList.add('is-open');
      setTimeout(function () {
        if (pedestals.length) goTo(centerIndex, 3.0);
      }, 700);
    }, 250);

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
  // Lighting — global ambience + ONE shared rig that follows focus
  // ─────────────────────────────────────────────────────────────
  function buildLighting() {
    // Balanced r170 physical-unit ambience so black solder-mask components & colonnade stay crisp
    scene.add(new THREE.AmbientLight(0x505878, 1.15));
    scene.add(new THREE.HemisphereLight(0x445577, 0x0c0d14, 0.9));

    // Cool front gallery fill so pedestals and background pillars retain architectural depth
    const fill = new THREE.DirectionalLight(0xaabbe0, 0.65);
    fill.position.set(0, 4.5, 10);
    scene.add(fill);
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
      rig.nSpots.push({ light: s, target: tgt });
    }
  }

  // Aim the rig at pedestal `i` (and its neighbors). i = -1 → hall center.
  function retargetRig(i) {
    const main = (i >= 0 && pedestals[i]) ? pedestals[i].pos : new THREE.Vector3(0, 0, 0);
    const arcCenter = new THREE.Vector3(0, 0, -ARC_RADIUS);
    const outDir = (i >= 0 && pedestals[i])
      ? main.clone().sub(arcCenter).setY(0).normalize()
      : new THREE.Vector3(0, 0, 1);

    rig.spot.position.set(main.x, 6.2, main.z);
    rig.spotTarget.position.set(main.x, PEDESTAL_TOP_Y, main.z);

    // Position front-angled key light on the viewer side (slightly offset to the side for relief)
    const sideDir = new THREE.Vector3(-outDir.z, 0, outDir.x);
    rig.frontKey.position.set(
      main.x + outDir.x * 2.5 + sideDir.x * 0.7,
      3.15,
      main.z + outDir.z * 2.5 + sideDir.z * 0.7
    );
    rig.frontKeyTarget.position.set(main.x, MODEL_Y, main.z);

    rig.rim.position.set(main.x - outDir.x * 1.2, 2.2, main.z - outDir.z * 1.2);

    for (let k = 0; k < 2; k++) {
      const nb = (i >= 0) ? pedestals[i + (k === 0 ? 1 : -1)] : null;
      const s = rig.nSpots[k];
      if (nb) {
        s.light.visible = true;
        s.light.position.set(nb.pos.x, 6.2, nb.pos.z);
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
      scene.add(mirror);

      // Dim the reflection so it reads as polished stone, not a perfect mirror
      const dimmer = new THREE.Mesh(
        new THREE.CircleGeometry(HALL_R, 48),
        new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.62 })
      );
      dimmer.rotation.x = -Math.PI / 2;
      dimmer.position.y = 0.005;
      scene.add(dimmer);
    } else {
      const floor = new THREE.Mesh(
        new THREE.CircleGeometry(PILLAR_R + 8, 48),
        new THREE.MeshStandardMaterial({ color: 0x0a0a10, metalness: 0.6, roughness: 0.3 })
      );
      floor.rotation.x = -Math.PI / 2;
      scene.add(floor);
    }

    // Outer floor beyond the mirror
    const outer = new THREE.Mesh(
      new THREE.RingGeometry(HALL_R, PILLAR_R + 12, 48),
      new THREE.MeshStandardMaterial({ color: 0x07070c, metalness: 0.2, roughness: 0.9 })
    );
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.002;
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
      ring.position.y = 0.012;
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
  // Pedestals + exhibits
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
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x1b1d28, metalness: 0.35, roughness: 0.38, envMapIntensity: 0.55 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4ad52, metalness: 1.0, roughness: 0.22, envMapIntensity: 1.15 });
    const seg = isMobile ? 32 : 48;

    // Share geometries across all pedestals to cut startup build time & VRAM
    const baseGeo = new THREE.CylinderGeometry(0.95, 1.05, 0.16, seg);
    const colGeo = new THREE.CylinderGeometry(0.5, 0.62, 1.1, seg);
    const bandGeo = new THREE.CylinderGeometry(0.545, 0.545, 0.04, seg);
    const topGeo = new THREE.CylinderGeometry(0.62, 0.56, 0.12, seg);
    const ringGeo = new THREE.TorusGeometry(0.56, 0.018, 8, 64);
    const beamDefs = [{ rTop: 0.16, rBot: 1.35, o: 0.045 }, { rTop: 0.10, rBot: 0.85, o: 0.07 }];
    const beamGeos = beamDefs.map(function (b) {
      return new THREE.CylinderGeometry(b.rTop, b.rBot, 4.7, isMobile ? 16 : 24, 1, true);
    });

    entries.forEach(function (entry, i) {
      const angle = slotAngle(i, entries.length);
      const px = Math.sin(angle) * ARC_RADIUS;
      const pz = (Math.cos(angle) - 1) * ARC_RADIUS;
      const pos = new THREE.Vector3(px, 0, pz);

      const group = new THREE.Group();
      group.position.copy(pos);
      scene.add(group);

      // Base step + column + top plate
      const base = new THREE.Mesh(baseGeo, stoneMat);
      base.position.y = 0.08;
      group.add(base);

      const column = new THREE.Mesh(colGeo, stoneMat);
      column.position.y = 0.71;
      column.castShadow = !isMobile;
      group.add(column);

      const band = new THREE.Mesh(bandGeo, goldMat);
      band.position.y = 1.24;
      group.add(band);

      const top = new THREE.Mesh(topGeo, stoneMat);
      top.position.y = 1.35;
      top.receiveShadow = !isMobile;
      group.add(top);

      // Glowing accent ring on the pedestal top
      const ringMat = new THREE.MeshBasicMaterial({
        color: ACCENT, transparent: true, opacity: 0.35,
        blending: THREE.AdditiveBlending, depthWrite: false, dithering: true
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = PEDESTAL_TOP_Y;
      group.add(ring);

      // Visible light beams (soft volumetric fade via luminance alphaMap; toneMapped:false keeps subtle beams vivid under ACES)
      const beamMats = [];
      const beamAlpha = getHallBeamAlphaMap();
      beamDefs.forEach(function (b, bi) {
        const beamMat = new THREE.MeshBasicMaterial({
          color: 0xbfffe8, alphaMap: beamAlpha, transparent: true, opacity: b.o * 1.35,
          blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, dithering: true,
          toneMapped: false
        });
        const beam = new THREE.Mesh(beamGeos[bi], beamMat);
        beam.position.y = PEDESTAL_TOP_Y + 4.7 / 2;
        group.add(beam);
        beamMats.push(beamMat);
      });

      const ped = {
        entry: entry, group: group, ring: ring, ringMat: ringMat,
        modelGroup: null, holo: null, beamMats: beamMats,
        pos: pos, angle: angle, phase: i * 1.7, loading: false
      };
      pedestals.push(ped);

      // Every pedestal starts with a hologram; real models are lazy-loaded
      addHologram(ped);
    });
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
    ped.group.add(holo);
    ped.holo = holo;
  }

  function removeHologram(ped) {
    if (!ped.holo) return;
    ped.group.remove(ped.holo);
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
      // Evict the least-recently-used model that isn't focused or a neighbor
      let evicted = false;
      for (let k = 0; k < loadedOrder.length; k++) {
        const idx = loadedOrder[k];
        if (Math.abs(idx - currentIndex) <= 1) continue;
        loadedOrder.splice(k, 1);
        disposeModel(pedestals[idx]);
        evicted = true;
        break;
      }
      if (!evicted) break; // everything left is focused/neighbor — keep them
    }
  }

  function disposeModel(ped) {
    if (!ped.modelGroup) return;
    ped.group.remove(ped.modelGroup);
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
    addHologram(ped); // fall back to hologram until re-focused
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
      // If the next item is the currently focused exhibit or its direct neighbor,
      // start quickly; otherwise wait for an idle window so animations stay silky.
      const nextIdx = loadQueue[0];
      const isUrgent = (currentIndex >= 0 && Math.abs(nextIdx - currentIndex) <= 1) || nextIdx === centerIndex;
      if (isUrgent && currentIndex >= 0 && nextIdx === currentIndex) {
        scheduleIdle(processLoadQueue, 60);
      } else {
        // Give the curtain/camera descent breathing room after the center model lands
        const gap = (i === centerIndex) ? 550 : 320;
        scheduleIdle(processLoadQueue, gap);
      }
    });
  }

  // Load focused exhibit first, then its direct neighbors
  function ensureAround(i) {
    if (i - 1 >= 0) enqueueLoad(i - 1, true);
    if (i + 1 < pedestals.length) enqueueLoad(i + 1, true);
    enqueueLoad(i, true); // pushed last with priority=true → sits at index 0
  }

  // Load a GLB exhibit onto its pedestal
  function loadExhibit(ped, done) {
    const loader = getSharedGltfLoader();
    const useMobileAsset = isLowEnd && ped.entry.model_mobile;
    const src = useMobileAsset ? ped.entry.model_mobile : ped.entry.model;

    function doLoad(url) {
      loader.load(url, onSuccess, undefined, function (err) {
        if (useMobileAsset && url.indexOf('-mobile.glb') !== -1) {
          doLoad(url.replace('-mobile.glb', '.glb')); // mobile GLB missing → full GLB
        } else {
          console.error('[PCB Hall] GLB load error:', err);
          done(); // hologram stays as the exhibit
        }
      });
    }

    function onSuccess(gltf) {
      const obj = gltf.scene;
      const modelGroup = new THREE.Group();
      const pedIdx = pedestals.indexOf(ped);
      const isFocusedNow = (pedIdx === currentIndex) || (currentIndex < 0 && pedIdx === centerIndex);

      // Scale to preserve real-world relative sizes across all PCBs.
      // pcb2blender exports use consistent Blender units, so a fixed
      // reference scale keeps proportions correct: the largest board
      // (armi, ~0.10 units) fills MODEL_SIZE; smaller boards stay smaller.
      const REFERENCE_DIM = 0.10; // largest model's max dimension (Blender units)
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
            // Tame specular glare & overexposure on bright/white solder-mask PCBs (e.g. 2Lights_v1)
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

      // Apply ARMI PCB enhancements (LED animation, material tweaks, via split)
      if (ped.entry.enhance === 'armi' && typeof ArmiPcbEnhance !== 'undefined') {
        ped.armiState = ArmiPcbEnhance.process(modelGroup, {
          castShadow: !isMobile && isFocusedNow,
          receiveShadow: !isMobile
        });
      }

      // Display tilted like a framed artwork, floating above the pedestal
      // Set order to YXZ so Y-rotation spins it like a turntable rather than a local axis
      modelGroup.rotation.order = 'YXZ';
      modelGroup.rotation.x = Math.PI / 3;

      // Align by bottom edge so every PCB has the same gap above the
      // pedestal, regardless of model size.
      // Temporarily place at full scale to measure the rotated bounding box.
      modelGroup.position.y = 0;
      modelGroup.scale.setScalar(1);
      modelGroup.updateMatrixWorld(true);
      var rotatedBox = new THREE.Box3().setFromObject(modelGroup);
      var FLOAT_BOTTOM = PEDESTAL_TOP_Y + 0.25; // consistent gap above pedestal
      modelGroup.userData.baseY = FLOAT_BOTTOM - rotatedBox.min.y;
      modelGroup.position.y = modelGroup.userData.baseY;

      const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      modelGroup.userData.baseRotX = Math.PI / 3;
      modelGroup.userData.spawnFlash = 0;

      if (reduceMotion) {
        modelGroup.scale.setScalar(1);
        modelGroup.userData.grow = 1;
        modelGroup.userData.spawnRingFired = true;
      } else {
        modelGroup.scale.setScalar(0.001);
        modelGroup.position.y = modelGroup.userData.baseY - 0.42;
        modelGroup.rotation.x = Math.PI / 2; // Start flat, smoothly tilt up to framed angle (PI/3)
        // Start 240° before the viewer-facing front angle so the spin-in lands face-front
        modelGroup.rotation.y = ped.angle - Math.PI * 1.33;
        // Sequential queue already staggers arrival; start materializing immediately
        modelGroup.userData.grow = 0;
        modelGroup.userData.prevSpin = 0;
        modelGroup.userData.spawnRingFired = false;
      }

      removeHologram(ped);
      ped.group.add(modelGroup);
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
    ctx.font = '900 96px Arial, "Arial Black", sans-serif'; // 아주 굵은 글씨체
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, 64, 64);
    
    const texture = new THREE.CanvasTexture(canvas);
    return texture;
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
        color: 0xcffff0, size: 0.1, transparent: true, opacity: 0.5,
        blending: THREE.AdditiveBlending, depthWrite: false,
        map: createTextTexture(letter)
      });
      dust.add(new THREE.Points(geo, mat));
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
    
    // On mobile, pull back slightly and lower the target so the model
    // shifts higher up on the screen, clear of the bottom info panel.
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
    // On portrait / narrow viewports the tight horizontal FOV clips a straight
    // front-on view to only ~3 pedestals. Elevate and angle obliquely along the
    // arc flank so pedestals & spotlight beams stack diagonally in depth.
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

    // Pull back far enough to frame the whole arc, whatever its size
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
    currentIndex = ((i % pedestals.length) + pedestals.length) % pedestals.length;
    ensureAround(currentIndex);
    retargetRig(currentIndex);
    updateModelShadows(currentIndex);
    const tweenDur = dur || 1.4;
    tweenCamera(focusView(currentIndex), tweenDur);
    // Smoothly flourish-spin in the same rotation direction (+Y) so it lands face-front right as the camera arrives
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
    currentIndex = -1;
    retargetRig(-1);
    updateModelShadows(centerIndex);
    tweenCamera(overviewView(), 1.6);
    updateUI();
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  // ─────────────────────────────────────────────────────────────
  // UI: info panel, dots, arrows
  // ─────────────────────────────────────────────────────────────
  function buildUI() {
    // Dots follow the spatial (left → right) pedestal order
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

    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var target = e.target;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;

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

    if (currentIndex < 0) {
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
  // Wheel / swipe navigation between exhibits
  // ─────────────────────────────────────────────────────────────
  // Desktop: plain wheel walks the tour (Shift+wheel = 3D zoom stays with
  // OrbitControls). At the LAST exhibit one more wheel-down releases the
  // page so the content below stays reachable.
  function initWheelNav() {
    let acc = 0, lastNav = 0;
    renderer.domElement.addEventListener('wheel', function (e) {
      if (e.shiftKey) {
        // Windows Chrome/Edge maps Shift+Wheel to deltaX; remap to deltaY for OrbitControls zoom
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
        return;                                  // Shift+scroll → 3D zoom (OrbitControls)
      }
      e.stopImmediatePropagation();              // plain scroll never dollies the camera
      const rect = container.getBoundingClientRect();
      if (rect.top < -12) return;                // hall scrolled away → native page scroll
      const dir = e.deltaY > 0 ? 1 : -1;
      if (dir > 0 && currentIndex === pedestals.length - 1) return; // release at the end
      e.preventDefault();                        // we own this scroll step
      const now = performance.now();
      if (camTween || now - lastNav < 650) { acc = 0; return; }
      acc = (acc * dir >= 0 ? acc : 0) + e.deltaY;
      if (Math.abs(acc) < 35) return;            // accumulate small trackpad deltas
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
      // Ignore drags — only treat small movements as clicks
      if (Math.abs(e.clientX - downX) > 6 || Math.abs(e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const groups = pedestals.map(function (p) { return p.group; });
      const hits = raycaster.intersectObjects(groups, true);
      if (!hits.length) return;
      // Walk through ALL hits (not just [0]) — skip the currently focused
      // pedestal so its model/beams don't block clicks on exhibits behind it.
      for (let h = 0; h < hits.length; h++) {
        var obj = hits[h].object;
        while (obj) {
          var idx = groups.indexOf(obj);
          if (idx !== -1) {
            if (idx !== currentIndex) { goTo(idx); return; }
            break; // this hit belongs to the focused pedestal — skip to next hit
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
    const dt = Math.min(rawDt, 0.05);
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

    // Camera tween
    if (camTween) {
      const k = Math.min((t - camTween.start) / camTween.dur, 1);
      const e = easeInOutCubic(k);
      camera.position.lerpVectors(camTween.fromPos, camTween.toPos, e);
      controls.target.lerpVectors(camTween.fromTarget, camTween.toTarget, e);
      if (k >= 1) {
        camTween = null;
        controls.enabled = true;
      }
    }

    // Rig breathing - slowed down for smooth transition without stepped flickering
    if (rig) rig.spot.intensity = 26.0 + Math.sin(t * 1.0) * 1.8;

    // Exhibits: rotation, bobbing, grow-in; rings pulse; beams breathe
    pedestals.forEach(function (ped, i) {
      const focused = (i === currentIndex);

      if (ped.modelGroup) {
        const mg = ped.modelGroup;
        const baseY = mg.userData.baseY || MODEL_Y;
        const bobY = Math.sin(t * 0.8 + ped.phase) * 0.045;

        if (mg.userData.grow < 1) {
          mg.userData.grow = Math.min(mg.userData.grow + dt * 0.95, 1);
          if (mg.userData.grow <= 0) {
            mg.scale.setScalar(0.001);
            mg.position.y = baseY - 0.42;
          } else {
            // Fire pedestal shockwave halo + accent light surge once when materialization starts
            if (!mg.userData.spawnRingFired) {
              mg.userData.spawnRingFired = true;
              ped.spawnFlash = 1.0;
              if (!ped.spawnRing) {
                if (!sharedSpawnRingGeo) {
                  sharedSpawnRingGeo = new THREE.RingGeometry(0.45, 0.56, 36);
                  sharedSpawnRingGeo.rotateX(-Math.PI / 2);
                }
                const srMat = new THREE.MeshBasicMaterial({
                  color: 0x00e5a0, transparent: true, opacity: 0.85,
                  side: THREE.DoubleSide, depthWrite: false
                });
                const srMesh = new THREE.Mesh(sharedSpawnRingGeo, srMat);
                srMesh.position.y = PEDESTAL_TOP_Y + 0.025;
                srMesh.userData.p = 0;
                ped.group.add(srMesh);
                ped.spawnRing = srMesh;
              }
            }
            const p = mg.userData.grow;
            // Subtle elastic easeOutBack scale-in (~4% overshoot)
            const c1 = 1.15;
            const c3 = c1 + 1;
            const scaleEase = Math.max(0.001, 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2));
            const easeOutQuart = 1 - Math.pow(1 - p, 4);
            const easeOutCubic = 1 - Math.pow(1 - p, 3);

            mg.scale.setScalar(scaleEase);
            mg.position.y = (baseY - 0.42 * (1 - easeOutCubic)) + bobY * easeOutCubic;
            mg.rotation.x = (Math.PI / 2) + ((mg.userData.baseRotX || Math.PI / 3) - Math.PI / 2) * easeOutCubic;

            // Decelerating 240-degree turntable flourish spin-in landing on the front face
            const targetSpin = Math.PI * 1.33 * easeOutQuart;
            const deltaSpin = targetSpin - (mg.userData.prevSpin || 0);
            mg.userData.prevSpin = targetSpin;
            mg.rotation.y += deltaSpin;
          }
        } else if (ped.frontAlign) {
          const fa = ped.frontAlign;
          if (t < fa.start) {
            // Keep gentle idle spin until the camera nears the pedestal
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
            // Smooth brisk flourish that peaks mid-flight and settles cleanly right as camera finishes
            const fe = 1 - Math.pow(1 - fk, 3);
            mg.rotation.y = fa.fromY + (fa.toY - fa.fromY) * fe;
            mg.position.y = baseY + bobY;
            if (fk >= 1) ped.frontAlign = null;
          }
        } else {
          mg.rotation.y += (focused ? 0.36 : 0.12) * dt;
          mg.position.y = baseY + bobY;
        }

        // ARMI LED animation (shared module)
        if (ped.armiState && typeof ArmiPcbEnhance !== 'undefined') {
          ArmiPcbEnhance.animate(ped.armiState, t, t);
        }
      }

      // Animate & clean up pedestal spawn shockwave ring
      if (ped.spawnRing) {
        const sr = ped.spawnRing;
        sr.userData.p += dt * 1.35;
        if (sr.userData.p >= 1) {
          ped.group.remove(sr);
          sr.material.dispose();
          ped.spawnRing = null;
        } else {
          const sp = sr.userData.p;
          const ease = 1 - Math.pow(1 - sp, 3);
          sr.scale.setScalar(1 + ease * 2.4);
          sr.material.opacity = (1 - sp) * 0.8;
        }
      }
      if (ped.spawnFlash > 0) {
        ped.spawnFlash = Math.max(0, ped.spawnFlash - dt * 1.4);
      }

      if (ped.holo) {
        ped.holo.rotation.y += 0.6 * dt;
        ped.holo.children[1].rotation.y -= 1.44 * dt;
        ped.holo.children[1].rotation.x += 0.6 * dt;
        ped.holo.position.y = MODEL_Y + Math.sin(t * 1.1 + ped.phase) * 0.06;
        const pulse = 0.35 + Math.sin(t * 2 + ped.phase) * 0.2;
        ped.holo.children[0].material.opacity = pulse;
      }

      if (ped.focusProgress === undefined) ped.focusProgress = focused ? 1 : 0;
      ped.focusProgress += ((focused ? 1 : 0) - ped.focusProgress) * Math.min(dt * 4.0, 1.0);

      const ringBase = 0.28 + (0.55 - 0.28) * ped.focusProgress;
      const flashBoost = (ped.spawnFlash || 0) * 0.45;
      // Slowed down frequency (t * 1.0 instead of 2.0) for a smoother breath
      ped.ringMat.opacity = Math.min(1, ringBase + Math.sin(t * 1.0 + ped.phase) * 0.08 + flashBoost);

      ped.beamMats.forEach(function (m, bi) {
        const base = bi === 0 ? 0.045 : 0.07;
        const currentBase = base + (base * 1.7 - base) * ped.focusProgress;
        // Slowed down frequency (t * 1.0) and slightly increased amplitude (0.02) to overcome 8-bit alpha stepping
        m.opacity = currentBase + Math.sin(t * 1.0 + ped.phase + bi) * 0.02 + flashBoost * 0.22;
      });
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

    controls.update();
    renderer.render(scene, camera);
  }

  // ─────────────────────────────────────────────────────────────
  // Procedural museum IBL & volumetric beam alpha map
  // ─────────────────────────────────────────────────────────────
  function createHallEnvMap(targetRenderer) {
    if (typeof THREE.PMREMGenerator === 'undefined') return null;
    try {
      const pmrem = new THREE.PMREMGenerator(targetRenderer);
      pmrem.compileEquirectangularShader();
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x06070d);

      // Warm gallery overhead dome light
      const dome = new THREE.Mesh(
        new THREE.PlaneGeometry(8, 8),
        new THREE.MeshBasicMaterial({ color: 0xfff0d8, side: THREE.DoubleSide })
      );
      dome.position.set(0, 5.5, 0);
      dome.rotation.x = Math.PI / 2;
      envScene.add(dome);

      // Cool gallery side fill panels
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

      // Neutral cool-white rear rim (prevents green color cast on stone pedestals)
      const rearRim = new THREE.Mesh(
        new THREE.PlaneGeometry(6, 1.8),
        new THREE.MeshBasicMaterial({ color: 0xdbe8ff, side: THREE.DoubleSide })
      );
      rearRim.position.set(0, 2.0, -5.5);
      rearRim.lookAt(0, 0, 0);
      envScene.add(rearRim);

      const envRT = pmrem.fromScene(envScene, 0.04);
      [dome, leftPanel, rightPanel, rearRim].forEach((m) => {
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

  function getHallBeamAlphaMap() {
    if (sharedHallBeamAlpha) return sharedHallBeamAlpha;
    const c = document.createElement('canvas');
    c.width = 4; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 4, 128);
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    // Keep the main shaft vivid from ceiling down to the exhibit, fading gently at the very bottom
    g.addColorStop(0.0, '#cccccc');
    g.addColorStop(0.15, '#ffffff');
    g.addColorStop(0.75, '#b8b8b8');
    g.addColorStop(1.0, '#000000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 128);
    sharedHallBeamAlpha = new THREE.CanvasTexture(c);
    return sharedHallBeamAlpha;
  }

  // ─────────────────────────────────────────────────────────────
  function onResize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (w <= 0 || h <= 0) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);

    const nowPortrait = isPortraitOverview();
    if (nowPortrait !== lastPortraitOverview) {
      lastPortraitOverview = nowPortrait;
      if (currentIndex === -1) {
        tweenCamera(overviewView(), 0.9);
      }
    }
  }
})();
