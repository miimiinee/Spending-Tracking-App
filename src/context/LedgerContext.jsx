import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { getSupabaseClient, getSupabaseConfig } from '../lib/supabase'
import { buildUnifiedLedger } from '../lib/reconciliation'
import { TRANSLATIONS } from '../lib/i18n'
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
} from '../lib/constants'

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
  const [categories, setCategories] = useState([])
  const [budgets, setBudgets] = useState([])
  const [syncError, setSyncError] = useState('')
  const [toast, setToast] = useState(null)
  const [lang, setLangState] = useState('zh')

  const refreshTimerRef = useRef(null)

  const showToast = useCallback((message, type = 'success') => {
    setToast({ id: Date.now(), message, type })
  }, [])

  useEffect(() => {
    if (!toast) return undefined
    const t = setTimeout(() => setToast(null), 3600)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => {
    if (
      profile?.preferred_language === 'en' ||
      profile?.preferred_language === 'zh'
    ) {
      setLangState(profile.preferred_language)
    }
  }, [profile?.preferred_language])

  const setLang = useCallback(
    async (nextLang) => {
      const normalized = nextLang === 'en' ? 'en' : 'zh'
      setLangState(normalized)
      if (supabase && session?.user) {
        const { error } = await supabase
          .from('profiles')
          .update({ preferred_language: normalized })
          .eq('id', session.user.id)
        if (!error) {
          setProfile((prev) =>
            prev ? { ...prev, preferred_language: normalized } : prev
          )
        }
      }
    },
    [supabase, session?.user]
  )

  const t = useCallback(
    (key) => {
      const dict = TRANSLATIONS[lang] || TRANSLATIONS.zh
      return dict[key] ?? TRANSLATIONS.zh[key] ?? key
    },
    [lang]
  )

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
        setCategories([])
        setBudgets([])
        return
      }

      setDataLoading(true)
      setSyncError('')
      try {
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
          setCategories([])
          setBudgets([])
          return
        }

        const hid = prof.household_id
        const [hhRes, memRes, rcpRes, txRes, catRes, budRes] =
          await Promise.all([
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
            supabase
              .from('categories')
              .select('*')
              .eq('household_id', hid)
              .order('sort_order', { ascending: true })
              .order('created_at', { ascending: true }),
            supabase.from('budgets').select('*').eq('household_id', hid),
          ])

        if (hhRes.error) throw hhRes.error
        if (memRes.error) throw memRes.error
        if (rcpRes.error) throw rcpRes.error
        if (txRes.error) throw txRes.error

        let loadedCategories = catRes.error ? [] : catRes.data || []
        const loadedBudgets = budRes.error ? [] : budRes.data || []

        if (!catRes.error && loadedCategories.length === 0) {
          const { error: seedErr } = await supabase.rpc(
            'seed_default_categories',
            { p_household_id: hid }
          )
          if (!seedErr) {
            const { data: reseeded } = await supabase
              .from('categories')
              .select('*')
              .eq('household_id', hid)
              .order('sort_order', { ascending: true })
            loadedCategories = reseeded || []
          }
        }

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
        setCategories(loadedCategories)
        setBudgets(loadedBudgets)

        if (catRes.error || budRes.error) {
          setSyncError(
            '检测到数据库尚未升级至 v2（缺少 categories / budgets 表），请在 Supabase SQL Editor 执行 supabase/migrations/001_upgrade_v2.sql'
          )
        }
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

  useEffect(() => {
    if (!supabase || !session?.user || !profile?.household_id) return undefined

    const hid = profile.household_id
    const scheduleRefresh = () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)
      refreshTimerRef.current = setTimeout(() => {
        fetchAllHouseholdData(session.user)
      }, 250)
    }

    const channel = supabase
      .channel(`household-sync-${hid}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'transactions',
          filter: `household_id=eq.${hid}`,
        },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'receipts',
          filter: `household_id=eq.${hid}`,
        },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'profiles',
          filter: `household_id=eq.${hid}`,
        },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'categories',
          filter: `household_id=eq.${hid}`,
        },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'budgets',
          filter: `household_id=eq.${hid}`,
        },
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

  const addManualTransaction = async ({
    post_date,
    merchant,
    amount,
    tx_type = 'income',
    category,
    notes = '',
    tags = [],
    user_id,
  }) => {
    if (!supabase || !session?.user || !profile?.household_id) {
      throw new Error('请先登录并加入家庭账本')
    }

    const targetUserId = user_id || session.user.id
    const parsedAmount = Number(Number(amount).toFixed(2))
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      throw new Error('请输入大于 0 的有效金额')
    }

    const { data, error } = await supabase
      .from('transactions')
      .insert({
        household_id: profile.household_id,
        user_id: targetUserId,
        post_date,
        merchant:
          String(merchant || '').trim() ||
          (tx_type === 'income' ? '收入入账' : '日常支出'),
        amount: parsedAmount,
        tx_type,
        is_internal_transfer: tx_type === 'transfer',
        category:
          tx_type === 'transfer'
            ? '内部转账'
            : category || (tx_type === 'income' ? '其他收入' : '其他'),
        notes: String(notes || '').trim(),
        tags: Array.isArray(tags) ? tags : [],
      })
      .select('*')
      .single()

    if (error) throw error
    await refreshData()
    showToast(tx_type === 'income' ? '已记录一笔收入 ✓' : '已保存交易记录')
    return data
  }

  const updateTransactionDetails = async (transaction, patch) => {
    if (!supabase || !transaction) return

    const nextTxType =
      patch.tx_type ||
      (transaction.is_internal_transfer
        ? 'transfer'
        : transaction.tx_type || 'expense')

    if (nextTxType !== 'expense' && transaction.receipt_id) {
      const { error: unlinkErr } = await supabase.rpc(
        'unlink_receipt_and_transaction',
        {
          p_receipt_id: transaction.receipt_id,
          p_transaction_id: transaction.id,
        }
      )
      if (unlinkErr) throw unlinkErr
    }

    const updatePayload = {
      ...patch,
      tx_type: nextTxType,
      is_internal_transfer: nextTxType === 'transfer',
    }
    if (nextTxType === 'transfer') {
      updatePayload.category = '内部转账'
      updatePayload.reconciliation_status = null
    } else if (nextTxType === 'income') {
      updatePayload.reconciliation_status = null
    }

    const { error } = await supabase
      .from('transactions')
      .update(updatePayload)
      .eq('id', transaction.id)

    if (error) throw error
    await refreshData()
    showToast('交易标记已更新')
  }

  const saveReceiptWithMatch = async ({
    store_name,
    receipt_date,
    total_amount,
    raw_text,
    notes = '',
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
        notes: notes || '',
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
        clean_name: String(it.clean_name || itemNameFallback(it)).trim(),
        price: Number(Number(it.price || 0).toFixed(2)),
        sub_category: it.sub_category || '其他',
        notes: String(it.notes || '').trim(),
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

  const saveInvoiceBreakdown = async (
    receipt,
    { store_name, receipt_date, notes = '', items = [] }
  ) => {
    if (!supabase || !receipt) return

    const { error: rcpErr } = await supabase
      .from('receipts')
      .update({
        store_name: String(store_name || receipt.store_name).trim(),
        receipt_date: receipt_date || receipt.receipt_date,
        notes: String(notes || '').trim(),
      })
      .eq('id', receipt.id)
    if (rcpErr) throw rcpErr

    const { error: delErr } = await supabase
      .from('receipt_items')
      .delete()
      .eq('receipt_id', receipt.id)
    if (delErr) throw delErr

    if (items.length > 0) {
      const payload = items.map((it) => ({
        receipt_id: receipt.id,
        item_name: String(it.item_name || it.clean_name || '商品').trim(),
        clean_name: String(it.clean_name || it.item_name || '商品').trim(),
        price: Number(Number(it.price || 0).toFixed(2)),
        sub_category: it.sub_category || '其他',
        notes: String(it.notes || '').trim(),
      }))
      const { error: insErr } = await supabase
        .from('receipt_items')
        .insert(payload)
      if (insErr) throw insErr
    }

    await refreshData()
    showToast('发票细分明细已保存，看板统计已实时更新 ✓')
  }

  const importBankTransactions = async (preparedRows) => {
    if (!supabase || !session?.user || !profile?.household_id) {
      throw new Error('请先登录并加入家庭账本')
    }

    const selectedRows = preparedRows.filter((r) => r.selected)
    if (selectedRows.length === 0) {
      throw new Error('请至少勾选 1 条需要导入的交易记录')
    }

    const insertPayload = selectedRows.map((r) => {
      const txType =
        r.tx_type || (r.is_internal_transfer ? 'transfer' : 'expense')
      return {
        household_id: profile.household_id,
        user_id: session.user.id,
        post_date: r.post_date,
        merchant: String(r.merchant || '银行交易').trim(),
        amount: Number(Number(r.amount).toFixed(2)),
        tx_type: txType,
        category:
          txType === 'transfer'
            ? '内部转账'
            : r.category || (txType === 'income' ? '其他收入' : '其他'),
        is_internal_transfer: txType === 'transfer',
        notes: String(r.notes || '').trim(),
        receipt_id: null,
      }
    })

    const { data: insertedTxs, error: txErr } = await supabase
      .from('transactions')
      .insert(insertPayload)
      .select('*')

    if (txErr) throw txErr

    let reconciledCount = 0
    let transferCount = 0
    let incomeCount = 0

    for (let i = 0; i < selectedRows.length; i += 1) {
      const sourceRow = selectedRows[i]
      const insertedTx = insertedTxs[i]
      if (!insertedTx) continue

      const txType =
        sourceRow.tx_type ||
        (sourceRow.is_internal_transfer ? 'transfer' : 'expense')

      if (txType === 'transfer') {
        transferCount += 1
        continue
      }
      if (txType === 'income') {
        incomeCount += 1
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
      `导入 ${insertedTxs.length} 笔：对账 ${reconciledCount} 笔 · 收入 ${incomeCount} 笔 · 内部转账 ${transferCount} 笔`
    )
    return {
      importedCount: insertedTxs.length,
      reconciledCount,
      incomeCount,
      transferCount,
    }
  }

  const toggleInternalTransfer = async (transaction) => {
    const currentlyTransfer =
      transaction.is_internal_transfer || transaction.tx_type === 'transfer'
    await updateTransactionDetails(transaction, {
      tx_type: currentlyTransfer ? 'expense' : 'transfer',
      category: currentlyTransfer ? '其他' : '内部转账',
    })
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

  const createCategory = async ({ name, type, color, icon = 'Tag' }) => {
    if (!supabase || !profile?.household_id) throw new Error('未加入家庭账本')
    const cleanName = String(name || '').trim()
    if (!cleanName) throw new Error('分类名称不能为空')

    const sameType = categories.filter((c) => c.type === type)
    const maxOrder = sameType.reduce(
      (max, c) => Math.max(max, Number(c.sort_order || 0)),
      0
    )

    const { error } = await supabase.from('categories').insert({
      household_id: profile.household_id,
      name: cleanName,
      type,
      color: color || '#10b981',
      icon,
      sort_order: maxOrder + 1,
      is_active: true,
    })
    if (error) throw error
    await refreshData()
    showToast(`已新增分类「${cleanName}」`)
  }

  const updateCategory = async (categoryId, patch) => {
    if (!supabase) return
    const existing = categories.find((c) => c.id === categoryId)
    const { error } = await supabase
      .from('categories')
      .update(patch)
      .eq('id', categoryId)
    if (error) throw error

    if (existing && patch.name && patch.name.trim() !== existing.name) {
      const nextName = patch.name.trim()
      await supabase
        .from('transactions')
        .update({ category: nextName })
        .eq('household_id', profile.household_id)
        .eq('category', existing.name)

      if (existing.type === 'expense' && receipts.length > 0) {
        const receiptIds = receipts.map((r) => r.id)
        await supabase
          .from('receipt_items')
          .update({ sub_category: nextName })
          .in('receipt_id', receiptIds)
          .eq('sub_category', existing.name)
      }
    }

    await refreshData()
    showToast('分类已更新')
  }

  const reorderCategory = async (categoryId, direction) => {
    if (!supabase) return
    const target = categories.find((c) => c.id === categoryId)
    if (!target) return
    const group = categories
      .filter((c) => c.type === target.type)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))

    const idx = group.findIndex((c) => c.id === categoryId)
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1
    if (idx < 0 || swapIdx < 0 || swapIdx >= group.length) return

    const a = group[idx]
    const b = group[swapIdx]
    const orderA = a.sort_order ?? idx + 1
    const orderB = b.sort_order ?? swapIdx + 1
    const finalA = orderA === orderB ? swapIdx + 1 : orderB
    const finalB = orderA === orderB ? idx + 1 : orderA

    await Promise.all([
      supabase.from('categories').update({ sort_order: finalA }).eq('id', a.id),
      supabase.from('categories').update({ sort_order: finalB }).eq('id', b.id),
    ])
    await refreshData()
  }

  const deleteCategory = async (categoryId) => {
    if (!supabase) return
    const { error } = await supabase
      .from('categories')
      .delete()
      .eq('id', categoryId)
    if (error) throw error
    await refreshData()
    showToast('分类已删除')
  }

  const upsertBudget = async ({
    category_id = null,
    monthly_amount = 0,
    weekly_amount = null,
    yearly_amount = null,
  }) => {
    if (!supabase || !profile?.household_id) throw new Error('未加入家庭账本')

    const existing = budgets.find((b) =>
      category_id ? b.category_id === category_id : !b.category_id
    )

    const payload = {
      household_id: profile.household_id,
      category_id: category_id || null,
      monthly_amount: Number(Number(monthly_amount || 0).toFixed(2)),
      weekly_amount:
        weekly_amount !== null && weekly_amount !== ''
          ? Number(Number(weekly_amount).toFixed(2))
          : null,
      yearly_amount:
        yearly_amount !== null && yearly_amount !== ''
          ? Number(Number(yearly_amount).toFixed(2))
          : null,
      updated_at: new Date().toISOString(),
    }

    if (existing) {
      const { error } = await supabase
        .from('budgets')
        .update(payload)
        .eq('id', existing.id)
      if (error) throw error
    } else {
      const { error } = await supabase.from('budgets').insert(payload)
      if (error) throw error
    }

    await refreshData()
    showToast('预算设置已保存')
  }

  const activeExpenseCategories = useMemo(() => {
    const list = categories
      .filter((c) => c.type === 'expense' && c.is_active !== false)
      .map((c) => c.name)
    return list.length > 0 ? list : DEFAULT_EXPENSE_CATEGORIES
  }, [categories])

  const activeIncomeCategories = useMemo(() => {
    const list = categories
      .filter((c) => c.type === 'income' && c.is_active !== false)
      .map((c) => c.name)
    return list.length > 0 ? list : DEFAULT_INCOME_CATEGORIES
  }, [categories])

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
    categories,
    budgets,
    activeExpenseCategories,
    activeIncomeCategories,
    unifiedEntries,
    toast,
    showToast,
    refreshData,
    lang,
    setLang,
    t,
    signIn,
    signUp,
    signOut,
    createHousehold,
    joinHousehold,
    updateDisplayName,
    regenerateInviteCode,
    addManualTransaction,
    updateTransactionDetails,
    saveReceiptWithMatch,
    saveInvoiceBreakdown,
    importBankTransactions,
    toggleInternalTransfer,
    linkReceiptAndTransaction,
    unlinkReceiptAndTransaction,
    deleteLedgerEntry,
    createCategory,
    updateCategory,
    reorderCategory,
    deleteCategory,
    upsertBudget,
  }

  return (
    <LedgerContext.Provider value={value}>{children}</LedgerContext.Provider>
  )
}

function itemNameFallback(it) {
  return it.item_name || '商品'
}

export function useLedger() {
  const ctx = useContext(LedgerContext)
  if (!ctx) throw new Error('useLedger must be used inside LedgerProvider')
  return ctx
}