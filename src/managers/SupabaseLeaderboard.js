
import { supabase } from '../supabase.js';

export function createSupabaseLeaderboard() {
  return {
    async submit(entry) {
      const { error } = await supabase
        .from('leaderboard_scores')
        .insert({
          player_name: entry.name,
          score: entry.score,
          game_mode: entry.mode,
          ship: entry.ship,
          time_seconds: entry.time || 0,
          bosses: entry.bosses || 0,
          max_combo: entry.maxCombo || 0,
        });

      if (error) throw error;
    },

    async fetchTop(mode) {
      const { data, error } = await supabase
        .from('leaderboard_scores')
        .select('*')
        .eq('game_mode', mode)
        .order('score', { ascending: false })
        .order('created_at', { ascending: true })
        .limit(10);

      if (error) throw error;

      return (data || []).map((row) => ({
        id: row.id,
        name: row.player_name,
        score: Number(row.score),
        mode: row.game_mode,
        ship: row.ship || 'vanguard',
        time: row.time_seconds || 0,
        bosses: row.bosses || 0,
        maxCombo: row.max_combo || 0,
        at: new Date(row.created_at).getTime(),
      }));
    },
  };
}
