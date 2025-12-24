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

// Get Supabase credentials from environment variables
// These should be set in your .env file (see .env.example for template)
// In Production (Netlify), set these inside "Site Settings > Environment Variables"
const supabaseUrl = getEnvVar('VITE_SUPABASE_URL');
const supabaseAnonKey = getEnvVar('VITE_SUPABASE_ANON_KEY');

// Validate credentials are present and properly formatted
if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
        '❌ Missing Supabase credentials!\n' +
        'Please create a .env file in the project root with:\n' +
        '  VITE_SUPABASE_URL=your_supabase_url\n' +
        '  VITE_SUPABASE_ANON_KEY=your_anon_key\n' +
        'See .env.example for a template.'
    );
}

if (supabaseAnonKey.startsWith('sb_')) {
    console.warn(
        '⚠️ Supabase credentials might be incorrect.\n' +
        'Make sure to use the ANON PUBLIC key (starts with "ey...") not the publishable key.'
    );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);