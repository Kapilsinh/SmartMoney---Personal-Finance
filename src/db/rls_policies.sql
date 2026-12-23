-- Personal Finance 360 — PostgreSQL Row Level Security (RLS) Policies
-- Compatible with PostgreSQL session setting `app.current_user_id` (and adaptable to Supabase `auth.uid()`).
-- Every private financial table isolates rows strictly to its authenticated owner.

DO $$
DECLARE
  tbl text;
  user_scoped_tables text[] := ARRAY[
    'consent_records',
    'user_subscriptions',
    'financial_accounts',
    'account_balances',
    'transaction_categories',
    'transaction_tags',
    'income_sources',
    'income_records',
    'transactions',
    'budgets',
    'budget_categories',
    'investment_accounts',
    'investment_assets',
    'investment_transactions',
    'mutual_funds',
    'mutual_fund_holdings',
    'sip_plans',
    'stock_holdings',
    'stock_transactions',
    'asset_records',
    'asset_valuations',
    'loans',
    'loan_schedules',
    'loan_payments',
    'loan_prepayments',
    'credit_cards',
    'card_transactions',
    'financial_goals',
    'goal_contributions',
    'recurring_bills',
    'notes',
    'insurance_policies',
    'tax_profiles',
    'tax_deductions',
    'imported_files',
    'import_jobs',
    'user_integrations',
    'sync_logs',
    'ai_conversations',
    'ai_messages',
    'notifications'
  ];
BEGIN
  -- Profiles table: users can only read/update their own profile
  ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS profiles_owner_policy ON profiles;
  CREATE POLICY profiles_owner_policy ON profiles
    USING (id::text = current_setting('app.current_user_id', true))
    WITH CHECK (id::text = current_setting('app.current_user_id', true));

  -- Households: owner or active household member
  ALTER TABLE households ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS households_member_policy ON households;
  CREATE POLICY households_member_policy ON households
    USING (
      owner_user_id::text = current_setting('app.current_user_id', true)
      OR EXISTS (
        SELECT 1 FROM household_members hm
        WHERE hm.household_id = households.id
          AND hm.user_id::text = current_setting('app.current_user_id', true)
          AND hm.status = 'active'
      )
    );

  -- Apply strict owner-only policies to every private user-scoped financial table
  FOREACH tbl IN ARRAY user_scoped_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I_owner_isolation ON %I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_owner_isolation ON %I USING (user_id::text = current_setting(''app.current_user_id'', true)) WITH CHECK (user_id::text = current_setting(''app.current_user_id'', true));',
      tbl,
      tbl
    );
  END LOOP;
END $$;
