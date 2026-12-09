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

  // --- Feature Flags ---
  const ENABLE_TV_MC_HOTBAR = true; // TV 투어 마인크래프트 인벤토리 바(음소거 토글) 활성화 여부

  // --- Stage Metadata ---
  const CHAPTERS = [
    {
      short: '00 / HOME',
      k: 'MY SMART HOME',
      t: 'Home IoT 아키텍처',
      d: '<p><strong>Home Assistant</strong>와 ESP32·ESP8266으로 구축한 실제 스마트홈입니다. 간접등은 부품을 구매해 <strong>PCB부터 직접 제작</strong>했습니다.</p><ul class="iot-story__guide"><li><strong>기기 클릭</strong><span>제작 과정 블로그 이동</span></li><li><strong>홈 IoT App</strong><span>실시간 조명 제어</span></li><li><strong>투어 영상</strong><span>거실 TV로 줌인 감상</span></li></ul>',
      tags: ['HOME ASSISTANT', 'RASPBERRY PI', 'ESP32 / 8266'],
      action: 'TEARDOWN',
      actionOn: 'ASSEMBLE'
    },
    {
      short: '01 / A.RM.I',
      k: 'STAGE 01 · 2024 CAPSTONE · STM32 + CUBE.AI',
      t: 'A.RM.I 경계 감시망',
      d: '<strong>STM32 + Cube.AI</strong> 기반 분산형 저전력 객체인식 군용 경계 감시 시스템입니다. 노드를 스치면 <strong>광학 센서가 추적</strong>하고, 클릭 시 <strong>AI 감지 경보 패킷</strong>이 지휘 허브로 연쇄 전파됩니다.',
      tags: ['STM32 · CUBE.AI', '4-LAYER PCB', 'EDGE SURVEILLANCE'],
      action: 'ALERT SWEEP',
      actionOn: 'ALERT SWEEP'
    }
  ];

  // Fallback IoT nodes (identical to assets/data/iot-nodes.yml in case YAML fetch fails)
  const FALLBACK_NODES = [
    { id: 'server', name: 'Home Assistant', desc: '거실: 라즈베리파이 로컬 허브. 모든 데이터를 수집하고 제어합니다.', pos: [-3, 1.5, 2], color: '0x00e5a0', size: 1.5, type: 'box', link: 'https://blog.naver.com/teddy_02/222645735354' },
    { id: 'nest_mini_living', name: '구글 네스트 미니', desc: '거실: AI 스피커로 음악을 감상하거나 조명을 제어합니다.', pos: [0.0, 0.55, 1.70], color: '0x888888', size: 0.7, type: 'nest_hub', link: 'https://blog.naver.com/teddy_02/222836154229' },
    { id: 'sensor2', name: '모션 센서', desc: '거실: PIR 센서로 움직임을 감지하여 첫 입장 시 조명으로 반겨줍니다.', pos: [-6.2, 1.5, -0.4], color: '0x44aaff', size: 0.8, type: 'sphere' },
    { id: 'plug', name: '스마트 플러그', desc: '주방: 전력량 측정 기능이 포함된 플러그.', pos: [-6.0, 1.2, -5.0], color: '0xff4444', size: 0.9, type: 'box', link: 'https://blog.naver.com/teddy_02/224187351377' },
    { id: 'robot_vacuum', name: '로보락 S8MaxV Ultra', desc: '거실: 정해진 스케줄에 따라 청소합니다. 모든 상태는 Home Assistant와 공유됩니다.', pos: [-7.8, 0.1, 1.0], color: '0x222222', size: 0.8, type: 'cylinder_flat', link: 'https://blog.naver.com/teddy_02/222747745523' },
    { id: 'light_kitchen', name: '주방 식탁등', desc: '주방: ESP8266과 릴레이를 사용해 개조한 LED 조명입니다.', pos: [0.2, 3.0, -4.5], rot: [0, 1.57, 0], color: '0xddeeff', size: 1.0, type: 'ceiling_line', link: 'https://blog.naver.com/teddy_02/223019076020' },
    { id: 'light_kitchen_main', name: '주방 메인 천장등', desc: '주방: ESP8266과 릴레이를 사용해 개조한 LED 조명입니다.', pos: [-5.0, 3.0, -6.0], color: '0xddeeff', size: 1.0, type: 'ceiling_pill', link: 'https://blog.naver.com/teddy_02/222836536452' },
    { id: 'knob1', name: '로터리 엔코더 노브', desc: '작은방: 회전하여 조명의 색온도와 밝기를 조절합니다. 길게 누르면 책상등의 전원을 On/Off 할 수 있습니다.', pos: [3.2, 1.2, -7.5], color: '0x44aaff', size: 0.8, type: 'cylinder', link: 'https://blog.naver.com/teddy_02/222618213021' },
    { id: 'light', name: '안방 천장등', desc: '안방: 천장등 제어를 위해 ESP8266이 포함된 터치 스위치를 만들었습니다.', pos: [4.55, 3.0, 4.5], color: '0xddeeff', size: 1.0, type: 'ceiling_sq', link: 'https://blog.naver.com/teddy_02/222838302045' },
    { id: 'light_small', name: '작은방 책상등', desc: '작은방: ESP8266과 릴레이를 사용한 회로에 연결된 220VAC 책상등입니다.', pos: [6.0, 3.0, -2.75], color: '0xddeeff', size: 1.0, type: 'ceiling_line', link: 'https://blog.naver.com/teddy_02/222613656776' },
    { id: 'led_living', name: '거실 커튼 LED', desc: '거실 베란다: 웜화이트 간접 조명. 밤에 은은한 무드를 연출합니다.', pos: [-3.45, 3.0, 7.8], color: '0xffaa00', width: 7.7, type: 'strip', link: 'https://blog.naver.com/teddy_02/222853662799' },
    { id: 'led_small', name: '작은방 커튼 LED', desc: '작은방 창문: 웜화이트 간접 조명. 창문을 따라 부드러운 빛을 냅니다.', pos: [5.0, 3.0, -7.8], color: '0xffaa00', width: 5.6, type: 'strip', link: 'https://blog.naver.com/teddy_02/222615753312' },
    { id: 'led_kitchen', name: '주방 커튼 LED', desc: '주방 베란다: 웜화이트 간접 조명. 주방 베란다 문을 따라 부드러운 빛을 냅니다.', pos: [-0.1, 3.0, -7.8], color: '0xffaa00', width: 3.8, type: 'strip', link: 'https://blog.naver.com/teddy_02/222836568542' },
    { id: 'tv_led', name: 'TV 백라이트 네오픽셀', desc: '거실: TV 뒤에 배치한 네오픽셀 앰비언트 라이트입니다.', pos: [1.9, 2.2, 3.0], color: '0xaa44ff', width: 3.8, type: 'strip_z', link: 'https://blog.naver.com/teddy_02/223029665051' },
    { id: 'cabinet_led', name: '장식장 상단 네오픽셀', desc: '거실: 장식장 맨 위에서 천장을 비추는 네오픽셀 간접 조명입니다.', pos: [7.25, 2.6, -0.5], color: '0xaa44ff', width: 3.0, type: 'strip_z', link: 'https://blog.naver.com/teddy_02/222658524066' },
    { id: 'door_sensor', name: '장식장 도어 센서', desc: '거실: 장식장 문 열림을 감지하여 장식장 조명을 켭니다.', pos: [6.5, 1.25, -0.5], color: '0x44aaff', size: 0.4, type: 'box', parent: 'cabinet_led', link: 'https://blog.naver.com/teddy_02/222658524066' },
    { id: 'sink_led', name: '주방 싱크대 LED', desc: '주방: ESP8266을 사용해 자동화한 5V LED 조명입니다. 해가 떠있는지 여부와 천장등과 연동되어 작동합니다.', pos: [-6.5, 2.0, -7.5], color: '0xddeeff', width: 3.0, type: 'strip', link: 'https://blog.naver.com/teddy_02/222856888468' }
  ];

  // --- 1. 4-Pass WebGL2 Shaders (Shadow Map + Procedural PBR/HDRI + Selective Bloom + ACES Composite) ---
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

  function mkProg(vs, fs) {
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(sh) || 'Shader compile failed');
      }
      return sh;
    };
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(p) || 'Program link failed');
    }
    return p;
  }

  const bgProg = mkProg(FULLSCREEN_VS, BG_FS);
  const shadowProg = mkProg(SHADOW_VS, SHADOW_FS);
  const instProg = mkProg(INST_VS, INST_FS);
  const blurProg = mkProg(FULLSCREEN_VS, BLUR_FS);
  const compProg = mkProg(FULLSCREEN_VS, COMP_FS);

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
  function makeBox() {
    const p = [], n = [], idx = [];
    const F = [
      [[0, 0, 1], [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]],
      [[0, 0, -1], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]],
      [[0, 1, 0], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]],
      [[0, -1, 0], [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]],
      [[1, 0, 0], [0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]],
      [[-1, 0, 0], [-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]]
    ];
    let v = 0;
    for (const f of F) {
      const [nx, ny, nz] = f[0];
      for (let i = 1; i <= 4; i++) {
        const [vx, vy, vz] = f[i];
        const bx = nx + vx * 0.18, by = ny + vy * 0.18, bz = nz + vz * 0.18;
        const l = Math.hypot(bx, by, bz);
        p.push(vx, vy, vz);
        n.push(bx / l, by / l, bz / l);
      }
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      v += 4;
    }
    return { pos: new Float32Array(p), norm: new Float32Array(n), idx: new Uint16Array(idx) };
  }

  function makeCylinder(segs = 28) {
    const p = [], n = [], idx = [];
    // Side surface
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      p.push(ca * 0.5, -0.5, sa * 0.5, ca * 0.5, 0.5, sa * 0.5);
      n.push(ca, 0, sa, ca, 0, sa);
    }
    for (let i = 0; i < segs; i++) {
      const b = i * 2;
      idx.push(b, b + 1, b + 3, b, b + 3, b + 2);
    }
    // Top cap
    const topC = p.length / 3;
    p.push(0, 0.5, 0); n.push(0, 1, 0);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      p.push(Math.cos(a) * 0.5, 0.5, Math.sin(a) * 0.5);
      n.push(0, 1, 0);
    }
    for (let i = 0; i < segs; i++) idx.push(topC, topC + 1 + i + 1, topC + 1 + i);
    // Bottom cap
    const botC = p.length / 3;
    p.push(0, -0.5, 0); n.push(0, -1, 0);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      p.push(Math.cos(a) * 0.5, -0.5, Math.sin(a) * 0.5);
      n.push(0, -1, 0);
    }
    for (let i = 0; i < segs; i++) idx.push(botC, botC + 1 + i, botC + 1 + i + 1);
    return { pos: new Float32Array(p), norm: new Float32Array(n), idx: new Uint16Array(idx) };
  }

  function makeDome(segs = 28, rings = 7) {
    // Smooth pebble-like fabric dome (y from 0 to 1, radius 0.5 at base tapering smoothly to crown)
    const p = [], n = [], idx = [];
    for (let r = 0; r <= rings; r++) {
      const phi = (r / rings) * (Math.PI * 0.5);
      const y = Math.sin(phi);
      const rad = Math.cos(phi) * 0.5;
      for (let s = 0; s <= segs; s++) {
        const th = (s / segs) * Math.PI * 2;
        const ct = Math.cos(th), st_ = Math.sin(th);
        p.push(ct * rad, y, st_ * rad);
        const nx = ct * Math.cos(phi), ny = Math.sin(phi) * 1.4, nz = st_ * Math.cos(phi);
        const l = Math.hypot(nx, ny, nz) || 1;
        n.push(nx / l, ny / l, nz / l);
      }
    }
    const stride = segs + 1;
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const a = r * stride + s, b = a + stride;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    return { pos: new Float32Array(p), norm: new Float32Array(n), idx: new Uint16Array(idx) };
  }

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
  const MAX_INST = 1500;
  const instData = new Float32Array(MAX_INST * 16);

  const instBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
  gl.bufferData(gl.ARRAY_BUFFER, instData.byteLength, gl.DYNAMIC_DRAW);

  const vao = makeInstancedVAO(geo, instBuf);
  const cylVao = makeInstancedVAO(cylGeo, instBuf);
  const domeVao = makeInstancedVAO(domeGeo, instBuf);

  const MAX_CYL = 64;
  const cylData = new Float32Array(MAX_CYL * 16);
  let nCyl = 0;
  const MAX_DOME = 12;
  const domeData = new Float32Array(MAX_DOME * 16);
  let nDome = 0;

  // --- 4. Matrix & Instance Helpers ---
  const persp = (fov, asp, n, f) => {
    const t = 1 / Math.tan(fov / 2), nf = 1 / (n - f);
    return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * nf, -1, 0, 0, 2 * f * n * nf, 0]);
  };
  const ortho = (l, r, b, t, n, f) => new Float32Array([
    2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0,
    -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1
  ]);
  const lookAt = (e, c) => {
    let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
    let l = Math.hypot(zx, zy, zz) || 1;
    zx /= l; zy /= l; zz /= l;
    let xx = zz, xy = 0, xz = -zx;
    l = Math.hypot(xx, xy, xz) || 1;
    xx /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * e[0] + xy * e[1] + xz * e[2]),
      -(yx * e[0] + yy * e[1] + yz * e[2]),
      -(zx * e[0] + zy * e[1] + zz * e[2]),
      1
    ]);
  };
  const mul4 = (a, b) => {
    const o = new Float32Array(16);
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        o[j * 4 + i] = a[i] * b[j * 4] + a[4 + i] * b[j * 4 + 1] + a[8 + i] * b[j * 4 + 2] + a[12 + i] * b[j * 4 + 3];
      }
    }
    return o;
  };
  const inv4 = (m) => {
    const o = new Float32Array(16);
    const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
    const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!d) return o;
    d = 1 / d;
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d;
    o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d;
    o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d;
    o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d;
    o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
    return o;
  };

  function hexToRgb(hexVal) {
    const n = typeof hexVal === 'string' ? parseInt(hexVal, 16) : hexVal;
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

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
  const STAGE_Y = [0, -24];
  let totalSignals = 0;
  const incSig = () => {
    totalSignals++;
    const el = $('iotStSig');
    if (el) el.textContent = String(totalSignals).padStart(4, '0');
  };

  // === STAGE 0 (Y = 0): SMART HOME 3D FLOORPLAN (iot-nodes.yml) ===
  const HOME_SCALE = 0.42;
  const ROOMS = [
    { name: '주방', col: [0.95, 0.72, 0.34], x: -3, z: -5, w: 10, d: 6 },
    { name: '작은방', col: [0.92, 0.46, 0.48], x: 5, z: -5, w: 6, d: 6 },
    { name: '거실', col: [0.16, 0.82, 0.62], x: -3.45, z: 3, w: 9.1, d: 10 },
    { name: '거실 장식장', col: [0.16, 0.82, 0.62], x: 4.55, z: -0.5, w: 6.9, d: 3 },
    { name: '안방', col: [0.34, 0.68, 0.96], x: 4.55, z: 4.5, w: 6.9, d: 7 }
  ];

  // Real Roborock S8MaxV Ultra living-room boustrophedon (zig-zag) cleaning path (in room coords)
  const VAC_PATH = [
    [-6.9, 1.0], [-6.9, 6.6], [-5.2, 6.6], [-5.2, -0.8],
    [-1.4, -0.8], [-1.4, 6.6], [-3.5, 6.6], [-3.5, 4.3], [-6.9, 4.3]
  ];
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
              <div class="ha-entity__name">${n.name}</div>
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
        '*'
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

  function getTvTargetDist() {
    const w = Math.max(1, stickyEl.clientWidth);
    const h = Math.max(1, stickyEl.clientHeight);
    const asp = w / h;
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
    tvTour.playing = false;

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
      if (n.link) {
        mobileLinkEl.href = n.link;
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

  function rayBox(ray, cx, cy, cz, hx, hy, hz, rotY = 0) {
    let ox = ray.ox - cx, oy = ray.oy - cy, oz = ray.oz - cz;
    let dx = ray.dx, dy = ray.dy, dz = ray.dz;
    if (rotY) {
      const c = Math.cos(-rotY), s = Math.sin(-rotY);
      const rox = ox * c - oz * s, roz = ox * s + oz * c;
      const rdx = dx * c - dz * s, rdz = dx * s + dz * c;
      ox = rox; oz = roz; dx = rdx; dz = rdz;
    }
    let tmin = -1e9, tmax = 1e9;
    const axes = [
      [ox, dx, hx],
      [oy, dy, hy],
      [oz, dz, hz]
    ];
    for (let i = 0; i < 3; i++) {
      const o = axes[i][0], d = axes[i][1], h = axes[i][2];
      if (Math.abs(d) < 1e-6) {
        if (o < -h || o > h) return -1;
      } else {
        let t1 = (-h - o) / d, t2 = (h - o) / d;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return -1;
      }
    }
    if (tmax < 0) return -1;
    return tmin >= 0 ? tmin : tmax;
  }

  function getNodeHalfExtents(n) {
    const pad = 0.08;
    if (n.id === 'server') return [0.39 + pad, 0.28 + pad, 0.39 + pad];
    if (n.id === 'sensor2') return [0.22 + pad, 0.22 + pad, 0.22 + pad];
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

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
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
    if (activePointers.size === 2) {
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
          if (n.link && (!isTouchTap || alreadySelected)) {
            window.open(n.link, '_blank', 'noopener,noreferrer');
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
    const w = stickyEl.clientWidth, h = stickyEl.clientHeight;
    return [(ndcX * 0.5 + 0.5) * w, (-ndcY * 0.5 + 0.5) * h, w, h];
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

  const TV_SCREEN_LOGICAL_W = 960;
  const TV_SCREEN_LOGICAL_H = 540;

  function computeCssMatrix3d(w, h, x0, y0, x1, y1, x2, y2, x3, y3) {
    // Exact closed-form 2D projective homography mapping (0,0),(w,0),(0,h),(w,h) -> TL,TR,BL,BR
    const dx1 = x1 - x3, dx2 = x2 - x3, sx = x0 - x1 + x3 - x2;
    const dy1 = y1 - y3, dy2 = y2 - y3, sy = y0 - y1 + y3 - y2;
    const det = dx1 * dy2 - dx2 * dy1;
    if (Math.abs(det) < 1e-6) return null;
    const g = (sx * dy2 - dx2 * sy) / det;
    const hh = (dx1 * sy - sx * dy1) / det;
    const a = (x1 - x0 + g * x1) / w;
    const b = (x2 - x0 + hh * x2) / h;
    const c = x0;
    const d = (y1 - y0 + g * y1) / w;
    const e = (y2 - y0 + hh * y2) / h;
    const f = y0;
    const gw = g / w;
    const hhH = hh / h;
    return `matrix3d(${a.toFixed(6)},${d.toFixed(6)},0,${gw.toFixed(8)},${b.toFixed(6)},${e.toFixed(6)},0,${hhH.toFixed(8)},0,0,1,0,${c.toFixed(2)},${f.toFixed(2)},0,1)`;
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
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    canvas.width = Math.max(2, Math.round(w * dpr));
    canvas.height = Math.max(2, Math.round(h * dpr));
    rebuildFBOs(canvas.width, canvas.height);
  }
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(resize).observe(stickyEl);
  }
  window.addEventListener('resize', resize);
  resize();

  let rafId = 0;
  let lastT = 0, frames = 0, fpsT = performance.now(), autoT = 0;

  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver((entries) => {
      st.inView = entries[0].isIntersecting;
      if (st.inView && !rafId) {
        lastT = 0;
        rafId = requestAnimationFrame(tick);
      }
    }, { rootMargin: '120px 0px' });
    io.observe(section);
  }

  // --- 8. Main 4-Pass Real-Time Loop ---
  function tick(now) {
    if (!st.inView) {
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
    const bar = $('iotScrollBar');
    if (bar) bar.style.width = `${50 + st.scroll * 50}%`;

    const baseFocusY = -st.scroll * 24.0 + 0.55 + ((st.chapter === 0 || st.chapter === 1) ? st.teardown * 0.35 : 0);
    const focusY = baseFocusY + (TV_Y - baseFocusY) * tvTour.mix;
    cam.pos[0] = cam.panX + Math.sin(cam.yaw) * Math.cos(cam.pitch) * cam.dist;
    cam.pos[1] = focusY + Math.sin(cam.pitch) * cam.dist;
    cam.pos[2] = cam.panZ + Math.cos(cam.yaw) * Math.cos(cam.pitch) * cam.dist;

    const asp = canvas.width / Math.max(1, canvas.height);
    const fovY = 0.74 + (getTvTargetFov(asp) - 0.74) * tvTour.mix;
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

    // Update Bottom-Left Live Raycast Inspector
    const insK = $('iotInsK'), insV = $('iotInsV'), insS = $('iotInsS'), insLink = $('iotInsLink');
    if (insK && insV && insS && insLink) {
      if (st.chapter === 0) {
        const activeNode = st.hovHome || st.selectedHome;
        if (activeNode) {
          insK.textContent = st.hovHome ? 'SMART HOME NODE // RAYCAST' : 'SELECTED DEVICE // ONLINE';
          insV.textContent = `${activeNode.name} [${activeNode.active ? 'ON' : 'STANDBY'}]`;
          insS.textContent = activeNode.desc;
          if (activeNode.link) {
            insLink.href = activeNode.link;
            insLink.textContent = '블로그 글 보기 ↗';
            insLink.hidden = false;
          } else {
            insLink.hidden = true;
          }
        } else {
          insK.textContent = 'STAGE 00 // SMART HOME FLOORPLAN';
          insV.textContent = 'HOVER ANY IoT DEVICE · CLICK TO PING';
          insS.textContent = '클릭: 허브로 3D 무선 패킷 전송 · SPACE: 3층 수직 분해 · 스크롤 ↓: PCB';
          insLink.hidden = true;
        }
      } else if (st.chapter === 1) {
        insLink.href = 'projects/armi.html';
        insLink.textContent = 'A.RM.I 상세 보기 ↗';
        insLink.hidden = false;
        if (st.hovArmi) {
          insK.textContent = 'A.RM.I EDGE NODE // CUBE.AI';
          insV.textContent = `${st.hovArmi.name} (RX ${st.hovArmi.rx})`;
          insS.textContent = '클릭: AI 객체 감지 경보 링 발사 & 지휘 허브로 다중 홉 전파';
        } else {
          insK.textContent = 'STAGE 01 // 2024 A.RM.I';
          insV.textContent = 'HOVER SENSOR TURRETS · CLICK TO ALERT';
          insS.textContent = 'STM32 + Cube.AI 분산형 저전력 경계 감시망 · SPACE: 전체 경보 스윕';
        }
      }
    }

    // --- Assemble ONLY the active 3D Stage (mathematically prevents lower/upper stage bleed) ---
    nInst = 0;
    nCyl = 0;
    nDome = 0;
    nGlass = 0;
    const t = st.time;
    const damp = Math.exp(-dt * 7.8);

    // >>> STAGE 0 (Y = 0): SMART HOME 3D FLOORPLAN <<<
    if (st.chapter === 0) {
      const y0 = STAGE_Y[0];
      const td = st.teardown;
      const yFloor = y0;
      const yMidOff = td * 0.85;
      const yCeilOff = td * 1.65;

      // Clean floating architectural diorama — no bulky studio floor plane underneath
      const lm = st.lightMix;
      const baseW = 16 * HOME_SCALE + 0.08;
      const pR = 0.11 + lm * 0.72, pG = 0.13 + lm * 0.72, pB = 0.18 + lm * 0.70;
      box(0, yFloor - 0.06, 0, 0, 0, 0, baseW, 0.06, baseW, pR, pG, pB, 0, 0);

      // 4 Room floor zones (Living room: 90°-rotated oak wood planks, Kitchen: porcelain tile, Bedroom/Small room: warm vinyl 장판)
      for (const rm of ROOMS) {
        const isKitchen = rm.name === '주방';
        const isVinylRoom = rm.name === '안방' || rm.name === '작은방';
        let x1 = (rm.x - rm.w * 0.5) * HOME_SCALE + 0.03;
        let x2 = (rm.x + rm.w * 0.5) * HOME_SCALE - 0.03;
        let z1 = (rm.z - rm.d * 0.5) * HOME_SCALE + 0.03;
        let z2 = (rm.z + rm.d * 0.5) * HOME_SCALE - 0.03;
        // Fuse Living Room and Display Cabinet corridor seamlessly along x = 1.1 * HOME_SCALE
        if (rm.name === '거실') x2 = 1.1 * HOME_SCALE;
        if (rm.name === '거실 장식장') x1 = 1.1 * HOME_SCALE;
        let fR0, fG0, fB0, floorMat;
        if (isKitchen) {
          // Warm cool-gray porcelain stone tile
          fR0 = 0.44 + lm * 0.34; fG0 = 0.45 + lm * 0.34; fB0 = 0.48 + lm * 0.32;
          floorMat = 8;
        } else if (isVinylRoom) {
          // Warm cream-beige Korean vinyl flooring (장판)
          fR0 = 0.62 + lm * 0.22; fG0 = 0.56 + lm * 0.22; fB0 = 0.47 + lm * 0.20;
          floorMat = 9;
        } else {
          // Living room natural warm oak wood flooring (90°-rotated planks along X)
          fR0 = 0.54 + lm * 0.24; fG0 = 0.41 + lm * 0.22; fB0 = 0.29 + lm * 0.19;
          floorMat = 7;
        }
        box(
          (x1 + x2) * 0.5, yFloor - 0.015, (z1 + z2) * 0.5,
          0, 0, 0, x2 - x1, 0.04, z2 - z1,
          fR0, fG0, fB0,
          0, floorMat
        );
      }

      // Clean architectural partition walls (tall crisp matte white walls, exact seamless joints)
      const wallH = 1.22;
      const wR = 0.86 + lm * 0.08, wG = 0.87 + lm * 0.08, wB = 0.89 + lm * 0.07;
      const iwR = wR, iwG = wG, iwB = wB;
      const fR = 0.34 + lm * 0.32, fG = 0.38 + lm * 0.32, fB = 0.45 + lm * 0.30;
      const tOut = 0.09, hOut = tOut * 0.5;
      const tIn = 0.08, hIn = tIn * 0.5;
      const S = HOME_SCALE;
      const wallX = (x1, x2, z, yBot, h, thick, r, g, b) => {
        const len = x2 - x1;
        if (len > 0.001) box((x1 + x2) * 0.5, yBot + h * 0.5, z, 0, 0, 0, len, h, thick, r, g, b, 0, 6);
      };
      const wallZ = (x, z1, z2, yBot, h, thick, r, g, b) => {
        const len = z2 - z1;
        if (len > 0.001) box(x, yBot + h * 0.5, (z1 + z2) * 0.5, 0, 0, 0, thick, h, len, r, g, b, 0, 6);
      };

      // Outer left & right walls cap all 4 outer corners cleanly (zero overlap)
      wallZ(-8 * S, -8 * S - hOut, 8 * S + hOut, yFloor, wallH, tOut, wR, wG, wB);
      wallZ(8 * S, -8 * S - hOut, 8 * S + hOut, yFloor, wallH, tOut, wR, wG, wB);

      // Back outer wall (z = -8*S, Kitchen expanded to x = 2*S, Small Room x = 2*S..8*S)
      wallX(-8 * S + hOut, -1.6 * S, -8 * S, yFloor, wallH, tOut, wR, wG, wB); // Kitchen left solid wall
      wallX(1.4 * S, 2 * S - hIn, -8 * S, yFloor, wallH, tOut, wR, wG, wB); // Kitchen right pier (near dining wall)
      wallX(2 * S + hIn, 3.14 * S, -8 * S, yFloor, wallH, tOut, wR, wG, wB); // Small room left pier
      wallX(6.86 * S, 8 * S - hOut, -8 * S, yFloor, wallH, tOut, wR, wG, wB); // Small room right pier
      wallX(3.14 * S, 6.86 * S, -8 * S, yFloor, 0.44, tOut, wR, wG, wB); // Small room window sill

      // Front outer wall (z = +8*S, trimmed flush to inner faces of side walls; symmetric piers around Living veranda)
      wallX(-8 * S + hOut, -7.3 * S, 8 * S, yFloor, wallH, tOut, wR, wG, wB); // Living veranda left pier
      wallX(0.4 * S, 8 * S - hOut, 8 * S, yFloor, wallH, tOut, wR, wG, wB); // Living veranda right pier + Bedroom front wall

      // Inner vertical dividers (Kitchen/Small Room at x = 2*S; Living/Bedroom nudged to x = 1.1*S for square rooms)
      wallZ(2 * S, -8 * S + hOut, -2 * S + hIn, yFloor, wallH, tIn, iwR, iwG, iwB); // Kitchen / Small room divider
      wallZ(1.1 * S, 1 * S - hIn, 8 * S - hOut, yFloor, wallH, tIn, iwR, iwG, iwB); // Living room / Bedroom divider

      // Small Room front wall (z = -2*S) with doorway at x = 2.50..4.30 (directly facing Bedroom door!)
      wallX(2 * S + hIn, 2.50 * S, -2 * S, yFloor, wallH, tIn, iwR, iwG, iwB);
      wallX(4.30 * S, 8 * S - hOut, -2 * S, yFloor, wallH, tIn, iwR, iwG, iwB);
      wallX(2.50 * S, 4.30 * S, -2 * S, yFloor + 0.96, wallH - 0.96, tIn, iwR, iwG, iwB); // Door lintel
      // Small room wooden door frame & slightly ajar inward door leaf
      box(2.52 * S, yFloor + 0.48, -2 * S, 0, 0, 0, 0.04, 0.96, 0.096, 0.42, 0.31, 0.22, 0, 0);
      box(4.28 * S, yFloor + 0.48, -2 * S, 0, 0, 0, 0.04, 0.96, 0.096, 0.42, 0.31, 0.22, 0, 0);
      box(3.40 * S, yFloor + 0.96, -2 * S, 0, 0, 0, 1.80 * S, 0.04, 0.096, 0.42, 0.31, 0.22, 0, 0);
      box(2.85 * S, yFloor + 0.47, -2.62 * S, 0, 0.95, 0, 1.68 * S, 0.94, 0.04, 0.48, 0.36, 0.26, 0, 0);

      // Bedroom front wall (z = +1*S) with doorway shifted left to x = 1.60..3.40 (matching expanded Bedroom x = 1.1..8)
      wallX(1.1 * S + hIn, 1.60 * S, 1 * S, yFloor, wallH, tIn, iwR, iwG, iwB);
      wallX(3.40 * S, 8 * S - hOut, 1 * S, yFloor, wallH, tIn, iwR, iwG, iwB);
      wallX(1.60 * S, 3.40 * S, 1 * S, yFloor + 0.96, wallH - 0.96, tIn, iwR, iwG, iwB); // Door lintel
      // Bedroom wooden door frame & slightly ajar inward door leaf
      box(1.62 * S, yFloor + 0.48, 1 * S, 0, 0, 0, 0.04, 0.96, 0.096, 0.42, 0.31, 0.22, 0, 0);
      box(3.38 * S, yFloor + 0.48, 1 * S, 0, 0, 0, 0.04, 0.96, 0.096, 0.42, 0.31, 0.22, 0, 0);
      box(2.50 * S, yFloor + 0.96, 1 * S, 0, 0, 0, 1.80 * S, 0.04, 0.096, 0.42, 0.31, 0.22, 0, 0);
      box(1.95 * S, yFloor + 0.47, 1.62 * S, 0, -0.95, 0, 1.68 * S, 0.94, 0.04, 0.48, 0.36, 0.26, 0, 0);

      // Apartment Veranda Sliding Glass Doors & Windows (flush-fitted inside perimeter walls)
      addVerandaWindow(-3.45 * S, yFloor + 0.01, 8.0 * S, 7.7 * S, 1.21, fR, fG, fB, [-0.25, 0.25]); // Living room: 3-panel
      addVerandaWindow(-0.1 * S, yFloor + 0.01, -8.0 * S, 3.0 * S, 1.21, fR, fG, fB, [0]); // Kitchen veranda: 2-panel (shifted toward x=2 wall)
      addVerandaWindow(5.0 * S, yFloor + 0.44, -8.0 * S, 3.72 * S, 0.78, fR, fG, fB, [0]); // Small room: 2 square windows (centered in x=2..8)

      // Architectural furniture miniatures (realistic 5-leg steel desk, dining table + chairs, obsidian TV, cabinet, sink)
      // Small room ochre wood desk with 5 brushed-steel cylindrical pillar legs (placed right of doorway, x = 4.4..7.6)
      const deskX = 6.0 * S, deskZ = -2.75 * S, deskW = 3.2 * S, deskD = 1.5 * S;
      box(deskX, yFloor + 0.40, deskZ, 0, 0, 0, deskW, 0.055, deskD, 0.50, 0.35, 0.20, 0, 5); // Ochre wood tabletop
      const legH = 0.375, legY = yFloor + legH * 0.5;
      const lxOff = deskW * 0.5 - 0.08, lzOff = deskD * 0.5 - 0.08;
      const deskLegs = [
        [-lxOff, -lzOff], [lxOff, -lzOff],
        [-lxOff,  lzOff], [lxOff,  lzOff],
        [0,       lzOff] // 5th center-rear support pillar leg
      ];
      for (let i = 0; i < deskLegs.length; i++) {
        cyl(deskX + deskLegs[i][0], legY, deskZ + deskLegs[i][1], 0.048, legH, 0.048, 0.62, 0.66, 0.72, 0, 1);
      }

      // Small room embedded workstation details (dual monitors, keyboard, oscilloscope, office chair)
      const deskTopY = yFloor + 0.428;
      // Dual widescreen monitors angled slightly inward
      for (const m of [{ x: 5.48 * S, yaw: 0.14 }, { x: 6.56 * S, yaw: -0.14 }]) {
        const mz = -2.30 * S;
        box(m.x, deskTopY + 0.012, mz, 0, m.yaw, 0, 0.14, 0.018, 0.11, 0.18, 0.21, 0.26, 0, 1); // Base
        box(m.x, deskTopY + 0.09, mz + 0.02, 0, m.yaw, 0, 0.032, 0.16, 0.026, 0.22, 0.26, 0.32, 0, 1); // Neck
        box(m.x, deskTopY + 0.23, mz, 0, m.yaw, 0, 0.42, 0.25, 0.026, 0.09, 0.11, 0.15, 0, 0); // Bezel
        box(m.x, deskTopY + 0.23, mz - 0.015, 0, m.yaw, 0, 0.39, 0.22, 0.008, 0.08, 0.32, 0.44, 0.32, 0); // Glowing IDE screen
      }
      // Mechanical keyboard & mouse
      box(5.96 * S, deskTopY + 0.014, -2.92 * S, 0, 0, 0, 0.30, 0.022, 0.11, 0.15, 0.18, 0.24, 0.06, 0);
      box(6.78 * S, deskTopY + 0.012, -2.92 * S, 0, 0, 0, 0.055, 0.02, 0.085, 0.20, 0.24, 0.30, 0.04, 0);
      // Mini bench oscilloscope / power supply on left desk corner
      box(4.76 * S, deskTopY + 0.075, -2.42 * S, 0, 0.22, 0, 0.20, 0.14, 0.15, 0.82, 0.85, 0.89, 0, 4);
      box(4.74 * S, deskTopY + 0.085, -2.50 * S, 0, 0.22, 0, 0.11, 0.075, 0.012, 0.06, 0.85, 0.58, 0.55, 0);
      // Ergonomic studio office chair facing desk
      const chX = 6.0 * S, chZ = -4.18 * S;
      cyl(chX, yFloor + 0.03, chZ, 0.34, 0.035, 0.34, 0.16, 0.18, 0.22, 0, 1); // Caster base
      cyl(chX, yFloor + 0.13, chZ, 0.045, 0.18, 0.045, 0.26, 0.30, 0.36, 0, 1); // Gas lift
      box(chX, yFloor + 0.23, chZ, 0, 0, 0, 0.34, 0.05, 0.34, 0.16, 0.19, 0.25, 0, 0); // Cushion seat
      box(chX, yFloor + 0.44, chZ - 0.15, -0.10, 0, 0, 0.32, 0.38, 0.045, 0.19, 0.22, 0.29, 0, 0); // Backrest
      box(chX - 0.17, yFloor + 0.33, chZ - 0.02, 0, 0, 0, 0.035, 0.03, 0.22, 0.22, 0.25, 0.32, 0, 1); // Left armrest
      box(chX + 0.17, yFloor + 0.33, chZ - 0.02, 0, 0, 0, 0.035, 0.03, 0.22, 0.22, 0.25, 0.32, 0, 1); // Right armrest

      // Living room 16:9 obsidian TV + slim walnut TV console underneath
      box(0.72 * S, yFloor + 0.64, 3 * S, 0, 0, 0, 0.10, 0.94, 4 * S, 0.07, 0.09, 0.13, 0.03, 0);
      box(0.70 * S, yFloor + 0.09, 3.0 * S, 0, 0, 0, 0.56 * S, 0.12, 4.4 * S, 0.28, 0.19, 0.13, 0, 5); // Slim walnut console
      box(0.70 * S, yFloor + 0.02, 1.3 * S, 0, 0, 0, 0.46 * S, 0.04, 0.06, 0.16, 0.18, 0.22, 0, 1); // Console leg L
      box(0.70 * S, yFloor + 0.02, 4.7 * S, 0, 0, 0, 0.46 * S, 0.04, 0.06, 0.16, 0.18, 0.22, 0, 1); // Console leg R

      // Living room low woven rug (flat on oak floor, Roborock rolls smoothly over it)
      box(-3.9 * S, yFloor + 0.008, 3.2 * S, 0, 0, 0, 3.8 * S, 0.008, 4.6 * S, 0.32 + lm * 0.22, 0.33 + lm * 0.21, 0.36 + lm * 0.19, 0, 0);

      // Roborock S8MaxV Ultra charging / wash dock station against West wall
      box(-7.52 * S, yFloor + 0.21, 1.0 * S, 0, 0, 0, 0.30, 0.42, 0.38, 0.13, 0.15, 0.19, 0, 0);
      box(-7.36 * S, yFloor + 0.025, 1.0 * S, 0, 0, 0, 0.16, 0.035, 0.34, 0.20, 0.23, 0.28, 0, 1); // Dock ramp
      box(-7.36 * S, yFloor + 0.38, 1.0 * S, 0, 0, 0, 0.015, 0.02, 0.12, 0.05, 0.90, 0.66, 0.65, 0); // Dock status LED

      // Living room veranda pleated curtains (flanking the glass doors, catching warm curtain LED glow)
      for (let p = 0; p < 4; p++) {
        const pleatX1 = (-7.15 + p * 0.28) * S;
        const pleatX2 = (0.25 - p * 0.28) * S;
        const waveZ = (7.54 + (p % 2) * 0.10) * S;
        box(pleatX1, yFloor + 0.59, waveZ, 0, 0, 0, 0.10, 1.16, 0.08, 0.84, 0.82, 0.78, 0, 6);
        box(pleatX2, yFloor + 0.59, waveZ, 0, 0, 0, 0.10, 1.16, 0.08, 0.84, 0.82, 0.78, 0, 6);
      }

      // Master Bedroom — Queen Bed (walnut frame, mattress, duvet, 2 pillows) + Nightstand & warm lamp
      const bedX = 5.45 * S, bedZ = 5.25 * S;
      box(7.42 * S, yFloor + 0.34, bedZ, 0, 0, 0, 0.12, 0.68, 3.55 * S, 0.30, 0.21, 0.14, 0, 5); // Walnut headboard
      box(bedX, yFloor + 0.12, bedZ, 0, 0, 0, 3.95 * S, 0.18, 3.45 * S, 0.34, 0.24, 0.16, 0, 5); // Bed base frame
      box(bedX + 0.04, yFloor + 0.24, bedZ, 0, 0, 0, 3.72 * S, 0.14, 3.25 * S, 0.90, 0.90, 0.92, 0, 4); // Cream mattress
      box(bedX - 0.22, yFloor + 0.27, bedZ, 0, 0, 0, 2.55 * S, 0.12, 3.30 * S, 0.28 + lm * 0.16, 0.35 + lm * 0.16, 0.46 + lm * 0.14, 0, 0); // Cozy slate-navy duvet
      // 2 Plump white pillows
      box(6.75 * S, yFloor + 0.35, bedZ - 0.72 * S, 0, 0, 0.08, 0.38, 0.11, 0.56, 0.94, 0.94, 0.96, 0, 4);
      box(6.75 * S, yFloor + 0.35, bedZ + 0.72 * S, 0, 0, 0.08, 0.38, 0.11, 0.56, 0.94, 0.94, 0.96, 0, 4);
      // Nightstand + warm bedside lamp
      const nsX = 7.05 * S, nsZ = 2.65 * S;
      box(nsX, yFloor + 0.18, nsZ, 0, 0, 0, 0.36, 0.34, 0.36, 0.32, 0.23, 0.16, 0, 5);
      cyl(nsX, yFloor + 0.40, nsZ, 0.09, 0.10, 0.09, 0.68, 0.72, 0.78, 0, 1);
      cyl(nsX, yFloor + 0.50, nsZ, 0.20, 0.14, 0.20, 1.0, 0.86, 0.64, 0.42, 0);

      // Display Cabinet with Interactive Hinged Double Doors (triggered by hovering or selecting door_sensor!)
      const isDoorHov = Boolean(
        (st.hovHome && st.hovHome.id === 'door_sensor') ||
        (st.selectedHome && st.selectedHome.id === 'door_sensor')
      );
      const tgtDoorAng = isDoorHov ? 1.18 : 0;
      cabinetDoor.vel += (tgtDoorAng - cabinetDoor.angle) * 75 * dt;
      cabinetDoor.vel *= Math.exp(-dt * 7.2);
      cabinetDoor.angle = Math.max(0, Math.min(1.42, cabinetDoor.angle + cabinetDoor.vel * dt));

      if (isDoorHov && t - cabinetDoor.lastTx > 0.72) {
        cabinetDoor.lastTx = t;
        const doorNode = homeNodes.find((n) => n.id === 'door_sensor');
        const cabLed = homeNodes.find((n) => n.id === 'cabinet_led');
        const hubNode = homeNodes.find((n) => n.id === 'server');
        if (doorNode) {
          if (cabLed) {
            if (!cabLed.active) {
              cabLed.active = true;
              syncHaUI();
            }
            fireHomePacket(doorNode, cabLed);
          }
          if (hubNode) fireHomePacket(doorNode, hubNode);
          playNote(15);
        }
      }

      const cabX = 7.32 * HOME_SCALE, cabZ = -0.5 * HOME_SCALE, cabW = 1.36 * HOME_SCALE, cabD = 3.0 * HOME_SCALE;
      // Cabinet hollow frame (back, top, bottom, side walls) + interior shelves & displayed mini hardware
      box(cabX + cabW * 0.45, yFloor + 0.50, cabZ, 0, 0, 0, 0.05, 1.0, cabD, 0.26, 0.19, 0.14, 0, 5); // Back panel
      box(cabX, yFloor + 0.98, cabZ, 0, 0, 0, cabW, 0.05, cabD, 0.32, 0.23, 0.17, 0, 5); // Top cap
      box(cabX, yFloor + 0.04, cabZ, 0, 0, 0, cabW, 0.08, cabD, 0.28, 0.20, 0.15, 0, 5); // Base plinth
      box(cabX, yFloor + 0.50, cabZ - cabD * 0.48, 0, 0, 0, cabW, 0.96, 0.05, 0.30, 0.22, 0.16, 0, 5); // Side L
      box(cabX, yFloor + 0.50, cabZ + cabD * 0.48, 0, 0, 0, cabW, 0.96, 0.05, 0.30, 0.22, 0.16, 0, 5); // Side R
      // 2 Interior shelves + mini showcased PCB & collectibles visible when door opens!
      box(cabX, yFloor + 0.36, cabZ, 0, 0, 0, cabW - 0.08, 0.03, cabD - 0.08, 0.40, 0.31, 0.23, 0, 5);
      box(cabX, yFloor + 0.68, cabZ, 0, 0, 0, cabW - 0.08, 0.03, cabD - 0.08, 0.40, 0.31, 0.23, 0, 5);
      // Mini showcased items inside cabinet
      box(cabX - 0.04, yFloor + 0.77, cabZ - 0.26, 0, 0.2, 0, 0.14, 0.14, 0.18, 0.06, 0.58, 0.34, 0.32, 0); // Mini green PCB display
      cyl(cabX - 0.04, yFloor + 0.78, cabZ + 0.22, 0.13, 0.16, 0.13, 0.85, 0.72, 0.32, 0.15, 1); // Gold trophy miniature
      box(cabX - 0.04, yFloor + 0.45, cabZ, 0, -0.3, 0, 0.16, 0.14, 0.22, 0.24, 0.62, 0.95, 0.25, 1); // Mini hardware module
      // Two hinged front doors swinging outward around outer hinges (z = cabZ ± cabD*0.5)
      const doorW = cabD * 0.48;
      const hingeX = cabX - cabW * 0.5 - 0.025;
      const ang = cabinetDoor.angle;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      // Left door (hinge at cabZ - cabD * 0.5, swings toward -X / -Z)
      const hZL = cabZ - cabD * 0.5;
      box(hingeX - sa * doorW * 0.5, yFloor + 0.50, hZL + ca * doorW * 0.5, 0, -ang, 0, 0.045, 0.94, doorW, 0.38, 0.28, 0.20, 0, 5);
      // Right door (hinge at cabZ + cabD * 0.5, swings toward -X / +Z)
      const hZR = cabZ + cabD * 0.5;
      box(hingeX - sa * doorW * 0.5, yFloor + 0.50, hZR - ca * doorW * 0.5, 0, ang, 0, 0.045, 0.94, doorW, 0.38, 0.28, 0.20, 0, 5);

      // Kitchen dark-brown walnut dining table (pushed toward x=2 wall with room for right-side chairs)
      const tabX = 0.2 * S, tabZ = -4.5 * S, tabW = 1.8 * S, tabD = 3.0 * S;
      box(tabX, yFloor + 0.36, tabZ, 0, 0, 0, tabW, 0.05, tabD, 0.22, 0.14, 0.09, 0, 5); // Dark walnut tabletop
      box(tabX, yFloor + 0.315, tabZ, 0, 0, 0, tabW - 0.10, 0.04, tabD - 0.10, 0.18, 0.11, 0.07, 0, 5); // Apron frame
      const txOff = tabW * 0.5 - 0.06, tzOff = tabD * 0.5 - 0.06;
      for (const sx of [-txOff, txOff]) {
        for (const sz of [-tzOff, tzOff]) {
          box(tabX + sx, yFloor + 0.17, tabZ + sz, 0, 0, 0, 0.052, 0.34, 0.052, 0.18, 0.11, 0.07, 0, 5);
        }
      }
      // 4 minimalist dining chairs (2 left, 2 right)
      for (const side of [-1, 1]) {
        for (const cz of [-0.30, 0.30]) {
          const cx = tabX + side * (tabW * 0.5 + 0.13);
          const chZ = tabZ + cz;
          box(cx, yFloor + 0.20, chZ, 0, 0, 0, 0.24, 0.032, 0.24, 0.26, 0.17, 0.11, 0, 5); // Chair seat
          box(cx + side * 0.105, yFloor + 0.34, chZ, 0, 0, 0, 0.032, 0.26, 0.24, 0.24, 0.15, 0.10, 0, 5); // Backrest
          box(cx - 0.09, yFloor + 0.10, chZ - 0.09, 0, 0, 0, 0.028, 0.20, 0.028, 0.18, 0.12, 0.08, 0, 0);
          box(cx + 0.09, yFloor + 0.10, chZ - 0.09, 0, 0, 0, 0.028, 0.20, 0.028, 0.18, 0.12, 0.08, 0, 0);
          box(cx - 0.09, yFloor + 0.10, chZ + 0.09, 0, 0, 0, 0.028, 0.20, 0.028, 0.18, 0.12, 0.08, 0, 0);
          box(cx + 0.09, yFloor + 0.10, chZ + 0.09, 0, 0, 0, 0.028, 0.20, 0.028, 0.18, 0.12, 0.08, 0, 0);
        }
      }

      // Modern Kitchen Counter (base cabinets + stone countertop + stainless sink & faucet + induction + upper cabinets + fridge)
      box(-6.2 * S, yFloor + 0.18, -7.42 * S, 0, 0, 0, 3.4 * S, 0.36, 1.05 * S, 0.86, 0.87, 0.89, 0, 4); // Matte white base cabinet
      box(-6.2 * S, yFloor + 0.38, -7.42 * S, 0, 0, 0, 3.46 * S, 0.04, 1.10 * S, 0.24, 0.26, 0.30, 0, 0); // Dark stone countertop
      // Stainless steel sink basin & gooseneck faucet
      box(-6.85 * S, yFloor + 0.402, -7.40 * S, 0, 0, 0, 1.15 * S, 0.014, 0.68 * S, 0.58, 0.62, 0.68, 0, 1);
      cyl(-6.85 * S, yFloor + 0.49, -7.76 * S, 0.032, 0.18, 0.032, 0.82, 0.85, 0.90, 0, 1); // Faucet stem
      box(-6.85 * S, yFloor + 0.57, -7.64 * S, 0, 0, 0, 0.03, 0.026, 0.12, 0.82, 0.85, 0.90, 0, 1); // Faucet spout
      // Black glass 2-burner induction cooktop
      box(-5.35 * S, yFloor + 0.405, -7.40 * S, 0, 0, 0, 0.95 * S, 0.012, 0.66 * S, 0.07, 0.08, 0.11, 0, 0);
      cyl(-5.55 * S, yFloor + 0.413, -7.40 * S, 0.13, 0.006, 0.13, 0.95, 0.35, 0.22, 0.25, 0);
      cyl(-5.15 * S, yFloor + 0.413, -7.40 * S, 0.11, 0.006, 0.11, 0.95, 0.35, 0.22, 0.18, 0);
      // Floating upper wall cabinets above sink_led
      box(-6.2 * S, yFloor + 0.98, -7.56 * S, 0, 0, 0, 3.4 * S, 0.36, 0.65 * S, 0.90, 0.91, 0.93, 0, 4);
      // Brushed stainless-steel double-door refrigerator in kitchen corner
      box(-7.35 * S, yFloor + 0.52, -5.85 * S, 0, 0, 0, 0.95 * S, 1.04, 1.25 * S, 0.72, 0.76, 0.82, 0, 1);
      box(-6.87 * S, yFloor + 0.52, -5.85 * S, 0, 0, 0, 0.02, 0.98, 0.025, 0.18, 0.20, 0.25, 0, 0); // Door split seam

      // Render all 17 real IoT nodes from iot-nodes.yml with damped spring physics!
      const bh = st.chapter === 0 ? st.planeHit : null;
      for (const n of homeNodes) {
        const isH = (st.hovHome === n);
        const isSel = (st.selectedHome === n);
        let tgtLift = (isH ? 0.36 : 0) + (isSel ? 0.14 : 0);
        if (isH && t - n.lastPop > 0.35) {
          n.lastPop = t;
          playNote(n.idx);
        }
        n.vel += (tgtLift - n.lift) * 95 * dt;
        n.vel *= damp;
        n.lift += n.vel * dt;
        n.glow = Math.max(isH ? 1.0 : (isSel ? 0.65 : 0), n.glow - dt * 2.0);

        const isGrounded = n.id === 'robot_vacuum' || n.id === 'nest_mini_living';
        const layerOff = n.isCeiling ? yCeilOff : (isGrounded ? 0 : yMidOff);
        const bob = (n.isCeiling || isGrounded) ? 0 : Math.sin(t * 2.2 + n.idx * 0.7) * 0.04;
        const tvClearLift = n.id === 'server'
          ? tvTour.mix * 3.4
          : (n.id === 'nest_mini_living' ? (0.034 - n.by) * tvTour.mix : 0);
        n.wx = n.bx;
        n.wy = (n.id === 'robot_vacuum' ? yFloor + 0.004 : yFloor + n.by) + layerOff + n.lift + bob + tvClearLift;
        n.wz = n.bz;

        const emBase = n.active ? (0.45 + n.glow * 0.95) : 0.03;
        if (n.isCeiling) {
          const targetLevel = n.active ? (n.brightness ?? 1.0) : 0;
          n.lightLevel += (targetLevel - n.lightLevel) * (1 - Math.exp(-dt * 8.5));
        }

        if (n.id === 'server') {
          // Home Assistant Raspberry Pi Master Hub (Aluminum heatsink case + PCB edge + ports + status LEDs)
          const rYaw = 0.28 + Math.sin(t * 0.45) * 0.14;
          const cy = Math.cos(rYaw), sy = Math.sin(rYaw);
          const loc = (lx, ly, lz) => [n.wx + lx * cy + lz * sy, n.wy + ly, n.wz - lx * sy + lz * cy];
          // Brushed aluminum base & dark matte enclosure
          box(n.wx, n.wy - 0.14, n.wz, 0, rYaw, 0, 0.72, 0.045, 0.50, 0.78, 0.82, 0.88, 0, 1);
          box(n.wx, n.wy - 0.03, n.wz, 0, rYaw, 0, 0.68, 0.16, 0.46, 0.13, 0.17, 0.24, 0.03, 0);
          // Signature Raspberry Pi green PCB rim peeking through chassis
          box(n.wx, n.wy - 0.095, n.wz, 0, rYaw, 0, 0.70, 0.025, 0.48, 0.06, 0.48, 0.24, 0.06, 0);
          // 4 CNC aluminum heatsink fins on top
          for (let f = 0; f < 4; f++) {
            const fx = -0.16 + f * 0.085;
            const p = loc(fx, 0.075, -0.02);
            box(p[0], p[1], p[2], 0, rYaw, 0, 0.042, 0.065, 0.34, 0.72, 0.77, 0.84, 0.04, 1);
          }
          // Silver Ethernet + dual USB-A port shields on right side
          const pEth = loc(0.32, -0.02, -0.11);
          box(pEth[0], pEth[1], pEth[2], 0, rYaw, 0, 0.09, 0.10, 0.12, 0.84, 0.87, 0.92, 0, 1);
          const pUsb = loc(0.32, -0.02, 0.09);
          box(pUsb[0], pUsb[1], pUsb[2], 0, rYaw, 0, 0.09, 0.11, 0.13, 0.80, 0.84, 0.90, 0, 1);
          // 3 Front hardware status LEDs (PWR red, ACT blinking green, HA mint telemetry)
          const pLed1 = loc(-0.33, -0.02, -0.12);
          box(pLed1[0], pLed1[1], pLed1[2], 0, rYaw, 0, 0.025, 0.025, 0.025, 1.0, 0.24, 0.28, 0.95, 0);
          const actBlink = (Math.sin(t * 9.5) > 0.15) ? 1.0 : 0.18;
          const pLed2 = loc(-0.33, -0.02, -0.04);
          box(pLed2[0], pLed2[1], pLed2[2], 0, rYaw, 0, 0.025, 0.025, 0.025, 0.15, 0.98, 0.48, actBlink * 1.05, 0);
          const pLed3 = loc(-0.33, -0.02, 0.06);
          box(pLed3[0], pLed3[1], pLed3[2], 0, rYaw, 0, 0.028, 0.028, 0.065, 0.04, 0.94, 0.70, 0.85 + n.glow * 0.9, 0);
          // Subtle Home Assistant glowing top status bar
          const pBar = loc(0.18, 0.065, 0.0);
          box(pBar[0], pBar[1], pBar[2], 0, rYaw, 0, 0.06, 0.032, 0.30, 0.04, 0.92, 0.68, 0.72 + n.glow * 0.85, 0);
        } else if (n.id === 'sensor2') {
          // PIR Motion Sensor — compact matte housing + Fresnel lens dome + cursor-tracking optical head
          let ty = Math.sin(t * 0.9) * 0.6, tp = 0.15;
          if (bh) {
            ty = Math.atan2(bh[0] - n.wx, bh[1] - n.wz);
            tp = Math.max(-0.35, Math.min(0.45, 0.22 - Math.hypot(bh[0] - n.wx, bh[1] - n.wz) * 0.08));
          }
          st.pirYaw += (ty - st.pirYaw) * (1 - Math.exp(-dt * 10));
          st.pirPitch += (tp - st.pirPitch) * (1 - Math.exp(-dt * 10));
          cyl(n.wx, n.wy - 0.13, n.wz, 0.30, 0.06, 0.30, 0.20, 0.24, 0.30, 0, 1);
          box(n.wx, n.wy + 0.02, n.wz, st.pirPitch, st.pirYaw, 0, 0.28, 0.24, 0.24, 0.92, 0.94, 0.97, 0.04, 4);
          // Translucent-look white Fresnel lens dome + cyan active indicator dot
          dome(n.wx + Math.sin(st.pirYaw) * 0.11, n.wy + 0.01, n.wz + Math.cos(st.pirYaw) * 0.11, 0.18, 0.11, 0.18, 0.78, 0.94, 1.0, 0.55 + n.glow * 0.75, 0);
          box(n.wx + Math.sin(st.pirYaw) * 0.14, n.wy + 0.12, n.wz + Math.cos(st.pirYaw) * 0.14, st.pirPitch, st.pirYaw, 0, 0.04, 0.025, 0.03, 0.15, 0.82, 1.0, 0.9 + n.glow * 0.6, 0);
        } else if (n.type === 'cylinder_flat') {
          // Roborock S8MaxV Ultra — grounded on floor, following realistic living-room zig-zag cleaning path
          const pA = VAC_PATH[vacState.seg];
          const pB = VAC_PATH[(vacState.seg + 1) % VAC_PATH.length];
          const segDx = (pB[0] - pA[0]) * HOME_SCALE;
          const segDz = (pB[1] - pA[1]) * HOME_SCALE;
          const segLen = Math.hypot(segDx, segDz) || 1;
          const vacSpeed = (isH || isSel) ? 0 : 0.52;
          vacState.dist += dt * vacSpeed;
          if (vacState.dist >= segLen) {
            vacState.dist -= segLen;
            vacState.seg = (vacState.seg + 1) % VAC_PATH.length;
          }
          const frac = Math.min(1, vacState.dist / segLen);
          n.wx = pA[0] * HOME_SCALE + segDx * frac;
          n.wz = pA[1] * HOME_SCALE + segDz * frac;

          // Smoothly rotate heading toward current travel direction
          const targetYaw = Math.atan2(segDx, segDz);
          let diff = targetYaw - vacState.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          vacState.yaw += diff * (1 - Math.exp(-dt * 8));

          const fx = Math.sin(vacState.yaw), fz = Math.cos(vacState.yaw);
          // Main matte obsidian cylindrical chassis
          cyl(n.wx, n.wy + 0.048, n.wz, 0.50, 0.095, 0.50, 0.11, 0.13, 0.16, 0, 0);
          // Lower subtle metallic bumper ring
          cyl(n.wx, n.wy + 0.020, n.wz, 0.518, 0.028, 0.518, 0.22, 0.25, 0.30, 0, 1);
          // Top recessed metallic ring trim
          cyl(n.wx, n.wy + 0.097, n.wz, 0.44, 0.008, 0.44, 0.26, 0.29, 0.35, 0, 1);
          // Raised LDS LiDAR turret cylinder (centered on top of Roborock chassis)
          cyl(n.wx, n.wy + 0.118, n.wz, 0.175, 0.046, 0.175, 0.16, 0.18, 0.23, 0, 0);
          // Glowing LiDAR laser slit ring
          cyl(n.wx, n.wy + 0.120, n.wz, 0.182, 0.012, 0.182, 0.05, 0.90, 0.66, 0.65 + n.glow * 0.85, 0);
          // Front status LED dot aligned to travel direction
          box(n.wx + fx * 0.14, n.wy + 0.102, n.wz + fz * 0.14, 0, vacState.yaw, 0, 0.042, 0.012, 0.042, 0.85, 0.95, 1.0, 0.7 + n.glow * 0.5, 0);
        } else if (n.type === 'strip') {
          // Curtain / Sink LED strip (warm-to-cool transition)
          const mixW = (Math.sin(t * 1.1 + n.idx) + 1) * 0.5;
          const r = n.rgb[0] * (1 - mixW * 0.35) + 0.86 * (mixW * 0.35);
          const g = n.rgb[1] * (1 - mixW * 0.25) + 0.94 * (mixW * 0.25);
          const b = n.rgb[2] * (1 - mixW * 0.45) + 1.0 * (mixW * 0.45);
          n.liveCol[0] = r; n.liveCol[1] = g; n.liveCol[2] = b;
          const dim = 0.22 + 0.78 * n.lightLevel;
          box(n.wx, n.wy, n.wz, 0, n.rotY, 0, n.width, 0.09, 0.12, r * dim, g * dim, b * dim, emBase * n.lightLevel, 0);
        } else if (n.type === 'strip_z') {
          // Single rectangular frosted diffuser case (smooth continuous rainbow inside one box, or solid mood color)
          const dim = 0.20 + 0.80 * n.lightLevel;
          // Tuck TV backlight behind top-back edge of 16:9 TV for indirect wash onto the white wall
          if (n.id === 'tv_led') {
            n.wx = 0.86 * HOME_SCALE;
            n.wy = yFloor + 1.05 + layerOff + n.lift;
          }
          if (n.moodColor) {
            const [r, g, b] = n.moodColor;
            n.liveCol[0] = r; n.liveCol[1] = g; n.liveCol[2] = b;
            box(n.wx, n.wy, n.wz, 0, n.rotY, 0, 0.09, 0.08, n.width, r * dim, g * dim, b * dim, (emBase + 0.25) * n.lightLevel, 0);
          } else {
            // Base solid color (warm white for TV, soft purple-pink for cabinet); shader smoothly blends brief rainbow via uNeoRainbow
            const solid = n.id === 'tv_led' ? [1.0, 0.84, 0.62] : [0.78, 0.28, 0.92];
            n.liveCol[0] = solid[0]; n.liveCol[1] = solid[1]; n.liveCol[2] = solid[2];
            box(n.wx, n.wy, n.wz, 0, n.rotY, 0, 0.09, 0.08, n.width, solid[0] * dim, solid[1] * dim, solid[2] * dim, (emBase + 0.30) * n.lightLevel, 3);
          }
        } else if (n.type === 'ceiling_sq' || n.type === 'ceiling_pill' || n.type === 'ceiling_line') {
          const sx = n.type === 'ceiling_line' ? 1.15 : (n.type === 'ceiling_pill' ? 1.05 : 0.82);
          const sz = n.type === 'ceiling_line' ? 0.22 : (n.type === 'ceiling_pill' ? 0.38 : 0.82);
          n.liveCol[0] = 0.90; n.liveCol[1] = 0.96; n.liveCol[2] = 1.0;
          const dim = 0.24 + 0.76 * n.lightLevel;
          // Pure bright smooth white painted ceiling fixture housing (no weave pattern)
          box(n.wx, n.wy + 0.04, n.wz, 0, n.rotY, 0, sx + 0.08, 0.06, sz + 0.08, 0.97, 0.98, 1.0, 0, 4);
          box(n.wx, n.wy - 0.02, n.wz, 0, n.rotY, 0, sx, 0.06, sz, 0.88 * dim, 0.95 * dim, 1.0 * dim, emBase * 0.95 * n.lightLevel, 0);
        } else if (n.type === 'nest_hub') {
          // Google Nest Mini — flat rubber base + smooth woven-fabric pebble dome + 4 iconic LED dots
          cyl(n.wx, n.wy - 0.018, n.wz, 0.35, 0.032, 0.35, 0.18, 0.20, 0.24, 0, 0);
          dome(n.wx, n.wy - 0.004, n.wz, 0.40, 0.115, 0.40, 0.72, 0.75, 0.79, 0, 0);
          // 4 Google Assistant status LED dots rotated 90° (aligned along Z facing the living room)
          for (let d = 0; d < 4; d++) {
            const oz = (d - 1.5) * 0.048;
            const pulse = 0.55 + 0.45 * Math.sin(t * 3.4 - d * 0.55);
            box(n.wx, n.wy + 0.112, n.wz + oz, 0, 0, 0, 0.022, 0.012, 0.022, 0.85, 0.95, 1.0, (0.55 + n.glow * 0.9) * pulse, 0);
          }
        } else if (n.type === 'cylinder') {
          // Rotary Encoder Knob — cylindrical anodized metal dial
          n.spin += dt * (isH ? 3.5 : 0.4);
          cyl(n.wx, n.wy - 0.07, n.wz, 0.34, 0.08, 0.34, 0.16, 0.19, 0.25, 0, 0);
          cyl(n.wx, n.wy + 0.06, n.wz, 0.27, 0.20, 0.27, 0.72, 0.77, 0.84, 0.05, 1);
          box(n.wx + Math.cos(n.spin) * 0.075, n.wy + 0.165, n.wz + Math.sin(n.spin) * 0.075, 0, -n.spin, 0, 0.06, 0.02, 0.024, n.rgb[0], n.rgb[1], n.rgb[2], emBase, 0);
        } else if (n.id === 'plug') {
          // Smart Energy-Metering Plug — matte white socket housing + recessed AC outlet + glowing power ring
          box(n.wx, n.wy, n.wz, 0, 0, 0, 0.28, 0.26, 0.22, 0.92, 0.94, 0.97, 0.03, 4);
          box(n.wx, n.wy, n.wz + 0.105, 0, 0, 0, 0.18, 0.16, 0.03, 0.16, 0.19, 0.24, 0, 0);
          // 2 AC socket pin holes + metallic ground clip
          box(n.wx - 0.042, n.wy, n.wz + 0.122, 0, 0, 0, 0.025, 0.025, 0.015, 0.05, 0.06, 0.08, 0, 0);
          box(n.wx + 0.042, n.wy, n.wz + 0.122, 0, 0, 0, 0.025, 0.025, 0.015, 0.05, 0.06, 0.08, 0, 0);
          // Top status power LED bar (warm red/amber energy metering indicator)
          box(n.wx, n.wy + 0.135, n.wz, 0, 0, 0, 0.14, 0.026, 0.05, n.rgb[0], n.rgb[1], n.rgb[2], emBase + 0.25, 0);
        } else if (n.id === 'door_sensor') {
          // Magnetic Reed Door Sensor — 2-piece white sensor + magnet bar
          box(n.wx, n.wy, n.wz, 0, 0, 0, 0.10, 0.24, 0.12, 0.93, 0.95, 0.98, 0.03, 4);
          box(n.wx, n.wy, n.wz + 0.11, 0, 0, 0, 0.07, 0.16, 0.065, 0.85, 0.88, 0.92, 0.02, 4);
          box(n.wx - 0.052, n.wy + 0.07, n.wz, 0, 0, 0, 0.016, 0.036, 0.036, n.rgb[0], n.rgb[1], n.rgb[2], emBase + 0.35, 0);
        } else {
          // Generic Compact IoT Module
          const sc = Math.max(0.24, n.size);
          box(n.wx, n.wy, n.wz, 0, t * 0.5 + n.idx, 0, sc, sc, sc, 0.84, 0.88, 0.93, 0.06, 1);
          box(n.wx, n.wy + sc * 0.55, n.wz, 0, t + n.idx, 0, sc * 0.55, sc * 0.22, sc * 0.55, n.rgb[0], n.rgb[1], n.rgb[2], emBase, 0);
        }
      }

      // Live 3D Bézier MQTT/Wi-Fi telemetry packets with 3-step glowing comet trail & arrival ripple
      for (let i = homePackets.length - 1; i >= 0; i--) {
        const pk = homePackets[i];
        pk.t += dt * pk.speed;
        if (pk.t >= 1) {
          pk.b.vel += 3.2; pk.b.glow = 1.0;
          if (!tvTour.active && homeRings.length < 6) {
            homeRings.push({ x: pk.b.wx, y: Math.max(0.06, pk.b.wy - yFloor), z: pk.b.wz, r: 0.10, life: 0.72 });
          }
          homePackets.splice(i, 1);
          continue;
        }
        if (!tvTour.active) {
          const cx = (pk.a.wx + pk.b.wx) * 0.5;
          const cy = Math.max(pk.a.wy, pk.b.wy) + 1.15;
          const cz = (pk.a.wz + pk.b.wz) * 0.5;
          for (let seg = 0; seg < 4; seg++) {
            const stT = pk.t - seg * 0.042;
            if (stT < 0) continue;
            const u = 1 - stT, tt = stT;
            const px = u * u * pk.a.wx + 2 * u * tt * cx + tt * tt * pk.b.wx;
            const py = u * u * pk.a.wy + 2 * u * tt * cy + tt * tt * pk.b.wy;
            const pz = u * u * pk.a.wz + 2 * u * tt * cz + tt * tt * pk.b.wz;
            const sz = 0.135 * (1 - seg * 0.20);
            const em = 1.48 * (1 - seg * 0.24);
            box(px, py, pz, t * 5 + seg, t * 6, 0, sz, sz, sz, pk.col[0], pk.col[1], pk.col[2], em, 0);
          }
        }
      }

      // Expanding 3D RF broadcast rings
      for (let i = homeRings.length - 1; i >= 0; i--) {
        const rg = homeRings[i];
        rg.r += dt * 4.8;
        rg.life -= dt * 1.3;
        if (rg.life <= 0) { homeRings.splice(i, 1); continue; }
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2 + t;
          box(rg.x + Math.cos(a) * rg.r, yFloor + rg.y, rg.z + Math.sin(a) * rg.r, 0, -a, 0, 0.07, 0.05, 0.36 * rg.life, 0.05, 0.92, 0.68, rg.life * 1.4, 0);
        }
      }
    }

    // >>> STAGE 1 (Y = -24): 2024 A.RM.I — DISTRIBUTED AI PERIMETER SURVEILLANCE <<<
    if (st.chapter === 1) {
      const y1 = STAGE_Y[1];
      const bh = st.planeHit;
      // Tactical perimeter ring markers (minimalist floating radar arcs, no bulky floor plane)
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2 + t * 0.08;
        box(Math.cos(a) * 3.95, y1 - 0.12, Math.sin(a) * 3.95, 0, -a, 0, 0.04, 0.03, 0.52, 0.05, 0.85, 0.62, 0.22, 0);
      }
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2 - t * 0.12;
        box(Math.cos(a) * 2.05, y1 - 0.12, Math.sin(a) * 2.05, 0, -a, 0, 0.035, 0.025, 0.45, 0.24, 0.65, 0.98, 0.18, 0);
      }

      for (const n of armiNodes) {
        const isH = (st.hovArmi === n);
        let tgtLift = isH ? 0.42 : 0;
        if (bh && n.ring > 0) {
          const d = Math.hypot(bh[0] - n.bx, bh[1] - n.bz);
          if (d < 1.35) {
            const f = 1 - d / 1.35;
            tgtLift = Math.max(tgtLift, f * f * 0.32);
            n.alert = Math.max(n.alert, f * 0.75);
          }
        }
        if (isH && t - n.lastPop > 0.3) { n.lastPop = t; playNote(n.id); }
        n.vel += (tgtLift - n.lift) * 90 * dt;
        n.vel *= damp;
        n.lift += n.vel * dt;
        n.alert = Math.max(isH ? 1.0 : 0, n.alert - dt * 1.6);

        const bob = Math.sin(t * 1.5 + n.id * 0.8) * 0.06;
        n.wx = n.bx; n.wy = y1 + n.by + n.lift + bob; n.wz = n.bz;

        if (n.ring === 0) {
          // Central Command Hub (STM32 Master)
          box(n.wx, n.wy - 0.24, n.wz, 0, t * 0.3, 0, 1.25, 0.14, 1.25, 0.18, 0.22, 0.30, 0.04, 1);
          box(n.wx, n.wy, n.wz, 0, -t * 0.45, 0, 0.86, 0.42, 0.86, 0.12, 0.17, 0.24, 0.08, 0);
          box(n.wx, n.wy + 0.30, n.wz, 0, t * 1.2, 0, 0.48, 0.18, 0.48, 0.04 + n.alert * 0.9, 0.90 - n.alert * 0.5, 0.68 - n.alert * 0.45, 0.72 + n.alert * 0.85, 0);
        } else {
          // Perimeter / Relay STM32 + Cube.AI Sensor Node with cursor-tracking optical turret
          let ty = Math.atan2(-n.bx, -n.bz) + Math.sin(t * 0.9 + n.id) * 0.45;
          let tp = 0.08;
          if (bh) {
            ty = Math.atan2(bh[0] - n.wx, bh[1] - n.wz);
            tp = Math.max(-0.32, Math.min(0.4, 0.2 - Math.hypot(bh[0] - n.wx, bh[1] - n.wz) * 0.06));
          }
          n.yaw += (ty - n.yaw) * (1 - Math.exp(-dt * 9));
          n.pitch += (tp - n.pitch) * (1 - Math.exp(-dt * 9));
          const sc = n.ring === 1 ? 0.52 : 0.44;
          // Base chassis
          box(n.wx, n.wy - 0.18, n.wz, 0, 0, 0, sc * 1.15, 0.16, sc * 1.15, 0.20, 0.24, 0.32, 0, 0);
          // Metallic optical turret head
          box(n.wx, n.wy + 0.05, n.wz, n.pitch, n.yaw, 0, sc * 0.85, sc * 0.68, sc * 0.85, 0.82, 0.86, 0.92, n.alert * 0.2, 1);
          // Glowing AI camera lens (calm mint/blue -> alert red-amber)
          const cr = n.alert > 0.25 ? 1.0 : (n.ring === 1 ? 0.22 : 0.05);
          const cg = n.alert > 0.25 ? 0.34 : (n.ring === 1 ? 0.72 : 0.90);
          const cb = n.alert > 0.25 ? 0.18 : (n.ring === 1 ? 1.0 : 0.68);
          box(n.wx + Math.sin(n.yaw) * sc * 0.46, n.wy + 0.05, n.wz + Math.cos(n.yaw) * sc * 0.46, n.pitch, n.yaw, 0, sc * 0.42, sc * 0.36, 0.09, cr, cg, cb, 0.65 + n.alert * 0.9, 0);
        }
      }

      // Live A.RM.I Alert Packets
      for (let i = armiPackets.length - 1; i >= 0; i--) {
        const pk = armiPackets[i];
        pk.t += dt * pk.speed;
        if (pk.t >= 1) {
          pk.b.vel += 4.2; pk.b.alert = 1.0; pk.b.rx++;
          if (pk.hopsLeft > 0 && pk.b.id !== 0) fireArmiAlert(pk.b.id, 0, 0);
          armiPackets.splice(i, 1);
          continue;
        }
        const u = 1 - pk.t, tt = pk.t;
        const cx = (pk.a.wx + pk.b.wx) * 0.5;
        const cy = Math.max(pk.a.wy, pk.b.wy) + 1.15;
        const cz = (pk.a.wz + pk.b.wz) * 0.5;
        box(
          u * u * pk.a.wx + 2 * u * tt * cx + tt * tt * pk.b.wx,
          u * u * pk.a.wy + 2 * u * tt * cy + tt * tt * pk.b.wy,
          u * u * pk.a.wz + 2 * u * tt * cz + tt * tt * pk.b.wz,
          t * 6, t * 7, 0, 0.16, 0.16, 0.16, pk.col[0], pk.col[1], pk.col[2], 1.45, 0
        );
      }

      // Expanding A.RM.I Radar / Alert Rings
      for (let i = armiRings.length - 1; i >= 0; i--) {
        const rg = armiRings[i];
        rg.r += dt * 5.2; rg.life -= dt * 1.25;
        if (rg.life <= 0) { armiRings.splice(i, 1); continue; }
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2 + t;
          box(rg.x + Math.cos(a) * rg.r, y1 + rg.y, rg.z + Math.sin(a) * rg.r, 0, -a, 0, 0.08, 0.05, 0.42 * rg.life, 1.0, 0.36, 0.22, rg.life * 1.4, 0);
        }
      }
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
    if (nCyl > 0 || nDome > 0) {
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
