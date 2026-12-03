-- ============================================================================
-- Household Smart Ledger (Dual-User Shared) - Complete Supabase Schema & RLS
-- Run this entire script once in Supabase Dashboard -> SQL Editor
-- ============================================================================

-- Enable UUID generation extension
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Core Tables
-- ----------------------------------------------------------------------------

-- 1.1 Households table
CREATE TABLE IF NOT EXISTS public.households (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  invite_code CHAR(6) NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1.2 Profiles table (linked to auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  household_id UUID REFERENCES public.households(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL DEFAULT 'Member',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_household_id ON public.profiles(household_id);

-- 1.3 Receipts table
CREATE TABLE IF NOT EXISTS public.receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  store_name TEXT NOT NULL DEFAULT 'Unknown Merchant',
  receipt_date DATE NOT NULL,
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  raw_text TEXT DEFAULT '',
  is_reconciled BOOLEAN NOT NULL DEFAULT false,
  matched_transaction_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_receipts_household_date ON public.receipts(household_id, receipt_date DESC);
CREATE INDEX IF NOT EXISTS idx_receipts_unreconciled ON public.receipts(household_id, is_reconciled, total_amount);

-- 1.4 Receipt Items table
-- Note: sub_category values match the frontend/Gemini category enum
CREATE TABLE IF NOT EXISTS public.receipt_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_id UUID NOT NULL REFERENCES public.receipts(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  clean_name TEXT NOT NULL,
  price NUMERIC(12, 2) NOT NULL,
  sub_category TEXT NOT NULL DEFAULT '其他' CHECK (
    sub_category IN ('生鲜食材', '零食饮料', '日用百货', '调味干货', '其他')
  )
);

CREATE INDEX IF NOT EXISTS idx_receipt_items_receipt_id ON public.receipt_items(receipt_id);

-- 1.5 Bank Transactions table
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  post_date DATE NOT NULL,
  merchant TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  is_internal_transfer BOOLEAN NOT NULL DEFAULT false,
  receipt_id UUID NULL UNIQUE REFERENCES public.receipts(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_transactions_household_date ON public.transactions(household_id, post_date DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_unmatched ON public.transactions(household_id, receipt_id, amount);

-- Add deferred foreign key from receipts.matched_transaction_id -> transactions.id
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE constraint_name = 'fk_receipts_matched_transaction'
      AND table_name = 'receipts'
  ) THEN
    ALTER TABLE public.receipts
      ADD CONSTRAINT fk_receipts_matched_transaction
      FOREIGN KEY (matched_transaction_id)
      REFERENCES public.transactions(id)
      ON DELETE SET NULL
      DEFERRABLE INITIALLY DEFERRED;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Auto-create Profile Trigger on User Sign Up
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT;
BEGIN
  v_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'display_name'), ''),
    split_part(NEW.email, '@', 1),
    'New Member'
  );

  INSERT INTO public.profiles (id, display_name)
  VALUES (NEW.id, v_name)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 3. Row Level Security (RLS) Policies - Household Isolation
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_my_household_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT household_id FROM public.profiles WHERE id = auth.uid();
$$;

ALTER TABLE public.households ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipt_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

-- households policies
DROP POLICY IF EXISTS "households_select_own" ON public.households;
CREATE POLICY "households_select_own" ON public.households
  FOR SELECT USING (id = public.get_my_household_id());

DROP POLICY IF EXISTS "households_update_own" ON public.households;
CREATE POLICY "households_update_own" ON public.households
  FOR UPDATE USING (id = public.get_my_household_id())
  WITH CHECK (id = public.get_my_household_id());

-- profiles policies (users can view themselves and members in the same household)
DROP POLICY IF EXISTS "profiles_select_household" ON public.profiles;
CREATE POLICY "profiles_select_household" ON public.profiles
  FOR SELECT USING (
    id = auth.uid()
    OR (household_id IS NOT NULL AND household_id = public.get_my_household_id())
  );

DROP POLICY IF EXISTS "profiles_insert_self" ON public.profiles;
CREATE POLICY "profiles_insert_self" ON public.profiles
  FOR INSERT WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "profiles_update_self" ON public.profiles;
CREATE POLICY "profiles_update_self" ON public.profiles
  FOR UPDATE USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- receipts policies
DROP POLICY IF EXISTS "receipts_select_household" ON public.receipts;
CREATE POLICY "receipts_select_household" ON public.receipts
  FOR SELECT USING (household_id = public.get_my_household_id());

DROP POLICY IF EXISTS "receipts_insert_household" ON public.receipts;
CREATE POLICY "receipts_insert_household" ON public.receipts
  FOR INSERT WITH CHECK (
    household_id = public.get_my_household_id()
    AND user_id = auth.uid()
  );

DROP POLICY IF EXISTS "receipts_update_household" ON public.receipts;
CREATE POLICY "receipts_update_household" ON public.receipts
  FOR UPDATE USING (household_id = public.get_my_household_id())
  WITH CHECK (household_id = public.get_my_household_id());

DROP POLICY IF EXISTS "receipts_delete_household" ON public.receipts;
CREATE POLICY "receipts_delete_household" ON public.receipts
  FOR DELETE USING (household_id = public.get_my_household_id());

-- receipt_items policies
DROP POLICY IF EXISTS "receipt_items_all_household" ON public.receipt_items;
CREATE POLICY "receipt_items_all_household" ON public.receipt_items
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.receipts r
      WHERE r.id = receipt_id
        AND r.household_id = public.get_my_household_id()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.receipts r
      WHERE r.id = receipt_id
        AND r.household_id = public.get_my_household_id()
    )
  );

-- transactions policies
DROP POLICY IF EXISTS "transactions_select_household" ON public.transactions;
CREATE POLICY "transactions_select_household" ON public.transactions
  FOR SELECT USING (household_id = public.get_my_household_id());

DROP POLICY IF EXISTS "transactions_insert_household" ON public.transactions;
CREATE POLICY "transactions_insert_household" ON public.transactions
  FOR INSERT WITH CHECK (
    household_id = public.get_my_household_id()
    AND user_id = auth.uid()
  );

DROP POLICY IF EXISTS "transactions_update_household" ON public.transactions;
CREATE POLICY "transactions_update_household" ON public.transactions
  FOR UPDATE USING (household_id = public.get_my_household_id())
  WITH CHECK (household_id = public.get_my_household_id());

DROP POLICY IF EXISTS "transactions_delete_household" ON public.transactions;
CREATE POLICY "transactions_delete_household" ON public.transactions
  FOR DELETE USING (household_id = public.get_my_household_id());

-- ----------------------------------------------------------------------------
-- 4. Household Onboarding & Atomic Reconciliation RPC Functions
-- ----------------------------------------------------------------------------

-- Generate a random 6-character unambiguous invite code (excludes 0/O/1/I)
CREATE OR REPLACE FUNCTION public.generate_invite_code()
RETURNS CHAR(6)
LANGUAGE plpgsql
AS $$
DECLARE
  chars TEXT := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  result TEXT := '';
  i INTEGER;
BEGIN
  FOR i IN 1..6 LOOP
    result := result || substr(chars, floor(random() * length(chars) + 1)::int, 1);
  END LOOP;
  RETURN result::CHAR(6);
END;
$$;

-- Create a new household and attach the current user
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

  -- Ensure profile row exists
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

  RETURN v_household;
END;
$$;

-- Join an existing household using a 6-character invite code (max 2 members)
CREATE OR REPLACE FUNCTION public.join_household_by_invite(p_invite_code TEXT)
RETURNS public.households
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_code TEXT := upper(trim(COALESCE(p_invite_code, '')));
  v_household public.households;
  v_member_count INT;
  v_already_member BOOLEAN;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in before joining a household';
  END IF;

  IF char_length(v_code) <> 6 THEN
    RAISE EXCEPTION 'Please enter a valid 6-character invite code';
  END IF;

  SELECT * INTO v_household
  FROM public.households
  WHERE invite_code = v_code;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No household found for this invite code';
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM public.profiles WHERE id = v_uid AND household_id = v_household.id
  ) INTO v_already_member;

  IF NOT v_already_member THEN
    SELECT count(*) INTO v_member_count
    FROM public.profiles
    WHERE household_id = v_household.id;

    IF v_member_count >= 2 THEN
      RAISE EXCEPTION 'This household is already full (maximum 2 members supported)';
    END IF;
  END IF;

  INSERT INTO public.profiles (id, household_id, display_name)
  VALUES (v_uid, v_household.id, 'Member B')
  ON CONFLICT (id) DO UPDATE SET household_id = v_household.id;

  RETURN v_household;
END;
$$;

-- Atomically link a receipt and a bank transaction in both directions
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

  -- Clear any stale links on either side
  UPDATE public.receipts
  SET is_reconciled = false, matched_transaction_id = NULL
  WHERE household_id = v_hid AND matched_transaction_id = p_transaction_id;

  UPDATE public.transactions
  SET receipt_id = NULL
  WHERE household_id = v_hid AND receipt_id = p_receipt_id;

  -- Establish bidirectional link
  UPDATE public.transactions
  SET receipt_id = p_receipt_id,
      is_internal_transfer = false
  WHERE id = p_transaction_id AND household_id = v_hid;

  UPDATE public.receipts
  SET is_reconciled = true,
      matched_transaction_id = p_transaction_id
  WHERE id = p_receipt_id AND household_id = v_hid;
END;
$$;

-- Atomically unlink a receipt and a bank transaction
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
    SET receipt_id = NULL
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

-- Reset receipt to unreconciled if its linked bank transaction is deleted
CREATE OR REPLACE FUNCTION public.reset_receipt_on_tx_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.receipt_id IS NOT NULL THEN
    UPDATE public.receipts
    SET is_reconciled = false,
        matched_transaction_id = NULL
    WHERE id = OLD.receipt_id;
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS on_transaction_deleted ON public.transactions;
CREATE TRIGGER on_transaction_deleted
  AFTER DELETE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.reset_receipt_on_tx_delete();

-- Regenerate a new 6-character household invite code
CREATE OR REPLACE FUNCTION public.regenerate_invite_code()
RETURNS CHAR(6)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hid UUID := public.get_my_household_id();
  v_code CHAR(6);
  v_attempts INT := 0;
BEGIN
  IF v_hid IS NULL THEN
    RAISE EXCEPTION 'User does not belong to any household';
  END IF;

  LOOP
    v_attempts := v_attempts + 1;
    v_code := public.generate_invite_code();
    BEGIN
      UPDATE public.households SET invite_code = v_code WHERE id = v_hid;
      RETURN v_code;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempts > 10 THEN
        RAISE EXCEPTION 'Failed to regenerate invite code, please try again';
      END IF;
    END;
  END LOOP;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Enable Supabase Realtime Publication
-- ----------------------------------------------------------------------------

DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY['households', 'profiles', 'receipts', 'receipt_items', 'transactions'];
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
