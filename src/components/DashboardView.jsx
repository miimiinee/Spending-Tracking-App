import React, { useMemo, useState } from 'react'
import {
  ArrowDownLeft,
  BarChart3,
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
  formatMoney,
  getPeriodRange,
  getTodayISO,
} from '../lib/constants'
import { computeDashboardStats } from '../lib/reconciliation'
import {
  formatPeriodRangeDisplay,
  translateCategoryName,
} from '../lib/i18n'

function CategoryDonutChart({ breakdown, total, t }) {
  const size = 160
  const strokeWidth = 24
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

            return (
              <circle
                key={seg.category}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={seg.color || '#64748b'}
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
          {t('donutCenterTotal')}
        </span>
        <span className="text-sm font-extrabold text-slate-900">
          {formatMoney(total)}
        </span>
      </div>
    </div>
  )
}

function BudgetBarRow({ item, t }) {
  const barWidth = Math.min(100, item.ratioPct)
  const barColor = item.isOver
    ? 'bg-rose-500'
    : item.isWarning
    ? 'bg-amber-500'
    : 'bg-emerald-500'

  return (
    <div
      className={`rounded-2xl border p-3 ${
        item.isOverall
          ? 'border-slate-300 bg-slate-50/90'
          : 'border-slate-100 bg-white'
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          {!item.isOverall && (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: item.color || '#10b981' }}
            />
          )}
          <span
            className={`${
              item.isOverall
                ? 'font-extrabold text-slate-900'
                : 'font-bold text-slate-800'
            }`}
          >
            {item.displayName || item.name}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              item.isOver
                ? 'bg-rose-100 text-rose-700'
                : item.isWarning
                ? 'bg-amber-100 text-amber-800'
                : 'bg-emerald-100 text-emerald-700'
            }`}
          >
            {item.isOver
              ? `${t('budgetOver')} ${formatMoney(Math.abs(item.diff))}`
              : `${t('budgetRemaining')} ${formatMoney(item.diff)}`}
          </span>
        </div>

        <div className="text-right text-[11px]">
          <span
            className={`font-extrabold ${
              item.isOver ? 'text-rose-600' : 'text-slate-900'
            }`}
          >
            {formatMoney(item.actual)}
          </span>
          <span className="text-slate-400"> / {formatMoney(item.budget)}</span>
        </div>
      </div>

      <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full transition-all duration-500 ${barColor}`}
          style={{ width: `${barWidth}%` }}
        />
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-slate-400">
        <span>
          {t('budgetUsed')} {item.ratioPct}%
        </span>
        <span>
          {item.isOver ? t('budgetOverHint') : t('budgetSafeHint')}
        </span>
      </div>
    </div>
  )
}

export function DashboardView({
  onOpenScanner,
  onOpenIncome,
  onOpenCsvImport,
  onJumpToLedger,
  onGoToBudgets,
}) {
  const {
    unifiedEntries,
    members,
    household,
    categories,
    budgets,
    lang,
    t,
  } = useLedger()

  const [periodType, setPeriodType] = useState('month') // 'week' | 'month' | 'year'
  const [anchorDate, setAnchorDate] = useState(getTodayISO())
  const [memberFilter, setMemberFilter] = useState('all')

  const periodRange = useMemo(
    () => getPeriodRange(periodType, anchorDate),
    [periodType, anchorDate]
  )

  const stats = useMemo(
    () =>
      computeDashboardStats({
        entries: unifiedEntries,
        profiles: members,
        categories,
        budgets,
        periodType,
        startDate: periodRange.startDate,
        endDate: periodRange.endDate,
        memberFilter,
      }),
    [
      unifiedEntries,
      members,
      categories,
      budgets,
      periodType,
      periodRange.startDate,
      periodRange.endDate,
      memberFilter,
    ]
  )

  const periodLabelShort =
    periodType === 'week'
      ? t('periodShortWeek')
      : periodType === 'year'
      ? t('periodShortYear')
      : t('periodShortMonth')

  const translatedBreakdown = useMemo(
    () =>
      stats.expenseCategoryBreakdown.map((item) => ({
        ...item,
        displayName: translateCategoryName(item.category, lang),
      })),
    [stats.expenseCategoryBreakdown, lang]
  )

  const translatedOverallBudget = useMemo(() => {
    if (!stats.overallBudgetSummary) return null
    return {
      ...stats.overallBudgetSummary,
      displayName: t('overallBudgetName'),
    }
  }, [stats.overallBudgetSummary, t])

  const translatedBudgetBars = useMemo(
    () =>
      stats.budgetBars.map((bar) => ({
        ...bar,
        displayName: translateCategoryName(bar.name, lang),
      })),
    [stats.budgetBars, lang]
  )

  return (
    <div className="space-y-4">
      {/* 周期切换器（周 / 月 / 年）+ 日期导航 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="grid grid-cols-3 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm">
          {[
            { id: 'week', label: t('periodWeek') },
            { id: 'month', label: t('periodMonth') },
            { id: 'year', label: t('periodYear') },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriodType(p.id)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                periodType === p.id
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setAnchorDate(periodRange.prevAnchor)}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
            aria-label="Previous Period"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-2 text-xs font-bold text-slate-800">
            {formatPeriodRangeDisplay(periodType, periodRange, lang)}
          </span>
          <button
            type="button"
            onClick={() => setAnchorDate(periodRange.nextAnchor)}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
            aria-label="Next Period"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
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
          {t('householdTotal')}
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

      {/* 核心收支总览卡片 */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-600 via-emerald-600 to-teal-700 p-5 text-white shadow-card">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-emerald-100">
              {memberFilter === 'all'
                ? `${household?.name || t('householdAll')} · ${periodLabelShort}${t('netSpend')}`
                : `${
                    members.find((m) => m.id === memberFilter)?.display_name ||
                    ''
                  } · ${periodLabelShort}${t('memberSpend')}`}
            </p>
            <div className="mt-1 text-3xl font-extrabold tracking-tight">
              {formatMoney(stats.totalSpend)}
            </div>
            <p className="mt-1 flex items-center gap-1 text-[11px] text-emerald-100/90">
              <ShieldCheck className="h-3.5 w-3.5" />
              {t('dedupHint')} · {t('expenseCountLabel')} {stats.expenseCount}{' '}
              {t('txUnit')} · {t('incomeCountLabel')} {stats.incomeCount}{' '}
              {t('txUnit')}
            </p>
          </div>

          <div className="space-y-1.5 text-right">
            <div className="rounded-2xl bg-white/15 px-3 py-1.5 backdrop-blur-sm">
              <div className="text-[10px] text-sky-100">
                {periodLabelShort}
                {t('totalIncomeLabel')}
              </div>
              <div className="text-sm font-extrabold text-white">
                +{formatMoney(stats.totalIncome)}
              </div>
            </div>
            <div className="text-[11px] text-emerald-100">
              {t('balanceLabel')}：
              <span className="font-bold text-white">
                {formatMoney(stats.netBalance)}
              </span>
              {stats.transferTotal > 0 && (
                <span className="ml-2 opacity-80">
                  ({t('excludedTransferLabel')} {formatMoney(stats.transferTotal)})
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 对账状态快捷入口 */}
        <div className="mt-4 grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => onJumpToLedger('reconciled', 'all', memberFilter)}
            className="rounded-2xl bg-white/15 px-2.5 py-2 text-left transition hover:bg-white/25"
          >
            <div className="text-[10px] text-emerald-100">
              {t('statusReconciled')}
            </div>
            <div className="text-sm font-bold">
              {stats.reconciledCount} {t('txUnit')}
            </div>
          </button>
          <button
            type="button"
            onClick={() => onJumpToLedger('pending_bank', 'all', memberFilter)}
            className="rounded-2xl bg-white/15 px-2.5 py-2 text-left transition hover:bg-white/25"
          >
            <div className="text-[10px] text-amber-100">
              {t('statusPending')}
            </div>
            <div className="text-sm font-bold">
              {stats.pendingBankCount} {t('txUnit')}
            </div>
          </button>
          <button
            type="button"
            onClick={() =>
              onJumpToLedger('missing_receipt', 'all', memberFilter)
            }
            className="rounded-2xl bg-white/15 px-2.5 py-2 text-left transition hover:bg-white/25"
          >
            <div className="text-[10px] text-rose-100">
              {t('statusMissingReceipt')}
            </div>
            <div className="text-sm font-bold">
              {stats.missingReceiptCount} {t('txUnit')}
            </div>
          </button>
          <button
            type="button"
            onClick={() => onJumpToLedger('income', 'all', memberFilter)}
            className="rounded-2xl bg-white/15 px-2.5 py-2 text-left transition hover:bg-white/25"
          >
            <div className="text-[10px] text-sky-100">
              {t('incomeDetailsLink')}
            </div>
            <div className="text-sm font-bold">
              {stats.incomeCount} {t('txUnit')}
            </div>
          </button>
        </div>
      </div>

      {/* 高频快捷入口（拍小票 / 记收入 / 多格式导账单） */}
      <div className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={onOpenScanner}
          className="flex flex-col items-center justify-center gap-1.5 rounded-3xl border border-emerald-200 bg-white px-2 py-3.5 text-center shadow-soft transition hover:border-emerald-300 active:scale-[0.98]"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
            <Camera className="h-5 w-5" />
          </div>
          <div className="text-xs font-bold text-slate-900">
            {t('quickScanTitle')}
          </div>
          <div className="text-[10px] text-slate-400">
            {t('quickScanSub')}
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenIncome}
          className="flex flex-col items-center justify-center gap-1.5 rounded-3xl border border-sky-200 bg-white px-2 py-3.5 text-center shadow-soft transition hover:border-sky-300 active:scale-[0.98]"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-sky-100 text-sky-700">
            <ArrowDownLeft className="h-5 w-5" />
          </div>
          <div className="text-xs font-bold text-slate-900">
            {t('quickIncomeTitle')}
          </div>
          <div className="text-[10px] text-slate-400">
            {t('quickIncomeSub')}
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenCsvImport}
          className="flex flex-col items-center justify-center gap-1.5 rounded-3xl border border-blue-200 bg-white px-2 py-3.5 text-center shadow-soft transition hover:border-blue-300 active:scale-[0.98]"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-100 text-blue-700">
            <FileSpreadsheet className="h-5 w-5" />
          </div>
          <div className="text-xs font-bold text-slate-900">
            {t('quickImportTitle')}
          </div>
          <div className="text-[10px] text-slate-400">
            {t('quickImportSub')}
          </div>
        </button>
      </div>

      {/* Live 图表 1：支出分类占比圆环图 */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-soft">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PieChart className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">
              {periodLabelShort}
              {t('chart1Title')}
            </h2>
          </div>
          <span className="text-[11px] text-slate-400">{t('chart1Sub')}</span>
        </div>

        {translatedBreakdown.length === 0 ? (
          <div className="rounded-2xl bg-slate-50 py-8 text-center text-xs text-slate-400">
            {periodLabelShort}
            {t('chart1Empty')}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-5 sm:flex-row">
            <div className="shrink-0">
              <CategoryDonutChart
                breakdown={translatedBreakdown}
                total={stats.receiptItemsTotal}
                t={t}
              />
            </div>

            <div className="w-full flex-1 space-y-2.5">
              {translatedBreakdown.map((item) => (
                <div key={item.category}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="font-semibold text-slate-700">
                        {item.displayName}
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
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min(100, item.percentage)}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Live 图表 2：预算达成情况柱状图 */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-soft">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">
              {periodLabelShort}
              {t('chart2Title')}
            </h2>
          </div>
          {onGoToBudgets && (
            <button
              type="button"
              onClick={onGoToBudgets}
              className="text-xs font-semibold text-emerald-700 underline"
            >
              {t('setupBudgetLink')}
            </button>
          )}
        </div>

        {!translatedOverallBudget && translatedBudgetBars.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-7 text-center">
            <p className="text-xs font-semibold text-slate-600">
              {t('chart2EmptyTitle')}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              {t('chart2EmptyDesc')}
            </p>
            {onGoToBudgets && (
              <button
                type="button"
                onClick={onGoToBudgets}
                className="mt-3 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                {t('goSetupBudget')}
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {translatedOverallBudget && (
              <BudgetBarRow item={translatedOverallBudget} t={t} />
            )}
            {translatedBudgetBars.map((bar) => (
              <BudgetBarRow key={bar.id} item={bar} t={t} />
            ))}
          </div>
        )}
      </div>

      {/* 各成员收支对比 */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-soft">
        <div className="mb-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">
              {t('memberCompareTitle')}（{periodLabelShort}）
            </h2>
          </div>
          <span className="text-xs text-slate-400">
            {t('memberCompareTotal')} {formatMoney(stats.householdMonthTotal)}
          </span>
        </div>

        {stats.memberComparison.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">
            {t('noMemberData')}
          </p>
        ) : (
          <div className="space-y-3.5">
            {stats.memberComparison.map((m, idx) => {
              const barColor = idx === 0 ? 'bg-emerald-500' : 'bg-blue-500'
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
                        ({m.count} {t('txUnit')}
                        {t('memberSpend')})
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-slate-900">
                        {formatMoney(m.amount)}
                      </span>
                      <span className="ml-1 text-[11px] font-medium text-slate-400">
                        {m.percentage}%
                      </span>
                      {m.incomeAmount > 0 && (
                        <span className="ml-2 text-[11px] font-semibold text-sky-600">
                          +{formatMoney(m.incomeAmount)}
                        </span>
                      )}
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
    </div>
  )
}