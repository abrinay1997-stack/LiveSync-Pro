import { createClient } from '@supabase/supabase-js';

/**
 * Supabase Client Configuration
 *
 * SECURITY: This file now requires environment variables to be set.
 * Credentials are NO LONGER hardcoded for security reasons.
 *
 * For local development:
 *   - Copy .env.example to .env
 *   - Fill in your Supabase credentials
 *
 * For production (Netlify):
 *   - Set environment variables in: Site Settings > Environment Variables
 *   - VITE_SUPABASE_URL
 *   - VITE_SUPABASE_ANON_KEY
 */

// Get Supabase URL from environment variables
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Validate environment variables
if (!supabaseUrl) {
  throw new Error(
    '❌ Missing VITE_SUPABASE_URL environment variable.\n\n' +
    'For local development:\n' +
    '  1. Copy .env.example to .env\n' +
    '  2. Add your Supabase URL\n\n' +
    'For production (Netlify):\n' +
    '  1. Go to Site Settings > Environment Variables\n' +
    '  2. Add VITE_SUPABASE_URL with your project URL'
  );
}

if (!supabaseAnonKey) {
  throw new Error(
    '❌ Missing VITE_SUPABASE_ANON_KEY environment variable.\n\n' +
    'For local development:\n' +
    '  1. Copy .env.example to .env\n' +
    '  2. Add your Supabase anon key (starts with "ey...")\n\n' +
    'For production (Netlify):\n' +
    '  1. Go to Site Settings > Environment Variables\n' +
    '  2. Add VITE_SUPABASE_ANON_KEY with your anon public key'
  );
}

// Additional validation: Check if using wrong key type
if (supabaseAnonKey.startsWith('sb_')) {
  throw new Error(
    '❌ Invalid Supabase key type.\n\n' +
    'You are using a "publishable" key (starts with "sb_").\n' +
    'You need the "anon public" key (starts with "ey...").\n\n' +
    'Get it from: Supabase Dashboard > Settings > API > anon public'
  );
}

// Create and export Supabase client
export const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Export a helper to check if Supabase is properly configured
export const isSupabaseConfigured = (): boolean => {
  return !!(supabaseUrl && supabaseAnonKey);
};
