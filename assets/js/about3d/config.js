// about3d/config.js — Feature Flags, Stage Metadata, Floorplan Constants & Fallback IoT Nodes
(function (A3D) {
  'use strict';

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
    { id: 'plug', name: '스마트 플러그', desc: '안방: 무드등에 연결된 전력량 측정 스마트 플러그.', pos: [5.90, 0.67, 1.32], color: '0xff4444', size: 0.9, type: 'box', link: 'https://blog.naver.com/teddy_02/224187351377' },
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


  const STAGE_Y = [0, -24];
  const HOME_SCALE = 0.42;
  const ROOMS = [
    { name: '주방', col: [0.95, 0.72, 0.34], x: -3, z: -5, w: 10, d: 6 },
    { name: '작은방', col: [0.92, 0.46, 0.48], x: 5, z: -5, w: 6, d: 6 },
    { name: '거실', col: [0.16, 0.82, 0.62], x: -3.45, z: 3, w: 9.1, d: 10 },
    { name: '거실 장식장', col: [0.16, 0.82, 0.62], x: 4.55, z: -0.5, w: 6.9, d: 3 },
    { name: '안방', col: [0.34, 0.68, 0.96], x: 4.55, z: 4.5, w: 6.9, d: 7 }
  ];

  // Real Roborock S8MaxV Ultra living-room cleaning path (in room coords):
  // 1) Outer perimeter lap around the living room, then 2) interior boustrophedon (ㄹ-shape)
  // along the oak wood floor grain direction (X-axis). Mirrored Cycle A (CCW + N→S) and
  // Cycle B (CW + S→N) connect with exact 90° turns and zero 180° reversals or backtracking.
  const VAC_PATH = [
    // --- Cycle A: Outer perimeter (CCW: West → South → East → North) ---
    [-6.45, -1.25], [-6.45, 6.45], [-1.20, 6.45], [-1.20, -1.25], [-5.40, -1.25],
    // --- Cycle A: Interior ㄹ-shape along wood plank grain (X-axis, North → South) ---
    [-5.40, -0.15], [-2.25, -0.15],
    [-2.25, 0.95],  [-5.40, 0.95],
    [-5.40, 2.05],  [-2.25, 2.05],
    [-2.25, 3.15],  [-5.40, 3.15],
    [-5.40, 4.25],  [-2.25, 4.25],
    [-2.25, 5.35],  [-5.40, 5.35],
    // Exit to SW corner for Cycle B (two 90° turns)
    [-5.40, 6.45],

    // --- Cycle B: Outer perimeter (CW: West → North → East → South) ---
    [-6.45, 6.45], [-6.45, -1.25], [-1.20, -1.25], [-1.20, 6.45], [-5.40, 6.45],
    // --- Cycle B: Interior ㄹ-shape along wood plank grain (X-axis, South → North) ---
    [-5.40, 5.35],  [-2.25, 5.35],
    [-2.25, 4.25],  [-5.40, 4.25],
    [-5.40, 3.15],  [-2.25, 3.15],
    [-2.25, 2.05],  [-5.40, 2.05],
    [-5.40, 0.95],  [-2.25, 0.95],
    [-2.25, -0.15], [-5.40, -0.15],
    // Exit to NW corner for Cycle A (two 90° turns)
    [-5.40, -1.25]
  ];

  Object.assign(A3D, {
    ENABLE_TV_MC_HOTBAR,
    CHAPTERS,
    FALLBACK_NODES,
    STAGE_Y,
    HOME_SCALE,
    ROOMS,
    VAC_PATH
  });
})(window.About3D = window.About3D || {});
