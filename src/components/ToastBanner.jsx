import React from 'react'
import { CheckCircle2, AlertCircle, Info } from 'lucide-react'

export function ToastBanner({ toast }) {
  if (!toast) return null

  const styleMap = {
    success: 'bg-slate-900 text-white border-slate-800',
    error: 'bg-rose-600 text-white border-rose-500',
    info: 'bg-emerald-700 text-white border-emerald-600',
  }

  const Icon =
    toast.type === 'error'
      ? AlertCircle
      : toast.type === 'info'
      ? Info
      : CheckCircle2

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-4"
    >
      <div
        className={`pointer-events-auto flex max-w-md items-center gap-2 rounded-2xl border px-4 py-2.5 text-sm font-medium shadow-lg transition-all ${
          styleMap[toast.type] || styleMap.success
        }`}
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span>{toast.message}</span>
      </div>
    </div>
  )
}