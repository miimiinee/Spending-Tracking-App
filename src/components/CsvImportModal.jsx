import React, { useMemo, useRef, useState } from 'react'
import {
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Key,
  Loader2,
  Upload,
  X,
} from 'lucide-react'
import { useLedger } from '../context/LedgerContext'
import { formatMoney } from '../lib/constants'
import { translateCategoryName } from '../lib/i18n'
import {
  buildSampleCsvContent,
  detectCsvColumns,
  normalizeCsvRows,
  parseCSVMatrix,
  parseExcelBufferToMatrix,
} from '../lib/csvParser'
import {
  analyzePdfStatementWithGemini,
  fileToBase64,
  getStoredGeminiKey,
  setStoredGeminiKey,
} from '../lib/gemini'
import { findReceiptMatchesForTransaction } from '../lib/reconciliation'

export function CsvImportModal({ isOpen, onClose }) {
  const {
    receipts,
    members,
    activeExpenseCategories,
    activeIncomeCategories,
    importBankTransactions,
    lang,
    t,
  } = useLedger()
  const fileInputRef = useRef(null)

  const [sourceKind, setSourceKind] = useState('') // '' | 'csv' | 'excel' | 'pdf'
  const [fileName, setFileName] = useState('')
  const [rawMatrix, setRawMatrix] = useState([])
  const [excelBuffer, setExcelBuffer] = useState(null)
  const [sheetNames, setSheetNames] = useState([])
  const [activeSheet, setActiveSheet] = useState('')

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

  const [pdfRows, setPdfRows] = useState([])
  const [pdfParsing, setPdfParsing] = useState(false)
  const [geminiKey, setGeminiKey] = useState(getStoredGeminiKey())
  const [showQuickKey, setShowQuickKey] = useState(false)

  // 按 rowIndex 存储用户的手动调整：{ selected, tx_type, category, matchedReceiptIdOverride }
  const [rowOverrides, setRowOverrides] = useState({})
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')

  const memberNames = useMemo(
    () => members.map((m) => m.display_name).filter(Boolean),
    [members]
  )

  const headers = useMemo(() => {
    if (rawMatrix.length === 0) return []
    if (hasHeader) return rawMatrix[0]
    return rawMatrix[0].map((_, idx) =>
      lang === 'en' ? `Col ${idx + 1}` : `列 ${idx + 1}`
    )
  }, [rawMatrix, hasHeader, lang])

  const dataRows = useMemo(() => {
    if (rawMatrix.length === 0) return []
    return hasHeader ? rawMatrix.slice(1) : rawMatrix
  }, [rawMatrix, hasHeader])

  const baseParsedRows = useMemo(() => {
    if (sourceKind === 'pdf') return pdfRows
    if (dataRows.length === 0) return []
    return normalizeCsvRows(dataRows, mapping, {
      negativeIsExpense,
      includeCredits: true,
      memberNames,
      defaultExpenseCategory: activeExpenseCategories[0] || '其他',
      defaultIncomeCategory: activeIncomeCategories[0] || '其他收入',
    })
  }, [
    sourceKind,
    pdfRows,
    dataRows,
    mapping,
    negativeIsExpense,
    memberNames,
    activeExpenseCategories,
    activeIncomeCategories,
  ])

  const previewRows = useMemo(() => {
    const claimedIds = new Set()

    for (const row of baseParsedRows) {
      const ov = rowOverrides[row.rowIndex]
      const txType = ov?.tx_type ?? row.tx_type ?? 'expense'
      const selected = ov?.selected ?? row.selected
      if (selected && txType === 'expense' && ov?.matchedReceiptIdOverride) {
        claimedIds.add(ov.matchedReceiptIdOverride)
      }
    }

    return baseParsedRows.map((row) => {
      const ov = rowOverrides[row.rowIndex] || {}
      const selected = ov.selected ?? row.selected
      const tx_type = ov.tx_type ?? row.tx_type ?? 'expense'
      const is_internal_transfer = tx_type === 'transfer'
      const category =
        ov.category ??
        (tx_type === 'transfer'
          ? '内部转账'
          : row.category ||
            (tx_type === 'income'
              ? activeIncomeCategories[0] || '其他收入'
              : activeExpenseCategories[0] || '其他'))

      if (tx_type !== 'expense') {
        return {
          ...row,
          selected,
          tx_type,
          category,
          is_internal_transfer,
          candidates: [],
          matchedReceiptId: '',
        }
      }

      const explicitId = ov.matchedReceiptIdOverride
      const excludeForThisRow = new Set(claimedIds)
      if (explicitId) excludeForThisRow.delete(explicitId)

      const candidates = findReceiptMatchesForTransaction(
        {
          post_date: row.post_date,
          amount: row.amount,
          tx_type: 'expense',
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
        tx_type: 'expense',
        category,
        is_internal_transfer: false,
        candidates,
        matchedReceiptId,
      }
    })
  }, [
    baseParsedRows,
    rowOverrides,
    receipts,
    activeExpenseCategories,
    activeIncomeCategories,
  ])

  if (!isOpen) return null

  const resetAll = () => {
    setSourceKind('')
    setFileName('')
    setRawMatrix([])
    setExcelBuffer(null)
    setSheetNames([])
    setActiveSheet('')
    setPdfRows([])
    setRowOverrides({})
    setError('')
  }

  const loadMatrix = (matrix, kind, name) => {
    if (!matrix || matrix.length < 2) {
      setError(t('importEmptyTableError'))
      return
    }
    const detected = detectCsvColumns(matrix[0])
    setSourceKind(kind)
    setFileName(name)
    setRawMatrix(matrix)
    setPdfRows([])
    setHasHeader(true)
    setMapping(detected)
    setRowOverrides({})
  }

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setError('')
    const lowerName = file.name.toLowerCase()

    if (lowerName.endsWith('.csv') || file.type === 'text/csv') {
      const reader = new FileReader()
      reader.onload = () =>
        loadMatrix(
          parseCSVMatrix(String(reader.result || '')),
          'csv',
          file.name
        )
      reader.onerror = () => setError(t('importReadCsvError'))
      reader.readAsText(file, 'utf-8')
      return
    }

    if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
      try {
        const buffer = await file.arrayBuffer()
        const parsed = parseExcelBufferToMatrix(buffer)
        setExcelBuffer(buffer)
        setSheetNames(parsed.sheetNames)
        setActiveSheet(parsed.activeSheet)
        loadMatrix(parsed.matrix, 'excel', file.name)
      } catch (err) {
        setError(err.message || t('importParseExcelError'))
      }
      return
    }

    if (lowerName.endsWith('.pdf') || file.type === 'application/pdf') {
      const key = getStoredGeminiKey()
      if (!key) {
        setShowQuickKey(true)
        setError(t('importNeedGeminiKeyError'))
        return
      }
      try {
        setPdfParsing(true)
        setSourceKind('pdf')
        setFileName(file.name)
        setRawMatrix([])
        setRowOverrides({})
        const { base64 } = await fileToBase64(file)
        const extracted = await analyzePdfStatementWithGemini({
          base64,
          mimeType: 'application/pdf',
          memberNames,
          expenseCategories: activeExpenseCategories,
          incomeCategories: activeIncomeCategories,
        })
        if (extracted.length === 0) {
          setError(t('importPdfEmptyError'))
          setSourceKind('')
        } else {
          setPdfRows(extracted)
        }
      } catch (err) {
        setSourceKind('')
        setError(err.message || t('importPdfFailedError'))
      } finally {
        setPdfParsing(false)
      }
      return
    }

    setError(t('importUnsupportedFormatError'))
  }

  const handleSheetChange = (sheetName) => {
    if (!excelBuffer) return
    try {
      const parsed = parseExcelBufferToMatrix(excelBuffer, sheetName)
      setActiveSheet(parsed.activeSheet)
      loadMatrix(parsed.matrix, 'excel', fileName)
    } catch (err) {
      setError(err.message || t('importSwitchSheetError'))
    }
  }

  const handleLoadSample = () => {
    const partner = memberNames[1] || memberNames[0] || 'Partner'
    loadMatrix(
      parseCSVMatrix(buildSampleCsvContent(partner)),
      'csv',
      'Sample Bank Statement.csv'
    )
  }

  const handleSaveQuickKey = () => {
    if (!geminiKey.trim()) return
    setStoredGeminiKey(geminiKey)
    setShowQuickKey(false)
    setError('')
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
      if (r.tx_type === 'transfer') {
        acc.transferCount += 1
      } else if (r.tx_type === 'income') {
        acc.incomeCount += 1
        acc.incomeTotal += r.amount
      } else {
        acc.spendTotal += r.amount
        if (r.matchedReceiptId) acc.autoMatched += 1
      }
      return acc
    },
    {
      selectedCount: 0,
      transferCount: 0,
      incomeCount: 0,
      incomeTotal: 0,
      autoMatched: 0,
      spendTotal: 0,
    }
  )

  const handleConfirmImport = async () => {
    setError('')
    setImporting(true)
    try {
      await importBankTransactions(previewRows)
      resetAll()
      onClose()
    } catch (err) {
      setError(err.message || t('importFailedError'))
    } finally {
      setImporting(false)
    }
  }

  const hasPreview = sourceKind !== '' && !pdfParsing

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* 头部 */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {t('importModalTitle')}
              </h2>
              <p className="text-[11px] text-slate-500">
                {t('importModalSubtitle')}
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

          {showQuickKey && (
            <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-amber-900">
                <Key className="h-3.5 w-3.5" />
                {t('quickGeminiKeyPrompt')}
              </div>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder="AIza..."
                  className="flex-1 rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveQuickKey}
                  className="rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white"
                >
                  {t('saveBtn')}
                </button>
              </div>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx,.xls,.pdf,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            onChange={handleFileChange}
            className="hidden"
          />

          {pdfParsing && (
            <div className="flex flex-col items-center py-14 text-center">
              <Loader2 className="mb-3 h-8 w-8 animate-spin text-blue-600" />
              <p className="text-sm font-bold text-slate-900">
                {t('pdfParsingTitle')}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {t('pdfParsingSub')}
              </p>
            </div>
          )}

          {!hasPreview && !pdfParsing && (
            <div className="space-y-4 py-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-2.5 rounded-3xl border-2 border-dashed border-blue-300 bg-blue-50/50 px-6 py-10 text-blue-900 transition hover:bg-blue-50"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm">
                  <Upload className="h-6 w-6" />
                </div>
                <span className="text-sm font-bold">
                  {t('uploadStatementBtn')}
                </span>
                <span className="text-xs text-blue-700/80">
                  {t('uploadStatementHint')}
                </span>
              </button>

              <div className="grid grid-cols-3 gap-2 text-center text-[11px] text-slate-600">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-2.5">
                  <div className="font-bold text-slate-800">CSV</div>
                  <div>{t('formatCsvDesc')}</div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-2.5">
                  <div className="font-bold text-slate-800">Excel</div>
                  <div>{t('formatExcelDesc')}</div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-2.5">
                  <div className="font-bold text-slate-800">PDF</div>
                  <div>{t('formatPdfDesc')}</div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLoadSample}
                className="w-full rounded-2xl border border-slate-200 bg-white py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t('loadSampleStatementBtn')}
              </button>
            </div>
          )}

          {hasPreview && (
            <div className="space-y-4">
              {/* 文件信息与表头/列映射（CSV / Excel） */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                    <FileText className="h-4 w-4 text-blue-600" />
                    <span className="max-w-[220px] truncate">{fileName}</span>
                    <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] uppercase text-blue-700">
                      {sourceKind}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-slate-600">
                    {sourceKind !== 'pdf' && (
                      <>
                        <label className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={hasHeader}
                            onChange={(e) => setHasHeader(e.target.checked)}
                          />
                          {t('firstRowHeaderLabel')}
                        </label>
                        <label className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={negativeIsExpense}
                            onChange={(e) =>
                              setNegativeIsExpense(e.target.checked)
                            }
                          />
                          {t('negativeIsExpenseLabel')}
                        </label>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="font-semibold text-blue-600 underline"
                    >
                      {t('changeFileBtn')}
                    </button>
                  </div>
                </div>

                {sourceKind === 'excel' && sheetNames.length > 1 && (
                  <div className="mt-2.5 flex items-center gap-2">
                    <span className="text-[11px] text-slate-500">
                      {t('sheetLabel')}
                    </span>
                    <select
                      value={activeSheet}
                      onChange={(e) => handleSheetChange(e.target.value)}
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold"
                    >
                      {sheetNames.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {sourceKind !== 'pdf' && headers.length > 0 && (
                  <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <div>
                      <label className="mb-0.5 block text-[10px] text-slate-500">
                        {t('colDate')}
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
                            {h ||
                              (lang === 'en' ? `Col ${i + 1}` : `列 ${i + 1}`)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] text-slate-500">
                        {t('colMerchant')}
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
                            {h ||
                              (lang === 'en' ? `Col ${i + 1}` : `列 ${i + 1}`)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] text-slate-500">
                        {t('colAmount')}
                      </label>
                      <select
                        value={mapping.amountCol}
                        onChange={(e) =>
                          setMapping((m) => ({
                            ...m,
                            amountCol: Number(e.target.value),
                            debitCol: -1,
                            creditCol: -1,
                          }))
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs"
                      >
                        <option value={-1}>{t('noSingleAmountCol')}</option>
                        {headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h ||
                              (lang === 'en' ? `Col ${i + 1}` : `列 ${i + 1}`)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] text-slate-500">
                        {t('colDebit')}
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
                        <option value={-1}>{t('noneOption')}</option>
                        {headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h ||
                              (lang === 'en' ? `Col ${i + 1}` : `列 ${i + 1}`)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] text-slate-500">
                        {t('colCredit')}
                      </label>
                      <select
                        value={mapping.creditCol}
                        onChange={(e) =>
                          setMapping((m) => ({
                            ...m,
                            creditCol: Number(e.target.value),
                          }))
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs"
                      >
                        <option value={-1}>{t('noneOption')}</option>
                        {headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h ||
                              (lang === 'en' ? `Col ${i + 1}` : `列 ${i + 1}`)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>

              {/* 导入摘要 */}
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="rounded-2xl border border-slate-200 bg-white p-2">
                  <div className="text-[10px] text-slate-500">
                    {t('summarySelected')}
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    {summary.selectedCount} {t('txUnit')}
                  </div>
                </div>
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-2">
                  <div className="text-[10px] text-emerald-700">
                    {t('summaryAutoMatched')}
                  </div>
                  <div className="text-sm font-bold text-emerald-700">
                    {summary.autoMatched} {t('txUnit')}
                  </div>
                </div>
                <div className="rounded-2xl border border-sky-200 bg-sky-50 p-2">
                  <div className="text-[10px] text-sky-700">
                    {t('summaryIncome')}
                  </div>
                  <div className="text-sm font-bold text-sky-700">
                    {summary.incomeCount} {t('txUnit')}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-100 p-2">
                  <div className="text-[10px] text-slate-600">
                    {t('statusTransfer')}
                  </div>
                  <div className="text-sm font-bold text-slate-700">
                    {summary.transferCount} {t('txUnit')}
                  </div>
                </div>
              </div>

              {/* 预览行 */}
              {previewRows.length === 0 ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center text-xs text-amber-800">
                  {t('importNoValidRows')}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {previewRows.map((row) => {
                    const matchedObj = row.candidates.find(
                      (c) => c.receipt.id === row.matchedReceiptId
                    )
                    const catChoices =
                      row.tx_type === 'income'
                        ? activeIncomeCategories
                        : activeExpenseCategories

                    return (
                      <div
                        key={row.rowIndex}
                        className={`rounded-2xl border p-3 transition ${
                          !row.selected
                            ? 'border-slate-200 bg-slate-50 opacity-60'
                            : row.tx_type === 'transfer'
                            ? 'border-slate-200 bg-slate-100/80'
                            : row.tx_type === 'income'
                            ? 'border-sky-200 bg-sky-50/40'
                            : row.matchedReceiptId
                            ? 'border-emerald-200 bg-emerald-50/40'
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
                              {/* Bank statement description stays in original English */}
                              <div className="truncate text-sm font-semibold text-slate-900">
                                {row.merchant}
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                {t('dateLabel')} {row.post_date}
                              </div>
                            </div>
                          </label>

                          <div className="text-right">
                            <div
                              className={`text-sm font-bold ${
                                row.tx_type === 'transfer'
                                  ? 'text-slate-400 line-through'
                                  : row.tx_type === 'income'
                                  ? 'text-sky-700'
                                  : 'text-slate-900'
                              }`}
                            >
                              {row.tx_type === 'income' ? '+' : ''}
                              {formatMoney(row.amount)}
                            </div>
                          </div>
                        </div>

                        {/* 类型切换与分类选择 */}
                        {row.selected && (
                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2">
                            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px]">
                              {[
                                { id: 'expense', label: t('typeExpense') },
                                { id: 'income', label: t('typeIncome') },
                                { id: 'transfer', label: t('statusTransfer') },
                              ].map((tOpt) => (
                                <button
                                  key={tOpt.id}
                                  type="button"
                                  onClick={() =>
                                    updateRowOverride(row.rowIndex, {
                                      tx_type: tOpt.id,
                                      category:
                                        tOpt.id === 'transfer'
                                          ? '内部转账'
                                          : tOpt.id === 'income'
                                          ? activeIncomeCategories[0] ||
                                            '其他收入'
                                          : activeExpenseCategories[0] ||
                                            '其他',
                                      matchedReceiptIdOverride:
                                        tOpt.id !== 'expense' ? '' : undefined,
                                    })
                                  }
                                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                                    row.tx_type === tOpt.id
                                      ? 'bg-white text-slate-900 shadow-sm'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  {tOpt.label}
                                </button>
                              ))}
                            </div>

                            {row.tx_type !== 'transfer' && (
                              <select
                                value={row.category}
                                onChange={(e) =>
                                  updateRowOverride(row.rowIndex, {
                                    category: e.target.value,
                                  })
                                }
                                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                              >
                                {!catChoices.includes(row.category) &&
                                  row.category && (
                                    <option value={row.category}>
                                      {translateCategoryName(row.category, lang)}
                                    </option>
                                  )}
                                {catChoices.map((c) => (
                                  <option key={c} value={c}>
                                    {translateCategoryName(c, lang)}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        )}

                        {/* 支出行自动对账结果 */}
                        {row.selected && row.tx_type === 'expense' && (
                          <div className="mt-2 text-xs">
                            {row.candidates.length === 0 && (
                              <span className="text-[11px] text-slate-500">
                                {t('noReceiptMatchHint')}
                              </span>
                            )}

                            {row.candidates.length === 1 && (
                              <div className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                  {matchedObj
                                    ? `${t('autoMatchedReceiptPrefix')}: ${matchedObj.receipt.store_name} (${matchedObj.receipt.receipt_date} · ±${matchedObj.dayDiff}d)`
                                    : t('unlinkedOption')}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateRowOverride(row.rowIndex, {
                                      matchedReceiptIdOverride:
                                        row.matchedReceiptId ? '' : undefined,
                                    })
                                  }
                                  className="text-[11px] text-slate-500 underline"
                                >
                                  {row.matchedReceiptId
                                    ? t('btnUnlink')
                                    : t('reMatchBtn')}
                                </button>
                              </div>
                            )}

                            {row.candidates.length > 1 && (
                              <div className="space-y-1">
                                <div className="text-[11px] font-semibold text-amber-800">
                                  {t('multipleReceiptCandidates')}
                                </div>
                                <select
                                  value={row.matchedReceiptId}
                                  onChange={(e) =>
                                    updateRowOverride(row.rowIndex, {
                                      matchedReceiptIdOverride: e.target.value,
                                    })
                                  }
                                  className="w-full rounded-xl border border-amber-300 bg-white px-2.5 py-1.5 text-xs"
                                >
                                  <option value="">{t('unlinkedOption')}</option>
                                  {row.candidates.map((c) => (
                                    <option key={c.receipt.id} value={c.receipt.id}>
                                      {c.receipt.store_name} —{' '}
                                      {formatMoney(c.receipt.total_amount)} (
                                      {c.receipt.receipt_date})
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

        {/* 底部按钮 */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3.5">
          <button
            type="button"
            onClick={() => {
              resetAll()
              onClose()
            }}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            {t('cancel')}
          </button>

          {hasPreview && (
            <button
              type="button"
              disabled={importing || summary.selectedCount === 0}
              onClick={handleConfirmImport}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
            >
              {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {importing
                ? t('importingBtn')
                : `${t('confirmImportPrefix')} (${summary.selectedCount} ${t('txUnit')})`}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}