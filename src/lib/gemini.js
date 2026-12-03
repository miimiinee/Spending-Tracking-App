import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_INCOME_CATEGORIES,
  STORAGE_KEYS,
  SUB_CATEGORIES,
  getTodayISO,
} from './constants'

export function getStoredGeminiKey() {
  return localStorage.getItem(STORAGE_KEYS.GEMINI_API_KEY)?.trim() || ''
}

export function setStoredGeminiKey(key) {
  const clean = key.trim()
  if (clean) {
    localStorage.setItem(STORAGE_KEYS.GEMINI_API_KEY, clean)
  } else {
    localStorage.removeItem(STORAGE_KEYS.GEMINI_API_KEY)
  }
}

export function getStoredGeminiModel() {
  return (
    localStorage.getItem(STORAGE_KEYS.GEMINI_MODEL)?.trim() ||
    DEFAULT_GEMINI_MODEL
  )
}

export function setStoredGeminiModel(model) {
  const clean = model.trim() || DEFAULT_GEMINI_MODEL
  localStorage.setItem(STORAGE_KEYS.GEMINI_MODEL, clean)
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('读取文件失败'))
    reader.onload = () => {
      const dataUrl = String(reader.result || '')
      const base64 = dataUrl.split(',')[1] || ''
      resolve({ base64, mimeType: file.type || 'application/octet-stream' })
    }
    reader.readAsDataURL(file)
  })
}

export async function compressImageToBase64(file, maxEdge = 1600, quality = 0.84) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('读取图片文件失败'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('图片格式无法解析'))
      img.onload = () => {
        let { width, height } = img
        if (width > maxEdge || height > maxEdge) {
          if (width >= height) {
            height = Math.round((height * maxEdge) / width)
            width = maxEdge
          } else {
            width = Math.round((width * maxEdge) / height)
            height = maxEdge
          }
        }

        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('浏览器不支持图片处理画布'))
          return
        }
        ctx.drawImage(img, 0, 0, width, height)
        const dataUrl = canvas.toDataURL('image/jpeg', quality)
        const base64 = dataUrl.split(',')[1]
        resolve({ base64, mimeType: 'image/jpeg', previewUrl: dataUrl })
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  })
}

function normalizeCategory(raw, allowedCategories = SUB_CATEGORIES) {
  if (allowedCategories.includes(raw)) return raw
  const text = String(raw || '').toLowerCase()
  if (/生鲜|肉|菜|果|蛋|奶|鱼|海鲜|fresh|produce|meat|dairy|veg/.test(text)) {
    return allowedCategories.includes('生鲜食材') ? '生鲜食材' : allowedCategories[0] || '其他'
  }
  if (/零食|饮料|酒|水|茶|咖啡|甜|饼|snack|drink|beverage|candy/.test(text)) {
    return allowedCategories.includes('零食饮料') ? '零食饮料' : allowedCategories[0] || '其他'
  }
  if (/日用|百货|纸|洗|清洁|牙|巾|household|clean|paper|toilet/.test(text)) {
    return allowedCategories.includes('日用百货') ? '日用百货' : allowedCategories[0] || '其他'
  }
  if (/调味|干货|油|盐|酱|醋|米|面|粮|spice|sauce|oil|grain|dry/.test(text)) {
    return allowedCategories.includes('调味干货') ? '调味干货' : allowedCategories[0] || '其他'
  }
  if (/餐|饭|外食|餐厅|dining|restaurant|food|meal/.test(text) && allowedCategories.includes('餐饮美食')) {
    return '餐饮美食'
  }
  if (/车|油|地铁|打车|交通|uber|transit|gas|fuel/.test(text) && allowedCategories.includes('交通出行')) {
    return '交通出行'
  }
  return allowedCategories.includes('其他') ? '其他' : allowedCategories[0] || '其他'
}

function normalizeDate(raw) {
  const str = String(raw || '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str
  const m = str.match(/(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})/)
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  }
  return getTodayISO()
}

function extractJsonPayload(text) {
  const trimmed = String(text || '').trim()
  try {
    return JSON.parse(trimmed)
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
    if (fenced) {
      return JSON.parse(fenced[1].trim())
    }
    const firstBrace = trimmed.indexOf('{')
    const lastBrace = trimmed.lastIndexOf('}')
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1))
    }
    throw new Error('Gemini 返回的数据不是有效的 JSON 格式')
  }
}

async function callGeminiWithInlineData({ prompt, base64, mimeType }) {
  const apiKey = getStoredGeminiKey()
  if (!apiKey) {
    throw new Error('请先在「设置」页面填入你的 Gemini API Key')
  }

  const model = getStoredGeminiModel()
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`

  const body = {
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inline_data: {
              mime_type: mimeType,
              data: base64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
    },
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    let errMsg = `Gemini 请求失败 (${res.status})`
    try {
      const errJson = await res.json()
      errMsg = errJson?.error?.message || errMsg
    } catch {
      // ignore
    }
    throw new Error(errMsg)
  }

  const data = await res.json()
  const rawContent =
    data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || ''

  if (!rawContent) {
    throw new Error('Gemini 未返回识别结果，请换一个更清晰的文件重试')
  }

  return extractJsonPayload(rawContent)
}

export async function analyzeReceiptWithGemini({
  base64,
  mimeType,
  expenseCategories = SUB_CATEGORIES,
}) {
  const activeCategories =
    expenseCategories && expenseCategories.length > 0
      ? expenseCategories
      : SUB_CATEGORIES

  const prompt = `你是一个专业的家庭智能记账小票解析助手。请仔细识别这张超市/商店购物小票图片，提取消费信息，并严格按照 JSON 格式返回，不要输出任何额外解释文字。

要求：
1. store_name: 提取商店/超市名称（如识别不出请填 "超市消费"）。
2. receipt_date: 提取小票日期，格式必须为 YYYY-MM-DD（如果小票年份不明确，结合最近日期合理推断；若完全看不出则返回 "${getTodayISO()}"）。
3. total_amount: 提取实付总金额（数字类型，保留两位小数，如 128.50；如有折扣/税费，优先取最终实付 Total）。
4. raw_text: 提取小票主要原始识别文本摘要。
5. items: 商品数组，每一行商品包含：
   - item_name: 小票上的原始商品名或英文/缩写
   - clean_name: 将缩写翻译或整理成通俗易懂的中文名称
   - price: 该行商品金额（数字类型，保留两位小数）
   - sub_category: 必须严格属于以下分类之一：${JSON.stringify(activeCategories)}

严格返回如下 JSON 结构：
{
  "store_name": "string",
  "receipt_date": "YYYY-MM-DD",
  "total_amount": 0.00,
  "raw_text": "string",
  "items": [
    {
      "item_name": "string",
      "clean_name": "string",
      "price": 0.00,
      "sub_category": "${activeCategories[0]}"
    }
  ]
}`

  const parsed = await callGeminiWithInlineData({ prompt, base64, mimeType })
  const items = Array.isArray(parsed.items)
    ? parsed.items.map((item, idx) => ({
        tempId: `${Date.now()}_${idx}`,
        item_name: String(item.item_name || item.clean_name || `商品 ${idx + 1}`).trim(),
        clean_name: String(item.clean_name || item.item_name || `商品 ${idx + 1}`).trim(),
        price: Number(Number(item.price || 0).toFixed(2)),
        sub_category: normalizeCategory(item.sub_category, activeCategories),
        notes: '',
      }))
    : []

  const itemsSum = Number(
    items.reduce((acc, it) => acc + (Number(it.price) || 0), 0).toFixed(2)
  )
  const parsedTotal = Number(parsed.total_amount)

  return {
    store_name: String(parsed.store_name || '超市消费').trim(),
    receipt_date: normalizeDate(parsed.receipt_date),
    total_amount:
      Number.isFinite(parsedTotal) && parsedTotal > 0
        ? Number(parsedTotal.toFixed(2))
        : itemsSum,
    raw_text: String(parsed.raw_text || '').trim(),
    items,
  }
}

/**
 * 调用 Gemini API 解析银行账户或信用卡 PDF 对账单，忽略页眉页脚与余额，精准识别信用卡还款以防重复计账
 */
export async function analyzePdfStatementWithGemini({
  base64,
  mimeType = 'application/pdf',
  accountType = 'bank',
  memberNames = [],
  expenseCategories = DEFAULT_EXPENSE_CATEGORIES,
  incomeCategories = DEFAULT_INCOME_CATEGORIES,
}) {
  const expCats =
    expenseCategories.length > 0 ? expenseCategories : DEFAULT_EXPENSE_CATEGORIES
  const incCats =
    incomeCategories.length > 0 ? incomeCategories : DEFAULT_INCOME_CATEGORIES

  const accountHint =
    accountType === 'credit_card'
      ? '这是一份【信用卡（Credit Card）】月结账单：刷卡消费请标为 "expense"；商户退款/返现可标为 "income"；而还信用卡账单的还款入账（如 Payment Thank You、Autopay、自动还款、Payment Received）必须标为 tx_type="transfer" 且 is_cc_payment=true，以防与银行端扣款重复计账！'
      : '这是一份【银行储蓄/支票账户（Bank Account）】对账单：日常消费扣款标为 "expense"；工资/External收款标为 "income"；向家庭成员的转账标为 "transfer"；向信用卡还款的扣款（如 信用卡还款、Credit Card Payment、Visa/Mastercard/Amex Payment）必须标为 tx_type="transfer" 且 is_cc_payment=true，以防与信用卡消费重复计账！'

  const prompt = `你是一个专业的家庭账单 PDF 解析助手。${accountHint}

要求：
1. 必须忽略页眉、页脚、声明文字、账户总览、期初/期末余额（Opening/Closing/Previous/New Balance）、最低还款额，以及每行自带的余额列。
2. 针对每一笔真实交易提取：
   - post_date: 交易或入账日期，格式 YYYY-MM-DD
   - merchant: 商户名称或交易摘要
   - amount: 交易金额（始终返回正数，保留两位小数）
   - tx_type: "expense" | "income" | "transfer"
   - is_cc_payment: 布尔值，若该笔交易是信用卡还款扣款或信用卡还款入账，请设为 true（同时 tx_type 必须为 "transfer"）；否则为 false。
   - category: 若 is_cc_payment=true 填 "信用卡还款"；若普通内部转账填 "内部转账"；若为 expense 从 ${JSON.stringify(expCats)} 选；若为 income 从 ${JSON.stringify(incCats)} 选。
   - 家庭成员参考名称（互相转账应标为 transfer）：${JSON.stringify(memberNames)}

严格返回 JSON：
{
  "issuer_name": "string",
  "transactions": [
    {
      "post_date": "YYYY-MM-DD",
      "merchant": "string",
      "amount": 0.00,
      "tx_type": "expense",
      "is_cc_payment": false,
      "category": "${expCats[0]}"
    }
  ]
}`

  const parsed = await callGeminiWithInlineData({ prompt, base64, mimeType })
  const list = Array.isArray(parsed.transactions) ? parsed.transactions : []

  return list
    .map((tx, idx) => {
      const amount = Math.abs(Number(tx.amount || 0))
      const isCcPay = Boolean(tx.is_cc_payment)
      const rawType = String(tx.tx_type || 'expense').toLowerCase()
      const tx_type = isCcPay
        ? 'transfer'
        : ['expense', 'income', 'transfer'].includes(rawType)
        ? rawType
        : 'expense'

      let category = String(tx.category || '').trim()
      if (isCcPay) {
        category = '信用卡还款'
      } else if (tx_type === 'transfer') {
        category = '内部转账'
      } else if (tx_type === 'income') {
        category = incCats.includes(category) ? category : incCats[0] || '其他收入'
      } else {
        category = normalizeCategory(category, expCats)
      }

      return {
        rowIndex: idx,
        post_date: normalizeDate(tx.post_date),
        merchant: String(tx.merchant || '银行交易').trim(),
        amount: Number(amount.toFixed(2)),
        account_type: accountType,
        tx_type,
        category,
        is_internal_transfer: tx_type === 'transfer',
        is_cc_payment: isCcPay,
        selected: Number.isFinite(amount) && amount > 0,
        notes: parsed.issuer_name ? `PDF导入 · ${parsed.issuer_name}` : 'PDF导入',
      }
    })
    .filter((tx) => tx.amount > 0 && tx.merchant)
}
