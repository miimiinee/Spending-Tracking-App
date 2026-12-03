-- ============================================================================
-- Household Smart Ledger - Incremental Migration Script (v3 Upgrade)
-- Adds:
--   Batch 5: Credit Card account_type & is_cc_payment deduplication
--   Batch 6: Per-user independent preferred_language ('zh' | 'en')
-- Safe to run on existing v1/v2 Supabase databases without losing existing data.
-- Run in Supabase Dashboard -> SQL Editor
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Upgrade transactions table for Credit Card & Repayment Deduplication
-- ----------------------------------------------------------------------------

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS account_type TEXT NOT NULL DEFAULT 'bank',
  ADD COLUMN IF NOT EXISTS is_cc_payment BOOLEAN NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'transactions'
      AND constraint_name = 'chk_transactions_account_type'
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT chk_transactions_account_type
      CHECK (account_type IN ('bank', 'credit_card'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_transactions_account_type
  ON public.transactions(household_id, account_type, post_date DESC);

-- Synchronize tx_type, is_internal_transfer, and is_cc_payment:
-- Any credit card repayment (is_cc_payment = true) MUST also be tx_type = 'transfer'
-- and is_internal_transfer = true so it is strictly excluded from spend/income/budget.
CREATE OR REPLACE FUNCTION public.sync_transaction_type_and_transfer()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.is_cc_payment = true THEN
    NEW.tx_type := 'transfer';
    NEW.is_internal_transfer := true;
    NEW.receipt_id := NULL;
  ELSIF NEW.tx_type = 'transfer' THEN
    NEW.is_internal_transfer := true;
    NEW.receipt_id := NULL;
  ELSIF NEW.is_internal_transfer = true AND (TG_OP = 'INSERT' OR NEW.tx_type = OLD.tx_type) THEN
    NEW.tx_type := 'transfer';
  ELSE
    NEW.is_internal_transfer := false;
    NEW.is_cc_payment := false;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_tx_type ON public.transactions;
CREATE TRIGGER trg_sync_tx_type
  BEFORE INSERT OR UPDATE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.sync_transaction_type_and_transfer();

-- Ensure linking a receipt clears is_cc_payment / transfer flags
CREATE OR REPLACE FUNCTION public.link_receipt_and_transaction(
  p_receipt_id UUID,
  p_transaction_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hid UUID := public.get_my_household_id();
BEGIN
  IF v_hid IS NULL THEN
    RAISE EXCEPTION 'User does not belong to any household';
  END IF;

  UPDATE public.receipts
  SET is_reconciled = false, matched_transaction_id = NULL
  WHERE household_id = v_hid AND matched_transaction_id = p_transaction_id;

  UPDATE public.transactions
  SET receipt_id = NULL
  WHERE household_id = v_hid AND receipt_id = p_receipt_id;

  UPDATE public.transactions
  SET receipt_id = p_receipt_id,
      tx_type = 'expense',
      is_internal_transfer = false,
      is_cc_payment = false,
      reconciliation_status = 'reconciled'
  WHERE id = p_transaction_id AND household_id = v_hid;

  UPDATE public.receipts
  SET is_reconciled = true,
      matched_transaction_id = p_transaction_id
  WHERE id = p_receipt_id AND household_id = v_hid;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Upgrade profiles table for independent per-user language preference
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS preferred_language TEXT NOT NULL DEFAULT 'zh';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND constraint_name = 'chk_profiles_preferred_language'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_preferred_language
      CHECK (preferred_language IN ('zh', 'en'));
  END IF;
END $$;
