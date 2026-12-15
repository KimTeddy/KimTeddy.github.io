// about3d/scene-home.js — Stage 00: Smart Home 3D Floorplan, Interior Furniture & 17 IoT Hardware Nodes
(function (A3D) {
  'use strict';

  A3D.renderHomeStage = function renderHomeStage(ctx) {
    const {
      st, dt, t, damp, STAGE_Y, HOME_SCALE, ROOMS, VAC_PATH,
      vacState, cabinetDoor, homeNodes, homePackets, homeRings, tvTour,
      box, cyl, dome, curtain, addVerandaWindow, fireHomePacket, syncHaUI, playNote
    } = ctx;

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

      // Living room veranda curved pleated linen curtains + slim brushed aluminum curtain rail
      const curZ = 7.45 * S;
      box(-3.45 * S, yFloor + 1.185, curZ, 0, 0, 0, 7.95 * S, 0.026, 0.036, 0.78, 0.80, 0.84, 0, 1);
      if (curtain) {
        const curW = 1.48 * S, curH = 1.15, curD = 0.22;
        const cR = 0.89 + lm * 0.05, cG = 0.86 + lm * 0.05, cB = 0.80 + lm * 0.05;
        curtain(-6.68 * S, yFloor + 0.59, curZ, curW, curH, curD, cR, cG, cB, 0, 0);
        curtain(-0.22 * S, yFloor + 0.59, curZ, curW, curH, curD, cR, cG, cB, 0, 0);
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
      // Nightstand + warm bedside lamp (powered via the bedroom smart plug)
      const plugNode = homeNodes.find((n) => n.id === 'plug');
      const lampOn = !plugNode || plugNode.active;
      const lampGlow = plugNode ? plugNode.glow : 0;
      const nsX = 7.05 * S, nsZ = 2.65 * S;
      box(nsX, yFloor + 0.18, nsZ, 0, 0, 0, 0.36, 0.34, 0.36, 0.32, 0.23, 0.16, 0, 5);
      cyl(nsX, yFloor + 0.40, nsZ, 0.09, 0.10, 0.09, 0.68, 0.72, 0.78, 0, 1);
      cyl(nsX, yFloor + 0.50, nsZ, 0.20, 0.14, 0.20,
        lampOn ? 1.0 : 0.72, lampOn ? 0.86 : 0.68, lampOn ? 0.64 : 0.62,
        lampOn ? (0.42 + lampGlow * 0.28) : 0.0, 0);

      // Master Bedroom 2-gang wall AC outlet on North wall next to nightstand (right socket hosts smart plug)
      const outX = 5.90 * S, outY = yFloor + 0.67 * S, outWallZ = 1.0 * S + hIn;
      const plateX = outX - 0.08;
      box(plateX, outY, outWallZ + 0.006, 0, 0, 0, 0.36, 0.22, 0.012, 0.72, 0.75, 0.80, 0, 1); // Subtle metallic outer trim
      box(plateX, outY, outWallZ + 0.014, 0, 0, 0, 0.34, 0.20, 0.028, 0.95, 0.96, 0.98, 0, 4); // Matte white 2-gang faceplate
      // Left spare Korean recessed AC socket (clearly identifies the wall outlet)
      const sockLX = outX - 0.162;
      box(sockLX, outY, outWallZ + 0.022, 0, 0, 0, 0.112, 0.112, 0.018, 0.22, 0.25, 0.30, 0, 0); // Recessed well
      box(sockLX, outY, outWallZ + 0.028, 0, 0, 0, 0.092, 0.092, 0.010, 0.82, 0.84, 0.88, 0, 4); // Inner socket face
      box(sockLX - 0.022, outY, outWallZ + 0.031, 0, 0, 0, 0.018, 0.018, 0.012, 0.05, 0.06, 0.08, 0, 0); // Pin hole L
      box(sockLX + 0.022, outY, outWallZ + 0.031, 0, 0, 0, 0.018, 0.018, 0.012, 0.05, 0.06, 0.08, 0, 0); // Pin hole R
      box(sockLX, outY + 0.044, outWallZ + 0.030, 0, 0, 0, 0.016, 0.014, 0.014, 0.76, 0.72, 0.56, 0, 1); // Ground clip top
      box(sockLX, outY - 0.044, outWallZ + 0.030, 0, 0, 0, 0.016, 0.014, 0.014, 0.76, 0.72, 0.56, 0, 1); // Ground clip bot
      // Right socket recess (occupied by the smart plug)
      box(outX, outY, outWallZ + 0.022, 0, 0, 0, 0.112, 0.112, 0.018, 0.22, 0.25, 0.30, 0, 0);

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

        const isGrounded = n.id === 'robot_vacuum' || n.id === 'nest_mini_living' || n.id === 'plug';
        const layerOff = n.isCeiling ? yCeilOff : (isGrounded ? 0 : yMidOff);
        const bob = (n.isCeiling || isGrounded) ? 0 : Math.sin(t * 2.2 + n.idx * 0.7) * 0.04;
        const tvClearLift = n.id === 'server'
          ? tvTour.mix * 3.4
          : (n.id === 'nest_mini_living' ? (0.034 - n.by) * tvTour.mix : 0);
        n.wx = n.bx;
        n.wy = (n.id === 'robot_vacuum' ? yFloor + 0.004 : yFloor + n.by) + layerOff + (n.id === 'plug' ? 0 : n.lift) + bob + tvClearLift;
        n.wz = n.bz + (n.id === 'plug' ? n.lift * 0.14 : 0);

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
          // Roborock S8MaxV Ultra — grounded on floor, outer perimeter lap + wood-grain X-axis ㄹ-shape fill
          const vacSpeed = (isH || isSel) ? 0 : 0.52;
          vacState.dist += dt * vacSpeed;
          let pA = VAC_PATH[vacState.seg];
          let pB = VAC_PATH[(vacState.seg + 1) % VAC_PATH.length];
          let segDx = (pB[0] - pA[0]) * HOME_SCALE;
          let segDz = (pB[1] - pA[1]) * HOME_SCALE;
          let segLen = Math.hypot(segDx, segDz) || 1;
          while (vacState.dist >= segLen) {
            vacState.dist -= segLen;
            vacState.seg = (vacState.seg + 1) % VAC_PATH.length;
            pA = VAC_PATH[vacState.seg];
            pB = VAC_PATH[(vacState.seg + 1) % VAC_PATH.length];
            segDx = (pB[0] - pA[0]) * HOME_SCALE;
            segDz = (pB[1] - pA[1]) * HOME_SCALE;
            segLen = Math.hypot(segDx, segDz) || 1;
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
          // Smart Energy-Metering Plug seated in bedroom wall outlet + connected mood-lamp AC plug & power cord
          // Rear metallic AC prongs (seated into wall outlet; subtly visible when hovered)
          box(n.wx - 0.022, n.wy, n.wz - 0.082, 0, 0, 0, 0.014, 0.014, 0.052, 0.78, 0.82, 0.87, 0, 1);
          box(n.wx + 0.022, n.wy, n.wz - 0.082, 0, 0, 0, 0.014, 0.014, 0.052, 0.78, 0.82, 0.87, 0, 1);
          // Matte white smart plug housing + recessed front socket face
          box(n.wx, n.wy, n.wz, 0, 0, 0, 0.175, 0.175, 0.135, 0.93, 0.95, 0.98, 0.03, 4);
          box(n.wx, n.wy, n.wz + 0.066, 0, 0, 0, 0.115, 0.115, 0.018, 0.16, 0.19, 0.24, 0, 0);
          // Top & front-top glowing energy-metering status LEDs
          box(n.wx, n.wy + 0.092, n.wz + 0.015, 0, 0, 0, 0.095, 0.022, 0.036, n.rgb[0], n.rgb[1], n.rgb[2], emBase + 0.35, 0);
          box(n.wx, n.wy + 0.068, n.wz + 0.070, 0, 0, 0, 0.028, 0.022, 0.014, n.rgb[0], n.rgb[1], n.rgb[2], emBase + 0.35, 0);

          // Bedside Mood Lamp AC Plug inserted into the front of the smart plug
          box(n.wx, n.wy, n.wz + 0.064, 0, 0, 0, 0.098, 0.098, 0.014, 0.34, 0.38, 0.44, 0, 1); // Plug collar ring
          box(n.wx, n.wy, n.wz + 0.090, 0, 0, 0, 0.090, 0.090, 0.060, 0.14, 0.16, 0.20, 0, 0); // Molded dark AC plug head
          box(n.wx, n.wy - 0.048, n.wz + 0.106, 0, 0, 0, 0.042, 0.056, 0.042, 0.12, 0.14, 0.18, 0, 0); // Downward strain-relief boot

          // Smooth curved dark power cord running from the lamp plug → floor → nightstand side → bedside mood lamp base
          const cordPts = [
            [n.wx,         n.wy - 0.068,   n.wz + 0.106],
            [n.wx + 0.018, yFloor + 0.140, n.wz + 0.114],
            [n.wx + 0.058, yFloor + 0.062, n.wz + 0.128],
            [n.wx + 0.118, yFloor + 0.020, 0.720],
            [2.675,        yFloor + 0.014, 0.795],
            [2.735,        yFloor + 0.014, 0.895],
            [2.756,        yFloor + 0.032, 0.990],
            [2.756,        yFloor + 0.135, 1.028],
            [2.756,        yFloor + 0.265, 1.055],
            [2.760,        yFloor + 0.360, 1.074],
            [2.808,        yFloor + 0.366, 1.088],
            [2.875,        yFloor + 0.366, 1.102],
            [nsX - 0.036,  yFloor + 0.366, nsZ]
          ];
          const cordT = 0.022;
          for (let ci = 0; ci < cordPts.length - 1; ci++) {
            const p0 = cordPts[ci], p1 = cordPts[ci + 1];
            const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
            const len = Math.hypot(dx, dy, dz);
            if (len < 0.001) continue;
            const horiz = Math.hypot(dx, dz);
            const ry = Math.atan2(dx, dz);
            const rx = -Math.atan2(dy, horiz);
            box(
              (p0[0] + p1[0]) * 0.5,
              (p0[1] + p1[1]) * 0.5,
              (p0[2] + p1[2]) * 0.5,
              rx, ry, 0,
              cordT, cordT, len + cordT * 0.55,
              0.12, 0.14, 0.18, 0, 0
            );
          }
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

  };
})(window.About3D = window.About3D || {});
