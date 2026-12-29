import { MODES, SHIPS } from '../config.js';
import { formatDuration } from '../managers/StatsModel.js';
import { computeRank } from '../managers/LeaderboardManager.js';
import { drawShipCraft } from './SpriteArt.js';

const W = 1200;
const H = 630;
const FONT = '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';

export function buildShareText({ result, pilotName = 'PILOT', url = '' }) {
  const rank = computeRank(result);
  const modeName = MODES[result.mode]?.name || result.mode;
  const parts = [
    `I scored ${Math.floor(result.score).toLocaleString('en-US')} [${rank.grade}] in RIFT RUSH (${modeName})!`,
    `⏱ ${formatDuration(result.time)} · ☠ ${result.kills} kills${result.bossKills ? ` · ♛ ${result.bossKills} boss${result.bossKills > 1 ? 'es' : ''}` : ''} · ⚡ ${result.grazes || 0} close calls · x${result.maxCombo} max combo`,
    `Pilot: ${pilotName}${url ? ` — Play: ${url}` : ''}`,
  ];
  return parts.join('\n');
}

/**
 * Render a 1200x630 social-ready PNG run-score card on an offscreen canvas.
 * @returns {Promise<Blob>}
 */
export async function generateScoreCardBlob({ result, pilotName = 'PILOT', ship = SHIPS[0], streak = 0 }) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const rank = computeRank(result);
  const modeName = (MODES[result.mode]?.name || result.mode).toUpperCase();

  // Cosmic background gradient
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.45, 60, W * 0.5, H * 0.5, W * 0.72);
  bg.addColorStop(0, '#141236');
  bg.addColorStop(0.55, '#07091b');
  bg.addColorStop(1, '#020309');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle nebula blooms
  for (const [x, y, r, col] of [
    [260, 170, 320, 'rgba(0, 229, 255, 0.16)'],
    [940, 440, 360, 'rgba(255, 61, 242, 0.16)'],
    [600, 300, 260, 'rgba(255, 216, 77, 0.08)'],
  ]) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  // Rift rings
  ctx.save();
  ctx.translate(W - 220, 250);
  for (let i = 0; i < 3; i++) {
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(0,229,255,0.22)' : 'rgba(255,61,242,0.2)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([28 + i * 12, 16 + i * 8]);
    ctx.beginPath(); ctx.arc(0, 0, 110 + i * 48, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();

  // Outer sleek frame
  ctx.strokeStyle = 'rgba(0, 229, 255, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, W - 56, H - 56);
  ctx.strokeStyle = '#ff3df2';
  ctx.lineWidth = 5;
  const c = 38;
  for (const [x, y, dx, dy] of [[28, 28, 1, 1], [W - 28, 28, -1, 1], [28, H - 28, 1, -1], [W - 28, H - 28, -1, -1]]) {
    ctx.beginPath(); ctx.moveTo(x, y + dy * c); ctx.lineTo(x, y); ctx.lineTo(x + dx * c, y); ctx.stroke();
  }

  // Header: Logo + Mode
  ctx.textBaseline = 'alphabetic';
  ctx.font = `900 44px ${FONT}`;
  ctx.fillStyle = '#00e5ff';
  ctx.fillText('RIFT', 68, 98);
  ctx.fillStyle = '#ff3df2';
  ctx.fillText('RUSH', 180, 98);
  ctx.font = `700 18px ${FONT}`;
  ctx.fillStyle = '#9fb0d0';
  ctx.fillText(`${modeName}  ·  ${pilotName}`, 68, 130);

  // Rank badge (right side)
  ctx.save();
  ctx.translate(W - 220, 250);
  ctx.fillStyle = 'rgba(8, 12, 28, 0.82)';
  ctx.strokeStyle = rank.color;
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(0, 0, 94, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.font = `900 84px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = rank.color;
  ctx.shadowColor = rank.color;
  ctx.shadowBlur = 24;
  ctx.fillText(rank.grade, 0, 26);
  ctx.shadowBlur = 0;
  ctx.font = `800 15px ${FONT}`;
  ctx.fillStyle = '#eef4ff';
  ctx.fillText(rank.title, 0, 56);
  ctx.restore();

  // Giant score readout
  ctx.textAlign = 'left';
  ctx.font = `700 20px ${FONT}`;
  ctx.fillStyle = '#00e5ff';
  ctx.fillText(result.leaderboardRank === 1 ? '★ NEW #1 LOCAL RECORD' : result.newHighScore ? '★ NEW HIGH SCORE' : 'FINAL SCORE', 68, 212);

  ctx.save();
  ctx.font = `900 112px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0, 229, 255, 0.5)';
  ctx.shadowBlur = 26;
  ctx.fillText(Math.floor(result.score).toLocaleString('en-US'), 64, 316);
  ctx.restore();

  // Player's shaded spacecraft preview
  ctx.save();
  ctx.translate(W - 220, 412);
  ctx.scale(2.6, 2.6);
  drawShipCraft(ctx, ship, { thrust: 0.9, bank: -0.25, time: 1.2, glow: 2 });
  ctx.restore();

  // Stats strip
  const stats = [
    ['SURVIVED', formatDuration(result.time)],
    ['KILLS', String(result.kills || 0)],
    ['BOSSES', String(result.bossKills || 0)],
    ['CLOSE CALLS', String(result.grazes || 0)],
    ['MAX COMBO', `x${result.maxCombo || 0}`],
  ];
  let sx = 68;
  const sy = 445;
  for (const [label, val] of stats) {
    ctx.fillStyle = 'rgba(14, 20, 46, 0.78)';
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(sx, sy, 146, 92);
    ctx.strokeRect(sx, sy, 146, 92);
    ctx.font = `700 13px ${FONT}`;
    ctx.fillStyle = '#8fa0c8';
    ctx.fillText(label, sx + 14, sy + 28);
    ctx.font = `900 32px ${FONT}`;
    ctx.fillStyle = '#eef4ff';
    ctx.fillText(val, sx + 14, sy + 72);
    sx += 160;
  }

  // Footer
  ctx.font = `600 16px ${FONT}`;
  ctx.fillStyle = '#7385ad';
  const dateStr = new Date().toISOString().slice(0, 10);
  const streakStr = streak > 0 ? `  ·  🔥 ${streak}-DAY STREAK` : '';
  ctx.fillText(`CAN YOU BEAT THIS RUN?${streakStr}  ·  ${dateStr}`, 68, H - 52);

  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}

export async function downloadScoreCard(opts) {
  const blob = await generateScoreCardBlob(opts);
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  a.download = `riftrush-${Math.floor(opts.result.score)}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

/**
 * Share score card via Web Share API (with PNG file if supported), falling back to
 * clipboard text + download notification.
 * @returns {Promise<'shared'|'copied'|'downloaded'>}
 */
export async function shareScoreCard(opts) {
  const shareUrl = typeof window !== 'undefined' && window.location.protocol.startsWith('http')
    ? `${window.location.origin}${window.location.pathname}`
    : '';
  const text = buildShareText({ result: opts.result, pilotName: opts.pilotName, url: shareUrl });
  const blob = await generateScoreCardBlob(opts);

  if (blob && typeof navigator !== 'undefined' && navigator.share) {
    try {
      const file = new File([blob], `riftrush-${Math.floor(opts.result.score)}.png`, { type: 'image/png' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ title: 'Rift Rush Score Card', text, files: [file] });
        return 'shared';
      }
      await navigator.share({ title: 'Rift Rush Score', text });
      return 'shared';
    } catch (err) {
      if (err && err.name === 'AbortError') return 'shared';
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      if (blob) await downloadScoreCard(opts);
      return 'copied';
    } catch { /* fall through */ }
  }

  await downloadScoreCard(opts);
  return 'downloaded';
}
