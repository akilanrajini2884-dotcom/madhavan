import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const rawUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const rawAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
const rawGeminiKey = import.meta.env.VITE_GEMINI_API_KEY?.trim() ?? '';

function isValidHttpUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const isSupabaseConfigured: boolean =
  isValidHttpUrl(rawUrl) && rawAnonKey.length > 0;

export const isGeminiConfigured: boolean = rawGeminiKey.length > 0;

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl, rawAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function getStorageMode(): 'cloud' | 'local' {
  return isSupabaseConfigured ? 'cloud' : 'local';
}

export function getEnvDiagnostics() {
  return {
    storageMode: getStorageMode(),
    supabaseConfigured: isSupabaseConfigured,
    geminiConfigured: isGeminiConfigured,
    supabaseUrlPresent: rawUrl.length > 0,
    supabaseUrlValid: rawUrl.length === 0 ? true : isValidHttpUrl(rawUrl),
  };
}
