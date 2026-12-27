-- ====================================================================
-- AI Commerce OS - Supabase Multi-Tenancy & RLS Schema
-- Phase 1: Database & Strict Organization Isolation
-- ====================================================================

-- 0. Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Fixed Demo Store Organization UUID for demo sandbox
-- a0000000-0000-0000-0000-000000000001

-- 1. PROFILES (Linked to auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT,
    avatar_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. ORGANIZATIONS (Multi-Tenant Hub)
CREATE TABLE IF NOT EXISTS public.organizations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    slug TEXT UNIQUE,
    country TEXT DEFAULT 'Myanmar',
    currency TEXT DEFAULT 'MMK',
    tone_of_voice TEXT DEFAULT 'Friendly, professional, tech-savvy',
    settings JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. ORGANIZATION MEMBERS (Tenant Membership & Roles)
CREATE TABLE IF NOT EXISTS public.organization_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'manager', 'marketing', 'sales', 'support')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(org_id, user_id)
);

-- 4. PRODUCTS (Tenant Isolated)
CREATE TABLE IF NOT EXISTS public.products (
    id TEXT PRIMARY KEY,
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    sku TEXT,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'General',
    price_mmk NUMERIC NOT NULL DEFAULT 0,
    price_usd NUMERIC NOT NULL DEFAULT 0,
    discount_price_mmk NUMERIC,
    discount_price_usd NUMERIC,
    stock_quantity INT NOT NULL DEFAULT 0,
    reserved_quantity INT NOT NULL DEFAULT 0,
    low_stock_threshold INT NOT NULL DEFAULT 3,
    image_url TEXT,
    description TEXT,
    tags JSONB DEFAULT '[]'::jsonb,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. CUSTOMERS (Tenant CRM & Customer Memory)
CREATE TABLE IF NOT EXISTS public.customers (
    id TEXT PRIMARY KEY,
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    country TEXT DEFAULT 'Myanmar',
    language TEXT DEFAULT 'en',
    messaging_handles JSONB DEFAULT '{}'::jsonb,
    lifecycle_stage TEXT DEFAULT 'lead',
    tags JSONB DEFAULT '[]'::jsonb,
    notes JSONB DEFAULT '[]'::jsonb,
    total_orders INT DEFAULT 0,
    total_spent_mmk NUMERIC DEFAULT 0,
    average_order_value_mmk NUMERIC DEFAULT 0,
    product_interests JSONB DEFAULT '[]'::jsonb,
    buying_intent_score INT DEFAULT 50,
    price_sensitivity TEXT DEFAULT 'medium',
    churn_risk TEXT DEFAULT 'low',
    ai_summary TEXT,
    recommended_follow_up TEXT,
    marketing_consent BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    last_interaction_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. CONVERSATIONS (Multi-Channel Unified Inbox)
CREATE TABLE IF NOT EXISTS public.conversations (
    id TEXT PRIMARY KEY,
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    channel TEXT NOT NULL DEFAULT 'telegram',
    customer_id TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    unread BOOLEAN DEFAULT false,
    priority TEXT DEFAULT 'medium',
    lead_temperature TEXT DEFAULT 'warm',
    ai_confidence_score INT DEFAULT 85,
    human_handoff_required BOOLEAN DEFAULT false,
    status TEXT NOT NULL DEFAULT 'active',
    assigned_to_role TEXT DEFAULT 'sales',
    last_message TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. MESSAGES (Conversation Message History)
CREATE TABLE IF NOT EXISTS public.messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    conversation_id TEXT NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    sender TEXT NOT NULL CHECK (sender IN ('customer', 'ai', 'agent')),
    sender_name TEXT,
    text TEXT NOT NULL,
    channel TEXT DEFAULT 'web_chat',
    metadata JSONB DEFAULT '{}'::jsonb,
    timestamp TIMESTAMPTZ DEFAULT NOW()
);

-- 8. ORDERS (Commerce & Inventory Reservation)
CREATE TABLE IF NOT EXISTS public.orders (
    id TEXT PRIMARY KEY,
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    customer_id TEXT,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    channel TEXT NOT NULL DEFAULT 'web',
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    subtotal_mmk NUMERIC NOT NULL DEFAULT 0,
    discount_mmk NUMERIC NOT NULL DEFAULT 0,
    delivery_fee_mmk NUMERIC NOT NULL DEFAULT 0,
    total_amount_mmk NUMERIC NOT NULL DEFAULT 0,
    total_usd NUMERIC NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'draft',
    payment_method TEXT DEFAULT 'kpay',
    payment_status TEXT DEFAULT 'pending',
    shipping_address TEXT NOT NULL,
    notes TEXT,
    source_campaign_id TEXT,
    source_conversation_id TEXT,
    created_via_ai BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 9. CAMPAIGNS (AI Marketing Autopilot)
CREATE TABLE IF NOT EXISTS public.campaigns (
    id TEXT PRIMARY KEY,
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    objective TEXT NOT NULL,
    target_audience TEXT NOT NULL,
    budget_usd NUMERIC NOT NULL DEFAULT 100,
    recommended_product_ids JSONB DEFAULT '[]'::jsonb,
    value_proposition TEXT NOT NULL,
    offer_details TEXT NOT NULL,
    channels JSONB DEFAULT '[]'::jsonb,
    content JSONB DEFAULT '{}'::jsonb,
    creative_brief JSONB DEFAULT '{}'::jsonb,
    hashtags JSONB DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'draft',
    start_date TIMESTAMPTZ,
    end_date TIMESTAMPTZ,
    kpis JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. SCHEDULED POSTS
CREATE TABLE IF NOT EXISTS public.scheduled_posts (
    id TEXT PRIMARY KEY,
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    campaign_id TEXT,
    channel TEXT NOT NULL,
    content TEXT NOT NULL,
    image_url TEXT,
    scheduled_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'draft',
    external_post_id TEXT,
    published_at TIMESTAMPTZ,
    error_message TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 11. APPROVALS (Human Governance & AI Guardrails)
CREATE TABLE IF NOT EXISTS public.approvals (
    id TEXT PRIMARY KEY,
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    type TEXT NOT NULL DEFAULT 'apply_discount',
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    risk_level TEXT NOT NULL CHECK (risk_level IN ('low', 'medium', 'high')),
    requested_by TEXT NOT NULL DEFAULT 'ai',
    requester_name TEXT NOT NULL,
    payload JSONB DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    reviewed_by TEXT,
    decision_notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    decided_at TIMESTAMPTZ
);

-- 12. AI ACTIONS LOG (Persistent Tool Execution Audit)
CREATE TABLE IF NOT EXISTS public.ai_actions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    tool_name TEXT NOT NULL,
    arguments JSONB,
    result JSONB,
    executed_at TIMESTAMPTZ DEFAULT NOW()
);

-- 13. AI RECOMMENDATIONS
CREATE TABLE IF NOT EXISTS public.ai_recommendations (
    id TEXT PRIMARY KEY,
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    supporting_data TEXT NOT NULL,
    suggested_action TEXT NOT NULL,
    action_type TEXT NOT NULL,
    payload JSONB,
    confidence_score INT DEFAULT 95,
    dismissed BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 14. AUDIT LOGS
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id TEXT PRIMARY KEY,
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    details TEXT NOT NULL,
    timestamp TIMESTAMPTZ DEFAULT NOW()
);

-- 15. KNOWLEDGE DOCS (Store Policies, FAQs, Payment Guides)
CREATE TABLE IF NOT EXISTS public.knowledge_docs (
    id TEXT PRIMARY KEY,
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ====================================================================
-- IDEMPOTENT MIGRATIONS FOR EXISTING DATABASES
-- (CREATE TABLE IF NOT EXISTS does not add columns to older tables)
-- ====================================================================

-- Ensure organizations has all required columns (including settings JSONB)
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS slug TEXT;
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS country TEXT DEFAULT 'Myanmar';
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'MMK';
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS tone_of_voice TEXT DEFAULT 'Friendly, professional, tech-savvy';
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS settings JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Ensure messages has org_id and metadata columns required by RLS & app queries
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS sender_name TEXT;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS channel TEXT DEFAULT 'web_chat';
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS timestamp TIMESTAMPTZ DEFAULT NOW();

-- Ensure conversations has all columns required by Unified Inbox & AI Agent
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS channel TEXT DEFAULT 'telegram';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS customer_id TEXT;
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS customer_name TEXT;
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS unread BOOLEAN DEFAULT false;
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS priority TEXT DEFAULT 'medium';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS lead_temperature TEXT DEFAULT 'warm';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS ai_confidence_score INT DEFAULT 85;
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS human_handoff_required BOOLEAN DEFAULT false;
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS assigned_to_role TEXT DEFAULT 'sales';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS last_message TEXT;
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Ensure products has all columns required by inventory & AI tool calling
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS sku TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'General';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS price_mmk NUMERIC DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS price_usd NUMERIC DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS discount_price_mmk NUMERIC;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS discount_price_usd NUMERIC;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS stock_quantity INT DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS reserved_quantity INT DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS low_stock_threshold INT DEFAULT 3;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS tags JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Ensure orders has all columns required by order pipeline
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS customer_id TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS items JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS subtotal_mmk NUMERIC DEFAULT 0;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS discount_mmk NUMERIC DEFAULT 0;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS delivery_fee_mmk NUMERIC DEFAULT 0;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS total_usd NUMERIC DEFAULT 0;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'pending';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS source_campaign_id TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS source_conversation_id TEXT;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS created_via_ai BOOLEAN DEFAULT true;

-- Ensure approvals has all columns required by Approval Center
ALTER TABLE public.approvals ADD COLUMN IF NOT EXISTS type TEXT DEFAULT 'apply_discount';
ALTER TABLE public.approvals ADD COLUMN IF NOT EXISTS requested_by TEXT DEFAULT 'ai';
ALTER TABLE public.approvals ADD COLUMN IF NOT EXISTS requester_name TEXT DEFAULT 'AI Assistant';
ALTER TABLE public.approvals ADD COLUMN IF NOT EXISTS payload JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.approvals ADD COLUMN IF NOT EXISTS reviewed_by TEXT;
ALTER TABLE public.approvals ADD COLUMN IF NOT EXISTS decision_notes TEXT;
ALTER TABLE public.approvals ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ;

-- Defensively ensure org_id exists on all tenant tables
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'organization_members',
        'products',
        'customers',
        'conversations',
        'messages',
        'orders',
        'campaigns',
        'scheduled_posts',
        'approvals',
        'ai_actions',
        'ai_recommendations',
        'audit_logs',
        'knowledge_docs'
    ] LOOP
        EXECUTE format(
            'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE',
            tbl
        );
        -- If an older UUID organization_id column exists, backfill org_id safely
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = tbl
              AND column_name = 'organization_id'
              AND data_type = 'uuid'
        ) THEN
            EXECUTE format(
                'UPDATE public.%I SET org_id = organization_id WHERE org_id IS NULL AND organization_id IS NOT NULL',
                tbl
            );
        END IF;
    END LOOP;
END $$;

-- Backfill messages.org_id from parent conversations when missing
UPDATE public.messages m
SET org_id = c.org_id
FROM public.conversations c
WHERE m.conversation_id::text = c.id::text
  AND m.org_id IS NULL;

-- ====================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES FOR TRUE TENANT ISOLATION
-- ====================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_docs ENABLE ROW LEVEL SECURITY;

-- Helper function: Verify authenticated user's organization membership
CREATE OR REPLACE FUNCTION public.is_org_member(check_org_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN FALSE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.organization_members
        WHERE org_id = check_org_id AND user_id = auth.uid()
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Demo Org ID Constant
-- 'a0000000-0000-0000-0000-000000000001'::uuid

-- --------------------------------------------------------------------
-- 1. Profiles RLS
-- --------------------------------------------------------------------
DROP POLICY IF EXISTS "Allow users select own profile" ON public.profiles;
CREATE POLICY "Allow users select own profile" ON public.profiles
    FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "Allow users update own profile" ON public.profiles;
CREATE POLICY "Allow users update own profile" ON public.profiles
    FOR UPDATE USING (auth.uid() = id);

DROP POLICY IF EXISTS "Allow users insert own profile" ON public.profiles;
CREATE POLICY "Allow users insert own profile" ON public.profiles
    FOR INSERT WITH CHECK (auth.uid() = id);

-- --------------------------------------------------------------------
-- 2. Organizations RLS
-- --------------------------------------------------------------------
DROP POLICY IF EXISTS "Allow select organization" ON public.organizations;
CREATE POLICY "Allow select organization" ON public.organizations
    FOR SELECT USING (
        id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(id)
    );

DROP POLICY IF EXISTS "Allow insert organization" ON public.organizations;
CREATE POLICY "Allow insert organization" ON public.organizations
    FOR INSERT WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Allow update organization" ON public.organizations;
CREATE POLICY "Allow update organization" ON public.organizations
    FOR UPDATE USING (public.is_org_member(id));

-- --------------------------------------------------------------------
-- 3. Organization Members RLS
-- --------------------------------------------------------------------
DROP POLICY IF EXISTS "Allow select organization_members" ON public.organization_members;
CREATE POLICY "Allow select organization_members" ON public.organization_members
    FOR SELECT USING (
        user_id = auth.uid()
        OR public.is_org_member(org_id)
    );

DROP POLICY IF EXISTS "Allow insert organization_members" ON public.organization_members;
CREATE POLICY "Allow insert organization_members" ON public.organization_members
    FOR INSERT WITH CHECK (
        user_id = auth.uid()
        OR public.is_org_member(org_id)
    );

-- --------------------------------------------------------------------
-- 4. Products Tenant Isolation RLS
-- --------------------------------------------------------------------
DROP POLICY IF EXISTS "Products isolation select" ON public.products;
CREATE POLICY "Products isolation select" ON public.products
    FOR SELECT USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

DROP POLICY IF EXISTS "Products isolation modify" ON public.products;
CREATE POLICY "Products isolation modify" ON public.products
    FOR ALL USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    )
    WITH CHECK (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

-- --------------------------------------------------------------------
-- 5. Customers Tenant Isolation RLS
-- --------------------------------------------------------------------
DROP POLICY IF EXISTS "Customers isolation select" ON public.customers;
CREATE POLICY "Customers isolation select" ON public.customers
    FOR SELECT USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

DROP POLICY IF EXISTS "Customers isolation modify" ON public.customers;
CREATE POLICY "Customers isolation modify" ON public.customers
    FOR ALL USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    )
    WITH CHECK (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

-- --------------------------------------------------------------------
-- 6. Orders Tenant Isolation RLS
-- --------------------------------------------------------------------
DROP POLICY IF EXISTS "Orders isolation select" ON public.orders;
CREATE POLICY "Orders isolation select" ON public.orders
    FOR SELECT USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

DROP POLICY IF EXISTS "Orders isolation modify" ON public.orders;
CREATE POLICY "Orders isolation modify" ON public.orders
    FOR ALL USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    )
    WITH CHECK (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

-- --------------------------------------------------------------------
-- 7. Conversations & Messages Isolation RLS
-- --------------------------------------------------------------------
DROP POLICY IF EXISTS "Conversations isolation select" ON public.conversations;
CREATE POLICY "Conversations isolation select" ON public.conversations
    FOR SELECT USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

DROP POLICY IF EXISTS "Conversations isolation modify" ON public.conversations;
CREATE POLICY "Conversations isolation modify" ON public.conversations
    FOR ALL USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    )
    WITH CHECK (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

DROP POLICY IF EXISTS "Messages isolation select" ON public.messages;
CREATE POLICY "Messages isolation select" ON public.messages
    FOR SELECT USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
        OR EXISTS (
            SELECT 1 FROM public.conversations c
            WHERE c.id = conversation_id
            AND (c.org_id = 'a0000000-0000-0000-0000-000000000001'::uuid OR public.is_org_member(c.org_id))
        )
    );

DROP POLICY IF EXISTS "Messages isolation modify" ON public.messages;
CREATE POLICY "Messages isolation modify" ON public.messages
    FOR ALL USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
        OR EXISTS (
            SELECT 1 FROM public.conversations c
            WHERE c.id = conversation_id
            AND (c.org_id = 'a0000000-0000-0000-0000-000000000001'::uuid OR public.is_org_member(c.org_id))
        )
    );

-- --------------------------------------------------------------------
-- 8. Campaigns & Scheduled Posts RLS
-- --------------------------------------------------------------------
DROP POLICY IF EXISTS "Campaigns isolation select" ON public.campaigns;
CREATE POLICY "Campaigns isolation select" ON public.campaigns
    FOR SELECT USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

DROP POLICY IF EXISTS "Campaigns isolation modify" ON public.campaigns;
CREATE POLICY "Campaigns isolation modify" ON public.campaigns
    FOR ALL USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

DROP POLICY IF EXISTS "Posts isolation select" ON public.scheduled_posts;
CREATE POLICY "Posts isolation select" ON public.scheduled_posts
    FOR SELECT USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

DROP POLICY IF EXISTS "Posts isolation modify" ON public.scheduled_posts;
CREATE POLICY "Posts isolation modify" ON public.scheduled_posts
    FOR ALL USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

-- --------------------------------------------------------------------
-- 9. Approvals & AI Actions RLS
-- --------------------------------------------------------------------
DROP POLICY IF EXISTS "Approvals isolation select" ON public.approvals;
CREATE POLICY "Approvals isolation select" ON public.approvals
    FOR SELECT USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

DROP POLICY IF EXISTS "Approvals isolation modify" ON public.approvals;
CREATE POLICY "Approvals isolation modify" ON public.approvals
    FOR ALL USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

DROP POLICY IF EXISTS "AI actions isolation select" ON public.ai_actions;
CREATE POLICY "AI actions isolation select" ON public.ai_actions
    FOR SELECT USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

DROP POLICY IF EXISTS "AI actions isolation insert" ON public.ai_actions;
CREATE POLICY "AI actions isolation insert" ON public.ai_actions
    FOR INSERT WITH CHECK (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

-- --------------------------------------------------------------------
-- 10. AI Recommendations, Audit Logs & Knowledge Docs RLS
-- --------------------------------------------------------------------
DROP POLICY IF EXISTS "Recommendations isolation select" ON public.ai_recommendations;
CREATE POLICY "Recommendations isolation select" ON public.ai_recommendations
    FOR SELECT USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

DROP POLICY IF EXISTS "Recommendations isolation modify" ON public.ai_recommendations;
CREATE POLICY "Recommendations isolation modify" ON public.ai_recommendations
    FOR ALL USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

DROP POLICY IF EXISTS "Audit logs isolation select" ON public.audit_logs;
CREATE POLICY "Audit logs isolation select" ON public.audit_logs
    FOR SELECT USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

DROP POLICY IF EXISTS "Audit logs isolation insert" ON public.audit_logs;
CREATE POLICY "Audit logs isolation insert" ON public.audit_logs
    FOR INSERT WITH CHECK (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

DROP POLICY IF EXISTS "Knowledge isolation select" ON public.knowledge_docs;
CREATE POLICY "Knowledge isolation select" ON public.knowledge_docs
    FOR SELECT USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

DROP POLICY IF EXISTS "Knowledge isolation modify" ON public.knowledge_docs;
CREATE POLICY "Knowledge isolation modify" ON public.knowledge_docs
    FOR ALL USING (
        org_id = 'a0000000-0000-0000-0000-000000000001'::uuid
        OR public.is_org_member(org_id)
    );

-- ====================================================================
-- SEED DEMO STORE RECORD (Ensures foreign key constraints always hold)
-- ====================================================================
INSERT INTO public.organizations (id, name, slug, country, currency, tone_of_voice)
VALUES (
    'a0000000-0000-0000-0000-000000000001'::uuid,
    'NovaTech Myanmar (Demo Store)',
    'demo-store',
    'Myanmar',
    'MMK',
    'Friendly, professional, and knowledgeable tech advisor'
)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    country = EXCLUDED.country,
    currency = EXCLUDED.currency,
    tone_of_voice = EXCLUDED.tone_of_voice;

-- Refresh PostgREST API schema cache so new tables and columns are visible immediately
NOTIFY pgrst, 'reload schema';
