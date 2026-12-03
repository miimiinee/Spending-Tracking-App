import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  getSupabaseClient,
  getSupabaseConfig,
} from '../lib/supabase'
import { buildUnifiedLedger } from '../lib/reconciliation'

const LedgerContext = createContext(null)

export function LedgerProvider({ children }) {
  const [configVersion, setConfigVersion] = useState(0)
  const supabase = useMemo(() => getSupabaseClient(), [configVersion])
  const supabaseConfig = useMemo(() => getSupabaseConfig(), [configVersion])

  const [authLoading, setAuthLoading] = useState(true)
  const [dataLoading, setDataLoading] = useState(false)
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [household, setHousehold] = useState(null)
  const [members, setMembers] = useState([])
  const [receipts, setReceipts] = useState([])
  const [receiptItems, setReceiptItems] = useState([])
  const [transactions, setTransactions] = useState([])
  const [syncError, setSyncError] = useState('')
  const [toast, setToast] = useState(null)

  const refreshTimerRef = useRef(null)

  const showToast = useCallback((message, type = 'success') => {
    setToast({ id: Date.now(), message, type })
  }, [])

  useEffect(() => {
    if (!toast) return undefined
    const t = setTimeout(() => setToast(null), 3600)
    return () => clearTimeout(t)
  }, [toast])

  const reloadSupabaseConfig = useCallback(() => {
    setConfigVersion((v) => v + 1)
  }, [])

  const fetchAllHouseholdData = useCallback(
    async (activeUser) => {
      if (!supabase || !activeUser) {
        setProfile(null)
        setHousehold(null)
        setMembers([])
        setReceipts([])
        setReceiptItems([])
        setTransactions([])
        return
      }

      setDataLoading(true)
      setSyncError('')
      try {
        // 确保当前用户存在 profile
        let { data: prof, error: profErr } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', activeUser.id)
          .maybeSingle()

        if (profErr) throw profErr

        if (!prof) {
          const fallbackName =
            activeUser.user_metadata?.display_name ||
            activeUser.email?.split('@')[0] ||
            '成员'
          const { data: inserted, error: insertErr } = await supabase
            .from('profiles')
            .upsert({ id: activeUser.id, display_name: fallbackName })
            .select('*')
            .single()
          if (insertErr) throw insertErr
          prof = inserted
        }

        setProfile(prof)

        if (!prof.household_id) {
          setHousehold(null)
          setMembers([prof])
          setReceipts([])
          setReceiptItems([])
          setTransactions([])
          return
        }

        const hid = prof.household_id
        const [hhRes, memRes, rcpRes, txRes] = await Promise.all([
          supabase.from('households').select('*').eq('id', hid).single(),
          supabase
            .from('profiles')
            .select('*')
            .eq('household_id', hid)
            .order('created_at', { ascending: true }),
          supabase
            .from('receipts')
            .select('*')
            .eq('household_id', hid)
            .order('receipt_date', { ascending: false }),
          supabase
            .from('transactions')
            .select('*')
            .eq('household_id', hid)
            .order('post_date', { ascending: false }),
        ])

        if (hhRes.error) throw hhRes.error
        if (memRes.error) throw memRes.error
        if (rcpRes.error) throw rcpRes.error
        if (txRes.error) throw txRes.error

        const loadedReceipts = rcpRes.data || []
        let loadedItems = []
        if (loadedReceipts.length > 0) {
          const receiptIds = loadedReceipts.map((r) => r.id)
          const { data: itemsData, error: itemsErr } = await supabase
            .from('receipt_items')
            .select('*')
            .in('receipt_id', receiptIds)
          if (itemsErr) throw itemsErr
          loadedItems = itemsData || []
        }

        setHousehold(hhRes.data)
        setMembers(memRes.data || [])
        setReceipts(loadedReceipts)
        setReceiptItems(loadedItems)
        setTransactions(txRes.data || [])
      } catch (err) {
        console.error('Failed to load household data:', err)
        setSyncError(err.message || '加载家庭账本数据失败')
      } finally {
        setDataLoading(false)
      }
    },
    [supabase]
  )

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false)
      setSession(null)
      return undefined
    }

    let mounted = true
    setAuthLoading(true)

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return
        setSession(data.session)
        setAuthLoading(false)
        if (data.session?.user) {
          fetchAllHouseholdData(data.session.user)
        }
      })
      .catch(() => {
        if (mounted) setAuthLoading(false)
      })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return
      setSession(nextSession)
      setAuthLoading(false)
      if (nextSession?.user) {
        fetchAllHouseholdData(nextSession.user)
      } else {
        fetchAllHouseholdData(null)
      }
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [supabase, fetchAllHouseholdData])

  // Supabase Realtime 监听同家庭数据变更
  useEffect(() => {
    if (!supabase || !session?.user || !profile?.household_id) return undefined

    const hid = profile.household_id
    const scheduleRefresh = () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)
      refreshTimerRef.current = setTimeout(() => {
        fetchAllHouseholdData(session.user)
      }, 280)
    }

    const channel = supabase
      .channel(`household-sync-${hid}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'transactions', filter: `household_id=eq.${hid}` },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'receipts', filter: `household_id=eq.${hid}` },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles', filter: `household_id=eq.${hid}` },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'receipt_items' },
        scheduleRefresh
      )
      .subscribe()

    return () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)
      supabase.removeChannel(channel)
    }
  }, [supabase, session?.user, profile?.household_id, fetchAllHouseholdData])

  const refreshData = useCallback(async () => {
    if (session?.user) {
      await fetchAllHouseholdData(session.user)
    }
  }, [session?.user, fetchAllHouseholdData])

  const signIn = async (email, password) => {
    if (!supabase) throw new Error('尚未配置 Supabase 连接信息')
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })
    if (error) throw error
    return data
  }

  const signUp = async (email, password, displayName) => {
    if (!supabase) throw new Error('尚未配置 Supabase 连接信息')
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          display_name: displayName.trim() || email.split('@')[0],
        },
      },
    })
    if (error) throw error
    return data
  }

  const signOut = async () => {
    if (!supabase) return
    await supabase.auth.signOut()
    showToast('已安全退出登录')
  }

  const createHousehold = async (name) => {
    if (!supabase) throw new Error('尚未配置 Supabase')
    const { data, error } = await supabase.rpc('create_household', {
      p_name: name.trim(),
    })
    if (error) throw error
    await refreshData()
    showToast(`已创建家庭账本「${data.name}」`)
    return data
  }

  const joinHousehold = async (inviteCode) => {
    if (!supabase) throw new Error('尚未配置 Supabase')
    const { data, error } = await supabase.rpc('join_household_by_invite', {
      p_invite_code: inviteCode.trim().toUpperCase(),
    })
    if (error) throw error
    await refreshData()
    showToast(`已成功加入「${data.name}」`)
    return data
  }

  const updateDisplayName = async (displayName) => {
    if (!supabase || !session?.user) throw new Error('未登录')
    const clean = displayName.trim()
    if (!clean) throw new Error('昵称不能为空')
    const { error } = await supabase
      .from('profiles')
      .update({ display_name: clean })
      .eq('id', session.user.id)
    if (error) throw error
    await refreshData()
    showToast('成员昵称已更新')
  }

  const regenerateInviteCode = async () => {
    if (!supabase) throw new Error('未配置 Supabase')
    const { data, error } = await supabase.rpc('regenerate_invite_code')
    if (error) throw error
    await refreshData()
    showToast(`新邀请码已生成：${data}`)
    return data
  }

  /**
   * 保存新小票 + 明细，并按“情况二”关联匹配的银行流水（支持唯一自动匹配或用户手动多选）
   */
  const saveReceiptWithMatch = async ({
    store_name,
    receipt_date,
    total_amount,
    raw_text,
    items,
    matchedTransactionId = null,
  }) => {
    if (!supabase || !session?.user || !profile?.household_id) {
      throw new Error('请先登录并加入家庭账本')
    }

    const { data: createdReceipt, error: rcpErr } = await supabase
      .from('receipts')
      .insert({
        household_id: profile.household_id,
        user_id: session.user.id,
        store_name: store_name.trim() || '超市消费',
        receipt_date,
        total_amount: Number(Number(total_amount).toFixed(2)),
        raw_text: raw_text || '',
        is_reconciled: false,
        matched_transaction_id: null,
      })
      .select('*')
      .single()

    if (rcpErr) throw rcpErr

    if (items && items.length > 0) {
      const payload = items.map((it) => ({
        receipt_id: createdReceipt.id,
        item_name: String(it.item_name || it.clean_name || '商品').trim(),
        clean_name: String(it.clean_name || it.item_name || '商品').trim(),
        price: Number(Number(it.price || 0).toFixed(2)),
        sub_category: it.sub_category || '其他',
      }))
      const { error: itemsErr } = await supabase
        .from('receipt_items')
        .insert(payload)
      if (itemsErr) throw itemsErr
    }

    if (matchedTransactionId) {
      const { error: linkErr } = await supabase.rpc(
        'link_receipt_and_transaction',
        {
          p_receipt_id: createdReceipt.id,
          p_transaction_id: matchedTransactionId,
        }
      )
      if (linkErr) throw linkErr
    }

    await refreshData()
    showToast(
      matchedTransactionId
        ? '小票已保存并自动完成银行对账 ✓'
        : '小票已保存，状态为「待银行对账」'
    )
    return createdReceipt
  }

  /**
   * 批量导入银行流水 CSV，并对匹配到的小票执行“情况一”防重绑定
   */
  const importBankTransactions = async (preparedRows) => {
    if (!supabase || !session?.user || !profile?.household_id) {
      throw new Error('请先登录并加入家庭账本')
    }

    const selectedRows = preparedRows.filter((r) => r.selected)
    if (selectedRows.length === 0) {
      throw new Error('请至少勾选 1 条需要导入的银行流水')
    }

    const insertPayload = selectedRows.map((r) => ({
      household_id: profile.household_id,
      user_id: session.user.id,
      post_date: r.post_date,
      merchant: r.merchant.trim(),
      amount: Number(Number(r.amount).toFixed(2)),
      category: r.is_internal_transfer ? '内部转账' : r.category || '银行消费',
      is_internal_transfer: Boolean(r.is_internal_transfer),
      receipt_id: null,
    }))

    const { data: insertedTxs, error: txErr } = await supabase
      .from('transactions')
      .insert(insertPayload)
      .select('*')

    if (txErr) throw txErr

    let reconciledCount = 0
    let transferCount = 0

    for (let i = 0; i < selectedRows.length; i += 1) {
      const sourceRow = selectedRows[i]
      const insertedTx = insertedTxs[i]
      if (!insertedTx) continue

      if (sourceRow.is_internal_transfer) {
        transferCount += 1
        continue
      }

      if (sourceRow.matchedReceiptId) {
        const { error: linkErr } = await supabase.rpc(
          'link_receipt_and_transaction',
          {
            p_receipt_id: sourceRow.matchedReceiptId,
            p_transaction_id: insertedTx.id,
          }
        )
        if (linkErr) throw linkErr
        reconciledCount += 1
      }
    }

    await refreshData()
    showToast(
      `导入 ${insertedTxs.length} 笔流水：自动对账 ${reconciledCount} 笔，内部转账 ${transferCount} 笔`
    )
    return {
      importedCount: insertedTxs.length,
      reconciledCount,
      transferCount,
    }
  }

  const toggleInternalTransfer = async (transaction) => {
    if (!supabase) return
    const nextVal = !transaction.is_internal_transfer

    // 若从消费转为内部转账且已关联小票，先解除关联防止小票被错误核销
    if (nextVal && transaction.receipt_id) {
      const { error: unlinkErr } = await supabase.rpc(
        'unlink_receipt_and_transaction',
        {
          p_receipt_id: transaction.receipt_id,
          p_transaction_id: transaction.id,
        }
      )
      if (unlinkErr) throw unlinkErr
    }

    const { error } = await supabase
      .from('transactions')
      .update({
        is_internal_transfer: nextVal,
        category: nextVal ? '内部转账' : '银行消费',
      })
      .eq('id', transaction.id)
    if (error) throw error

    await refreshData()
    showToast(nextVal ? '已标记为内部转账（不计入支出）' : '已恢复为正常消费')
  }

  const linkReceiptAndTransaction = async (receiptId, transactionId) => {
    if (!supabase) return
    const { error } = await supabase.rpc('link_receipt_and_transaction', {
      p_receipt_id: receiptId,
      p_transaction_id: transactionId,
    })
    if (error) throw error
    await refreshData()
    showToast('已关联小票与银行流水 ✓')
  }

  const unlinkReceiptAndTransaction = async (receiptId, transactionId) => {
    if (!supabase) return
    const { error } = await supabase.rpc('unlink_receipt_and_transaction', {
      p_receipt_id: receiptId,
      p_transaction_id: transactionId,
    })
    if (error) throw error
    await refreshData()
    showToast('已解除对账关联')
  }

  const deleteLedgerEntry = async (entry) => {
    if (!supabase) return
    if (entry.kind === 'transaction' && entry.transaction) {
      const { error } = await supabase
        .from('transactions')
        .delete()
        .eq('id', entry.transaction.id)
      if (error) throw error
    } else if (entry.kind === 'receipt' && entry.receipt) {
      const { error } = await supabase
        .from('receipts')
        .delete()
        .eq('id', entry.receipt.id)
      if (error) throw error
    }
    await refreshData()
    showToast('记录已删除')
  }

  const unifiedEntries = useMemo(
    () =>
      buildUnifiedLedger({
        transactions,
        receipts,
        receiptItems,
        profiles: members,
      }),
    [transactions, receipts, receiptItems, members]
  )

  const value = {
    supabase,
    supabaseConfig,
    reloadSupabaseConfig,
    authLoading,
    dataLoading,
    syncError,
    session,
    user: session?.user || null,
    profile,
    household,
    members,
    receipts,
    receiptItems,
    transactions,
    unifiedEntries,
    toast,
    showToast,
    refreshData,
    signIn,
    signUp,
    signOut,
    createHousehold,
    joinHousehold,
    updateDisplayName,
    regenerateInviteCode,
    saveReceiptWithMatch,
    importBankTransactions,
    toggleInternalTransfer,
    linkReceiptAndTransaction,
    unlinkReceiptAndTransaction,
    deleteLedgerEntry,
  }

  return (
    <LedgerContext.Provider value={value}>{children}</LedgerContext.Provider>
  )
}

export function useLedger() {
  const ctx = useContext(LedgerContext)
  if (!ctx) throw new Error('useLedger must be used inside LedgerProvider')
  return ctx
}
