import { formatMonthDisplay } from './i18n'

export const SUB_CATEGORIES = [
  '生鲜食材',
  '零食饮料',
  '日用百货',
  '调味干货',
  '其他',
]

export const DEFAULT_EXPENSE_CATEGORIES = [
  '生鲜食材',
  '零食饮料',
  '日用百货',
  '调味干货',
  '餐饮美食',
  '交通出行',
  '居家水电',
  '娱乐购物',
  '其他',
]

export const DEFAULT_INCOME_CATEGORIES = [
  '工资薪金',
  '奖金绩效',
  '副业兼职',
  '理财收益',
  '其他收入',
]

export const CATEGORY_COLOR_PALETTE = [
  '#10b981',
  '#f59e0b',
  '#3b82f6',
  '#8b5cf6',
  '#ef4444',
  '#06b6d4',
  '#6366f1',
  '#ec4899',
  '#14b8a6',
  '#f97316',
  '#84cc16',
  '#64748b',
]

export const CATEGORY_ICON_NAMES = [
  'Tag',
  'Carrot',
  'Coffee',
  'ShoppingBag',
  'Utensils',
  'UtensilsCrossed',
  'Car',
  'Home',
  'Sparkles',
  'HeartPulse',
  'Briefcase',
  'Award',
  'Laptop',
  'TrendingUp',
  'Wallet',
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
  餐饮美食: {
    color: '#ef4444',
    bgClass: 'bg-rose-50 text-rose-700 border-rose-200',
    barClass: 'bg-rose-500',
  },
  交通出行: {
    color: '#06b6d4',
    bgClass: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    barClass: 'bg-cyan-500',
  },
  居家水电: {
    color: '#6366f1',
    bgClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    barClass: 'bg-indigo-500',
  },
  娱乐购物: {
    color: '#ec4899',
    bgClass: 'bg-pink-50 text-pink-700 border-pink-200',
    barClass: 'bg-pink-500',
  },
  其他: {
    color: '#64748b',
    bgClass: 'bg-slate-100 text-slate-700 border-slate-200',
    barClass: 'bg-slate-500',
  },
}

export function getCategoryColor(name, categories = []) {
  const found = categories.find((c) => c.name === name)
  if (found?.color) return found.color
  if (SUB_CATEGORY_META[name]?.color) return SUB_CATEGORY_META[name].color
  // Stable hash color fallback
  let hash = 0
  for (let i = 0; i < String(name || '').length; i += 1) {
    hash = (hash * 31 + String(name).charCodeAt(i)) >>> 0
  }
  return CATEGORY_COLOR_PALETTE[hash % CATEGORY_COLOR_PALETTE.length]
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

export function formatMoney(
  value,
  symbol = getCurrencySymbol(),
  lang = 'zh'
) {
  const num = Number(value)
  if (!Number.isFinite(num)) return `${symbol}0.00`
  const locale = lang === 'en' ? 'en-US' : 'zh-CN'
  const abs = Math.abs(num).toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return num < 0 ? `-${symbol}${abs}` : `${symbol}${abs}`
}

export function formatDateISO(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function getTodayISO() {
  return formatDateISO(new Date())
}

export function getCurrentMonthISO() {
  return getTodayISO().slice(0, 7)
}

export function formatMonthLabel(monthISO, lang = 'zh') {
  return formatMonthDisplay(monthISO, lang)
}

function parseLocalDate(iso) {
  const [y, m, d] = String(iso || getTodayISO())
    .slice(0, 10)
    .split('-')
    .map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

/**
 * Compute start/end dates and prev/next anchors for week / month / year
 */
export function getPeriodRange(periodType, anchorDateISO) {
  const base = parseLocalDate(anchorDateISO)

  if (periodType === 'week') {
    const day = base.getDay() // 0=Sun..6=Sat
    const diffToMon = day === 0 ? -6 : 1 - day
    const start = new Date(base)
    start.setDate(base.getDate() + diffToMon)
    const end = new Date(start)
    end.setDate(start.getDate() + 6)

    const prev = new Date(start)
    prev.setDate(start.getDate() - 7)
    const next = new Date(start)
    next.setDate(start.getDate() + 7)

    const sm = start.getMonth() + 1
    const sd = start.getDate()
    const em = end.getMonth() + 1
    const ed = end.getDate()

    return {
      startDate: formatDateISO(start),
      endDate: formatDateISO(end),
      label: `${start.getFullYear()}年 ${sm}/${sd} - ${em}/${ed}`,
      prevAnchor: formatDateISO(prev),
      nextAnchor: formatDateISO(next),
    }
  }

  if (periodType === 'year') {
    const y = base.getFullYear()
    return {
      startDate: `${y}-01-01`,
      endDate: `${y}-12-31`,
      label: `${y}年 全年`,
      prevAnchor: `${y - 1}-01-01`,
      nextAnchor: `${y + 1}-01-01`,
    }
  }

  // default: 'month'
  const y = base.getFullYear()
  const m = base.getMonth()
  const start = new Date(y, m, 1)
  const end = new Date(y, m + 1, 0)
  const prev = new Date(y, m - 1, 1)
  const next = new Date(y, m + 1, 1)

  return {
    startDate: formatDateISO(start),
    endDate: formatDateISO(end),
    label: `${y}年${m + 1}月`,
    prevAnchor: formatDateISO(prev),
    nextAnchor: formatDateISO(next),
  }
}

/**
 * Scale a budget row's monthly baseline to week / month / year
 */
export function getScaledBudgetAmount(budgetRow, periodType) {
  if (!budgetRow) return 0
  const monthly = Number(budgetRow.monthly_amount || 0)

  if (periodType === 'week') {
    if (
      budgetRow.weekly_amount !== null &&
      budgetRow.weekly_amount !== undefined &&
      budgetRow.weekly_amount !== ''
    ) {
      return Number(Number(budgetRow.weekly_amount).toFixed(2))
    }
    return Number(((monthly * 12) / 52).toFixed(2))
  }

  if (periodType === 'year') {
    if (
      budgetRow.yearly_amount !== null &&
      budgetRow.yearly_amount !== undefined &&
      budgetRow.yearly_amount !== ''
    ) {
      return Number(Number(budgetRow.yearly_amount).toFixed(2))
    }
    return Number((monthly * 12).toFixed(2))
  }

  return Number(monthly.toFixed(2))
}