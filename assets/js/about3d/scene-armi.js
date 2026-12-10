// about3d/scene-armi.js — Stage 01: A.RM.I Distributed AI Perimeter Surveillance 3D Scene
(function (A3D) {
  'use strict';

  A3D.renderArmiStage = function renderArmiStage(ctx) {
    const {
      st, dt, t, damp, STAGE_Y, armiNodes, armiPackets, armiRings,
      box, fireArmiAlert, playNote
    } = ctx;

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

  };
})(window.About3D = window.About3D || {});
