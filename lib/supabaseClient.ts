import { createClient } from '@supabase/supabase-js';
const getEnvVar = (key: string, defaultValue: string = ''): string => {
    if (typeof import.meta !== 'undefined' && (import.meta as any).env && (import.meta as any).env[key]) {
        return (import.meta as any).env[key];
    }
    if (typeof process !== 'undefined' && process.env && process.env[key]) {
        return process.env[key];
    }
    return defaultValue;
};
const SUPABASE_URL = 'https://ggxghpvfdbvhikvszuuk.supabase.co';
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
