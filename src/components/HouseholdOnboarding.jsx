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
    lang,
    t,
  } = useLedger()

  const [tab, setTab] = useState('create') // 'create' | 'join'
  const [householdName, setHouseholdName] = useState(
    lang === 'en' ? 'Our Home Ledger' : '我们的小家'
  )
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
      setError(err.message || t('createHouseholdFailed'))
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
      setError(err.message || t('joinHouseholdFailed'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8 safe-top">
      <div className="mx-auto max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-emerald-600">
              {t('welcomeBack')}
            </p>
            <h1 className="text-xl font-bold text-slate-900">
              {t('bindHouseholdTitle')}
            </h1>
            <p className="text-xs text-slate-500">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
          >
            <LogOut className="h-3.5 w-3.5" />
            {t('logout')}
          </button>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="mb-4">
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              {t('displayNameLabel')}
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={t('displayNamePlaceholder')}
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
              {t('createHouseholdTab')}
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
              {t('joinHouseholdTab')}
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
                  {t('householdNameLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={householdName}
                  onChange={(e) => setHouseholdName(e.target.value)}
                  placeholder={t('householdNamePlaceholder')}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="flex items-start gap-2 rounded-2xl bg-emerald-50 p-3 text-xs text-emerald-800">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{t('createHouseholdHint')}</span>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-2xl bg-emerald-600 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {loading ? t('creatingBtn') : t('createInviteBtn')}
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoin} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  {t('inviteCodeLabel')}
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={inviteCode}
                  onChange={(e) =>
                    setInviteCode(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
                    )
                  }
                  placeholder="8K4M2P"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-center font-mono text-xl font-bold tracking-[0.35em] text-slate-900 uppercase focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="flex items-start gap-2 rounded-2xl bg-slate-100 p-3 text-xs text-slate-600">
                <Users className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                <span>{t('joinHouseholdHint')}</span>
              </div>
              <button
                type="submit"
                disabled={loading || inviteCode.length !== 6}
                className="w-full rounded-2xl bg-emerald-600 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {loading ? t('joiningBtn') : t('joinHouseholdBtn')}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}