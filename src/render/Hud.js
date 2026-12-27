import { ARENA, ABILITIES, ABILITY_ORDER, MODES } from '../config.js';
import { formatDuration } from '../managers/StatsModel.js';

const FONT = '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';
const CYAN = '#00e5ff';
const PANEL = 'rgba(6, 10, 26, 0.76)';

// Module-level smooth trailing damage ghost bar (purely visual)
let _ghostHealth = 100;
let _lastHealth = 100;

function cutRect(ctx, x, y, w, h, cut = 8) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - cut);
  ctx.lineTo(x + w - cut, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + cut);
  ctx.closePath();
}

function gaugeBar(ctx, x, y, w, h, frac, ghostFrac, color, flash) {
  ctx.save();
  cutRect(ctx, x, y, w, h, 5);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.save();
  ctx.clip();

  // Delayed trailing red/white damage bar (classic shooter feedback)
  if (ghostFrac > frac) {
    ctx.fillStyle = 'rgba(255, 92, 122, 0.72)';
    ctx.fillRect(x + 2, y + 2, (w - 4) * Math.max(0, Math.min(1, ghostFrac)), h - 4);
  }

  // Active glowing fill
  const fw = Math.max(0, (w - 4) * Math.max(0, Math.min(1, frac)));
  if (fw > 0) {
    ctx.fillStyle = flash ? '#ffffff' : color;
    ctx.fillRect(x + 2, y + 2, fw, h - 4);
    // Subtle top specular highlight strip
    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.fillRect(x + 2, y + 2, fw, Math.max(2, (h - 4) * 0.32));
  }
  ctx.restore();

  cutRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 5);
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

function text(ctx, str, x, y, size, color, align = 'left', weight = 600, glow = false) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  if (glow) {
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
    ctx.restore();
  } else {
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }
}

function comboColor(mult) {
  if (mult >= 5) return '#00e5ff';
  if (mult >= 3.5) return '#ff3df2';
  if (mult >= 2.2) return '#ff8b2b';
  return '#ffd23f';
}

function abilityIcon(ctx, id, cx, cy, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (id === 'dash') {
    ctx.moveTo(cx - 12, cy - 9); ctx.lineTo(cx - 2, cy); ctx.lineTo(cx - 12, cy + 9);
    ctx.moveTo(cx + 1, cy - 9); ctx.lineTo(cx + 11, cy); ctx.lineTo(cx + 1, cy + 9);
  } else if (id === 'pulse') {
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.moveTo(cx + 12, cy); ctx.arc(cx, cy, 12, 0, Math.PI * 2);
  } else {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const px = cx + Math.cos(a) * 12;
      const py = cy + Math.sin(a) * 12;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
  ctx.stroke();
}

/**
 * Draw the translucent holographic in-game HUD on canvas.
 */
export function drawHud(ctx, f) {
  const s = f.session;
  const p = s.player;
  const W = ARENA.width;
  const now = f.time || 0;
  ctx.textBaseline = 'alphabetic';

  // Smooth damage ghost decay
  if (p.health > _lastHealth || s.elapsed < 0.1) _ghostHealth = p.health;
  else if (_ghostHealth > p.health) _ghostHealth = Math.max(p.health, _ghostHealth - 0.55);
  _lastHealth = p.health;

  // ----- health & energy (top-left) -----
  const hullFrac = p.health / p.maxHealth;
  const lowHull = hullFrac < 0.35;
  const hullColor = lowHull ? '#ff4d6d' : '#43ff9a';
  const blink = lowHull && Math.sin(now * 10) > 0;

  text(ctx, lowHull ? 'CRITICAL HULL' : 'HULL INTEGRITY', 26, 30, 11, lowHull ? (blink ? '#ffffff' : '#ff4d6d') : '#9fb0d0', 'left', 800, lowHull);
  gaugeBar(ctx, 26, 36, 248, 17, hullFrac, _ghostHealth / p.maxHealth, hullColor, p.hitFlash > 0.2);
  text(ctx, `${Math.ceil(p.health)}%`, 282, 49, 13, lowHull ? '#ff9aa8' : '#e8f1ff', 'left', 800);

  text(ctx, 'ENERGY CELL', 26, 72, 10.5, '#9fb0d0', 'left', 700);
  gaugeBar(ctx, 26, 77, 248, 10, p.energy / p.maxEnergy, 0, CYAN, false);
  text(ctx, `${Math.floor(p.energy)}`, 282, 86, 11, '#8eefff', 'left', 700);

  // Near-miss graze counter pill (when active this run)
  let leftY = 108;
  if (s.grazes > 0) {
    text(ctx, `⚡ ${s.grazes} CLOSE CALL${s.grazes === 1 ? '' : 'S'}`, 26, leftY, 10.5, '#00e5ff', 'left', 700);
    leftY += 20;
  }

  // Active weapon / overdrive power-up timer pill
  if (s.powerup) {
    const pw = s.powerup;
    const frac = Math.max(0, Math.min(1, pw.timer / pw.duration));
    const lbl = pw.id === 'overdrive' ? 'OVERDRIVE 2×' : pw.name;
    cutRect(ctx, 26, leftY - 12, 200, 22, 5);
    ctx.fillStyle = PANEL;
    ctx.fill();
    ctx.fillStyle = pw.color;
    ctx.globalAlpha = 0.28;
    ctx.fillRect(28, leftY - 10, 196 * frac, 18);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = pw.color;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    text(ctx, `${lbl}  ${pw.timer.toFixed(1)}s`, 36, leftY + 2, 10.5, pw.color, 'left', 800, true);
    leftY += 26;
  }

  // ----- timer (top-centre) -----
  const limited = s.timeLeft !== null;
  const t = limited ? s.timeLeft : s.elapsed;
  const low = limited && s.timeLeft <= 10;
  text(ctx, formatDuration(limited ? Math.ceil(t) : t), W / 2, 46, 36, low ? '#ff4d6d' : '#ffffff', 'center', 800, true);
  text(ctx, limited ? 'TIME REMAINING' : 'SURVIVED', W / 2, 64, 10.5, low ? '#ff9aa8' : '#9fb0d0', 'center', 700);

  // ----- active boss health bar (centered below timer) -----
  if (s.bosses && s.bosses.active) {
    const b = s.bosses.boss;
    const bw = 380;
    const bx = W / 2 - bw / 2;
    const by = 80;
    text(ctx, `${b.name}  ·  MK ${b.tier}`, W / 2, by - 4, 10.5, b.def.color, 'center', 800, true);
    gaugeBar(ctx, bx, by, bw, 14, b.hp / b.maxHp, b.ghostHp / b.maxHp, b.def.color, b.hitFlash > 0.2);
    text(ctx, `${Math.ceil(b.hp)} / ${b.maxHp}`, W / 2, by + 11, 9.5, '#ffffff', 'center', 800);
  }

  // ----- score & combo (top-right) -----
  text(ctx, String(s.score.score).padStart(6, '0'), W - 26, 46, 34, '#ffffff', 'right', 800, true);
  text(ctx, MODES[s.mode.id].short.toUpperCase(), W - 26, 64, 10.5, '#9fb0d0', 'right', 700);
  if (s.score.combo > 1) {
    const mult = s.score.multiplier;
    const cCol = comboColor(mult);
    const frac = Math.max(0, Math.min(1, s.score.comboTimer / 3));
    text(ctx, `x${mult.toFixed(1)}`, W - 26, 98, 28, cCol, 'right', 900, true);
    text(ctx, `${s.score.combo} CHAIN`, W - 26, 114, 10.5, cCol, 'right', 800);
    ctx.fillStyle = 'rgba(8, 12, 28, 0.75)';
    ctx.fillRect(W - 26 - 104, 120, 104, 4);
    ctx.fillStyle = cCol;
    ctx.fillRect(W - 26 - 104 * frac, 120, 104 * frac, 4);
  }

  // ----- daily objectives (left, under bars) -----
  if (f.dailyProgress) {
    let y = Math.max(leftY + 4, 122);
    for (const o of f.dailyProgress) {
      cutRect(ctx, 26, y - 13, 258, 23, 5);
      ctx.fillStyle = PANEL;
      ctx.fill();
      ctx.strokeStyle = o.done ? 'rgba(67,255,154,0.55)' : 'rgba(0,229,255,0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();
      text(ctx, `${o.done ? '✔' : '○'} ${o.label}`, 34, y + 2, 11, o.done ? '#43ff9a' : '#dce6ff', 'left', 600);
      if (!o.done) text(ctx, `${o.value}/${o.target}`, 274, y + 2, 11, '#9fb0d0', 'right', 700);
      y += 27;
    }
  }

  // ----- abilities (bottom-centre) -----
  const size = 60;
  const gap = 16;
  const startX = W / 2 - (ABILITY_ORDER.length * size + (ABILITY_ORDER.length - 1) * gap) / 2;
  const y0 = ARENA.height - size - 26;
  if (!f.hideAbilities) ABILITY_ORDER.forEach((id, i) => {
    const x = startX + i * (size + gap);
    const st = p.abilityStatus(id);
    const def = ABILITIES[id];
    const color = st.active ? '#ffffff' : st.ready ? CYAN : (!st.affordable ? '#ff9a4d' : '#56648a');

    ctx.save();
    cutRect(ctx, x, y0, size, size, 9);
    ctx.fillStyle = st.ready ? 'rgba(0, 42, 62, 0.72)' : PANEL;
    ctx.fill();

    if (st.cooldown > 0) {
      ctx.save();
      ctx.clip();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.beginPath();
      ctx.moveTo(x + size / 2, y0 + size / 2);
      ctx.arc(x + size / 2, y0 + size / 2, size, -Math.PI / 2, -Math.PI / 2 + st.cooldownFrac * Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    cutRect(ctx, x + 0.5, y0 + 0.5, size - 1, size - 1, 9);
    if (st.ready) {
      ctx.shadowColor = CYAN;
      ctx.shadowBlur = 10;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = st.ready ? 2 : 1.1;
    ctx.stroke();
    ctx.shadowBlur = 0;

    abilityIcon(ctx, id, x + size / 2, y0 + size / 2 - 4, color);
    if (st.cooldown > 0.05) text(ctx, st.cooldown.toFixed(1), x + size / 2, y0 + size - 7, 11.5, '#ffffff', 'center', 800);
    else if (!st.affordable) text(ctx, `${def.cost}⚡`, x + size / 2, y0 + size - 7, 10.5, '#ff9a4d', 'center', 700);
    else text(ctx, def.name.split(' ')[1].toUpperCase(), x + size / 2, y0 + size - 7, 8.5, '#9beeff', 'center', 700);

    // Keycap badge below slot
    text(ctx, f.labels[id] || '', x + size / 2, y0 + size + 16, 12, st.ready ? '#eaf6ff' : '#6b7aa0', 'center', 800);

    if (st.active && id === 'shield') {
      ctx.fillStyle = CYAN;
      ctx.fillRect(x + 4, y0 - 6, (size - 8) * (p.shieldTime / def.duration), 3.5);
    }
    ctx.restore();
  });

  // ----- cinematic banner -----
  const b = s.bannerState;
  if (b.timer > 0) {
    const a = Math.min(1, b.timer * 2.2);
    ctx.save();
    ctx.globalAlpha = a;
    const bw = 380;
    const bx = W / 2 - bw / 2;
    const by = 132;
    const bg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    bg.addColorStop(0, 'rgba(6,10,24,0)');
    bg.addColorStop(0.5, 'rgba(6,10,24,0.82)');
    bg.addColorStop(1, 'rgba(6,10,24,0)');
    ctx.fillStyle = bg;
    ctx.fillRect(bx, by - 26, bw, 42);
    ctx.fillStyle = b.color;
    ctx.fillRect(W / 2 - 90, by - 26, 180, 1.5);
    ctx.fillRect(W / 2 - 90, by + 14.5, 180, 1.5);
    text(ctx, b.text, W / 2, by + 3, 24, b.color, 'center', 900, true);
    ctx.restore();
  }

  if (f.fps) text(ctx, `${f.fps} FPS`, 26, ARENA.height - 12, 11, '#6b7aa0', 'left', 700);
}
