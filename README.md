# Rift Rush

A zero-dependency neon sci-fi arcade survival game built with **Vanilla JavaScript (ES Modules)**, **HTML5 Canvas 2D**, **Web Audio API**, and **PWA** offline support.

## Highlights
- **Shaded Craft & Atmospheric Rift VFX**: 6 distinct unlockable ship hulls, 6 mechanical enemy types, volumetric nebula, scrolling orbital grid, live attract-mode menu, sparks, metallic debris, lightning arcs, and hit-stop freeze-frames.
- **Boss Waves (every ~90s)**: Battle the **Rift Dreadnought** and **Chrono Seraph** with telegraphed radial & aimed volleys, boss health bars, and automatic lock-on cannons.
- **Weapon Power-Ups & Overdrive**: Grab **Twin Plasma**, **Tri-Spread**, or **Overdrive (2× Score + Homing Bolts + Speed/Cooldown Boost)**.
- **Near-Miss Graze**: Skim past enemies and boss orbs for electric *Close Call* bonus energy, score, and combos.
- **Local Top-10 Leaderboards & Shareable PNG Score Cards**: Custom pilot callsign, arcade rank grades (`S+`–`C`), one-click social share via Web Share API / PNG download.
- **Daily Challenge & 7-Day Streak Rewards**: Date-seeded runs with daily check-in XP and escalating streak bonuses.
- **Installable PWA**: Full offline caching via `manifest.json` + `sw.js`.

## Run Locally
ES Modules and the Service Worker require HTTP (not `file://`):

```bash
npx serve .
```
Then open the printed `localhost` URL in your browser.

## Deploy to GitHub Pages
1. Push this folder to a GitHub repository (`main` branch).
2. Go to **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. The included `.github/workflows/pages.yml` automatically deploys your game!

## Upload to itch.io
1. Zip the contents of this folder (`index.html`, `manifest.json`, `sw.js`, `css/`, `icons/`, `src/`) — make sure `index.html` is at the root of the `.zip` (not inside a subfolder).
2. On itch.io, create a new project → **Kind of project: HTML** → upload the `.zip` and check **This file will be played in the browser**.
3. Recommended viewport size: **1280 × 720** with **Fullscreen button** enabled.

## Adding a Global Leaderboard Later
`src/managers/LeaderboardManager.js` accepts an optional `remoteAdapter`:
```js
new LeaderboardManager(save, {
  async submit(entry) { /* POST to Supabase / Firebase / Worker */ },
  async fetchTop(mode) { /* GET top entries */ },
});
```
