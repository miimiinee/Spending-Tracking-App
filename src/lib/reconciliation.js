import { SUB_CATEGORIES } from './constants'

/**
 * 计算两个 YYYY-MM-DD 日期相差的天数（dateA - dateB），使用 UTC 避免夏令时偏移
 */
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

/**
 * 情况一（先拍小票，后导银行流水）：
 * 查找 is_reconciled = false、金额相等（误差 <= 0.01）、
 * 且 银行入账日期 - 小票日期 在 [-1, +5] 天内的未对账小票
 */
export function findReceiptMatchesForTransaction(
  tx,
  receipts,
  excludeReceiptIds = new Set()
) {
  if (!tx || tx.is_internal_transfer) return []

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
 * 情况二（先导银行流水，后拍小票）：
 * 查找 receipt_id 为空、非内部转账、金额相等（误差 <= 0.01）、
 * 且 小票日期 - 银行入账日期 在 [-5, +1] 天内的银行流水
 */
export function findTransactionMatchesForReceipt(receipt, transactions) {
  if (!receipt) return []

  return (transactions || [])
    .filter((tx) => {
      if (tx.receipt_id || tx.is_internal_transfer) return false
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
 * 1. 每条非内部转账的银行流水计入 1 次（已关联小票 -> "reconciled" 已对账 ✓；未关联小票 -> "missing_receipt" 缺小票）
 * 2. 内部转账银行流水 -> "transfer" 内部转账（不计入支出统计）
 * 3. 未对账的小票 (is_reconciled === false 且无对应 transaction) 计入 1 次 -> "pending_bank" 待对账
 * 4. 已对账的小票 (is_reconciled === true) 仅挂载在对应银行流水下展开商品明细，绝不重复计入！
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
    const linkedReceipt = tx.receipt_id ? receiptMap.get(tx.receipt_id) : null
    if (linkedReceipt) {
      linkedReceiptIds.add(linkedReceipt.id)
    }

    const items = linkedReceipt ? itemsByReceipt.get(linkedReceipt.id) || [] : []
    const txProfile = profileMap.get(tx.user_id)
    const receiptProfile = linkedReceipt
      ? profileMap.get(linkedReceipt.user_id)
      : null

    let status = 'missing_receipt'
    if (tx.is_internal_transfer) {
      status = 'transfer'
    } else if (linkedReceipt) {
      status = 'reconciled'
    }

    entries.push({
      uid: `tx:${tx.id}`,
      kind: 'transaction',
      status, // 'reconciled' | 'missing_receipt' | 'transfer'
      date: tx.post_date,
      month: String(tx.post_date || '').slice(0, 7),
      title: tx.merchant,
      subtitle: linkedReceipt
        ? `小票：${linkedReceipt.store_name} (${linkedReceipt.receipt_date})`
        : tx.category || '银行消费',
      amount: Number(tx.amount || 0),
      userId: tx.user_id,
      userName: txProfile?.display_name || '成员',
      receiptUserName: receiptProfile?.display_name || null,
      transaction: tx,
      receipt: linkedReceipt,
      items,
      countsInSpend: !tx.is_internal_transfer,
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
      status: 'pending_bank', // 待对账
      date: receipt.receipt_date,
      month: String(receipt.receipt_date || '').slice(0, 7),
      title: receipt.store_name,
      subtitle: `小票 ${items.length} 件商品 · 等待银行流水对账`,
      amount: Number(receipt.total_amount || 0),
      userId: receipt.user_id,
      userName: profile?.display_name || '成员',
      receiptUserName: profile?.display_name || '成员',
      transaction: null,
      receipt,
      items,
      countsInSpend: true,
      createdAt: receipt.created_at || receipt.receipt_date,
    })
  }

  entries.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date)
    return String(b.createdAt).localeCompare(String(a.createdAt))
  })

  return entries
}

/**
 * 计算首页看板统计数据（严格去重，支持按月份与成员筛选）
 */
export function computeDashboardStats({
  entries = [],
  profiles = [],
  month = '',
  memberFilter = 'all',
}) {
  const monthEntries = month
    ? entries.filter((e) => e.month === month)
    : entries

  const filteredEntries =
    memberFilter === 'all'
      ? monthEntries
      : monthEntries.filter((e) => e.userId === memberFilter)

  let totalSpend = 0
  let transferTotal = 0
  let reconciledCount = 0
  let pendingBankCount = 0
  let missingReceiptCount = 0
  let expenseCount = 0

  for (const entry of filteredEntries) {
    if (entry.status === 'transfer') {
      transferTotal += entry.amount
      continue
    }
    totalSpend += entry.amount
    expenseCount += 1
    if (entry.status === 'reconciled') reconciledCount += 1
    else if (entry.status === 'pending_bank') pendingBankCount += 1
    else if (entry.status === 'missing_receipt') missingReceiptCount += 1
  }

  // 各成员支出对比（基于本月全部非转账支出）
  const memberTotalsMap = new Map()
  for (const p of profiles) {
    memberTotalsMap.set(p.id, {
      id: p.id,
      displayName: p.display_name || '成员',
      amount: 0,
      count: 0,
    })
  }

  let householdMonthTotal = 0
  for (const entry of monthEntries) {
    if (!entry.countsInSpend) continue
    householdMonthTotal += entry.amount
    const existing = memberTotalsMap.get(entry.userId) || {
      id: entry.userId,
      displayName: entry.userName || '成员',
      amount: 0,
      count: 0,
    }
    existing.amount += entry.amount
    existing.count += 1
    memberTotalsMap.set(entry.userId, existing)
  }

  const memberComparison = Array.from(memberTotalsMap.values()).map((m) => ({
    ...m,
    amount: Number(m.amount.toFixed(2)),
    percentage:
      householdMonthTotal > 0
        ? Math.round((m.amount / householdMonthTotal) * 1000) / 10
        : 0,
  }))

  // 超市细分类占比（仅统计当前筛选条件下的有效小票明细，绝不重复）
  const subCatMap = new Map(SUB_CATEGORIES.map((c) => [c, { category: c, amount: 0, count: 0 }]))
  let receiptItemsTotal = 0

  for (const entry of filteredEntries) {
    if (!entry.countsInSpend || !entry.items?.length) continue
    for (const item of entry.items) {
      const cat = SUB_CATEGORIES.includes(item.sub_category)
        ? item.sub_category
        : '其他'
      const price = Number(item.price || 0)
      const bucket = subCatMap.get(cat)
      bucket.amount += price
      bucket.count += 1
      receiptItemsTotal += price
    }
  }

  const subCategoryBreakdown = Array.from(subCatMap.values())
    .map((b) => ({
      ...b,
      amount: Number(b.amount.toFixed(2)),
      percentage:
        receiptItemsTotal > 0
          ? Math.max(0, Math.round((b.amount / receiptItemsTotal) * 1000) / 10)
          : 0,
    }))
    .sort((a, b) => b.amount - a.amount)

  return {
    totalSpend: Number(totalSpend.toFixed(2)),
    householdMonthTotal: Number(householdMonthTotal.toFixed(2)),
    transferTotal: Number(transferTotal.toFixed(2)),
    expenseCount,
    reconciledCount,
    pendingBankCount,
    missingReceiptCount,
    receiptItemsTotal: Number(receiptItemsTotal.toFixed(2)),
    memberComparison,
    subCategoryBreakdown,
  }
}
