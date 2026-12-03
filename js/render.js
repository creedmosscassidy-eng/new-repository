'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Rendering: glossy toy tanks ----------
function layer(X, Y, z, ang, f) { ctx.save(); ctx.translate(X, Y - z); ctx.rotate(ang); f(); ctx.restore(); }

function drawTankShadow(t) {
  ctx.save(); ctx.translate(t.x + 6, t.y + 7); ctx.rotate(t.body);
  ctx.fillStyle = 'rgba(70,45,20,.16)'; rr(ctx, -23, -20, 46, 40, 12); ctx.fill();
  ctx.fillStyle = 'rgba(70,45,20,.2)'; rr(ctx, -20, -17, 40, 34, 9); ctx.fill();
  ctx.restore();
}

// Light comes from the top of the screen (a touch to the left, like the turret dome's shine), whichever way a tank
// faces. Parts drawn in the tank's rotated space work out where that light falls with these.
const LIGHT_X = -0.29, LIGHT_Y = -0.96;   // screen direction towards the light
const toLocal = (x, y, a) => [x * Math.cos(a) + y * Math.sin(a), -x * Math.sin(a) + y * Math.cos(a)];
// how much a side whose outward direction is (nx, ny) in the tank's rotated space faces the light: 0..1
const litSide = (nx, ny, a) => Math.max(0, (nx * Math.cos(a) - ny * Math.sin(a)) * LIGHT_X + (nx * Math.sin(a) + ny * Math.cos(a)) * LIGHT_Y);
function drawTank(t) {
  if (t.hidden) return;   // the boss before it lands
  const shk = t.dyingT !== undefined ? 1.2 + 2.5 * Math.min(1, t.dyingT / BOSS.deathShake) : 0;   // the boss shakes as it dies (tank units, drawn 4x)
  const c = t.cfg, col = c.color, X = t.x + (shk ? (rand() - 0.5) * shk * 4 : 0), Y = t.y + (shk ? (rand() - 0.5) * shk * 4 : 0), B = t.body, T = t.turret;
  let alpha = 1;
  // Phantom: completely invisible until it fires or lays a mine, then fades back out
  // Phantom: visible during the mission intro, invisible once play starts. Only its tracks, shots and mines show.
  // (Frozen in the lab, or with "Show stealth tanks" on in Tank debug, it is drawn see-through.)
  if (c.stealth && (state === 'play' || (mp.active && mp.phase === 'fight'))) {
    if (freezeAI || showStealth) alpha = 0.35;
    else {   // a faint shimmer when it gets close to you, so it's scary but not unbeatable
      const d = !mp.active && player && player.alive ? dist(t, player) : Infinity;
      if (d >= PHANTOM_SHIMMER_R) return;
      alpha = (1 - d / PHANTOM_SHIMMER_R) * 0.3 * (0.75 + 0.25 * Math.sin(gameTime * 14));
    }
  }
  ctx.save(); ctx.globalAlpha = alpha;
  if (c.scale) { ctx.translate(X, Y); ctx.scale(c.scale, c.scale); ctx.translate(-X, -Y); }   // the Taser is a smaller tank
  if (c.boss && t.phase2) {   // rage: a pulsing red aura round it from the start of phase 2 to the end
    const p = 0.85 + 0.15 * Math.sin(gameTime * 4), g = ctx.createRadialGradient(X, Y, 8, X, Y, 34 * p);
    g.addColorStop(0, 'rgba(255,40,20,.45)'); g.addColorStop(0.6, 'rgba(230,30,20,.25)'); g.addColorStop(1, 'rgba(200,20,10,0)');
    ctx.fillStyle = g; circ(ctx, X, Y, 34 * p); ctx.fill();
    if (t.invulnT > 0 && t.dyingT === undefined && rand() < 0.7) {   // steam pouring off it while it rages
      const a = rand() * 6.283, r = 60 + rand() * 30;
      puff(t.x + Math.cos(a) * r, t.y + Math.sin(a) * r * 0.8, 1, '#f4f1ec', 25, 1 + rand() * 0.6, 7 + rand() * 5, { z: 20 + rand() * 30, grow: 22, vz: 45 + rand() * 30 });
    }
  }
  drawTankShadow(t);
  const dark = shade(col, -0.5), mid = shade(col, -0.3);
  if (c.boss) ctx.translate(0, BOSS.drop);   // the boss has no treads: everything above sits lower, hull on the sand
  else {
  // treads: rubbery sides then animated top with wheels
    for (let z = 0; z < 7; z += 1) layer(X, Y, z, B, () => { ctx.fillStyle = z < 2 ? '#15181c' : '#22262c'; rr(ctx, -20, -17, 40, 10, 5); ctx.fill(); rr(ctx, -20, 7, 40, 10, 5); ctx.fill(); });
    layer(X, Y, 7, B, () => {
      ctx.fillStyle = '#3a4149'; rr(ctx, -20, -17, 40, 10, 5); ctx.fill(); rr(ctx, -20, 7, 40, 10, 5); ctx.fill();
      ctx.fillStyle = '#2a2f35'; const ph = ((t.trackPhase % 5) + 5) % 5;
      for (let i = -18 + ph; i < 18; i += 5) { ctx.fillRect(i, -16, 1.6, 8); ctx.fillRect(i, 8, 1.6, 8); }
      const tUp = litSide(0, -1, B), tDown = litSide(0, 1, B);   // tread shine on the edge facing the light
      if (tUp) { ctx.fillStyle = `rgba(255,255,255,${0.12 * tUp})`; rr(ctx, -18, -16.5, 36, 2, 1); ctx.fill(); rr(ctx, -18, 7.5, 36, 2, 1); ctx.fill(); }
      if (tDown) { ctx.fillStyle = `rgba(255,255,255,${0.12 * tDown})`; rr(ctx, -18, -10.5, 36, 2, 1); ctx.fill(); rr(ctx, -18, 13.5, 36, 2, 1); ctx.fill(); }
    });
  }
  // hull: extruded box
  for (let z = 6; z < 13; z += 1) layer(X, Y, z, B, () => { ctx.fillStyle = z < 8 ? dark : mid; rr(ctx, -16, -12, 32, 24, 6); ctx.fill(); });
  layer(X, Y, 13, B, () => {
    const [lx, ly] = toLocal(LIGHT_X * 18, LIGHT_Y * 18, B);   // bright on the side towards the light, whatever the hull's angle
    const g = ctx.createLinearGradient(lx, ly, -lx, -ly); g.addColorStop(0, shade(col, 0.35)); g.addColorStop(0.5, col); g.addColorStop(1, shade(col, -0.12));
    ctx.fillStyle = g; rr(ctx, -16, -12, 32, 24, 6); ctx.fill();
    cosPaint(t, 'hull');
    ctx.strokeStyle = shade(col, -0.28); ctx.lineWidth = 1.2; rr(ctx, -12, -8.5, 24, 17, 4); ctx.stroke();
    ctx.fillStyle = shade(col, -0.18); rr(ctx, 11, -9, 4, 18, 2); ctx.fill();               // front plate
    ctx.fillStyle = shade(col, -0.35); rr(ctx, -15, -5, 3, 10, 1.5); ctx.fill();            // rear vent
    for (const [nx, ny, x, y, w, h] of [[0, -1, -13, -11, 24, 2.4], [0, 1, -13, 8.6, 24, 2.4], [1, 0, 13.2, -8, 2, 16], [-1, 0, -15.2, -8, 2, 16]]) {   // gloss on the edges facing the light
      const k = litSide(nx, ny, B); if (k > 0.05) { ctx.fillStyle = `rgba(255,255,255,${0.45 * k})`; rr(ctx, x, y, w, h, 1.2); ctx.fill(); }
    }
    ctx.fillStyle = shade(col, -0.3); for (const [rx, ry] of [[-12, -9], [-12, 9], [9, -9], [9, 9]]) { circ(ctx, rx, ry, 1.2); ctx.fill(); }
  });
  const rec = t.recoil * 3.5, bl = c.weapon === 'rail' ? 32 : c.rocket ? 25 : 22;   // barrel length (to the muzzle)
  const drawBarrel = () => {
    if (c.weapon === 'none') return;   // Kamikaze: no gun
    if (c.rocket) { drawLauncher(); return; }
    if (c.weapon === 'taser') { drawProngs(); return; }
    if (c.cannon) { drawTankCannon(); return; }
    for (let z = 14; z < 18; z += 1) layer(X, Y, z, T, () => {   // the barrel's shaded underside (a stack of layers under the top)
      ctx.fillStyle = shade(col, -0.55); rr(ctx, 4 - rec, -3.3, bl, 6.6, 3.3); ctx.fill();
      if (c.weapon === 'rail' && t.heat > 0) { ctx.fillStyle = `rgba(170,70,20,${0.6 * t.heat})`; rr(ctx, bl - rec, -3.3, 4, 6.6, 2); ctx.fill(); }   // railgun overheat: a slight, shaded glow under the hot tip
    });
    layer(X, Y, 18, T, () => {
      const f = (Math.sin(T)) * LIGHT_X - Math.cos(T) * LIGHT_Y, sd = f >= 0 ? 1 : -1;   // which side of the barrel faces the light
      const g = ctx.createLinearGradient(0, -3.3 * sd, 0, 3.3 * sd); g.addColorStop(0, shade(col, 0.2)); g.addColorStop(1, shade(col, -0.35));
      ctx.fillStyle = g; rr(ctx, 4 - rec, -3.3, bl, 6.6, 3.3); ctx.fill();
      ctx.fillStyle = shade(col, -0.45); rr(ctx, bl - rec, -4.3, 5, 8.6, 2); ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${0.5 * (0.4 + 0.6 * Math.abs(f))})`; rr(ctx, 7 - rec, sd > 0 ? -2.4 : 1, bl - 7, 1.4, 0.7); ctx.fill();
      if (c.weapon === 'rail') {   // glowing coils, brighter while it's locked on
        const hot = t.rail ? (t.rail.phase === 'beam' ? 1 : 0.5 + 0.5 * Math.sin(gameTime * 20)) : 0.35;
        ctx.fillStyle = `rgba(160,245,255,${0.35 + 0.65 * hot})`; for (const cx of [10, 17, 24]) { rr(ctx, cx - rec, -3.9, 2.4, 7.8, 1); ctx.fill(); }
        const h = t.heat || 0;
        if (h > 0) {   // overheated after a shot: flat orange rings and tip, fading back into their own colours as it cools
          ctx.fillStyle = `rgba(255,140,40,${h})`;
          for (const cx of [10, 17, 24]) { rr(ctx, cx - rec, -3.9, 2.4, 7.8, 1); ctx.fill(); }
          ctx.fillStyle = `rgba(215,98,28,${h})`; rr(ctx, bl - rec, -4.3, 5, 8.6, 2); ctx.fill();   // the tip: just the muzzle piece, a deeper orange (the muzzle is darker than the rings)
        }
      }
    });
    if (t.windup > 0) layer(X, Y, 18, T, () => {   // rocket wind-up: a glow that grows at the muzzle
      const k = 1 - t.windup / ROCKET_WINDUP;
      ctx.fillStyle = `rgba(255,90,40,${0.3 + 0.5 * k})`; circ(ctx, bl + 5 - rec, 0, 3 + 6 * k); ctx.fill();
      ctx.fillStyle = `rgba(255,240,180,${0.5 + 0.5 * k})`; circ(ctx, bl + 5 - rec, 0, 1.5 + 2.5 * k); ctx.fill();
    });
  };
  // Boss hatch: a riveted rim and two half-circle doors (top lit, bottom shaded) meeting in a seam, each with a
  // handle. In phase 2 the doors slide apart (t.hatch 0..1) to show the missile bay.
  const drawHatch = (hx, hy) => {
    const R = 4.6, D = shade(col, -0.22), DD = shade(col, -0.42), L = shade(col, 0.12), o = clamp(t.hatch || 0, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,.25)'; circ(ctx, hx + 0.4, hy + 0.8, R + 1.3); ctx.fill();
    ctx.fillStyle = DD; circ(ctx, hx, hy, R + 1.2); ctx.fill();
    ctx.fillStyle = '#140b08'; circ(ctx, hx, hy, R); ctx.fill();                                              // the bay underneath
    if (o > 0) { ctx.fillStyle = `rgba(255,120,40,${0.25 * o})`; circ(ctx, hx, hy, R * 0.7); ctx.fill(); }  // glow from inside
    ctx.save(); ctx.beginPath(); circ(ctx, hx, hy, R + 0.05); ctx.clip();                                    // doors slide under the rim
    for (const s of [-1, 1]) {   // s=-1 top door, s=1 bottom door
      const dy = s * o * R * 1.05;
      ctx.beginPath(); ctx.arc(hx, hy + dy, R, s < 0 ? Math.PI : 0, s < 0 ? Math.PI * 2 : Math.PI); ctx.closePath(); ctx.fillStyle = s < 0 ? L : D; ctx.fill();
      ctx.fillStyle = shade(col, -0.5); rr(ctx, hx - 1.4, hy + dy + s * 2.3 - 0.4, 2.8, 0.8, 0.4); ctx.fill();   // handle
    }
    ctx.restore();
    if (o < 0.05) { ctx.strokeStyle = DD; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(hx - R, hy); ctx.lineTo(hx + R, hy); ctx.stroke(); }   // seam
    ctx.fillStyle = shade(col, 0.25); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; circ(ctx, hx + Math.cos(a) * (R + 0.6), hy + Math.sin(a) * (R + 0.6), 0.3); ctx.fill(); }   // rivets
  };
  // Boss cannon: wide at the base, narrow at the tip, darker brick than the tank, darkest at the muzzle
  const drawCannon = (a, i) => {
    const BR = c.barrel || '#93402e', MZ = c.muzzle || '#6a2a1e', x0 = 10, x1 = BOSS.tip - 2 - rec * 0.6, w0 = 2.4, w1 = 2.4, rw = 3.1;   // straight tubes; rw: the rim round the base (neighbours' rims just miss)
    const tube = () => { ctx.beginPath(); ctx.moveTo(x0, -w0); ctx.lineTo(x1 + 2, -w1); ctx.lineTo(x1 + 2, w1); ctx.lineTo(x0, w0); ctx.closePath(); };   // runs under the muzzle, so a curved joint shows barrel behind it
    const rim = () => rr(ctx, x0 - 0.5, -rw, 2.6, rw * 2, 0.9);   // collar where the cannon joins the tank
    const away = Math.max(0, -Math.sin(a)), my = w1 + 0.8;
    const muzzle = () => {   // pointing away: the joint with the barrel and the front end both curve (one shape, no seam)
      if (away > 0.02) {
        const rx = 0.3 + 1.7 * away, bx = x1 - 1.4, fx = x1 + 2;
        ctx.beginPath(); ctx.moveTo(bx, -my); ctx.lineTo(fx, -my);
        ctx.ellipse(fx, 0, rx, my, 0, -Math.PI / 2, Math.PI / 2);          // front end, bulging outwards
        ctx.lineTo(bx, my);
        ctx.ellipse(bx, 0, rx, my, 0, Math.PI / 2, -Math.PI / 2, true);    // back edge, bowing the same way
        ctx.closePath();
      } else rr(ctx, x1 - 1, -my, 3, my * 2, 1);
    };
    for (let z = 16.5; z < 18; z += 0.75) layer(X, Y, z, a, () => { ctx.fillStyle = shade(BR, -0.4); tube(); ctx.fill(); ctx.fillStyle = shade(MZ, -0.3); rim(); ctx.fill(); });   // underside: dark brick, kept thin (the boss is drawn 4x)
    layer(X, Y, 18, a, () => {
      const f = Math.sin(a) * LIGHT_X - Math.cos(a) * LIGHT_Y, sd = f >= 0 ? 1 : -1;
      const g = ctx.createLinearGradient(0, -w0 * sd, 0, w0 * sd); g.addColorStop(0, shade(BR, 0.18)); g.addColorStop(1, shade(BR, -0.25));
      if (away > 0.02) {   // pointing away: the collar's far half, under the barrel, so the muzzle wraps the barrel end
        const rx = 0.3 + 1.7 * away, bx = x1 - 1.4, fx = x1 + 2;
        ctx.fillStyle = shade(MZ, -0.25); ctx.beginPath(); ctx.moveTo(bx, -my);
        ctx.ellipse(bx, 0, rx, my, 0, -Math.PI / 2, Math.PI / 2, true);    // the joint curve mirrored: bows back towards the tank
        ctx.lineTo(fx, my);
        ctx.ellipse(fx, 0, rx, my, 0, Math.PI / 2, -Math.PI / 2, true);    // filled forward to the front end
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = g; tube(); ctx.fill();
      ctx.fillStyle = MZ; muzzle(); ctx.fill();   // muzzle
      ctx.fillStyle = MZ; rim(); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.18)'; rr(ctx, x0 - 0.3, sd > 0 ? -rw + 0.3 : rw - 1.1, 2.2, 0.8, 0.4); ctx.fill();   // base rim, with a glint
      // The mouth, for the 3D look: face-on when the cannon points down towards you, a sliver side-on, and gone
      // behind the muzzle when it points away. A loaded cannonball sits in it (missing for a moment after firing).
      const face = Math.max(0, Math.sin(a));
      if (face > 0.02) {
        const rx = 0.25 + 1.6 * face, ry = w1 - 0.4, cx = x1 + 2;
        ctx.fillStyle = 'rgba(20,10,6,.85)'; ctx.beginPath(); ctx.ellipse(cx, 0, rx, ry, 0, 0, 6.283); ctx.fill();   // bore
        const loaded = gameTime - ((t.gunAt && t.gunAt[i]) ?? -9) > 0.55;
        if (loaded && face > 0.15) {
          const br = Math.min(rx, ry) * 0.85, [hx, hy] = toLocal(LIGHT_X * br * 0.45, LIGHT_Y * br * 0.45, a);   // shine from the screen's light
          ctx.save(); ctx.beginPath(); ctx.ellipse(cx, 0, rx, ry, 0, 0, 6.283); ctx.clip();
          const bg = ctx.createRadialGradient(cx + hx, hy, 0.1, cx, 0, br * 1.2); bg.addColorStop(0, '#8d8783'); bg.addColorStop(0.5, '#3e3a38'); bg.addColorStop(1, '#151313');
          ctx.fillStyle = bg; ctx.beginPath(); ctx.ellipse(cx, 0, br * Math.min(1, rx / ry + 0.2), br, 0, 0, 6.283); ctx.fill(); ctx.restore();
        }
      }
      // shine along the top edge, starting past the base rim so the two don't overlap
      ctx.strokeStyle = `rgba(255,255,255,${0.35 * (0.4 + 0.6 * Math.abs(f))})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0 + 2.9, (sd > 0 ? -1 : 1) * (w0 - 1.2)); ctx.lineTo(x1 - 2, (sd > 0 ? -1 : 1) * (w1 - 0.9)); ctx.stroke();
    });
  };
  // Cannon tank: the DaVinci's barrel at tank size: a straight tube with a rim at its base and a darker muzzle
  const drawTankCannon = () => {
    const P = { BR: '#3a3a3e', MZ: '#151517', RIM: '#151517', w: 4.8, x0: 6, x1: 19, rw: 6 };   // short and stout, all black
    const x0 = P.x0, x1 = P.x1 - rec, w = P.w;
    const tube = () => { ctx.beginPath(); ctx.rect(x0, -w, x1 + 2 - x0, w * 2); };
    for (let z = 14; z < 18; z += 1) layer(X, Y, z, T, () => { ctx.fillStyle = shade(P.BR, -0.45); tube(); ctx.fill(); ctx.fillStyle = shade(P.MZ, -0.2); rr(ctx, x1 - 1, -w - 1, 3.4, w * 2 + 2, 1); ctx.fill(); });
    layer(X, Y, 18, T, () => {
      const f = Math.sin(T) * LIGHT_X - Math.cos(T) * LIGHT_Y, sd = f >= 0 ? 1 : -1;
      const g = ctx.createLinearGradient(0, -w * sd, 0, w * sd); g.addColorStop(0, shade(P.BR, 0.35)); g.addColorStop(1, shade(P.BR, -0.25));
      ctx.fillStyle = g; tube(); ctx.fill();
      ctx.fillStyle = P.RIM; rr(ctx, x0 - 0.5, -P.rw, 3, P.rw * 2, 1); ctx.fill();                                // base rim
      ctx.fillStyle = P.MZ; rr(ctx, x1 - 1, -w - 1, 3.4, w * 2 + 2, 1); ctx.fill();                                // muzzle
      if (Math.sin(T) > 0.02) { ctx.fillStyle = 'rgba(10,8,8,.9)'; ctx.beginPath(); ctx.ellipse(x1 + 2.3, 0, 0.4 + 1.2 * Math.sin(T), w - 0.6, 0, 0, 6.283); ctx.fill(); }   // bore, facing you
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0 + 3.5, sd > 0 ? -w + 1 : w - 1); ctx.lineTo(x1 - 2, sd > 0 ? -w + 1 : w - 1); ctx.stroke();
    });
  };
  // Taser: two short electrode prongs instead of a barrel, their tips glowing while it zaps
  const drawProngs = () => {
    for (let z = 15; z < 18; z += 1) layer(X, Y, z, T, () => { ctx.fillStyle = shade(col, -0.55); for (const s of [-1, 1]) { rr(ctx, 4, s * 3.2 - 1.4, 16, 2.8, 1.4); ctx.fill(); } });
    layer(X, Y, 18, T, () => {
      for (const s of [-1, 1]) { ctx.fillStyle = shade(col, 0.15); rr(ctx, 4, s * 3.2 - 1.4, 16, 2.8, 1.4); ctx.fill(); }
      const hot = t.zap ? 0.6 + 0.4 * Math.sin(gameTime * 50) : 0.25;
      for (const s of [-1, 1]) {
        if (t.zap) { ctx.fillStyle = 'rgba(140,200,255,.45)'; circ(ctx, 20, s * 3.2, 5.5); ctx.fill(); }
        ctx.fillStyle = `rgba(190,230,255,${0.5 + 0.5 * hot})`; circ(ctx, 20, s * 3.2, 2.4); ctx.fill();
      }
    });
  };
  // Rocket tanks (Lancer, Bastion, Warden): a launcher that flares out into a wide bell mouth, with fins and a marker line
  const drawLauncher = () => {
    const x0 = 3 - rec, L = 25, hb = 3.4, hm = 4.2, hf = 6.4;   // half-widths: base, just before the flare, the bell's lip
    const tube = () => {   // tube outline: slight taper out, then a quick flare into the bell
      ctx.beginPath(); ctx.moveTo(x0 + 1.5, -hb); ctx.lineTo(x0 + L - 7, -hm); ctx.quadraticCurveTo(x0 + L - 2, -hm, x0 + L, -hf);
      ctx.lineTo(x0 + L, hf); ctx.quadraticCurveTo(x0 + L - 2, hm, x0 + L - 7, hm); ctx.lineTo(x0 + 1.5, hb);
      ctx.quadraticCurveTo(x0, hb, x0, 0); ctx.quadraticCurveTo(x0, -hb, x0 + 1.5, -hb); ctx.closePath();
    };
    for (let z = 14; z < 18; z += 1) layer(X, Y, z, T, () => { ctx.fillStyle = shade(col, -0.55); tube(); ctx.fill(); });
    layer(X, Y, 18, T, () => {
      const f = Math.sin(T) * LIGHT_X - Math.cos(T) * LIGHT_Y, sd = f >= 0 ? 1 : -1;   // lit side, as for the round barrel
      ctx.fillStyle = shade(col, -0.4);   // fins, just clear of the turret dome
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x0 + 7, s * hb); ctx.lineTo(x0 + 13, s * 3.7); ctx.lineTo(x0 + 8, s * 7); ctx.closePath(); ctx.fill(); }
      const g = ctx.createLinearGradient(0, -hf * sd, 0, hf * sd); g.addColorStop(0, shade(col, 0.3)); g.addColorStop(0.55, shade(col, -0.05)); g.addColorStop(1, shade(col, -0.4));
      ctx.fillStyle = g; tube(); ctx.fill();
      ctx.strokeStyle = shade(col, -0.45); ctx.lineWidth = 1; tube(); ctx.stroke();
      ctx.fillStyle = '#15181c'; ctx.beginPath(); ctx.ellipse(x0 + L - 0.6, 0, 1.6, hf - 1.4, 0, 0, 6.283); ctx.fill();   // the bell's open mouth
      ctx.fillStyle = shade(col, -0.32); rr(ctx, x0 + 3, -0.8, L - 9, 1.6, 0.8); ctx.fill();   // marker line along the top, a darker shade of the tank
      ctx.fillStyle = `rgba(255,255,255,${0.5 * (0.4 + 0.6 * Math.abs(f))})`; rr(ctx, x0 + 4, sd > 0 ? -hb + 0.9 : hb - 2.3, L - 13, 1.4, 0.7); ctx.fill();
    });
    if (t.windup > 0) layer(X, Y, 18, T, () => {   // rocket wind-up glow at the mouth (Lancer, Warden)
      const k = 1 - t.windup / ROCKET_WINDUP;
      ctx.fillStyle = `rgba(255,90,40,${0.3 + 0.5 * k})`; circ(ctx, bl + 5 - rec, 0, 3 + 6 * k); ctx.fill();
      ctx.fillStyle = `rgba(255,240,180,${0.5 + 0.5 * k})`; circ(ctx, bl + 5 - rec, 0, 1.5 + 2.5 * k); ctx.fill();
    });
  };
  const drawTurret = () => {
    for (let z = 13; z < 20; z += 1) { ctx.fillStyle = z < 15 ? dark : mid; circ(ctx, X, Y - z, 10); ctx.fill(); }
    const tz = Y - 20, g = ctx.createRadialGradient(X - 3.5, tz - 3.5, 1, X, tz, 10.5);
    g.addColorStop(0, shade(col, 0.55)); g.addColorStop(0.45, shade(col, 0.1)); g.addColorStop(1, shade(col, -0.2));
    ctx.fillStyle = g; circ(ctx, X, tz, 10); ctx.fill();
    cosPaint(t, 'turret', X, tz, T);
    if (c.kamikaze) {   // warning light: slow pulse while hunting, frantic flashing once it's about to go off
      const on = t.fuse > 0 ? Math.floor(gameTime * 24) % 2 === 0 : Math.sin(gameTime * 6) > 0;
      if (on) { ctx.fillStyle = 'rgba(255,59,48,.35)'; circ(ctx, X, tz - 1, t.fuse > 0 ? 11 : 7); ctx.fill(); }
      ctx.fillStyle = on ? '#ff3b30' : '#7a1d18'; circ(ctx, X, tz - 1, 3.8); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.7)'; circ(ctx, X - 1.2, tz - 2.3, 1.1); ctx.fill();
    }
    if (c.boss) drawHatch(X, tz);   // the boss has a hatch on top instead of the usual marking
    else layer(X, Y, 20.5, T, () => {
      const me = t.isPlayer || t.isLocal;
      ctx.fillStyle = me ? '#ffffff' : shade(col, -0.3); circ(ctx, -3.5, 0, 3.4); ctx.fill();
      ctx.fillStyle = me ? shade(col, 0.6) : shade(col, -0.1); circ(ctx, -3.5, 0, 2); ctx.fill();
    });
    ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.ellipse(X - 4, tz - 5, 3, 1.6, -0.5, 0, 6.283); ctx.fill();
  };
  if (c.weapon === 'cannons') {   // the boss: ten cannons round the dome, the ones pointing away drawn behind it
    const step = Math.PI * 2 / BOSS.guns, angs = Array.from({ length: BOSS.guns }, (_, i) => T + i * step);
    angs.forEach((a, i) => { if (Math.sin(a) <= 0.15) drawCannon(a, i); });
    drawTurret();
    angs.forEach((a, i) => { if (Math.sin(a) > 0.15) drawCannon(a, i); });
    if (gameTime - (t.hitAt ?? -9) < 0.12) { ctx.fillStyle = 'rgba(255,245,225,.55)'; circ(ctx, X, Y - 20, 11); ctx.fill(); }   // hit flash
  } else if (Math.sin(T) > 0.15) { drawTurret(); drawBarrel(); } else { drawBarrel(); drawTurret(); }
  ctx.restore();
}

// Boss cannonballs: drawn like any shot (same height and shadow), so the ball you see is what hits
function drawCannonball(b) {
  const z = 11;   // a shot's height
  ctx.fillStyle = 'rgba(70,45,20,.25)'; ctx.beginPath(); ctx.ellipse(b.x + 5, b.y + 6, 7, 3.5, 0, 0, 6.283); ctx.fill();   // shadow, offset like other shots'
  const g = ctx.createRadialGradient(b.x - 2, b.y - z - 2, 0.5, b.x, b.y - z, 6.5); g.addColorStop(0, '#8d8783'); g.addColorStop(0.45, '#3e3a38'); g.addColorStop(1, '#151313');
  ctx.fillStyle = g; circ(ctx, b.x, b.y - z, 6); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.55)'; circ(ctx, b.x - 2, b.y - z - 2.2, 1.3); ctx.fill();
}
// Shots: one calm colour scheme (light blue = yours, warm gold = enemy), with a soft thin outline
// so they still read against the light mat.
const OUTLINE = 'rgba(90,60,30,.5)';
const bulletColor = () => '#d8c7ad';   // trail puffs
function drawBullet(b) {
  if (b.cannon) { drawCannonball(b); return; }
  const a = Math.atan2(b.vy, b.vx), z = 11, mine = b.owner.isPlayer;
  ctx.fillStyle = 'rgba(70,45,20,.25)'; ctx.beginPath(); ctx.ellipse(b.x + 5, b.y + 6, b.rocket ? 8 : 6, 3, a, 0, 6.283); ctx.fill();
  layer(b.x, b.y, z, a, () => {
    ctx.lineWidth = 1; ctx.strokeStyle = OUTLINE; ctx.lineJoin = 'round';
    const g = ctx.createLinearGradient(0, -3.5, 0, 3.5);
    const oc = b.owner && (b.owner.human || (b.owner.isPlayer && b.owner.cfg.color !== COS_DEFAULT.color)) ? b.owner.cfg.color : null;   // tint by the shooter's chosen colour
    g.addColorStop(0, '#fffaf0');
    g.addColorStop(0.5, oc ? shade(oc, 0.45) : mine ? '#d6e7ff' : '#ffd88a');
    g.addColorStop(1, oc ? shade(oc, -0.1) : mine ? '#6f9fd8' : '#c08f34');
    if (b.rocket) {
      ctx.fillStyle = rand() < 0.5 ? '#ffb347' : '#ffe08a'; ctx.beginPath(); ctx.moveTo(-10, -2.5); ctx.lineTo(-17 - rand() * 5, 0); ctx.lineTo(-10, 2.5); ctx.fill();
      ctx.fillStyle = '#7a5a3a'; ctx.beginPath(); ctx.moveTo(-10, -5); ctx.lineTo(-5, -2.5); ctx.lineTo(-5, 2.5); ctx.lineTo(-10, 5); ctx.closePath(); ctx.fill();
      rr(ctx, -10, -3.5, 16, 7, 3.5); ctx.fillStyle = g; ctx.fill(); ctx.stroke();
    } else {
      rr(ctx, -6.5, -3.5, 13, 7, 3.5); ctx.fillStyle = g; ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,.75)'; rr(ctx, -3.5, -2.2, 7, 1.4, 0.7); ctx.fill();
  });
}

function drawMine(m) {
  const left = m.fuse - m.age, warn = left < 2.2, blink = warn && Math.floor(gameTime * (left < 0.6 ? 16 : 6)) % 2 === 0;
  ctx.fillStyle = 'rgba(70,45,20,.25)'; ctx.beginPath(); ctx.ellipse(m.x + 3, m.y + 4, 12, 9, 0, 0, 6.283); ctx.fill();
  for (let z = 0; z < 4; z++) { ctx.fillStyle = '#3b352d'; ctx.beginPath(); ctx.ellipse(m.x, m.y - z, 11, 10, 0, 0, 6.283); ctx.fill(); }
  const base = m.owner && (m.owner.human || (m.owner.isPlayer && m.owner.cfg.color !== COS_DEFAULT.color)) ? m.owner.cfg.color : m.owner && m.owner.isPlayer ? '#4a9cf0' : '#f2c230';
  const g = ctx.createRadialGradient(m.x - 3, m.y - 8, 1, m.x, m.y - 4, 11); g.addColorStop(0, shade(base, 0.5)); g.addColorStop(1, shade(base, -0.25));
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(m.x, m.y - 4, 10, 9, 0, 0, 6.283); ctx.fill();
  ctx.fillStyle = blink ? '#ff3b30' : '#5a2b1a'; circ(ctx, m.x, m.y - 5, 3.2); ctx.fill();
  if (blink) { ctx.fillStyle = 'rgba(255,80,60,.35)'; circ(ctx, m.x, m.y - 5, 7); ctx.fill(); }
  if (warn) { ctx.strokeStyle = 'rgba(210,60,40,.4)'; ctx.lineWidth = 2; ctx.setLineDash([5, 6]); ctx.beginPath(); ctx.ellipse(m.x, m.y, MINE_R, MINE_R * 0.92, 0, 0, 6.283); ctx.stroke(); ctx.setLineDash([]); }
}

function drawParticle(p) {
  const k = clamp(p.life / p.max, 0, 1);
  if (p.glyph) {
    ctx.globalAlpha = Math.min(1, k * 1.6); ctx.fillStyle = p.color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = p.emoji ? `${p.size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif` : `700 ${p.size}px ${FONT}`;
    ctx.fillText(p.glyph, p.x, p.y - p.z); ctx.globalAlpha = 1; return;
  }
  if (p.smile) { ctx.globalAlpha = Math.min(1, k * 1.6); cosSmiley(ctx, p.x, p.y - p.z, p.size); ctx.globalAlpha = 1; return; }
  if (p.star) {
    ctx.save(); ctx.translate(p.x, p.y - p.z); ctx.rotate(p.rot + (1 - k) * 3); ctx.globalAlpha = k; ctx.fillStyle = p.color; ctx.shadowColor = p.color; ctx.shadowBlur = 6;
    const r = p.size; ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, d = i % 2 ? r * 0.35 : r; ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d); } ctx.closePath(); ctx.fill(); ctx.restore(); return;
  }
  if (p.bolt) {
    ctx.save(); ctx.globalAlpha = k; ctx.strokeStyle = p.color; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.shadowColor = '#2f9bff'; ctx.shadowBlur = 6;
    ctx.beginPath(); ctx.moveTo(p.x, p.y - p.z); for (let i = 1; i <= 4; i++) ctx.lineTo(p.x + p.ax * i / 4 + (rand() - .5) * p.size * 2, p.y - p.z + p.ay * i / 4 + (rand() - .5) * p.size * 2); ctx.stroke(); ctx.restore(); return;
  }
  if (p.ring) { ctx.strokeStyle = `rgba(${p.ringColor || '255,240,200'},${k * 0.8})`; ctx.lineWidth = 4 * k + 1; ctx.beginPath(); ctx.ellipse(p.x, p.y, p.size * (1 - k * 0.8), p.size * (1 - k * 0.8) * 0.9, 0, 0, 6.283); ctx.stroke(); return; }
  if (p.chip) {
    ctx.fillStyle = 'rgba(70,45,20,.2)'; ctx.fillRect(p.x - 2, p.y + 1, 4, 3);
    ctx.save(); ctx.translate(p.x, p.y - p.z); ctx.rotate(p.rot); ctx.globalAlpha = Math.min(1, k * 2); ctx.fillStyle = p.color; ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7); ctx.restore(); ctx.globalAlpha = 1; return;
  }
  const s = p.size + p.grow * (1 - k);
  if (p.vivid) {   // cosmetic effects: a coloured glow that stays colourful on the light sand ('lighter' would wash it to white)
    ctx.globalAlpha = k; ctx.shadowColor = p.color; ctx.shadowBlur = 7; ctx.fillStyle = p.color; circ(ctx, p.x, p.y - p.z, s); ctx.fill();
    ctx.shadowBlur = 0; ctx.globalAlpha = 1; return;
  }
  if (p.glow) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = k; } else ctx.globalAlpha = k * 0.75;
  ctx.fillStyle = p.color; circ(ctx, p.x, p.y - p.z, s); ctx.fill();
  if (!p.glow && s > 4) { ctx.fillStyle = 'rgba(255,255,255,.35)'; circ(ctx, p.x - s * 0.3, p.y - p.z - s * 0.3, s * 0.45); ctx.fill(); }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}
// Effects drawn on top of everything. Bullet trails are excluded: they are depth-sorted
// with the block rows in draw(), so a block hides a trail behind it just like the bullet.
function drawParticles() { for (const p of parts) if (!p.trail) drawParticle(p); }

function drawReticle() {
  if (!player || !player.alive || !(state === 'play' || state === 'intro' || (mp.active && (mp.phase === 'fight' || mp.phase === 'countdown')))) return;
  const a = player.turret, x0 = player.x + Math.cos(a) * 30, y0 = player.y - 18 + Math.sin(a) * 30;
  ctx.strokeStyle = 'rgba(47,134,224,.55)'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.setLineDash([0.1, 10]);
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(mouse.x, mouse.y); ctx.stroke(); ctx.setLineDash([]);
  const mx = mouse.x, my = mouse.y, spin = gameTime * 1.5;
  ctx.save(); ctx.translate(mx, my);
  ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.strokeStyle = '#1f5fa8'; ctx.lineWidth = 2;
  circ(ctx, 0, 0, 5); ctx.fill(); ctx.stroke();
  ctx.rotate(spin);
  for (let i = 0; i < 3; i++) { ctx.rotate(Math.PI * 2 / 3); ctx.beginPath(); ctx.arc(0, 0, 12, -0.5, 0.5); ctx.stroke(); }
  ctx.restore();
}

function draw() {
  if (wallsDirty) renderStatic();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sx = shake ? (rand() - 0.5) * shake : 0, sy = shake ? (rand() - 0.5) * shake : 0;
  ctx.translate(sx, sy);
  ctx.drawImage(floorC, 0, 0, CW, CH);
  ctx.translate(OX, OY);
  ctx.drawImage(decalC, 0, 0, W, H);
  drawFields();
  drawMissileMarkers();
  for (const m of mines) drawMine(m);
  // depth-sorted: each block row, then the tanks/bullets standing in that row
  const byRow = Array.from({ length: ROWS }, () => []);
  for (const t of tanks) if (t.alive) byRow[clamp(Math.floor(t.y / CELL), 0, ROWS - 1)].push(t);
  for (const b of bullets) byRow[clamp(Math.floor(b.y / CELL), 0, ROWS - 1)].push(b);
  const trailsByRow = Array.from({ length: ROWS }, () => []);
  for (const p of parts) if (p.trail) trailsByRow[clamp(Math.floor(p.y / CELL), 0, ROWS - 1)].push(p);
  for (let r = -1; r <= ROWS; r++) {
    ctx.drawImage(rowCanvases[r + 1], -CELL, r * CELL - HB, CW, CELL + HB);
    if (r >= 0 && r < ROWS) {
      for (const p of trailsByRow[r]) drawParticle(p);
      const list = byRow[r].sort((a, b) => a.y - b.y);
      for (const e of list) { if (e.cfg) drawTank(e); else drawBullet(e); }
    }
  }
  drawBossIntroWorld();
  drawParticles();
  drawMissiles();   // over its own smoke
  drawRails();
  drawZaps();
  if (aiOverlay && !$('tdbg').classList.contains('hidden')) drawAIOverlay();
  if (state === 'build') drawBuildOverlay(); else drawReticle();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawBossBars();   // across the top of the screen
  if (state === 'intro' && labMode && labKind === 'tank') banner('Tank Lab', 'Spawn tanks from the Tank debug panel · you can\'t be destroyed');
  else if (state === 'intro' && labMode) banner('Music Lab', 'Spawn tanks from the panel to build the orchestra');
  else if (state === 'intro' && customMode) banner(customLevel.name, `Test run  ·  ${tanks.length - 1} enemy tank${tanks.length - 1 === 1 ? '' : 's'}  ·  dying just retries  ·  Q goes back to the builder`);
  else if (state === 'intro') { if (!noReadyBar) drawGetReady(); }
  else if (state === 'bossIntro' && bossIntro && !bossIntro.impact) drawGetReady(1 - BOSS.introBar * (1 - Math.pow(1 - clamp(stateT / BOSS.introCalm, 0, 1), 3)));   // drains, slows, stalls
  else if (state === 'clear' && stateT < 2.6 && !tanks.some(t => t.cfg.boss)) {   // (no banner over a boss's X)
    const killLine = Object.entries(kills).map(([k, v]) => `${k} ×${v}`).join('   ');
    banner(clearBonus ? 'Flawless Clear!' : 'Mission Clear!', [clearBonus.replace(/^Flawless! /, ''), killLine].filter(Boolean).join('  ·  ') || ' ');
  }
  else if (state === 'dying' && stateT < 1.3) banner('Tank Down', lives > 0 ? `${lives} spare tank${lives === 1 ? '' : 's'} left` : 'No spares left…');
    drawBossIntroDust();
    drawBossFlash();
    if (mp.active) mpDrawOverlay();
}
// Tank debug overlay: route target (dashed line), aim point (red x), behaviour label
function drawAIOverlay() {
  ctx.save(); ctx.font = `600 10px ${FONT}`; ctx.textAlign = 'center'; ctx.lineWidth = 1.5;
  for (const t of tanks) {
    if (!t.alive || t.isPlayer) continue;
    if (t.target) {
      ctx.strokeStyle = t.cfg.color; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(t.target.x, t.target.y); ctx.stroke(); ctx.setLineDash([]);
      circ(ctx, t.target.x, t.target.y, 6); ctx.stroke();
    }
    if (t.aim !== null && t.aimPoint) {
      const p = t.aimPoint; ctx.strokeStyle = '#d23c3c';
      ctx.beginPath(); ctx.moveTo(p.x - 5, p.y - 5); ctx.lineTo(p.x + 5, p.y + 5); ctx.moveTo(p.x + 5, p.y - 5); ctx.lineTo(p.x - 5, p.y + 5); ctx.stroke();
    }
    const label = t.behavior; if (!label) continue;
    const w = ctx.measureText(label).width + 10, y = t.y - 44;
    ctx.fillStyle = 'rgba(255,244,223,.92)'; rr(ctx, t.x - w / 2, y - 10, w, 15, 6); ctx.fill();
    ctx.fillStyle = '#3a2a1e'; ctx.fillText(label, t.x, y + 1);
  }
  ctx.restore();
}
function banner(t1, t2) {
  ctx.font = `500 18px ${FONT}`;
  const w = Math.min(CW - 40, Math.max(440, ctx.measureText(t2).width + 60)), h = 108, x = CW / 2 - w / 2, y = CH / 2 - h / 2;
  ctx.fillStyle = 'rgba(0,0,0,.25)'; rr(ctx, x + 4, y + 10, w, h, 22); ctx.fill();
  ctx.fillStyle = '#b99b74'; rr(ctx, x, y + 6, w, h, 22); ctx.fill();
  ctx.fillStyle = '#fff4df'; rr(ctx, x, y, w, h, 22); ctx.fill();
  ctx.fillStyle = '#c0392b'; rr(ctx, x, y, w, 10, 5); ctx.fill();
  ctx.textAlign = 'center'; ctx.fillStyle = '#7d241a'; ctx.font = `700 44px ${FONT}`; ctx.fillText(t1, CW / 2, y + 60);
  ctx.fillStyle = '#c0392b'; ctx.fillText(t1, CW / 2, y + 57);
  ctx.fillStyle = '#6b5440'; ctx.font = `500 18px ${FONT}`; ctx.fillText(t2, CW / 2, y + 88);
}

let lastHud = '';
function hud() {
  if (mp.active) return;
  const enemies = tanks.filter(t => t.alive && !t.isPlayer && !t.decoy).length;
  const s = `${mission}|${Math.max(0, lives)}|${enemies}|${score}|${best}`;
  if (s === lastHud) return; lastHud = s;
  $('hMission').textContent = customMode ? customLevel.name : labMode ? (labKind === 'tank' ? 'Tank Lab' : 'Music Lab') : selectMode ? `Practice ${mission}` : mission; $('hLives').textContent = Math.max(0, lives); $('hEnemies').textContent = enemies;
  $('hScore').textContent = score.toLocaleString(); $('hBest').textContent = best.toLocaleString();
}
