/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_STRIPE_PUBLISHABLE_KEY?: string;
  readonly VITE_STRIPE_PRICE_CORE?: string;
  readonly VITE_STRIPE_PRICE_PARTNER?: string;
  readonly VITE_STRIPE_PRICE_CORPORATE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
