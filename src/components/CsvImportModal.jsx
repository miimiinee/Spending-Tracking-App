import React, { useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react'
import { useLedger } from '../context/LedgerContext'
import { formatMoney } from '../lib/constants'
import {
  buildSampleCsvContent,
  detectCsvColumns,
  normalizeCsvRows,
  parseCSVMatrix,
} from '../lib/csvParser'
import { findReceiptMatchesForTransaction } from '../lib/reconciliation'

export function CsvImportModal({ isOpen, onClose }) {
  const { receipts, members, importBankTransactions } = useLedger()
  const fileInputRef = useRef(null)

  const [rawMatrix, setRawMatrix] = useState([])
  const [hasHeader, setHasHeader] = useState(true)
  const [negativeIsExpense, setNegativeIsExpense] = useState(true)
  const [mapping, setMapping] = useState({
    dateCol: 0,
    merchantCol: 1,
    amountCol: 2,
    debitCol: -1,
    creditCol: -1,
    categoryCol: -1,
  })
  // 按 rowIndex 存储用户的手动调整：{ selected, is_internal_transfer, matchedReceiptIdOverride }
  const [rowOverrides, setRowOverrides] = useState({})
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')

  const memberNames = useMemo(
    () => members.map((m) => m.display_name).filter(Boolean),
    [members]
  )
  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m.display_name])),
    [members]
  )

  const headers = useMemo(() => {
    if (rawMatrix.length === 0) return []
    if (hasHeader) return rawMatrix[0]
    return rawMatrix[0].map((_, idx) => `列 ${idx + 1}`)
  }, [rawMatrix, hasHeader])

  const dataRows = useMemo(() => {
    if (rawMatrix.length === 0) return []
    return hasHeader ? rawMatrix.slice(1) : rawMatrix
  }, [rawMatrix, hasHeader])

  const baseParsedRows = useMemo(() => {
    if (dataRows.length === 0) return []
    return normalizeCsvRows(dataRows, mapping, {
      negativeIsExpense,
      includeCredits: false,
      memberNames,
    })
  }, [dataRows, mapping, negativeIsExpense, memberNames])

  // 计算每行的最终状态及“情况一”小票匹配结果（防止多条同金额银行流水重复占用同一张小票）
  const previewRows = useMemo(() => {
    const claimedIds = new Set()

    // 先收集用户显式指定的绑定
    for (const row of baseParsedRows) {
      const ov = rowOverrides[row.rowIndex]
      const isTransfer = ov?.is_internal_transfer ?? row.is_internal_transfer
      const selected = ov?.selected ?? row.selected
      if (selected && !isTransfer && ov?.matchedReceiptIdOverride) {
        claimedIds.add(ov.matchedReceiptIdOverride)
      }
    }

    return baseParsedRows.map((row) => {
      const ov = rowOverrides[row.rowIndex] || {}
      const selected = ov.selected ?? row.selected
      const is_internal_transfer =
        ov.is_internal_transfer ?? row.is_internal_transfer

      if (is_internal_transfer) {
        return {
          ...row,
          selected,
          is_internal_transfer: true,
          candidates: [],
          matchedReceiptId: '',
        }
      }

      const explicitId = ov.matchedReceiptIdOverride
      // 搜索候选小票时，排除已被其他行占用的小票（当前行已选的除外）
      const excludeForThisRow = new Set(claimedIds)
      if (explicitId) excludeForThisRow.delete(explicitId)

      const candidates = findReceiptMatchesForTransaction(
        {
          post_date: row.post_date,
          amount: row.amount,
          is_internal_transfer: false,
        },
        receipts,
        excludeForThisRow
      )

      let matchedReceiptId = ''
      if (explicitId !== undefined) {
        matchedReceiptId = explicitId
      } else if (selected && candidates.length === 1) {
        matchedReceiptId = candidates[0].receipt.id
        claimedIds.add(matchedReceiptId)
      }

      return {
        ...row,
        selected,
        is_internal_transfer: false,
        candidates,
        matchedReceiptId,
      }
    })
  }, [baseParsedRows, rowOverrides, receipts])

  if (!isOpen) return null

  const loadCsvText = (text) => {
    setError('')
    const matrix = parseCSVMatrix(text)
    if (matrix.length < 2) {
      setError('CSV 内容为空或不足两行，请检查文件格式')
      return
    }
    const detected = detectCsvColumns(matrix[0])
    setRawMatrix(matrix)
    setHasHeader(true)
    setMapping(detected)
    setRowOverrides({})
  }

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => loadCsvText(String(reader.result || ''))
    reader.onerror = () => setError('读取 CSV 文件失败')
    reader.readAsText(file, 'utf-8')
  }

  const handleLoadSample = () => {
    const partner = memberNames[1] || memberNames[0] || '另一半'
    loadCsvText(buildSampleCsvContent(partner))
  }

  const updateRowOverride = (rowIndex, patch) => {
    setRowOverrides((prev) => ({
      ...prev,
      [rowIndex]: { ...(prev[rowIndex] || {}), ...patch },
    }))
  }

  const summary = previewRows.reduce(
    (acc, r) => {
      if (!r.selected) return acc
      acc.selectedCount += 1
      if (r.is_internal_transfer) {
        acc.transferCount += 1
      } else {
        acc.spendTotal += r.amount
        if (r.matchedReceiptId) acc.autoMatched += 1
      }
      return acc
    },
    { selectedCount: 0, transferCount: 0, autoMatched: 0, spendTotal: 0 }
  )

  const handleConfirmImport = async () => {
    setError('')
    setImporting(true)
    try {
      await importBankTransactions(previewRows)
      setRawMatrix([])
      setRowOverrides({})
      onClose()
    } catch (err) {
      setError(err.message || '导入银行流水失败')
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* 顶部 */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                导入银行流水 (CSV) 与自动对账
              </h2>
              <p className="text-[11px] text-slate-500">
                自动匹配 -1~+5 天内同金额未对账小票，支持一键标记内部转账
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

        {/* 内容区 */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {error && (
            <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {error}
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="hidden"
          />

          {rawMatrix.length === 0 ? (
            <div className="space-y-4 py-4">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-2.5 rounded-3xl border-2 border-dashed border-blue-300 bg-blue-50/50 px-6 py-10 text-blue-900 transition hover:bg-blue-50"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm">
                  <Upload className="h-6 w-6" />
                </div>
                <span className="text-sm font-bold">选择银行对账单 CSV 文件</span>
                <span className="text-xs text-blue-700/80">
                  支持招商/工行/Chase/ANZ/Amex 等标准 CSV 格式
                </span>
              </button>

              <button
                type="button"
                onClick={handleLoadSample}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                载入示例银行流水（体验防重对账与内部转账）
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* 列映射设置 */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700">
                    字段列映射
                  </span>
                  <div className="flex items-center gap-3 text-[11px] text-slate-600">
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={hasHeader}
                        onChange={(e) => setHasHeader(e.target.checked)}
                      />
                      首行为表头
                    </label>
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={negativeIsExpense}
                        onChange={(e) => setNegativeIsExpense(e.target.checked)}
                      />
                      负数为支出
                    </label>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="font-semibold text-blue-600 underline"
                    >
                      重选文件
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div>
                    <label className="mb-0.5 block text-[10px] text-slate-500">
                      入账日期列
                    </label>
                    <select
                      value={mapping.dateCol}
                      onChange={(e) =>
                        setMapping((m) => ({
                          ...m,
                          dateCol: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs"
                    >
                      {headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h || `列 ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] text-slate-500">
                      商户/摘要列
                    </label>
                    <select
                      value={mapping.merchantCol}
                      onChange={(e) =>
                        setMapping((m) => ({
                          ...m,
                          merchantCol: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs"
                    >
                      {headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h || `列 ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] text-slate-500">
                      金额列（单列）
                    </label>
                    <select
                      value={mapping.amountCol}
                      onChange={(e) =>
                        setMapping((m) => ({
                          ...m,
                          amountCol: Number(e.target.value),
                          debitCol: -1,
                        }))
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs"
                    >
                      <option value={-1}>不使用单列</option>
                      {headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h || `列 ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] text-slate-500">
                      支出列（可选）
                    </label>
                    <select
                      value={mapping.debitCol}
                      onChange={(e) =>
                        setMapping((m) => ({
                          ...m,
                          debitCol: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs"
                    >
                      <option value={-1}>无独立支出列</option>
                      {headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h || `列 ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* 统计摘要 */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-2xl border border-slate-200 bg-white p-2.5">
                  <div className="text-[11px] text-slate-500">拟导入流水</div>
                  <div className="text-base font-bold text-slate-900">
                    {summary.selectedCount} 笔
                  </div>
                </div>
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-2.5">
                  <div className="text-[11px] text-emerald-700">自动匹配小票</div>
                  <div className="text-base font-bold text-emerald-700">
                    {summary.autoMatched} 笔 ✓
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-100 p-2.5">
                  <div className="text-[11px] text-slate-600">内部转账排除</div>
                  <div className="text-base font-bold text-slate-700">
                    {summary.transferCount} 笔
                  </div>
                </div>
              </div>

              {/* 预览行与手动勾选/内部转账切换 */}
              {previewRows.length === 0 ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center text-xs text-amber-800">
                  未解析出有效支出记录，请检查上方「列映射」或「负数为支出」选项。
                </div>
              ) : (
                <div className="space-y-2.5">
                  {previewRows.map((row) => {
                    const matchedObj = row.candidates.find(
                      (c) => c.receipt.id === row.matchedReceiptId
                    )

                    return (
                      <div
                        key={row.rowIndex}
                        className={`rounded-2xl border p-3 transition ${
                          !row.selected
                            ? 'border-slate-200 bg-slate-50 opacity-60'
                            : row.is_internal_transfer
                            ? 'border-slate-200 bg-slate-100/80'
                            : row.matchedReceiptId
                            ? 'border-emerald-200 bg-emerald-50/40'
                            : row.candidates.length > 1
                            ? 'border-amber-200 bg-amber-50/50'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <label className="flex flex-1 cursor-pointer items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={row.selected}
                              onChange={(e) =>
                                updateRowOverride(row.rowIndex, {
                                  selected: e.target.checked,
                                })
                              }
                              className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-600"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-semibold text-slate-900">
                                {row.merchant}
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                入账日期：{row.post_date}
                              </div>
                            </div>
                          </label>

                          <div className="text-right">
                            <div
                              className={`text-sm font-bold ${
                                row.is_internal_transfer
                                  ? 'text-slate-400 line-through'
                                  : 'text-slate-900'
                              }`}
                            >
                              {formatMoney(row.amount)}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                updateRowOverride(row.rowIndex, {
                                  is_internal_transfer:
                                    !row.is_internal_transfer,
                                  matchedReceiptIdOverride: !row.is_internal_transfer
                                    ? ''
                                    : undefined,
                                })
                              }
                              className={`mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                                row.is_internal_transfer
                                  ? 'border-slate-400 bg-slate-700 text-white'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              <ArrowLeftRight className="h-2.5 w-2.5" />
                              {row.is_internal_transfer
                                ? '内部转账 ✓'
                                : '标为内部转账'}
                            </button>
                          </div>
                        </div>

                        {/* 对账状态 / 多笔疑似手动勾选 */}
                        {row.selected && !row.is_internal_transfer && (
                          <div className="mt-2.5 border-t border-slate-200/70 pt-2 text-xs">
                            {row.candidates.length === 0 && (
                              <span className="text-[11px] text-slate-500">
                                未匹配到待对账小票（导入后记为「缺小票」）
                              </span>
                            )}

                            {row.candidates.length === 1 && (
                              <div className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                  {matchedObj
                                    ? `自动绑定小票：${matchedObj.receipt.store_name} (${matchedObj.receipt.receipt_date} · 差${matchedObj.dayDiff}天)`
                                    : '已取消绑定'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateRowOverride(row.rowIndex, {
                                      matchedReceiptIdOverride:
                                        row.matchedReceiptId
                                          ? ''
                                          : row.candidates[0].receipt.id,
                                    })
                                  }
                                  className="text-[11px] font-medium text-slate-500 underline"
                                >
                                  {row.matchedReceiptId ? '解除' : '绑定'}
                                </button>
                              </div>
                            )}

                            {row.candidates.length > 1 && (
                              <div className="space-y-1.5">
                                <div className="flex items-center gap-1 text-[11px] font-bold text-amber-800">
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  发现 {row.candidates.length} 张同金额小票，请手动选择关联：
                                </div>
                                <select
                                  value={row.matchedReceiptId}
                                  onChange={(e) =>
                                    updateRowOverride(row.rowIndex, {
                                      matchedReceiptIdOverride: e.target.value,
                                    })
                                  }
                                  className="w-full rounded-xl border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                                >
                                  <option value="">暂不关联（留待手工处理）</option>
                                  {row.candidates.map(({ receipt, dayDiff }) => (
                                    <option key={receipt.id} value={receipt.id}>
                                      {receipt.store_name} · 小票日{' '}
                                      {receipt.receipt_date}（差 {dayDiff} 天 ·{' '}
                                      {memberMap.get(receipt.user_id) || '成员'}
                                      ）
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 底部 */}
        {rawMatrix.length > 0 && (
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-white px-5 py-3.5 safe-bottom">
            <div className="text-xs text-slate-500">
              净增消费：
              <span className="font-bold text-slate-900">
                {formatMoney(summary.spendTotal)}
              </span>
            </div>
            <button
              type="button"
              disabled={importing || summary.selectedCount === 0}
              onClick={handleConfirmImport}
              className="rounded-2xl bg-blue-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
            >
              {importing
                ? '正在导入对账...'
                : `确认导入 ${summary.selectedCount} 笔`}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
