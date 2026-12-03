import { createClient } from '@supabase/supabase-js'
import { STORAGE_KEYS } from './constants'

export function getSupabaseConfig() {
  const envUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || ''
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || ''
  const localUrl = localStorage.getItem(STORAGE_KEYS.SUPABASE_URL)?.trim() || ''
  const localKey = localStorage.getItem(STORAGE_KEYS.SUPABASE_ANON_KEY)?.trim() || ''

  const url =
    envUrl && !envUrl.includes('your-project-id') ? envUrl : localUrl
  const anonKey =
    envKey && !envKey.includes('your-supabase-anon-key') ? envKey : localKey

  return {
    url,
    anonKey,
    isConfigured: Boolean(url && anonKey && /^https?:\/\//.test(url)),
    fromEnv: Boolean(
      envUrl &&
        !envUrl.includes('your-project-id') &&
        envKey &&
        !envKey.includes('your-supabase-anon-key')
    ),
  }
}

let cachedClient = null
let cachedSignature = ''

export function getSupabaseClient() {
  const { url, anonKey, isConfigured } = getSupabaseConfig()
  if (!isConfigured) return null

  const signature = `${url}::${anonKey}`
  if (!cachedClient || cachedSignature !== signature) {
    cachedClient = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
    cachedSignature = signature
  }
  return cachedClient
}

export function saveLocalSupabaseConfig(url, anonKey) {
  localStorage.setItem(STORAGE_KEYS.SUPABASE_URL, url.trim())
  localStorage.setItem(STORAGE_KEYS.SUPABASE_ANON_KEY, anonKey.trim())
  cachedClient = null
  cachedSignature = ''
}

export function clearLocalSupabaseConfig() {
  localStorage.removeItem(STORAGE_KEYS.SUPABASE_URL)
  localStorage.removeItem(STORAGE_KEYS.SUPABASE_ANON_KEY)
  cachedClient = null
  cachedSignature = ''
}
