import React, { useState } from 'react'
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Home,
  Key,
  LogOut,
  RefreshCw,
  Smartphone,
  UserCheck,
} from 'lucide-react'
import { useLedger } from '../context/LedgerContext'
import {
  DEFAULT_GEMINI_MODEL,
  STORAGE_KEYS,
} from '../lib/constants'
import {
  getStoredGeminiKey,
  getStoredGeminiModel,
  setStoredGeminiKey,
  setStoredGeminiModel,
} from '../lib/gemini'

export function SettingsView() {
  const {
    user,
    profile,
    household,
    members,
    updateDisplayName,
    regenerateInviteCode,
    signOut,
    showToast,
  } = useLedger()

  const [displayName, setDisplayName] = useState(profile?.display_name || '')
  const [geminiKey, setGeminiKey] = useState(getStoredGeminiKey())
  const [geminiModel, setGeminiModel] = useState(getStoredGeminiModel())
  const [showKey, setShowKey] = useState(false)
  const [currencySymbol, setCurrencySymbol] = useState(
    localStorage.getItem(STORAGE_KEYS.CURRENCY_SYMBOL) || '¥'
  )
  const [copied, setCopied] = useState(false)
  const [savingName, setSavingName] = useState(false)

  const handleCopyInvite = async () => {
    if (!household?.invite_code) return
    try {
      await navigator.clipboard.writeText(household.invite_code)
      setCopied(true)
      showToast(`邀请码 ${household.invite_code} 已复制`)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      showToast('请手动长按复制邀请码', 'info')
    }
  }

  const handleSaveProfile = async (e) => {
    e.preventDefault()
    setSavingName(true)
    try {
      await updateDisplayName(displayName)
    } catch (err) {
      showToast(err.message || '更新昵称失败', 'error')
    } finally {
      setSavingName(false)
    }
  }

  const handleSaveGemini = (e) => {
    e.preventDefault()
    setStoredGeminiKey(geminiKey)
    setStoredGeminiModel(geminiModel)
    showToast('Gemini API 配置已保存到本机浏览器')
  }

  const handleCurrencyChange = (nextSymbol) => {
    setCurrencySymbol(nextSymbol)
    localStorage.setItem(STORAGE_KEYS.CURRENCY_SYMBOL, nextSymbol)
    showToast(`显示货币已切换为 ${nextSymbol}`)
  }

  return (
    <div className="space-y-4">
      {/* 家庭账本与双人邀请码 */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-soft">
        <div className="mb-3 flex items-center gap-2">
          <Home className="h-4 w-4 text-emerald-600" />
          <h2 className="text-sm font-bold text-slate-900">
            双人共享家庭账本
          </h2>
        </div>

        <div className="rounded-2xl bg-emerald-50/70 p-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs text-emerald-700">当前账本</div>
              <div className="text-base font-bold text-slate-900">
                {household?.name}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-emerald-700">6 位共享邀请码</div>
              <div className="font-mono text-xl font-extrabold tracking-widest text-emerald-800">
                {household?.invite_code}
              </div>
            </div>
          </div>

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={handleCopyInvite}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? '已复制邀请码' : '复制邀请码发给另一半'}
            </button>
            <button
              type="button"
              onClick={regenerateInviteCode}
              className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新
            </button>
          </div>
        </div>

        {/* 家庭成员列表 */}
        <div className="mt-4">
          <div className="mb-2 text-xs font-semibold text-slate-600">
            已加入成员（{members.length} / 2）
          </div>
          <div className="space-y-2">
            {members.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between rounded-2xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 font-bold text-emerald-700">
                    {m.display_name?.slice(0, 1)}
                  </span>
                  <div>
                    <div className="font-semibold text-slate-900">
                      {m.display_name}
                      {m.id === user?.id && (
                        <span className="ml-1.5 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-600">
                          我
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <UserCheck className="h-4 w-4 text-emerald-600" />
              </div>
            ))}
            {members.length < 2 && (
              <div className="rounded-2xl border border-dashed border-slate-200 px-3.5 py-3 text-center text-xs text-slate-400">
                等待另一半注册并输入邀请码{' '}
                <span className="font-mono font-bold text-slate-600">
                  {household?.invite_code}
                </span>{' '}
                加入
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 个人昵称设置 */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-soft"
      >
        <h3 className="mb-3 text-sm font-bold text-slate-900">我的成员信息</h3>
        <p className="mb-3 text-xs text-slate-500">登录邮箱：{user?.email}</p>
        <div className="flex gap-2">
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="你的显示名称"
            className="flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={savingName}
            className="rounded-2xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {savingName ? '保存中' : '保存昵称'}
          </button>
        </div>
      </form>

      {/* Gemini API Key 本地配置 */}
      <form
        onSubmit={handleSaveGemini}
        className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-soft"
      >
        <div className="mb-2 flex items-center gap-2">
          <Key className="h-4 w-4 text-amber-600" />
          <h3 className="text-sm font-bold text-slate-900">
            Gemini AI 小票识别配置
          </h3>
        </div>
        <p className="mb-3 text-xs leading-relaxed text-slate-500">
          API Key 仅存储在当前设备的浏览器{' '}
          <code className="rounded bg-slate-100 px-1">localStorage</code>{' '}
          中，绝不会上传至服务器或硬编码在代码中。
        </p>

        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Gemini API Key
            </label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder="AIzaSy..."
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pl-3.5 pr-10 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
              >
                {showKey ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              识别模型
            </label>
            <select
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
            >
              <option value={DEFAULT_GEMINI_MODEL}>
                gemini-2.5-flash（推荐 · 速度快成本低）
              </option>
              <option value="gemini-2.5-pro">
                gemini-2.5-pro（复杂长小票高精度）
              </option>
              <option value="gemini-2.0-flash">gemini-2.0-flash</option>
            </select>
          </div>

          <button
            type="submit"
            className="w-full rounded-2xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
          >
            保存 Gemini 本地配置
          </button>
        </div>
      </form>

      {/* 货币符号 & 添加到主屏幕提示 */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-soft">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-sm font-bold text-slate-900">显示货币符号</span>
          <div className="flex gap-1.5">
            {['¥', '$', 'NZ$', 'A$', '€'].map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => handleCurrencyChange(sym)}
                className={`rounded-xl px-2.5 py-1 text-xs font-bold transition ${
                  currencySymbol === sym
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {sym}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-2xl bg-slate-50 p-3 text-xs text-slate-600">
          <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            <strong>添加到手机主屏幕：</strong>iPhone 请用 Safari
            点击底部分享按钮 →「添加到主屏幕」；Android Chrome
            点击右上角菜单 →「安装应用」，即可像原生 App 一样全屏记账。
          </span>
        </div>
      </div>

      {/* 退出登录 */}
      <button
        type="button"
        onClick={signOut}
        className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-white py-3 text-xs font-bold text-rose-600 hover:bg-rose-50"
      >
        <LogOut className="h-4 w-4" />
        退出当前账号
      </button>
    </div>
  )
}
