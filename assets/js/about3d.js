// about3d.js — 4-Pass WebGL2 Real-Time Physics 3D Studio Engine for Home IoT Architecture
(() => {
  'use strict';

  const section = document.getElementById('home-iot');
  const stickyEl = section ? section.querySelector('.iot-studio__sticky') : null;
  const canvas = document.getElementById('iot-gl-canvas');
  if (!section || !stickyEl || !canvas) return;

  const gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance'
  });

  if (!gl) {
    stickyEl.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;padding:24px;color:#131c28;font-family:var(--font-sans);">WebGL2를 지원하는 브라우저에서 3D 인터랙션을 확인할 수 있습니다.</div>';
    return;
  }

  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const safeUrl = (u) => {
    const s = String(u == null ? '' : u).replace(/[\u0000-\u001F\u007F]/g, '').trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s) || /^(\/\/|\\)/.test(s)) return '';
    return s;
  };

  // --- Feature Flags ---
  const A3D = window.About3D;
  if (!A3D || !A3D.SHADERS) {
    stickyEl.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;padding:24px;color:var(--text-primary);font-family:var(--font-sans);">3D 스튜디오 리소스를 불러오지 못했습니다.</div>';
    return;
  }
  const {
    ENABLE_TV_MC_HOTBAR, CHAPTERS, FALLBACK_NODES, STAGE_Y, HOME_SCALE, ROOMS, VAC_PATH,
    makeBox, makeCylinder, makeDome, makeCurtain, persp, ortho, lookAt, mul4, inv4, hexToRgb,
    rayBox, TV_SCREEN_LOGICAL_W, TV_SCREEN_LOGICAL_H, computeCssMatrix3d
  } = A3D;
  const {
    FULLSCREEN_VS, BG_FS, SHADOW_VS, SHADOW_FS, INST_VS, INST_FS, BLUR_FS, COMP_FS
  } = A3D.SHADERS;

  function mkProg(vs, fs) {
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh) || 'Shader compile failed';
        gl.deleteShader(sh);
        throw new Error(log);
      }
      return sh;
    };
    const p = gl.createProgram();
    const vsObj = compile(gl.VERTEX_SHADER, vs);
    const fsObj = compile(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, vsObj);
    gl.attachShader(p, fsObj);
    gl.linkProgram(p);
    gl.deleteShader(vsObj);
    gl.deleteShader(fsObj);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(p) || 'Program link failed';
      gl.deleteProgram(p);
      throw new Error(log);
    }
    return p;
  }

  let bgProg, shadowProg, instProg, blurProg, compProg;
  try {
    bgProg = mkProg(FULLSCREEN_VS, BG_FS);
    shadowProg = mkProg(SHADOW_VS, SHADOW_FS);
    instProg = mkProg(INST_VS, INST_FS);
    blurProg = mkProg(FULLSCREEN_VS, BLUR_FS);
    compProg = mkProg(FULLSCREEN_VS, COMP_FS);
  } catch (err) {
    console.error('[About 3D] Shader init error:', err);
    stickyEl.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;padding:24px;color:var(--text-primary);font-family:var(--font-sans);">WebGL2 셰이더 초기화에 실패했습니다.</div>';
    return;
  }

  const uBgScroll = gl.getUniformLocation(bgProg, 'uScroll');
  const uBgLight = gl.getUniformLocation(bgProg, 'uLightMode');
  const uShadowLVP = gl.getUniformLocation(shadowProg, 'uLightVP');
  const uVP = gl.getUniformLocation(instProg, 'uVP');
  const uLVP = gl.getUniformLocation(instProg, 'uLightVP');
  const uCam = gl.getUniformLocation(instProg, 'uCam');
  const uShadowMap = gl.getUniformLocation(instProg, 'uShadowMap');
  const uShadowInvSize = gl.getUniformLocation(instProg, 'uShadowInvSize');
  const uInstLight = gl.getUniformLocation(instProg, 'uLightMode');
  const uFocusY = gl.getUniformLocation(instProg, 'uFocusY');
  const uAlpha = gl.getUniformLocation(instProg, 'uAlpha');
  const uInstTime = gl.getUniformLocation(instProg, 'uTime');
  const uNeoRainbow = gl.getUniformLocation(instProg, 'uNeoRainbow');
  const uNumLights = gl.getUniformLocation(instProg, 'uNumLights');
  const uLightPos = gl.getUniformLocation(instProg, 'uLightPos');
  const uLightCol = gl.getUniformLocation(instProg, 'uLightCol');
  const uLightExt = gl.getUniformLocation(instProg, 'uLightExt');
  const MAX_LIGHTS = 10;
  const lightPosBuf = new Float32Array(MAX_LIGHTS * 4);
  const lightColBuf = new Float32Array(MAX_LIGHTS * 4);
  const lightExtBuf = new Float32Array(MAX_LIGHTS * 4);
  const uBlurTex = gl.getUniformLocation(blurProg, 'uTex');
  const uBlurDir = gl.getUniformLocation(blurProg, 'uDir');
  const uBlurExtract = gl.getUniformLocation(blurProg, 'uExtract');
  const uCompScene = gl.getUniformLocation(compProg, 'uScene');
  const uCompBloom = gl.getUniformLocation(compProg, 'uBloom');
  const uCompInvRes = gl.getUniformLocation(compProg, 'uInvRes');
  const uCompTime = gl.getUniformLocation(compProg, 'uTime');

  // --- 2. Framebuffers (2048x2048 Desktop / 1024x1024 Mobile Soft Shadow Map + Scene FBO + Half-Res Bloom FBOs) ---
  const SHADOW_SZ = (window.innerWidth <= 900 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) ? 1024 : 2048;
  const shadowTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_SZ, SHADOW_SZ, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE);

  const shadowFBO = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  let sceneFBO = null, sceneTex = null, sceneDepth = null;
  const bloomFBO = [null, null], bloomTex = [null, null];
  let bw = 2, bh = 2;

  function makeColorFBO(w, h, withDepth) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let dep = null;
    if (withDepth) {
      dep = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, dep);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, dep);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, dep };
  }

  function rebuildFBOs(w, h) {
    if (sceneFBO) {
      gl.deleteFramebuffer(sceneFBO);
      gl.deleteTexture(sceneTex);
      gl.deleteRenderbuffer(sceneDepth);
    }
    for (let i = 0; i < 2; i++) {
      if (bloomFBO[i]) {
        gl.deleteFramebuffer(bloomFBO[i]);
        gl.deleteTexture(bloomTex[i]);
      }
    }
    const s = makeColorFBO(w, h, true);
    sceneFBO = s.fbo; sceneTex = s.tex; sceneDepth = s.dep;
    bw = Math.max(2, w >> 1);
    bh = Math.max(2, h >> 1);
    for (let i = 0; i < 2; i++) {
      const b = makeColorFBO(bw, bh, false);
      bloomFBO[i] = b.fbo; bloomTex[i] = b.tex;
    }
  }

  // --- 3. Instanced Unit Box Geometry (Bevel-Normed) + Single Reused Float32Array ---
  function makeInstancedVAO(g, sharedInstBuf) {
    const v = gl.createVertexArray();
    gl.bindVertexArray(v);
    const bindAttr = (loc, arr, size) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    bindAttr(0, g.pos, 3);
    bindAttr(1, g.norm, 3);
    const eb = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.idx, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, sharedInstBuf);
    for (let a = 0; a < 4; a++) {
      gl.enableVertexAttribArray(2 + a);
      gl.vertexAttribPointer(2 + a, 4, gl.FLOAT, false, 64, a * 16);
      gl.vertexAttribDivisor(2 + a, 1);
    }
    gl.bindVertexArray(null);
    return v;
  }

  const geo = makeBox();
  const cylGeo = makeCylinder(28);
  const domeGeo = makeDome(28, 7);
  const curtainGeo = makeCurtain(44, 14);
  const MAX_INST = 1500;
  const instData = new Float32Array(MAX_INST * 16);

  const instBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
  gl.bufferData(gl.ARRAY_BUFFER, instData.byteLength, gl.DYNAMIC_DRAW);

  const vao = makeInstancedVAO(geo, instBuf);
  const cylVao = makeInstancedVAO(cylGeo, instBuf);
  const domeVao = makeInstancedVAO(domeGeo, instBuf);
  const curtainVao = makeInstancedVAO(curtainGeo, instBuf);

  const MAX_CYL = 64;
  const cylData = new Float32Array(MAX_CYL * 16);
  let nCyl = 0;
  const MAX_DOME = 12;
  const domeData = new Float32Array(MAX_DOME * 16);
  let nDome = 0;
  const MAX_CURTAIN = 8;
  const curtainData = new Float32Array(MAX_CURTAIN * 16);
  let nCurtain = 0;

  // --- 4. Matrix & Instance Helpers ---
  let nInst = 0;
  const MAX_GLASS = 16;
  const glassData = new Float32Array(MAX_GLASS * 16);
  let nGlass = 0;

  function pushScaled(arr, idx, px, py, pz, sx, sy, sz, r, g, b, em, matType = 0) {
    const o = idx * 16;
    arr[o] = sx; arr[o + 1] = 0; arr[o + 2] = 0; arr[o + 3] = px;
    arr[o + 4] = 0; arr[o + 5] = sy; arr[o + 6] = 0; arr[o + 7] = py;
    arr[o + 8] = 0; arr[o + 9] = 0; arr[o + 10] = sz; arr[o + 11] = pz;
    arr[o + 12] = r; arr[o + 13] = g; arr[o + 14] = b;
    arr[o + 15] = matType + Math.min(0.98, Math.max(0, em * 0.6));
  }

  function cyl(px, py, pz, sx, sy, sz, r, g, b, em = 0, matType = 0) {
    if (nCyl >= MAX_CYL) return;
    pushScaled(cylData, nCyl++, px, py, pz, sx, sy, sz, r, g, b, em, matType);
  }

  function dome(px, py, pz, sx, sy, sz, r, g, b, em = 0, matType = 0) {
    if (nDome >= MAX_DOME) return;
    pushScaled(domeData, nDome++, px, py, pz, sx, sy, sz, r, g, b, em, matType);
  }

  function curtain(px, py, pz, sx, sy, sz, r, g, b, em = 0, matType = 0) {
    if (nCurtain >= MAX_CURTAIN) return;
    pushScaled(curtainData, nCurtain++, px, py, pz, sx, sy, sz, r, g, b, em, matType);
  }

  function glassBox(px, py, pz, sx, sy, sz) {
    if (nGlass >= MAX_GLASS) return;
    const o = nGlass * 16;
    glassData[o] = sx;  glassData[o + 1] = 0;  glassData[o + 2] = 0;  glassData[o + 3] = px;
    glassData[o + 4] = 0;  glassData[o + 5] = sy; glassData[o + 6] = 0;  glassData[o + 7] = py;
    glassData[o + 8] = 0;  glassData[o + 9] = 0;  glassData[o + 10] = sz; glassData[o + 11] = pz;
    glassData[o + 12] = 0.5; glassData[o + 13] = 0.78; glassData[o + 14] = 0.98; glassData[o + 15] = 0;
    nGlass++;
  }

  function addVerandaWindow(cx, yBot, cz, width, height, frameR, frameG, frameB, mullionOffsets = [0]) {
    const t = 0.045;
    const midY = yBot + height * 0.5;
    // Top & bottom aluminum sash rails
    box(cx, yBot + height - t * 0.5, cz, 0, 0, 0, width, t, 0.075, frameR, frameG, frameB, 0, 1);
    box(cx, yBot + t * 0.5, cz, 0, 0, 0, width, t, 0.075, frameR, frameG, frameB, 0, 1);
    // Left & right jambs
    box(cx - width * 0.5 + t * 0.5, midY, cz, 0, 0, 0, t, height, 0.075, frameR, frameG, frameB, 0, 1);
    box(cx + width * 0.5 - t * 0.5, midY, cz, 0, 0, 0, t, height, 0.075, frameR, frameG, frameB, 0, 1);
    // Vertical mullions dividing window panels
    for (let i = 0; i < mullionOffsets.length; i++) {
      box(cx + mullionOffsets[i] * width, midY, cz, 0, 0, 0, t * 0.85, height - t, 0.085, frameR, frameG, frameB, 0, 1);
    }
    // Translucent glass pane
    glassBox(cx, midY, cz, width - t * 1.4, height - t * 1.4, 0.025);
  }
  function box(px, py, pz, rx, ry, rz, sx, sy, sz, r, g, b, em, matType = 0) {
    if (nInst >= MAX_INST) return;
    const cx = Math.cos(rx), sx_ = Math.sin(rx);
    const cy = Math.cos(ry), sy_ = Math.sin(ry);
    const cz = Math.cos(rz), sz_ = Math.sin(rz);
    const m00 = cy * cz + sy_ * sx_ * sz_, m01 = -cy * sz_ + sy_ * sx_ * cz, m02 = sy_ * cx;
    const m10 = cx * sz_, m11 = cx * cz, m12 = -sx_;
    const m20 = -sy_ * cz + cy * sx_ * sz_, m21 = sy_ * sz_ + cy * sx_ * cz, m22 = cy * cx;
    const o = nInst * 16;
    instData[o] = m00 * sx;     instData[o + 1] = m01 * sy;     instData[o + 2] = m02 * sz;     instData[o + 3] = px;
    instData[o + 4] = m10 * sx;     instData[o + 5] = m11 * sy;     instData[o + 6] = m12 * sz;     instData[o + 7] = py;
    instData[o + 8] = m20 * sx;     instData[o + 9] = m21 * sy;     instData[o + 10] = m22 * sz;    instData[o + 11] = pz;
    instData[o + 12] = r;           instData[o + 13] = g;           instData[o + 14] = b;
    instData[o + 15] = matType + Math.min(0.98, Math.max(0, em * 0.6));
    nInst++;
  }

  // --- 5. TWO INTERACTIVE 3D WORLDS (Vertical Y: 0, -24) ---
  let totalSignals = 0;
  const incSig = () => {
    totalSignals++;
    const el = $('iotStSig');
    if (el) el.textContent = String(totalSignals).padStart(4, '0');
  };

  // === STAGE 0 (Y = 0): SMART HOME 3D FLOORPLAN (iot-nodes.yml) ===
  const vacState = { seg: 0, dist: 0, yaw: 0 };
  const cabinetDoor = { angle: 0, vel: 0, lastTx: -9 };

  let homeNodes = [];
  const homePackets = [];
  const homeRings = [];

  function initHomeNodes(rawNodes) {
    homeNodes = rawNodes.map((n, idx) => {
      const rgb = hexToRgb(n.color || '0x00e5a0');
      const isCeiling = n.type === 'strip' || n.type === 'strip_z' || n.type === 'ceiling_sq' || n.type === 'ceiling_line' || n.type === 'ceiling_pill';
      const bx = (n.pos[0] || 0) * HOME_SCALE;
      const by = (n.pos[1] || 0.5) * HOME_SCALE;
      const bz = (n.pos[2] || 0) * HOME_SCALE;
      return {
        idx,
        id: n.id,
        name: n.name,
        desc: n.desc || '',
        link: n.link || '',
        parent: n.parent || 'server',
        type: n.type || 'box',
        size: (n.size || 0.8) * HOME_SCALE,
        width: (n.width || 3.0) * HOME_SCALE,
        rotY: (n.rot && n.rot[1]) ? n.rot[1] : 0,
        rgb,
        isCeiling,
        bx, by, bz,
        wx: bx, wy: by, wz: bz,
        lift: 0, vel: 0, glow: 0, spin: 0,
        active: true,
        brightness: 1.0,
        moodColor: null,
        lightLevel: isCeiling ? 1 : 0,
        liveCol: rgb.slice(),
        room: (n.desc || '').startsWith('주방') ? '주방'
          : ((n.desc || '').startsWith('작은방') ? '작은방'
            : ((n.desc || '').startsWith('안방') ? '안방' : '거실')),
        lastPop: 0
      };
    });
    buildHaLightList();
  }

  // --- Home Assistant Smartphone App UI Controller ---
  const haPhoneEl = $('iotHaPhone');
  const haBtnEl = $('iotBtnHaApp');
  const haCloseEl = $('iotBtnHaClose');
  const haListEl = $('haLightList');
  const haCountEl = $('haActiveCount');
  const haClockEl = $('haClock');

  function updateHaClock() {
    if (!haClockEl) return;
    const d = new Date();
    haClockEl.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  updateHaClock();
  setInterval(updateHaClock, 30000);

  function getLightNodes() {
    return homeNodes.filter((n) => n.isCeiling);
  }

  function rgbCss(rgb, alpha = 1) {
    return `rgba(${Math.round(rgb[0] * 255)}, ${Math.round(rgb[1] * 255)}, ${Math.round(rgb[2] * 255)}, ${alpha})`;
  }

  function syncHaUI() {
    const lights = getLightNodes();
    const onCount = lights.filter((l) => l.active).length;
    if (haCountEl) haCountEl.textContent = `${onCount} / ${lights.length} 조명 켜짐`;
    if (!haListEl) return;
    haListEl.querySelectorAll('.ha-entity').forEach((btn) => {
      const node = homeNodes.find((n) => n.id === btn.dataset.id);
      if (!node) return;
      btn.classList.toggle('is-on', node.active);
      btn.setAttribute('aria-pressed', String(node.active));
      const c = node.moodColor || node.rgb;
      btn.style.setProperty('--bulb-bg', rgbCss(c, 0.24));
      btn.style.setProperty('--bulb-glow', rgbCss(c, 0.55));
      const stEl = btn.querySelector('.ha-entity__state');
      if (stEl) {
        const pct = Math.round((node.brightness ?? 1) * 100);
        stEl.textContent = node.active ? (pct < 100 ? `ON · ${pct}%` : 'ON · 점등') : 'OFF · 소등';
      }
    });
  }

  function toggleLightFromHa(node) {
    if (!node) return;
    node.active = !node.active;
    if (node.active) {
      node.brightness = 1.0;
      node.moodColor = null;
    }
    node.vel += 4.6;
    node.glow = node.active ? 1.0 : 0.25;
    const hub = homeNodes.find((n) => n.id === 'server') || homeNodes[0];
    if (hub && hub !== node) fireHomePacket(hub, node);
    homeRings.push({ x: node.wx, y: node.wy - STAGE_Y[0], z: node.wz, r: 0.25, life: 0.9 });
    playNote(node.idx);
    syncHaUI();
  }

  function buildHaLightList() {
    if (!haListEl) return;
    const lights = getLightNodes();
    const roomOrder = ['거실', '주방', '작은방', '안방'];
    haListEl.innerHTML = '';

    for (const roomName of roomOrder) {
      const group = lights.filter((l) => l.room === roomName);
      if (!group.length) continue;
      const wrap = document.createElement('div');
      wrap.className = 'ha-room';
      const label = document.createElement('div');
      label.className = 'ha-room__label';
      label.textContent = roomName;
      wrap.appendChild(label);

      const list = document.createElement('div');
      list.className = 'ha-room__list';
      for (const n of group) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `ha-entity${n.active ? ' is-on' : ''}`;
        btn.dataset.id = n.id;
        btn.setAttribute('aria-pressed', String(n.active));
        btn.style.setProperty('--bulb-bg', rgbCss(n.rgb, 0.24));
        btn.style.setProperty('--bulb-glow', rgbCss(n.rgb, 0.55));
        const icon = n.type === 'strip_z' ? '🌈' : (n.type === 'strip' ? '✨' : '💡');
        btn.innerHTML = `
          <div class="ha-entity__left">
            <span class="ha-entity__bulb">${icon}</span>
            <div style="min-width:0">
              <div class="ha-entity__name">${esc(n.name)}</div>
              <div class="ha-entity__state">${n.active ? 'ON · 점등' : 'OFF · 소등'}</div>
            </div>
          </div>
          <span class="ha-switch" aria-hidden="true"></span>
        `;
        btn.addEventListener('click', () => toggleLightFromHa(n));
        list.appendChild(btn);
      }
      wrap.appendChild(list);
      haListEl.appendChild(wrap);
    }
    syncHaUI();
  }

  function setHaPhoneOpen(open) {
    if (!haPhoneEl || !haBtnEl) return;
    haPhoneEl.classList.toggle('open', open);
    haPhoneEl.setAttribute('aria-hidden', String(!open));
    haBtnEl.setAttribute('aria-expanded', String(open));
    if (open && typeof setTouchOrbit === 'function') setTouchOrbit(false);
    if (open && st.chapter !== 0) goChapter(0);
    playSynth(open ? 560 : 380, 0.055, 'sine');
  }

  if (haBtnEl) {
    haBtnEl.addEventListener('click', () => {
      const isOpen = haPhoneEl && haPhoneEl.classList.contains('open');
      setHaPhoneOpen(!isOpen);
    });
  }
  if (haCloseEl) haCloseEl.addEventListener('click', () => setHaPhoneOpen(false));

  if (haPhoneEl) {
    haPhoneEl.querySelectorAll('.ha-scene-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scene = btn.dataset.scene;
        const hub = homeNodes.find((n) => n.id === 'server') || homeNodes[0];
        const lights = getLightNodes();
        lights.forEach((n, i) => {
          let next = false;
          let nextBright = 1.0;
          let nextColor = null;

          if (scene === 'all-on') {
            next = true;
          } else if (scene === 'mood') {
            if (n.id === 'tv_led') {
              next = true;
              nextBright = 1.0;
              nextColor = [1.0, 0.80, 0.52]; // Warm white at 100%
            } else if (n.id === 'cabinet_led') {
              next = true;
              nextBright = 1.0;
              nextColor = [0.95, 0.16, 0.68]; // Hot pink with subtle purple at 100%
            } else if (n.type === 'strip' && n.id !== 'sink_led') {
              next = true;
            }
          }

          const changed = (n.active !== next) || (n.brightness !== nextBright) || (Boolean(n.moodColor) !== Boolean(nextColor));
          n.active = next;
          n.brightness = nextBright;
          n.moodColor = nextColor;
          if (changed) {
            n.vel += 3.6;
            n.glow = next ? Math.max(0.35, nextBright) : 0.2;
            if (hub && i % 2 === 0) fireHomePacket(hub, n);
          }
        });
        if (hub) homeRings.push({ x: hub.wx, y: hub.wy - STAGE_Y[0], z: hub.wz, r: 0.35, life: 1 });
        playSynth(scene === 'all-off' ? 320 : (scene === 'mood' ? 480 : 660), 0.07, 'triangle');
        syncHaUI();
      });
    });
  }

  initHomeNodes(FALLBACK_NODES);

  // Dynamically load assets/data/iot-nodes.yml to stay 100% synced with site data
  (async function loadYamlNodes() {
    try {
      const res = await fetch('assets/data/iot-nodes.yml');
      if (!res.ok) return;
      const txt = await res.text();
      if (typeof window.jsyaml !== 'undefined') {
        const parsed = window.jsyaml.load(txt);
        if (parsed && Array.isArray(parsed.nodes) && parsed.nodes.length > 0) {
          initHomeNodes(parsed.nodes);
        }
      }
    } catch (_) {
      // Fallback nodes already initialized
    }
  })();

  function fireHomePacket(fromNode, toNode) {
    if (!fromNode || !toNode || fromNode === toNode) return;
    if (homePackets.length >= 36) homePackets.shift();
    homePackets.push({
      a: fromNode,
      b: toNode,
      t: 0,
      speed: 1.9 + Math.random() * 0.5,
      col: fromNode.id === 'server' ? [0.05, 0.92, 0.68] : fromNode.rgb
    });
    incSig();
  }

  // === STAGE 1 (Y = -24): 2024 A.RM.I — DISTRIBUTED AI PERIMETER SURVEILLANCE ===
  const ARMI_ROLES = [
    'COMMAND HUB · STM32 MASTER',
    'SECTOR N-01 · PIR + CAM', 'SECTOR NE-02 · CUBE.AI', 'SECTOR E-03 · EDGE NODE',
    'SECTOR SE-04 · LOW-POWER', 'SECTOR S-05 · PIR + CAM', 'SECTOR SW-06 · CUBE.AI',
    'SECTOR W-07 · EDGE NODE', 'SECTOR NW-08 · LOW-POWER',
    'RELAY A-09 · RF BRIDGE', 'RELAY B-10 · RF BRIDGE', 'RELAY C-11 · RF BRIDGE', 'RELAY D-12 · RF BRIDGE'
  ];
  const armiNodes = [];
  for (let i = 0; i < 13; i++) {
    const ring = i === 0 ? 0 : (i <= 8 ? 2 : 1);
    const rad = ring === 0 ? 0 : (ring === 1 ? 2.05 : 3.95);
    const cnt = ring === 1 ? 4 : 8;
    const idxInRing = ring === 1 ? (i - 9) : (i - 1);
    const ang = ring === 0 ? 0 : ((idxInRing / cnt) * Math.PI * 2 + (ring === 1 ? Math.PI * 0.25 : 0));
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    const by = ring === 0 ? 0.55 : (ring === 1 ? 0.35 : 0.25);
    armiNodes.push({
      id: i, ring,
      name: ARMI_ROLES[i],
      bx, by, bz,
      wx: bx, wy: STAGE_Y[1] + by, wz: bz,
      yaw: ang, pitch: 0.1,
      lift: 0, vel: 0, alert: 0, rx: 0, lastPop: 0
    });
  }
  const armiPackets = [];
  const armiRings = [];
  function fireArmiAlert(fromIdx, toIdx, hopsLeft = 1) {
    if (armiPackets.length >= 40) armiPackets.shift();
    const a = armiNodes[fromIdx], b = armiNodes[toIdx];
    if (!a || !b || a === b) return;
    armiPackets.push({
      a, b, t: 0, speed: 2.0 + Math.random() * 0.45, hopsLeft,
      col: fromIdx === 0 ? [0.05, 0.92, 0.66] : [1.0, 0.36, 0.22]
    });
    incSig();
  }

  // --- 6. Audio hooks (disabled — UI sound button removed) ---
  const playNote = () => {};
  const playSynth = () => {};

  // --- 7. Camera, Scroll Sync & Raycast State ---
  const isMobileView = () => window.innerWidth <= 768;
  const initYaw = () => (isMobileView() ? 0.08 : 0.52);
  const initPitch = () => (isMobileView() ? 1.10 : 0.54);
  const initDist = () => (isMobileView() ? 13.8 : (stickyEl.clientWidth < stickyEl.clientHeight ? 12.6 : 9.4));
  const cam = {
    yaw: initYaw(), yawT: initYaw(),
    pitch: initPitch(), pitchT: initPitch(),
    dist: initDist(), distT: initDist(),
    panX: 0, panZ: 0, panXT: 0, panZT: 0,
    pos: [0, 5, 8],
    invVP: new Float32Array(16)
  };

  // --- Cinematic Fly-to-TV Tour Video Controller ---
  const TV_VIDEO_ID = 'lMb9GxdRdFw';
  const TV_FRONT_X = 0.72 * HOME_SCALE - 0.052; // Living-room facing side of 16:9 obsidian TV
  const TV_Y = 0.64;
  const TV_Z = 3.0 * HOME_SCALE;
  const TV_HALF_W = 2.0 * HOME_SCALE - 0.038;
  const TV_HALF_H = 0.47 - 0.032;

  const tvScreenEl = $('iotTvScreen');
  const tvIframeEl = $('iotTvIframe');
  const tvCloseEl = $('iotTvClose');
  const tvRemoteEl = $('iotTvRemote');
  const tvHotbarEl = $('iotTvHotbar');
  const tvHotbarLabelEl = $('iotTvHotbarLabel');
  const tvSlotRemoteEl = $('iotMcSlotRemote');
  const tvSlotMuteEl = $('iotMcSlotMute');
  const tvSlotSpeedEl = $('iotMcSlotSpeed');
  const tvMuteBadgeEl = $('iotMcMuteBadge');
  const tvSpeedBadgeEl = $('iotMcSpeedBadge');
  const tvTourBtnEl = $('iot-video-btn');

  const TV_PLAYBACK_RATES = [1, 1.25, 1.5, 2];

  const tvTour = {
    active: false,
    playing: false,
    muted: false,
    rateIdx: 0,
    baseYaw: -Math.PI * 0.5,
    mix: 0,
    saved: null,
    timer: 0,
    rateTimers: []
  };

  function sendYtCommand(func, args = '') {
    if (!tvIframeEl || !tvIframeEl.contentWindow) return;
    try {
      tvIframeEl.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        'https://www.youtube.com'
      );
    } catch (_) { /* ignore */ }
  }

  function selectHotbarSlot(slotEl) {
    if (!ENABLE_TV_MC_HOTBAR) return;
    [tvSlotRemoteEl, tvSlotMuteEl, tvSlotSpeedEl].forEach((el) => {
      if (el) el.classList.toggle('mc-slot--selected', el === slotEl);
    });
  }

  function syncTvHotbarUI() {
    if (!ENABLE_TV_MC_HOTBAR) return;
    const rate = TV_PLAYBACK_RATES[tvTour.rateIdx] || 1;
    if (tvSlotMuteEl) {
      tvSlotMuteEl.classList.toggle('is-muted', tvTour.muted);
      tvSlotMuteEl.setAttribute('aria-pressed', String(tvTour.muted));
    }
    if (tvMuteBadgeEl) {
      tvMuteBadgeEl.textContent = tvTour.muted ? 'OFF' : 'ON';
    }
    if (tvSlotSpeedEl) {
      tvSlotSpeedEl.classList.toggle('is-fast', rate > 1);
    }
    if (tvSpeedBadgeEl) {
      tvSpeedBadgeEl.textContent = `${rate}x`;
    }
    if (tvHotbarLabelEl) {
      const status = tvTour.playing ? '📺 재생 중' : '📺 리모컨 대기';
      const sound = tvTour.muted ? '🔇 음소거' : '🔊 소리 켜짐';
      tvHotbarLabelEl.textContent = `${status} · ${sound} · ⚡ ${rate}x`;
    }
  }

  function selectRemoteSlotOnly() {
    if (!ENABLE_TV_MC_HOTBAR || !tvTour.active) return;
    selectHotbarSlot(tvSlotRemoteEl);
    syncTvHotbarUI();
  }

  function toggleTvMute() {
    if (!ENABLE_TV_MC_HOTBAR || !tvTour.active) return;
    tvTour.muted = !tvTour.muted;
    selectHotbarSlot(tvSlotMuteEl);
    syncTvHotbarUI();
    if (tvTour.playing) {
      sendYtCommand(tvTour.muted ? 'mute' : 'unMute');
    }
  }

  function cycleTvSpeed() {
    if (!ENABLE_TV_MC_HOTBAR || !tvTour.active) return;
    tvTour.rateIdx = (tvTour.rateIdx + 1) % TV_PLAYBACK_RATES.length;
    selectHotbarSlot(tvSlotSpeedEl);
    syncTvHotbarUI();
    if (tvTour.playing) {
      sendYtCommand('setPlaybackRate', [TV_PLAYBACK_RATES[tvTour.rateIdx]]);
    }
  }

  const TV_MAX_INDOOR_DIST = TV_FRONT_X - (-8 * HOME_SCALE + 0.30); // Stay strictly inside west outer wall (x = -8 * HOME_SCALE)
  let stickyW = Math.max(1, stickyEl.clientWidth);
  let stickyH = Math.max(1, stickyEl.clientHeight);

  function getTvTargetDist() {
    const asp = stickyW / stickyH;
    return Math.min(TV_MAX_INDOOR_DIST, Math.max(1.64, 2.52 / asp));
  }

  function getTvTargetFov(asp) {
    const baseFov = 0.74;
    const dist = getTvTargetDist();
    // Ensure full 16:9 TV width fits with comfortable margin when camera is clamped indoors on portrait mobile
    const neededHalfTan = (TV_HALF_W * 1.12) / Math.max(0.25, dist * Math.max(0.35, asp));
    const neededFov = 2 * Math.atan(neededHalfTan);
    return Math.min(1.18, Math.max(baseFov, neededFov));
  }

  function enterTvTour() {
    if (tvTour.active) {
      exitTvTour();
      return;
    }
    if (st.chapter !== 0) goChapter(0);
    setHaPhoneOpen(false);
    st.teardownT = 0;
    st.selectedHome = null;
    st.selectedArmi = null;
    st.hovHome = null;
    updateMobileCard();
    tvTour.saved = {
      yaw: cam.yawT,
      pitch: cam.pitchT,
      dist: cam.distT,
      panX: cam.panXT,
      panZ: cam.panZT
    };
    tvTour.active = true;

    const targetYaw = -Math.PI * 0.5;
    const yawDiff = Math.atan2(Math.sin(targetYaw - cam.yaw), Math.cos(targetYaw - cam.yaw));
    tvTour.baseYaw = cam.yaw + yawDiff;
    cam.yawT = tvTour.baseYaw;
    cam.pitchT = 0.02;
    cam.distT = getTvTargetDist();
    cam.panXT = TV_FRONT_X;
    cam.panZT = TV_Z;

    section.classList.add('tv-tour-active');
    if (tvCloseEl) {
      tvCloseEl.classList.add('visible');
      tvCloseEl.setAttribute('aria-hidden', 'false');
    }
    const tvTouchBtn = $('iotTvTouchOrbit');
    if (tvTouchBtn && isTouchPrimary) {
      tvTouchBtn.setAttribute('aria-hidden', 'false');
    }

    clearTimeout(tvTour.timer);
    if (ENABLE_TV_MC_HOTBAR) {
      selectHotbarSlot(tvSlotRemoteEl);
      syncTvHotbarUI();
    }
    if (tvTour.playing) {
      // Video is already playing on the 3D TV (ambient mode) -> re-enable interaction & show hotbar
      if (tvScreenEl) {
        tvScreenEl.classList.remove('is-ambient');
        tvScreenEl.classList.add('visible');
        tvScreenEl.setAttribute('aria-hidden', 'false');
      }
      if (ENABLE_TV_MC_HOTBAR && tvHotbarEl) {
        tvHotbarEl.classList.add('visible');
        tvHotbarEl.setAttribute('aria-hidden', 'false');
      }
      return;
    }
    // Do NOT auto-play YouTube immediately (prevents sudden audio).
    // Show first-person Minecraft hand holding TV remote (+ optional hotbar); video plays only when clicked.
    tvTour.timer = setTimeout(() => {
      if (!tvTour.active || tvTour.playing) return;
      if (tvRemoteEl) {
        tvRemoteEl.classList.remove('pressing');
        tvRemoteEl.classList.add('visible');
        tvRemoteEl.setAttribute('aria-hidden', 'false');
      }
      if (ENABLE_TV_MC_HOTBAR && tvHotbarEl) {
        tvHotbarEl.classList.add('visible');
        tvHotbarEl.setAttribute('aria-hidden', 'false');
      }
    }, 480);
  }

  function playTvFromRemote() {
    if (!tvTour.active || tvTour.playing) return;
    tvTour.playing = true;
    if (tvRemoteEl) {
      tvRemoteEl.classList.add('pressing');
    }
    if (ENABLE_TV_MC_HOTBAR) {
      selectHotbarSlot(tvSlotRemoteEl);
      syncTvHotbarUI();
    }
    // Load & play YouTube directly inside user click gesture (respects hotbar mute & speed settings)
    const muteParam = (ENABLE_TV_MC_HOTBAR && tvTour.muted) ? 1 : 0;
    if (tvIframeEl) {
      tvIframeEl.src = `https://www.youtube.com/embed/${TV_VIDEO_ID}?autoplay=1&rel=0&enablejsapi=1&mute=${muteParam}`;
    }
    if (ENABLE_TV_MC_HOTBAR && tvTour.rateIdx > 0) {
      tvTour.rateTimers.forEach(clearTimeout);
      tvTour.rateTimers = [900, 1800, 2800].map((ms) => setTimeout(() => {
        if (tvTour.active && tvTour.playing) {
          sendYtCommand('setPlaybackRate', [TV_PLAYBACK_RATES[tvTour.rateIdx]]);
        }
      }, ms));
    }
    if (tvScreenEl) {
      tvScreenEl.classList.remove('is-ambient');
      tvScreenEl.classList.add('visible');
      tvScreenEl.setAttribute('aria-hidden', 'false');
    }
    clearTimeout(tvTour.timer);
    tvTour.timer = setTimeout(() => {
      if (tvRemoteEl) {
        tvRemoteEl.classList.remove('visible', 'pressing');
        tvRemoteEl.setAttribute('aria-hidden', 'true');
      }
    }, 260);
  }

  function exitTvTour() {
    if (!tvTour.active) return;
    clearTimeout(tvTour.timer);
    tvTour.rateTimers.forEach(clearTimeout);
    tvTour.rateTimers = [];
    tvTour.active = false;
    if (tvRemoteEl) {
      tvRemoteEl.classList.remove('visible', 'pressing');
      tvRemoteEl.setAttribute('aria-hidden', 'true');
    }
    if (tvHotbarEl) {
      tvHotbarEl.classList.remove('visible');
      tvHotbarEl.setAttribute('aria-hidden', 'true');
    }
    if (tvCloseEl) {
      tvCloseEl.classList.remove('visible');
      tvCloseEl.setAttribute('aria-hidden', 'true');
    }
    const tvTouchBtn = $('iotTvTouchOrbit');
    if (tvTouchBtn) {
      tvTouchBtn.setAttribute('aria-hidden', 'true');
    }
    // Keep the video playing right on the 3D TV in ambient mode, muted so it won't disturb 3D exploration
    if (tvTour.playing) {
      tvTour.muted = true;
      sendYtCommand('mute');
      syncTvHotbarUI();
      if (tvScreenEl) {
        tvScreenEl.classList.add('is-ambient');
      }
    } else if (tvScreenEl) {
      tvScreenEl.classList.remove('visible', 'is-ambient');
      tvScreenEl.setAttribute('aria-hidden', 'true');
    }
    section.classList.remove('tv-tour-active');
    if (tvTour.saved) {
      cam.yawT = tvTour.saved.yaw;
      cam.pitchT = tvTour.saved.pitch;
      cam.distT = tvTour.saved.dist;
      cam.panXT = tvTour.saved.panX;
      cam.panZT = tvTour.saved.panZ;
      tvTour.saved = null;
    }
    syncScrollFromPage();
  }

  if (tvTourBtnEl) tvTourBtnEl.addEventListener('click', enterTvTour);
  if (tvRemoteEl) tvRemoteEl.addEventListener('click', playTvFromRemote);
  if (tvSlotRemoteEl) tvSlotRemoteEl.addEventListener('click', selectRemoteSlotOnly);
  if (tvSlotMuteEl) tvSlotMuteEl.addEventListener('click', toggleTvMute);
  if (tvSlotSpeedEl) tvSlotSpeedEl.addEventListener('click', cycleTvSpeed);
  if (tvCloseEl) tvCloseEl.addEventListener('click', exitTvTour);

  const st = {
    time: 0, scroll: 0, scrollT: 0, chapter: 0,
    teardown: 0, teardownT: 0,
    mx: 99, my: 99, planeHit: null,
    hovHome: null, selectedHome: null,
    hovArmi: null, selectedArmi: null,
    pirYaw: 0, pirPitch: 0,
    drag: false, moved: false, dx0: 0, dy0: 0, lx: 0, ly: 0,
    inView: true,
    lightMix: document.body.classList.contains('light-mode') ? 1 : 0
  };

  // --- Mobile Touch Selected-Device Preview Card ---
  const mobileCardEl = $('iotMobileCard');
  const mobileTitleEl = $('iotMobileTitle');
  const mobileDescEl = $('iotMobileDesc');
  const mobileHintEl = $('iotMobileHint');
  const mobileLinkEl = $('iotMobileLink');
  const mobileCloseEl = $('iotMobileClose');

  function updateMobileCard() {
    if (!mobileCardEl || !mobileTitleEl || !mobileDescEl || !mobileHintEl || !mobileLinkEl) return;
    if (tvTour.active) {
      mobileCardEl.classList.remove('visible');
      mobileCardEl.setAttribute('aria-hidden', 'true');
      return;
    }
    if (st.chapter === 0 && st.selectedHome) {
      const n = st.selectedHome;
      mobileTitleEl.textContent = n.name;
      mobileDescEl.textContent = n.desc;
      const mobileSafeLink = safeUrl(n.link);
      if (mobileSafeLink) {
        mobileLinkEl.href = mobileSafeLink;
        mobileLinkEl.textContent = '제작 블로그 ↗';
        mobileLinkEl.hidden = false;
        mobileHintEl.textContent = '한 번 더 탭하면 이동';
      } else {
        mobileLinkEl.hidden = true;
        mobileHintEl.textContent = '빈 공간을 탭하면 닫힘';
      }
      mobileCardEl.classList.add('visible');
      mobileCardEl.setAttribute('aria-hidden', 'false');
    } else if (st.chapter === 1 && st.selectedArmi) {
      const a = st.selectedArmi;
      mobileTitleEl.textContent = a.name;
      mobileDescEl.textContent = `수신 경보 ${a.rx}건 · 탭하여 Cube.AI 감지 경보 전파`;
      mobileLinkEl.href = 'projects/armi.html';
      mobileLinkEl.textContent = 'A.RM.I 상세 ↗';
      mobileLinkEl.hidden = false;
      mobileHintEl.textContent = '빈 공간을 탭하면 닫힘';
      mobileCardEl.classList.add('visible');
      mobileCardEl.setAttribute('aria-hidden', 'false');
    } else {
      mobileCardEl.classList.remove('visible');
      mobileCardEl.setAttribute('aria-hidden', 'true');
    }
  }

  if (mobileCloseEl) {
    mobileCloseEl.addEventListener('click', () => {
      st.selectedHome = null;
      st.selectedArmi = null;
      updateMobileCard();
    });
  }

  function updateChapterUI(idx) {
    const ch = CHAPTERS[idx];
    if ($('iotStStage')) $('iotStStage').textContent = ch.short;
    if ($('iotStoryK')) $('iotStoryK').textContent = ch.k;
    if ($('iotStoryT')) $('iotStoryT').textContent = ch.t;
    if ($('iotStoryD')) $('iotStoryD').innerHTML = ch.d;
    if ($('iotStoryTags')) {
      $('iotStoryTags').innerHTML = ch.tags.map((s) => `<span class="iot-story__tag">${s}</span>`).join('');
    }
    section.querySelectorAll('.iot-rail__btn').forEach((b) => {
      if (Number(b.dataset.ch) === idx) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
    const actOn = (idx === 0) && st.teardownT > 0.5;
    const btnAct = $('iotBtnAction');
    if (btnAct) {
      btnAct.classList.toggle('active', actOn);
      btnAct.innerHTML = `${actOn ? ch.actionOn : ch.action}<span class="kb"> [SPACE]</span>`;
    }
    const btnNext = $('iotBtnNext');
    if (btnNext) btnNext.textContent = idx < 1 ? 'NEXT STAGE ↓' : 'TOP STAGE ↑';
    st.selectedHome = null;
    st.selectedArmi = null;
    updateMobileCard();
    playSynth(380 + idx * 95, 0.055, 'sine');
  }

  function isDesktopSticky() {
    return window.innerWidth > 768;
  }

  function goChapter(idx) {
    const clamped = Math.max(0, Math.min(1, idx));
    st.scrollT = clamped;
    if (isDesktopSticky()) {
      const navH = 64;
      const top = section.getBoundingClientRect().top + window.scrollY - navH;
      const maxScroll = Math.max(1, section.offsetHeight - stickyEl.offsetHeight);
      const targets = [0.05, 0.95];
      window.scrollTo({ top: top + targets[clamped] * maxScroll, behavior: 'smooth' });
    }
  }

  function syncScrollFromPage() {
    if (tvTour.active) {
      // Keep Stage 00 (Home IoT living room) locked while TV tour is active;
      // if user scrolls completely past the 3D section, exit TV tour cleanly.
      st.scrollT = 0;
      const rect = section.getBoundingClientRect();
      if (rect.bottom < 140 || rect.top > window.innerHeight - 140) {
        exitTvTour();
      }
      return;
    }
    if (!isDesktopSticky()) return;
    const rect = section.getBoundingClientRect();
    const navH = 64;
    const maxScroll = Math.max(1, section.offsetHeight - stickyEl.offsetHeight);
    const p = Math.max(0, Math.min(1, (navH - rect.top) / maxScroll));
    // Dwell zones: hold steady on Stage 0 (0..0.40), smooth transition (0.40..0.60), Stage 1 (0.60..1.0)
    if (p <= 0.40) st.scrollT = 0;
    else if (p < 0.60) st.scrollT = (p - 0.40) / 0.20;
    else st.scrollT = 1;
  }
  window.addEventListener('scroll', syncScrollFromPage, { passive: true });

  function fireStageAction() {
    if (st.chapter === 0) {
      st.teardownT = st.teardownT > 0.5 ? 0 : 1;
      updateChapterUI(0);
      homeRings.push({ x: -1.26, y: 0.75, z: 0.84, r: 0.35, life: 1 });
      playSynth(st.teardownT > 0.5 ? 580 : 420, 0.07, 'triangle');
    } else if (st.chapter === 1) {
      // A.RM.I perimeter synchronized AI alert sweep!
      armiNodes.forEach((n, i) => {
        n.vel += 4.2;
        n.alert = 1.0;
        if (i >= 1 && i <= 8) fireArmiAlert(i, 9 + ((i - 1) >> 1), 1);
      });
      armiRings.push({ x: 0, y: 0.45, z: 0, r: 0.4, life: 1 });
      playSynth(640, 0.08, 'triangle');
    }
  }

  function getRay(nx, ny) {
    const inv = cam.invVP;
    const un = (x, y, z) => {
      const wx = inv[0] * x + inv[4] * y + inv[8] * z + inv[12];
      const wy = inv[1] * x + inv[5] * y + inv[9] * z + inv[13];
      const wz = inv[2] * x + inv[6] * y + inv[10] * z + inv[14];
      const ww = inv[3] * x + inv[7] * y + inv[11] * z + inv[15] || 1;
      return [wx / ww, wy / ww, wz / ww];
    };
    const a = un(nx, ny, -1), b = un(nx, ny, 1);
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const l = Math.hypot(dx, dy, dz) || 1;
    return { ox: a[0], oy: a[1], oz: a[2], dx: dx / l, dy: dy / l, dz: dz / l };
  }

  function raySphere(ray, x, y, z, r) {
    const ocx = x - ray.ox, ocy = y - ray.oy, ocz = z - ray.oz;
    const t = ocx * ray.dx + ocy * ray.dy + ocz * ray.dz;
    if (t < 0) return -1;
    const px = ray.ox + ray.dx * t - x;
    const py = ray.oy + ray.dy * t - y;
    const pz = ray.oz + ray.dz * t - z;
    const d2 = px * px + py * py + pz * pz;
    if (d2 > r * r) return -1;
    return Math.max(0, t - Math.sqrt(r * r - d2));
  }

  function getNodeHalfExtents(n) {
    const pad = 0.08;
    if (n.id === 'server') return [0.39 + pad, 0.28 + pad, 0.39 + pad];
    if (n.id === 'sensor2') return [0.22 + pad, 0.22 + pad, 0.22 + pad];
    if (n.id === 'plug') return [0.14 + pad, 0.14 + pad, 0.15];
    if (n.type === 'cylinder_flat') return [0.26 + pad, 0.14 + pad, 0.26 + pad];
    if (n.type === 'strip') return [n.width * 0.5 + pad, 0.09 + pad, 0.10 + pad];
    if (n.type === 'strip_z') return [0.10 + pad, 0.09 + pad, n.width * 0.5 + pad];
    if (n.type === 'ceiling_sq') return [0.45 + pad, 0.08 + pad, 0.45 + pad];
    if (n.type === 'ceiling_pill') return [0.56 + pad, 0.08 + pad, 0.23 + pad];
    if (n.type === 'ceiling_line') return [0.61 + pad, 0.08 + pad, 0.15 + pad];
    if (n.type === 'nest_hub') return [0.23 + pad, 0.12 + pad, 0.23 + pad];
    if (n.type === 'cylinder') return [0.20 + pad, 0.20 + pad, 0.20 + pad];
    const h = Math.max(0.14, n.size * 0.55) + pad;
    return [h, h, h];
  }

  function getHomeOcclusionDist(ray, yFloor) {
    let minT = 1e9;
    const wallH = 1.22;
    const wallY = yFloor + wallH * 0.5;
    const blockers = [
      // Flush architectural floor base
      [0, yFloor - 0.05, 0, 8 * HOME_SCALE + 0.04, 0.05, 8 * HOME_SCALE + 0.04],
      // Outer perimeter walls (openings left clear for veranda door & window)
      [-5.5 * HOME_SCALE, wallY, -8 * HOME_SCALE, 2.5 * HOME_SCALE, wallH * 0.5, 0.045],
      [4.0 * HOME_SCALE, yFloor + 0.22, -8 * HOME_SCALE, 4.0 * HOME_SCALE, 0.22, 0.045],
      [-8 * HOME_SCALE, wallY, 0, 0.045, wallH * 0.5, 8 * HOME_SCALE],
      [8 * HOME_SCALE, wallY, 0, 0.045, wallH * 0.5, 8 * HOME_SCALE],
      // Inner room dividers (Kitchen x=-8..2; Bedroom expanded to x=1.1..8 -> nearly square 6.9x7)
      [2 * HOME_SCALE, wallY, -5 * HOME_SCALE, 0.04, wallH * 0.5, 3 * HOME_SCALE],
      [1.1 * HOME_SCALE, wallY, 4.5 * HOME_SCALE, 0.04, wallH * 0.5, 3.5 * HOME_SCALE],
      [5 * HOME_SCALE, wallY, -2 * HOME_SCALE, 3 * HOME_SCALE, wallH * 0.5, 0.04],
      [4.55 * HOME_SCALE, wallY, 1 * HOME_SCALE, 3.45 * HOME_SCALE, wallH * 0.5, 0.04]
    ];
    for (let i = 0; i < blockers.length; i++) {
      const b = blockers[i];
      const t = rayBox(ray, b[0], b[1], b[2], b[3], b[4], b[5], 0);
      if (t > 0 && t < minT) minT = t;
    }
    return minT;
  }

  function updateRaycast() {
    st.hovHome = null;
    st.hovArmi = null;
    st.planeHit = null;
    if (Math.abs(st.mx) > 1.05 || Math.abs(st.my) > 1.05) return;

    const ray = getRay(st.mx, st.my);
    const baseY = STAGE_Y[st.chapter];

    if (st.chapter === 0) {
      // Plane hit for PIR sensor tracking
      if (Math.abs(ray.dy) > 0.001) {
        const pt = (baseY + 0.5 - ray.oy) / ray.dy;
        if (pt > 0 && pt < 45) {
          st.planeHit = [ray.ox + ray.dx * pt, ray.oz + ray.dz * pt];
        }
      }
      // 3D OBB raycast against all 17 IoT nodes with architectural wall/floor occlusion
      const wallT = getHomeOcclusionDist(ray, baseY);
      let bt = wallT + 0.04;
      for (const n of homeNodes) {
        const ext = getNodeHalfExtents(n);
        const t = rayBox(ray, n.wx, n.wy, n.wz, ext[0], ext[1], ext[2], n.rotY);
        if (t > 0 && t < bt) {
          bt = t;
          st.hovHome = n;
        }
      }
    } else if (st.chapter === 1) {
      if (Math.abs(ray.dy) > 0.001) {
        const pt = (baseY + 0.55 - ray.oy) / ray.dy;
        if (pt > 0 && pt < 45) st.planeHit = [ray.ox + ray.dx * pt, ray.oz + ray.dz * pt];
      }
      let bt = 1e9;
      for (const n of armiNodes) {
        const r = n.ring === 0 ? 0.72 : 0.52;
        const t = raySphere(ray, n.wx, n.wy, n.wz, r);
        if (t > 0 && t < bt) { bt = t; st.hovArmi = n; }
      }
    }
  }

  // --- Pointer, Button & Keyboard Events ---
  function updatePointerNDC(e) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    st.mx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    st.my = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function applyCameraPan(dx, dy) {
    const scale = cam.dist * 0.0017;
    const rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
    const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
    cam.panXT = Math.max(-4.5, Math.min(4.5, cam.panXT - rx * dx * scale + fx * dy * scale));
    cam.panZT = Math.max(-4.5, Math.min(4.5, cam.panZT - rz * dx * scale + fz * dy * scale));
  }

  const activePointers = new Map();
  let pinchDist0 = 0;
  let pinchMidX = 0;
  let pinchMidY = 0;
  let panMode = false;

  // --- Mobile / Touch Scroll-First Protection ---
  // 터치 기기에서는 기본적으로 세로 스크롤(touch-action: pan-y)과 1탭 기기 선택만 허용하고,
  // 하단 '3D 회전' 버튼을 켰을 때만 1손가락 360° 회전·2손가락 이동·핀치 줌을 활성화합니다.
  const isTouchPrimary =
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    (isMobileView() && ('ontouchstart' in window || navigator.maxTouchPoints > 0));
  let touchOrbitEnabled = !isTouchPrimary;
  let touchTap = null;
  const touchBarEl = $('iotTouchBar');
  const touchHintEl = $('iotTouchHint');
  const touchOrbitBtns = [$('iotBtnTouchOrbit'), $('iotTvTouchOrbit')].filter(Boolean);

  function setTouchOrbit(enabled) {
    if (!isTouchPrimary) return;
    touchOrbitEnabled = Boolean(enabled);
    canvas.classList.toggle('touch-scroll-mode', !touchOrbitEnabled);
    stickyEl.classList.toggle('is-touch-orbit', touchOrbitEnabled);
    if (touchBarEl) touchBarEl.classList.toggle('is-active', touchOrbitEnabled);
    touchOrbitBtns.forEach((btn) => {
      btn.classList.toggle('is-active', touchOrbitEnabled);
      btn.setAttribute('aria-pressed', String(touchOrbitEnabled));
      btn.setAttribute('aria-label', touchOrbitEnabled ? '3D 공간 회전 조작 끄고 스크롤 모드로 전환' : '3D 공간 회전 조작 켜기');
      const ringPathEl = btn.querySelector('textPath');
      if (ringPathEl) ringPathEl.textContent = touchOrbitEnabled ? '회전 중 · 끄기 · 회전 중 · ' : '3D 회전 · 3D 회전 · ';
    });
    if (touchHintEl) {
      touchHintEl.textContent = touchOrbitEnabled
        ? '1손가락 회전 · 2손가락 이동·확대'
        : '2손가락 이동·확대 · 기기 탭 가능';
    }
    if (!touchOrbitEnabled) {
      activePointers.clear();
      touchTap = null;
      st.drag = false;
      panMode = false;
      canvas.classList.remove('dragging');
    }
  }

  if (isTouchPrimary) {
    section.classList.add('iot-studio--touch');
    setTouchOrbit(false);
    touchOrbitBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        setTouchOrbit(!touchOrbitEnabled);
      });
    });
    // Auto-exit 3D orbit when tapping outside #home-iot
    document.addEventListener('pointerdown', (e) => {
      if (!touchOrbitEnabled) return;
      if (!section.contains(e.target)) {
        setTouchOrbit(false);
      }
    }, { passive: true });
  }

  function handleCanvasTap(e) {
    if (tvTour.active) {
      exitTvTour();
      return;
    }
    updateRaycast();
    const isTouchTap = (e.pointerType === 'touch' || e.pointerType === 'pen' || isMobileView());
    if (st.chapter === 0) {
      const hub = homeNodes.find((n) => n.id === 'server') || homeNodes[0];
      if (st.hovHome) {
        const n = st.hovHome;
        const alreadySelected = (st.selectedHome === n);
        st.selectedHome = n;
        n.vel += 6.2;
        n.glow = 1.0;
        if (!n.link) {
          n.active = !n.active;
          if (n.isCeiling) syncHaUI();
        }
        homeRings.push({ x: n.wx, y: n.wy - STAGE_Y[0], z: n.wz, r: 0.3, life: 1 });
        if (n.id === 'server') {
          homeNodes.forEach((other, i) => {
            if (other !== n && i % 2 === 0) fireHomePacket(n, other);
          });
          playSynth(680, 0.08, 'triangle');
        } else {
          const parent = homeNodes.find((p) => p.id === n.parent) || hub;
          fireHomePacket(n, parent);
          if (parent !== hub) fireHomePacket(parent, hub);
          playNote(n.idx);
        }
        updateMobileCard();
        // Desktop mouse: 1-click opens blog directly. Mobile/touch: 1st tap previews card, 2nd tap opens blog.
        const clickSafeLink = safeUrl(n.link);
        if (clickSafeLink && (!isTouchTap || alreadySelected)) {
          window.open(clickSafeLink, '_blank', 'noopener,noreferrer');
        }
      } else if (hub) {
        st.selectedHome = null;
        updateMobileCard();
        hub.vel += 4.5; hub.glow = 1.0;
        homeRings.push({ x: hub.wx, y: hub.wy - STAGE_Y[0], z: hub.wz, r: 0.35, life: 1 });
        for (let k = 0; k < 4; k++) {
          const rnd = homeNodes[(Math.random() * homeNodes.length) | 0];
          if (rnd && rnd !== hub) fireHomePacket(hub, rnd);
        }
        playSynth(540, 0.07, 'sine');
      }
    } else if (st.chapter === 1) {
      st.selectedArmi = st.hovArmi || null;
      updateMobileCard();
      const targetNode = st.hovArmi || armiNodes[0];
      targetNode.vel += 5.8;
      targetNode.alert = 1.0;
      armiRings.push({ x: targetNode.wx, y: targetNode.wy - STAGE_Y[1], z: targetNode.wz, r: 0.35, life: 1 });
      if (targetNode.id === 0) {
        for (let i = 9; i <= 12; i++) fireArmiAlert(0, i, 1);
        playSynth(680, 0.08, 'triangle');
      } else if (targetNode.ring === 2) {
        const relayIdx = 9 + ((targetNode.id - 1) >> 1);
        fireArmiAlert(targetNode.id, relayIdx, 1);
        playNote(targetNode.id);
      } else {
        fireArmiAlert(targetNode.id, 0, 0);
        playNote(targetNode.id);
      }
    }
    if (e.pointerType === 'touch') {
      st.mx = 99; st.my = 99;
    }
  }

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Prevent native browser pinch-zoom when 2 fingers touch the 3D canvas (allows always-on 2-finger pan/zoom)
  const preventTwoFingerNative = (e) => {
    if (e.touches && e.touches.length >= 2) e.preventDefault();
  };
  canvas.addEventListener('touchstart', preventTwoFingerNative, { passive: false });
  canvas.addEventListener('touchmove', preventTwoFingerNative, { passive: false });

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' && !touchOrbitEnabled) {
      // 1-finger touch: do NOT capture pointer so native vertical scroll runs freely, while 1-tap still selects devices.
      // 2-finger touch: ALWAYS enable 2-finger pan + pinch-to-zoom even when 3D rotation button is OFF.
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        touchTap = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
        updatePointerNDC(e);
      } else if (activePointers.size === 2 && !tvTour.active) {
        touchTap = null;
        const pts = Array.from(activePointers.values());
        pinchDist0 = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        pinchMidX = (pts[0].x + pts[1].x) * 0.5;
        pinchMidY = (pts[0].y + pts[1].y) * 0.5;
        st.drag = true;
        st.moved = true;
        canvas.classList.add('dragging');
      }
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (tvTour.active) {
      if (activePointers.size === 1) {
        st.drag = true; st.moved = false;
        panMode = false;
        st.dx0 = st.lx = e.clientX; st.dy0 = st.ly = e.clientY;
      }
      return;
    }
    if (activePointers.size === 1) {
      st.drag = true; st.moved = false;
      panMode = (e.button === 2 || e.shiftKey);
      st.dx0 = st.lx = e.clientX; st.dy0 = st.ly = e.clientY;
      updatePointerNDC(e);
    } else if (activePointers.size === 2) {
      // Transition cleanly into 2-finger pan + pinch-to-zoom
      const pts = Array.from(activePointers.values());
      pinchDist0 = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      pinchMidX = (pts[0].x + pts[1].x) * 0.5;
      pinchMidY = (pts[0].y + pts[1].y) * 0.5;
      st.drag = true;
      st.moved = true;
      canvas.classList.add('dragging');
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (activePointers.size === 2 && !tvTour.active) {
      const pts = Array.from(activePointers.values());
      const curDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const curMidX = (pts[0].x + pts[1].x) * 0.5;
      const curMidY = (pts[0].y + pts[1].y) * 0.5;
      // Pinch zoom
      const distDelta = curDist - pinchDist0;
      cam.distT = Math.max(4.2, Math.min(16.5, cam.distT - distDelta * 0.022));
      pinchDist0 = curDist;
      // 2-finger pan
      applyCameraPan(curMidX - pinchMidX, curMidY - pinchMidY);
      pinchMidX = curMidX;
      pinchMidY = curMidY;
      st.moved = true;
      return;
    }
    if (e.pointerType === 'touch' && !touchOrbitEnabled) {
      if (touchTap && touchTap.id === e.pointerId) {
        if (Math.hypot(e.clientX - touchTap.x, e.clientY - touchTap.y) > 8) {
          touchTap.moved = true;
        }
      }
      return;
    }

    updatePointerNDC(e);
    if (!st.drag) return;
    const dx = e.clientX - st.lx, dy = e.clientY - st.ly;
    st.lx = e.clientX; st.ly = e.clientY;
    if (Math.hypot(e.clientX - st.dx0, e.clientY - st.dy0) > 5) {
      st.moved = true;
      canvas.classList.add('dragging');
    }
    if (st.moved) {
      if (tvTour.active) {
        // Allow gentle 3D orbit around the TV so the matrix3d-projected YouTube screen tilts in real 3D
        cam.yawT = Math.max(tvTour.baseYaw - 0.42, Math.min(tvTour.baseYaw + 0.42, cam.yawT - dx * 0.0055));
        cam.pitchT = Math.max(-0.14, Math.min(0.32, cam.pitchT + dy * 0.0045));
      } else if (panMode) {
        applyCameraPan(dx, dy);
      } else {
        cam.yawT -= dx * 0.0075;
        cam.pitchT = Math.max(0.18, Math.min(1.26, cam.pitchT + dy * 0.0055));
      }
    }
  });

  function handlePointerRelease(e) {
    if (e.pointerType === 'touch' && !touchOrbitEnabled) {
      activePointers.delete(e.pointerId);
      if (activePointers.size === 1) {
        // End 2-finger pan/zoom cleanly without letting remaining 1 finger rotate
        st.drag = false;
        st.moved = true;
        touchTap = null;
        canvas.classList.remove('dragging');
        return;
      }
      if (st.drag) {
        st.drag = false;
        panMode = false;
        canvas.classList.remove('dragging');
      }
      if (touchTap && touchTap.id === e.pointerId) {
        const wasTap = (e.type === 'pointerup' && !touchTap.moved);
        touchTap = null;
        if (wasTap) {
          updatePointerNDC(e);
          handleCanvasTap(e);
        }
      }
      return;
    }
    activePointers.delete(e.pointerId);
    if (activePointers.size === 1) {
      // Remaining 1 finger after lifting 1 of 2 fingers: continue smoothly without triggering click
      const rem = Array.from(activePointers.values())[0];
      st.lx = rem.x; st.ly = rem.y;
      st.moved = true;
      return;
    }
    if (!st.drag) return;
    st.drag = false;
    panMode = false;
    canvas.classList.remove('dragging');
    if (!st.moved && e.type === 'pointerup') {
      handleCanvasTap(e);
    }
  }

  canvas.addEventListener('pointerup', handlePointerRelease);
  canvas.addEventListener('pointercancel', handlePointerRelease);

  canvas.addEventListener('pointerleave', () => {
    if (activePointers.size === 0) {
      st.mx = 99; st.my = 99;
      st.drag = false;
      canvas.classList.remove('dragging');
    }
  });

  // Shift+Wheel zooms camera without hijacking normal page scroll
  canvas.addEventListener('wheel', (e) => {
    if (tvTour.active) return;
    if (e.shiftKey || e.ctrlKey) {
      e.preventDefault();
      cam.distT = Math.max(5.5, Math.min(15.5, cam.distT + e.deltaY * 0.0055));
    }
  }, { passive: false });

  section.querySelectorAll('.iot-rail__btn').forEach((b) => {
    b.addEventListener('click', () => goChapter(Number(b.dataset.ch)));
  });

  if ($('iotBtnAction')) $('iotBtnAction').addEventListener('click', fireStageAction);
  if ($('iotBtnNext')) $('iotBtnNext').addEventListener('click', () => goChapter((st.chapter + 1) % 2));
  if ($('iotBtnReset')) {
    $('iotBtnReset').addEventListener('click', () => {
      if (tvTour.active) exitTvTour();
      cam.yawT = initYaw(); cam.pitchT = initPitch(); cam.distT = initDist();
      cam.panXT = 0; cam.panZT = 0;
      st.teardownT = 0; st.selectedHome = null;
      goChapter(0);
      updateChapterUI(0);
    });
  }
  const storyCardEl = $('iotStoryCard');
  const storyToggleEl = $('iotStoryToggle');
  if (storyCardEl && storyToggleEl) {
    if (isMobileView()) {
      storyCardEl.classList.add('collapsed');
      storyToggleEl.textContent = '+';
      storyToggleEl.setAttribute('aria-expanded', 'false');
    }
    storyToggleEl.addEventListener('click', () => {
      const collapsed = storyCardEl.classList.toggle('collapsed');
      storyToggleEl.textContent = collapsed ? '+' : '−';
      storyToggleEl.setAttribute('aria-expanded', String(!collapsed));
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && tvTour.active) {
      e.preventDefault();
      exitTvTour();
      return;
    }
    if (tvTour.active && ENABLE_TV_MC_HOTBAR) {
      if (e.key === '1') {
        e.preventDefault();
        selectRemoteSlotOnly();
        return;
      }
      if (e.key === '2' || e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleTvMute();
        return;
      }
      if (e.key === '3') {
        e.preventDefault();
        cycleTvSpeed();
        return;
      }
    }
    if (!st.inView || tvTour.active) return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.code === 'Space') { e.preventDefault(); fireStageAction(); }
    else if (e.key === '1') goChapter(0);
    else if (e.key === '2') goChapter(1);
    else if (e.key.toLowerCase() === 'r' && $('iotBtnReset')) $('iotBtnReset').click();
  });

  function projectToScreen(vp, wx, wy, wz) {
    const cx = vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12];
    const cy = vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13];
    const cz = vp[2] * wx + vp[6] * wy + vp[10] * wz + vp[14];
    const cw = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];
    if (cw <= 0.001) return null;
    const ndcX = cx / cw, ndcY = cy / cw, ndcZ = cz / cw;
    if (ndcZ < -1 || ndcZ > 1) return null;
    return [(ndcX * 0.5 + 0.5) * stickyW, (-ndcY * 0.5 + 0.5) * stickyH, stickyW, stickyH];
  }

  const tipEl = $('iotHoverTip');
  const tipTitle = $('iotTipTitle');
  const tipDesc = $('iotTipDesc');

  function updateHoverTooltip(vp) {
    if (!tipEl || !tipTitle || !tipDesc) return;
    if (st.drag || tvTour.active) {
      tipEl.classList.remove('visible');
      return;
    }

    let target = null;
    if (st.chapter === 0 && st.hovHome) {
      const n = st.hovHome;
      target = {
        x: n.wx, y: n.wy + (n.isCeiling ? 0.25 : 0.42), z: n.wz,
        title: `${n.name}${n.link ? ' ↗' : ''}`,
        desc: n.desc
      };
    } else if (st.chapter === 1 && st.hovArmi) {
      const a = st.hovArmi;
      target = {
        x: a.wx, y: a.wy + 0.65, z: a.wz,
        title: a.name,
        desc: `수신 경보 ${a.rx}건 · 클릭: Cube.AI 감지 경보 전파`
      };
    }

    if (!target) {
      tipEl.classList.remove('visible');
      return;
    }

    const pt = projectToScreen(vp, target.x, target.y, target.z);
    if (!pt) {
      tipEl.classList.remove('visible');
      return;
    }

    if (tipTitle.textContent !== target.title) tipTitle.textContent = target.title;
    if (tipDesc.textContent !== target.desc) tipDesc.textContent = target.desc;

    const [sx, sy, vw, vh] = pt;
    const padX = Math.min(120, vw * 0.28);
    const cx = Math.max(padX, Math.min(vw - padX, sx));
    const flipBelow = sy < 118;
    const cy = Math.max(76, Math.min(vh - 90, sy));

    tipEl.style.transform = flipBelow
      ? `translate3d(${cx.toFixed(1)}px, ${(cy + 18).toFixed(1)}px, 0) translate(-50%, 0)`
      : `translate3d(${cx.toFixed(1)}px, ${(cy - 14).toFixed(1)}px, 0) translate(-50%, -100%)`;
    tipEl.classList.add('visible');
  }

  function updateTvScreenOverlay(vp) {
    if (!tvScreenEl) return;
    if (!tvTour.active && !tvTour.playing && tvTour.mix < 0.02) return;
    // When in 3D overview (ambient mode), hide TV screen if viewing from behind the TV, switched to Stage 1, or in teardown
    const frontFacing = cam.pos[0] < TV_FRONT_X - 0.08;
    const stageVisible = st.scroll < 0.35 && st.teardown < 0.15;
    if (!tvTour.active && tvTour.playing) {
      const shouldShow = frontFacing && stageVisible;
      tvScreenEl.classList.toggle('visible', shouldShow);
      tvScreenEl.setAttribute('aria-hidden', String(!shouldShow));
      if (!shouldShow) return;
    }
    // Exact 4 corners of the 3D obsidian TV face (TL, TR, BL, BR from living-room viewpoint)
    const tl = projectToScreen(vp, TV_FRONT_X, TV_Y + TV_HALF_H, TV_Z - TV_HALF_W);
    const tr = projectToScreen(vp, TV_FRONT_X, TV_Y + TV_HALF_H, TV_Z + TV_HALF_W);
    const bl = projectToScreen(vp, TV_FRONT_X, TV_Y - TV_HALF_H, TV_Z - TV_HALF_W);
    const br = projectToScreen(vp, TV_FRONT_X, TV_Y - TV_HALF_H, TV_Z + TV_HALF_W);
    if (!tl || !tr || !bl || !br) {
      if (!tvTour.active && tvTour.playing) tvScreenEl.classList.remove('visible');
      return;
    }
    const m3d = computeCssMatrix3d(
      TV_SCREEN_LOGICAL_W, TV_SCREEN_LOGICAL_H,
      tl[0], tl[1], tr[0], tr[1], bl[0], bl[1], br[0], br[1]
    );
    if (m3d) {
      tvScreenEl.style.transform = m3d;
    }
  }

  // --- Resize & Visibility Observer ---
  let lastMobileMode = isMobileView();
  function syncResponsiveMode() {
    const nowMobile = isMobileView();
    if (nowMobile === lastMobileMode) return;
    lastMobileMode = nowMobile;
    if (storyCardEl && storyToggleEl) {
      storyCardEl.classList.toggle('collapsed', nowMobile);
      storyToggleEl.textContent = nowMobile ? '+' : '−';
      storyToggleEl.setAttribute('aria-expanded', String(!nowMobile));
    }
    if (!tvTour.active) {
      cam.yawT = initYaw();
      cam.pitchT = initPitch();
      cam.distT = initDist();
    }
  }

  function resize() {
    syncResponsiveMode();
    const w = stickyEl.clientWidth;
    const h = stickyEl.clientHeight;
    if (w <= 0 || h <= 0) return;
    stickyW = w;
    stickyH = h;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const nextW = Math.max(2, Math.round(w * dpr));
    const nextH = Math.max(2, Math.round(h * dpr));
    if (sceneFBO && canvas.width === nextW && canvas.height === nextH) return;
    canvas.width = nextW;
    canvas.height = nextH;
    rebuildFBOs(canvas.width, canvas.height);
  }
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(resize).observe(stickyEl);
  }
  window.addEventListener('resize', resize);
  resize();

  let rafId = 0;
  let contextLost = false;
  let ctxBanner = null;
  let lastT = 0, frames = 0, fpsT = performance.now(), autoT = 0;

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (!ctxBanner) {
      ctxBanner = document.createElement('div');
      ctxBanner.style.cssText = 'position:absolute;inset:0;z-index:20;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:rgba(10,12,20,0.86);color:#f3f7ff;font-family:var(--font-sans);text-align:center;padding:24px;backdrop-filter:blur(8px);';
      ctxBanner.innerHTML = '<p style="margin:0;font-size:15px;font-weight:600;">3D 그래픽 컨텍스트가 중단되어 복구 대기 중입니다.</p><button type="button" style="padding:8px 16px;border-radius:999px;border:1px solid #00e5a0;background:rgba(0,229,160,0.16);color:#00e5a0;font-weight:700;cursor:pointer;">페이지 새로고침</button>';
      ctxBanner.querySelector('button').addEventListener('click', () => window.location.reload());
      stickyEl.appendChild(ctxBanner);
    }
  }, false);

  canvas.addEventListener('webglcontextrestored', () => {
    window.location.reload();
  }, false);

  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver((entries) => {
      st.inView = entries[0].isIntersecting;
      if (st.inView && !document.hidden && !contextLost && !rafId) {
        lastT = 0;
        rafId = requestAnimationFrame(tick);
      } else if (!st.inView && touchOrbitEnabled) {
        setTouchOrbit(false);
      }
    }, { rootMargin: '120px 0px' });
    io.observe(section);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    } else if (st.inView && !contextLost && !rafId) {
      lastT = 0;
      rafId = requestAnimationFrame(tick);
    }
  });

  const scrollBarEl = $('iotScrollBar');
  const insK = $('iotInsK'), insV = $('iotInsV'), insS = $('iotInsS'), insLink = $('iotInsLink');
  let lastScrollBarPct = '';
  let lastInsSig = '';

  // --- 8. Main 4-Pass Real-Time Loop ---
  function tick(now) {
    if (!st.inView || contextLost || document.hidden) {
      rafId = 0;
      return;
    }
    const dt = lastT ? Math.min((now - lastT) / 1000, 0.04) : 0.016;
    lastT = now;
    st.time += dt;

    const ck = 1 - Math.exp(-dt * 7.5);
    const camK = tvTour.active ? (1 - Math.exp(-dt * 5.2)) : ck;
    const targetLight = document.body.classList.contains('light-mode') ? 1 : 0;
    st.lightMix += (targetLight - st.lightMix) * ck;
    if (tvTour.active) {
      st.scrollT = 0;
      cam.distT = getTvTargetDist();
    }
    st.scroll += (st.scrollT - st.scroll) * ck;
    tvTour.mix += ((tvTour.active ? 1 : 0) - tvTour.mix) * camK;
    cam.yaw += (cam.yawT - cam.yaw) * camK;
    cam.pitch += (cam.pitchT - cam.pitch) * camK;
    cam.dist += (cam.distT - cam.dist) * camK;
    cam.panX += (cam.panXT - cam.panX) * camK;
    cam.panZ += (cam.panZT - cam.panZ) * camK;
    st.teardown += (st.teardownT - st.teardown) * (1 - Math.exp(-dt * 6.5));
    const isHoveringAny = Boolean(st.hovHome || st.hovArmi || (isMobileView() && (st.selectedHome || st.selectedArmi)));
    if (!st.drag && !isHoveringAny && !tvTour.active) cam.yawT += dt * 0.032;

    const nearest = Math.max(0, Math.min(1, Math.round(st.scroll)));
    if (nearest !== st.chapter) {
      st.chapter = nearest;
      updateChapterUI(nearest);
    }
    if (scrollBarEl) {
      const nextPct = `${(50 + st.scroll * 50).toFixed(2)}%`;
      if (nextPct !== lastScrollBarPct) {
        lastScrollBarPct = nextPct;
        scrollBarEl.style.width = nextPct;
      }
    }

    const baseFocusY = -st.scroll * 24.0 + 0.55 + ((st.chapter === 0 || st.chapter === 1) ? st.teardown * 0.35 : 0);
    const focusY = baseFocusY + (TV_Y - baseFocusY) * tvTour.mix;
    cam.pos[0] = cam.panX + Math.sin(cam.yaw) * Math.cos(cam.pitch) * cam.dist;
    cam.pos[1] = focusY + Math.sin(cam.pitch) * cam.dist;
    cam.pos[2] = cam.panZ + Math.cos(cam.yaw) * Math.cos(cam.pitch) * cam.dist;

    const asp = canvas.width / Math.max(1, canvas.height);
    const fovY = tvTour.mix > 0.001 ? (0.74 + (getTvTargetFov(asp) - 0.74) * tvTour.mix) : 0.74;
    const vp = mul4(persp(fovY, asp, 0.15, 95), lookAt(cam.pos, [cam.panX, focusY, cam.panZ]));
    const lightVP = mul4(ortho(-7.6, 7.6, -7.6, 7.6, 1.0, 28.0), lookAt([6.2, focusY + 10.2, 5.6], [0, focusY, 0]));
    cam.invVP = inv4(vp);
    updateRaycast();
    updateHoverTooltip(vp);
    updateTvScreenOverlay(vp);

    // Gentle live telemetry heartbeat
    autoT += dt;
    if (autoT > 1.7) {
      autoT = 0;
      if (st.chapter === 0 && homeNodes.length > 1) {
        const hub = homeNodes.find((n) => n.id === 'server') || homeNodes[0];
        const rnd = homeNodes[(Math.random() * homeNodes.length) | 0];
        if (rnd && rnd !== hub) {
          rnd.vel += 2.2; rnd.glow = Math.max(rnd.glow, 0.75);
          fireHomePacket(rnd, hub);
        }
      } else if (st.chapter === 1) {
        const src = 1 + ((Math.random() * 8) | 0);
        const relay = 9 + ((src - 1) >> 1);
        armiNodes[src].vel += 2.6; armiNodes[src].alert = 0.85;
        fireArmiAlert(src, relay, 1);
      }
    }

    // Update Bottom-Left Live Raycast Inspector (dirty-checked to avoid redundant per-frame DOM writes)
    if (insK && insV && insS && insLink) {
      let nextK = '', nextV = '', nextS = '', nextHref = '', nextLinkText = '', nextHidden = true;
      if (st.chapter === 0) {
        const activeNode = st.hovHome || st.selectedHome;
        if (activeNode) {
          nextK = st.hovHome ? 'SMART HOME NODE // RAYCAST' : 'SELECTED DEVICE // ONLINE';
          nextV = `${activeNode.name} [${activeNode.active ? 'ON' : 'STANDBY'}]`;
          nextS = activeNode.desc;
          const insSafeLink = safeUrl(activeNode.link);
          if (insSafeLink) {
            nextHref = insSafeLink;
            nextLinkText = '블로그 글 보기 ↗';
            nextHidden = false;
          }
        } else {
          nextK = 'STAGE 00 // SMART HOME FLOORPLAN';
          nextV = 'HOVER ANY IoT DEVICE · CLICK TO PING';
          nextS = '클릭: 허브로 3D 무선 패킷 전송 · SPACE: 3층 수직 분해 · 스크롤 ↓: PCB';
        }
      } else if (st.chapter === 1) {
        nextHref = 'projects/armi.html';
        nextLinkText = 'A.RM.I 상세 보기 ↗';
        nextHidden = false;
        if (st.hovArmi) {
          nextK = 'A.RM.I EDGE NODE // CUBE.AI';
          nextV = `${st.hovArmi.name} (RX ${st.hovArmi.rx})`;
          nextS = '클릭: AI 객체 감지 경보 링 발사 & 지휘 허브로 다중 홉 전파';
        } else {
          nextK = 'STAGE 01 // 2024 A.RM.I';
          nextV = 'HOVER SENSOR TURRETS · CLICK TO ALERT';
          nextS = 'STM32 + Cube.AI 분산형 저전력 경계 감시망 · SPACE: 전체 경보 스윕';
        }
      }
      const sig = `${nextK}\x01${nextV}\x01${nextS}\x01${nextHref}\x01${nextHidden}`;
      if (sig !== lastInsSig) {
        lastInsSig = sig;
        insK.textContent = nextK;
        insV.textContent = nextV;
        insS.textContent = nextS;
        if (!nextHidden) {
          insLink.href = nextHref;
          insLink.textContent = nextLinkText;
        }
        insLink.hidden = nextHidden;
      }
    }

    // --- Assemble ONLY the active 3D Stage (mathematically prevents lower/upper stage bleed) ---
    nInst = 0;
    nCyl = 0;
    nDome = 0;
    nCurtain = 0;
    nGlass = 0;
    const t = st.time;
    const damp = Math.exp(-dt * 7.8);

    if (st.chapter === 0 && A3D.renderHomeStage) {
      A3D.renderHomeStage({
        st, dt, t, damp, STAGE_Y, HOME_SCALE, ROOMS, VAC_PATH,
        vacState, cabinetDoor, homeNodes, homePackets, homeRings, tvTour,
        box, cyl, dome, curtain, addVerandaWindow, fireHomePacket, syncHaUI, playNote
      });
    } else if (st.chapter === 1 && A3D.renderArmiStage) {
      A3D.renderArmiStage({
        st, dt, t, damp, STAGE_Y, armiNodes, armiPackets, armiRings,
        box, fireArmiAlert, playNote
      });
    }

    // Upload all instances ONCE
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData.subarray(0, nInst * 16));

    // PASS 1: 1024x1024 Real-Time Shadow Map
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
    gl.viewport(0, 0, SHADOW_SZ, SHADOW_SZ);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT);
    gl.useProgram(shadowProg);
    gl.uniformMatrix4fv(uShadowLVP, false, lightVP);
    gl.drawElementsInstanced(gl.TRIANGLES, geo.idx.length, gl.UNSIGNED_SHORT, 0, nInst);
    if (nCyl > 0) {
      gl.bindVertexArray(cylVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, cylData.subarray(0, nCyl * 16));
      gl.drawElementsInstanced(gl.TRIANGLES, cylGeo.idx.length, gl.UNSIGNED_SHORT, 0, nCyl);
    }
    if (nDome > 0) {
      gl.bindVertexArray(domeVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, domeData.subarray(0, nDome * 16));
      gl.drawElementsInstanced(gl.TRIANGLES, domeGeo.idx.length, gl.UNSIGNED_SHORT, 0, nDome);
    }
    if (nCurtain > 0) {
      gl.bindVertexArray(curtainVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, curtainData.subarray(0, nCurtain * 16));
      gl.drawElementsInstanced(gl.TRIANGLES, curtainGeo.idx.length, gl.UNSIGNED_SHORT, 0, nCurtain);
    }
    if (nCyl > 0 || nDome > 0 || nCurtain > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData.subarray(0, nInst * 16));
    }
    gl.cullFace(gl.BACK);

    // PASS 2: Main PBR Scene -> Scene FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFBO);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(null);
    gl.useProgram(bgProg);
    gl.uniform1f(uBgScroll, st.scroll);
    gl.uniform1f(uBgLight, st.lightMix);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Pack active Stage 00 room lights into GPU uniform arrays (zero allocation)
    let activeLightCount = 0;
    if (Math.abs(st.scroll - 0) < 1.15) {
      const stageFade = Math.max(0, 1 - Math.abs(st.scroll));
      for (let i = 0; i < homeNodes.length && activeLightCount < MAX_LIGHTS; i++) {
        const n = homeNodes[i];
        if (!n.isCeiling) continue;
        const o = activeLightCount * 4;
        const isWide = n.type === 'strip' || n.type === 'strip_z';
        const isMainRoomCeiling = n.id === 'light' || n.id === 'light_small';
        lightPosBuf[o] = n.id === 'tv_led' ? (0.92 * HOME_SCALE) : n.wx;
        lightPosBuf[o + 1] = n.id === 'tv_led' ? (n.wy + 0.04) : (n.wy - 0.12);
        lightPosBuf[o + 2] = n.wz;
        lightPosBuf[o + 3] = isMainRoomCeiling ? 4.2 : (isWide ? 2.85 : 3.45);
        lightColBuf[o] = n.liveCol[0];
        lightColBuf[o + 1] = n.liveCol[1];
        lightColBuf[o + 2] = n.liveCol[2];
        lightColBuf[o + 3] = n.lightLevel * stageFade * (isMainRoomCeiling ? 2.65 : (isWide ? 1.05 : 1.55));
        // Analytical line-light half-extent vector (xyz) + rainbow phase flag (w >= 0 for NeoPixel rainbow)
        if (n.type === 'strip_z') {
          lightExtBuf[o] = 0; lightExtBuf[o + 1] = 0; lightExtBuf[o + 2] = n.width * 0.46;
          lightExtBuf[o + 3] = n.moodColor ? -1.0 : ((n.idx * 0.19) % 1);
        } else if (n.type === 'strip') {
          lightExtBuf[o] = n.width * 0.46; lightExtBuf[o + 1] = 0; lightExtBuf[o + 2] = 0;
          lightExtBuf[o + 3] = -1.0;
        } else {
          lightExtBuf[o] = 0; lightExtBuf[o + 1] = 0; lightExtBuf[o + 2] = 0;
          lightExtBuf[o + 3] = -1.0;
        }
        activeLightCount++;
      }
    }

    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(instProg);
    gl.uniformMatrix4fv(uVP, false, vp);
    gl.uniformMatrix4fv(uLVP, false, lightVP);
    gl.uniform3fv(uCam, cam.pos);
    gl.uniform1f(uInstLight, st.lightMix);
    // 7.5s NeoPixel cycle: ~4.5s calm solid color -> brief ~2.8s smooth rainbow -> back to solid
    const neoCyc = st.time % 7.5;
    const smooth01 = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
    const neoRainbowMix = smooth01(4.2, 5.0, neoCyc) * (1 - smooth01(6.7, 7.5, neoCyc));

    gl.uniform1f(uFocusY, focusY);
    gl.uniform1f(uAlpha, 1.0);
    gl.uniform1f(uInstTime, st.time);
    gl.uniform1f(uNeoRainbow, neoRainbowMix);
    gl.uniform1i(uNumLights, activeLightCount);
    if (activeLightCount > 0) {
      gl.uniform4fv(uLightPos, lightPosBuf);
      gl.uniform4fv(uLightCol, lightColBuf);
      gl.uniform4fv(uLightExt, lightExtBuf);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.uniform1i(uShadowMap, 0);
    gl.uniform1f(uShadowInvSize, 1.0 / SHADOW_SZ);
    gl.bindVertexArray(vao);
    gl.drawElementsInstanced(gl.TRIANGLES, geo.idx.length, gl.UNSIGNED_SHORT, 0, nInst);

    // Cylinder & Dome Sub-Passes (Roborock vacuum, Google Nest Mini pebble dome, Rotary knob)
    if (nCyl > 0) {
      gl.bindVertexArray(cylVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, cylData.subarray(0, nCyl * 16));
      gl.drawElementsInstanced(gl.TRIANGLES, cylGeo.idx.length, gl.UNSIGNED_SHORT, 0, nCyl);
    }
    if (nDome > 0) {
      gl.bindVertexArray(domeVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, domeData.subarray(0, nDome * 16));
      gl.drawElementsInstanced(gl.TRIANGLES, domeGeo.idx.length, gl.UNSIGNED_SHORT, 0, nDome);
    }
    if (nCurtain > 0) {
      gl.bindVertexArray(curtainVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, curtainData.subarray(0, nCurtain * 16));
      gl.drawElementsInstanced(gl.TRIANGLES, curtainGeo.idx.length, gl.UNSIGNED_SHORT, 0, nCurtain);
    }

    // Translucent Glass Sub-Pass (veranda doors & windows — real alpha blend, bloom mask untouched)
    if (nGlass > 0) {
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, glassData.subarray(0, nGlass * 16));
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.uniform1f(uAlpha, 0.22);
      gl.drawElementsInstanced(gl.TRIANGLES, geo.idx.length, gl.UNSIGNED_SHORT, 0, nGlass);
      gl.enable(gl.CULL_FACE);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);

    // PASS 3: Half-Res Selective Emissive Bloom
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(blurProg);
    gl.uniform1i(uBlurTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFBO[0]);
    gl.viewport(0, 0, bw, bh);
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.uniform2f(uBlurDir, 1 / bw, 0);
    gl.uniform1i(uBlurExtract, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFBO[1]);
    gl.bindTexture(gl.TEXTURE_2D, bloomTex[0]);
    gl.uniform2f(uBlurDir, 0, 1 / bh);
    gl.uniform1i(uBlurExtract, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // PASS 4: Composite -> Screen (Bloom + Chromatic Aberration + ACES + Film Grain)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(compProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.uniform1i(uCompScene, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloomTex[1]);
    gl.uniform1i(uCompBloom, 1);
    gl.uniform2f(uCompInvRes, 1.0 / Math.max(1, canvas.width), 1.0 / Math.max(1, canvas.height));
    gl.uniform1f(uCompTime, st.time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    frames++;
    if (now - fpsT > 500) {
      const fpsEl = $('iotStFps');
      if (fpsEl) fpsEl.textContent = String(Math.round(frames * 1000 / (now - fpsT)));
      frames = 0;
      fpsT = now;
    }
    rafId = requestAnimationFrame(tick);
  }

  rafId = requestAnimationFrame(tick);
})();
