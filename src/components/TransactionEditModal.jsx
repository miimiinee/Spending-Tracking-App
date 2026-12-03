import React, { useEffect, useMemo, useState } from 'react'
import { Link2, Plus, Tag, X } from 'lucide-react'
import { useLedger } from '../context/LedgerContext'
import { translateCategoryName } from '../lib/i18n'

export function TransactionEditModal({
  entry,
  onClose,
  onOpenManualMatch,
  onOpenInvoiceDetail,
}) {
  const {
    members,
    activeExpenseCategories,
    activeIncomeCategories,
    updateTransactionDetails,
    lang,
    t,
  } = useLedger()

  const presetTags = useMemo(
    () =>
      lang === 'en'
        ? [
            'Reimbursable',
            'Big Spend',
            'Subscription',
            'Household',
            'Gift',
          ]
        : ['报销', '大额消费', '固定订阅', '家庭采购', '礼品人情'],
    [lang]
  )

  const tx = entry?.transaction
  const [txType, setTxType] = useState('expense')
  const [category, setCategory] = useState('')
  const [merchant, setMerchant] = useState('')
  const [postDate, setPostDate] = useState('')
  const [amount, setAmount] = useState('')
  const [userId, setUserId] = useState('')
  const [reconStatus, setReconStatus] = useState('')
  const [tags, setTags] = useState([])
  const [tagInput, setTagInput] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!tx) return
    const resolvedType =
      tx.is_internal_transfer || tx.tx_type === 'transfer'
        ? 'transfer'
        : tx.tx_type === 'income'
        ? 'income'
        : 'expense'
    setTxType(resolvedType)
    setCategory(tx.category || '其他')
    setMerchant(tx.merchant || '')
    setPostDate(tx.post_date || '')
    setAmount(String(tx.amount ?? ''))
    setUserId(tx.user_id || '')
    setReconStatus(
      tx.receipt_id
        ? 'reconciled'
        : tx.reconciliation_status || 'missing_receipt'
    )
    setTags(Array.isArray(tx.tags) ? tx.tags : [])
    setNotes(tx.notes || '')
    setTagInput('')
    setError('')
  }, [tx])

  if (!tx) return null

  const categoryOptions =
    txType === 'income' ? activeIncomeCategories : activeExpenseCategories

  const handleTypeChange = (nextType) => {
    setTxType(nextType)
    if (nextType === 'transfer') {
      setCategory('内部转账')
    } else if (nextType === 'income') {
      setCategory(activeIncomeCategories[0] || '其他收入')
    } else {
      setCategory(activeExpenseCategories[0] || '其他')
    }
  }

  const toggleTag = (tag) => {
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    )
  }

  const handleAddTag = () => {
    const clean = tagInput.trim()
    if (!clean) return
    if (!tags.includes(clean)) {
      setTags((prev) => [...prev, clean])
    }
    setTagInput('')
  }

  const handleSave = async (e) => {
    e.preventDefault()
    const numAmt = Number(amount)
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setError(t('invalidAmountError'))
      return
    }
    setSaving(true)
    setError('')
    try {
      await updateTransactionDetails(tx, {
        tx_type: txType,
        category: txType === 'transfer' ? '内部转账' : category,
        merchant:
          merchant.trim() || (lang === 'en' ? 'Transaction' : '交易记录'),
        post_date: postDate,
        amount: Number(numAmt.toFixed(2)),
        user_id: userId,
        reconciliation_status:
          txType === 'expense' && !tx.receipt_id ? reconStatus : null,
        tags,
        notes: notes.trim(),
      })
      onClose()
    } catch (err) {
      setError(err.message || t('updateFailedError'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[93vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <Tag className="h-5 w-5 text-emerald-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {t('txOptionsTitle')}
              </h2>
              <p className="text-[11px] text-slate-500">
                {t('txOptionsSubtitle')}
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
          onSubmit={handleSave}
          className="space-y-4 overflow-y-auto px-5 py-4"
        >
          {error && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {error}
            </div>
          )}

          {/* 交易类型切换 */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              {t('txTypeLabel')}
            </label>
            <div className="grid grid-cols-3 rounded-2xl bg-slate-100 p-1">
              {[
                { id: 'expense', label: t('typeExpense') },
                { id: 'income', label: t('typeIncome') },
                { id: 'transfer', label: t('typeTransfer') },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleTypeChange(opt.id)}
                  className={`rounded-xl py-2 text-xs font-bold transition ${
                    txType === opt.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 商户 / 日期 / 金额 */}
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t('merchantOrDescLabel')}
              </label>
              {/* Statement merchant stays in original English */}
              <input
                type="text"
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t('dateFieldLabel')}
              </label>
              <input
                type="date"
                value={postDate}
                onChange={(e) => setPostDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t('amountFieldLabel')}
              </label>
              <input
                type="number"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold"
              />
            </div>
          </div>

          {/* 分类与成员 */}
          <div className="grid grid-cols-2 gap-3">
            {txType !== 'transfer' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  {t('categoryFieldLabel')}
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                >
                  {!categoryOptions.includes(category) && category && (
                    <option value={category}>
                      {translateCategoryName(category, lang)}
                    </option>
                  )}
                  {categoryOptions.map((cat) => (
                    <option key={cat} value={cat}>
                      {translateCategoryName(cat, lang)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={txType === 'transfer' ? 'col-span-2' : ''}>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t('ownerMemberLabel')}
              </label>
              <select
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 核销状态 / 发票入口 */}
          {txType === 'expense' && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  {t('reconciliationStatusLabel')}
                </span>
                {tx.receipt_id ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose()
                      onOpenInvoiceDetail?.(entry)
                    }}
                    className="text-xs font-bold text-emerald-700 underline"
                  >
                    {t('goToInvoiceBreakdownLink')}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onClose()
                      onOpenManualMatch?.(entry)
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 underline"
                  >
                    <Link2 className="h-3 w-3" />
                    {t('linkReceiptLink')}
                  </button>
                )}
              </div>

              {tx.receipt_id ? (
                <p className="text-xs text-emerald-700">
                  {t('linkedReceiptPrefix')}「{entry.receipt?.store_name}」，
                  {t('linkedReceiptSuffix')}
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'reconciled', label: t('statusReconciled') },
                    { id: 'pending', label: t('statusPending') },
                    { id: 'missing_receipt', label: t('statusMissingReceipt') },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setReconStatus(st.id)}
                      className={`rounded-xl border py-1.5 text-[11px] font-semibold transition ${
                        reconStatus === st.id
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 标签 Tags */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              {t('tagsLabel')}
            </label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {presetTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    tags.includes(tag)
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-white text-slate-500'
                  }`}
                >
                  #{tag}
                </button>
              ))}
              {tags
                .filter((tag) => !presetTags.includes(tag))
                .map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className="rounded-full border border-emerald-500 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800"
                  >
                    #{tag} ×
                  </button>
                ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleAddTag()
                  }
                }}
                placeholder={t('customTagPlaceholder')}
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddTag}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
                {t('addTagBtn')}
              </button>
            </div>
          </div>

          {/* 备注 */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {t('notesLabel')}
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('txNotesPlaceholder')}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-emerald-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex gap-2 pt-1 safe-bottom">
            <button
              type="button"
              onClick={onClose}
              className="rounded-2xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-2xl bg-emerald-600 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? t('savingBtn') : t('saveChangesBtn')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}