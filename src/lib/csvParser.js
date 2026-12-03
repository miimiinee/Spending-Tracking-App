import * as XLSX from 'xlsx'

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
 * 使用 SheetJS (xlsx) 在浏览器解析 .xlsx / .xls Excel 账单为二维字符串矩阵
 */
export function parseExcelBufferToMatrix(arrayBuffer, preferredSheetName = '') {
  const workbook = XLSX.read(arrayBuffer, {
    type: 'array',
    cellDates: true,
    raw: false,
  })

  const sheetNames = workbook.SheetNames || []
  if (sheetNames.length === 0) {
    throw new Error('Excel 文件中未找到工作表')
  }

  const targetName =
    preferredSheetName && sheetNames.includes(preferredSheetName)
      ? preferredSheetName
      : sheetNames[0]
  const worksheet = workbook.Sheets[targetName]
  const rawRows = XLSX.utils.sheet_to_json(worksheet, {
    header: 1,
    defval: '',
    raw: false,
  })

  const matrix = rawRows
    .map((r) =>
      (Array.isArray(r) ? r : []).map((cell) => {
        if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
          const y = cell.getFullYear()
          const m = String(cell.getMonth() + 1).padStart(2, '0')
          const d = String(cell.getDate()).padStart(2, '0')
          return `${y}-${m}-${d}`
        }
        return String(cell ?? '').trim()
      })
    )
    .filter((r) => r.some((cell) => cell !== ''))

  let headerIdx = 0
  for (let i = 0; i < Math.min(10, matrix.length); i += 1) {
    const nonEmpty = matrix[i].filter((c) => c !== '').length
    if (nonEmpty >= 3) {
      headerIdx = i
      break
    }
  }

  return {
    sheetNames,
    activeSheet: targetName,
    matrix: matrix.slice(headerIdx),
  }
}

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
  const debitCol = findCol(['支出', '借方', 'debit', 'withdrawal', 'outflow', 'charge'])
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
  let m = s.match(/(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})/)
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  }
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
  m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2})$/)
  if (m) {
    const year = `20${m[3]}`
    const p1 = Number(m[1])
    const p2 = Number(m[2])
    if (p1 > 12) {
      return `${year}-${String(p2).padStart(2, '0')}-${String(p1).padStart(2, '0')}`
    }
    return `${year}-${String(p1).padStart(2, '0')}-${String(p2).padStart(2, '0')}`
  }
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
 * 判断某笔流水是否为疑似信用卡还款（银行端还款扣款 或 信用卡端还款入账）
 */
export function isSuspectedCcPayment(merchant) {
  const text = String(merchant || '').toLowerCase()
  const ccPaymentKeywords = [
    '信用卡还款',
    '自动还款',
    '还信用卡',
    '账单还款',
    '卡还款',
    'credit card payment',
    'cc payment',
    'card payment',
    'payment thank you',
    'payment received',
    'autopay',
    'direct debit card',
    'amex payment',
    'visa payment',
    'mastercard payment',
    'card epay',
  ]
  return ccPaymentKeywords.some((kw) => text.includes(kw))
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
  ]
  if (transferKeywords.some((kw) => text.includes(kw.toLowerCase()))) {
    return true
  }
  return memberNames.some(
    (name) => name && name.trim().length >= 2 && text.includes(name.trim().toLowerCase())
  )
}

/**
 * 将 CSV / Excel 矩阵转为标准待导入交易列表，支持 银行账户(bank) 与 信用卡(credit_card)
 * 自动区分支出、收入、内部转账、以及信用卡还款（严格防重排除）
 */
export function normalizeCsvRows(
  rows,
  mapping,
  {
    negativeIsExpense = true,
    includeCredits = true,
    memberNames = [],
    accountType = 'bank',
    defaultExpenseCategory = '其他',
    defaultIncomeCategory = '其他收入',
  } = {}
) {
  const results = []
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i]
    const post_date = parseCsvDate(row[mapping.dateCol])
    const merchant = String(row[mapping.merchantCol] || '').trim()
    if (!post_date || !merchant) continue

    let amount = NaN
    let detectedType = 'expense'

    if (mapping.debitCol >= 0 || mapping.creditCol >= 0) {
      const debit =
        mapping.debitCol >= 0 ? parseMoneyNumber(row[mapping.debitCol]) : NaN
      const credit =
        mapping.creditCol >= 0 ? parseMoneyNumber(row[mapping.creditCol]) : NaN

      if (Number.isFinite(debit) && Math.abs(debit) > 0) {
        amount = Math.abs(debit)
        detectedType = 'expense'
      } else if (includeCredits && Number.isFinite(credit) && Math.abs(credit) > 0) {
        amount = Math.abs(credit)
        detectedType = 'income'
      }
    } else if (mapping.amountCol >= 0) {
      const rawAmt = parseMoneyNumber(row[mapping.amountCol])
      if (Number.isFinite(rawAmt) && rawAmt !== 0) {
        if (negativeIsExpense) {
          if (rawAmt < 0) {
            amount = Math.abs(rawAmt)
            detectedType = 'expense'
          } else if (includeCredits) {
            amount = rawAmt
            detectedType = 'income'
          }
        } else {
          if (rawAmt > 0) {
            amount = rawAmt
            detectedType = 'expense'
          } else if (includeCredits) {
            amount = Math.abs(rawAmt)
            detectedType = 'income'
          }
        }
      }
    }

    if (!Number.isFinite(amount) || amount <= 0) continue

    const rawCategory =
      mapping.categoryCol >= 0 ? String(row[mapping.categoryCol] || '').trim() : ''
    const suspectedCcPay = isSuspectedCcPayment(merchant)
    const suspectedTransfer =
      !suspectedCcPay && isSuspectedInternalTransfer(merchant, memberNames)

    const tx_type =
      suspectedCcPay || suspectedTransfer ? 'transfer' : detectedType
    const is_cc_payment = suspectedCcPay

    results.push({
      rowIndex: i,
      post_date,
      merchant,
      amount: Number(amount.toFixed(2)),
      account_type: accountType,
      tx_type,
      category: is_cc_payment
        ? '信用卡还款'
        : tx_type === 'transfer'
        ? '内部转账'
        : rawCategory ||
          (tx_type === 'income' ? defaultIncomeCategory : defaultExpenseCategory),
      is_internal_transfer: tx_type === 'transfer',
      is_cc_payment,
      selected: true,
      notes: '',
    })
  }
  return results
}

export function buildSampleCsvContent(
  partnerName = '另一半',
  accountType = 'bank'
) {
  const today = new Date()
  const fmt = (offsetDays) => {
    const d = new Date(today)
    d.setDate(d.getDate() + offsetDays)
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }

  if (accountType === 'credit_card') {
    return [
      'Post Date,Description,Amount,Category',
      `${fmt(0)},HEMA FRESH SUPERMARKET,-128.50,生鲜食材`,
      `${fmt(-1)},SAMS CLUB WAREHOUSE,-368.00,日用百货`,
      `${fmt(-2)},PAYMENT THANK YOU - AUTOPAY,1500.00,信用卡还款`,
      `${fmt(-3)},STARBUCKS COFFEE,-38.00,零食饮料`,
    ].join('\n')
  }

  return [
    '入账日期,商户名称,金额,分类',
    `${fmt(0)},盒马鲜生门店消费,-128.50,生鲜食材`,
    `${fmt(-1)},自动还款-招商信用卡,-1500.00,信用卡还款`,
    `${fmt(-2)},转账给${partnerName},-500.00,内部转账`,
    `${fmt(-2)},科技公司工资发放,12500.00,工资薪金`,
  ].join('\n')
}
