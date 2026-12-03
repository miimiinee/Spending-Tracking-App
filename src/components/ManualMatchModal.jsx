import React, { useMemo, useState } from 'react'
import { CheckCircle2, Link2, X } from 'lucide-react'
import { useLedger } from '../context/LedgerContext'
import { formatMoney } from '../lib/constants'
import {
  amountsMatch,
  findReceiptMatchesForTransaction,
  findTransactionMatchesForReceipt,
} from '../lib/reconciliation'

export function ManualMatchModal({ entry, onClose }) {
  const {
    receipts,
    transactions,
    members,
    linkReceiptAndTransaction,
    lang,
    t,
  } = useLedger()

  const [showAllUnmatched, setShowAllUnmatched] = useState(false)
  const [linkingId, setLinkingId] = useState('')
  const [error, setError] = useState('')

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m.display_name])),
    [members]
  )

  const candidates = useMemo(() => {
    if (!entry) return []

    const defaultMemberLabel = lang === 'en' ? 'Member' : '成员'

    if (entry.kind === 'receipt' && entry.receipt) {
      const strict = findTransactionMatchesForReceipt(entry.receipt, transactions)
      if (!showAllUnmatched) {
        return strict.map((m) => ({
          id: m.transaction.id,
          title: m.transaction.merchant,
          date: m.transaction.post_date,
          amount: m.transaction.amount,
          userName: memberMap.get(m.transaction.user_id) || defaultMemberLabel,
          isRecommended: true,
          hint:
            lang === 'en'
              ? `Exact amount · ${m.dayDiff}d diff`
              : `金额一致 · 相差 ${m.dayDiff} 天`,
        }))
      }
      return transactions
        .filter(
          (tx) =>
            !tx.receipt_id &&
            !tx.is_internal_transfer &&
            (!tx.tx_type || tx.tx_type === 'expense')
        )
        .map((tx) => ({
          id: tx.id,
          title: tx.merchant,
          date: tx.post_date,
          amount: tx.amount,
          userName: memberMap.get(tx.user_id) || defaultMemberLabel,
          isRecommended: amountsMatch(tx.amount, entry.receipt.total_amount),
          hint: amountsMatch(tx.amount, entry.receipt.total_amount)
            ? t('amountExactMatch')
            : t('amountDiffers'),
        }))
    }

    if (entry.kind === 'transaction' && entry.transaction) {
      const strict = findReceiptMatchesForTransaction(entry.transaction, receipts)
      if (!showAllUnmatched) {
        return strict.map((m) => ({
          id: m.receipt.id,
          title: m.receipt.store_name,
          date: m.receipt.receipt_date,
          amount: m.receipt.total_amount,
          userName: memberMap.get(m.receipt.user_id) || defaultMemberLabel,
          isRecommended: true,
          hint:
            lang === 'en'
              ? `Exact amount · ${m.dayDiff}d diff`
              : `金额一致 · 相差 ${m.dayDiff} 天`,
        }))
      }
      return receipts
        .filter((r) => !r.is_reconciled && !r.matched_transaction_id)
        .map((r) => ({
          id: r.id,
          title: r.store_name,
          date: r.receipt_date,
          amount: r.total_amount,
          userName: memberMap.get(r.user_id) || defaultMemberLabel,
          isRecommended: amountsMatch(r.total_amount, entry.transaction.amount),
          hint: amountsMatch(r.total_amount, entry.transaction.amount)
            ? t('amountExactMatch')
            : t('amountDiffers'),
        }))
    }

    return []
  }, [entry, receipts, transactions, showAllUnmatched, memberMap, lang, t])

  if (!entry) return null

  const handleBind = async (targetId) => {
    setError('')
    setLinkingId(targetId)
    try {
      if (entry.kind === 'receipt' && entry.receipt) {
        await linkReceiptAndTransaction(entry.receipt.id, targetId)
      } else if (entry.kind === 'transaction' && entry.transaction) {
        await linkReceiptAndTransaction(targetId, entry.transaction.id)
      }
      onClose()
    } catch (err) {
      setError(err.message || t('linkFailedError'))
    } finally {
      setLinkingId('')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <Link2 className="h-5 w-5 text-emerald-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {entry.kind === 'receipt'
                  ? t('matchTxForReceiptTitle')
                  : t('matchReceiptForTxTitle')}
              </h3>
              <p className="text-[11px] text-slate-500">
                {entry.title} · {entry.date} · {formatMoney(entry.amount)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {error && (
            <div className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">
              {showAllUnmatched
                ? t('allUnlinkedCandidates')
                : t('ruleMatchedCandidates')}
            </span>
            <button
              type="button"
              onClick={() => setShowAllUnmatched((v) => !v)}
              className="text-xs font-semibold text-emerald-600 underline"
            >
              {showAllUnmatched
                ? t('showRuleMatchedOnly')
                : t('showAllUnlinked')}
            </button>
          </div>

          {candidates.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
              {showAllUnmatched
                ? t('noUnlinkedRecords')
                : t('noRuleMatchedCandidates')}
            </div>
          ) : (
            <div className="space-y-2.5">
              {candidates.map((c) => (
                <div
                  key={c.id}
                  className={`flex items-center justify-between gap-3 rounded-2xl border p-3 ${
                    c.isRecommended
                      ? 'border-emerald-200 bg-emerald-50/50'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    {/* Merchant / store name stays in original English */}
                    <div className="truncate text-sm font-semibold text-slate-900">
                      {c.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {c.date} · {c.userName} · {c.hint}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <span className="text-sm font-bold text-slate-900">
                      {formatMoney(c.amount)}
                    </span>
                    <button
                      type="button"
                      disabled={linkingId === c.id}
                      onClick={() => handleBind(c.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {linkingId === c.id ? '...' : t('linkBtn')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}