/**
 * RFC-4180 风格 CSV 解析器，兼容 UTF-8 BOM、引号包裹逗号与 CRLF 换行
 */
export function parseCSVMatrix(text) {
  const cleanText = String(text || '').replace(/^\uFEFF/, '')
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i]
    const next = cleanText[i + 1]

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"'
        i += 1
      } else if (ch === '"') {
        inQuotes = false
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field.trim())
      field = ''
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim())
      if (row.some((c) => c !== '')) rows.push(row)
      row = []
      field = ''
      i += 1
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim())
      if (row.some((c) => c !== '')) rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }

  row.push(field.trim())
  if (row.some((c) => c !== '')) rows.push(row)
  return rows
}

/**
 * 尝试自动识别常见中英文银行对账单表头列索引
 */
export function detectCsvColumns(headers) {
  const lower = headers.map((h) => String(h || '').toLowerCase().trim())

  const findCol = (patterns) =>
    lower.findIndex((h) => patterns.some((p) => h.includes(p)))

  const dateCol = findCol([
    '入账日期',
    '交易日期',
    '记账日期',
    '日期',
    'post date',
    'posted date',
    'transaction date',
    'date',
  ])
  const merchantCol = findCol([
    '商户',
    '对方户名',
    '交易对方',
    '摘要',
    '描述',
    '附言',
    'merchant',
    'description',
    'payee',
    'narrative',
    'details',
  ])
  const amountCol = findCol([
    '金额',
    '交易金额',
    '实付',
    'amount',
    'value',
  ])
  const debitCol = findCol(['支出', '借方', 'debit', 'withdrawal', 'outflow'])
  const creditCol = findCol(['收入', '贷方', 'credit', 'deposit', 'inflow'])
  const categoryCol = findCol(['分类', '类别', '交易类型', 'category', 'type'])

  return {
    dateCol: dateCol >= 0 ? dateCol : 0,
    merchantCol: merchantCol >= 0 ? merchantCol : Math.min(1, headers.length - 1),
    amountCol,
    debitCol,
    creditCol,
    categoryCol,
  }
}

export function parseCsvDate(raw) {
  const s = String(raw || '').trim()
  if (!s) return ''
  // YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD
  let m = s.match(/(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})/)
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  }
  // DD/MM/YYYY or MM/DD/YYYY -> prefer DD/MM/YYYY when first > 12, else standard Date fallback
  m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/)
  if (m) {
    const p1 = Number(m[1])
    const p2 = Number(m[2])
    const year = m[3]
    if (p1 > 12) {
      return `${year}-${String(p2).padStart(2, '0')}-${String(p1).padStart(2, '0')}`
    }
    return `${year}-${String(p1).padStart(2, '0')}-${String(p2).padStart(2, '0')}`
  }
  // YYYYMMDD
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/)
  if (m) {
    return `${m[1]}-${m[2]}-${m[3]}`
  }
  return ''
}

export function parseMoneyNumber(raw) {
  const cleaned = String(raw || '')
    .replace(/[¥$€£,\s]/g, '')
    .replace(/^\((.*)\)$/, '-$1')
    .trim()
  if (!cleaned) return NaN
  const num = Number(cleaned)
  return Number.isFinite(num) ? num : NaN
}

/**
 * 判断某笔流水是否疑似夫妻/双人内部互转
 */
export function isSuspectedInternalTransfer(merchant, memberNames = []) {
  const text = String(merchant || '').toLowerCase()
  const transferKeywords = [
    '内部转账',
    '转账',
    '亲属卡',
    'transfer',
    'e-transfer',
    'payid',
    'zelle',
    'venmo',
    '还款',
  ]
  if (transferKeywords.some((kw) => text.includes(kw.toLowerCase()))) {
    return true
  }
  return memberNames.some(
    (name) => name && name.trim().length >= 2 && text.includes(name.trim().toLowerCase())
  )
}

/**
 * 根据列映射将 CSV 矩阵转为标准待导入交易列表
 * 默认识别支出（正数保存支出金额；若银行导出为负数支出如 -85.40，自动转为正数支出 85.40）
 */
export function normalizeCsvRows(
  rows,
  mapping,
  { negativeIsExpense = true, includeCredits = false, memberNames = [] } = {}
) {
  const results = []
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i]
    const post_date = parseCsvDate(row[mapping.dateCol])
    const merchant = String(row[mapping.merchantCol] || '').trim()
    if (!post_date || !merchant) continue

    let expenseAmount = NaN
    if (mapping.debitCol >= 0) {
      const debit = parseMoneyNumber(row[mapping.debitCol])
      const credit =
        mapping.creditCol >= 0 ? parseMoneyNumber(row[mapping.creditCol]) : NaN
      if (Number.isFinite(debit) && Math.abs(debit) > 0) {
        expenseAmount = Math.abs(debit)
      } else if (includeCredits && Number.isFinite(credit) && Math.abs(credit) > 0) {
        expenseAmount = Math.abs(credit)
      }
    } else if (mapping.amountCol >= 0) {
      const rawAmt = parseMoneyNumber(row[mapping.amountCol])
      if (Number.isFinite(rawAmt) && rawAmt !== 0) {
        if (negativeIsExpense) {
          if (rawAmt < 0) {
            expenseAmount = Math.abs(rawAmt)
          } else if (includeCredits) {
            expenseAmount = rawAmt
          }
        } else {
          if (rawAmt > 0) {
            expenseAmount = rawAmt
          } else if (includeCredits) {
            expenseAmount = Math.abs(rawAmt)
          }
        }
      }
    }

    if (!Number.isFinite(expenseAmount) || expenseAmount <= 0) continue

    const rawCategory =
      mapping.categoryCol >= 0 ? String(row[mapping.categoryCol] || '').trim() : ''
    const suspectedTransfer = isSuspectedInternalTransfer(merchant, memberNames)

    results.push({
      rowIndex: i,
      post_date,
      merchant,
      amount: Number(expenseAmount.toFixed(2)),
      category: suspectedTransfer ? '内部转账' : rawCategory || '银行消费',
      is_internal_transfer: suspectedTransfer,
      selected: true,
    })
  }
  return results
}

export function buildSampleCsvContent(partnerName = '另一半') {
  const today = new Date()
  const fmt = (offsetDays) => {
    const d = new Date(today)
    d.setDate(d.getDate() + offsetDays)
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }

  return [
    '入账日期,商户名称,金额,分类',
    `${fmt(0)},盒马鲜生门店消费,-128.50,超市生鲜`,
    `${fmt(-1)},山姆会员商店,-368.00,超市百货`,
    `${fmt(-2)},转账给${partnerName},-500.00,内部转账`,
    `${fmt(-3)},星巴克咖啡,-38.00,餐饮饮品`,
  ].join('\n')
}
