import { createClient } from '@supabase/supabase-js';

// Setup Supabase Connection
// We use a dual check for environment variables to support both 
// local development/Google Studio (process.env) and Vite/Netlify (import.meta.env)

const getEnvVar = (key: string, defaultValue: string = ''): string => {
    // Check standard Vite/Netlify env
    if (typeof import.meta !== 'undefined' && (import.meta as any).env && (import.meta as any).env[key]) {
        return (import.meta as any).env[key];
    }
    // Check traditional process.env (fallback)
    if (typeof process !== 'undefined' && process.env && process.env[key]) {
        return process.env[key];
    }
    return defaultValue;
};

// HARDCODED FALLBACKS FOR DEVELOPMENT
// In Production (Netlify), set these inside "Site Settings > Environment Variables"
const SUPABASE_URL = 'https://ggxghpvfdbvhikvszuuk.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_BCihu_n2uujzPS3ibA7dWw_0IYAhGIP';

const supabaseUrl = getEnvVar('VITE_SUPABASE_URL', SUPABASE_URL);
const supabaseAnonKey = getEnvVar('VITE_SUPABASE_ANON_KEY', SUPABASE_ANON_KEY);

if (!supabaseUrl || !supabaseAnonKey) {
    console.warn(
        '⚠️ Supabase credentials missing. Cloud features (Auth/DB) will not work.\n' +
        'Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your Netlify Environment Variables.'
    );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);