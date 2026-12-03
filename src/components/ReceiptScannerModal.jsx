import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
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
  AlertTriangle,
} from 'lucide-react'
import { useLedger } from '../context/LedgerContext'
import {
  SUB_CATEGORIES,
  SUB_CATEGORY_META,
  formatMoney,
  getTodayISO,
} from '../lib/constants'
import {
  analyzeReceiptWithGemini,
  compressImageToBase64,
  getStoredGeminiKey,
  setStoredGeminiKey,
} from '../lib/gemini'
import { findTransactionMatchesForReceipt } from '../lib/reconciliation'

export function ReceiptScannerModal({ isOpen, onClose, onGoToSettings }) {
  const { transactions, members, saveReceiptWithMatch } = useLedger()

  const cameraInputRef = useRef(null)
  const galleryInputRef = useRef(null)

  const [step, setStep] = useState('upload') // 'upload' | 'analyzing' | 'confirm'
  const [previewUrl, setPreviewUrl] = useState('')
  const [showPreviewImg, setShowPreviewImg] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  // 内联 Gemini Key 快捷输入（若用户未设置）
  const [geminiKey, setGeminiKey] = useState(getStoredGeminiKey())
  const [showQuickKey, setShowQuickKey] = useState(false)

  // 确认页可编辑状态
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

  // 情况二：动态查找匹配的未关联银行流水（金额相等且日期差在 -5 到 +1 天内）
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

  // 当候选匹配变化时，若恰好只有 1 个匹配项，默认自动选中；若有多个，提示手动选择
  useEffect(() => {
    if (step !== 'confirm') return
    if (txMatches.length === 1) {
      setSelectedTxId(txMatches[0].transaction.id)
    } else if (txMatches.length === 0) {
      setSelectedTxId('')
    } else {
      // 若之前选中的不在新候选中，清空让用户勾选
      if (!txMatches.some((m) => m.transaction.id === selectedTxId)) {
        setSelectedTxId('')
      }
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
      setError('请先填写你的 Gemini API Key（仅保存在本地浏览器 localStorage）')
      return
    }

    try {
      const compressed = await compressImageToBase64(file)
      setPreviewUrl(compressed.previewUrl)
      setStep('analyzing')

      const result = await analyzeReceiptWithGemini({
        base64: compressed.base64,
        mimeType: compressed.mimeType,
      })

      setStoreName(result.store_name)
      setReceiptDate(result.receipt_date)
      setTotalAmount(Number(result.total_amount || 0).toFixed(2))
      setRawText(result.raw_text)
      setItems(result.items)
      setStep('confirm')
    } catch (err) {
      setStep('upload')
      setError(err.message || '小票识别失败，请重试或改用手动录入')
    }
  }

  const startManualReceipt = () => {
    setError('')
    setPreviewUrl('')
    setStoreName('超市消费')
    setReceiptDate(getTodayISO())
    setTotalAmount('0.00')
    setRawText('')
    setItems([
      {
        tempId: `${Date.now()}_0`,
        item_name: '手动录入商品',
        clean_name: '新鲜蔬果',
        price: 0,
        sub_category: '生鲜食材',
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
        clean_name: '新商品',
        price: 0,
        sub_category: '其他',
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
      setError('请填写商店名称')
      return
    }
    if (!receiptDate) {
      setError('请选择小票日期')
      return
    }
    if (!Number.isFinite(parsedTotal) || parsedTotal < 0) {
      setError('请输入有效的总金额')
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
      setError(err.message || '保存小票失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* 头部 */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {step === 'confirm' ? '确认小票识别明细' : 'AI 拍小票记账'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {step === 'confirm'
                  ? '可修改任意商品名、分类与金额，自动匹配银行流水'
                  : 'Gemini 自动识别商品、翻译缩写并归类'}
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

        {/* 主体 */}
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
                      配置 Gemini API Key（仅存本地）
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
                        去设置页
                      </button>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={geminiKey}
                      onChange={(e) => setGeminiKey(e.target.value)}
                      placeholder="粘贴 AIza... 开头的 Gemini API Key"
                      className="flex-1 rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleSaveQuickKey}
                      className="rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      保存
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
                  <span className="text-sm font-bold">拍照识别</span>
                  <span className="text-[11px] text-emerald-700/80">
                    调用手机后置相机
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
                  <span className="text-sm font-bold">相册上传</span>
                  <span className="text-[11px] text-slate-500">
                    选择已有小票照片
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={startManualReceipt}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <PenLine className="h-4 w-4 text-slate-500" />
                不拍照，直接手动录入小票明细
              </button>
            </div>
          )}

          {step === 'analyzing' && (
            <div className="flex flex-col items-center py-10 text-center">
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="正在识别的小票"
                  className="mb-5 h-44 w-auto rounded-2xl border border-slate-200 object-contain shadow-soft"
                />
              )}
              <Loader2 className="mb-3 h-8 w-8 animate-spin text-emerald-600" />
              <p className="text-sm font-semibold text-slate-900">
                Gemini 正在解析小票商品与分类...
              </p>
              <p className="mt-1 text-xs text-slate-500">
                自动提取店名、日期、总价并翻译商品缩写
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
                    {showPreviewImg ? '收起小票原图' : '查看小票原图核对'}
                  </button>
                  {showPreviewImg && (
                    <img
                      src={previewUrl}
                      alt="小票原图"
                      className="mt-2 max-h-60 w-full rounded-2xl border border-slate-200 bg-slate-50 object-contain"
                    />
                  )}
                </div>
              )}

              {/* 基本信息 */}
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="col-span-2">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    商店 / 超市名称
                  </label>
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    小票日期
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
                      小票总金额
                    </label>
                    <button
                      type="button"
                      onClick={syncTotalFromItems}
                      className="text-[10px] font-medium text-emerald-600 hover:underline"
                    >
                      按明细合计({itemsSum.toFixed(2)})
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

              {/* 情况二：双向自动对账匹配结果 */}
              {txMatches.length === 1 && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <div>
                        <p className="text-xs font-bold text-emerald-900">
                          命中 1 笔待匹配银行流水（保存后自动对账 ✓）
                        </p>
                        <p className="mt-0.5 text-xs text-emerald-800">
                          {txMatches[0].transaction.merchant} ·{' '}
                          {txMatches[0].transaction.post_date} ·{' '}
                          {formatMoney(txMatches[0].transaction.amount)}（
                          {memberMap.get(txMatches[0].transaction.user_id) ||
                            '成员'}
                          ）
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
                      关联
                    </label>
                  </div>
                </div>
              )}

              {txMatches.length > 1 && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-amber-900">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    发现 {txMatches.length} 笔同金额疑似银行流水，请勾选关联：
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
                              入账 {transaction.post_date} · 付款人：
                              {memberMap.get(transaction.user_id) || '成员'} ·
                              相差 {dayDiff} 天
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
                      暂不关联（存为「待银行对账」）
                    </label>
                  </div>
                </div>
              )}

              {txMatches.length === 0 && (
                <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                  <Clock className="h-4 w-4 shrink-0 text-amber-500" />
                  <span>
                    暂未找到匹配的银行流水，保存后将标记为「待对账」，导入账单时自动核销。
                  </span>
                </div>
              )}

              {/* 商品明细列表 */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-700">
                    商品明细（共 {items.length} 项）
                  </h3>
                  <button
                    type="button"
                    onClick={addEmptyItem}
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    添加商品
                  </button>
                </div>

                <div className="space-y-2.5">
                  {items.map((item) => {
                    const meta =
                      SUB_CATEGORY_META[item.sub_category] ||
                      SUB_CATEGORY_META.其他
                    return (
                      <div
                        key={item.tempId}
                        className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
                      >
                        <div className="mb-2 flex items-start justify-between gap-2">
                          <div className="flex-1">
                            <input
                              type="text"
                              value={item.clean_name}
                              onChange={(e) =>
                                updateItem(item.tempId, {
                                  clean_name: e.target.value,
                                })
                              }
                              placeholder="中文商品名称"
                              className="w-full rounded-lg border border-transparent bg-slate-50 px-2.5 py-1.5 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
                            />
                            {item.item_name &&
                              item.item_name !== item.clean_name && (
                                <p className="mt-0.5 px-2.5 text-[11px] text-slate-400">
                                  小票原文：{item.item_name}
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
                          <select
                            value={item.sub_category}
                            onChange={(e) =>
                              updateItem(item.tempId, {
                                sub_category: e.target.value,
                              })
                            }
                            className={`rounded-xl border px-2.5 py-1.5 text-xs font-medium focus:outline-none ${meta.bgClass}`}
                          >
                            {SUB_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>

                          <div className="ml-auto flex items-center gap-1">
                            <span className="text-xs text-slate-400">金额</span>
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

        {/* 底部操作栏 */}
        {step === 'confirm' && (
          <div className="flex items-center gap-3 border-t border-slate-100 bg-white px-5 py-3.5 safe-bottom">
            <button
              type="button"
              onClick={() => setStep('upload')}
              className="rounded-2xl border border-slate-200 px-4 py-3 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              重拍/返回
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleConfirmSave}
              className="flex-1 rounded-2xl bg-emerald-600 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving
                ? '正在保存...'
                : selectedTxId
                ? '确认保存并完成对账 ✓'
                : '确认保存小票'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
