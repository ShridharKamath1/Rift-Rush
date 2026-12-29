import { MODES, MODE_ORDER, ABILITIES, ABILITY_ORDER, ENEMIES, BINDING_ORDER, BINDING_LABELS, GAME_VERSION, SHIPS } from '../config.js';
import { formatDuration } from '../managers/StatsModel.js';
import { computeRank } from '../managers/LeaderboardManager.js';
import { keyLabel } from '../input/InputManager.js';
import { shipSvg } from '../render/SpriteArt.js';

/**
 * Pure view functions: data in, HTML string out. No DOM access, so they are unit-testable
 * and the UIManager only has to assign innerHTML when a screen is shown.
 */

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const num = (n) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.floor(v).toLocaleString('en-US') : '0';
};
const back = '<button class="btn ghost" data-action="back">← Back</button>';

function xpBar(info) {
  const label = info.maxed ? 'MAX LEVEL' : `${num(info.into)} / ${num(info.needed)} XP`;
  return `<div class="xp"><div class="xp-top"><span>LEVEL ${info.level}</span><span>${label}</span></div>
    <div class="meter"><i style="width:${Math.round(info.fraction * 100)}%"></i></div></div>`;
}

export function mainMenu({ levelInfo, dailyPending, persistent }) {
  return `
  <div class="panel menu">
    <h1 class="logo" aria-label="Rift Rush"><span>RIFT</span><span class="alt">RUSH</span></h1>
    <p class="tagline">Survive the collapsing rift.</p>
    <nav class="stack">
      <button class="btn primary" data-action="goto" data-screen="modes">Play</button>
      <button class="btn" data-action="goto" data-screen="daily">Daily Challenge${dailyPending ? ' <span class="badge">NEW</span>' : ''}</button>
      <button class="btn" data-action="goto" data-screen="leaderboard">Leaderboard</button>
      <button class="btn" data-action="goto" data-screen="customize">Hangar</button>
      <button class="btn" data-action="goto" data-screen="achievements">Achievements</button>
      <button class="btn" data-action="goto" data-screen="stats">Statistics</button>
      <button class="btn" data-action="goto" data-screen="settings">Settings</button>
      <button class="btn ghost" data-action="goto" data-screen="howto">How to Play</button>
    </nav>
    ${xpBar(levelInfo)}
    ${persistent ? '' : '<p class="warn">Progress cannot be saved in this browser (storage unavailable).</p>'}
    <p class="version">v${GAME_VERSION}</p>
  </div>`;
}

export function modeSelect({ highScores, daily }) {
  const cards = MODE_ORDER.map((id) => {
    const m = MODES[id];
    const extra = id === 'daily'
      ? `<p class="meta">${daily.allDone ? 'All objectives complete today' : `${daily.objectives.filter((o) => o.done).length}/3 objectives today`}</p>`
      : '';
    return `<article class="card mode">
      <h3>${esc(m.name)}</h3>
      <p class="lead">${esc(m.tagline)}</p>
      <p>${esc(m.objective)}</p>
      <ul>${m.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
      <p class="meta">Best: <b>${num(highScores[id] || 0)}</b></p>${extra}
      <button class="btn primary" data-action="start" data-mode="${id}">Start</button>
    </article>`;
  }).join('');
  return `<div class="panel wide"><header><h2>Select Mode</h2></header><div class="grid3">${cards}</div><footer>${back}</footer></div>`;
}

export function howTo({ labels }) {
  const abil = ABILITY_ORDER.map((id) => `<li><b>${esc(ABILITIES[id].name)}</b> <kbd>${esc(labels[id])}</kbd> — ${esc(ABILITIES[id].desc)}</li>`).join('');
  const names = { drifter: 'Drifter – flies straight.', weaver: 'Weaver – sways side to side.', chaser: 'Chaser – homes in on you, but you can outrun it.', dasher: 'Dasher – stops, shows a warning line, then charges.', splitter: 'Splitter – bursts into two shards when destroyed.' };
  const foes = Object.keys(names).map((id) => `<li><i class="dot" style="background:${ENEMIES[id].color}"></i>${esc(names[id])}</li>`).join('');
  return `<div class="panel wide"><header><h2>How to Play</h2></header>
    <div class="grid2">
      <section class="card"><h3>Controls</h3>
        <p>Move with <kbd>${esc(labels.up)}</kbd><kbd>${esc(labels.left)}</kbd><kbd>${esc(labels.down)}</kbd><kbd>${esc(labels.right)}</kbd> or the arrow keys. Pause with <kbd>${esc(labels.pause)}</kbd> or <kbd>Esc</kbd>. On touch devices use the joystick on the left and the ability buttons on the right.</p>
        <ul>${abil}</ul></section>
      <section class="card"><h3>Survive</h3>
        <p>Collect <b style="color:#7dff6b">orbs</b> for energy and points, <b style="color:#ff8fd0">repair cores</b> for health and <b style="color:#ffd23f">time shards</b> (Time Attack). Chain pickups and kills to build a score multiplier up to x5; taking damage breaks it.</p>
        <p><b>Razor-Edge Graze:</b> skim dangerously close to enemies or boss orbs to spark a <b style="color:#00e5ff">Close Call</b> for bonus energy, score &amp; combo!</p>
        <p><b>Power-Ups &amp; Bosses:</b> grab <b style="color:#38e8ff">Twin Plasma</b>, <b style="color:#ff52f6">Tri-Spread</b>, or <b style="color:#ffd84d">Overdrive (2× score)</b> to unleash auto-fire cannons. A <b>Rift Boss</b> warps in every ~90s — ram it with Phase Dash, blast it with Rift Pulse, or shred it with overdrive fire!</p>
        <ul>${foes}</ul>
        <p>A <b>Rift Surge</b> wall of drifters sweeps the arena every ~30 seconds. Watch for the pulsing <b>emerald safe corridor</b>.</p></section>
    </div><footer>${back}</footer></div>`;
}

function slider(key, label, value) {
  const pct = Math.round(value * 100);
  return `<label class="row"><span>${label}</span>
    <input type="range" min="0" max="100" step="1" value="${pct}" data-setting="${key}" data-scale="100" aria-label="${label}">
    <output data-out="${key}">${pct}%</output></label>`;
}

function toggle(key, label, value) {
  return `<label class="row"><span>${label}</span><input type="checkbox" data-setting="${key}" ${value ? 'checked' : ''}><span class="switch" aria-hidden="true"></span></label>`;
}

function select(key, label, value, options) {
  return `<label class="row"><span>${label}</span><select data-setting="${key}">${options.map(([v, t]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
}

export function settings({ settings: s, rebinding, confirmReset }) {
  const keys = BINDING_ORDER.map((a) => `<div class="row"><span>${esc(BINDING_LABELS[a])}</span>
      <button class="btn small ${rebinding === a ? 'listening' : ''}" data-action="rebind" data-bind="${a}">${rebinding === a ? 'Press a key…' : esc(keyLabel(s.bindings[a]))}</button></div>`).join('');
  return `<div class="panel wide"><header><h2>Settings</h2></header>
    <div class="grid2">
      <section class="card"><h3>Audio</h3>
        ${slider('masterVolume', 'Master volume', s.masterVolume)}
        ${slider('musicVolume', 'Music volume', s.musicVolume)}
        ${slider('sfxVolume', 'Sound effects volume', s.sfxVolume)}
        ${toggle('muted', 'Mute all audio', s.muted)}
        <h3>Graphics</h3>
        ${select('quality', 'Graphics quality', s.quality, [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']])}
        ${toggle('particles', 'Particle effects', s.particles)}
        ${toggle('screenShake', 'Screen shake', s.screenShake)}
        ${toggle('showFps', 'Show FPS counter', s.showFps)}
      </section>
      <section class="card"><h3>Controls</h3>
        <label class="row"><span>Control sensitivity</span>
          <input type="range" min="50" max="150" step="5" value="${Math.round(s.sensitivity * 100)}" data-setting="sensitivity" data-scale="100" aria-label="Control sensitivity">
          <output data-out="sensitivity">${Math.round(s.sensitivity * 100)}%</output></label>
        ${select('touchControls', 'Mobile controls', s.touchControls, [['auto', 'Auto-detect'], ['on', 'Always on'], ['off', 'Off']])}
        <h4>Keyboard (arrow keys and Esc always work)</h4>
        ${keys}
        <div class="row"><button class="btn small ghost" data-action="reset-bindings">Reset keys to default</button></div>
        <h3>Data</h3>
        <div class="row"><span>Erase all progress</span>
          <button class="btn small danger" data-action="reset-save">${confirmReset ? 'Click again to confirm' : 'Reset progress'}</button></div>
      </section>
    </div><footer>${back}</footer></div>`;
}

export function stats({ stats: st, highScores, levelInfo, achievementsUnlocked, achievementsTotal }) {
  const card = (label, value, sub = '') => `<div class="stat"><span class="k">${label}</span><span class="v">${value}</span>${sub ? `<span class="s">${sub}</span>` : ''}</div>`;
  return `<div class="panel wide"><header><h2>Statistics</h2></header>
    ${xpBar(levelInfo)}
    <div class="grid3">
      ${card('Games played', num(st.gamesPlayed))}
      ${card('Total playtime', formatDuration(st.playtime))}
      ${card('Highest score', num(st.highScore))}
      ${card('Longest survival', formatDuration(st.longestSurvival))}
      ${card('Enemies defeated', num(st.enemiesDefeated))}
      ${card('Collectibles', num(st.collectibles), `${num(st.orbs)} orbs · ${num(st.repairs)} repairs · ${num(st.shards)} shards`)}
      ${card('Close calls', num(st.grazes || 0), 'Near-miss grazes')}
      ${card('Achievements', `${achievementsUnlocked}/${achievementsTotal}`)}
      ${card('Best combo', num(st.maxCombo))}
    </div>
    <h3 class="sub">Best scores by mode</h3>
    <div class="grid3">${MODE_ORDER.map((id) => card(esc(MODES[id].name), num(highScores[id] || 0))).join('')}</div>
    <footer>${back}</footer></div>`;
}

export function achievements({ list }) {
  const done = list.filter((a) => a.unlocked).length;
  const items = list.map((a) => `<article class="card ach ${a.unlocked ? 'done' : ''}">
      <div class="icon" aria-hidden="true">${esc(a.icon)}</div>
      <div><h3>${esc(a.name)}</h3><p>${esc(a.desc)}</p>
        <div class="meter small"><i style="width:${Math.round(a.progress * 100)}%"></i></div>
        <p class="meta">${a.unlocked ? `Unlocked · +${num(a.xp)} XP` : `${num(a.value)} / ${num(a.target)}${esc(a.unit)} · +${num(a.xp)} XP`}</p></div>
    </article>`).join('');
  return `<div class="panel wide"><header><h2>Achievements <small>${done}/${list.length}</small></h2></header><div class="grid3">${items}</div><footer>${back}</footer></div>`;
}

export function daily({ state }) {
  const objs = state.objectives.map((o) => `<li class="${o.done ? 'done' : ''}"><span class="check" aria-hidden="true">${o.done ? '✔' : ''}</span><span>${esc(o.label)}</span><b>+${num(o.xp)} XP</b></li>`).join('');
  const track = (state.streakTrack || []).map((s) => `<div class="streak-day ${s.claimed ? 'claimed' : ''} ${s.current ? 'current' : ''}">
      <span class="sd-d">D${num(s.day)}${s.day === 7 ? '+' : ''}</span>
      <span class="sd-xp">+${num(s.xp)}</span>
      <span class="sd-lbl">${esc(s.label)}</span>
    </div>`).join('');
  return `<div class="panel wide"><header><h2>Daily Challenge</h2><p class="meta">${esc(state.date)} · ${state.streak > 0 ? `🔥 ${num(state.streak)}-day streak` : 'Start a streak today!'}</p></header>
    <ul class="objectives">${objs}</ul>
    <h3 class="sub">7-Day Streak Rewards</h3>
    <div class="streak-track">${track}</div>
    <p class="meta">${state.checkInClaimed ? '✔ Daily check-in XP claimed.' : `Play a daily run (10s+) for a +${num(state.checkInXp || 25)} XP check-in reward.`} ${state.bonusClaimed ? 'All-clear & streak bonus claimed today!' : `Clear all three for +${num(state.bonusXp)} XP + streak bonus (+${num(state.nextReward ? state.nextReward.xp : 40)} XP).`} Today's best: <b>${num(state.bestScore)}</b></p>
    <div class="actions"><button class="btn primary" data-action="start" data-mode="daily">Play Daily</button>${back}</div></div>`;
}

export function leaderboard({ mode, entries, pilotName }) {
  const tabs = MODE_ORDER.map((id) => `<button class="btn small ${id === mode ? 'primary' : 'ghost'}" data-action="lb-mode" data-mode="${id}">${esc(MODES[id].short)}</button>`).join('');
  const rows = entries.length
    ? entries.map((e, i) => {
        const ship = SHIPS.find((s) => s.id === e.ship) || SHIPS[0];
        const cls = i === 0 ? 'gold' : i === 1 ? 'silver' : i === 2 ? 'bronze' : '';
        return `<tr class="${cls}">
          <td class="rank">#${i + 1}</td>
          <td><span class="lb-dot" style="background:${ship.color}"></span>${esc(e.name)}</td>
          <td class="num"><b>${num(e.score)}</b></td>
          <td class="num">${esc(formatDuration(Number.isFinite(Number(e.time)) ? Number(e.time) : 0))}</td>
          <td class="num">${num(e.bosses || 0)}</td>
          <td class="num">x${num(e.maxCombo || 0)}</td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="6" class="lb-empty">No runs recorded in this mode yet. Launch a sortie to claim #1!</td></tr>';
  return `<div class="panel wide">
    <header><h2>Leaderboard</h2><p class="meta">Global Top 10 · Save your pilot callsign for leaderboards &amp; share cards</p></header>
    <div class="lb-bar">
      <div class="lb-tabs">${tabs}</div>
      <div class="pilot-edit">
        <label class="meta" for="pilot-name">CALLSIGN</label>
        <input id="pilot-name" type="text" maxlength="14" pattern="[A-Za-z0-9 _-]{1,14}" value="${esc(pilotName)}" data-setting="pilotName" placeholder="PILOT" autocomplete="off" spellcheck="false">
      </div>
    </div>
    <div class="lb-wrap">
      <table class="lb-table">
        <thead><tr><th>Rank</th><th>Pilot</th><th class="num">Score</th><th class="num">Time</th><th class="num">Bosses</th><th class="num">Combo</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <footer>${back}</footer>
  </div>`;
}

export function customize({ catalogue, levelInfo }) {
  const ship = (c) => `<button class="card cosmetic ${c.selected ? 'selected' : ''}" data-action="select-cosmetic" data-kind="ship" data-id="${c.id}" ${c.locked ? 'disabled' : ''}>
      ${shipSvg(c)}<h3>${esc(c.name)}</h3><p class="role">${esc(c.role || 'Interceptor')}</p><p class="meta">${c.locked ? `Unlocks at level ${c.level}` : c.selected ? 'Equipped' : 'Select'}</p></button>`;
  const trail = (c) => `<button class="card cosmetic ${c.selected ? 'selected' : ''}" data-action="select-cosmetic" data-kind="trail" data-id="${c.id}" ${c.locked ? 'disabled' : ''}>
      <i class="swatch" style="background:linear-gradient(90deg, ${c.color || '#00e5ff'}, transparent); color:${c.color || '#00e5ff'}"></i><h3>${esc(c.name)} trail</h3><p class="meta">${c.locked ? `Unlocks at level ${c.level}` : c.selected ? 'Equipped' : 'Select'}</p></button>`;
  return `<div class="panel wide"><header><h2>Hangar</h2></header>${xpBar(levelInfo)}
    <h3 class="sub">Ships</h3><div class="grid3">${catalogue.ships.map(ship).join('')}</div>
    <h3 class="sub">Engine trails</h3><div class="grid4">${catalogue.trails.map(trail).join('')}</div>
    <footer>${back}</footer></div>`;
}

export function pause({ modeName }) {
  return `<div class="panel narrow"><h2>Paused</h2><p class="meta">${esc(modeName)}</p>
    <nav class="stack">
      <button class="btn primary" data-action="resume">Resume</button>
      <button class="btn" data-action="restart">Restart</button>
      <button class="btn" data-action="goto" data-screen="settings">Settings</button>
      <button class="btn ghost" data-action="quit">Main Menu</button>
    </nav></div>`;
}

export function gameOver({ result }) {
  const r = result;
  const rank = computeRank(r);
  const title = r.completed ? (r.mode === 'daily' ? 'Rift Stabilised' : "Time's Up") : 'Hull Destroyed';
  const ach = r.newAchievements.length
    ? `<h3 class="sub">Achievements unlocked</h3><ul class="chips">${r.newAchievements.map((a) => `<li>${esc(a.icon)} ${esc(a.name)} <b>+${a.xp} XP</b></li>`).join('')}</ul>` : '';
  const dailyChips = [];
  if (r.daily) {
    if (r.daily.checkInAwarded) dailyChips.push('<li>☀ Daily check-in <b>+25 XP</b></li>');
    for (const o of r.daily.newlyCompleted) dailyChips.push(`<li>✔ ${esc(o.label)} <b>+${o.xp} XP</b></li>`);
    if (r.daily.bonusAwarded) dailyChips.push('<li>★ All-clear bonus <b>+100 XP</b></li>');
    if (r.daily.streakReward) dailyChips.push(`<li>🔥 Day ${r.daily.streakReward.day} Streak (${esc(r.daily.streakReward.label)}) <b>+${r.daily.streakReward.xp} XP</b></li>`);
  }
  const daily = dailyChips.length ? `<h3 class="sub">Daily challenge</h3><ul class="chips">${dailyChips.join('')}</ul>` : '';
  const levelUp = r.levelAfter > r.levelBefore ? `<p class="levelup">LEVEL UP! ${num(r.levelBefore)} → ${num(r.levelAfter)}</p>` : '';
  const unlocked = r.unlockedCosmetics.length ? `<p class="meta">New in the Hangar: ${r.unlockedCosmetics.map((c) => esc(c.name)).join(', ')}</p>` : '';
  const lbBadge = r.leaderboardRank ? `<span class="lb-pill">#${num(r.leaderboardRank)} LOCAL</span>` : '';
  return `<div class="panel">
    <div class="go-head">
      <div><h2>${title}</h2><p class="meta">Best: ${num(r.bestScore)} ${lbBadge}</p></div>
      <div class="rank-badge" style="--rc:${rank.color}"><b>${rank.grade}</b><span>${rank.title}</span></div>
    </div>
    <p class="final">${num(r.score)}</p>
    ${r.newHighScore ? '<p class="newhigh">NEW HIGH SCORE</p>' : ''}
    <div class="grid4 compact">
      <div class="stat"><span class="k">Time</span><span class="v">${formatDuration(r.time)}</span></div>
      <div class="stat"><span class="k">Kills</span><span class="v">${num(r.kills)}</span></div>
      <div class="stat"><span class="k">Bosses</span><span class="v">${num(r.bossKills || 0)}</span></div>
      <div class="stat"><span class="k">Max combo</span><span class="v">x${num(r.maxCombo)}</span></div>
    </div>
    <p class="meta">+${num(r.xpGained)} XP · ⚡ ${num(r.grazes || 0)} close calls</p>${levelUp}${unlocked}
    ${xpBar(r.levelInfo)}${ach}${daily}
    <div class="share-row">
      <button class="btn small" data-action="share-card">📤 Share Score Card</button>
      <button class="btn small ghost" data-action="download-card">⬇ Save PNG</button>
      <button class="btn small ghost" data-action="goto" data-screen="leaderboard">🏆 Leaderboard</button>
    </div>
    <div class="actions"><button class="btn primary" data-action="retry">Play Again</button>
      <button class="btn" data-action="goto" data-screen="modes">Change Mode</button>
      <button class="btn ghost" data-action="quit">Main Menu</button></div></div>`;
}
