import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  ImagePlus,
  Key,
  Loader2,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useLedger } from '../context/LedgerContext'
import {
  formatMoney,
  getCategoryColor,
  getTodayISO,
} from '../lib/constants'
import { translateCategoryName } from '../lib/i18n'
import {
  analyzeReceiptWithGemini,
  compressImageToBase64,
  getStoredGeminiKey,
  setStoredGeminiKey,
} from '../lib/gemini'
import { findTransactionMatchesForReceipt } from '../lib/reconciliation'

export function ReceiptScannerModal({ isOpen, onClose, onGoToSettings }) {
  const {
    transactions,
    members,
    categories,
    activeExpenseCategories,
    saveReceiptWithMatch,
    lang,
    t,
  } = useLedger()

  const cameraInputRef = useRef(null)
  const galleryInputRef = useRef(null)

  const [step, setStep] = useState('upload') // 'upload' | 'analyzing' | 'confirm'
  const [previewUrl, setPreviewUrl] = useState('')
  const [showPreviewImg, setShowPreviewImg] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const [geminiKey, setGeminiKey] = useState(getStoredGeminiKey())
  const [showQuickKey, setShowQuickKey] = useState(false)

  const [storeName, setStoreName] = useState('')
  const [receiptDate, setReceiptDate] = useState(getTodayISO())
  const [totalAmount, setTotalAmount] = useState('0.00')
  const [rawText, setRawText] = useState('')
  const [items, setItems] = useState([])
  const [selectedTxId, setSelectedTxId] = useState('')

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m.display_name])),
    [members]
  )

  useEffect(() => {
    if (isOpen) {
      setGeminiKey(getStoredGeminiKey())
    } else {
      setStep('upload')
      setPreviewUrl('')
      setShowPreviewImg(false)
      setError('')
      setShowQuickKey(false)
      setSelectedTxId('')
    }
  }, [isOpen])

  // 情况二：动态查找匹配的未关联支出银行流水
  const txMatches = useMemo(() => {
    if (step !== 'confirm') return []
    return findTransactionMatchesForReceipt(
      {
        receipt_date: receiptDate,
        total_amount: Number(totalAmount || 0),
      },
      transactions
    )
  }, [step, receiptDate, totalAmount, transactions])

  useEffect(() => {
    if (step !== 'confirm') return
    if (txMatches.length === 1) {
      setSelectedTxId(txMatches[0].transaction.id)
    } else if (txMatches.length === 0) {
      setSelectedTxId('')
    } else if (!txMatches.some((m) => m.transaction.id === selectedTxId)) {
      setSelectedTxId('')
    }
  }, [step, txMatches])

  if (!isOpen) return null

  const handleSaveQuickKey = () => {
    if (!geminiKey.trim()) return
    setStoredGeminiKey(geminiKey)
    setShowQuickKey(false)
    setError('')
  }

  const handleFileSelected = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setError('')
    const currentKey = getStoredGeminiKey()
    if (!currentKey) {
      setShowQuickKey(true)
      setError(t('scannerNeedKeyError'))
      return
    }

    try {
      const compressed = await compressImageToBase64(file)
      setPreviewUrl(compressed.previewUrl)
      setStep('analyzing')

      const result = await analyzeReceiptWithGemini({
        base64: compressed.base64,
        mimeType: compressed.mimeType,
        expenseCategories: activeExpenseCategories,
      })

      setStoreName(result.store_name)
      setReceiptDate(result.receipt_date)
      setTotalAmount(Number(result.total_amount || 0).toFixed(2))
      setRawText(result.raw_text)
      setItems(result.items)
      setStep('confirm')
    } catch (err) {
      setStep('upload')
      setError(err.message || t('scannerAnalyzeFailedError'))
    }
  }

  const startManualReceipt = () => {
    setError('')
    setPreviewUrl('')
    setStoreName('Supermarket')
    setReceiptDate(getTodayISO())
    setTotalAmount('0.00')
    setRawText('')
    setItems([
      {
        tempId: `${Date.now()}_0`,
        item_name: 'Manual Item',
        clean_name: 'Groceries',
        price: 0,
        sub_category: activeExpenseCategories[0] || '生鲜食材',
      },
    ])
    setStep('confirm')
  }

  const updateItem = (tempId, patch) => {
    setItems((prev) =>
      prev.map((it) => (it.tempId === tempId ? { ...it, ...patch } : it))
    )
  }

  const removeItem = (tempId) => {
    setItems((prev) => prev.filter((it) => it.tempId !== tempId))
  }

  const addEmptyItem = () => {
    setItems((prev) => [
      ...prev,
      {
        tempId: `${Date.now()}_${prev.length}`,
        item_name: '',
        clean_name: 'New Item',
        price: 0,
        sub_category: activeExpenseCategories[0] || '其他',
      },
    ])
  }

  const itemsSum = items.reduce((sum, it) => sum + (Number(it.price) || 0), 0)

  const syncTotalFromItems = () => {
    setTotalAmount(Math.max(0, itemsSum).toFixed(2))
  }

  const handleConfirmSave = async () => {
    const parsedTotal = Number(totalAmount)
    if (!storeName.trim()) {
      setError(t('missingStoreNameError'))
      return
    }
    if (!receiptDate) {
      setError(t('missingReceiptDateError'))
      return
    }
    if (!Number.isFinite(parsedTotal) || parsedTotal < 0) {
      setError(t('invalidTotalAmountError'))
      return
    }

    setError('')
    setSaving(true)
    try {
      await saveReceiptWithMatch({
        store_name: storeName,
        receipt_date: receiptDate,
        total_amount: parsedTotal,
        raw_text: rawText,
        items,
        matchedTransactionId: selectedTxId || null,
      })
      onClose()
    } catch (err) {
      setError(err.message || t('saveReceiptFailedError'))
    } finally {
      setSaving(false)
    }
  }

  const defaultMemberLabel = lang === 'en' ? 'Member' : '成员'

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {step === 'confirm'
                  ? t('confirmReceiptTitle')
                  : t('scanReceiptTitle')}
              </h2>
              <p className="text-[11px] text-slate-500">
                {step === 'confirm'
                  ? t('confirmReceiptSubtitle')
                  : t('scanReceiptSubtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {error && (
            <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {error}
            </div>
          )}

          {step === 'upload' && (
            <div className="space-y-4">
              {(!getStoredGeminiKey() || showQuickKey) && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                      <Key className="h-3.5 w-3.5" />
                      {t('configureGeminiKeyPrompt')}
                    </span>
                    {onGoToSettings && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose()
                          onGoToSettings()
                        }}
                        className="text-[11px] font-medium text-amber-800 underline"
                      >
                        {t('goToSettingsLink')}
                      </button>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={geminiKey}
                      onChange={(e) => setGeminiKey(e.target.value)}
                      placeholder="AIza..."
                      className="flex-1 rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleSaveQuickKey}
                      className="rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      {t('saveBtn')}
                    </button>
                  </div>
                </div>
              )}

              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileSelected}
                className="hidden"
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileSelected}
                className="hidden"
              />

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-2.5 rounded-3xl border-2 border-dashed border-emerald-300 bg-emerald-50/60 px-4 py-8 text-emerald-800 transition hover:bg-emerald-50 active:scale-[0.98]"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
                    <Camera className="h-6 w-6" />
                  </div>
                  <span className="text-sm font-bold">{t('takePhotoBtn')}</span>
                  <span className="text-[11px] text-emerald-700/80">
                    {t('takePhotoHint')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-2.5 rounded-3xl border-2 border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-slate-800 transition hover:bg-slate-100 active:scale-[0.98]"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-800 text-white shadow-sm">
                    <ImagePlus className="h-6 w-6" />
                  </div>
                  <span className="text-sm font-bold">{t('galleryUploadBtn')}</span>
                  <span className="text-[11px] text-slate-500">
                    {t('galleryUploadHint')}
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={startManualReceipt}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <PenLine className="h-4 w-4 text-slate-500" />
                {t('manualReceiptBtn')}
              </button>
            </div>
          )}

          {step === 'analyzing' && (
            <div className="flex flex-col items-center py-10 text-center">
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt={t('receiptPreviewAlt')}
                  className="mb-5 h-44 w-auto rounded-2xl border border-slate-200 object-contain shadow-soft"
                />
              )}
              <Loader2 className="mb-3 h-8 w-8 animate-spin text-emerald-600" />
              <p className="text-sm font-semibold text-slate-900">
                {t('receiptAnalyzingTitle')}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {t('receiptAnalyzingSub')}
              </p>
            </div>
          )}

          {step === 'confirm' && (
            <div className="space-y-4">
              {previewUrl && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowPreviewImg((v) => !v)}
                    className="text-xs font-medium text-emerald-700 underline"
                  >
                    {showPreviewImg
                      ? t('hideReceiptPhotoBtn')
                      : t('viewReceiptPhotoBtn')}
                  </button>
                  {showPreviewImg && (
                    <img
                      src={previewUrl}
                      alt={t('receiptPhotoAlt')}
                      className="mt-2 max-h-60 w-full rounded-2xl border border-slate-200 bg-slate-50 object-contain"
                    />
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="col-span-2">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    {t('storeNameLabel')}
                  </label>
                  {/* Receipt store name stays in original English */}
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    {t('receiptDateLabel')}
                  </label>
                  <input
                    type="date"
                    value={receiptDate}
                    onChange={(e) => setReceiptDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-[11px] font-medium text-slate-600">
                      {t('receiptTotalLabel')}
                    </label>
                    <button
                      type="button"
                      onClick={syncTotalFromItems}
                      className="text-[10px] font-medium text-emerald-600 hover:underline"
                    >
                      {t('syncSubtotalPrefix')} ({itemsSum.toFixed(2)})
                    </button>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {txMatches.length === 1 && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <div>
                        <p className="text-xs font-bold text-emerald-900">
                          {t('singleTxMatchFound')}
                        </p>
                        <p className="mt-0.5 text-xs text-emerald-800">
                          {txMatches[0].transaction.merchant} ·{' '}
                          {txMatches[0].transaction.post_date} ·{' '}
                          {formatMoney(txMatches[0].transaction.amount)} (
                          {memberMap.get(txMatches[0].transaction.user_id) ||
                            defaultMemberLabel}
                          )
                        </p>
                      </div>
                    </div>
                    <label className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-emerald-900">
                      <input
                        type="checkbox"
                        checked={selectedTxId === txMatches[0].transaction.id}
                        onChange={(e) =>
                          setSelectedTxId(
                            e.target.checked
                              ? txMatches[0].transaction.id
                              : ''
                          )
                        }
                        className="h-4 w-4 rounded border-emerald-300 text-emerald-600"
                      />
                      {t('linkBtn')}
                    </label>
                  </div>
                </div>
              )}

              {txMatches.length > 1 && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-amber-900">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    {t('multiTxMatchPrefix')} {txMatches.length}{' '}
                    {t('multiTxMatchSuffix')}
                  </div>
                  <div className="space-y-1.5">
                    {txMatches.map(({ transaction, dayDiff }) => (
                      <label
                        key={transaction.id}
                        className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-xs transition ${
                          selectedTxId === transaction.id
                            ? 'border-emerald-500 bg-white'
                            : 'border-amber-200/80 bg-white/70'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="tx-match"
                            checked={selectedTxId === transaction.id}
                            onChange={() => setSelectedTxId(transaction.id)}
                          />
                          <div>
                            <div className="font-semibold text-slate-900">
                              {transaction.merchant}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {t('postedDateLabel')} {transaction.post_date} ·{' '}
                              {t('paidBy')}
                              {memberMap.get(transaction.user_id) ||
                                defaultMemberLabel}{' '}
                              ·{' '}
                              {lang === 'en'
                                ? `${dayDiff}d diff`
                                : `相差 ${dayDiff} 天`}
                            </div>
                          </div>
                        </div>
                        <span className="font-bold text-slate-900">
                          {formatMoney(transaction.amount)}
                        </span>
                      </label>
                    ))}
                    <label className="flex cursor-pointer items-center gap-2 px-1 pt-1 text-[11px] text-slate-600">
                      <input
                        type="radio"
                        name="tx-match"
                        checked={selectedTxId === ''}
                        onChange={() => setSelectedTxId('')}
                      />
                      {t('skipLinkPendingBank')}
                    </label>
                  </div>
                </div>
              )}

              {txMatches.length === 0 && (
                <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                  <Clock className="h-4 w-4 shrink-0 text-amber-500" />
                  <span>{t('noTxMatchHint')}</span>
                </div>
              )}

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-700">
                    {t('lineItemsHeading')} ({items.length} {t('itemUnit')})
                  </h3>
                  <button
                    type="button"
                    onClick={addEmptyItem}
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {t('addItemBtn')}
                  </button>
                </div>

                <div className="space-y-2.5">
                  {items.map((item) => {
                    const dotColor = getCategoryColor(
                      item.sub_category,
                      categories
                    )
                    return (
                      <div
                        key={item.tempId}
                        className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
                      >
                        <div className="mb-2 flex items-start justify-between gap-2">
                          <div className="flex-1">
                            {/* Line item description stays in original English */}
                            <input
                              type="text"
                              value={item.clean_name}
                              onChange={(e) =>
                                updateItem(item.tempId, {
                                  clean_name: e.target.value,
                                })
                              }
                              placeholder={t('itemNamePlaceholder')}
                              className="w-full rounded-lg border border-transparent bg-slate-50 px-2.5 py-1.5 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
                            />
                            {item.item_name &&
                              item.item_name !== item.clean_name && (
                                <p className="mt-0.5 px-2.5 text-[11px] text-slate-400">
                                  {t('rawReceiptItemPrefix')}: {item.item_name}
                                </p>
                              )}
                          </div>
                          <button
                            type="button"
                            onClick={() => removeItem(item.tempId)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: dotColor }}
                          />
                          <select
                            value={item.sub_category}
                            onChange={(e) =>
                              updateItem(item.tempId, {
                                sub_category: e.target.value,
                              })
                            }
                            className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none"
                          >
                            {!activeExpenseCategories.includes(
                              item.sub_category
                            ) && (
                              <option value={item.sub_category}>
                                {translateCategoryName(
                                  item.sub_category,
                                  lang
                                )}
                              </option>
                            )}
                            {activeExpenseCategories.map((cat) => (
                              <option key={cat} value={cat}>
                                {translateCategoryName(cat, lang)}
                              </option>
                            ))}
                          </select>

                          <div className="ml-auto flex items-center gap-1">
                            <span className="text-xs text-slate-400">
                              {t('amountShortLabel')}
                            </span>
                            <input
                              type="number"
                              step="0.01"
                              value={item.price}
                              onChange={(e) =>
                                updateItem(item.tempId, {
                                  price: e.target.value,
                                })
                              }
                              className="w-24 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-right text-sm font-bold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {step === 'confirm' && (
          <div className="flex items-center gap-3 border-t border-slate-100 bg-white px-5 py-3.5 safe-bottom">
            <button
              type="button"
              onClick={() => setStep('upload')}
              className="rounded-2xl border border-slate-200 px-4 py-3 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              {t('retakeOrBackBtn')}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleConfirmSave}
              className="flex-1 rounded-2xl bg-emerald-600 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving
                ? t('savingBtn')
                : selectedTxId
                ? t('confirmSaveAndReconcileBtn')
                : t('confirmSaveReceiptBtn')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}