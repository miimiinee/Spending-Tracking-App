-- ============================================================================
-- Household Smart Ledger - Incremental Migration Script (v2 Upgrade)
-- Safe to run on existing Supabase databases without losing existing data.
-- Run in Supabase Dashboard -> SQL Editor
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Upgrade transactions table (income/expense/transfer, status, tags, notes)
-- ----------------------------------------------------------------------------

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS tx_type TEXT NOT NULL DEFAULT 'expense',
  ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS reconciliation_status TEXT NULL;

-- Add CHECK constraints safely if not already present
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'transactions'
      AND constraint_name = 'chk_transactions_tx_type'
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT chk_transactions_tx_type
      CHECK (tx_type IN ('expense', 'income', 'transfer'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'transactions'
      AND constraint_name = 'chk_transactions_reconciliation_status'
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT chk_transactions_reconciliation_status
      CHECK (
        reconciliation_status IS NULL
        OR reconciliation_status IN ('reconciled', 'pending', 'missing_receipt')
      );
  END IF;
END $$;

-- Preserve existing internal transfers in tx_type
UPDATE public.transactions
SET tx_type = 'transfer'
WHERE is_internal_transfer = true
  AND tx_type <> 'transfer';

-- Keep tx_type and is_internal_transfer synchronized
CREATE OR REPLACE FUNCTION public.sync_transaction_type_and_transfer()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.tx_type = 'transfer' THEN
    NEW.is_internal_transfer := true;
    NEW.receipt_id := NULL;
  ELSIF NEW.is_internal_transfer = true AND (TG_OP = 'INSERT' OR NEW.tx_type = OLD.tx_type) THEN
    NEW.tx_type := 'transfer';
  ELSE
    NEW.is_internal_transfer := false;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_tx_type ON public.transactions;
CREATE TRIGGER trg_sync_tx_type
  BEFORE INSERT OR UPDATE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.sync_transaction_type_and_transfer();

-- ----------------------------------------------------------------------------
-- 2. Upgrade receipt_items & receipts (support custom categories and item notes)
-- ----------------------------------------------------------------------------

-- Drop old hardcoded sub_category CHECK constraint on receipt_items
DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.receipt_items'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%sub_category%'
  LOOP
    EXECUTE format('ALTER TABLE public.receipt_items DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE public.receipt_items
  ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT '';

ALTER TABLE public.receipts
  ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT '';

-- ----------------------------------------------------------------------------
-- 3. Create custom categories table
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  type TEXT NOT NULL CHECK (type IN ('expense', 'income')),
  color TEXT NOT NULL DEFAULT '#10b981',
  icon TEXT NOT NULL DEFAULT 'Tag',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (household_id, type, name)
);

CREATE INDEX IF NOT EXISTS idx_categories_household ON public.categories(household_id, type, sort_order);

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "categories_select_household" ON public.categories;
CREATE POLICY "categories_select_household" ON public.categories
  FOR SELECT USING (household_id = public.get_my_household_id());

DROP POLICY IF EXISTS "categories_insert_household" ON public.categories;
CREATE POLICY "categories_insert_household" ON public.categories
  FOR INSERT WITH CHECK (household_id = public.get_my_household_id());

DROP POLICY IF EXISTS "categories_update_household" ON public.categories;
CREATE POLICY "categories_update_household" ON public.categories
  FOR UPDATE USING (household_id = public.get_my_household_id())
  WITH CHECK (household_id = public.get_my_household_id());

DROP POLICY IF EXISTS "categories_delete_household" ON public.categories;
CREATE POLICY "categories_delete_household" ON public.categories
  FOR DELETE USING (household_id = public.get_my_household_id());

-- ----------------------------------------------------------------------------
-- 4. Create budgets table (monthly baseline + optional weekly/yearly overrides)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  category_id UUID NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  monthly_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (monthly_amount >= 0),
  weekly_amount NUMERIC(12, 2) NULL CHECK (weekly_amount IS NULL OR weekly_amount >= 0),
  yearly_amount NUMERIC(12, 2) NULL CHECK (yearly_amount IS NULL OR yearly_amount >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enforce one budget row per category (or NULL for overall household baseline)
CREATE UNIQUE INDEX IF NOT EXISTS idx_budgets_unique_scope
  ON public.budgets (
    household_id,
    COALESCE(category_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "budgets_select_household" ON public.budgets;
CREATE POLICY "budgets_select_household" ON public.budgets
  FOR SELECT USING (household_id = public.get_my_household_id());

DROP POLICY IF EXISTS "budgets_insert_household" ON public.budgets;
CREATE POLICY "budgets_insert_household" ON public.budgets
  FOR INSERT WITH CHECK (household_id = public.get_my_household_id());

DROP POLICY IF EXISTS "budgets_update_household" ON public.budgets;
CREATE POLICY "budgets_update_household" ON public.budgets
  FOR UPDATE USING (household_id = public.get_my_household_id())
  WITH CHECK (household_id = public.get_my_household_id());

DROP POLICY IF EXISTS "budgets_delete_household" ON public.budgets;
CREATE POLICY "budgets_delete_household" ON public.budgets
  FOR DELETE USING (household_id = public.get_my_household_id());

-- ----------------------------------------------------------------------------
-- 5. Seed default categories for existing and newly created households
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.seed_default_categories(p_household_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_household_id IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.categories (household_id, name, type, color, icon, sort_order)
  VALUES
    (p_household_id, '生鲜食材', 'expense', '#10b981', 'Carrot', 1),
    (p_household_id, '零食饮料', 'expense', '#f59e0b', 'Coffee', 2),
    (p_household_id, '日用百货', 'expense', '#3b82f6', 'ShoppingBag', 3),
    (p_household_id, '调味干货', 'expense', '#8b5cf6', 'Utensils', 4),
    (p_household_id, '餐饮美食', 'expense', '#ef4444', 'UtensilsCrossed', 5),
    (p_household_id, '交通出行', 'expense', '#06b6d4', 'Car', 6),
    (p_household_id, '居家水电', 'expense', '#6366f1', 'Home', 7),
    (p_household_id, '娱乐购物', 'expense', '#ec4899', 'Sparkles', 8),
    (p_household_id, '其他', 'expense', '#64748b', 'Tag', 9),
    (p_household_id, '工资薪金', 'income', '#10b981', 'Briefcase', 1),
    (p_household_id, '奖金绩效', 'income', '#f59e0b', 'Award', 2),
    (p_household_id, '副业兼职', 'income', '#3b82f6', 'Laptop', 3),
    (p_household_id, '理财收益', 'income', '#8b5cf6', 'TrendingUp', 4),
    (p_household_id, '其他收入', 'income', '#64748b', 'Wallet', 5)
  ON CONFLICT (household_id, type, name) DO NOTHING;
END;
$$;

-- Backfill existing households
DO $$
DECLARE
  h RECORD;
BEGIN
  FOR h IN SELECT id FROM public.households LOOP
    PERFORM public.seed_default_categories(h.id);
  END LOOP;
END $$;

-- Update create_household to also seed default categories automatically
CREATE OR REPLACE FUNCTION public.create_household(p_name TEXT)
RETURNS public.households
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_code CHAR(6);
  v_household public.households;
  v_attempts INT := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in before creating a household';
  END IF;

  IF char_length(trim(COALESCE(p_name, ''))) = 0 THEN
    RAISE EXCEPTION 'Household name cannot be empty';
  END IF;

  INSERT INTO public.profiles (id, display_name)
  VALUES (v_uid, 'Member A')
  ON CONFLICT (id) DO NOTHING;

  LOOP
    v_attempts := v_attempts + 1;
    v_code := public.generate_invite_code();
    BEGIN
      INSERT INTO public.households (name, invite_code)
      VALUES (trim(p_name), v_code)
      RETURNING * INTO v_household;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempts > 10 THEN
        RAISE EXCEPTION 'Failed to generate a unique invite code, please try again';
      END IF;
    END;
  END LOOP;

  UPDATE public.profiles
  SET household_id = v_household.id
  WHERE id = v_uid;

  PERFORM public.seed_default_categories(v_household.id);

  RETURN v_household;
END;
$$;

-- Update reconciliation RPCs to keep tx_type & reconciliation_status consistent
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
      reconciliation_status = 'reconciled'
  WHERE id = p_transaction_id AND household_id = v_hid;

  UPDATE public.receipts
  SET is_reconciled = true,
      matched_transaction_id = p_transaction_id
  WHERE id = p_receipt_id AND household_id = v_hid;
END;
$$;

CREATE OR REPLACE FUNCTION public.unlink_receipt_and_transaction(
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

  IF p_transaction_id IS NOT NULL THEN
    UPDATE public.transactions
    SET receipt_id = NULL,
        reconciliation_status = NULL
    WHERE id = p_transaction_id AND household_id = v_hid;
  END IF;

  IF p_receipt_id IS NOT NULL THEN
    UPDATE public.receipts
    SET is_reconciled = false,
        matched_transaction_id = NULL
    WHERE id = p_receipt_id AND household_id = v_hid;
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. Enable Realtime on new tables
-- ----------------------------------------------------------------------------

DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY['categories', 'budgets'];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;
