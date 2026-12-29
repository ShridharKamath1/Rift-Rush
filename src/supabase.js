import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.121.0';

// Supabase publishable keys are designed to be public in browser clients.
// NEVER put a service_role or sb_secret_* key in frontend code.
// Enforce real security (RLS, CHECK constraints, rate limits) server-side — see supabase/schema.sql.
const SUPABASE_URL = 'https://jyoyloothbfxuhwymegx.supabase.co';
const SUPABASE_KEY = 'sb_publishable_77ZE8F9fLi_KejX-AdncGA_Y0cMCTac';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});
