import {
  getCategoryColor,
  getScaledBudgetAmount,
} from './constants'

export function diffDaysUTC(dateA, dateB) {
  if (!dateA || !dateB) return NaN
  const [ya, ma, da] = String(dateA).slice(0, 10).split('-').map(Number)
  const [yb, mb, db] = String(dateB).slice(0, 10).split('-').map(Number)
  if (!ya || !ma || !da || !yb || !mb || !db) return NaN
  const utcA = Date.UTC(ya, ma - 1, da)
  const utcB = Date.UTC(yb, mb - 1, db)
  return Math.round((utcA - utcB) / 86400000)
}

export function amountsMatch(a, b) {
  const na = Number(a)
  const nb = Number(b)
  if (!Number.isFinite(na) || !Number.isFinite(nb)) return false
  return Math.abs(na - nb) <= 0.01
}

function isExpenseTx(tx) {
  if (!tx) return false
  if (tx.is_internal_transfer || tx.is_cc_payment) return false
  if (tx.tx_type && tx.tx_type !== 'expense') return false
  return true
}

/**
 * 情况一（先拍小票，后导银行/信用卡流水）：
 * 查找 is_reconciled = false、金额相等（误差 <= 0.01）、
 * 且 交易入账日期 - 小票日期 在 [-1, +5] 天内的未对账小票
 */
export function findReceiptMatchesForTransaction(
  tx,
  receipts,
  excludeReceiptIds = new Set()
) {
  if (!isExpenseTx(tx)) return []

  return (receipts || [])
    .filter((receipt) => {
      if (receipt.is_reconciled || receipt.matched_transaction_id) return false
      if (excludeReceiptIds.has(receipt.id)) return false
      if (!amountsMatch(tx.amount, receipt.total_amount)) return false
      const dayDiff = diffDaysUTC(tx.post_date, receipt.receipt_date)
      return Number.isFinite(dayDiff) && dayDiff >= -1 && dayDiff <= 5
    })
    .map((receipt) => ({
      receipt,
      dayDiff: diffDaysUTC(tx.post_date, receipt.receipt_date),
    }))
    .sort((a, b) => Math.abs(a.dayDiff) - Math.abs(b.dayDiff))
}

/**
 * 情况二（先导银行/信用卡流水，后拍小票）：
 * 查找 receipt_id 为空、为支出流水、金额相等（误差 <= 0.01）、
 * 且 小票日期 - 交易入账日期 在 [-5, +1] 天内的流水
 */
export function findTransactionMatchesForReceipt(receipt, transactions) {
  if (!receipt) return []

  return (transactions || [])
    .filter((tx) => {
      if (tx.receipt_id || !isExpenseTx(tx)) return false
      if (!amountsMatch(tx.amount, receipt.total_amount)) return false
      const dayDiff = diffDaysUTC(receipt.receipt_date, tx.post_date)
      return Number.isFinite(dayDiff) && dayDiff >= -5 && dayDiff <= 1
    })
    .map((tx) => ({
      transaction: tx,
      dayDiff: diffDaysUTC(receipt.receipt_date, tx.post_date),
    }))
    .sort((a, b) => Math.abs(a.dayDiff) - Math.abs(b.dayDiff))
}

/**
 * 严格去重的统一账单流水视图：
 * - 信用卡还款 (is_cc_payment=true) 与内部转账 (tx_type='transfer') 均严格排除在支出/收入/预算外
 * - 信用卡消费 (account_type='credit_card', tx_type='expense') 计入总支出与预算
 */
export function buildUnifiedLedger({
  transactions = [],
  receipts = [],
  receiptItems = [],
  profiles = [],
}) {
  const profileMap = new Map(profiles.map((p) => [p.id, p]))
  const itemsByReceipt = new Map()
  for (const item of receiptItems) {
    const arr = itemsByReceipt.get(item.receipt_id) || []
    arr.push(item)
    itemsByReceipt.set(item.receipt_id, arr)
  }

  const receiptMap = new Map(receipts.map((r) => [r.id, r]))
  const linkedReceiptIds = new Set()
  const entries = []

  for (const tx of transactions) {
    const isCcPayment = Boolean(tx.is_cc_payment)
    const txType =
      isCcPayment || tx.is_internal_transfer || tx.tx_type === 'transfer'
        ? 'transfer'
        : tx.tx_type === 'income'
        ? 'income'
        : 'expense'

    const linkedReceipt =
      txType === 'expense' && tx.receipt_id ? receiptMap.get(tx.receipt_id) : null
    if (linkedReceipt) {
      linkedReceiptIds.add(linkedReceipt.id)
    }

    const items = linkedReceipt ? itemsByReceipt.get(linkedReceipt.id) || [] : []
    const txProfile = profileMap.get(tx.user_id)
    const receiptProfile = linkedReceipt
      ? profileMap.get(linkedReceipt.user_id)
      : null

    let status = 'missing_receipt'
    if (isCcPayment) {
      status = 'cc_payment'
    } else if (txType === 'transfer') {
      status = 'transfer'
    } else if (txType === 'income') {
      status = 'income'
    } else if (linkedReceipt) {
      status = 'reconciled'
    } else if (tx.reconciliation_status === 'reconciled') {
      status = 'reconciled'
    } else if (tx.reconciliation_status === 'pending') {
      status = 'pending_bank'
    } else {
      status = 'missing_receipt'
    }

    entries.push({
      uid: `tx:${tx.id}`,
      kind: 'transaction',
      accountType: tx.account_type || 'bank', // 'bank' | 'credit_card'
      isCcPayment,
      txType,
      status, // 'reconciled' | 'pending_bank' | 'missing_receipt' | 'transfer' | 'cc_payment' | 'income'
      date: tx.post_date,
      month: String(tx.post_date || '').slice(0, 7),
      title: tx.merchant,
      subtitle: linkedReceipt
        ? `${linkedReceipt.store_name} (${linkedReceipt.receipt_date})`
        : tx.category || (txType === 'income' ? '其他收入' : '其他'),
      category:
        isCcPayment
          ? '信用卡还款'
          : tx.category || (txType === 'income' ? '其他收入' : '其他'),
      tags: Array.isArray(tx.tags) ? tx.tags : [],
      notes: tx.notes || '',
      amount: Number(tx.amount || 0),
      userId: tx.user_id,
      userName: txProfile?.display_name || '成员',
      receiptUserName: receiptProfile?.display_name || null,
      transaction: tx,
      receipt: linkedReceipt,
      items,
      countsInSpend: txType === 'expense',
      countsInIncome: txType === 'income',
      createdAt: tx.created_at || tx.post_date,
    })
  }

  for (const receipt of receipts) {
    if (receipt.is_reconciled || linkedReceiptIds.has(receipt.id)) {
      continue
    }
    const items = itemsByReceipt.get(receipt.id) || []
    const profile = profileMap.get(receipt.user_id)

    entries.push({
      uid: `rcp:${receipt.id}`,
      kind: 'receipt',
      accountType: 'receipt',
      isCcPayment: false,
      txType: 'expense',
      status: 'pending_bank',
      date: receipt.receipt_date,
      month: String(receipt.receipt_date || '').slice(0, 7),
      title: receipt.store_name,
      subtitle: `${items.length} items`,
      category: items[0]?.sub_category || '其他',
      tags: [],
      notes: receipt.notes || '',
      amount: Number(receipt.total_amount || 0),
      userId: receipt.user_id,
      userName: profile?.display_name || '成员',
      receiptUserName: profile?.display_name || '成员',
      transaction: null,
      receipt,
      items,
      countsInSpend: true,
      countsInIncome: false,
      createdAt: receipt.created_at || receipt.receipt_date,
    })
  }

  entries.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date)
    return String(b.createdAt).localeCompare(String(a.createdAt))
  })

  return entries
}

function accumulateExpenseByCategory(entry, categoryTotalsMap) {
  const addBucket = (catName, delta, itemCount = 0) => {
    const key = String(catName || '其他').trim() || '其他'
    const existing = categoryTotalsMap.get(key) || {
      category: key,
      amount: 0,
      count: 0,
    }
    existing.amount += delta
    existing.count += itemCount
    categoryTotalsMap.set(key, existing)
  }

  if (entry.items && entry.items.length > 0) {
    let itemsSum = 0
    for (const item of entry.items) {
      const price = Number(item.price || 0)
      itemsSum += price
      addBucket(item.sub_category || '其他', price, 1)
    }
    const remainder = Number((entry.amount - itemsSum).toFixed(2))
    if (Math.abs(remainder) > 0.01) {
      addBucket(entry.category || '其他', remainder, 0)
    }
    return
  }

  addBucket(entry.category || '其他', entry.amount, 1)
}

/**
 * 计算看板实时统计数据（含 周/月/年、防重支出/收入/转账、以及信用卡周期消费 vs 已还款核对）
 */
export function computeDashboardStats({
  entries = [],
  profiles = [],
  categories = [],
  budgets = [],
  periodType = 'month',
  startDate = '',
  endDate = '',
  month = '',
  memberFilter = 'all',
}) {
  const periodEntries =
    startDate && endDate
      ? entries.filter((e) => e.date >= startDate && e.date <= endDate)
      : month
      ? entries.filter((e) => e.month === month)
      : entries

  const filteredEntries =
    memberFilter === 'all'
      ? periodEntries
      : periodEntries.filter((e) => e.userId === memberFilter)

  let totalSpend = 0
  let totalIncome = 0
  let transferTotal = 0
  let reconciledCount = 0
  let pendingBankCount = 0
  let missingReceiptCount = 0
  let expenseCount = 0
  let incomeCount = 0

  // 信用卡周期消费 vs 已还款核对
  let ccSpend = 0
  let ccSpendCount = 0
  let bankSideCcPayments = 0
  let cardSideCcPayments = 0
  let ccPaymentCount = 0

  const expenseCategoryMap = new Map()

  for (const entry of filteredEntries) {
    if (entry.status === 'transfer' || entry.status === 'cc_payment') {
      transferTotal += entry.amount
      if (entry.isCcPayment || entry.status === 'cc_payment') {
        ccPaymentCount += 1
        if (entry.accountType === 'credit_card') {
          cardSideCcPayments += entry.amount
        } else {
          bankSideCcPayments += entry.amount
        }
      }
      continue
    }
    if (entry.countsInIncome) {
      totalIncome += entry.amount
      incomeCount += 1
      continue
    }
    if (entry.countsInSpend) {
      totalSpend += entry.amount
      expenseCount += 1
      if (entry.accountType === 'credit_card') {
        ccSpend += entry.amount
        ccSpendCount += 1
      }
      if (entry.status === 'reconciled') reconciledCount += 1
      else if (entry.status === 'pending_bank') pendingBankCount += 1
      else if (entry.status === 'missing_receipt') missingReceiptCount += 1

      accumulateExpenseByCategory(entry, expenseCategoryMap)
    }
  }

  // 若银行端扣款与信用卡端还款入账同时存在，仅按其中一边计入“已还款金额”，避免核对卡片重复加总
  const effectiveCcRepaid =
    bankSideCcPayments > 0 ? bankSideCcPayments : cardSideCcPayments

  const creditCardSummary = {
    ccSpend: Number(ccSpend.toFixed(2)),
    ccSpendCount,
    bankSideCcPayments: Number(bankSideCcPayments.toFixed(2)),
    cardSideCcPayments: Number(cardSideCcPayments.toFixed(2)),
    effectiveRepaid: Number(effectiveCcRepaid.toFixed(2)),
    netOwed: Number((ccSpend - effectiveCcRepaid).toFixed(2)),
    ccPaymentCount,
    hasActivity: ccSpend > 0 || effectiveCcRepaid > 0,
  }

  // 成员收支对比
  const memberTotalsMap = new Map()
  for (const p of profiles) {
    memberTotalsMap.set(p.id, {
      id: p.id,
      displayName: p.display_name || '成员',
      amount: 0,
      incomeAmount: 0,
      count: 0,
    })
  }

  let householdPeriodSpend = 0
  let householdPeriodIncome = 0
  for (const entry of periodEntries) {
    const existing = memberTotalsMap.get(entry.userId) || {
      id: entry.userId,
      displayName: entry.userName || '成员',
      amount: 0,
      incomeAmount: 0,
      count: 0,
    }
    if (entry.countsInSpend) {
      householdPeriodSpend += entry.amount
      existing.amount += entry.amount
      existing.count += 1
    } else if (entry.countsInIncome) {
      householdPeriodIncome += entry.amount
      existing.incomeAmount += entry.amount
    }
    memberTotalsMap.set(entry.userId, existing)
  }

  const memberComparison = Array.from(memberTotalsMap.values()).map((m) => ({
    ...m,
    amount: Number(m.amount.toFixed(2)),
    incomeAmount: Number(m.incomeAmount.toFixed(2)),
    percentage:
      householdPeriodSpend > 0
        ? Math.round((m.amount / householdPeriodSpend) * 1000) / 10
        : 0,
  }))

  const positiveCatSum = Array.from(expenseCategoryMap.values()).reduce(
    (sum, b) => sum + Math.max(0, b.amount),
    0
  )

  const expenseCategoryBreakdown = Array.from(expenseCategoryMap.values())
    .filter((b) => b.amount > 0.005)
    .map((b) => ({
      ...b,
      amount: Number(b.amount.toFixed(2)),
      color: getCategoryColor(b.category, categories),
      percentage:
        positiveCatSum > 0
          ? Math.round((b.amount / positiveCatSum) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.amount - a.amount)

  const catById = new Map(categories.map((c) => [c.id, c]))
  const overallBudgetRow = budgets.find((b) => !b.category_id)
  const categoryBudgetRows = budgets.filter((b) => b.category_id && catById.has(b.category_id))

  const budgetBars = []

  for (const bRow of categoryBudgetRows) {
    const cat = catById.get(bRow.category_id)
    if (!cat || cat.type !== 'expense') continue
    const scaledLimit = getScaledBudgetAmount(bRow, periodType)
    const actual = Number((expenseCategoryMap.get(cat.name)?.amount || 0).toFixed(2))
    if (scaledLimit <= 0 && actual <= 0) continue

    const diff = Number((scaledLimit - actual).toFixed(2))
    const ratioPct =
      scaledLimit > 0 ? Math.round((actual / scaledLimit) * 1000) / 10 : actual > 0 ? 100 : 0

    budgetBars.push({
      id: bRow.id,
      categoryId: cat.id,
      name: cat.name,
      color: cat.color || getCategoryColor(cat.name, categories),
      budget: scaledLimit,
      actual,
      diff,
      ratioPct,
      isOver: scaledLimit > 0 && actual > scaledLimit,
      isWarning: scaledLimit > 0 && actual <= scaledLimit && ratioPct >= 85,
      isOverall: false,
    })
  }

  const summedCatBudget = budgetBars.reduce((acc, b) => acc + b.budget, 0)
  const overallLimit = overallBudgetRow
    ? getScaledBudgetAmount(overallBudgetRow, periodType)
    : Number(summedCatBudget.toFixed(2))

  let overallBudgetSummary = null
  if (overallLimit > 0) {
    const actualTotal = Number(totalSpend.toFixed(2))
    const diff = Number((overallLimit - actualTotal).toFixed(2))
    const ratioPct = Math.round((actualTotal / overallLimit) * 1000) / 10
    overallBudgetSummary = {
      id: 'overall',
      name: '家庭总预算',
      budget: overallLimit,
      actual: actualTotal,
      diff,
      ratioPct,
      isOver: actualTotal > overallLimit,
      isWarning: actualTotal <= overallLimit && ratioPct >= 85,
      isOverall: true,
    }
  }

  return {
    totalSpend: Number(totalSpend.toFixed(2)),
    totalIncome: Number(totalIncome.toFixed(2)),
    netBalance: Number((totalIncome - totalSpend).toFixed(2)),
    householdMonthTotal: Number(householdPeriodSpend.toFixed(2)),
    householdPeriodIncome: Number(householdPeriodIncome.toFixed(2)),
    transferTotal: Number(transferTotal.toFixed(2)),
    expenseCount,
    incomeCount,
    reconciledCount,
    pendingBankCount,
    missingReceiptCount,
    receiptItemsTotal: Number(positiveCatSum.toFixed(2)),
    creditCardSummary,
    memberComparison,
    subCategoryBreakdown: expenseCategoryBreakdown,
    expenseCategoryBreakdown,
    budgetBars: budgetBars.sort((a, b) => b.ratioPct - a.ratioPct),
    overallBudgetSummary,
  }
}
