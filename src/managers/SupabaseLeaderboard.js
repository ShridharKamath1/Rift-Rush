import { MODE_ORDER, SHIPS } from '../config.js';
import { supabase } from '../supabase.js';
import { sanitizeLeaderboardEntry, sanitizePilotName, isPlausibleScore } from './LeaderboardManager.js';

const LEADERBOARD_COLUMNS = 'id, player_name, score, game_mode, ship, time_seconds, bosses, max_combo, created_at';
const VALID_MODES = new Set(MODE_ORDER);
const VALID_SHIPS = new Set(SHIPS.map((s) => s.id));

function clampInt(value, min, max, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

export function createSupabaseLeaderboard() {
  return {
    async submit(entry) {
      if (!entry || typeof entry !== 'object') return;
      const mode = VALID_MODES.has(entry.mode) ? entry.mode : null;
      if (!mode) return;

      const score = clampInt(entry.score, 0, 1_000_000, 0);
      const timeSeconds = clampInt(entry.time, 0, 86_400, 0);
      const bosses = clampInt(entry.bosses, 0, 200, 0);
      const maxCombo = clampInt(entry.maxCombo, 0, 5_000, 0);
      if (score <= 0 || timeSeconds < 3 || !isPlausibleScore(score, timeSeconds, bosses)) return;

      const ship = VALID_SHIPS.has(entry.ship) ? entry.ship : SHIPS[0].id;
      const payload = {
        player_name: sanitizePilotName(entry.name),
        score,
        game_mode: mode,
        ship,
        time_seconds: timeSeconds,
        bosses,
        max_combo: maxCombo,
      };

      const { error } = await supabase
        .from('leaderboard_scores')
        .insert(payload);

      if (error) throw error;
    },

    async fetchTop(mode) {
      if (!VALID_MODES.has(mode)) return [];

      const { data, error } = await supabase
        .from('leaderboard_scores')
        .select(LEADERBOARD_COLUMNS)
        .eq('game_mode', mode)
        .order('score', { ascending: false })
        .order('created_at', { ascending: true })
        .limit(10);

      if (error) throw error;

      return (Array.isArray(data) ? data : []).map((row) => sanitizeLeaderboardEntry({
        id: row?.id,
        name: row?.player_name,
        score: row?.score,
        mode: row?.game_mode,
        ship: row?.ship,
        time: row?.time_seconds,
        bosses: row?.bosses,
        maxCombo: row?.max_combo,
        at: row?.created_at ? new Date(row.created_at).getTime() : 0,
      }, mode));
    },
  };
}
