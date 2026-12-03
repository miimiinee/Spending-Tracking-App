import React, { useMemo, useState } from 'react'
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  PieChart,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { useLedger } from '../context/LedgerContext'
import {
  SUB_CATEGORY_META,
  formatMoney,
  formatMonthLabel,
  getCurrentMonthISO,
} from '../lib/constants'
import { computeDashboardStats } from '../lib/reconciliation'

function shiftMonth(monthISO, delta) {
  const [y, m] = monthISO.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function CategoryDonutChart({ breakdown, total }) {
  const size = 152
  const strokeWidth = 22
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius

  const nonZero = breakdown.filter((b) => b.amount > 0)
  let cumulative = 0

  return (
    <div className="relative flex items-center justify-center">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#f1f5f9"
          strokeWidth={strokeWidth}
        />
        {total > 0 &&
          nonZero.map((seg) => {
            const ratio = seg.amount / total
            const dashLength = ratio * circumference
            const dashOffset = -cumulative * circumference
            cumulative += ratio
            const meta =
              SUB_CATEGORY_META[seg.category] || SUB_CATEGORY_META.其他

            return (
              <circle
                key={seg.category}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={meta.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dashLength} ${circumference}`}
                strokeDashoffset={dashOffset}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
                strokeLinecap="butt"
              />
            )
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[10px] font-medium text-slate-400">
          小票细分类
        </span>
        <span className="text-sm font-bold text-slate-900">
          {formatMoney(total)}
        </span>
      </div>
    </div>
  )
}

export function DashboardView({
  onOpenScanner,
  onOpenCsvImport,
  onJumpToLedger,
}) {
  const { unifiedEntries, members, household } = useLedger()

  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthISO())
  const [memberFilter, setMemberFilter] = useState('all')

  const stats = useMemo(
    () =>
      computeDashboardStats({
        entries: unifiedEntries,
        profiles: members,
        month: selectedMonth,
        memberFilter,
      }),
    [unifiedEntries, members, selectedMonth, memberFilter]
  )

  return (
    <div className="space-y-4">
      {/* 月份切换 + 成员筛选 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
            aria-label="上个月"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-2 text-xs font-bold text-slate-800">
            {formatMonthLabel(selectedMonth)}
          </span>
          <button
            type="button"
            onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
            aria-label="下个月"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* 成员筛选 Pills */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setMemberFilter('all')}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              memberFilter === 'all'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            家庭总计
          </button>
          {members.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMemberFilter(m.id)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                memberFilter === m.id
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {m.display_name}
            </button>
          ))}
        </div>
      </div>

      {/* 本月核心总支出卡片 */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-600 via-emerald-600 to-teal-700 p-5 text-white shadow-card">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-emerald-100">
              {memberFilter === 'all'
                ? `${household?.name || '家庭'} · 本月净支出`
                : `${
                    members.find((m) => m.id === memberFilter)?.display_name ||
                    '成员'
                  } · 本月支出`}
            </p>
            <div className="mt-1.5 text-3xl font-extrabold tracking-tight">
              {formatMoney(stats.totalSpend)}
            </div>
            <p className="mt-1 flex items-center gap-1 text-[11px] text-emerald-100/90">
              <ShieldCheck className="h-3.5 w-3.5" />
              严格防重统计（已对账小票与流水只计一次 · 共 {stats.expenseCount} 笔）
            </p>
          </div>
          {stats.transferTotal > 0 && (
            <div className="rounded-2xl bg-white/15 px-3 py-1.5 text-right backdrop-blur-sm">
              <div className="text-[10px] text-emerald-100">已排除内部转账</div>
              <div className="text-xs font-bold">
                {formatMoney(stats.transferTotal)}
              </div>
            </div>
          )}
        </div>

        {/* 对账状态快捷概览 */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onJumpToLedger('reconciled', selectedMonth, memberFilter)}
            className="rounded-2xl bg-white/15 px-3 py-2 text-left transition hover:bg-white/25"
          >
            <div className="text-[10px] text-emerald-100">已对账 ✓</div>
            <div className="text-sm font-bold">{stats.reconciledCount} 笔</div>
          </button>
          <button
            type="button"
            onClick={() => onJumpToLedger('pending_bank', selectedMonth, memberFilter)}
            className="rounded-2xl bg-white/15 px-3 py-2 text-left transition hover:bg-white/25"
          >
            <div className="text-[10px] text-amber-100">待银行对账</div>
            <div className="text-sm font-bold">{stats.pendingBankCount} 笔</div>
          </button>
          <button
            type="button"
            onClick={() =>
              onJumpToLedger('missing_receipt', selectedMonth, memberFilter)
            }
            className="rounded-2xl bg-white/15 px-3 py-2 text-left transition hover:bg-white/25"
          >
            <div className="text-[10px] text-rose-100">缺小票明细</div>
            <div className="text-sm font-bold">{stats.missingReceiptCount} 笔</div>
          </button>
        </div>
      </div>

      {/* 高频快捷操作入口 */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onOpenScanner}
          className="flex items-center gap-3 rounded-3xl border border-emerald-200 bg-white p-4 text-left shadow-soft transition hover:border-emerald-300 active:scale-[0.98]"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
            <Camera className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">拍小票记账</div>
            <div className="text-[11px] text-slate-500">AI 自动翻译分类</div>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenCsvImport}
          className="flex items-center gap-3 rounded-3xl border border-blue-200 bg-white p-4 text-left shadow-soft transition hover:border-blue-300 active:scale-[0.98]"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-100 text-blue-700">
            <FileSpreadsheet className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">导入银行 CSV</div>
            <div className="text-[11px] text-slate-500">双向自动防重对账</div>
          </div>
        </button>
      </div>

      {/* 各成员支出对比 */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-soft">
        <div className="mb-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">双人支出对比</h2>
          </div>
          <span className="text-xs text-slate-400">
            本月家庭合计 {formatMoney(stats.householdMonthTotal)}
          </span>
        </div>

        {stats.memberComparison.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">
            暂无成员支出数据
          </p>
        ) : (
          <div className="space-y-3.5">
            {stats.memberComparison.map((m, idx) => {
              const barColor =
                idx === 0 ? 'bg-emerald-500' : 'bg-blue-500'
              const badgeColor =
                idx === 0
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-blue-100 text-blue-700'

              return (
                <div key={m.id}>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${badgeColor}`}
                      >
                        {m.displayName.slice(0, 1)}
                      </span>
                      <span className="font-semibold text-slate-800">
                        {m.displayName}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        ({m.count} 笔)
                      </span>
                    </div>
                    <div className="font-bold text-slate-900">
                      {formatMoney(m.amount)}{' '}
                      <span className="text-[11px] font-medium text-slate-400">
                        {m.percentage}%
                      </span>
                    </div>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                      style={{ width: `${Math.min(100, m.percentage)}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* 超市消费细分类金额与占比图表 */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-soft">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PieChart className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">
              超市商品细分类占比
            </h2>
          </div>
          <span className="text-[11px] text-slate-400">
            来自已识别小票商品明细
          </span>
        </div>

        {stats.receiptItemsTotal <= 0 ? (
          <div className="rounded-2xl bg-slate-50 py-8 text-center text-xs text-slate-400">
            本月暂无小票商品明细，拍一张超市小票试试吧！
          </div>
        ) : (
          <div className="flex flex-col items-center gap-5 sm:flex-row">
            <div className="shrink-0">
              <CategoryDonutChart
                breakdown={stats.subCategoryBreakdown}
                total={stats.receiptItemsTotal}
              />
            </div>

            <div className="w-full flex-1 space-y-2.5">
              {stats.subCategoryBreakdown.map((item) => {
                const meta =
                  SUB_CATEGORY_META[item.category] || SUB_CATEGORY_META.其他
                return (
                  <div key={item.category}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: meta.color }}
                        />
                        <span className="font-semibold text-slate-700">
                          {item.category}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {item.count} 件
                        </span>
                      </div>
                      <div className="font-bold text-slate-900">
                        {formatMoney(item.amount)}{' '}
                        <span className="text-[11px] font-normal text-slate-400">
                          {item.percentage}%
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${meta.barClass}`}
                        style={{ width: `${Math.min(100, item.percentage)}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
