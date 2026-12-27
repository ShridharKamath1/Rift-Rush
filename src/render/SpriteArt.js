/**
 * Procedural vector-shaded craft art for Rift Rush.
 * Pure drawing functions: distinct silhouettes, metallic gradients, cockpit reflections,
 * panel seams, animated thruster plumes, heat coils and glowing energy cores.
 */

const TAU = Math.PI * 2;

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/(.)/g, '$1$1') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/** Draw an animated flickering plasma exhaust cone at (x, y) pointing along -X. */
function drawThruster(ctx, x, y, length, width, color, time, seed = 0) {
  if (length <= 1) return;
  const flicker = 0.85 + 0.15 * Math.sin(time * 58 + seed * 7.3) + 0.08 * Math.sin(time * 91 + seed * 3.1);
  const len = length * flicker;
  // Outer glow plume
  const g = ctx.createLinearGradient(x, y, x - len, y);
  g.addColorStop(0, rgba('#ffffff', 0.95));
  g.addColorStop(0.28, rgba(color, 0.88));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x, y - width * 0.55);
  ctx.lineTo(x - len, y);
  ctx.lineTo(x, y + width * 0.55);
  ctx.closePath();
  ctx.fill();
  // Inner incandescent core
  ctx.fillStyle = rgba('#ffffff', 0.85);
  ctx.beginPath();
  ctx.moveTo(x, y - width * 0.24);
  ctx.lineTo(x - len * 0.45, y);
  ctx.lineTo(x, y + width * 0.24);
  ctx.closePath();
  ctx.fill();
}

/** Trace the silhouette path of one of the 6 playable ship hulls (facing +X). */
function traceShipHull(ctx, id) {
  ctx.beginPath();
  switch (id) {
    case 'phantom': // sleek stealth delta-wing
      ctx.moveTo(23, 0);
      ctx.lineTo(5, -5.5);
      ctx.lineTo(-10, -17.5);
      ctx.lineTo(-16, -15);
      ctx.lineTo(-10, -5);
      ctx.lineTo(-13, 0);
      ctx.lineTo(-10, 5);
      ctx.lineTo(-16, 15);
      ctx.lineTo(-10, 17.5);
      ctx.lineTo(5, 5.5);
      break;
    case 'viper': // aggressive twin-prong striker
      ctx.moveTo(22, -4.5);
      ctx.lineTo(13, -10.5);
      ctx.lineTo(-8, -14.5);
      ctx.lineTo(-15, -9);
      ctx.lineTo(-10, -4);
      ctx.lineTo(-14, 0);
      ctx.lineTo(-10, 4);
      ctx.lineTo(-15, 9);
      ctx.lineTo(-8, 14.5);
      ctx.lineTo(13, 10.5);
      ctx.lineTo(22, 4.5);
      ctx.lineTo(10, 2);
      ctx.lineTo(12, 0);
      ctx.lineTo(10, -2);
      break;
    case 'comet': // swept-forward aerospace racer
      ctx.moveTo(23, 0);
      ctx.lineTo(9, -6);
      ctx.lineTo(2, -16);
      ctx.lineTo(-6, -18);
      ctx.lineTo(-4, -8.5);
      ctx.lineTo(-15, -6.5);
      ctx.lineTo(-11, 0);
      ctx.lineTo(-15, 6.5);
      ctx.lineTo(-4, 8.5);
      ctx.lineTo(-6, 18);
      ctx.lineTo(2, 16);
      ctx.lineTo(9, 6);
      break;
    case 'wraith': // heavy crescent gunship
      ctx.moveTo(21, 0);
      ctx.lineTo(10, -8);
      ctx.lineTo(-2, -18.5);
      ctx.lineTo(-14, -15);
      ctx.lineTo(-8, -8);
      ctx.lineTo(-15, -5);
      ctx.lineTo(-13, 0);
      ctx.lineTo(-15, 5);
      ctx.lineTo(-8, 8);
      ctx.lineTo(-14, 15);
      ctx.lineTo(-2, 18.5);
      ctx.lineTo(10, 8);
      break;
    case 'solar': // armored royal corvette
      ctx.moveTo(24, 0);
      ctx.lineTo(14, -5);
      ctx.lineTo(4, -8.5);
      ctx.lineTo(-6, -17);
      ctx.lineTo(-14, -13);
      ctx.lineTo(-11, -7);
      ctx.lineTo(-16, -4);
      ctx.lineTo(-16, 4);
      ctx.lineTo(-11, 7);
      ctx.lineTo(-14, 13);
      ctx.lineTo(-6, 17);
      ctx.lineTo(4, 8.5);
      ctx.lineTo(14, 5);
      break;
    default: // 'vanguard' balanced interceptor
      ctx.moveTo(22, 0);
      ctx.lineTo(6, -6);
      ctx.lineTo(-11, -15.5);
      ctx.lineTo(-15, -11);
      ctx.lineTo(-9, -4.5);
      ctx.lineTo(-13, 0);
      ctx.lineTo(-9, 4.5);
      ctx.lineTo(-15, 11);
      ctx.lineTo(-11, 15.5);
      ctx.lineTo(6, 6);
  }
  ctx.closePath();
}

/**
 * Draw a shaded player spacecraft centered at origin (already translated/rotated by caller).
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} ship SHIP config entry
 * @param {{thrust?:number,bank?:number,time?:number,hitFlash?:number,dashing?:boolean,grazeFlash?:number,glow?:number}} state
 */
export function drawShipCraft(ctx, ship, state = {}) {
  const thrust = state.thrust ?? 0.65;
  const bank = state.bank ?? 0;
  const time = state.time ?? 0;
  const hit = (state.hitFlash ?? 0) > 0.15;
  const graze = (state.grazeFlash ?? 0) > 0;
  const dashing = !!state.dashing;
  const glow = state.glow ?? 1;
  const mainColor = hit ? '#ff6b81' : ship.color;
  const hullBase = hit ? '#5c1424' : (ship.hull || '#1a2740');

  ctx.save();
  // Realistic roll/banking perspective squash on the lateral axis
  const squash = 1 - Math.abs(bank) * 0.24;
  ctx.scale(1, squash);

  // Twin/single plasma thruster plumes behind the craft
  const plumeLen = (dashing ? 38 : 11 + thrust * 22);
  if (ship.id === 'vanguard' || ship.id === 'phantom' || ship.id === 'solar') {
    drawThruster(ctx, -11, -5, plumeLen * 0.85, 5.4, mainColor, time, 1);
    drawThruster(ctx, -11, 5, plumeLen * 0.85, 5.4, mainColor, time, 2);
  } else if (ship.id === 'viper') {
    drawThruster(ctx, -12, -7.5, plumeLen * 0.78, 4.6, mainColor, time, 1);
    drawThruster(ctx, -12, 7.5, plumeLen * 0.78, 4.6, mainColor, time, 2);
    drawThruster(ctx, -13, 0, plumeLen * 0.95, 5.2, ship.accent, time, 3);
  } else {
    drawThruster(ctx, -13, -4, plumeLen * 0.82, 4.8, mainColor, time, 1);
    drawThruster(ctx, -13, 4, plumeLen * 0.82, 4.8, mainColor, time, 2);
    drawThruster(ctx, -12, 0, plumeLen, 6.2, ship.accent, time, 3);
  }

  // Contact ambient glow cast around the chassis
  if (glow > 0) {
    const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, dashing ? 38 : 28);
    aura.addColorStop(0, rgba(mainColor, dashing ? 0.55 : 0.28));
    aura.addColorStop(1, rgba(mainColor, 0));
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, dashing ? 38 : 28, 0, TAU);
    ctx.fill();
  }

  // Metallic directional hull gradient (light from upper side based on bank)
  const hullGrad = ctx.createLinearGradient(-16, -16, 16, 16);
  hullGrad.addColorStop(0, hit ? '#ff9aa8' : rgba('#c8dcff', 0.42));
  hullGrad.addColorStop(0.28, hullBase);
  hullGrad.addColorStop(0.75, '#090d1a');
  hullGrad.addColorStop(1, rgba(mainColor, 0.35));

  traceShipHull(ctx, ship.id);
  ctx.fillStyle = hullGrad;
  ctx.fill();

  // Outer energy trim & crisp specular rim
  ctx.lineJoin = 'round';
  if (glow > 0) {
    ctx.strokeStyle = graze ? '#ffffff' : mainColor;
    ctx.globalAlpha = graze ? 0.65 : 0.22;
    ctx.lineWidth = graze ? 6 : 4.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = graze ? '#ffffff' : mainColor;
  ctx.lineWidth = 1.85;
  ctx.stroke();

  // Armor panel seam highlights (gives industrial sci-fi craft realism)
  ctx.strokeStyle = rgba(ship.accent, 0.34);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(14, 0); ctx.lineTo(-9, 0);
  ctx.moveTo(2, -4.5); ctx.lineTo(-10, -11.5);
  ctx.moveTo(2, 4.5); ctx.lineTo(-10, 11.5);
  ctx.stroke();

  // Wingtip navigation beacons
  ctx.fillStyle = mainColor;
  if (ship.id === 'phantom' || ship.id === 'comet' || ship.id === 'wraith') {
    ctx.beginPath(); ctx.arc(-9, -15, 1.5, 0, TAU); ctx.arc(-9, 15, 1.5, 0, TAU); ctx.fill();
  }

  // Glossy tinted cockpit canopy with specular glint
  const canopyGrad = ctx.createLinearGradient(8, -3.5, -6, 3.5);
  canopyGrad.addColorStop(0, '#ffffff');
  canopyGrad.addColorStop(0.32, ship.accent);
  canopyGrad.addColorStop(0.7, rgba(mainColor, 0.85));
  canopyGrad.addColorStop(1, '#081020');
  ctx.fillStyle = canopyGrad;
  ctx.beginPath();
  ctx.ellipse(2.5, 0, 7.2, 2.9, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = rgba('#04060d', 0.8);
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Canopy glass reflection streak
  ctx.fillStyle = rgba('#ffffff', 0.8);
  ctx.beginPath();
  ctx.ellipse(4.5, -0.9, 3.2, 0.8, -0.15, 0, TAU);
  ctx.fill();

  ctx.restore();
}

/**
 * Draw one of the 6 shaded mechanical enemy craft types centered at origin.
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} e enemy entity
 * @param {number} time global render time
 * @param {number} glow quality glow level (0|1|2)
 */
export function drawEnemyCraft(ctx, e, time, glow) {
  const color = e.def.color;
  const r = e.r;
  ctx.lineJoin = 'round';

  // Soft floor halo under every enemy (enhances separation from dark space backdrop)
  if (glow > 0) {
    const halo = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * (e.type === 'splitter' ? 2.1 : 1.9));
    halo.addColorStop(0, rgba(color, e.type === 'dasher' && e.state === 'aim' ? 0.42 : 0.2));
    halo.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.1, 0, TAU);
    ctx.fill();
  }

  switch (e.type) {
    case 'drifter': {
      // Rotating armored plasma mine with beveled corners and pulsing core
      ctx.rotate(e.spin);
      const s = r * 0.82;
      const g = ctx.createLinearGradient(-s, -s, s, s);
      g.addColorStop(0, '#3a1b2b');
      g.addColorStop(0.5, '#190d16');
      g.addColorStop(1, '#2f1220');
      ctx.beginPath();
      ctx.moveTo(-s * 0.55, -s); ctx.lineTo(s * 0.55, -s);
      ctx.lineTo(s, -s * 0.55); ctx.lineTo(s, s * 0.55);
      ctx.lineTo(s * 0.55, s); ctx.lineTo(-s * 0.55, s);
      ctx.lineTo(-s, s * 0.55); ctx.lineTo(-s, -s * 0.55);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
      // Corner armor prongs
      ctx.strokeStyle = rgba('#ffd6df', 0.5);
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 4; i++) {
        ctx.save(); ctx.rotate((i * Math.PI) / 2);
        ctx.beginPath(); ctx.moveTo(s * 0.65, 0); ctx.lineTo(s * 1.15, 0); ctx.stroke();
        ctx.restore();
      }
      // Pulsing molten energy core
      const pulse = 0.78 + 0.22 * Math.sin(time * 7 + e.phase);
      const cg = ctx.createRadialGradient(-1, -1, 1, 0, 0, r * 0.48 * pulse);
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.45, color);
      cg.addColorStop(1, rgba(color, 0.1));
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.48 * pulse, 0, TAU);
      ctx.fill();
      break;
    }

    case 'weaver': {
      // Sleek undulating amber manta drone with swept razor wings
      ctx.rotate(Math.atan2(e.vy, e.vx));
      const flap = 1 + 0.12 * Math.sin(time * 14 + e.phase);
      drawThruster(ctx, -r * 0.8, 0, r * 1.2, r * 0.45, color, time, e.id);
      ctx.scale(1.15, flap);
      const g = ctx.createLinearGradient(r, -r, -r, r);
      g.addColorStop(0, '#5a3a10');
      g.addColorStop(0.45, '#1e160c');
      g.addColorStop(1, '#3b2408');
      ctx.beginPath();
      ctx.moveTo(r * 1.15, 0);
      ctx.lineTo(-r * 0.2, -r * 0.98);
      ctx.lineTo(-r * 1.0, -r * 0.45);
      ctx.lineTo(-r * 0.52, 0);
      ctx.lineTo(-r * 1.0, r * 0.45);
      ctx.lineTo(-r * 0.2, r * 0.98);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.9;
      ctx.stroke();
      // Glowing spine & sensor eye
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath();
      ctx.ellipse(r * 0.3, 0, r * 0.34, r * 0.16, 0, 0, TAU);
      ctx.fill();
      break;
    }

    case 'chaser': {
      // Articulated violet hunter interceptor with glowing tracking optic
      ctx.rotate(e.ang);
      drawThruster(ctx, -r * 0.72, 0, r * 1.45, r * 0.52, '#d5a8ff', time, e.id);
      const g = ctx.createLinearGradient(-r, -r, r, r);
      g.addColorStop(0, '#3e2969');
      g.addColorStop(0.55, '#140f24');
      g.addColorStop(1, '#28194a');
      ctx.beginPath();
      ctx.moveTo(r * 1.35, 0);
      ctx.lineTo(r * 0.15, -r * 0.55);
      ctx.lineTo(-r * 0.95, -r * 1.05);
      ctx.lineTo(-r * 0.55, -r * 0.25);
      ctx.lineTo(-r * 0.9, 0);
      ctx.lineTo(-r * 0.55, r * 0.25);
      ctx.lineTo(-r * 0.95, r * 1.05);
      ctx.lineTo(r * 0.15, r * 0.55);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.9;
      ctx.stroke();
      // Seeker eye (blinks crimson-white while locking)
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(r * 0.45, 0, 2.7, 0, TAU); ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(r * 0.45, 0, 1.4, 0, TAU); ctx.fill();
      break;
    }

    case 'dasher': {
      // Rail-lance striker with heated capacitor fins
      ctx.rotate(e.ang);
      const heat = e.heat ?? 0;
      const isDashing = e.state === 'dash';
      drawThruster(ctx, -r * 0.65, 0, isDashing ? r * 3.1 : r * 1.15, isDashing ? r * 0.85 : r * 0.48, heat > 0.6 ? '#fff0b3' : color, time, e.id);
      const g = ctx.createLinearGradient(-r, -r, r, r);
      g.addColorStop(0, heat > 0.4 ? '#9e3e0c' : '#57240d');
      g.addColorStop(0.5, '#1d100a');
      g.addColorStop(1, '#3d1c0c');
      ctx.beginPath();
      ctx.moveTo(r * 1.45, 0);
      ctx.lineTo(r * 0.1, -r * 1.05);
      ctx.lineTo(-r * 1.05, -r * 0.58);
      ctx.lineTo(-r * 0.42, 0);
      ctx.lineTo(-r * 1.05, r * 0.58);
      ctx.lineTo(r * 0.1, r * 1.05);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = heat > 0.7 ? '#ffe0b2' : color;
      ctx.lineWidth = 2 + heat * 0.8;
      ctx.stroke();
      // Glowing twin rail capacitor coils along the nose
      ctx.strokeStyle = rgba('#fff3cc', 0.45 + heat * 0.55);
      ctx.lineWidth = 1.6 + heat * 1.2;
      ctx.beginPath();
      ctx.moveTo(r * 1.2, -2.5); ctx.lineTo(-r * 0.25, -r * 0.45);
      ctx.moveTo(r * 1.2, 2.5); ctx.lineTo(-r * 0.25, r * 0.45);
      ctx.stroke();
      break;
    }

    case 'splitter': {
      // Heavy octagonal containment core with glowing emerald plasma fractures
      ctx.rotate(e.spin * 0.45);
      const g = ctx.createRadialGradient(-r * 0.25, -r * 0.25, 2, 0, 0, r);
      g.addColorStop(0, '#2e5e52');
      g.addColorStop(0.65, '#0d1f1c');
      g.addColorStop(1, '#12382f');
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + Math.PI / 8;
        const rr = i % 2 === 0 ? r * 1.04 : r * 0.92;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      // Internal counter-rotating volatile containment ring
      ctx.save();
      ctx.rotate(-e.spin * 1.4);
      ctx.strokeStyle = rgba('#baffea', 0.72);
      ctx.lineWidth = 1.4;
      ctx.setLineDash([7, 5]);
      ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      // Core crystal
      const cg = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 0.42);
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.5, color);
      cg.addColorStop(1, rgba(color, 0.1));
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.42, 0, TAU); ctx.fill();
      break;
    }

    default: { // shard: jagged razor crystal shrapnel
      ctx.rotate(e.spin * 2.2);
      const g = ctx.createLinearGradient(-r, -r, r, r);
      g.addColorStop(0, '#c8ffed');
      g.addColorStop(0.5, color);
      g.addColorStop(1, '#104438');
      ctx.beginPath();
      ctx.moveTo(r * 1.25, 0);
      ctx.lineTo(-r * 0.75, -r * 0.85);
      ctx.lineTo(-r * 0.3, 0);
      ctx.lineTo(-r * 0.75, r * 0.85);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
}

/**
 * Draw shaded 3D-style collectibles with orbital rings and specular glints.
 */
export function drawCollectible(ctx, c, time, glow) {
  const color = c.def.color;
  const r = c.r;

  if (glow > 0) {
    const aura = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 2.8);
    aura.addColorStop(0, rgba(color, 0.42));
    aura.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = aura;
    ctx.beginPath(); ctx.arc(0, 0, r * 2.8, 0, TAU); ctx.fill();
  }

  if (c.type === 'orb') {
    // Rotating electron ring
    ctx.save();
    ctx.rotate(time * 2.4 + c.bob);
    ctx.strokeStyle = rgba(color, 0.65);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.28, r * 0.52, 0.5, 0, TAU);
    ctx.stroke();
    ctx.restore();
    // Glossy sphere core
    const g = ctx.createRadialGradient(-r * 0.25, -r * 0.25, 1, 0, 0, r * 0.82);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.35, '#d5ffcc');
    g.addColorStop(0.75, color);
    g.addColorStop(1, '#125c28');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.82, 0, TAU); ctx.fill();
  } else if (c.type === 'repair') {
    // Rotating medical nanite beacon ring
    ctx.save();
    ctx.rotate(-time * 1.8);
    ctx.strokeStyle = rgba(color, 0.55);
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.arc(0, 0, r * 1.3, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    const a = r * 0.92;
    ctx.beginPath();
    ctx.moveTo(-3.4, -a); ctx.lineTo(3.4, -a); ctx.lineTo(3.4, -3.4); ctx.lineTo(a, -3.4); ctx.lineTo(a, 3.4);
    ctx.lineTo(3.4, 3.4); ctx.lineTo(3.4, a); ctx.lineTo(-3.4, a); ctx.lineTo(-3.4, 3.4); ctx.lineTo(-a, 3.4);
    ctx.lineTo(-a, -3.4); ctx.lineTo(-3.4, -3.4); ctx.closePath();
    const g = ctx.createLinearGradient(-a, -a, a, a);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.45, color);
    g.addColorStop(1, '#6b1846');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#ffd6ec';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  } else if (c.type === 'rapid' || c.type === 'nova' || c.type === 'overdrive') {
    // Rotating weapon/overdrive power-up capsule with radiant energy halo
    const s = r * 1.1;
    ctx.save();
    ctx.rotate(time * (c.type === 'overdrive' ? 3.8 : 2.1));
    ctx.strokeStyle = rgba(color, 0.85);
    ctx.lineWidth = c.type === 'overdrive' ? 2.2 : 1.6;
    ctx.setLineDash(c.type === 'overdrive' ? [9, 4] : [6, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, s * 1.38, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Hexagonal armored power-cell frame
    const g = ctx.createRadialGradient(-2, -2, 1, 0, 0, s);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.45, color);
    g.addColorStop(1, '#121428');
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU - Math.PI / 2;
      const px = Math.cos(a) * s;
      const py = Math.sin(a) * s;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Inner weapon glyph
    ctx.fillStyle = '#070a14';
    ctx.beginPath();
    if (c.type === 'rapid') {
      ctx.moveTo(-4, -5); ctx.lineTo(5, 0); ctx.lineTo(-4, 5); ctx.closePath();
    } else if (c.type === 'nova') {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        const rr = i % 2 === 0 ? 6.5 : 2.6;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
    } else {
      ctx.moveTo(2, -7); ctx.lineTo(-4, 1); ctx.lineTo(0, 1); ctx.lineTo(-2, 7); ctx.lineTo(4, -1); ctx.lineTo(0, -1); ctx.closePath();
    }
    ctx.fill();
  } else {
    // Faceted golden Chrono-Shard crystal
    ctx.rotate(time * 2.2);
    const s = r * 1.22;
    const g = ctx.createLinearGradient(-s, -s, s, s);
    g.addColorStop(0, '#fffdf0');
    g.addColorStop(0.4, color);
    g.addColorStop(1, '#9e6200');
    ctx.beginPath();
    ctx.moveTo(0, -s); ctx.lineTo(s * 0.72, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.72, 0);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#fff8cf';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Internal facet highlight
    ctx.fillStyle = rgba('#ffffff', 0.55);
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.88); ctx.lineTo(s * 0.4, 0); ctx.lineTo(0, s * 0.1); ctx.lineTo(-s * 0.4, 0);
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * Draw a massive multi-part shaded Rift Boss craft centered at origin.
 */
export function drawBossCraft(ctx, b, time, glow) {
  const col = b.hitFlash > 0.25 ? '#ffffff' : b.def.color;
  const accent = b.def.accent || '#ffe66d';
  const r = b.r;
  const enraged = b.hp / b.maxHp < 0.45;
  ctx.save();

  // Giant ambient boss aura + telegraph charge ring
  if (glow > 0) {
    const aura = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, r * (2.4 + b.telegraph * 0.6));
    aura.addColorStop(0, rgba(col, 0.38 + b.telegraph * 0.35));
    aura.addColorStop(0.55, rgba(col, 0.14));
    aura.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = aura;
    ctx.beginPath(); ctx.arc(0, 0, r * 2.8, 0, TAU); ctx.fill();
  }

  if (b.telegraph > 0.05) {
    ctx.strokeStyle = enraged ? '#ffe66d' : '#ffffff';
    ctx.globalAlpha = b.telegraph * 0.85;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, r + (1 - b.telegraph) * 44, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  if (b.id === 'dreadnought') {
    // Rotating outer armor shield pylons
    ctx.save();
    ctx.rotate(b.spin);
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i / 4) * TAU);
      ctx.fillStyle = '#241220';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.rect(r * 0.86, -12, 14, 24);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // Main armored octagonal command hull
    const hg = ctx.createRadialGradient(-r * 0.25, -r * 0.25, 4, 0, 0, r * 1.1);
    hg.addColorStop(0, b.hitFlash > 0.25 ? '#ffe0e8' : '#4f1b2e');
    hg.addColorStop(0.55, '#190b16');
    hg.addColorStop(1, '#330f20');
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + Math.PI / 8;
      const rr = i % 2 === 0 ? r * 1.02 : r * 0.88;
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fillStyle = hg;
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Flanking cannon wings
    ctx.fillStyle = '#26101e';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.6;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * r * 0.65, -r * 0.45);
      ctx.lineTo(s * r * 1.38, -r * 0.15);
      ctx.lineTo(s * r * 1.25, r * 0.48);
      ctx.lineTo(s * r * 0.62, r * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else {
    // CHRONO SERAPH: majestic sweeping void-angel wings + golden halo
    ctx.save();
    ctx.rotate(-b.spin * 1.2);
    ctx.strokeStyle = rgba('#ffe66d', 0.72);
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 8]);
    ctx.beginPath(); ctx.arc(0, 0, r * 1.26, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    const wingFlap = 1 + 0.08 * Math.sin(time * 5);
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.scale(s, wingFlap);
      const wg = ctx.createLinearGradient(0, -r, r * 1.7, r);
      wg.addColorStop(0, b.hitFlash > 0.25 ? '#ffffff' : '#532d91');
      wg.addColorStop(0.55, '#190f2e');
      wg.addColorStop(1, rgba(col, 0.7));
      ctx.beginPath();
      ctx.moveTo(10, -r * 0.5);
      ctx.lineTo(r * 1.65, -r * 0.85);
      ctx.lineTo(r * 1.28, -r * 0.05);
      ctx.lineTo(r * 1.5, r * 0.35);
      ctx.lineTo(r * 0.68, r * 0.65);
      ctx.lineTo(8, r * 0.35);
      ctx.closePath();
      ctx.fillStyle = wg;
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // Diamond central chassis
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.05);
    ctx.lineTo(r * 0.58, 0);
    ctx.lineTo(0, r * 1.05);
    ctx.lineTo(-r * 0.58, 0);
    ctx.closePath();
    ctx.fillStyle = b.hitFlash > 0.25 ? '#fff8d6' : '#1b1130';
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.8;
    ctx.stroke();
  }

  // Pulsing incandescent reactor core
  const pulse = 0.88 + 0.16 * Math.sin(time * (enraged ? 14 : 7));
  const cg = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 0.44 * pulse);
  cg.addColorStop(0, '#ffffff');
  cg.addColorStop(0.4, accent);
  cg.addColorStop(0.75, col);
  cg.addColorStop(1, rgba(col, 0));
  ctx.fillStyle = cg;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.46 * pulse, 0, TAU); ctx.fill();

  ctx.restore();
}

/**
 * Pure SVG preview generator for the Hangar screen (zero DOM dependency).
 */
export function shipSvg(ship) {
  const paths = {
    vanguard: 'M22 0 L6 -6 L-11 -15.5 L-15 -11 L-9 -4.5 L-13 0 L-9 4.5 L-15 11 L-11 15.5 L6 6 Z',
    phantom: 'M23 0 L5 -5.5 L-10 -17.5 L-16 -15 L-10 -5 L-13 0 L-10 5 L-16 15 L-10 17.5 L5 5.5 Z',
    viper: 'M22 -4.5 L13 -10.5 L-8 -14.5 L-15 -9 L-10 -4 L-14 0 L-10 4 L-15 9 L-8 14.5 L13 10.5 L22 4.5 L10 2 L12 0 L10 -2 Z',
    comet: 'M23 0 L9 -6 L2 -16 L-6 -18 L-4 -8.5 L-15 -6.5 L-11 0 L-15 6.5 L-4 8.5 L-6 18 L2 16 L9 6 Z',
    wraith: 'M21 0 L10 -8 L-2 -18.5 L-14 -15 L-8 -8 L-15 -5 L-13 0 L-15 5 L-8 8 L-14 15 L-2 18.5 L10 8 Z',
    solar: 'M24 0 L14 -5 L4 -8.5 L-6 -17 L-14 -13 L-11 -7 L-16 -4 L-16 4 L-11 7 L-14 13 L-6 17 L4 8.5 L14 5 Z',
  };
  const d = paths[ship.id] || paths.vanguard;
  const gid = `sg_${ship.id}`;
  const hull = ship.hull || '#1a2740';
  return `<svg viewBox="-28 -22 56 44" width="84" height="66" aria-hidden="true">
    <defs>
      <linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#c8dcff" stop-opacity="0.55"/>
        <stop offset="38%" stop-color="${hull}"/>
        <stop offset="100%" stop-color="#070a14"/>
      </linearGradient>
    </defs>
    <polygon points="-11,-5 -25,0 -11,5" fill="${ship.color}" opacity="0.6"/>
    <polygon points="-11,-2.2 -19,0 -11,2.2" fill="#ffffff" opacity="0.9"/>
    <path d="${d}" fill="url(#${gid})" stroke="${ship.color}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M14 0 L-9 0 M2 -4.5 L-10 -11.5 M2 4.5 L-10 11.5" stroke="${ship.accent}" stroke-width="0.9" opacity="0.4"/>
    <ellipse cx="2.5" cy="0" rx="7" ry="2.8" fill="${ship.accent}" opacity="0.9"/>
    <ellipse cx="4.5" cy="-0.8" rx="3" ry="0.8" fill="#ffffff"/>
  </svg>`;
}
