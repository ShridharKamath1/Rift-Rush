-- Rift Rush — Hardened Supabase schema & Row Level Security (RLS) policy
-- Run this in your Supabase Dashboard -> SQL Editor.
-- Note: This file is excluded from GitHub Pages deployment by .github/workflows/pages.yml.

CREATE TABLE IF NOT EXISTS public.leaderboard_scores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_name text NOT NULL DEFAULT 'PILOT',
  score integer NOT NULL,
  game_mode text NOT NULL,
  ship text NOT NULL DEFAULT 'vanguard',
  time_seconds integer NOT NULL DEFAULT 0,
  bosses integer NOT NULL DEFAULT 0,
  max_combo integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Strict server-side data validation constraints (defends against direct REST API tampering)
ALTER TABLE public.leaderboard_scores
  DROP CONSTRAINT IF EXISTS chk_player_name,
  DROP CONSTRAINT IF EXISTS chk_game_mode,
  DROP CONSTRAINT IF EXISTS chk_ship,
  DROP CONSTRAINT IF EXISTS chk_score_range,
  DROP CONSTRAINT IF EXISTS chk_time_range,
  DROP CONSTRAINT IF EXISTS chk_bosses_range,
  DROP CONSTRAINT IF EXISTS chk_combo_range,
  DROP CONSTRAINT IF EXISTS chk_score_plausible;

ALTER TABLE public.leaderboard_scores
  ADD CONSTRAINT chk_player_name CHECK (player_name ~ '^[A-Z0-9 _-]{1,14}$'),
  ADD CONSTRAINT chk_game_mode CHECK (game_mode IN ('endless', 'timeattack', 'daily')),
  ADD CONSTRAINT chk_ship CHECK (ship IN ('vanguard', 'phantom', 'viper', 'comet', 'wraith', 'solar')),
  ADD CONSTRAINT chk_score_range CHECK (score > 0 AND score <= 1000000),
  ADD CONSTRAINT chk_time_range CHECK (time_seconds >= 3 AND time_seconds <= 86400),
  ADD CONSTRAINT chk_bosses_range CHECK (bosses >= 0 AND bosses <= 200),
  ADD CONSTRAINT chk_combo_range CHECK (max_combo >= 0 AND max_combo <= 5000),
  ADD CONSTRAINT chk_score_plausible CHECK (score <= GREATEST(500, time_seconds * 250 + bosses * 1500));

-- Index for fast top-10 leaderboard queries
CREATE INDEX IF NOT EXISTS idx_leaderboard_mode_score
  ON public.leaderboard_scores (game_mode, score DESC, created_at ASC);

-- Enable Row Level Security (mandatory for every public Supabase table)
ALTER TABLE public.leaderboard_scores ENABLE ROW LEVEL SECURITY;

-- Least-privilege grants: anonymous clients may ONLY read and insert new scores.
-- NO UPDATE, NO DELETE, NO TRUNCATE.
REVOKE ALL ON TABLE public.leaderboard_scores FROM anon, authenticated;
GRANT SELECT (id, player_name, score, game_mode, ship, time_seconds, bosses, max_combo, created_at)
  ON TABLE public.leaderboard_scores TO anon, authenticated;
GRANT INSERT (player_name, score, game_mode, ship, time_seconds, bosses, max_combo)
  ON TABLE public.leaderboard_scores TO anon, authenticated;

-- Drop permissive old policies before creating locked-down ones
DROP POLICY IF EXISTS "Allow public read" ON public.leaderboard_scores;
DROP POLICY IF EXISTS "Allow public insert" ON public.leaderboard_scores;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.leaderboard_scores;
DROP POLICY IF EXISTS "Enable insert for all users" ON public.leaderboard_scores;
DROP POLICY IF EXISTS "leaderboard_select_public" ON public.leaderboard_scores;
DROP POLICY IF EXISTS "leaderboard_insert_validated" ON public.leaderboard_scores;

CREATE POLICY "leaderboard_select_public"
  ON public.leaderboard_scores
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Insert policy mirrors constraints; clients cannot forge created_at or id.
CREATE POLICY "leaderboard_insert_validated"
  ON public.leaderboard_scores
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    player_name ~ '^[A-Z0-9 _-]{1,14}$'
    AND game_mode IN ('endless', 'timeattack', 'daily')
    AND ship IN ('vanguard', 'phantom', 'viper', 'comet', 'wraith', 'solar')
    AND score > 0 AND score <= 1000000
    AND time_seconds >= 3 AND time_seconds <= 86400
    AND bosses >= 0 AND bosses <= 200
    AND max_combo >= 0 AND max_combo <= 5000
    AND score <= GREATEST(500, time_seconds * 250 + bosses * 1500)
  );

-- IMPORTANT: For true IP-based rate limiting and stronger anti-cheat, route score
-- submissions through a Supabase Edge Function (with Turnstile/rate limits and
-- server-side validation) instead of allowing direct anon INSERTs.
