import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildUnifiedLedger,
  computeDashboardStats,
  findReceiptMatchesForTransaction,
  findTransactionMatchesForReceipt,
} from '../src/lib/reconciliation.js'
import {
  detectCsvColumns,
  normalizeCsvRows,
  parseCSVMatrix,
} from '../src/lib/csvParser.js'

test('情况一：先拍小票后导银行流水，匹配 -1 到 +5 天且金额误差 <= 0.01', () => {
  const receipts = [
    {
      id: 'r1',
      user_id: 'u1',
      store_name: '盒马鲜生',
      receipt_date: '2026-12-01',
      total_amount: 128.5,
      is_reconciled: false,
      matched_transaction_id: null,
    },
    {
      id: 'r2',
      user_id: 'u2',
      store_name: '超时小票',
      receipt_date: '2026-11-20',
      total_amount: 128.5,
      is_reconciled: false,
      matched_transaction_id: null,
    },
  ]

  const tx = {
    post_date: '2026-12-03', // +2 天入账
    amount: 128.5,
    is_internal_transfer: false,
  }

  const matches = findReceiptMatchesForTransaction(tx, receipts)
  assert.equal(matches.length, 1)
  assert.equal(matches[0].receipt.id, 'r1')
  assert.equal(matches[0].dayDiff, 2)
})

test('情况二：先导银行流水后拍小票，匹配 -5 到 +1 天且未关联小票的流水', () => {
  const transactions = [
    {
      id: 't1',
      user_id: 'u1',
      post_date: '2026-12-04',
      merchant: 'COSTCO',
      amount: 368.0,
      is_internal_transfer: false,
      receipt_id: null,
    },
    {
      id: 't2',
      user_id: 'u2',
      post_date: '2026-12-04',
      merchant: '已关联流水',
      amount: 368.0,
      is_internal_transfer: false,
      receipt_id: 'r_old',
    },
  ]

  const receipt = {
    receipt_date: '2026-12-01', // receipt_date - post_date = -3 天，在 [-5, +1] 内
    total_amount: 368.0,
  }

  const matches = findTransactionMatchesForReceipt(receipt, transactions)
  assert.equal(matches.length, 1)
  assert.equal(matches[0].transaction.id, 't1')
  assert.equal(matches[0].dayDiff, -3)
})

test('严格防重统计：已对账记录只计一次金额，内部转账不计入总支出', () => {
  const profiles = [
    { id: 'u1', display_name: '成员A' },
    { id: 'u2', display_name: '成员B' },
  ]
  const receipts = [
    {
      id: 'r1',
      user_id: 'u1',
      store_name: '山姆',
      receipt_date: '2026-12-01',
      total_amount: 200,
      is_reconciled: true,
      matched_transaction_id: 't1',
    },
    {
      id: 'r2',
      user_id: 'u2',
      store_name: '菜市场',
      receipt_date: '2026-12-02',
      total_amount: 50,
      is_reconciled: false,
      matched_transaction_id: null,
    },
  ]
  const receiptItems = [
    { id: 'i1', receipt_id: 'r1', clean_name: '牛肉', price: 150, sub_category: '生鲜食材' },
    { id: 'i2', receipt_id: 'r1', clean_name: '纸巾', price: 50, sub_category: '日用百货' },
    { id: 'i3', receipt_id: 'r2', clean_name: '青菜', price: 50, sub_category: '生鲜食材' },
  ]
  const transactions = [
    {
      id: 't1',
      user_id: 'u1',
      post_date: '2026-12-02',
      merchant: 'SAMS CLUB',
      amount: 200,
      is_internal_transfer: false,
      receipt_id: 'r1',
    },
    {
      id: 't2',
      user_id: 'u1',
      post_date: '2026-12-02',
      merchant: '转账给成员B',
      amount: 1000,
      is_internal_transfer: true,
      receipt_id: null,
    },
    {
      id: 't3',
      user_id: 'u2',
      post_date: '2026-12-03',
      merchant: '地铁出行',
      amount: 20,
      is_internal_transfer: false,
      receipt_id: null,
    },
  ]

  const entries = buildUnifiedLedger({
    transactions,
    receipts,
    receiptItems,
    profiles,
  })
  // t1(已对账)、t2(内部转账)、t3(缺小票)、r2(待对账)，共 4 条（r1 不重复列出）
  assert.equal(entries.length, 4)

  const stats = computeDashboardStats({
    entries,
    profiles,
    month: '2026-12',
    memberFilter: 'all',
  })
  assert.equal(stats.totalSpend, 270) // 200 + 50 + 20，严格去重且排除 1000 内部转账
  assert.equal(stats.transferTotal, 1000)
  assert.equal(stats.reconciledCount, 1)
  assert.equal(stats.pendingBankCount, 1)
  assert.equal(stats.missingReceiptCount, 1)
})

test('CSV 解析与疑似内部转账识别', () => {
  const csv = [
    '入账日期,商户名称,金额',
    '2026-12-01,"盒马鲜生, 门店",-128.50',
    '2026-12-02,转账给小雨,-500.00',
  ].join('\n')

  const matrix = parseCSVMatrix(csv)
  const mapping = detectCsvColumns(matrix[0])
  const rows = normalizeCsvRows(matrix.slice(1), mapping, {
    negativeIsExpense: true,
    memberNames: ['小雨'],
  })

  assert.equal(rows.length, 2)
  assert.equal(rows[0].merchant, '盒马鲜生, 门店')
  assert.equal(rows[0].amount, 128.5)
  assert.equal(rows[0].is_internal_transfer, false)
  assert.equal(rows[1].is_internal_transfer, true)
})
