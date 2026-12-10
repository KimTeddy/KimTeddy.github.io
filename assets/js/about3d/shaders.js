// about3d/shaders.js — 4-Pass WebGL2 GLSL ES 3.00 Shaders (Shadow Map, Procedural PBR/AO, Bloom, FXAA+ACES)
(function (A3D) {
  'use strict';

  const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.9999, 1.0);
}`;

  const BG_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform float uScroll;
uniform float uLightMode;
out vec4 outColor;
void main(){
  // Dark mode: matches TeddyElectronics #0a0a0f -> #12121a -> #181a28 with subtle mint/blue studio glow
  vec3 d0 = vec3(0.065, 0.075, 0.115);
  vec3 d1 = vec3(0.055, 0.082, 0.118);
  vec3 d2 = vec3(0.060, 0.072, 0.125);
  vec3 dMid = mix(d0, d1, smoothstep(0.0, 1.0, uScroll));
  dMid = mix(dMid, d2, smoothstep(1.0, 2.0, uScroll));
  vec3 dBot = vec3(0.032, 0.034, 0.052);
  vec3 dTop = dMid * 1.45;
  vec3 dCol = mix(dBot, dMid, smoothstep(0.0, 0.52, vUv.y));
  dCol = mix(dCol, dTop, smoothstep(0.45, 1.0, vUv.y));
  // Subtle mint/blue studio radial key glow in dark mode
  float keyGlow = exp(-dot(vUv - vec2(0.5, 0.50), vUv - vec2(0.5, 0.50)) * 4.2);
  dCol += vec3(0.0, 0.085, 0.065) * keyGlow + vec3(0.02, 0.04, 0.09) * keyGlow * 0.6;

  // Light mode: matches body.light-mode #f5f5fa crisp studio
  vec3 l0 = vec3(0.84, 0.87, 0.91);
  vec3 l1 = vec3(0.81, 0.87, 0.91);
  vec3 l2 = vec3(0.82, 0.86, 0.92);
  vec3 lMid = mix(l0, l1, smoothstep(0.0, 1.0, uScroll));
  lMid = mix(lMid, l2, smoothstep(1.0, 2.0, uScroll));
  vec3 lCol = mix(lMid * 0.88, min(vec3(0.97), lMid * 1.1), smoothstep(0.0, 1.0, vUv.y));

  vec3 col = mix(dCol, lCol, uLightMode);
  float r = length((vUv - vec2(0.5, 0.46)) * vec2(1.22, 1.0));
  col *= 1.04 - 0.16 * r * r;
  outColor = vec4(col, 0.0);
}`;

  const SHADOW_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=2) in vec4 iRow0;
layout(location=3) in vec4 iRow1;
layout(location=4) in vec4 iRow2;
uniform mat4 uLightVP;
void main(){
  vec4 p = vec4(aPos, 1.0);
  gl_Position = uLightVP * vec4(dot(iRow0, p), dot(iRow1, p), dot(iRow2, p), 1.0);
}`;

  const SHADOW_FS = `#version 300 es
precision highp float;
void main(){}`;

  const INST_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec4 iRow0;
layout(location=3) in vec4 iRow1;
layout(location=4) in vec4 iRow2;
layout(location=5) in vec4 iColor;
uniform mat4 uVP;
uniform mat4 uLightVP;
out vec3 vWP;
out vec3 vN;
out vec3 vLocal;
flat out vec4 vCol;
out vec4 vLightPos;
void main(){
  vec4 p = vec4(aPos, 1.0);
  vec3 wp = vec3(dot(iRow0, p), dot(iRow1, p), dot(iRow2, p));
  // Exact inverse-transpose normal transform for R*S matrices (prevents skewed normals on thin slabs/floors)
  vec3 c0 = vec3(iRow0.x, iRow1.x, iRow2.x);
  vec3 c1 = vec3(iRow0.y, iRow1.y, iRow2.y);
  vec3 c2 = vec3(iRow0.z, iRow1.z, iRow2.z);
  vec3 wn = normalize(
    (c0 / max(dot(c0, c0), 1e-6)) * aNorm.x +
    (c1 / max(dot(c1, c1), 1e-6)) * aNorm.y +
    (c2 / max(dot(c2, c2), 1e-6)) * aNorm.z
  );
  vWP = wp;
  vN = wn;
  vLocal = aPos;
  vCol = iColor;
  vLightPos = uLightVP * vec4(wp, 1.0);
  gl_Position = uVP * vec4(wp, 1.0);
}`;

  const INST_FS = `#version 300 es
precision highp float;
in vec3 vWP;
in vec3 vN;
in vec3 vLocal;
flat in vec4 vCol;
in vec4 vLightPos;
uniform vec3 uCam;
uniform sampler2D uShadowMap;
uniform float uShadowInvSize;
uniform float uLightMode;
uniform float uFocusY;
uniform float uAlpha;
uniform float uTime;
uniform float uNeoRainbow;
uniform int uNumLights;
uniform vec4 uLightPos[10];
uniform vec4 uLightCol[10];
uniform vec4 uLightExt[10];
out vec4 outColor;

float hash21(vec2 p){
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

vec3 studioHDRI(vec3 R, float rough){
  float y = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 darkEnv = mix(vec3(0.06, 0.08, 0.13), vec3(0.28, 0.34, 0.44), pow(y, 1.25));
  vec3 lightEnv = mix(vec3(0.32, 0.38, 0.46), vec3(0.84, 0.90, 0.96), pow(y, 1.15));
  vec3 env = mix(darkEnv, lightEnv, uLightMode);
  // Smooth continuous directional sheen (no hard circular spot orbs)
  float band = pow(max(dot(R, normalize(vec3(0.35, 0.85, 0.40))), 0.0), mix(10.0, 3.0, rough));
  float horizon = exp(-abs(R.y) * 4.5);
  vec3 rimCol = mix(vec3(0.06, 0.42, 0.34), vec3(0.45, 0.65, 0.85), uLightMode);
  env += band * vec3(0.36, 0.40, 0.46) * (1.0 - rough * 0.55) + horizon * rimCol * 0.24;
  return env;
}

const vec2 POISSON16[16] = vec2[](
  vec2(-0.94201624, -0.39906216), vec2( 0.94558609, -0.76890725),
  vec2(-0.09418410, -0.92938870), vec2( 0.34495938,  0.29387760),
  vec2(-0.91588581,  0.45771432), vec2(-0.81544232, -0.87912464),
  vec2(-0.38277543,  0.27676845), vec2( 0.97484398,  0.75648379),
  vec2( 0.44323325, -0.97511554), vec2( 0.53742981, -0.47373420),
  vec2(-0.26496911, -0.41893023), vec2( 0.79197514,  0.19090188),
  vec2(-0.24188840,  0.99706507), vec2(-0.81409955,  0.91437590),
  vec2( 0.19984126,  0.78641367), vec2( 0.14383161, -0.14100790)
);

float calcShadow(vec4 lp, vec3 N, vec3 L){
  vec3 proj = lp.xyz / lp.w * 0.5 + 0.5;
  if(proj.z > 0.998 || proj.x < 0.01 || proj.x > 0.99 || proj.y < 0.01 || proj.y > 0.99) return 1.0;
  float bias = max(0.0024 * (1.0 - dot(N, L)), 0.0006);
  float ang = hash21(gl_FragCoord.xy) * 6.2831853;
  float ca = cos(ang), sa = sin(ang);
  mat2 rot = mat2(ca, -sa, sa, ca);
  float rad = uShadowInvSize * 1.65;
  float sh = 0.0;
  for(int i = 0; i < 16; i++){
    vec2 off = (rot * POISSON16[i]) * rad;
    float d = texture(uShadowMap, proj.xy + off).r;
    sh += (proj.z - bias > d) ? 0.0 : 1.0;
  }
  return sh / 16.0;
}

float calcArchAO(vec3 wp, vec3 N, bool isWall, bool isFloor){
  if(uNumLights <= 0 || abs(wp.y) > 1.8) return 1.0;
  float ao = 1.0;
  if(isWall && abs(N.y) < 0.5){
    // Soft floor-to-wall contact AO
    ao *= mix(0.76, 1.0, smoothstep(0.0, 0.24, wp.y));
  } else if(isFloor && N.y > 0.7){
    // Soft perimeter & interior partition wall contact AO on floor
    float d = min(3.36 - abs(wp.x), 3.36 - abs(wp.z));
    if(wp.z > 0.35) d = min(d, abs(wp.x - 0.462));
    if(wp.z < -0.78) d = min(d, abs(wp.x - 0.84));
    if(wp.x > 0.78) d = min(d, abs(wp.z + 0.84));
    if(wp.x > 0.40) d = min(d, abs(wp.z - 0.42));
    ao *= mix(0.68, 1.0, smoothstep(0.0, 0.32, max(0.0, d)));
  } else if(!isWall && !isFloor && wp.y > -0.02 && wp.y < 0.16){
    // Grounded furniture contact shadow
    ao *= mix(0.82, 1.0, smoothstep(0.0, 0.14, wp.y));
  }
  return ao;
}

void main(){
  float matType = floor(vCol.a + 0.001);
  float em = max(0.0, vCol.a - matType) * 1.65;
  vec3 N = normalize(vN);
  vec3 V = normalize(uCam - vWP);
  vec3 L1 = normalize(vec3(0.52, 0.88, 0.46));
  vec3 L2 = normalize(vec3(-0.68, 0.40, -0.52));
  float shadow = calcShadow(vLightPos, N, L1);

  // MatType 4: Pure Smooth Painted White (zero weave/grain pattern, bright crisp finish for ceiling fixture tops)
  if(matType > 3.5 && matType < 4.5){
    vec3 hemiW = mix(vec3(0.58, 0.62, 0.68), vec3(0.98, 0.99, 1.0), N.y * 0.5 + 0.5);
    float ndl1W = max(dot(N, L1), 0.0);
    float shW = mix(0.65, 1.0, shadow);
    vec3 col = vCol.rgb * (hemiW * 0.72 + vec3(1.0) * ndl1W * 0.45 * shW);
    float dist = length(uCam - vWP);
    float dFog = clamp(1.0 - exp(-max(0.0, dist - 17.0) * 0.035), 0.0, 0.82);
    float vFog = smoothstep(4.2, 11.5, abs(vWP.y - uFocusY));
    vec3 distFog = mix(vec3(0.045, 0.050, 0.080), vec3(0.84, 0.87, 0.91), uLightMode);
    col = mix(col, distFog, max(dFog, vFog));
    outColor = vec4(col, 0.0);
    return;
  }

  // MatType 3: Single-Bar Diffused NeoPixel Case (smoothly cycles between solid color and brief flowing rainbow)
  if(matType > 2.5 && matType < 3.5){
    float h = fract(vLocal.z * 0.95 + uTime * 0.28);
    vec3 k = abs(fract(vec3(h) + vec3(1.0, 2.0/3.0, 1.0/3.0)) * 6.0 - 3.0);
    vec3 rainbow = mix(clamp(k - 1.0, 0.0, 1.0), vec3(1.0), 0.16);
    vec3 solidCol = vCol.rgb;
    float lumScale = max(max(solidCol.r, solidCol.g), solidCol.b);
    vec3 diffCol = mix(solidCol, rainbow * max(lumScale, 0.22), uNeoRainbow);
    float edgeSoft = 1.0 - smoothstep(0.36, 0.50, abs(vLocal.y)) * 0.18;
    vec3 col = diffCol * (0.45 + em * 1.45) * edgeSoft;
    float vFog = smoothstep(4.2, 11.5, abs(vWP.y - uFocusY));
    vec3 distFog = mix(vec3(0.045, 0.050, 0.080), vec3(0.84, 0.87, 0.91), uLightMode);
    col = mix(col, distFog, vFog);
    outColor = vec4(col, clamp(em * 0.95 * (1.0 - vFog), 0.0, 1.0));
    return;
  }

  // MatType 2: Architectural Shadow-Catcher Studio Floor (Theme-Aware)
  if(matType > 1.5 && matType < 2.5){
    float r = length(vWP.xz);
    float fade = smoothstep(10.5, 2.8, r);
    vec2 g = abs(fract(vWP.xz * 0.85 - 0.5) - 0.5) / fwidth(vWP.xz * 0.85);
    float line = 1.0 - min(min(g.x, g.y), 1.0);

    vec3 dBase = mix(vec3(0.055, 0.062, 0.095), vec3(0.0, 0.52, 0.38), line * 0.22 * fade);
    vec3 lBase = mix(vec3(0.80, 0.84, 0.89), vec3(0.66, 0.73, 0.81), line * 0.20 * fade);
    vec3 floorBase = mix(dBase, lBase, uLightMode);

    vec3 col = floorBase * mix(0.48, 1.0, mix(1.0, shadow, fade * 0.92));
    // Real-time room light spill onto studio floor
    for(int i = 0; i < 10; i++){
      if(i >= uNumLights) break;
      float inten = uLightCol[i].a;
      if(inten <= 0.004) continue;
      vec3 dL = uLightPos[i].xyz - vWP;
      float distL = length(dL);
      float rng = uLightPos[i].w;
      if(distL < rng){
        float att = pow(1.0 - distL / rng, 2.0) / (1.0 + distL * distL * 0.32);
        col += uLightCol[i].rgb * inten * att * mix(0.75, 0.25, uLightMode);
      }
    }
    float fog = 1.0 - exp(-max(0.0, r - 4.0) * 0.15);
    float vFog = smoothstep(4.2, 11.5, abs(vWP.y - uFocusY));
    vec3 fogCol = mix(vec3(0.042, 0.046, 0.072), vec3(0.84, 0.87, 0.91), uLightMode);
    col = mix(col, fogCol, clamp(max(fog, vFog), 0.0, 1.0));
    outColor = vec4(col, 0.0);
    return;
  }

  // Translucent Architectural Veranda / Window Glass Pass
  if(uAlpha < 0.99){
    vec3 R = reflect(-V, N);
    float ndv = max(abs(dot(N, V)), 0.0);
    float fres = 0.12 + 0.78 * pow(1.0 - ndv, 3.0);
    vec3 env = studioHDRI(R, 0.22);
    vec3 eDist = abs(vLocal);
    float edge = smoothstep(0.46, 0.498, max(max(eDist.x, eDist.y), eDist.z));
    vec3 tint = mix(vec3(0.24, 0.54, 0.80), vec3(0.68, 0.85, 0.96), uLightMode);
    vec3 gCol = tint * 0.42 + env * fres * 0.65 + tint * edge * 0.38;
    float vFog = smoothstep(4.2, 11.5, abs(vWP.y - uFocusY));
    outColor = vec4(gCol, clamp((uAlpha + fres * 0.18 + edge * 0.16) * (1.0 - vFog), 0.0, 0.58));
    return;
  }

  vec3 base = vCol.rgb;
  bool isVinylFloor = matType > 8.5;
  bool isTileFloor = !isVinylFloor && matType > 7.5;
  bool isWoodFloor = !isVinylFloor && !isTileFloor && matType > 6.5;
  bool isWall = !isVinylFloor && !isTileFloor && !isWoodFloor && matType > 5.5;
  bool isWood = !isVinylFloor && !isTileFloor && !isWoodFloor && !isWall && matType > 4.5;
  bool isMetal = !isVinylFloor && !isTileFloor && !isWoodFloor && !isWall && !isWood && matType > 0.5;
  bool isFloorMat = isVinylFloor || isTileFloor || isWoodFloor;
  if(isWall || isFloorMat){
    // Snap beveled box normal to crisp flat architectural normal (eliminates seams at lintels, floor joints & corners)
    vec3 aN = abs(N);
    if(aN.x >= aN.y && aN.x >= aN.z) N = vec3(sign(N.x), 0.0, 0.0);
    else if(aN.y >= aN.x && aN.y >= aN.z) N = vec3(0.0, sign(N.y), 0.0);
    else N = vec3(0.0, 0.0, sign(N.z));
  }
  float metallic = isMetal ? 0.82 : ((isWall || isFloorMat) ? 0.0 : (isWood ? 0.05 : 0.12));
  float rough = isMetal ? 0.24 : (isWall ? 0.80 : (isVinylFloor ? 0.46 : (isTileFloor ? 0.36 : (isWoodFloor ? 0.42 : (isWood ? 0.44 : 0.50)))));
  if(isVinylFloor){
    // Warm Korean vinyl/linoleum flooring (장판: smooth seamless matte-satin surface with ultra-subtle grain)
    float sheetWave = sin(vWP.x * 4.5 + vWP.z * 2.2) * 0.5 + 0.5;
    float micro = hash21(floor(vWP.xz * 130.0));
    base *= mix(0.965, 1.025, sheetWave) * (0.98 + micro * 0.035);
    rough = mix(0.42, 0.52, micro * 0.6 + sheetWave * 0.4);
  } else if(isWoodFloor){
    // Regular running-bond (half-staggered) architectural oak wood plank floor (planks along X)
    float plankRow = floor(vWP.z * 5.2);
    float rowOff = mod(plankRow, 2.0) * 0.5;
    float plankCol = floor(vWP.x * 1.15 + rowOff);
    float plankId = hash21(vec2(plankRow * 1.3, plankCol * 2.1));
    vec2 fPlank = vec2(fract(vWP.z * 5.2), fract(vWP.x * 1.15 + rowOff));
    float seamZ = smoothstep(0.0, 0.042, fPlank.x) * smoothstep(0.0, 0.042, 1.0 - fPlank.x);
    float seamX = smoothstep(0.0, 0.015, fPlank.y) * smoothstep(0.0, 0.015, 1.0 - fPlank.y);
    float seam = seamX * seamZ;
    float grain = sin(vWP.x * 14.0 + sin(vWP.z * 26.0) * 0.85) * 0.5 + 0.5;
    float tone = mix(0.95, 1.05, plankId) * mix(0.96, 1.04, grain);
    base *= tone * mix(0.70, 1.0, seam);
    rough = mix(0.36, 0.48, plankId * 0.5 + (1.0 - grain) * 0.5);
  } else if(isTileFloor){
    // Matte architectural porcelain tile floor (clean square grid + subtle mineral speckle)
    vec2 tUv = vWP.xz * 2.35;
    vec2 tId = floor(tUv);
    vec2 fT = fract(tUv);
    float grout = smoothstep(0.0, 0.032, fT.x) * smoothstep(0.0, 0.032, 1.0 - fT.x)
                * smoothstep(0.0, 0.032, fT.y) * smoothstep(0.0, 0.032, 1.0 - fT.y);
    float tileVar = hash21(tId);
    float speckle = hash21(floor(vWP.xz * 95.0));
    base *= mix(0.94, 1.05, tileVar) * (0.97 + speckle * 0.05);
    base = mix(base * 0.68, base, grout);
    rough = mix(0.68, mix(0.30, 0.44, tileVar), grout);
  } else if(isWall){
    // Subtle micro-plaster matte wall + architectural baseboard trim along floor line
    float plaster = hash21(floor(vec2((vWP.x + vWP.z) * 120.0, vWP.y * 120.0)));
    base *= (0.985 + plaster * 0.025);
    if(uNumLights > 0 && abs(N.y) < 0.5 && vWP.y > -0.02 && vWP.y < 0.072){
      float trim = 1.0 - smoothstep(0.056, 0.072, vWP.y);
      base *= mix(1.0, 0.80, trim);
      rough = mix(rough, 0.52, trim);
    }
  } else if(isWood){
    // Procedural organic wood grain (flowing growth rings + fine fiber streaks)
    float wWarp = sin(vWP.x * 7.5 + vWP.z * 5.2) * 0.45 + sin(vWP.z * 16.0 - vWP.x * 9.0) * 0.15;
    float rings = sin(vWP.x * 26.0 + vWP.z * 14.0 + wWarp * 5.0) * 0.5 + 0.5;
    float fiber = hash21(floor(vec2(vWP.x * 95.0, vWP.z * 16.0 + vWP.y * 40.0)));
    float grain = mix(rings, fiber, 0.24);
    base *= mix(0.74, 1.15, grain);
    rough = mix(0.34, 0.58, grain);
  } else if(isMetal){
    // Procedural brushed metal grain
    float grain = hash21(floor(vec2(vWP.x * 140.0, vWP.z * 18.0 + vWP.y * 60.0)));
    rough = clamp(rough + (grain - 0.5) * 0.14, 0.12, 0.50);
    base *= (0.95 + grain * 0.09);
  } else {
    // Procedural architectural / PCB weave micro-texture
    float weave = sin(vWP.x * 90.0) * sin(vWP.z * 90.0) * 0.5 + 0.5;
    rough = clamp(rough + (weave - 0.5) * 0.12, 0.35, 0.72);
    base *= (0.96 + weave * 0.07);
  }

  vec3 eDist = abs(vLocal);
  float edge = (isWall || isFloorMat) ? 0.0 : smoothstep(0.42, 0.495, max(max(eDist.x, eDist.y), eDist.z));
  float archAO = calcArchAO(vWP, N, isWall, isFloorMat);
  vec3 R = reflect(-V, N);
  vec3 H = normalize(L1 + V);
  float ndl1 = max(dot(N, L1), 0.0);
  float ndl2 = max(dot(N, L2), 0.0);
  float ndv = max(dot(N, V), 0.0);
  vec3 F0 = mix(vec3(0.04), base, metallic);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - ndv, 4.2);
  float spec = pow(max(dot(N, H), 0.0), mix(140.0, 18.0, rough)) * (1.6 - rough);
  vec3 env = studioHDRI(R, rough);
  vec3 hemi = mix(vec3(0.34, 0.40, 0.48), vec3(0.93, 0.97, 1.0), N.y * 0.5 + 0.5);
  float shF = mix(0.38, 1.0, shadow);

  // In dark mode on Stage 00, keep base studio lighting restrained so rooms, furniture & shadows stay distinct
  float baseKey = (uNumLights > 0) ? mix(0.42, 0.88, uLightMode) : 1.0;
  vec3 col = base * (1.0 - metallic) * (hemi * 0.46 * archAO + vec3(1.02, 0.99, 0.95) * ndl1 * 0.78 * shF * mix(0.75, 1.0, archAO) + vec3(0.62, 0.82, 1.0) * ndl2 * 0.20 * archAO) * baseKey;
  col += env * F * (metallic * 0.75 + 0.18) * (0.70 + 0.30 * shadow) * archAO * mix(0.55, 1.0, baseKey);
  col += vec3(1.0, 0.99, 0.97) * spec * F * shF * 0.42 * baseKey + edge * F * 0.18 * (0.5 + 0.5 * shadow);

  // Real-Time Dynamic 3D Room Point & Analytical Line Lights
  vec3 roomLightSum = vec3(0.0);
  vec3 roomSpecSum = vec3(0.0);
  for(int i = 0; i < 10; i++){
    if(i >= uNumLights) break;
    float inten = uLightCol[i].a;
    if(inten <= 0.004) continue;
    vec3 lPos = uLightPos[i].xyz;
    vec3 lCol = uLightCol[i].rgb;
    vec3 ext = uLightExt[i].xyz;
    float extLen2 = dot(ext, ext);
    if(extLen2 > 1e-4){
      float s = clamp(dot(vWP - lPos, ext) / extLen2, -1.0, 1.0);
      lPos += ext * s;
      if(uLightExt[i].w >= 0.0 && uNeoRainbow > 0.005){
        float h = fract(s * 0.475 + uTime * 0.28);
        vec3 k = abs(fract(vec3(h) + vec3(1.0, 2.0/3.0, 1.0/3.0)) * 6.0 - 3.0);
        vec3 rbCol = mix(clamp(k - 1.0, 0.0, 1.0), vec3(1.0), 0.16);
        lCol = mix(lCol, rbCol, uNeoRainbow);
      }
    }
    vec3 toL = lPos - vWP;
    float dL = length(toL);
    float rng = uLightPos[i].w;
    if(dL < rng){
      // Architectural interior wall occlusion: prevent lights from bleeding through room walls
      if(vWP.z > 0.40 && lPos.z > 0.40 && ((lPos.x < 0.462 && vWP.x > 0.462) || (lPos.x > 0.462 && vWP.x < 0.462))) continue;
      if(vWP.z < -0.82 && lPos.z < -0.82 && ((lPos.x < 0.84 && vWP.x > 0.84) || (lPos.x > 0.84 && vWP.x < 0.84))) continue;
      if(vWP.x > 0.84 && lPos.x > 0.84 && ((lPos.z < -0.84 && vWP.z > -0.84) || (lPos.z > -0.84 && vWP.z < -0.84))) continue;
      if(vWP.x > 0.462 && lPos.x > 0.462 && ((lPos.z < 0.42 && vWP.z > 0.42) || (lPos.z > 0.42 && vWP.z < 0.42))) continue;

      vec3 Ldir = toL / max(dL, 0.001);
      float att = pow(1.0 - dL / rng, 1.65) / (1.0 + dL * dL * 0.28);
      float ndl = max(dot(N, Ldir), 0.0);
      if(ndl <= 0.001) continue;
      vec3 HL = normalize(Ldir + V);
      float pSpec = pow(max(dot(N, HL), 0.0), mix(56.0, 14.0, rough)) * (0.9 - rough * 0.4);
      vec3 lRad = lCol * inten * att * mix(1.65, 0.72, uLightMode);
      roomLightSum += lRad * ndl;
      roomSpecSum += lRad * pSpec;
    }
  }
  // Softly compress accumulated multi-light energy so overlapping rooms never blow out to white
  roomLightSum = roomLightSum / (1.0 + roomLightSum * 0.38);
  col += (base * (1.0 - metallic) + vec3(0.045) * (1.0 - uLightMode)) * roomLightSum + roomSpecSum * F * 0.32;

  col += base * em * 1.25 + vec3(0.15, 0.82, 1.0) * em * 0.16;

  float dist = length(uCam - vWP);
  float dFog = clamp(1.0 - exp(-max(0.0, dist - 17.0) * 0.035), 0.0, 0.82);
  float vFog = smoothstep(4.2, 11.5, abs(vWP.y - uFocusY));
  vec3 distFog = mix(vec3(0.045, 0.050, 0.080), vec3(0.84, 0.87, 0.91), uLightMode);
  col = mix(col, distFog, max(dFog, vFog));
  outColor = vec4(col, clamp(em * 0.95 * (1.0 - vFog), 0.0, 1.0));
}`;

  const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
uniform int uExtract;
out vec4 outColor;
void main(){
  const float w[5] = float[](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
  vec4 s0 = texture(uTex, vUv);
  vec3 sum = (uExtract == 1 ? (s0.rgb * s0.a) : s0.rgb) * w[0];
  for(int i = 1; i < 5; i++){
    vec2 off = uDir * float(i) * 1.35;
    vec4 sp = texture(uTex, vUv + off);
    vec4 sm = texture(uTex, vUv - off);
    sum += ((uExtract == 1 ? (sp.rgb * sp.a) : sp.rgb) + (uExtract == 1 ? (sm.rgb * sm.a) : sm.rgb)) * w[i];
  }
  outColor = vec4(sum, 1.0);
}`;

  const COMP_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uInvRes;
uniform float uTime;
out vec4 outColor;
float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 sampleFXAA(sampler2D tex, vec2 uv, vec2 px){
  vec3 rgbM  = texture(tex, uv).rgb;
  vec3 rgbNW = texture(tex, uv + vec2(-1.0, -1.0) * px).rgb;
  vec3 rgbNE = texture(tex, uv + vec2( 1.0, -1.0) * px).rgb;
  vec3 rgbSW = texture(tex, uv + vec2(-1.0,  1.0) * px).rgb;
  vec3 rgbSE = texture(tex, uv + vec2( 1.0,  1.0) * px).rgb;
  float lM = luma(rgbM), lNW = luma(rgbNW), lNE = luma(rgbNE), lSW = luma(rgbSW), lSE = luma(rgbSE);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if(lMax - lMin < max(0.04, lMax * 0.11)) return rgbM;
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
  float dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpDirMin, vec2(-6.0), vec2(6.0)) * px;
  vec3 rgbA = 0.5 * (texture(tex, uv + dir * (1.0/3.0 - 0.5)).rgb + texture(tex, uv + dir * (2.0/3.0 - 0.5)).rgb);
  vec3 rgbB = rgbA * 0.5 + 0.25 * (texture(tex, uv + dir * -0.5).rgb + texture(tex, uv + dir * 0.5).rgb);
  float lB = luma(rgbB);
  return (lB < lMin || lB > lMax) ? rgbA : rgbB;
}
void main(){
  vec2 c = vUv - 0.5;
  float r2 = dot(c, c);
  vec2 ca = c * r2 * 0.0042;
  vec3 aa = sampleFXAA(uScene, vUv, uInvRes);
  vec3 col = vec3(
    mix(aa.r, texture(uScene, vUv + ca).r, 0.55),
    aa.g,
    mix(aa.b, texture(uScene, vUv - ca).b, 0.55)
  );
  col += texture(uBloom, vUv).rgb * 1.12;
  // ACES Filmic Tone Mapping
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = pow(clamp(col, 0.0, 1.0), vec3(0.95));
  col *= 1.0 - r2 * 0.14;
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 100.0) - 0.5) * (1.5 / 255.0);
  outColor = vec4(col, 1.0);
}`;


  A3D.SHADERS = {
    FULLSCREEN_VS,
    BG_FS,
    SHADOW_VS,
    SHADOW_FS,
    INST_VS,
    INST_FS,
    BLUR_FS,
    COMP_FS
  };
})(window.About3D = window.About3D || {});
