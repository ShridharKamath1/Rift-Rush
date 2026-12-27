import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://jyoyloothbfxuhwymegx.supabase.co';
const SUPABASE_KEY = 'sb_publishable_77ZE8F9fLi_KejX-AdncGA_Y0cMCTac';

export const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);