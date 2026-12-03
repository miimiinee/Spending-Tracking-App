import React from 'react'
import { CheckCircle2, Clock, FileWarning, ArrowLeftRight } from 'lucide-react'

export function StatusBadge({ status }) {
  switch (status) {
    case 'reconciled':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
          <CheckCircle2 className="h-3 w-3" />
          已对账 ✓
        </span>
      )
    case 'pending_bank':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
          <Clock className="h-3 w-3" />
          待对账
        </span>
      )
    case 'missing_receipt':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">
          <FileWarning className="h-3 w-3" />
          缺小票
        </span>
      )
    case 'transfer':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
          <ArrowLeftRight className="h-3 w-3" />
          内部转账
        </span>
      )
    default:
      return null
  }
}
