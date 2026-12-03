import React, { useState } from 'react'
import {
  Wallet,
  Mail,
  Lock,
  User,
  Database,
  ArrowRight,
  Sparkles,
  CheckCircle2,
} from 'lucide-react'
import { useLedger } from '../context/LedgerContext'
import { saveLocalSupabaseConfig } from '../lib/supabase'

export function AuthView() {
  const { supabaseConfig, reloadSupabaseConfig, signIn, signUp, showToast } =
    useLedger()

  const [mode, setMode] = useState('login') // 'login' | 'register'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // 当未配置 .env 时的本地连接配置表单
  const [sbUrl, setSbUrl] = useState(supabaseConfig.url || '')
  const [sbKey, setSbKey] = useState(supabaseConfig.anonKey || '')
  const [showSbConfig, setShowSbConfig] = useState(!supabaseConfig.isConfigured)

  const handleSaveSupabase = (e) => {
    e.preventDefault()
    if (!sbUrl.trim().startsWith('https://') || !sbKey.trim()) {
      setError('请输入有效的 Supabase Project URL 和 Anon Key')
      return
    }
    saveLocalSupabaseConfig(sbUrl, sbKey)
    reloadSupabaseConfig()
    setShowSbConfig(false)
    setError('')
    showToast('Supabase 连接已保存')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setNotice('')
    setLoading(true)

    try {
      if (mode === 'login') {
        await signIn(email, password)
      } else {
        const res = await signUp(email, password, displayName)
        if (!res.session) {
          setNotice(
            '注册成功！请检查邮箱中的验证链接（若 Supabase 关闭了邮件确认，可直接点击登录）。'
          )
          setMode('login')
        }
      }
    } catch (err) {
      setError(err.message || '操作失败，请检查账号密码')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50 via-slate-50 to-slate-100 px-4 py-8 safe-top">
      <div className="mx-auto max-w-md space-y-5">
        {/* 顶部品牌区 */}
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-card">
            <Wallet className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            双人智账
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            AI 超市小票识别 · 银行流水双向防重对账
          </p>
        </div>

        {/* Supabase 未配置提示 */}
        {(!supabaseConfig.isConfigured || showSbConfig) && (
          <form
            onSubmit={handleSaveSupabase}
            className="rounded-3xl border border-amber-200 bg-white p-5 shadow-card"
          >
            <div className="mb-3 flex items-center gap-2 text-amber-800">
              <Database className="h-5 w-5 text-amber-600" />
              <h2 className="text-sm font-semibold">连接你的 Supabase 后端</h2>
            </div>
            <p className="mb-4 text-xs leading-relaxed text-slate-600">
              请先在 Supabase SQL Editor 执行{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">
                supabase/schema.sql
              </code>
              ，再将项目 URL 与 Anon Key 填入下方（或写入{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">
                .env
              </code>
              ）。
            </p>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Supabase URL
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://xxxxx.supabase.co"
                  value={sbUrl}
                  onChange={(e) => setSbUrl(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Supabase Anon Key
                </label>
                <input
                  type="password"
                  required
                  placeholder="eyJhbGciOi..."
                  value={sbKey}
                  onChange={(e) => setSbKey(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-amber-600 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-700"
                >
                  保存连接配置
                </button>
                {supabaseConfig.isConfigured && (
                  <button
                    type="button"
                    onClick={() => setShowSbConfig(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-600"
                  >
                    取消
                  </button>
                )}
              </div>
            </div>
          </form>
        )}

        {/* 登录 / 注册表单 */}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
          <div className="mb-5 grid grid-cols-2 rounded-2xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login')
                setError('')
              }}
              className={`rounded-xl py-2 text-sm font-semibold transition ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              邮箱登录
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register')
                setError('')
              }}
              className={`rounded-xl py-2 text-sm font-semibold transition ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              注册账号
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {error}
            </div>
          )}

          {notice && (
            <div className="mb-4 flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  你的昵称（将显示在每笔支出上）
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    placeholder="例如：阿明 / 小雨"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                电子邮箱
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  required
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                密码
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="至少 6 位密码"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !supabaseConfig.isConfigured}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading
                ? '处理中...'
                : mode === 'login'
                ? '登录家庭账本'
                : '创建账号'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {supabaseConfig.isConfigured && !supabaseConfig.fromEnv && (
            <button
              type="button"
              onClick={() => setShowSbConfig((v) => !v)}
              className="mt-4 w-full text-center text-xs text-slate-400 underline hover:text-slate-600"
            >
              修改 Supabase 连接配置
            </button>
          )}
        </div>

        {/* 功能亮点说明 */}
        <div className="rounded-2xl border border-emerald-100 bg-white/80 p-4 text-xs text-slate-600">
          <div className="mb-2 flex items-center gap-1.5 font-semibold text-emerald-700">
            <Sparkles className="h-4 w-4" />
            核心特性
          </div>
          <ul className="space-y-1.5 text-slate-600">
            <li>• 6 位邀请码绑定另一半，实时同步账本与商品明细</li>
            <li>• Gemini AI 拍小票自动翻译英文缩写并细分品类</li>
            <li>• 银行流水 CSV 导入自动对账，杜绝重复扣款统计</li>
          </ul>
        </div>
      </div>
    </div>
  )
}
