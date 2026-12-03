import React, { useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Link2,
  Receipt,
  Search,
  SlidersHorizontal,
  Split,
  Trash2,
  Unlink,
  User,
} from 'lucide-react'
import { useLedger } from '../context/LedgerContext'
import {
  formatMoney,
  formatMonthLabel,
  getCategoryColor,
} from '../lib/constants'
import {
  formatMonthDisplay,
  translateCategoryName,
} from '../lib/i18n'
import { StatusBadge } from './StatusBadge'
import { ManualMatchModal } from './ManualMatchModal'
import { TransactionEditModal } from './TransactionEditModal'
import { InvoiceDetailModal } from './InvoiceDetailModal'

export function LedgerView({
  initialStatusFilter = 'all',
  initialMonthFilter = 'all',
  initialMemberFilter = 'all',
}) {
  const {
    unifiedEntries,
    members,
    categories,
    unlinkReceiptAndTransaction,
    deleteLedgerEntry,
    lang,
    t,
  } = useLedger()

  const statusTabs = useMemo(
    () => [
      { id: 'all', label: t('filterAll') },
      { id: 'reconciled', label: t('statusReconciled') },
      { id: 'pending_bank', label: t('statusPending') },
      { id: 'missing_receipt', label: t('statusMissingReceipt') },
      { id: 'income', label: t('statusIncome') },
      { id: 'transfer', label: t('statusTransfer') },
    ],
    [t]
  )

  const [statusFilter, setStatusFilter] = useState(initialStatusFilter)
  const [monthFilter, setMonthFilter] = useState(initialMonthFilter)
  const [memberFilter, setMemberFilter] = useState(initialMemberFilter)
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedMap, setExpandedMap] = useState({})

  const [matchingEntry, setMatchingEntry] = useState(null)
  const [editingTxEntry, setEditingTxEntry] = useState(null)
  const [invoiceEntry, setInvoiceEntry] = useState(null)

  const availableMonths = useMemo(() => {
    const set = new Set()
    for (const e of unifiedEntries) {
      if (e.month) set.add(e.month)
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a))
  }, [unifiedEntries])

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return unifiedEntries.filter((entry) => {
      if (statusFilter !== 'all' && entry.status !== statusFilter) return false
      if (monthFilter !== 'all' && entry.month !== monthFilter) return false
      if (memberFilter !== 'all' && entry.userId !== memberFilter) return false

      if (q) {
        const translatedCat = translateCategoryName(entry.category, lang)
        const hitTitle = entry.title.toLowerCase().includes(q)
        const hitSub = entry.subtitle.toLowerCase().includes(q)
        const hitCat =
          String(entry.category || '').toLowerCase().includes(q) ||
          String(translatedCat || '').toLowerCase().includes(q)
        const hitNotes = String(entry.notes || '').toLowerCase().includes(q)
        const hitTags = entry.tags?.some((tag) => tag.toLowerCase().includes(q))
        const hitItem = entry.items?.some(
          (it) =>
            it.clean_name?.toLowerCase().includes(q) ||
            it.item_name?.toLowerCase().includes(q) ||
            it.sub_category?.toLowerCase().includes(q) ||
            translateCategoryName(it.sub_category, lang)
              .toLowerCase()
              .includes(q)
        )
        if (
          !hitTitle &&
          !hitSub &&
          !hitCat &&
          !hitNotes &&
          !hitTags &&
          !hitItem
        ) {
          return false
        }
      }
      return true
    })
  }, [unifiedEntries, statusFilter, monthFilter, memberFilter, searchQuery, lang])

  const toggleExpand = (uid) => {
    setExpandedMap((prev) => ({ ...prev, [uid]: !prev[uid] }))
  }

  const handleDelete = async (entry) => {
    const ok = window.confirm(
      `${t('confirmDeletePrefix')}「${entry.title} (${formatMoney(entry.amount)})」?`
    )
    if (!ok) return
    await deleteLedgerEntry(entry)
  }

  return (
    <div className="space-y-3.5">
      {/* 搜索框 + 月份下拉 */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="w-full rounded-2xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 shadow-sm focus:border-emerald-500 focus:outline-none"
          />
        </div>
        <select
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm focus:border-emerald-500 focus:outline-none"
        >
          <option value="all">{t('allMonths')}</option>
          {availableMonths.map((m) => (
            <option key={m} value={m}>
              {lang === 'en' ? formatMonthDisplay(m, 'en') : formatMonthLabel(m)}
            </option>
          ))}
        </select>
      </div>

      {/* 成员筛选 */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
        <button
          type="button"
          onClick={() => setMemberFilter('all')}
          className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
            memberFilter === 'all'
              ? 'bg-slate-900 text-white'
              : 'border border-slate-200 bg-white text-slate-600'
          }`}
        >
          {t('householdAll')}
        </button>
        {members.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMemberFilter(m.id)}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
              memberFilter === m.id
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-200 bg-white text-slate-600'
            }`}
          >
            {m.display_name}
          </button>
        ))}
      </div>

      {/* 状态标签筛选 */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
        {statusTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              statusFilter === tab.id
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-white text-slate-500 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 明细列表 */}
      {filteredEntries.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white px-6 py-12 text-center shadow-soft">
          <Receipt className="mx-auto mb-2.5 h-8 w-8 text-slate-300" />
          <p className="text-sm font-semibold text-slate-600">
            {t('emptyLedgerTitle')}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {t('emptyLedgerSub')}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredEntries.map((entry) => {
            const hasReceipt = Boolean(entry.receipt)
            const isExpanded = Boolean(expandedMap[entry.uid])
            const catColor = getCategoryColor(entry.category, categories)
            const displayCategory = translateCategoryName(entry.category, lang)

            return (
              <div
                key={entry.uid}
                className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-soft transition"
              >
                <div
                  role={hasReceipt ? 'button' : undefined}
                  tabIndex={hasReceipt ? 0 : undefined}
                  onClick={() => {
                    if (hasReceipt) toggleExpand(entry.uid)
                  }}
                  onKeyDown={(e) => {
                    if (hasReceipt && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault()
                      toggleExpand(entry.uid)
                    }
                  }}
                  className={`p-4 ${
                    hasReceipt ? 'cursor-pointer hover:bg-slate-50/70' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-slate-900">
                          {entry.title}
                        </span>
                        <StatusBadge status={entry.status} />
                        {entry.category && entry.status !== 'transfer' && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: catColor }}
                            />
                            {displayCategory}
                          </span>
                        )}
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500">
                        <span>{entry.date}</span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                          <User className="h-2.5 w-2.5" />
                          {entry.kind === 'receipt'
                            ? t('uploadedBy')
                            : entry.txType === 'income'
                            ? t('belongsTo')
                            : t('paidBy')}
                          {entry.userName}
                        </span>
                        {entry.receiptUserName &&
                          entry.kind === 'transaction' &&
                          entry.receiptUserName !== entry.userName && (
                            <span className="text-emerald-700">
                              {t('receiptUploadedBy')}
                              {entry.receiptUserName}
                            </span>
                          )}
                      </div>

                      {/* 标签与备注 */}
                      {(entry.tags?.length > 0 || entry.notes) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {entry.tags?.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700"
                            >
                              #{tag}
                            </span>
                          ))}
                          {entry.notes && (
                            <span className="truncate text-[11px] text-slate-500">
                              📝 {entry.notes}
                            </span>
                          )}
                        </div>
                      )}

                      <p className="mt-1 truncate text-[11px] text-slate-400">
                        {entry.subtitle}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span
                        className={`text-base font-extrabold ${
                          entry.status === 'transfer'
                            ? 'text-slate-400 line-through'
                            : entry.status === 'income'
                            ? 'text-sky-600'
                            : 'text-slate-900'
                        }`}
                      >
                        {entry.status === 'income' ? '+' : ''}
                        {formatMoney(entry.amount)}
                      </span>
                      {hasReceipt && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-700">
                          {entry.items.length} {t('itemUnit')}
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* 展开的小票/发票商品明细 */}
                {hasReceipt && isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/80 px-4 py-3">
                    <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        {entry.receipt.store_name} · {entry.receipt.receipt_date}
                      </span>
                      <button
                        type="button"
                        onClick={() => setInvoiceEntry(entry)}
                        className="font-bold text-emerald-700 underline"
                      >
                        {t('editBreakdownLink')}
                      </button>
                    </div>

                    {entry.items.length === 0 ? (
                      <p className="py-2 text-xs text-slate-400">
                        {t('noLineItemsHint')}
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200/60 rounded-2xl border border-slate-200/80 bg-white px-3">
                        {entry.items.map((item) => {
                          const dotColor = getCategoryColor(
                            item.sub_category,
                            categories
                          )
                          return (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-2 py-2.5 text-xs"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="truncate font-semibold text-slate-800">
                                    {item.clean_name}
                                  </span>
                                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                                    <span
                                      className="h-1.5 w-1.5 rounded-full"
                                      style={{ backgroundColor: dotColor }}
                                    />
                                    {translateCategoryName(
                                      item.sub_category,
                                      lang
                                    )}
                                  </span>
                                </div>
                                {item.notes && (
                                  <div className="mt-0.5 truncate text-[10px] text-slate-500">
                                    {item.notes}
                                  </div>
                                )}
                              </div>
                              <span className="shrink-0 font-bold text-slate-900">
                                {formatMoney(item.price)}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* 底部操作栏 */}
                <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-100 bg-white px-4 py-2">
                  {entry.kind === 'transaction' && entry.transaction && (
                    <button
                      type="button"
                      onClick={() => setEditingTxEntry(entry)}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      <SlidersHorizontal className="h-3 w-3" />
                      {t('btnTagOptions')}
                    </button>
                  )}

                  {hasReceipt && (
                    <button
                      type="button"
                      onClick={() => setInvoiceEntry(entry)}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                    >
                      <Split className="h-3 w-3" />
                      {t('btnEnterBreakdown')}
                    </button>
                  )}

                  {(entry.status === 'pending_bank' ||
                    entry.status === 'missing_receipt') &&
                    entry.txType === 'expense' && (
                      <button
                        type="button"
                        onClick={() => setMatchingEntry(entry)}
                        className="inline-flex items-center gap-1 rounded-xl bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        <Link2 className="h-3 w-3" />
                        {t('btnLinkReceipt')}
                      </button>
                    )}

                  {entry.status === 'reconciled' &&
                    entry.receipt &&
                    entry.transaction && (
                      <button
                        type="button"
                        onClick={() =>
                          unlinkReceiptAndTransaction(
                            entry.receipt.id,
                            entry.transaction.id
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200"
                      >
                        <Unlink className="h-3 w-3" />
                        {t('btnUnlink')}
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() => handleDelete(entry)}
                    className="inline-flex items-center gap-1 rounded-xl px-2 py-1 text-[11px] font-medium text-rose-500 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    {t('btnDelete')}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <ManualMatchModal
        entry={matchingEntry}
        onClose={() => setMatchingEntry(null)}
      />

      <TransactionEditModal
        entry={editingTxEntry}
        onClose={() => setEditingTxEntry(null)}
        onOpenManualMatch={(e) => setMatchingEntry(e)}
        onOpenInvoiceDetail={(e) => setInvoiceEntry(e)}
      />

      <InvoiceDetailModal
        entry={invoiceEntry}
        onClose={() => setInvoiceEntry(null)}
      />
    </div>
  )
}