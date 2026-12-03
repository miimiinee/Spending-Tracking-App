import React, { useState } from 'react'
import { Home, KeyRound, LogOut, Sparkles, Users } from 'lucide-react'
import { useLedger } from '../context/LedgerContext'

export function HouseholdOnboarding() {
  const {
    profile,
    user,
    createHousehold,
    joinHousehold,
    updateDisplayName,
    signOut,
  } = useLedger()

  const [tab, setTab] = useState('create') // 'create' | 'join'
  const [householdName, setHouseholdName] = useState('我们的小家')
  const [inviteCode, setInviteCode] = useState('')
  const [displayName, setDisplayName] = useState(profile?.display_name || '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleCreate = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      if (displayName.trim() && displayName.trim() !== profile?.display_name) {
        await updateDisplayName(displayName.trim())
      }
      await createHousehold(householdName)
    } catch (err) {
      setError(err.message || '创建家庭账本失败')
    } finally {
      setLoading(false)
    }
  }

  const handleJoin = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      if (displayName.trim() && displayName.trim() !== profile?.display_name) {
        await updateDisplayName(displayName.trim())
      }
      await joinHousehold(inviteCode)
    } catch (err) {
      setError(err.message || '加入家庭账本失败')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8 safe-top">
      <div className="mx-auto max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-emerald-600">欢迎回来</p>
            <h1 className="text-xl font-bold text-slate-900">
              绑定双人家庭账本
            </h1>
            <p className="text-xs text-slate-500">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
          >
            <LogOut className="h-3.5 w-3.5" />
            退出
          </button>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="mb-4">
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              你在账本中的显示名称
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="例如：爸爸 / 妈妈 / 小李"
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="mb-5 grid grid-cols-2 rounded-2xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setTab('create')
                setError('')
              }}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition ${
                tab === 'create'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              <Home className="h-3.5 w-3.5" />
              创建新账本
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('join')
                setError('')
              }}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition ${
                tab === 'join'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              输入邀请码加入
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {error}
            </div>
          )}

          {tab === 'create' ? (
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  家庭账本名称
                </label>
                <input
                  type="text"
                  required
                  value={householdName}
                  onChange={(e) => setHouseholdName(e.target.value)}
                  placeholder="例如：温馨小窝账本"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="flex items-start gap-2 rounded-2xl bg-emerald-50 p-3 text-xs text-emerald-800">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  创建后会自动生成 6 位专属邀请码，发给另一半输入即可实时共享所有小票和银行流水。
                </span>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-2xl bg-emerald-600 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {loading ? '创建中...' : '创建并生成 6 位邀请码'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoin} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  输入另一半分享的 6 位邀请码
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={inviteCode}
                  onChange={(e) =>
                    setInviteCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                  }
                  placeholder="例如：8K4M2P"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-center font-mono text-xl font-bold tracking-[0.35em] text-slate-900 uppercase focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="flex items-start gap-2 rounded-2xl bg-slate-100 p-3 text-xs text-slate-600">
                <Users className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                <span>
                  每个家庭账本支持双人共享，加入后可共同拍照记账、导入各自银行卡流水并自动合并对账。
                </span>
              </div>
              <button
                type="submit"
                disabled={loading || inviteCode.length !== 6}
                className="w-full rounded-2xl bg-emerald-600 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {loading ? '加入中...' : '加入家庭账本'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
