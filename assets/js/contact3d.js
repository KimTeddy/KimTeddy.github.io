// contact3d.js — Majestic CSS3D Contact Space

(function() {
  const container = document.getElementById('contact-3d-container');
  const loaderEl = document.getElementById('contact-loading');
  function dismissLoader() {
    if (!loaderEl) return;
    loaderEl.style.opacity = '0';
    setTimeout(() => { loaderEl.style.display = 'none'; }, 500);
  }
  if (!container || typeof THREE === 'undefined' || typeof THREE.CSS3DRenderer === 'undefined') {
    dismissLoader();
    return;
  }

  let isLightMode = document.body.classList.contains('light-mode');
  
  const NODES = ['github', 'blog', 'youtube', 'instagram', 'email'];

  let sceneWebGL, sceneCSS, camera, rendererWebGL, rendererCSS;
  let particles, majesticStructures = [];
  let cssObjects = [];
  let mouseX = 0, mouseY = 0;
  let targetX = 0, targetY = 0;
  let windowHalfX = window.innerWidth / 2;
  let windowHalfY = window.innerHeight / 2;
  let scrollProgress = 0;
  let lastTitleScroll = -1;
  let titleOverlayEl = null;
  let contextLost = false;
  let initialized = false;
  let contactRafId = 0;
  let lastFrameTime = 0;
  let letterTextures = [];

  if (init()) {
    initialized = true;
    startContactLoop();
  }

  function init() {
    // 1. WebGL Scene (for background particles)
    sceneWebGL = new THREE.Scene();
    sceneWebGL.fog = new THREE.FogExp2(isLightMode ? 0xf0f4f8 : 0x050505, 0.0015);

    // 2. CSS3D Scene (for HTML cards)
    sceneCSS = new THREE.Scene();

    // 3. Camera
    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 1, 2000);
    camera.position.z = 800;

    // 4. WebGL Renderer (fall back cleanly to accessible #hud-elements grid if WebGL fails)
    try {
      rendererWebGL = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch (err) {
      console.error('[Contact 3D] WebGL init error:', err);
      dismissLoader();
      return false;
    }
    rendererWebGL.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    rendererWebGL.setSize(window.innerWidth, window.innerHeight);
    rendererWebGL.domElement.style.position = 'absolute';
    rendererWebGL.domElement.style.top = '0px';
    rendererWebGL.domElement.style.pointerEvents = 'none'; // Clicks go through to CSS3D
    container.appendChild(rendererWebGL.domElement);

    rendererWebGL.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      contextLost = true;
    }, false);
    rendererWebGL.domElement.addEventListener('webglcontextrestored', () => {
      contextLost = false;
      syncTheme();
    }, false);

    // 5. CSS3D Renderer
    rendererCSS = new THREE.CSS3DRenderer();
    rendererCSS.setSize(window.innerWidth, window.innerHeight);
    rendererCSS.domElement.style.position = 'absolute';
    rendererCSS.domElement.style.top = '0px';
    container.appendChild(rendererCSS.domElement);

    // 6. Background Particles & Majestic Structures
    createParticles();
    createMajesticBackground();

    // 7. Contact Cards (CSS3DObject moves cards out of fallback #hud-elements container)
    const hudEl = document.getElementById('hud-elements');
    createCards();
    if (hudEl) hudEl.style.display = 'none';

    // 8. Event Listeners
    window.addEventListener('resize', onWindowResize, false);
    document.addEventListener('mousemove', onMouseMove, false);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    // Refresh letter sprites once Inter webfont finishes loading
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        letterTextures.forEach(({ canvas, letter, texture }) => {
          drawLetterCanvas(canvas, letter);
          texture.needsUpdate = true;
        });
      }).catch(() => {});
    }

    // 9. Real-time Dark/Light Theme Sync
    const themeObserver = new MutationObserver(syncTheme);
    themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    syncTheme();

    // Hide Loading Screen
    dismissLoader();
    return true;
  }

  function drawLetterCanvas(canvas, letter) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    ctx.font = '900 92px Inter, Arial, "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(letter, 64, 66);
  }

  function createLetterTexture(letter) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    drawLetterCanvas(canvas, letter);

    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    letterTextures.push({ canvas, letter, texture });
    return texture;
  }

  function createParticles() {
    const letters = ['T', 'E', 'D', 'Y', 't', 'e', 'd', 'y'];
    const isMobile = window.innerWidth < 768;
    const perLetter = isMobile ? 50 : 80;
    particles = new THREE.Group();

    letters.forEach((letter) => {
      const geometry = new THREE.BufferGeometry();
      const vertices = [];
      for (let i = 0; i < perLetter; i++) {
        vertices.push(
          THREE.MathUtils.randFloatSpread(2000),
          THREE.MathUtils.randFloatSpread(2000),
          THREE.MathUtils.randFloatSpread(2000)
        );
      }
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      const material = new THREE.PointsMaterial({
        color: isLightMode ? 0x3b4d5e : 0x00e5a0,
        size: 14,
        transparent: true,
        opacity: isLightMode ? 0.42 : 0.55,
        blending: isLightMode ? THREE.NormalBlending : THREE.AdditiveBlending,
        depthWrite: false,
        alphaTest: 0.01,
        map: createLetterTexture(letter)
      });
      particles.add(new THREE.Points(geometry, material));
    });

    sceneWebGL.add(particles);
  }

  function createMajesticBackground() {
    // 1. Giant Wireframe Planet
    const planetGeo = new THREE.IcosahedronGeometry(1200, 2);
    const planetMat = new THREE.MeshBasicMaterial({ 
      color: isLightMode ? 0x000000 : 0x00e5a0, 
      wireframe: true, 
      transparent: true, 
      opacity: 0.03 
    });
    const planet = new THREE.Mesh(planetGeo, planetMat);
    sceneWebGL.add(planet);
    majesticStructures.push(planet);

    // 2. Massive Orbital Rings
    for (let i = 0; i < 3; i++) {
      const ringGeo = new THREE.TorusGeometry(1500 + i * 200, 2, 16, 100);
      const ringMat = new THREE.MeshBasicMaterial({ 
        color: 0xffffff, 
        transparent: true, 
        opacity: 0.02 + i * 0.01 
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2 + (Math.random() * 0.5 - 0.25);
      ring.rotation.y = Math.random() * Math.PI;
      sceneWebGL.add(ring);
      majesticStructures.push(ring);
    }
  }

  function syncTheme() {
    isLightMode = document.body.classList.contains('light-mode');
    if (sceneWebGL && sceneWebGL.fog) {
      sceneWebGL.fog.color.setHex(isLightMode ? 0xf0f4f8 : 0x050505);
    }
    if (particles && particles.children) {
      particles.children.forEach((points) => {
        if (!points.material) return;
        points.material.color.setHex(isLightMode ? 0x3b4d5e : 0x00e5a0);
        points.material.opacity = isLightMode ? 0.42 : 0.55;
        points.material.blending = isLightMode ? THREE.NormalBlending : THREE.AdditiveBlending;
        points.material.needsUpdate = true;
      });
    }
    if (majesticStructures.length > 0 && majesticStructures[0].material) {
      majesticStructures[0].material.color.setHex(isLightMode ? 0x1e293b : 0x00e5a0);
      majesticStructures[0].material.opacity = isLightMode ? 0.06 : 0.03;
    }
    for (let i = 1; i < majesticStructures.length; i++) {
      const mat = majesticStructures[i].material;
      if (mat) {
        mat.color.setHex(isLightMode ? 0x334155 : 0xffffff);
        mat.opacity = isLightMode ? (0.04 + (i - 1) * 0.015) : (0.02 + (i - 1) * 0.01);
      }
    }
  }

  function createCards() {
    const now = performance.now();
    NODES.forEach((id, i) => {
      const cardEl = document.getElementById(`card-${id}`);
      if (!cardEl) return;
      
      cardEl.style.opacity = '0';
      // Never set `transition: all` on CSS3DObject elements — it fights CSS3DRenderer's per-frame transform updates
      cardEl.style.transition = 'background 0.3s ease, border-color 0.3s ease, box-shadow 0.3s ease';
      
      const cssObject = new THREE.CSS3DObject(cardEl);
      cssObject.userData = {
        nodeId: id,
        basePos: { x: 0, y: 0, z: 0 },
        fadeStart: now + 500 + i * 150,
        fadeDur: 500,
        lastOpacity: '0'
      };
      
      sceneCSS.add(cssObject);
      cssObjects.push(cssObject);
    });
    
    updateCardPositions();
  }

  function updateCardPositions() {
    const isMobile = window.innerWidth < 768;
    const shortScreenFactor = Math.max(0, 800 - window.innerHeight) * 0.4; // Push down more if screen is short

    cssObjects.forEach((cssObject, i) => {
      const nodeId = cssObject.userData.nodeId || NODES[i];
      let pos = { x: 0, y: 0, z: 0 };
      
      if (isMobile) {
        // Vertical layout for small screens
        const baseShift = 150 + shortScreenFactor;
        const yOffset = (2 - i) * 100 - baseShift;
        const xOffset = (i % 2 === 0) ? -20 : 20; 
        let zOffset = 0;
        switch(nodeId) {
           case 'github': zOffset = -50; break;
           case 'blog': zOffset = -150; break;
           case 'youtube': zOffset = 100; break;
           case 'instagram': zOffset = 0; break;
           case 'email': zOffset = -50; break;
        }
        pos = { x: xOffset, y: yOffset, z: zOffset };
      } else {
        // Desktop horizontal layout (adapt X spread to narrow/split-screen viewports so outer cards never clip)
        const scaleY = window.innerHeight < 700 ? 0.6 : 1.0;
        const scaleX = Math.max(0.55, Math.min(1.0, (window.innerWidth - 80) / 1120));
        switch(nodeId) {
          case 'github': pos = { x: -300 * scaleX, y: 150 * scaleY, z: -100 }; break;
          case 'blog': pos = { x: 300 * scaleX, y: 200 * scaleY, z: -300 }; break;
          case 'youtube': pos = { x: 0, y: 0 * scaleY, z: 150 }; break;
          case 'instagram': pos = { x: -400 * scaleX, y: -150 * scaleY, z: 0 }; break;
          case 'email': pos = { x: 400 * scaleX, y: -100 * scaleY, z: -50 }; break;
        }
        pos.y -= shortScreenFactor; // shift everything down on short screens
      }
      
      cssObject.userData.basePos = pos;
      cssObject.position.set(pos.x, pos.y, pos.z);
    });
    
    // Dynamic Z calculation considering BOTH viewport height and width (prevents horizontal clipping on split-screen)
    if (isMobile) {
      camera.position.z = 1200; // Pull back slightly for mobile vertical stack
    } else {
      const fovRad = THREE.MathUtils.degToRad(camera.fov / 2);
      const tanHalfFov = Math.tan(fovRad);
      const aspect = Math.max(0.4, window.innerWidth / Math.max(1, window.innerHeight));
      const scaleX = Math.max(0.55, Math.min(1.0, (window.innerWidth - 80) / 1120));
      const zForHeight = (window.innerHeight / 2) / tanHalfFov;
      const neededHalfW = 400 * scaleX + 165; // Outer card center + card half-width + parallax margin
      const zForWidth = neededHalfW / (tanHalfFov * aspect);

      camera.position.z = Math.max(800, Math.min(Math.max(zForHeight, zForWidth), 1650));
    }
  }

  function onWindowResize() {
    windowHalfX = window.innerWidth / 2;
    windowHalfY = window.innerHeight / 2;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    rendererWebGL.setSize(window.innerWidth, window.innerHeight);
    rendererCSS.setSize(window.innerWidth, window.innerHeight);
    updateCardPositions();
  }

  function onMouseMove(event) {
    mouseX = (event.clientX - windowHalfX);
    mouseY = (event.clientY - windowHalfY);
  }
  
  function onScroll() {
    const scrollH = document.documentElement.scrollHeight - window.innerHeight;
    if (scrollH > 0) {
      scrollProgress = window.scrollY / scrollH;
    }
  }

  function startContactLoop() {
    if (!initialized || contactRafId || document.hidden) return;
    lastFrameTime = 0;
    contactRafId = requestAnimationFrame(animate);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (contactRafId) {
        cancelAnimationFrame(contactRafId);
        contactRafId = 0;
      }
      lastFrameTime = 0;
    } else {
      startContactLoop();
    }
  });

  function animate(now) {
    contactRafId = 0;
    if (document.hidden) return;
    contactRafId = requestAnimationFrame(animate);

    const ts = now || performance.now();
    const dtMs = lastFrameTime ? Math.min(ts - lastFrameTime, 50) : 16.667;
    lastFrameTime = ts;
    const dtN = dtMs / 16.667; // 1.0 at 60fps
    const lerp05 = 1 - Math.pow(1 - 0.05, dtN);
    const lerp10 = 1 - Math.pow(1 - 0.1, dtN);

    const time = ts * 0.001;

    // Parallax Camera
    targetX = mouseX * 0.1;
    targetY = mouseY * 0.1;
    camera.position.x += (targetX - camera.position.x) * lerp05;
    camera.position.y += (-targetY - camera.position.y) * lerp05;
    camera.lookAt(sceneCSS.position);

    // Rotate Particles & Majestic Structures
    particles.rotation.y = time * 0.05 + scrollProgress * 2;
    particles.rotation.x = time * 0.02 + scrollProgress * 1;

    majesticStructures.forEach((struct, i) => {
      struct.rotation.y += (0.001 + scrollProgress * 0.01) * (i % 2 === 0 ? 1 : -1) * dtN;
      struct.rotation.x += (0.0005 + scrollProgress * 0.005) * (i % 2 === 0 ? 1 : -1) * dtN;
      struct.rotation.z += 0.0002 * dtN;
    });

    // Handle Title Fade (cached DOM ref + dirty check)
    if (!titleOverlayEl) titleOverlayEl = document.querySelector('.contact-hud-title');
    if (titleOverlayEl && scrollProgress !== lastTitleScroll) {
      lastTitleScroll = scrollProgress;
      titleOverlayEl.style.opacity = Math.max(0, 1 - scrollProgress * 3);
      titleOverlayEl.style.transform = `translateX(-50%) translateY(${-scrollProgress * 200}px)`;
    }

    // Lavish Animations for Cards
    const scrollAlpha = Math.max(0, Math.min(1, 1 - (scrollProgress - 0.7) * 4));
    cssObjects.forEach((obj, i) => {
      const basePos = obj.userData.basePos;
      
      // 1. Dispersion: Cards fly away from center
      const disperseFactor = scrollProgress * 1500;
      const angle = (i / Math.max(1, cssObjects.length)) * Math.PI * 2 + time * 0.2;
      
      const targetX = basePos.x + Math.cos(angle) * disperseFactor;
      const targetY = basePos.y + Math.sin(angle) * disperseFactor + Math.sin(time * 2 + i) * 15;
      const targetZ = basePos.z - scrollProgress * 1000;
      
      obj.position.x += (targetX - obj.position.x) * lerp10;
      obj.position.y += (targetY - obj.position.y) * lerp10;
      obj.position.z += (targetZ - obj.position.z) * lerp10;
      
      // 2. Wild Rotation
      const normX = mouseX / windowHalfX;
      const normY = mouseY / windowHalfY;
      
      const targetRotY = normX * 0.4 + scrollProgress * Math.PI * 2;
      const targetRotX = normY * 0.4 + scrollProgress * Math.PI;
      const targetRotZ = scrollProgress * Math.PI * 0.5;
      
      obj.rotation.y += (targetRotY - obj.rotation.y) * lerp10;
      obj.rotation.x += (targetRotX - obj.rotation.x) * lerp10;
      obj.rotation.z += (targetRotZ - obj.rotation.z) * lerp10;

      // 3. Staggered entrance fade-in combined with end-of-scroll fade-out
      const cardEl = obj.element;
      if (cardEl) {
        const rawIn = Math.max(0, Math.min(1, (ts - obj.userData.fadeStart) / obj.userData.fadeDur));
        const enterAlpha = 1 - Math.pow(1 - rawIn, 3);
        const opStr = (enterAlpha * scrollAlpha).toFixed(3);
        if (opStr !== obj.userData.lastOpacity) {
          obj.userData.lastOpacity = opStr;
          cardEl.style.opacity = opStr;
        }
      }
    });

    if (!contextLost) {
      rendererWebGL.render(sceneWebGL, camera);
    }
    rendererCSS.render(sceneCSS, camera);
  }
})();
