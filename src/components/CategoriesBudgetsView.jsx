import React, { useEffect, useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Award,
  Briefcase,
  Car,
  Carrot,
  Check,
  Coffee,
  Eye,
  EyeOff,
  HeartPulse,
  Home,
  Laptop,
  Pencil,
  PiggyBank,
  Plus,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  Utensils,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react'
import { useLedger } from '../context/LedgerContext'
import {
  CATEGORY_COLOR_PALETTE,
  CATEGORY_ICON_NAMES,
  formatMoney,
  getScaledBudgetAmount,
} from '../lib/constants'
import { translateCategoryName } from '../lib/i18n'

const ICON_COMPONENTS = {
  Tag,
  Carrot,
  Coffee,
  ShoppingBag,
  Utensils,
  UtensilsCrossed,
  Car,
  Home,
  Sparkles,
  HeartPulse,
  Briefcase,
  Award,
  Laptop,
  TrendingUp,
  Wallet,
}

function CategoryIcon({ name, className = 'h-4 w-4' }) {
  const IconComp = ICON_COMPONENTS[name] || Tag
  return <IconComp className={className} />
}

export function CategoriesBudgetsView() {
  const {
    categories,
    budgets,
    createCategory,
    updateCategory,
    reorderCategory,
    deleteCategory,
    upsertBudget,
    showToast,
    lang,
    t,
  } = useLedger()

  const [section, setSection] = useState('categories') // 'categories' | 'budgets'
  const [catType, setCatType] = useState('expense') // 'expense' | 'income'

  // 新增分类表单
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState(CATEGORY_COLOR_PALETTE[0])
  const [newIcon, setNewIcon] = useState('Tag')
  const [addingCat, setAddingCat] = useState(false)

  // 行内编辑分类
  const [editingId, setEditingId] = useState('')
  const [editName, setEditName] = useState('')
  const [editColor, setEditColor] = useState('')
  const [editIcon, setEditIcon] = useState('Tag')

  // 预算编辑草稿：{ [scopeKey]: { monthly, weekly, yearly } }
  const [budgetDrafts, setBudgetDrafts] = useState({})
  const [savingBudgetKey, setSavingBudgetKey] = useState('')

  const filteredCategories = useMemo(
    () =>
      categories
        .filter((c) => c.type === catType)
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
    [categories, catType]
  )

  const expenseCategories = useMemo(
    () =>
      categories
        .filter((c) => c.type === 'expense' && c.is_active !== false)
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
    [categories]
  )

  useEffect(() => {
    const nextDrafts = {}
    const overallRow = budgets.find((b) => !b.category_id)
    nextDrafts.overall = {
      monthly: overallRow ? String(overallRow.monthly_amount ?? 0) : '',
      weekly:
        overallRow?.weekly_amount !== null && overallRow?.weekly_amount !== undefined
          ? String(overallRow.weekly_amount)
          : '',
      yearly:
        overallRow?.yearly_amount !== null && overallRow?.yearly_amount !== undefined
          ? String(overallRow.yearly_amount)
          : '',
    }

    for (const cat of expenseCategories) {
      const row = budgets.find((b) => b.category_id === cat.id)
      nextDrafts[cat.id] = {
        monthly: row ? String(row.monthly_amount ?? 0) : '',
        weekly:
          row?.weekly_amount !== null && row?.weekly_amount !== undefined
            ? String(row.weekly_amount)
            : '',
        yearly:
          row?.yearly_amount !== null && row?.yearly_amount !== undefined
            ? String(row.yearly_amount)
            : '',
      }
    }
    setBudgetDrafts(nextDrafts)
  }, [budgets, expenseCategories])

  const handleAddCategory = async (e) => {
    e.preventDefault()
    if (!newName.trim()) return
    setAddingCat(true)
    try {
      await createCategory({
        name: newName,
        type: catType,
        color: newColor,
        icon: newIcon,
      })
      setNewName('')
    } catch (err) {
      showToast(err.message || t('addCategoryFailed'), 'error')
    } finally {
      setAddingCat(false)
    }
  }

  const startEdit = (cat) => {
    setEditingId(cat.id)
    setEditName(cat.name)
    setEditColor(cat.color || CATEGORY_COLOR_PALETTE[0])
    setEditIcon(cat.icon || 'Tag')
  }

  const saveEdit = async (catId) => {
    if (!editName.trim()) return
    try {
      await updateCategory(catId, {
        name: editName.trim(),
        color: editColor,
        icon: editIcon,
      })
      setEditingId('')
    } catch (err) {
      showToast(err.message || t('updateCategoryFailed'), 'error')
    }
  }

  const handleDeleteCat = async (cat) => {
    const label = translateCategoryName(cat.name, lang)
    if (
      !window.confirm(
        lang === 'en'
          ? `Delete category "${label}"? Historical transaction names will remain.`
          : `确定删除分类「${label}」吗？历史交易名称会保留。`
      )
    ) {
      return
    }
    try {
      await deleteCategory(cat.id)
    } catch (err) {
      showToast(err.message || t('deleteCategoryFailed'), 'error')
    }
  }

  const updateDraft = (key, field, value) => {
    setBudgetDrafts((prev) => ({
      ...prev,
      [key]: { ...(prev[key] || {}), [field]: value },
    }))
  }

  const handleSaveBudget = async (categoryId) => {
    const key = categoryId || 'overall'
    const draft = budgetDrafts[key] || {}
    setSavingBudgetKey(key)
    try {
      await upsertBudget({
        category_id: categoryId || null,
        monthly_amount: Number(draft.monthly || 0),
        weekly_amount: draft.weekly !== '' ? Number(draft.weekly) : null,
        yearly_amount: draft.yearly !== '' ? Number(draft.yearly) : null,
      })
    } catch (err) {
      showToast(err.message || t('saveBudgetFailed'), 'error')
    } finally {
      setSavingBudgetKey('')
    }
  }

  const categoryBudgetsSum = useMemo(
    () =>
      expenseCategories.reduce((sum, cat) => {
        const val = Number(budgetDrafts[cat.id]?.monthly || 0)
        return sum + (Number.isFinite(val) ? val : 0)
      }, 0),
    [expenseCategories, budgetDrafts]
  )

  return (
    <div className="space-y-4">
      {/* 顶部切换：分类管理 vs 预算设置 */}
      <div className="grid grid-cols-2 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm">
        <button
          type="button"
          onClick={() => setSection('categories')}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
            section === 'categories'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-slate-600'
          }`}
        >
          <Tag className="h-3.5 w-3.5" />
          {t('customCategoriesTab')}
        </button>
        <button
          type="button"
          onClick={() => setSection('budgets')}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
            section === 'budgets'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-slate-600'
          }`}
        >
          <PiggyBank className="h-3.5 w-3.5" />
          {t('budgetLimitsTab')}
        </button>
      </div>

      {section === 'categories' && (
        <div className="space-y-4">
          {/* 支出分类 / 收入分类 切换 */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCatType('expense')}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                catType === 'expense'
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-600'
              }`}
            >
              {t('expenseCategoriesFilter')}
            </button>
            <button
              type="button"
              onClick={() => setCatType('income')}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                catType === 'income'
                  ? 'bg-sky-700 text-white'
                  : 'border border-slate-200 bg-white text-slate-600'
              }`}
            >
              {t('incomeCategoriesFilter')}
            </button>
          </div>

          {/* 新增分类卡片 */}
          <form
            onSubmit={handleAddCategory}
            className="space-y-3 rounded-3xl border border-slate-200/90 bg-white p-4 shadow-soft"
          >
            <div className="text-xs font-bold text-slate-800">
              {catType === 'expense'
                ? t('addExpenseCategoryTitle')
                : t('addIncomeCategoryTitle')}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={
                  catType === 'expense'
                    ? t('newExpenseCategoryPlaceholder')
                    : t('newIncomeCategoryPlaceholder')
                }
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={addingCat}
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {t('addBtn')}
              </button>
            </div>

            {/* 颜色选择 */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] text-slate-500">
                {t('colorLabel')}
              </span>
              {CATEGORY_COLOR_PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewColor(c)}
                  className={`h-5 w-5 rounded-full transition ${
                    newColor === c ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>

            {/* 图标选择 */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] text-slate-500">
                {t('iconLabel')}
              </span>
              {CATEGORY_ICON_NAMES.map((iconName) => (
                <button
                  key={iconName}
                  type="button"
                  onClick={() => setNewIcon(iconName)}
                  className={`flex h-7 w-7 items-center justify-center rounded-lg border transition ${
                    newIcon === iconName
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-white text-slate-500'
                  }`}
                >
                  <CategoryIcon name={iconName} className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>
          </form>

          {/* 分类列表 */}
          <div className="space-y-2">
            {filteredCategories.map((cat, idx) => {
              const isEditing = editingId === cat.id
              const isActive = cat.is_active !== false
              const displayName = translateCategoryName(cat.name, lang)

              return (
                <div
                  key={cat.id}
                  className={`rounded-2xl border bg-white p-3.5 shadow-sm transition ${
                    isActive
                      ? 'border-slate-200/90'
                      : 'border-slate-200 bg-slate-50 opacity-65'
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="flex-1 rounded-xl border border-emerald-400 px-3 py-1.5 text-xs font-bold"
                        />
                        <button
                          type="button"
                          onClick={() => saveEdit(cat.id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {t('saveBtn')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId('')}
                          className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-600"
                        >
                          {t('cancel')}
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {CATEGORY_COLOR_PALETTE.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setEditColor(c)}
                            className={`h-5 w-5 rounded-full ${
                              editColor === c
                                ? 'ring-2 ring-slate-900 ring-offset-1'
                                : ''
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {CATEGORY_ICON_NAMES.map((iconName) => (
                          <button
                            key={iconName}
                            type="button"
                            onClick={() => setEditIcon(iconName)}
                            className={`flex h-7 w-7 items-center justify-center rounded-lg border ${
                              editIcon === iconName
                                ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                                : 'border-slate-200 bg-white text-slate-500'
                            }`}
                          >
                            <CategoryIcon name={iconName} className="h-3.5 w-3.5" />
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="flex h-8 w-8 items-center justify-center rounded-xl text-white"
                          style={{ backgroundColor: cat.color || '#10b981' }}
                        >
                          <CategoryIcon
                            name={cat.icon}
                            className="h-4 w-4"
                          />
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                            <span>{displayName}</span>
                            {!isActive && (
                              <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-600">
                                {t('disabledBadge')}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => reorderCategory(cat.id, 'up')}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                          title={t('moveUpTitle')}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === filteredCategories.length - 1}
                          onClick={() => reorderCategory(cat.id, 'down')}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                          title={t('moveDownTitle')}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(cat)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                          title={t('editTitle')}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateCategory(cat.id, { is_active: !isActive })
                          }
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                          title={isActive ? t('disableTitle') : t('enableTitle')}
                        >
                          {isActive ? (
                            <Eye className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5 text-slate-400" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCat(cat)}
                          className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-50 hover:text-rose-600"
                          title={t('btnDelete')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {section === 'budgets' && (
        <div className="space-y-4">
          {/* 月度总预算基准卡片 */}
          <div className="rounded-3xl border border-emerald-200 bg-white p-4 shadow-soft">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {t('monthlyOverallBudgetTitle')}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {t('monthlyOverallBudgetHint')}
                </p>
              </div>
              <span className="shrink-0 text-[11px] font-medium text-slate-400">
                {t('categoryBudgetsSumLabel')} {formatMoney(categoryBudgetsSum)}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-slate-600">
                  {t('monthlyBaseLabel')}
                </label>
                <input
                  type="number"
                  min="0"
                  step="10"
                  placeholder={t('monthlyBasePlaceholder')}
                  value={budgetDrafts.overall?.monthly ?? ''}
                  onChange={(e) =>
                    updateDraft('overall', 'monthly', e.target.value)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-slate-500">
                  {t('weeklyBudgetAutoLabel')}
                </label>
                <input
                  type="number"
                  min="0"
                  step="10"
                  placeholder={String(
                    getScaledBudgetAmount(
                      { monthly_amount: budgetDrafts.overall?.monthly || 0 },
                      'week'
                    )
                  )}
                  value={budgetDrafts.overall?.weekly ?? ''}
                  onChange={(e) =>
                    updateDraft('overall', 'weekly', e.target.value)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-slate-500">
                  {t('yearlyBudgetAutoLabel')}
                </label>
                <input
                  type="number"
                  min="0"
                  step="100"
                  placeholder={String(
                    getScaledBudgetAmount(
                      { monthly_amount: budgetDrafts.overall?.monthly || 0 },
                      'year'
                    )
                  )}
                  value={budgetDrafts.overall?.yearly ?? ''}
                  onChange={(e) =>
                    updateDraft('overall', 'yearly', e.target.value)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={savingBudgetKey === 'overall'}
              onClick={() => handleSaveBudget(null)}
              className="mt-3 w-full rounded-2xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {savingBudgetKey === 'overall'
                ? t('savingBtn')
                : t('saveOverallBudgetBtn')}
            </button>
          </div>

          {/* 各支出分类预算列表 */}
          <div className="space-y-2.5">
            {expenseCategories.map((cat) => {
              const draft = budgetDrafts[cat.id] || {
                monthly: '',
                weekly: '',
                yearly: '',
              }
              const previewWeek = getScaledBudgetAmount(
                {
                  monthly_amount: draft.monthly || 0,
                  weekly_amount: draft.weekly !== '' ? draft.weekly : null,
                },
                'week'
              )
              const previewYear = getScaledBudgetAmount(
                {
                  monthly_amount: draft.monthly || 0,
                  yearly_amount: draft.yearly !== '' ? draft.yearly : null,
                },
                'year'
              )
              const displayName = translateCategoryName(cat.name, lang)

              return (
                <div
                  key={cat.id}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-white"
                        style={{ backgroundColor: cat.color || '#10b981' }}
                      >
                        <CategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
                      </span>
                      <span className="text-xs font-bold text-slate-900">
                        {displayName}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400">
                      {t('periodWeek')} {formatMoney(previewWeek)} ·{' '}
                      {t('periodYear')} {formatMoney(previewYear)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <input
                        type="number"
                        min="0"
                        step="10"
                        placeholder={t('categoryMonthlyBudgetPlaceholder')}
                        value={draft.monthly}
                        onChange={(e) =>
                          updateDraft(cat.id, 'monthly', e.target.value)
                        }
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={savingBudgetKey === cat.id}
                      onClick={() => handleSaveBudget(cat.id)}
                      className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      {savingBudgetKey === cat.id ? '...' : t('saveBtn')}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}