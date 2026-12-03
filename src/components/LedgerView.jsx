import React, { useMemo, useState } from 'react'
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Link2,
  Receipt,
  Search,
  Trash2,
  Unlink,
  User,
} from 'lucide-react'
import { useLedger } from '../context/LedgerContext'
import {
  SUB_CATEGORY_META,
  formatMoney,
  formatMonthLabel,
} from '../lib/constants'
import { StatusBadge } from './StatusBadge'
import { ManualMatchModal } from './ManualMatchModal'

const STATUS_TABS = [
  { id: 'all', label: '全部' },
  { id: 'reconciled', label: '已对账 ✓' },
  { id: 'pending_bank', label: '待对账' },
  { id: 'missing_receipt', label: '缺小票' },
  { id: 'transfer', label: '内部转账' },
]

export function LedgerView({
  initialStatusFilter = 'all',
  initialMonthFilter = 'all',
  initialMemberFilter = 'all',
}) {
  const {
    unifiedEntries,
    members,
    toggleInternalTransfer,
    unlinkReceiptAndTransaction,
    deleteLedgerEntry,
  } = useLedger()

  const [statusFilter, setStatusFilter] = useState(initialStatusFilter)
  const [monthFilter, setMonthFilter] = useState(initialMonthFilter)
  const [memberFilter, setMemberFilter] = useState(initialMemberFilter)
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedMap, setExpandedMap] = useState({})
  const [matchingEntry, setMatchingEntry] = useState(null)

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
        const hitTitle = entry.title.toLowerCase().includes(q)
        const hitSub = entry.subtitle.toLowerCase().includes(q)
        const hitItem = entry.items?.some(
          (it) =>
            it.clean_name?.toLowerCase().includes(q) ||
            it.item_name?.toLowerCase().includes(q)
        )
        if (!hitTitle && !hitSub && !hitItem) return false
      }
      return true
    })
  }, [unifiedEntries, statusFilter, monthFilter, memberFilter, searchQuery])

  const toggleExpand = (uid) => {
    setExpandedMap((prev) => ({ ...prev, [uid]: !prev[uid] }))
  }

  const handleDelete = async (entry) => {
    const ok = window.confirm(
      `确定删除「${entry.title} (${formatMoney(entry.amount)})」吗？`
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
            placeholder="搜索商户、超市或商品名称..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 shadow-sm focus:border-emerald-500 focus:outline-none"
          />
        </div>
        <select
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm focus:border-emerald-500 focus:outline-none"
        >
          <option value="all">全部月份</option>
          {availableMonths.map((m) => (
            <option key={m} value={m}>
              {formatMonthLabel(m)}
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
          家庭全部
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
        {STATUS_TABS.map((tab) => (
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
            没有符合条件的账单记录
          </p>
          <p className="mt-1 text-xs text-slate-400">
            你可以拍一张超市小票，或导入银行 CSV 账单开始记账
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredEntries.map((entry) => {
            const hasReceipt = Boolean(entry.receipt)
            const isExpanded = Boolean(expandedMap[entry.uid])

            return (
              <div
                key={entry.uid}
                className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-soft transition"
              >
                {/* 主行（带小票支持点击展开） */}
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
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-bold text-slate-900">
                          {entry.title}
                        </span>
                        <StatusBadge status={entry.status} />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500">
                        <span>{entry.date}</span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                          <User className="h-2.5 w-2.5" />
                          {entry.kind === 'receipt' ? '上传：' : '付款：'}
                          {entry.userName}
                        </span>
                        {entry.receiptUserName &&
                          entry.kind === 'transaction' &&
                          entry.receiptUserName !== entry.userName && (
                            <span className="text-emerald-700">
                              小票上传：{entry.receiptUserName}
                            </span>
                          )}
                      </div>
                      <p className="mt-1 truncate text-[11px] text-slate-400">
                        {entry.subtitle}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span
                        className={`text-base font-extrabold ${
                          entry.status === 'transfer'
                            ? 'text-slate-400 line-through'
                            : 'text-slate-900'
                        }`}
                      >
                        {formatMoney(entry.amount)}
                      </span>
                      {hasReceipt && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-700">
                          {entry.items.length} 件商品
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

                {/* 展开的小票商品明细 */}
                {hasReceipt && isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/80 px-4 py-3">
                    <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        小票店铺：{entry.receipt.store_name} · 日期：
                        {entry.receipt.receipt_date}
                      </span>
                      <span>小票合计 {formatMoney(entry.receipt.total_amount)}</span>
                    </div>

                    {entry.items.length === 0 ? (
                      <p className="py-2 text-xs text-slate-400">
                        该小票暂无逐行商品明细
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200/60 rounded-2xl border border-slate-200/80 bg-white px-3">
                        {entry.items.map((item) => {
                          const meta =
                            SUB_CATEGORY_META[item.sub_category] ||
                            SUB_CATEGORY_META.其他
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
                                  <span
                                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.bgClass}`}
                                  >
                                    {item.sub_category}
                                  </span>
                                </div>
                                {item.item_name &&
                                  item.item_name !== item.clean_name && (
                                    <div className="mt-0.5 truncate text-[10px] text-slate-400">
                                      原文：{item.item_name}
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

                {/* 底部快捷操作栏 */}
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-white px-4 py-2">
                  {(entry.status === 'pending_bank' ||
                    entry.status === 'missing_receipt') && (
                    <button
                      type="button"
                      onClick={() => setMatchingEntry(entry)}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      <Link2 className="h-3 w-3" />
                      手动关联对账
                    </button>
                  )}

                  {entry.status === 'reconciled' && entry.receipt && entry.transaction && (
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
                      解除关联
                    </button>
                  )}

                  {entry.kind === 'transaction' && entry.transaction && (
                    <button
                      type="button"
                      onClick={() => toggleInternalTransfer(entry.transaction)}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200"
                    >
                      <ArrowLeftRight className="h-3 w-3" />
                      {entry.transaction.is_internal_transfer
                        ? '取消内部转账'
                        : '标为内部转账'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDelete(entry)}
                    className="inline-flex items-center gap-1 rounded-xl px-2 py-1 text-[11px] font-medium text-rose-500 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    删除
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
    </div>
  )
}
