import { ARENA, MODES, MODE_ORDER, QUALITY, SHIPS, TRAILS, DEFAULT_BINDINGS } from './config.js';
import { EventBus } from './core/EventBus.js';
import { GameEngine } from './core/GameEngine.js';
import { GameStateManager, STATES } from './core/GameStateManager.js';
import { Session } from './game/Session.js';
import { ParticleSystem } from './systems/ParticleSystem.js';
import { SaveManager } from './managers/SaveManager.js';
import { AchievementManager } from './managers/AchievementManager.js';
import { ProgressionManager } from './managers/ProgressionManager.js';
import { DailyChallengeManager } from './managers/DailyChallengeManager.js';
import { LeaderboardManager } from './managers/LeaderboardManager.js';
import { createSupabaseLeaderboard } from './managers/SupabaseLeaderboard.js';
import { AudioManager } from './managers/AudioManager.js';
import { applyRunToStats, xpForRun } from './managers/StatsModel.js';
import { InputManager, keyLabel } from './input/InputManager.js';
import { TouchControls } from './input/TouchControls.js';
import { Renderer } from './render/Renderer.js';
import { shareScoreCard, downloadScoreCard } from './render/ScoreCard.js';
import { UIManager } from './ui/UIManager.js';
import * as views from './ui/views.js';

const MIN_COMMIT_SECONDS = 3; // abandoned runs shorter than this are discarded
const AUDIO_KEYS = new Set(['masterVolume', 'musicVolume', 'sfxVolume', 'muted']);

/**
 * Composition root: builds every subsystem, wires them together through the event bus and
 * drives the application lifecycle (boot -> menu -> playing <-> paused -> game over).
 */
class Game {
  constructor() {
    this.bus = new EventBus();
    this.state = new GameStateManager(this.bus);
    this.save = new SaveManager();
    this.save.load();
    this.settings = this.save.data.settings;

    this.canvas = document.getElementById('game');
    this.touchRoot = document.getElementById('touch');
    this.pauseButton = document.getElementById('btn-pause');

    this.renderer = new Renderer(this.canvas);
    this.particles = new ParticleSystem();
    this.audio = new AudioManager(this.settings);
    this.input = new InputManager(window);
    this.touch = new TouchControls(this.touchRoot, this.input);
    this.progression = new ProgressionManager(this.save);
    this.achievements = new AchievementManager(this.save);
    this.daily = new DailyChallengeManager(this.save);
    this.leaderboard = new LeaderboardManager(
  this.save,
  createSupabaseLeaderboard()
);
    this.lbMode = 'endless';
   this.ui = new UIManager(document.getElementById('screens'), document.getElementById('toasts'), {
  onAction: (action, data) => this.handleAction(action, data),
  onSetting: (key, value, commit) => this.handleSetting(key, value, commit),
});

this.leaderboard.onChange = () => {
  if (this.ui.current === 'leaderboard') {
    this.ui.refresh();
  }
};
this.leaderboard.onSubmitError = () => {
  this.ui.toast({ title: 'Global score not saved', body: 'Check your connection or adblocker and try again.', icon: '!', kind: 'warn' });
};
    this.engine = new GameEngine({
      update: (dt) => this.update(dt),
      render: (dt) => this.render(dt),
    });

    this.session = null;
    this.result = null;
    this.lastMode = 'endless';
    this.endTimer = 0;
    this.trailTimer = 0;
    this.heartbeatTimer = 0;
    this.rebinding = null;
    this.confirmReset = false;
    this.runAchievements = [];
    this.runAchievementXp = 0;
    this.runLevelBefore = 1;
    this.dailyProgress = null;
    this.dailyDone = new Set();
    this.labels = {};
    this.frame = { dt: 0, session: null, particles: this.particles, labels: this.labels, dailyProgress: null, fps: 0, ship: SHIPS[0], shakeEnabled: true, hideAbilities: false };
    this._disposers = [];
  }

  // ---------------------------------------------------------------- lifecycle

  init() {
    this._registerViews();
    this._wireEvents();
    this.applySettings();
    this.resize();
    this.state.transition(STATES.MENU);
    this.audio.setMusic('menu');
    this.ui.show('main', { push: false });
    this._reportSaveStatus();
    this._registerServiceWorker();
    this.engine.start();
  }

  _registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  dispose() {
    this.engine.stop();
    this.flushRun();
    for (const off of this._disposers) off();
    this._disposers.length = 0;
    this.input.dispose();
    this.touch.dispose();
    this.ui.dispose();
    this.audio.dispose();
  }

  _listen(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    this._disposers.push(() => target.removeEventListener(type, fn, opts));
  }

  _reportSaveStatus() {
    const status = this.save.loadStatus;
    if (status === 'corrupt') this.ui.toast({ title: 'Save data was damaged', body: 'Progress was reset. A backup of the old data was kept.', icon: '!', kind: 'warn' });
    else if (status === 'migrated') this.ui.toast({ title: 'Save upgraded', body: 'Your progress was carried over to the new format.', icon: '✔', kind: 'info' });
    else if (status === 'newer') this.ui.toast({ title: 'Save from a newer version', body: 'Loaded what could be read. A backup was kept.', icon: '!', kind: 'warn' });
    if (!this.save.persistent) this.ui.toast({ title: 'Progress will not be saved', body: 'Browser storage is unavailable.', icon: '!', kind: 'warn' });
    this.save.onError = () => this.ui.toast({ title: 'Could not save progress', body: 'Browser storage is full or blocked.', icon: '!', kind: 'warn' });
  }

  _wireEvents() {
    const unlock = () => this.audio.unlock();
    for (const type of ['pointerdown', 'keydown', 'touchend']) this._listen(window, type, unlock, { passive: true });

    this._listen(window, 'resize', () => this.resize());
    this._listen(window, 'orientationchange', () => this.resize());
    this._listen(document, 'visibilitychange', () => {
      if (document.hidden) {
        this.autoPause();
        this.audio.suspend();
      } else {
        this.audio.resume();
      }
    });
    this._listen(window, 'blur', () => this.autoPause());
    this._listen(window, 'pagehide', () => this.flushRun());
    this._listen(this.pauseButton, 'click', () => this.pause());

    this.input.onPause = (code) => this.onPauseKey(code);

    const b = this.bus;
    b.on('enemy:killed', (e) => this.fxKill(e));
    b.on('player:hit', (e) => this.fxHit(e));
    b.on('graze', (e) => this.fxGraze(e));
    b.on('dasher:lock', () => this.audio.play('dasher_lock'));
    b.on('dasher:dash', (e) => this.fxDasherDash(e));
    b.on('boss:warning', () => { this.audio.play('boss_warning'); this.renderer.addShake(10); });
    b.on('boss:spawn', (boss) => { this.particles.ring(boss.x, boss.y, 180, boss.def.color, 0.7, 5); this.renderer.addShake(16); });
    b.on('boss:hit', (e) => this.fxBossHit(e));
    b.on('boss:defeated', (e) => this.fxBossDefeated(e));
    b.on('bolt:fire', () => this.audio.play('bolt'));
    b.on('powerup', (e) => this.fxPowerup(e));
    b.on('collect', (e) => this.fxCollect(e));
    b.on('ability', (e) => this.fxAbility(e));
    b.on('ability:denied', () => this.audio.play('denied'));
    b.on('surge:warning', () => this.audio.play('surge'));
    b.on('timer:tick', () => this.audio.play('tick'));
    b.on('progress', (s) => this.onProgress(s));
    b.on('session:end', (info) => this.onSessionEnd(info));

    // Subtle holographic hover tick on menu buttons
    let lastHover = null;
    this._listen(document.getElementById('screens'), 'pointerover', (e) => {
      const btn = e.target.closest('button:not([disabled])');
      if (btn && btn !== lastHover) {
        lastHover = btn;
        this.audio.play('hover');
      } else if (!btn) {
        lastHover = null;
      }
    });
  }

  _registerViews() {
    const ui = this.ui;
    ui.registerView('main', () => views.mainMenu({ levelInfo: this.progression.levelInfo, dailyPending: !this.daily.getState().allDone, persistent: this.save.persistent }));
    ui.registerView('modes', () => views.modeSelect({ highScores: this.save.data.highScores, daily: this.daily.getState() }));
    ui.registerView('daily', () => views.daily({ state: this.daily.getState() }));
    ui.registerView('leaderboard', () => views.leaderboard({
      mode: this.lbMode,
      entries: this.leaderboard.list(this.lbMode),
      pilotName: this.leaderboard.pilotName,
    }));
    ui.registerView('customize', () => views.customize({ catalogue: this.progression.catalogue(), levelInfo: this.progression.levelInfo }));
    ui.registerView('achievements', () => views.achievements({ list: this.achievements.list(this.achievementContext()) }));
    ui.registerView('stats', () => views.stats({
      stats: this.save.data.stats, highScores: this.save.data.highScores, levelInfo: this.progression.levelInfo,
      achievementsUnlocked: this.achievements.unlockedCount, achievementsTotal: this.achievements.list(this.achievementContext()).length,
    }));
    ui.registerView('settings', () => views.settings({ settings: this.settings, rebinding: this.rebinding, confirmReset: this.confirmReset }));
    ui.registerView('howto', () => views.howTo({ labels: this.keyLabels() }));
    ui.registerView('pause', () => views.pause({ modeName: this.session ? this.session.mode.name : '' }));
    ui.registerView('gameover', () => views.gameOver({ result: this.result }));
  }

  achievementContext() {
    return { stats: this.save.data.stats, level: this.progression.level };
  }

  keyLabels() {
    const b = this.settings.bindings;
    const out = {};
    for (const k of Object.keys(DEFAULT_BINDINGS)) out[k] = keyLabel(b[k]);
    return out;
  }

  // ---------------------------------------------------------------- settings

  applySettings() {
    const s = this.settings;
    this.audio.applySettings(s);
    this.input.setBindings(s.bindings);
    this.input.setSensitivity(s.sensitivity);
    if (this.session) this.session.player.sensitivity = s.sensitivity;
    this.renderer.setQuality(s.quality);
    this.particles.enabled = s.particles;
    this.particles.setCap(QUALITY[s.quality].particleCap);
    this.labels = this.keyLabels();
    this.frame.labels = this.labels;
    this.updateTouchVisibility();
  }

  handleSetting(key, value, commit) {
    if (key === 'pilotName') {
      if (commit) {
        this.leaderboard.setPilotName(value);
        this.ui.refresh();
      }
      return;
    }
    if (key === 'bindings' || !Object.prototype.hasOwnProperty.call(this.settings, key)) return;
    let safeValue = value;
    if (key === 'masterVolume' || key === 'musicVolume' || key === 'sfxVolume') {
      const n = Number(value);
      if (!Number.isFinite(n)) return;
      safeValue = Math.min(1, Math.max(0, n));
    } else if (key === 'sensitivity') {
      const n = Number(value);
      if (!Number.isFinite(n)) return;
      safeValue = Math.min(1.5, Math.max(0.5, n));
    } else if (key === 'quality') {
      if (!Object.prototype.hasOwnProperty.call(QUALITY, value)) return;
    } else if (key === 'touchControls') {
      if (!['auto', 'on', 'off'].includes(value)) return;
    } else if (typeof this.settings[key] === 'boolean') {
      safeValue = Boolean(value);
    } else {
      return;
    }
    this.settings[key] = safeValue;
    if (AUDIO_KEYS.has(key)) this.audio.applySettings(this.settings);
    else if (key === 'quality') {
      this.renderer.setQuality(safeValue);
      this.particles.setCap(QUALITY[safeValue].particleCap);
      this.resize();
    } else if (key === 'particles') this.particles.enabled = safeValue;
    else if (key === 'sensitivity') {
      this.input.setSensitivity(safeValue);
      if (this.session) this.session.player.sensitivity = safeValue;
    } else if (key === 'touchControls') this.updateTouchVisibility();
    if (commit) {
      this.save.save();
      if (key === 'sfxVolume') this.audio.play('orb');
      else if (key !== 'masterVolume' && key !== 'musicVolume' && key !== 'sensitivity') this.audio.play('click');
    }
  }

  updateTouchVisibility() {
    const mode = this.settings.touchControls;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    this.touchEnabled = mode === 'on' || (mode === 'auto' && coarse);
    const playing = this.state.is(STATES.PLAYING);
    this.touchRoot.hidden = !(this.touchEnabled && playing);
    this.pauseButton.hidden = !playing;
    // 'in-run' covers playing AND paused: the "rotate your device" hint must stay visible after auto-pause.
    document.body.classList.toggle('in-run', playing || this.state.is(STATES.PAUSED));
  }

  // ---------------------------------------------------------------- resize

  resize() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const aspect = ARENA.width / ARENA.height;
    const w = Math.min(vw, vh * aspect);
    this.renderer.resize(Math.floor(w), Math.floor(w / aspect), window.devicePixelRatio || 1);
    const portrait = window.matchMedia && window.matchMedia('(orientation: portrait)').matches;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (portrait && coarse) this.autoPause();
  }

  // ---------------------------------------------------------------- UI actions

  handleAction(action, data) {
    switch (action) {
      case 'goto':
  this.confirmReset = false;
  this.audio.play('click');
  this.ui.show(data.screen);

  if (data.screen === 'leaderboard') {
    this.leaderboard.refresh(this.lbMode);
  }
  break;
      case 'back':
        this.confirmReset = false;
        this.audio.play('back');
        if (!this.ui.back()) this.ui.show(this.state.is(STATES.PAUSED) ? 'pause' : 'main', { push: false });
        break;
      case 'start': this.audio.play('start'); this.startRun(data.mode); break;
      case 'retry': this.audio.play('start'); this.startRun(this.lastMode); break;
      case 'resume': this.audio.play('click'); this.resume(); break;
      case 'restart': this.audio.play('start'); this.startRun(this.lastMode); break;
      case 'quit': this.audio.play('back'); this.quitToMenu(); break;
      case 'rebind': this.beginRebind(data.bind); break;
      case 'reset-bindings':
        this.settings.bindings = { ...DEFAULT_BINDINGS };
        this.save.save();
        this.applySettings();
        this.audio.play('click');
        this.ui.refresh();
        break;
      case 'reset-save': this.resetProgress(); break;
      case 'select-cosmetic':
        if (this.progression.select(data.kind, data.id)) this.audio.play('click');
        this.ui.refresh();
        break;
      case 'lb-mode':
        this.lbMode = MODE_ORDER.includes(data.mode) ? data.mode : 'endless';
        this.audio.play('click');
        this.ui.refresh();
        this.leaderboard.refresh(this.lbMode);
        break;
      case 'share-card':
        this.audio.play('click');
        if (this.result) {
          shareScoreCard({
            result: this.result,
            pilotName: this.leaderboard.pilotName,
            ship: this.progression.selectedShip,
            streak: this.daily.getState().streak,
          }).then((outcome) => {
            if (outcome === 'copied') this.ui.toast({ title: 'Score copied & card saved!', body: 'Ready to paste on X, Discord or Instagram.', icon: '📤', kind: 'gold' });
            else if (outcome === 'downloaded') this.ui.toast({ title: 'Score card saved!', body: 'PNG downloaded to your device.', icon: '⬇', kind: 'info' });
          });
        }
        break;
      case 'download-card':
        this.audio.play('click');
        if (this.result) {
          downloadScoreCard({
            result: this.result,
            pilotName: this.leaderboard.pilotName,
            ship: this.progression.selectedShip,
            streak: this.daily.getState().streak,
          }).then(() => {
            this.ui.toast({ title: 'Score card saved!', body: 'PNG downloaded to your device.', icon: '⬇', kind: 'info' });
          });
        }
        break;
      default: break;
    }
  }

  beginRebind(action) {
    this.rebinding = action;
    this.input.captureHandler = (code) => {
      this.rebinding = null;
      if (code !== 'Escape') {
        if (code.startsWith('Arrow')) {
          this.ui.toast({ title: 'Arrow keys are reserved', body: 'They always control movement.', icon: '!', kind: 'warn' });
        } else {
          const b = this.settings.bindings;
          const clash = Object.keys(b).find((k) => k !== action && b[k] === code);
          if (clash) b[clash] = b[action]; // swap, so no two actions share a key
          b[action] = code;
          this.save.save();
          this.applySettings();
        }
      }
      this.ui.refresh();
    };
    this.ui.refresh();
  }

  resetProgress() {
    if (!this.confirmReset) {
      this.confirmReset = true;
      this.ui.refresh();
      return;
    }
    this.confirmReset = false;
    this.save.reset();
    this.settings = this.save.data.settings;
    this.progression.sanitizeSelection();
    this.applySettings();
    this.ui.toast({ title: 'Progress erased', body: 'A backup of the old save was kept.', icon: '✔', kind: 'info' });
    this.ui.refresh();
  }

  onPauseKey(code) {
    if (this.state.is(STATES.PLAYING)) this.pause();
    else if (this.state.is(STATES.PAUSED)) {
      if (this.ui.current === 'pause') this.resume();
      else this.handleAction('back', {});
    } else if (code === 'Escape' && this.ui.current && this.ui.current !== 'main' && this.ui.current !== 'gameover') {
      this.handleAction('back', {});
    }
  }

  // ---------------------------------------------------------------- run lifecycle

  startRun(modeId) {
    if (!MODES[modeId] || !this.state.canTransition(STATES.PLAYING)) return;
    if (this.session && !this.session.over) this.session.abort(); // restart: bank the abandoned run
    this.lastMode = modeId;
    this.session = new Session({
      modeId,
      bus: this.bus,
      dateKey: this.daily.todayKey(),
      sensitivity: this.settings.sensitivity,
    });
    this.result = null;
    this.endTimer = 0;
    this.trailTimer = 0;
    this.runAchievements = [];
    this.runAchievementXp = 0;
    this.runLevelBefore = this.progression.level;
    this.dailyDone.clear();
    this.dailyProgress = modeId === 'daily' ? this.daily.liveProgress(this.session.getRunStats()) : null;
    for (const o of this.dailyProgress || []) if (o.done) this.dailyDone.add(o.id);
    this.particles.clear();
    this.input.clear();
    this.input.gameplayActive = true;
    this.state.transition(STATES.PLAYING);
    this.ui.hide();
    this.audio.setPaused(false);
    this.audio.setMusic('game');
    this.engine.setSimulating(true);
    this.updateTouchVisibility();
    this.session.banner(MODES[modeId].name.toUpperCase(), '#00e5ff', 2.2);
  }

  pause() {
    if (!this.state.transition(STATES.PAUSED)) return;
    this.engine.setSimulating(false);
    this.input.clear();
    this.input.gameplayActive = false;
    this.touch.release();
    this.audio.setPaused(true);
    this.updateTouchVisibility();
    this.ui.show('pause', { push: false });
    this.ui.resetHistory();
  }

  autoPause() {
    if (this.state.is(STATES.PLAYING) && this.session && !this.session.over) this.pause();
  }

  resume() {
    if (!this.state.transition(STATES.PLAYING)) return;
    this.ui.hide();
    this.input.clear();
    this.input.gameplayActive = true;
    this.audio.setPaused(false);
    this.engine.setSimulating(true);
    this.updateTouchVisibility();
  }

  quitToMenu() {
    if (!this.state.canTransition(STATES.MENU)) return;
    if (this.session && !this.session.over) this.session.abort();
    this.state.transition(STATES.MENU);
    this.session = null;
    this.particles.clear();
    this.engine.setSimulating(false);
    this.input.gameplayActive = false;
    this.audio.setPaused(false);
    this.audio.setMusic('menu');
    this.updateTouchVisibility();
    this.ui.resetHistory();
    this.ui.show('main', { push: false });
  }

  /** Bank an in-progress run (used when the page is being closed). */
  flushRun() {
    if (this.session && !this.session.over) this.session.abort();
  }

  showGameOver() {
    if (!this.state.transition(STATES.GAME_OVER)) return;
    this.engine.setSimulating(false);
    this.input.gameplayActive = false;
    this.audio.setMusic('menu');
    this.updateTouchVisibility();
    this.ui.show('gameover', { push: false });
    this.ui.resetHistory();
    if (this.result && this.result.levelAfter > this.result.levelBefore) this.audio.play('levelup');
  }

  // ---------------------------------------------------------------- session events

  /** Live check of achievements and daily objectives while a run is in progress. */
  onProgress(session) {
    const run = session.getRunStats();
    const merged = applyRunToStats(this.save.data.stats, run);
    const unlocked = this.achievements.evaluate({ stats: merged, level: this.progression.level });
    for (const a of unlocked) this.grantAchievement(a);

    if (session.mode.id === 'daily') {
      this.dailyProgress = this.daily.liveProgress(run);
      for (const o of this.dailyProgress) {
        if (o.done && !this.dailyDone.has(o.id)) {
          this.dailyDone.add(o.id);
          this.ui.toast({ title: 'Objective complete', body: o.label, icon: '✔', kind: 'info' });
          this.audio.play('shard');
        }
      }
    }
  }

  grantAchievement(a) {
    this.runAchievements.push(a);
    this.runAchievementXp += a.xp;
    this.progression.addXp(a.xp);
    this.ui.toast({ title: `Achievement: ${a.name}`, body: `${a.desc} +${a.xp} XP`, icon: a.icon, kind: 'gold' });
    this.audio.play('achievement');
  }

  onSessionEnd(info) {
    const s = this.session;
    if (!s) return;
    if (info.reason === 'quit') {
      this.result = s.elapsed >= MIN_COMMIT_SECONDS ? this.commitRun(s) : null;
      return;
    }
    this.result = this.commitRun(s);
    this.endTimer = 0;
    this.input.clear();
    if (info.reason === 'dead') {
      const p = s.player;
      this.particles.shatter(p.x, p.y, { count: 16, color: '#1b2740', edge: this.progression.selectedShip.color, speed: 340, size: 7, life: 1.2 });
      this.particles.burst(p.x, p.y, { count: 55, color: '#ffffff', speed: 460, life: 0.9, size: 3.8, kind: 'spark' });
      this.particles.burst(p.x, p.y, { count: 40, color: this.progression.selectedShip.color, speed: 330, life: 1.05, size: 4.5, kind: 'spark' });
      this.particles.burst(p.x, p.y, { count: 14, color: '#ff4d6d', speed: 140, life: 1.0, size: 14, kind: 'smoke' });
      this.particles.ring(p.x, p.y, 260, '#ff4d6d', 0.72, 4.5);
      this.particles.ring(p.x, p.y, 170, '#ffffff', 0.42, 2.5);
      this.renderer.addShake(28);
      this.renderer.flashDamage();
      this.renderer.flashEmp(0.6);
      this.audio.play('gameover');
    } else {
      this.audio.play('achievement');
    }
  }

  /** Persist a finished run: stats, high score, XP, daily rewards and achievements. */
  commitRun(session) {
    const run = session.getRunStats();
    const save = this.save;
    const prevBest = save.data.highScores[run.mode] || 0;

    save.data.stats = applyRunToStats(save.data.stats, run);
    const newHighScore = run.score > prevBest;
    if (newHighScore) save.data.highScores[run.mode] = run.score;

    const dailyResult = this.daily.commitRun(run);
    const lbResult = this.leaderboard.record(run, this.progression.selectedShip.id);
    this.lbMode = run.mode;
    const runXp = xpForRun(run) + dailyResult.xp;
    this.progression.addXp(runXp);

    // Achievements can raise XP, which can raise level, which can unlock more: iterate to a fixed point.
    const fresh = [];
    for (let i = 0; i < 3; i++) {
      const unlocked = this.achievements.evaluate(this.achievementContext());
      if (!unlocked.length) break;
      for (const a of unlocked) { fresh.push(a); this.progression.addXp(a.xp); }
    }
    save.save();

    const newAchievements = [...this.runAchievements, ...fresh];
    const achievementXp = this.runAchievementXp + fresh.reduce((sum, a) => sum + a.xp, 0);
    const levelAfter = this.progression.level;
    return {
      mode: run.mode,
      completed: run.completed,
      score: run.score,
      bestScore: Math.max(prevBest, run.score),
      newHighScore,
      leaderboardRank: lbResult.rank,
      time: run.time,
      kills: run.kills,
      bossKills: run.bossKills || 0,
      orbs: run.orbs,
      grazes: run.grazes || 0,
      maxCombo: run.maxCombo,
      xpGained: runXp + achievementXp,
      levelBefore: this.runLevelBefore,
      levelAfter,
      levelInfo: this.progression.levelInfo,
      unlockedCosmetics: [...SHIPS, ...TRAILS].filter((c) => c.level > this.runLevelBefore && c.level <= levelAfter),
      newAchievements,
      daily: dailyResult,
    };
  }

  // ---------------------------------------------------------------- effects

  fxKill(e) {
    const heavy = e.type === 'splitter';
    const n = Math.min(28, Math.round(e.r * 1.05));
    this.particles.shatter(e.x, e.y, {
      count: heavy ? 11 : 6,
      color: '#1b1f33',
      edge: e.color,
      speed: heavy ? 300 : 240,
      size: heavy ? 7.5 : 5,
      life: heavy ? 1.0 : 0.72,
    });
    this.particles.burst(e.x, e.y, { count: n, color: e.color, speed: heavy ? 340 : 260, life: 0.48, size: 3.2, kind: 'spark' });
    this.particles.burst(e.x, e.y, { count: heavy ? 8 : 4, color: e.color, speed: 90, life: 0.65, size: heavy ? 12 : 8, kind: 'smoke' });
    this.particles.ring(e.x, e.y, e.r * (heavy ? 3.2 : 2.5), e.color, 0.34, heavy ? 3.2 : 2.2);
    if (e.cause === 'dash' && e.streak >= 2) {
      const label = e.streak === 2 ? 'DOUBLE!' : e.streak === 3 ? 'TRIPLE!' : `SHATTER x${e.streak}!`;
      this.particles.text(e.x, e.y - 24, label, '#00e5ff', 15, 0.9);
    }
    this.particles.text(e.x, e.y - 8, `+${e.points}`, '#ffffff', 15);
    this.renderer.addShake(heavy ? 9 : e.cause === 'dash' ? 4.5 : 3);
    this.audio.play('kill', e.combo || 0);
  }

  fxGraze(e) {
    const mx = (e.x + e.ex) * 0.5;
    const my = (e.y + e.ey) * 0.5;
    this.particles.arc(e.x, e.y, e.ex, e.ey, '#00e5ff', 0.2, 2.2);
    this.particles.burst(mx, my, { count: 9, color: '#9cf6ff', speed: 220, life: 0.32, size: 2.5, kind: 'spark' });
    this.particles.text(e.x, e.y - 22, `CLOSE CALL +${e.points}`, '#7cf4ff', 12.5, 0.72);
    this.audio.play('graze', e.combo || 0);
  }

  fxDasherDash(e) {
    const back = Math.atan2(-e.dy, -e.dx);
    this.particles.burst(e.x, e.y, { count: 12, color: '#ffb703', speed: 260, life: 0.32, size: 2.8, angle: back, arc: 0.65, kind: 'spark' });
    this.particles.ring(e.x, e.y, 48, '#ff7a1a', 0.28, 2);
    this.audio.play('dasher_dash');
  }

  fxBossHit(e) {
    this.particles.burst(e.x, e.y, { count: e.source === 'bolt' ? 5 : 18, color: e.color, speed: 250, life: 0.34, size: 2.8, kind: 'spark' });
    if (e.source !== 'bolt') {
      this.particles.ring(e.x, e.y, 68, e.color, 0.3, 3);
      this.renderer.addShake(9);
    }
    this.audio.play('boss_hit');
  }

  fxBossDefeated(e) {
    this.particles.shatter(e.x, e.y, { count: 28, color: '#241428', edge: e.color, speed: 400, size: 9, life: 1.4 });
    this.particles.burst(e.x, e.y, { count: 80, color: '#ffffff', speed: 520, life: 1.0, size: 4.5, kind: 'spark' });
    this.particles.burst(e.x, e.y, { count: 55, color: e.color, speed: 420, life: 1.15, size: 4.5, kind: 'spark' });
    this.particles.burst(e.x, e.y, { count: 22, color: e.color, speed: 150, life: 1.2, size: 20, kind: 'smoke' });
    this.particles.ring(e.x, e.y, 320, e.color, 0.8, 6);
    this.particles.ring(e.x, e.y, 220, '#ffd84d', 0.62, 4);
    this.particles.text(e.x, e.y - 20, `BOSS DESTROYED +${e.bonus}`, '#ffd84d', 24, 1.4);
    this.renderer.addShake(30);
    this.renderer.flashEmp(1);
    this.audio.play('boss_die');
  }

  fxPowerup(e) {
    this.particles.ring(e.x, e.y, 110, e.color, 0.45, 3.5);
    this.particles.burst(e.x, e.y, { count: 24, color: e.color, speed: 300, life: 0.5, size: 3.2, kind: 'spark' });
    if (e.id === 'overdrive') {
      this.renderer.flashEmp(0.7);
      this.renderer.addShake(7);
      this.audio.play('overdrive');
    } else {
      this.audio.play('powerup');
    }
  }

  fxHit(e) {
    this.particles.shatter(e.ex, e.ey, { count: 8, color: '#2b101b', edge: e.color, speed: 260, size: 5.5, life: 0.8 });
    this.particles.burst(e.x, e.y, { count: 28, color: '#ff4d6d', speed: 340, life: 0.52, size: 3.6, kind: 'spark' });
    this.particles.burst(e.ex, e.ey, { count: 16, color: e.color, speed: 240, life: 0.42, size: 3, kind: 'spark' });
    this.particles.burst(e.x, e.y, { count: 6, color: '#ff4d6d', speed: 80, life: 0.65, size: 12, kind: 'smoke' });
    this.particles.ring(e.x, e.y, 90, '#ff4d6d', 0.38, 3.2);
    this.renderer.addShake(18);
    this.renderer.flashDamage();
    this.audio.play('hit');
  }

  fxCollect(e) {
    this.particles.burst(e.x, e.y, { count: 16, color: e.color, speed: 185, life: 0.44, size: 2.8, kind: 'spark' });
    this.particles.ring(e.x, e.y, 38, e.color, 0.32, 2.2);
    if (e.points > 0) this.particles.text(e.x, e.y - 10, `+${e.points}`, e.color, 14.5);
    const combo = this.session ? this.session.score.combo : 0;
    this.audio.play(e.type, combo);
  }

  fxAbility(e) {
    if (e.id === 'dash') {
      const shipCol = this.progression.selectedShip.color;
      this.particles.burst(e.x, e.y, { count: 18, color: shipCol, speed: 290, life: 0.36, size: 3, kind: 'spark' });
      this.particles.ring(e.x, e.y, 44, shipCol, 0.25, 2.2);
      this.audio.play('dash');
    } else if (e.id === 'pulse') {
      this.particles.ring(e.x, e.y, e.radius, '#00e5ff', 0.52, 5.5);
      this.particles.ring(e.x, e.y, e.radius * 0.72, '#ff3df2', 0.44, 3.5);
      this.particles.ring(e.x, e.y, e.radius * 0.4, '#ffffff', 0.28, 2);
      this.particles.burst(e.x, e.y, { count: 38, color: '#00e5ff', speed: 460, life: 0.54, size: 3.4, kind: 'spark' });
      this.particles.burst(e.x, e.y, { count: 10, color: '#00e5ff', speed: 140, life: 0.6, size: 16, kind: 'smoke' });
      if (e.killed >= 4) this.particles.text(e.x, e.y - 34, `NOVA x${e.killed}!`, '#00e5ff', 20, 1.05);
      this.renderer.addShake(11);
      this.renderer.flashEmp(0.9);
      this.audio.play('pulse');
    } else {
      this.particles.ring(e.x, e.y, 68, '#00e5ff', 0.44, 3.2);
      this.particles.burst(e.x, e.y, { count: 14, color: '#aef6ff', speed: 210, life: 0.38, size: 2.4, kind: 'spark' });
      this.audio.play('shield');
    }
  }

  // ---------------------------------------------------------------- loop

  /** Fixed-step simulation tick. */
  update(dt) {
    const session = this.session;
    if (!session || !this.state.is(STATES.PLAYING)) return;
    this.input.poll();
    session.update(dt, this.input);
    this.particles.update(dt);
    this.audio.setIntensity(session.difficulty.params.intensity);

    if (!session.over) {
      this.emitTrail(dt, session.player);
      // Low-hull subtle heartbeat audio cue
      if (session.player.health / session.player.maxHealth < 0.35) {
        this.heartbeatTimer -= dt;
        if (this.heartbeatTimer <= 0) {
          this.heartbeatTimer = 1.05;
          this.audio.play('heartbeat');
        }
      } else {
        this.heartbeatTimer = 0;
      }
    } else {
      this.endTimer += dt;
      if (this.endTimer >= (session.endReason === 'dead' ? 1.25 : 0.8)) this.showGameOver();
    }
  }

  emitTrail(dt, p) {
    this.trailTimer -= dt;
    if (this.trailTimer > 0) return;
    this.trailTimer = p.dashing ? 0.007 : 0.028;
    const speed = Math.hypot(p.vx, p.vy);
    if (speed < 55) return;
    const trail = this.progression.selectedTrail;
    const ship = this.progression.selectedShip;
    const back = p.facing + Math.PI;
    this.particles.burst(p.x + Math.cos(back) * 12, p.y + Math.sin(back) * 12, {
      count: p.dashing ? 3 : 1,
      color: p.dashing ? '#ffffff' : (trail.color || ship.color),
      speed: p.dashing ? 95 : 40,
      life: trail.life,
      size: p.dashing ? trail.size * 1.15 : trail.size,
      drag: 2.8,
      angle: back,
      arc: 0.52,
      kind: trail.id === 'void' ? 'smoke' : 'spark',
    });
  }

  render(frameDt) {
    const f = this.frame;
    const live = this.state.is(STATES.PLAYING) || this.state.is(STATES.PAUSED) || this.state.is(STATES.GAME_OVER);
    f.dt = frameDt;
    f.session = live ? this.session : null;
    f.dailyProgress = this.dailyProgress;
    f.fps = this.settings.showFps ? this.engine.fps : 0;
    f.ship = this.progression.selectedShip;
    f.shakeEnabled = this.settings.screenShake;
    f.hideAbilities = this.touchEnabled;
    this.renderer.render(f);
    if (f.session && this.touchEnabled && this.state.is(STATES.PLAYING)) this.touch.updateCooldowns(f.session);
  }
}

const game = new Game();
game.init();
