import {
  DEFAULT_GEMINI_MODEL,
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

/**
 * 将手机拍摄的大尺寸图片压缩为适合 Gemini Vision 识别的 JPEG base64
 */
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

function normalizeCategory(raw) {
  if (SUB_CATEGORIES.includes(raw)) return raw
  const text = String(raw || '').toLowerCase()
  if (/生鲜|肉|菜|果|蛋|奶|鱼|海鲜|fresh|produce|meat|dairy|veg/.test(text)) {
    return '生鲜食材'
  }
  if (/零食|饮料|酒|水|茶|咖啡|甜|饼|snack|drink|beverage|candy/.test(text)) {
    return '零食饮料'
  }
  if (/日用|百货|纸|洗|清洁|牙|巾|household|clean|paper|toilet/.test(text)) {
    return '日用百货'
  }
  if (/调味|干货|油|盐|酱|醋|米|面|粮|spice|sauce|oil|grain|dry/.test(text)) {
    return '调味干货'
  }
  return '其他'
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

/**
 * 调用 Gemini API 识别超市小票图片，返回严格结构化商品明细
 */
export async function analyzeReceiptWithGemini({ base64, mimeType }) {
  const apiKey = getStoredGeminiKey()
  if (!apiKey) {
    throw new Error('请先在「设置」页面填入你的 Gemini API Key')
  }

  const model = getStoredGeminiModel()
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`

  const prompt = `你是一个专业的家庭智能记账小票解析助手。请仔细识别这张超市/商店购物小票图片，提取消费信息，并严格按照 JSON 格式返回，不要输出任何额外解释文字。

要求：
1. store_name: 提取商店/超市名称（如识别不出请填 "超市消费"）。
2. receipt_date: 提取小票日期，格式必须为 YYYY-MM-DD（如果小票年份不明确，结合最近日期合理推断；若完全看不出则返回 "${getTodayISO()}"）。
3. total_amount: 提取实付总金额（数字类型，保留两位小数，如 128.50；如有折扣/税费，优先取最终实付 Total）。
4. raw_text: 提取小票主要原始识别文本摘要。
5. items: 商品数组，每一行商品包含：
   - item_name: 小票上的原始商品名或英文/缩写（例如 "ORG BNNAS" 或 "海天酱油500ML"）
   - clean_name: 将缩写翻译或整理成通俗易懂的中文名称（例如 "有机香蕉" 或 "海天酱油 500ml"）
   - price: 该行商品金额（数字类型，保留两位小数；如果是折扣行可为负数）
   - sub_category: 必须严格属于以下 5 个子分类之一：["生鲜食材", "零食饮料", "日用百货", "调味干货", "其他"]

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
      "sub_category": "生鲜食材"
    }
  ]
}`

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
      // ignore json parse failure
    }
    throw new Error(errMsg)
  }

  const data = await res.json()
  const rawContent =
    data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || ''

  if (!rawContent) {
    throw new Error('Gemini 未返回识别结果，请换一张更清晰的小票重试')
  }

  const parsed = extractJsonPayload(rawContent)
  const items = Array.isArray(parsed.items)
    ? parsed.items.map((item, idx) => ({
        tempId: `${Date.now()}_${idx}`,
        item_name: String(item.item_name || item.clean_name || `商品 ${idx + 1}`).trim(),
        clean_name: String(item.clean_name || item.item_name || `商品 ${idx + 1}`).trim(),
        price: Number(Number(item.price || 0).toFixed(2)),
        sub_category: normalizeCategory(item.sub_category),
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
