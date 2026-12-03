import React, { useEffect, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, X } from 'lucide-react'
import { useLedger } from '../context/LedgerContext'
import { getTodayISO } from '../lib/constants'
import { translateCategoryName } from '../lib/i18n'

export function IncomeModal({ isOpen, onClose, defaultType = 'income' }) {
  const {
    user,
    members,
    activeIncomeCategories,
    activeExpenseCategories,
    addManualTransaction,
    lang,
    t,
  } = useLedger()

  const [txType, setTxType] = useState(defaultType)
  const [postDate, setPostDate] = useState(getTodayISO())
  const [amount, setAmount] = useState('')
  const [merchant, setMerchant] = useState('')
  const [category, setCategory] = useState('')
  const [userId, setUserId] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (isOpen) {
      setTxType(defaultType)
      setPostDate(getTodayISO())
      setAmount('')
      setMerchant('')
      setNotes('')
      setError('')
      setUserId(user?.id || members[0]?.id || '')
      setCategory(
        defaultType === 'income'
          ? activeIncomeCategories[0] || '工资薪金'
          : activeExpenseCategories[0] || '其他'
      )
    }
  }, [
    isOpen,
    defaultType,
    user?.id,
    members,
    activeIncomeCategories,
    activeExpenseCategories,
  ])

  if (!isOpen) return null

  const categoryOptions =
    txType === 'income' ? activeIncomeCategories : activeExpenseCategories

  const handleTypeSwitch = (nextType) => {
    setTxType(nextType)
    setCategory(
      nextType === 'income'
        ? activeIncomeCategories[0] || '工资薪金'
        : activeExpenseCategories[0] || '其他'
    )
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    const num = Number(amount)
    if (!Number.isFinite(num) || num <= 0) {
      setError(t('invalidAmountError'))
      return
    }

    setSaving(true)
    try {
      await addManualTransaction({
        post_date: postDate,
        merchant:
          merchant.trim() ||
          (txType === 'income'
            ? category || t('defaultIncomeMerchant')
            : category || t('defaultExpenseMerchant')),
        amount: num,
        tx_type: txType,
        category,
        notes,
        user_id: userId || user?.id,
      })
      onClose()
    } catch (err) {
      setError(err.message || t('saveFailedError'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                txType === 'income'
                  ? 'bg-sky-100 text-sky-700'
                  : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {txType === 'income' ? (
                <ArrowDownLeft className="h-4 w-4" />
              ) : (
                <ArrowUpRight className="h-4 w-4" />
              )}
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {txType === 'income'
                  ? t('quickIncomeTitle')
                  : t('manualExpenseTitle')}
              </h2>
              <p className="text-[11px] text-slate-500">
                {t('incomeModalSubtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 overflow-y-auto px-5 py-4"
        >
          {error && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 rounded-2xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => handleTypeSwitch('income')}
              className={`rounded-xl py-2 text-xs font-bold transition ${
                txType === 'income'
                  ? 'bg-white text-sky-700 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              {t('incomeTabLabel')}
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('expense')}
              className={`rounded-xl py-2 text-xs font-bold transition ${
                txType === 'expense'
                  ? 'bg-white text-emerald-700 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              {t('manualExpenseTabLabel')}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t('amountLabel')}
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base font-extrabold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t('dateFieldLabel')}
              </label>
              <input
                type="date"
                required
                value={postDate}
                onChange={(e) => setPostDate(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {txType === 'income'
                ? t('incomeCategoriesFilter')
                : t('expenseCategoriesFilter')}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {categoryOptions.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    category === cat
                      ? txType === 'income'
                        ? 'border-sky-500 bg-sky-50 text-sky-800'
                        : 'border-emerald-500 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {translateCategoryName(cat, lang)}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {txType === 'income'
                  ? t('incomeSourceLabel')
                  : t('expenseMerchantLabel')}
              </label>
              <input
                type="text"
                placeholder={
                  txType === 'income'
                    ? t('incomeSourcePlaceholder')
                    : t('expenseMerchantPlaceholder')
                }
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t('memberOwnerLabel')}
              </label>
              <select
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {t('notesOptionalLabel')}
            </label>
            <input
              type="text"
              placeholder={t('notesPlaceholder')}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="pt-2 safe-bottom">
            <button
              type="submit"
              disabled={saving}
              className={`w-full rounded-2xl py-3 text-sm font-bold text-white shadow-sm transition disabled:opacity-50 ${
                txType === 'income'
                  ? 'bg-sky-600 hover:bg-sky-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {saving
                ? t('savingBtn')
                : txType === 'income'
                ? t('confirmSaveIncome')
                : t('confirmSaveExpense')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}