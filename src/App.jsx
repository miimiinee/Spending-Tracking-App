import React, { useState } from 'react'
import {
  ArrowDownLeft,
  Camera,
  FileSpreadsheet,
  Globe,
  LayoutDashboard,
  ListChecks,
  Loader2,
  PiggyBank,
  RefreshCw,
  Settings,
  Wallet,
} from 'lucide-react'
import { LedgerProvider, useLedger } from './context/LedgerContext'
import { AuthView } from './components/AuthView'
import { HouseholdOnboarding } from './components/HouseholdOnboarding'
import { DashboardView } from './components/DashboardView'
import { LedgerView } from './components/LedgerView'
import { CategoriesBudgetsView } from './components/CategoriesBudgetsView'
import { SettingsView } from './components/SettingsView'
import { ReceiptScannerModal } from './components/ReceiptScannerModal'
import { CsvImportModal } from './components/CsvImportModal'
import { IncomeModal } from './components/IncomeModal'
import { ToastBanner } from './components/ToastBanner'

function AppShell() {
  const {
    authLoading,
    dataLoading,
    syncError,
    session,
    profile,
    household,
    toast,
    refreshData,
    lang,
    setLang,
    t,
  } = useLedger()

  const [activeTab, setActiveTab] = useState('dashboard') // 'dashboard' | 'ledger' | 'budgets' | 'settings'
  const [ledgerFilters, setLedgerFilters] = useState({
    status: 'all',
    month: 'all',
    member: 'all',
    key: 0,
  })
  const [scannerOpen, setScannerOpen] = useState(false)
  const [csvOpen, setCsvOpen] = useState(false)
  const [incomeOpen, setIncomeOpen] = useState(false)

  if (authLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 text-slate-500">
        <Loader2 className="mb-2 h-7 w-7 animate-spin text-emerald-600" />
        <p className="text-xs font-medium">{t('loadingApp')}</p>
      </div>
    )
  }

  if (!session) {
    return (
      <>
        <ToastBanner toast={toast} />
        <AuthView />
      </>
    )
  }

  if (!profile?.household_id || !household) {
    return (
      <>
        <ToastBanner toast={toast} />
        <HouseholdOnboarding />
      </>
    )
  }

  const handleJumpToLedger = (status, month, member) => {
    setLedgerFilters({
      status: status || 'all',
      month: month || 'all',
      member: member || 'all',
      key: Date.now(),
    })
    setActiveTab('ledger')
  }

  const toggleLanguage = () => {
    setLang(lang === 'zh' ? 'en' : 'zh')
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <ToastBanner toast={toast} />

      {/* 顶部导航栏 */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md safe-top">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 pb-3 pt-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-extrabold text-slate-900">
                {household.name}
              </h1>
              <p className="text-[11px] text-slate-500">
                {t('headerShared')}{' '}
                <span className="font-mono font-bold text-emerald-700">
                  {household.invite_code}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleLanguage}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              title={lang === 'en' ? 'Switch to Chinese' : '切换为英文'}
            >
              <Globe className="h-3.5 w-3.5 text-emerald-600" />
              <span>{lang === 'zh' ? 'EN' : '中文'}</span>
            </button>
            <button
              type="button"
              onClick={() => setIncomeOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100"
            >
              <ArrowDownLeft className="h-3.5 w-3.5" />
              {t('btnAddIncome')}
            </button>
            <button
              type="button"
              onClick={() => setCsvOpen(true)}
              className="hidden items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 sm:inline-flex"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-blue-600" />
              {t('btnImportStatement')}
            </button>
            <button
              type="button"
              onClick={refreshData}
              disabled={dataLoading}
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
              title={t('refreshBtn')}
            >
              <RefreshCw
                className={`h-4 w-4 ${dataLoading ? 'animate-spin' : ''}`}
              />
            </button>
          </div>
        </div>
      </header>

      {/* 主内容区 */}
      <main className="mx-auto max-w-3xl px-4 pt-4">
        {syncError && (
          <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
            {syncError}
          </div>
        )}

        {activeTab === 'dashboard' && (
          <DashboardView
            onOpenScanner={() => setScannerOpen(true)}
            onOpenIncome={() => setIncomeOpen(true)}
            onOpenCsvImport={() => setCsvOpen(true)}
            onJumpToLedger={handleJumpToLedger}
            onGoToBudgets={() => setActiveTab('budgets')}
          />
        )}

        {activeTab === 'ledger' && (
          <LedgerView
            key={ledgerFilters.key}
            initialStatusFilter={ledgerFilters.status}
            initialMonthFilter={ledgerFilters.month}
            initialMemberFilter={ledgerFilters.member}
          />
        )}

        {activeTab === 'budgets' && <CategoriesBudgetsView />}

        {activeTab === 'settings' && <SettingsView />}
      </main>

      {/* Mobile-first 底部导航栏 */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white/95 backdrop-blur-md safe-bottom">
        <div className="mx-auto grid max-w-3xl grid-cols-5 items-center px-2 pt-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className={`flex flex-col items-center gap-0.5 py-1.5 text-[11px] font-semibold ${
              activeTab === 'dashboard' ? 'text-emerald-600' : 'text-slate-400'
            }`}
          >
            <LayoutDashboard className="h-5 w-5" />
            <span>{t('navDashboard')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ledger')}
            className={`flex flex-col items-center gap-0.5 py-1.5 text-[11px] font-semibold ${
              activeTab === 'ledger' ? 'text-emerald-600' : 'text-slate-400'
            }`}
          >
            <ListChecks className="h-5 w-5" />
            <span>{t('navLedger')}</span>
          </button>

          {/* 居中突出“拍小票”主按钮 */}
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="-mt-5 flex h-[54px] w-[54px] flex-col items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg ring-4 ring-white transition hover:bg-emerald-700 active:scale-95"
              aria-label={t('btnScanReceipt')}
            >
              <Camera className="h-6 w-6" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('budgets')}
            className={`flex flex-col items-center gap-0.5 py-1.5 text-[11px] font-semibold ${
              activeTab === 'budgets' ? 'text-emerald-600' : 'text-slate-400'
            }`}
          >
            <PiggyBank className="h-5 w-5" />
            <span>{t('navBudgets')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`flex flex-col items-center gap-0.5 py-1.5 text-[11px] font-semibold ${
              activeTab === 'settings' ? 'text-emerald-600' : 'text-slate-400'
            }`}
          >
            <Settings className="h-5 w-5" />
            <span>{t('navSettings')}</span>
          </button>
        </div>
      </nav>

      {/* 弹窗工作流 */}
      <ReceiptScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onGoToSettings={() => setActiveTab('settings')}
      />
      <CsvImportModal isOpen={csvOpen} onClose={() => setCsvOpen(false)} />
      <IncomeModal isOpen={incomeOpen} onClose={() => setIncomeOpen(false)} />
    </div>
  )
}

export default function App() {
  return (
    <LedgerProvider>
      <AppShell />
    </LedgerProvider>
  )
}