# 双人智账 · 家庭智能记账 (Household Smart Ledger)

一款专为伴侣/夫妻设计的 **Mobile-first 响应式家庭智能记账 Web 应用**（支持添加到手机主屏幕 PWA），采用 **React + Tailwind CSS** 构建，后端认证、实时同步与持久化直接连接 **Supabase**，并集成 **Gemini Vision API** 进行小票 AI 识别与细分类。

## 核心功能

1. **双人共享与实时同步**
   - 邮箱密码注册/登录（Supabase Auth）。
   - 创建“家庭账本”自动生成 **6 位专属邀请码**，另一半输入邀请码即可加入并实时同步所有数据（Supabase Realtime）。
   - 每笔交易与小票记录操作人（付款人 / 上传人），支持按「家庭总计」或单个成员筛选统计。

2. **AI 拍小票识别与确认页**
   - 手机拍照 / 相册上传超市小票，调用浏览器端配置的 Gemini API Key（仅存 `localStorage`，不硬编码）。
   - 返回严格 JSON：提取店名、日期、总价，将商品缩写翻译成易懂中文名称，并自动归类至：
     `生鲜食材`、`零食饮料`、`日用百货`、`调味干货`、`其他`。
   - 识别后进入确认页，支持修改任意商品名、分类、价格与总金额。

3. **银行流水 CSV 导入与双向自动防重对账**
   - 自动解析中英文银行对账单 CSV，支持一键将双方互转标记为 **Internal Transfer（内部转账）**（不计入总支出）。
   - **情况一（先拍小票，后导银行流水）**：匹配 `is_reconciled = false`、金额误差 `<= 0.01`、入账日期与小票日期相差 `-1 ~ +5` 天的小票并自动绑定。
   - **情况二（先导银行流水，后拍小票）**：匹配 `receipt_id IS NULL`、金额误差 `<= 0.01`、小票日期与入账日期相差 `-5 ~ +1` 天的流水并自动挂载。
   - **多笔同金额疑似匹配**：提供可视化单选/下拉框供手动确认关联。

4. **首页看板与明细列表**
   - 严格去重计算本月家庭总支出（已对账小票与流水只计算一次金额）。
   - 双人支出对比进度条 + 超市细分类环形占比图。
   - 账单明细清晰展示「已对账 ✓」「待对账」「缺小票」「内部转账」徽章，点击带小票记录可展开查看逐行商品与分类。

---

## 快速部署与运行指南

### 1. 初始化 Supabase 数据库
1. 登录 [Supabase Dashboard](https://supabase.com/) 并创建项目。
2. 打开左侧 **SQL Editor**，将 [`supabase/schema.sql`](./supabase/schema.sql) 全部内容粘贴并执行。
   - 将创建 `households`、`profiles`、`receipts`、`receipt_items`、`transactions` 五张表、RLS 安全策略、防重绑定 RPC 函数与 Realtime 同步。

### 2. 配置环境变量（可选，也可直接在网页登录页填写）
复制 `.env.example` 为 `.env` 并填入你的 Supabase 项目信息：

```bash
cp .env.example .env
```

```env
VITE_SUPABASE_URL=https://你的项目ID.supabase.co
VITE_SUPABASE_ANON_KEY=你的_ANON_KEY
```

### 3. 安装依赖并启动开发服务器
确保本机已安装 Node.js (>= 18)：

```bash
npm install
npm run dev
```

### 4. 运行核心对账单元测试
```bash
node --test tests/reconciliation.test.mjs
```

### 5. 生产构建
```bash
npm run build
```
可将 `dist/` 直接部署到 Vercel、Netlify 或 Cloudflare Pages，并在手机浏览器打开后选择「添加到主屏幕」。
