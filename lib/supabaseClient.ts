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

// ⚠️ IMPORTANTE: Aquí debes pegar la clave 'anon' 'public' de Supabase (Settings > API).
// Debe empezar por "ey..." (es un token JWT). NO uses la que empieza por "sb_publishable".
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdneGdocHZmZGJ2aGlrdnN6dXVrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQ5NDQ1MjksImV4cCI6MjA4MDUyMDUyOX0.On2TbvZ4IPuubxtbUtpWti151j-D6u_PG2ypfa0PNaU';

const supabaseUrl = getEnvVar('VITE_SUPABASE_URL', SUPABASE_URL);
const supabaseAnonKey = getEnvVar('VITE_SUPABASE_ANON_KEY', SUPABASE_ANON_KEY);

if (!supabaseUrl || !supabaseAnonKey || supabaseAnonKey.startsWith('sb_')) {
    console.warn(
        '⚠️ Supabase credentials might be incorrect.\n' +
        'Make sure to use the ANON PUBLIC key (starts with "ey...") not the publishable key.'
    );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);