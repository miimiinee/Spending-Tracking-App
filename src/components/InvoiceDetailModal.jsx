import React, { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Plus,
  Receipt,
  Split,
  Trash2,
  X,
} from 'lucide-react'
import { useLedger } from '../context/LedgerContext'
import { formatMoney, getCategoryColor } from '../lib/constants'
import { translateCategoryName } from '../lib/i18n'

export function InvoiceDetailModal({ entry, onClose }) {
  const {
    categories,
    activeExpenseCategories,
    saveInvoiceBreakdown,
    lang,
    t,
  } = useLedger()

  const [storeName, setStoreName] = useState('')
  const [receiptDate, setReceiptDate] = useState('')
  const [receiptNotes, setReceiptNotes] = useState('')
  const [items, setItems] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!entry?.receipt) return
    setStoreName(entry.receipt.store_name || '')
    setReceiptDate(entry.receipt.receipt_date || '')
    setReceiptNotes(entry.receipt.notes || '')
    setError('')

    if (entry.items && entry.items.length > 0) {
      setItems(
        entry.items.map((it, idx) => ({
          tempId: it.id || `${Date.now()}_${idx}`,
          item_name: it.item_name || it.clean_name || '',
          clean_name: it.clean_name || it.item_name || '',
          price: Number(it.price || 0).toFixed(2),
          sub_category: it.sub_category || activeExpenseCategories[0] || '其他',
          notes: it.notes || '',
        }))
      )
    } else {
      setItems([
        {
          tempId: `${Date.now()}_0`,
          item_name: entry.receipt.store_name || 'Invoice Item',
          clean_name: entry.receipt.store_name || 'Invoice Item',
          price: Number(entry.amount || entry.receipt.total_amount || 0).toFixed(
            2
          ),
          sub_category: activeExpenseCategories[0] || '其他',
          notes: '',
        },
      ])
    }
  }, [entry, activeExpenseCategories])

  const targetTotal = Number(
    entry?.transaction?.amount ?? entry?.receipt?.total_amount ?? 0
  )

  const itemsSum = useMemo(
    () =>
      Number(
        items.reduce((acc, it) => acc + (Number(it.price) || 0), 0).toFixed(2)
      ),
    [items]
  )

  const diffAmount = Number((targetTotal - itemsSum).toFixed(2))
  const isBalanced = Math.abs(diffAmount) <= 0.01

  if (!entry?.receipt) return null

  const updateItem = (tempId, patch) => {
    setItems((prev) =>
      prev.map((it) => (it.tempId === tempId ? { ...it, ...patch } : it))
    )
  }

  const removeItem = (tempId) => {
    setItems((prev) => prev.filter((it) => it.tempId !== tempId))
  }

  const splitItem = (tempId) => {
    setItems((prev) => {
      const idx = prev.findIndex((it) => it.tempId === tempId)
      if (idx === -1) return prev
      const target = prev[idx]
      const origPrice = Number(target.price || 0)
      const firstHalf = Number((origPrice / 2).toFixed(2))
      const secondHalf = Number((origPrice - firstHalf).toFixed(2))

      const next = [...prev]
      next[idx] = {
        ...target,
        price: firstHalf.toFixed(2),
      }
      next.splice(idx + 1, 0, {
        tempId: `${Date.now()}_split_${Math.random().toString(36).slice(2, 6)}`,
        item_name: target.item_name,
        clean_name: `${target.clean_name} (Split)`,
        price: secondHalf.toFixed(2),
        sub_category:
          activeExpenseCategories.find((c) => c !== target.sub_category) ||
          target.sub_category,
        notes: target.notes || '',
      })
      return next
    })
  }

  const addRemainderItem = () => {
    setItems((prev) => [
      ...prev,
      {
        tempId: `${Date.now()}_add_${prev.length}`,
        item_name: isBalanced ? 'Additional Item' : 'Variance / Tax / Discount',
        clean_name: isBalanced ? 'Additional Item' : 'Variance / Tax / Discount',
        price: (isBalanced ? 0 : diffAmount).toFixed(2),
        sub_category: activeExpenseCategories[0] || '其他',
        notes: '',
      },
    ])
  }

  const handleSave = async () => {
    setError('')
    setSaving(true)
    try {
      await saveInvoiceBreakdown(entry.receipt, {
        store_name: storeName,
        receipt_date: receiptDate,
        notes: receiptNotes,
        items,
      })
      onClose()
    } catch (err) {
      setError(err.message || t('saveBreakdownFailed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* 头部 */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Receipt className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {t('invoiceBreakdownTitle')}
              </h2>
              <p className="text-[11px] text-slate-500">
                {t('invoiceBreakdownSubtitle')}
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

        {/* 内容 */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {error && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {error}
            </div>
          )}

          {/* 总额一致性校验卡 */}
          <div
            className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-xs ${
              isBalanced
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <div className="flex items-start gap-2">
              {isBalanced ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              )}
              <div>
                <div className="font-bold">
                  {t('mainTxTotalLabel')} {formatMoney(targetTotal)} ·{' '}
                  {t('itemsSubtotalLabel')} {formatMoney(itemsSum)}
                </div>
                <div className="mt-0.5 text-[11px] opacity-90">
                  {isBalanced
                    ? t('itemsBalancedHint')
                    : `${t('itemsDiffPrefix')} ${formatMoney(diffAmount)} ${t('itemsDiffSuffix')}`}
                </div>
              </div>
            </div>

            {!isBalanced && (
              <button
                type="button"
                onClick={addRemainderItem}
                className="shrink-0 rounded-xl bg-amber-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-amber-700"
              >
                {t('fillRemainderBtn')}
              </button>
            )}
          </div>

          {/* 发票基础信息 */}
          <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                {t('merchantOrIssuerLabel')}
              </label>
              <input
                type="text"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                {t('invoiceDateLabel')}
              </label>
              <input
                type="date"
                value={receiptDate}
                onChange={(e) => setReceiptDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                {t('receiptNotesLabel')}
              </label>
              <input
                type="text"
                placeholder={t('receiptNotesPlaceholder')}
                value={receiptNotes}
                onChange={(e) => setReceiptNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          {/* 逐项商品明细 */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">
                {t('lineItemsHeading')} ({items.length} {t('itemUnit')})
              </span>
              <button
                type="button"
                onClick={addRemainderItem}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200"
              >
                <Plus className="h-3.5 w-3.5" />
                {t('addLineItemBtn')}
              </button>
            </div>

            <div className="space-y-2.5">
              {items.map((item) => {
                const catColor = getCategoryColor(item.sub_category, categories)
                return (
                  <div
                    key={item.tempId}
                    className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
                  >
                    <div className="mb-2 flex items-center gap-2">
                      {/* Line item description stays in original English */}
                      <input
                        type="text"
                        value={item.clean_name}
                        onChange={(e) =>
                          updateItem(item.tempId, { clean_name: e.target.value })
                        }
                        placeholder={t('itemNamePlaceholder')}
                        className="flex-1 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => splitItem(item.tempId)}
                        title={t('splitItemTitle')}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        <Split className="h-3 w-3" />
                        {t('splitBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeItem(item.tempId)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mb-2 flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: catColor }}
                      />
                      <select
                        value={item.sub_category}
                        onChange={(e) =>
                          updateItem(item.tempId, {
                            sub_category: e.target.value,
                          })
                        }
                        className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                      >
                        {!activeExpenseCategories.includes(item.sub_category) && (
                          <option value={item.sub_category}>
                            {translateCategoryName(item.sub_category, lang)}
                          </option>
                        )}
                        {activeExpenseCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {translateCategoryName(cat, lang)}
                          </option>
                        ))}
                      </select>

                      <input
                        type="number"
                        step="0.01"
                        value={item.price}
                        onChange={(e) =>
                          updateItem(item.tempId, { price: e.target.value })
                        }
                        className="w-24 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-right text-xs font-extrabold text-slate-900"
                      />
                    </div>

                    <input
                      type="text"
                      value={item.notes}
                      onChange={(e) =>
                        updateItem(item.tempId, { notes: e.target.value })
                      }
                      placeholder={t('itemNotesPlaceholder')}
                      className="w-full rounded-lg border border-slate-100 bg-slate-50/60 px-2.5 py-1 text-[11px] text-slate-600 focus:border-emerald-400 focus:bg-white focus:outline-none"
                    />
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* 底部保存 */}
        <div className="flex items-center gap-3 border-t border-slate-100 bg-white px-5 py-3.5 safe-bottom">
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600"
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="flex-1 rounded-2xl bg-emerald-600 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
          >
            {saving ? t('savingBtn') : t('saveBreakdownAndUpdateChartsBtn')}
          </button>
        </div>
      </div>
    </div>
  )
}