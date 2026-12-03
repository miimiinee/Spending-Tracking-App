export const SUB_CATEGORIES = [
  '生鲜食材',
  '零食饮料',
  '日用百货',
  '调味干货',
  '其他',
]

export const SUB_CATEGORY_META = {
  生鲜食材: {
    color: '#10b981',
    bgClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    barClass: 'bg-emerald-500',
  },
  零食饮料: {
    color: '#f59e0b',
    bgClass: 'bg-amber-50 text-amber-700 border-amber-200',
    barClass: 'bg-amber-500',
  },
  日用百货: {
    color: '#3b82f6',
    bgClass: 'bg-blue-50 text-blue-700 border-blue-200',
    barClass: 'bg-blue-500',
  },
  调味干货: {
    color: '#8b5cf6',
    bgClass: 'bg-violet-50 text-violet-700 border-violet-200',
    barClass: 'bg-violet-500',
  },
  其他: {
    color: '#64748b',
    bgClass: 'bg-slate-100 text-slate-700 border-slate-200',
    barClass: 'bg-slate-500',
  },
}

export const STORAGE_KEYS = {
  GEMINI_API_KEY: 'hsl_gemini_api_key',
  GEMINI_MODEL: 'hsl_gemini_model',
  SUPABASE_URL: 'hsl_supabase_url',
  SUPABASE_ANON_KEY: 'hsl_supabase_anon_key',
  CURRENCY_SYMBOL: 'hsl_currency_symbol',
}

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash'

export function getCurrencySymbol() {
  return localStorage.getItem(STORAGE_KEYS.CURRENCY_SYMBOL) || '¥'
}

export function formatMoney(value, symbol = getCurrencySymbol()) {
  const num = Number(value)
  if (!Number.isFinite(num)) return `${symbol}0.00`
  const abs = Math.abs(num).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return num < 0 ? `-${symbol}${abs}` : `${symbol}${abs}`
}

export function getTodayISO() {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function getCurrentMonthISO() {
  return getTodayISO().slice(0, 7)
}

export function formatMonthLabel(monthISO) {
  if (!monthISO || !/^\d{4}-\d{2}$/.test(monthISO)) return monthISO || ''
  const [y, m] = monthISO.split('-')
  return `${y}年${Number(m)}月`
}
