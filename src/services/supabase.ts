import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  Product,
  CustomerProfile,
  Order,
  Campaign,
  ApprovalRequest,
  AuditLog,
  Conversation,
  Message,
  Organization,
  ScheduledPost,
  AIRecommendation,
  KnowledgeDoc,
} from '../types';

export const DEFAULT_DEMO_ORG_UUID = 'a0000000-0000-0000-0000-000000000001';

// Deterministic UUID validator & converter
export function toValidUuid(id?: string): string {
  if (!id) return DEFAULT_DEMO_ORG_UUID;

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (uuidRegex.test(id)) return id;

  const lower = id.toLowerCase();
  if (lower.includes('novatech') || lower === 'demo_org' || lower === 'default') {
    return DEFAULT_DEMO_ORG_UUID;
  }
  if (lower.includes('shop_a') || lower.includes('silk')) {
    return 'b0000000-0000-0000-0000-000000000002';
  }
  if (lower.includes('shop_b') || lower.includes('mandalay') || lower.includes('gadget')) {
    return 'c0000000-0000-0000-0000-000000000003';
  }

  // Generate deterministic pseudo-UUID from string hash
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash << 5) - hash + id.charCodeAt(i);
    hash |= 0;
  }
  const hex = Math.abs(hash).toString(16).padStart(8, '0');
  return `d0000000-0000-0000-0000-${hex.padStart(12, '0')}`;
}

// Environment helpers for both Node & Browser
function getEnv(key: string): string {
  if (typeof process !== 'undefined' && process.env && process.env[key]) {
    return process.env[key] as string;
  }
  try {
    // @ts-ignore
    if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env[key]) {
      // @ts-ignore
      return import.meta.env[key] as string;
    }
  } catch {
    // ignore
  }
  return '';
}

const SUPABASE_URL =
  getEnv('SUPABASE_URL') ||
  getEnv('VITE_SUPABASE_URL') ||
  '';

const SUPABASE_ANON_KEY =
  getEnv('SUPABASE_ANON_KEY') ||
  getEnv('VITE_SUPABASE_ANON_KEY') ||
  getEnv('SUPABASE_PUBLISHABLE_KEY') ||
  getEnv('VITE_SUPABASE_PUBLISHABLE_KEY') ||
  '';

const SUPABASE_SERVICE_KEY =
  getEnv('SUPABASE_SERVICE_ROLE_KEY') ||
  getEnv('SUPABASE_SECRET_KEY') ||
  SUPABASE_ANON_KEY;

export function isSupabaseConfigured(): boolean {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return false;
  if (SUPABASE_ANON_KEY.includes('dummy-anon-key')) return false;
  return SUPABASE_URL.startsWith('https://') || SUPABASE_URL.startsWith('http://');
}

export function getSupabaseConfigStatus() {
  return {
    configured: isSupabaseConfigured(),
    hasUrl: Boolean(SUPABASE_URL),
    hasPublicKey: Boolean(SUPABASE_ANON_KEY && !SUPABASE_ANON_KEY.includes('dummy-anon-key')),
    hasAdminKey: Boolean(
      getEnv('SUPABASE_SERVICE_ROLE_KEY') || getEnv('SUPABASE_SECRET_KEY')
    ),
    projectHost: (() => {
      try {
        return SUPABASE_URL ? new URL(SUPABASE_URL).hostname : null;
      } catch {
        return null;
      }
    })(),
  };
}

const EFFECTIVE_SUPABASE_URL = SUPABASE_URL || 'https://placeholder.supabase.co';
const EFFECTIVE_ANON_KEY = SUPABASE_ANON_KEY || 'placeholder-anon-key';
const EFFECTIVE_SERVICE_KEY = SUPABASE_SERVICE_KEY || EFFECTIVE_ANON_KEY;

let clientInstance: SupabaseClient | null = null;
let adminInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!clientInstance) {
    clientInstance = createClient(EFFECTIVE_SUPABASE_URL, EFFECTIVE_ANON_KEY, {
      auth: {
        persistSession: typeof window !== 'undefined',
        autoRefreshToken: typeof window !== 'undefined',
      },
    });
  }
  return clientInstance;
}

export function getSupabaseAdmin(): SupabaseClient {
  if (!adminInstance) {
    adminInstance = createClient(EFFECTIVE_SUPABASE_URL, EFFECTIVE_SERVICE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return adminInstance;
}

// ---------------------------------------------------------
// AUTH & MULTI-TENANT USER ACCESS
// ---------------------------------------------------------

export async function getCurrentUser(): Promise<any | null> {
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user) return null;
    return data.user;
  } catch {
    return null;
  }
}

export async function signInWithEmail(email: string, password: string): Promise<{ data?: any; error?: any }> {
  try {
    const supabase = getSupabaseClient();
    const res = await supabase.auth.signInWithPassword({ email, password });
    return res as any;
  } catch (err: any) {
    return { data: null, error: err };
  }
}

export async function signUpWithEmail(email: string, password: string, fullName?: string): Promise<{ data?: any; error?: any }> {
  try {
    const supabase = getSupabaseClient();
    const res = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
        },
      },
    });
    return res as any;
  } catch (err: any) {
    return { data: null, error: err };
  }
}

export async function signOutUser() {
  try {
    const supabase = getSupabaseClient();
    return await supabase.auth.signOut();
  } catch (err: any) {
    return { error: err };
  }
}

export async function getUserOrganizations(userId: string): Promise<Organization[]> {
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('organization_members')
      .select('org_id, role, organizations(*)')
      .eq('user_id', userId);

    if (error || !data) return [];
    return data
      .filter((m: any) => m.organizations)
      .map((m: any) => ({
        id: m.organizations.id,
        name: m.organizations.name,
        country: m.organizations.country || 'Myanmar',
        currency: m.organizations.currency || 'MMK',
        industry: m.organizations.settings?.industry || 'Retail & Commerce',
        timeZone: m.organizations.settings?.timeZone || 'Asia/Yangon',
        description: m.organizations.settings?.description || '',
        toneOfVoice: m.organizations.tone_of_voice || 'Friendly & Professional',
        createdAt: m.organizations.created_at || new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

export async function createOrganizationForUser(
  userId: string,
  data: { name: string; country?: string; currency?: string }
): Promise<Organization | null> {
  try {
    const supabase = getSupabaseClient();
    const { data: orgData, error: orgErr } = await supabase
      .from('organizations')
      .insert({
        name: data.name,
        country: data.country || 'Myanmar',
        currency: data.currency || 'MMK',
      })
      .select()
      .single();

    if (orgErr || !orgData) {
      // Return local fallback org object if table not yet migrated
      return {
        id: `org_${Math.random().toString(36).substring(2, 9)}`,
        name: data.name,
        country: data.country || 'Myanmar',
        currency: data.currency || 'MMK',
        industry: 'Retail & Commerce',
        timeZone: 'Asia/Yangon',
        description: '',
        createdAt: new Date().toISOString(),
      };
    }

    await supabase.from('organization_members').insert({
      org_id: orgData.id,
      user_id: userId,
      role: 'owner',
    });

    return {
      id: orgData.id,
      name: orgData.name,
      country: orgData.country,
      currency: orgData.currency,
      industry: 'Retail & Commerce',
      timeZone: 'Asia/Yangon',
      description: '',
      createdAt: orgData.created_at,
    };
  } catch (err) {
    console.warn('createOrganizationForUser exception:', err);
    return null;
  }
}

export async function verifyUserOrgMembership(userId: string, orgId: string): Promise<boolean> {
  const validOrgUuid = toValidUuid(orgId);
  if (
    validOrgUuid === DEFAULT_DEMO_ORG_UUID ||
    validOrgUuid === 'b0000000-0000-0000-0000-000000000002' ||
    validOrgUuid === 'c0000000-0000-0000-0000-000000000003'
  ) {
    return true; // Built-in sandbox stores accessible
  }

  if (!isSupabaseConfigured()) {
    return false;
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('organization_members')
      .select('id')
      .eq('org_id', validOrgUuid)
      .eq('user_id', userId)
      .maybeSingle();

    if (error) return false;
    return !!data;
  } catch {
    return false;
  }
}

export async function ensureOrganizationInSupabase(orgId: string, orgName: string): Promise<void> {
  try {
    const supabase = getSupabaseAdmin();
    const validUuid = toValidUuid(orgId);
    await supabase.from('organizations').upsert(
      {
        id: validUuid,
        name: orgName,
      },
      { onConflict: 'id' }
    );
  } catch {
    // Non-blocking
  }
}

// ---------------------------------------------------------
// DATA SYNCHRONIZATION HELPERS
// ---------------------------------------------------------

function extractMissingSchemaColumn(message: string | undefined): string | null {
  if (!message) return null;
  const cacheMatch = message.match(/Could not find the '([^']+)' column of '[^']+' in the schema cache/i);
  if (cacheMatch?.[1]) return cacheMatch[1];
  const pgMatch = message.match(/column\s+"?([a-zA-Z0-9_]+)"?\s+of relation\s+"?[^"]+"?\s+does not exist/i);
  if (pgMatch?.[1]) return pgMatch[1];
  return null;
}

async function upsertWithSchemaFallback(
  table: string,
  rawPayload: Record<string, any>,
  protectedKeys: string[] = ['id', 'org_id']
): Promise<{ ok: boolean; error?: string; strippedColumns?: string[] }> {
  try {
    const supabase = getSupabaseAdmin();
    const payload: Record<string, any> = {};
    for (const [k, v] of Object.entries(rawPayload)) {
      if (v !== undefined) payload[k] = v;
    }
    const protectedSet = new Set(protectedKeys);
    const strippedColumns: string[] = [];

    for (let attempt = 0; attempt < 12; attempt++) {
      const { error } = await supabase.from(table).upsert(payload, { onConflict: 'id' });
      if (!error) {
        if (strippedColumns.length > 0) {
          console.warn(
            `[Supabase:${table}] Saved with fallback. Run supabase/schema.sql to add missing columns: ${strippedColumns.join(', ')}`
          );
        }
        return { ok: true, strippedColumns: strippedColumns.length > 0 ? strippedColumns : undefined };
      }

      const missingCol = extractMissingSchemaColumn(error.message);
      if (missingCol && !protectedSet.has(missingCol) && Object.prototype.hasOwnProperty.call(payload, missingCol)) {
        delete payload[missingCol];
        strippedColumns.push(missingCol);
        continue;
      }

      console.error(`[Supabase:${table} Upsert Error]:`, error.message, error.details || '');
      return { ok: false, error: error.message, strippedColumns: strippedColumns.length > 0 ? strippedColumns : undefined };
    }

    return { ok: false, error: `Too many missing columns on ${table} table. Please run supabase/schema.sql.` };
  } catch (err: any) {
    console.error(`[Supabase:${table} Upsert Exception]:`, err?.message);
    return { ok: false, error: err?.message || 'Unknown error' };
  }
}

async function deleteRowScopedByOrg(table: string, orgId: string, id: string): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: 'Supabase not configured.' };
  try {
    const supabase = getSupabaseAdmin();
    const validOrgUuid = toValidUuid(orgId);
    const { error } = await supabase.from(table).delete().eq('org_id', validOrgUuid).eq('id', id);
    if (error) {
      console.error(`[Supabase:${table} Delete Error]:`, error.message);
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err: any) {
    console.error(`[Supabase:${table} Delete Exception]:`, err?.message);
    return { ok: false, error: err?.message || 'Unknown error' };
  }
}

export async function syncProductToSupabase(product: Product): Promise<boolean> {
  const validOrgUuid = toValidUuid(product.organizationId);
  const res = await upsertWithSchemaFallback('products', {
    id: product.id,
    org_id: validOrgUuid,
    sku: product.sku,
    name: product.name,
    category: product.category,
    description: product.description,
    price_mmk: product.priceMMK,
    price_usd: product.priceUSD,
    discount_price_mmk: product.discountPriceMMK ?? null,
    discount_price_usd: product.discountPriceUSD ?? null,
    stock_quantity: product.stockQuantity,
    reserved_quantity: product.reservedQuantity || 0,
    low_stock_threshold: product.lowStockThreshold || 3,
    image_url: product.imageUrl,
    tags: product.tags || [],
    is_active: product.isActive ?? true,
    updated_at: new Date().toISOString(),
  });
  return res.ok;
}

export async function deleteProductFromSupabase(orgId: string, id: string): Promise<boolean> {
  return (await deleteRowScopedByOrg('products', orgId, id)).ok;
}

export async function fetchProductsFromSupabase(orgId: string): Promise<Product[]> {
  try {
    const supabase = getSupabaseAdmin();
    const validUuid = toValidUuid(orgId);
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .eq('org_id', validUuid);

    if (error || !data) return [];
    return data.map((d: any) => ({
      id: d.id,
      organizationId: d.org_id,
      sku: d.sku || '',
      name: d.name,
      category: d.category || 'General',
      description: d.description || '',
      priceMMK: Number(d.price_mmk) || 0,
      priceUSD: Number(d.price_usd) || 0,
      discountPriceMMK: d.discount_price_mmk ? Number(d.discount_price_mmk) : undefined,
      discountPriceUSD: d.discount_price_usd ? Number(d.discount_price_usd) : undefined,
      stockQuantity: Number(d.stock_quantity) || 0,
      reservedQuantity: Number(d.reserved_quantity) || 0,
      lowStockThreshold: Number(d.low_stock_threshold) || 3,
      imageUrl: d.image_url || '',
      tags: Array.isArray(d.tags) ? d.tags : [],
      isActive: d.is_active ?? true,
      createdAt: d.created_at || new Date().toISOString(),
    }));
  } catch {
    return [];
  }
}

export async function syncCustomerToSupabase(customer: CustomerProfile): Promise<boolean> {
  const validOrgUuid = toValidUuid(customer.organizationId);
  const res = await upsertWithSchemaFallback('customers', {
    id: customer.id,
    org_id: validOrgUuid,
    name: customer.name,
    phone: customer.phone,
    email: customer.email ?? null,
    country: customer.country,
    language: customer.language,
    messaging_handles: customer.messagingHandles || {},
    lifecycle_stage: customer.lifecycleStage,
    tags: customer.tags || [],
    notes: customer.notes || [],
    total_orders: customer.totalOrders || 0,
    total_spent_mmk: customer.totalSpentMMK || 0,
    average_order_value_mmk: customer.averageOrderValueMMK || 0,
    product_interests: customer.productInterests || [],
    buying_intent_score: customer.buyingIntentScore ?? 50,
    price_sensitivity: customer.priceSensitivity || 'medium',
    churn_risk: customer.churnRisk || 'low',
    ai_summary: customer.aiSummary || '',
    recommended_follow_up: customer.recommendedFollowUp ?? null,
    marketing_consent: customer.marketingConsent ?? true,
    last_interaction_at: customer.lastInteractionAt || new Date().toISOString(),
  });
  return res.ok;
}

export async function deleteCustomerFromSupabase(orgId: string, id: string): Promise<boolean> {
  return (await deleteRowScopedByOrg('customers', orgId, id)).ok;
}

export async function fetchCustomersFromSupabase(orgId: string): Promise<CustomerProfile[]> {
  try {
    const supabase = getSupabaseAdmin();
    const validUuid = toValidUuid(orgId);
    const { data, error } = await supabase
      .from('customers')
      .select('*')
      .eq('org_id', validUuid);

    if (error || !data) return [];
    return data.map((d: any) => ({
      id: d.id,
      organizationId: d.org_id,
      name: d.name,
      phone: d.phone,
      email: d.email || undefined,
      country: d.country || 'Myanmar',
      language: d.language || 'en',
      messagingHandles: d.messaging_handles || {},
      lifecycleStage: d.lifecycle_stage || 'lead',
      tags: Array.isArray(d.tags) ? d.tags : [],
      notes: Array.isArray(d.notes) ? d.notes : [],
      totalOrders: Number(d.total_orders) || 0,
      totalSpentMMK: Number(d.total_spent_mmk) || 0,
      averageOrderValueMMK: Number(d.average_order_value_mmk) || 0,
      productInterests: Array.isArray(d.product_interests) ? d.product_interests : [],
      buyingIntentScore: Number(d.buying_intent_score) || 50,
      priceSensitivity: d.price_sensitivity || 'medium',
      churnRisk: d.churn_risk || 'low',
      aiSummary: d.ai_summary || '',
      recommendedFollowUp: d.recommended_follow_up || undefined,
      marketingConsent: d.marketing_consent ?? true,
      createdAt: d.created_at || new Date().toISOString(),
      lastInteractionAt: d.last_interaction_at || new Date().toISOString(),
    }));
  } catch {
    return [];
  }
}

export async function syncOrderToSupabase(order: Order): Promise<boolean> {
  const validOrgUuid = toValidUuid(order.organizationId);
  const res = await upsertWithSchemaFallback('orders', {
    id: order.id,
    org_id: validOrgUuid,
    customer_id: order.customerId || null,
    customer_name: order.customerName,
    customer_phone: order.customerPhone,
    channel: order.channel,
    items: order.items || [],
    subtotal_mmk: order.subtotalMMK || 0,
    discount_mmk: order.discountMMK || 0,
    delivery_fee_mmk: order.deliveryFeeMMK || 0,
    total_amount_mmk: order.totalMMK || 0,
    total_usd: order.totalUSD || 0,
    status: order.status || 'draft',
    payment_method: order.paymentMethod || 'kpay',
    payment_status: order.paymentStatus || 'pending',
    shipping_address: order.deliveryAddress || '',
    notes: order.notes ?? null,
    source_campaign_id: order.sourceCampaignId ?? null,
    source_conversation_id: order.sourceConversationId ?? null,
    created_via_ai: order.createdViaAI ?? true,
  });
  return res.ok;
}

export async function deleteOrderFromSupabase(orgId: string, id: string): Promise<boolean> {
  return (await deleteRowScopedByOrg('orders', orgId, id)).ok;
}

export async function fetchOrdersFromSupabase(orgId: string): Promise<Order[]> {
  try {
    const supabase = getSupabaseAdmin();
    const validUuid = toValidUuid(orgId);
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('org_id', validUuid);

    if (error || !data) return [];
    return data.map((d: any) => ({
      id: d.id,
      organizationId: d.org_id,
      customerId: d.customer_id || '',
      customerName: d.customer_name,
      customerPhone: d.customer_phone,
      channel: d.channel || 'web_chat',
      items: Array.isArray(d.items) ? d.items : [],
      subtotalMMK: Number(d.subtotal_mmk) || 0,
      discountMMK: Number(d.discount_mmk) || 0,
      deliveryFeeMMK: Number(d.delivery_fee_mmk) || 0,
      totalMMK: Number(d.total_amount_mmk) || 0,
      totalUSD: Number(d.total_usd) || 0,
      status: d.status || 'draft',
      paymentMethod: d.payment_method || 'kpay',
      paymentStatus: d.payment_status || 'pending',
      deliveryAddress: d.shipping_address || '',
      notes: d.notes || undefined,
      sourceCampaignId: d.source_campaign_id || undefined,
      sourceConversationId: d.source_conversation_id || undefined,
      createdViaAI: d.created_via_ai ?? true,
      createdAt: d.created_at || new Date().toISOString(),
    }));
  } catch {
    return [];
  }
}

export async function syncConversationToSupabaseDetailed(conv: {
  id: string;
  orgId: string;
  channel: string;
  customerId: string;
  customerName: string;
  lastMessage?: string;
  priority?: string;
  leadTemperature?: string;
  status?: string;
}): Promise<{ ok: boolean; error?: string; strippedColumns?: string[] }> {
  const validOrgUuid = toValidUuid(conv.orgId);
  return upsertWithSchemaFallback('conversations', {
    id: conv.id,
    org_id: validOrgUuid,
    channel: conv.channel,
    customer_id: conv.customerId,
    customer_name: conv.customerName,
    last_message: conv.lastMessage || '',
    priority: conv.priority || 'medium',
    lead_temperature: conv.leadTemperature || 'warm',
    status: conv.status || 'active',
    updated_at: new Date().toISOString(),
  });
}

export async function deleteConversationFromSupabase(orgId: string, id: string): Promise<boolean> {
  return (await deleteRowScopedByOrg('conversations', orgId, id)).ok;
}

export async function syncConversationToSupabase(conv: {
  id: string;
  orgId: string;
  channel: string;
  customerId: string;
  customerName: string;
  lastMessage?: string;
  priority?: string;
  leadTemperature?: string;
  status?: string;
}): Promise<boolean> {
  const result = await syncConversationToSupabaseDetailed(conv);
  return result.ok;
}

export async function fetchConversationsFromSupabase(orgId: string): Promise<Conversation[]> {
  try {
    const supabase = getSupabaseAdmin();
    const validUuid = toValidUuid(orgId);
    const { data, error } = await supabase
      .from('conversations')
      .select('*')
      .eq('org_id', validUuid);

    if (error || !data) return [];
    return data.map((d: any) => ({
      id: d.id,
      organizationId: d.org_id,
      customerId: d.customer_id,
      channel: d.channel || 'web_chat',
      assignedToRole: d.assigned_to_role || 'sales',
      unread: d.unread ?? false,
      priority: d.priority || 'medium',
      leadTemperature: d.lead_temperature || 'warm',
      aiConfidenceScore: Number(d.ai_confidence_score) || 85,
      humanHandoffRequired: d.human_handoff_required ?? false,
      status: d.status || 'active',
      lastMessageText: d.last_message || '',
      updatedAt: d.updated_at || new Date().toISOString(),
    }));
  } catch {
    return [];
  }
}

export async function syncMessageToSupabaseDetailed(msg: {
  conversationId: string;
  orgId: string;
  sender: 'customer' | 'ai' | 'agent';
  senderName?: string;
  text: string;
  channel?: string;
  metadata?: any;
}): Promise<{ ok: boolean; error?: string; strippedColumns?: string[] }> {
  try {
    const supabase = getSupabaseAdmin();
    const validOrgUuid = toValidUuid(msg.orgId);
    const payload: Record<string, any> = {
      conversation_id: msg.conversationId,
      org_id: validOrgUuid,
      sender: msg.sender,
      sender_name: msg.senderName || '',
      text: msg.text,
      channel: msg.channel || 'web_chat',
      metadata: msg.metadata || {},
    };
    const strippedColumns: string[] = [];

    for (let attempt = 0; attempt < 8; attempt++) {
      const { error } = await supabase.from('messages').insert(payload);
      if (!error) {
        if (strippedColumns.length > 0) {
          console.warn(
            `[syncMessageToSupabase] Saved with fallback. Run supabase/schema.sql to add missing columns: ${strippedColumns.join(', ')}`
          );
        }
        return { ok: true, strippedColumns: strippedColumns.length > 0 ? strippedColumns : undefined };
      }

      const missingCol = extractMissingSchemaColumn(error.message);
      if (
        missingCol &&
        missingCol !== 'conversation_id' &&
        missingCol !== 'org_id' &&
        missingCol !== 'text' &&
        Object.prototype.hasOwnProperty.call(payload, missingCol)
      ) {
        delete payload[missingCol];
        strippedColumns.push(missingCol);
        continue;
      }

      console.error('[syncMessageToSupabase Error]:', error.message, error.details || '');
      return { ok: false, error: error.message, strippedColumns: strippedColumns.length > 0 ? strippedColumns : undefined };
    }

    return { ok: false, error: 'Too many missing columns on messages table. Please run supabase/schema.sql.' };
  } catch (err: any) {
    console.error('[syncMessageToSupabase Exception]:', err?.message);
    return { ok: false, error: err?.message || 'Unknown error' };
  }
}

export async function syncMessageToSupabase(msg: {
  conversationId: string;
  orgId: string;
  sender: 'customer' | 'ai' | 'agent';
  senderName?: string;
  text: string;
  channel?: string;
  metadata?: any;
}): Promise<boolean> {
  const result = await syncMessageToSupabaseDetailed(msg);
  return result.ok;
}

export async function syncCampaignToSupabase(campaign: Campaign): Promise<boolean> {
  const validOrgUuid = toValidUuid(campaign.organizationId);
  const res = await upsertWithSchemaFallback('campaigns', {
    id: campaign.id,
    org_id: validOrgUuid,
    title: campaign.title,
    objective: campaign.objective,
    target_audience: campaign.targetAudience,
    budget_usd: campaign.budgetUSD,
    recommended_product_ids: campaign.recommendedProductIds || [],
    value_proposition: campaign.valueProposition,
    offer_details: campaign.offerDetails,
    channels: campaign.channels || [],
    content: campaign.content || {},
    creative_brief: campaign.creativeBrief || {},
    hashtags: campaign.hashtags || [],
    status: campaign.status || 'draft',
    start_date: campaign.startDate,
    end_date: campaign.endDate,
    kpis: campaign.kpis || {},
  });
  return res.ok;
}

export async function deleteCampaignFromSupabase(orgId: string, id: string): Promise<boolean> {
  return (await deleteRowScopedByOrg('campaigns', orgId, id)).ok;
}

export async function fetchCampaignsFromSupabase(orgId: string): Promise<Campaign[]> {
  try {
    const supabase = getSupabaseAdmin();
    const validUuid = toValidUuid(orgId);
    const { data, error } = await supabase
      .from('campaigns')
      .select('*')
      .eq('org_id', validUuid);

    if (error || !data) return [];
    return data.map((d: any) => ({
      id: d.id,
      organizationId: d.org_id,
      title: d.title,
      objective: d.objective || '',
      targetAudience: d.target_audience || '',
      budgetUSD: Number(d.budget_usd) || 100,
      recommendedProductIds: Array.isArray(d.recommended_product_ids) ? d.recommended_product_ids : [],
      valueProposition: d.value_proposition || '',
      offerDetails: d.offer_details || '',
      channels: Array.isArray(d.channels) ? d.channels : [],
      content: d.content || {},
      creativeBrief: d.creative_brief || {
        visualConcept: '',
        brandColors: [],
        imagePrompt: '',
        typographyGuide: '',
        ctaText: '',
        recommendedDimensions: '',
      },
      hashtags: Array.isArray(d.hashtags) ? d.hashtags : [],
      status: d.status || 'draft',
      startDate: d.start_date || new Date().toISOString(),
      endDate: d.end_date || new Date().toISOString(),
      kpis: d.kpis || {
        expectedInquiries: 0,
        expectedOrders: 0,
        targetRevenueUSD: 0,
      },
      createdAt: d.created_at || new Date().toISOString(),
    }));
  } catch {
    return [];
  }
}

export async function syncApprovalToSupabase(approval: ApprovalRequest): Promise<boolean> {
  const validOrgUuid = toValidUuid(approval.organizationId);
  const res = await upsertWithSchemaFallback('approvals', {
    id: approval.id,
    org_id: validOrgUuid,
    type: approval.type,
    title: approval.title,
    description: approval.description,
    risk_level: approval.riskLevel || 'medium',
    requested_by: approval.requestedBy || 'ai',
    requester_name: approval.requesterName || 'AI Assistant',
    payload: approval.payload || {},
    status: approval.status || 'pending',
    reviewed_by: approval.reviewedBy ?? null,
    decision_notes: approval.decisionNotes ?? null,
    decided_at: approval.decidedAt ?? null,
  });
  return res.ok;
}

export async function fetchApprovalsFromSupabase(orgId: string): Promise<ApprovalRequest[]> {
  try {
    const supabase = getSupabaseAdmin();
    const validUuid = toValidUuid(orgId);
    const { data, error } = await supabase
      .from('approvals')
      .select('*')
      .eq('org_id', validUuid);

    if (error || !data) return [];
    return data.map((d: any) => ({
      id: d.id,
      organizationId: d.org_id,
      type: d.type || 'apply_discount',
      title: d.title,
      description: d.description || '',
      requestedBy: d.requested_by || 'ai',
      requesterName: d.requester_name || 'AI Assistant',
      riskLevel: d.risk_level || 'medium',
      payload: d.payload || {},
      status: d.status || 'pending',
      reviewedBy: d.reviewed_by,
      decisionNotes: d.decision_notes,
      createdAt: d.created_at || new Date().toISOString(),
      decidedAt: d.decided_at,
    }));
  } catch {
    return [];
  }
}

export async function syncAuditLogToSupabase(log: AuditLog): Promise<boolean> {
  const validOrgUuid = toValidUuid(log.organizationId);
  const res = await upsertWithSchemaFallback('audit_logs', {
    id: log.id,
    org_id: validOrgUuid,
    actor: log.actor,
    action: log.action,
    details: log.details,
    timestamp: log.timestamp || new Date().toISOString(),
  });
  return res.ok;
}

export async function fetchAuditLogsFromSupabase(orgId: string): Promise<AuditLog[]> {
  try {
    const supabase = getSupabaseAdmin();
    const validUuid = toValidUuid(orgId);
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .eq('org_id', validUuid);

    if (error || !data) return [];
    return data.map((d: any) => ({
      id: d.id,
      organizationId: d.org_id,
      actor: d.actor,
      action: d.action,
      details: d.details,
      timestamp: d.timestamp || new Date().toISOString(),
    }));
  } catch {
    return [];
  }
}

export async function fetchMessagesFromSupabase(orgId: string, conversationId?: string): Promise<Message[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const supabase = getSupabaseAdmin();
    const validUuid = toValidUuid(orgId);
    let query = supabase
      .from('messages')
      .select('*')
      .eq('org_id', validUuid)
      .order('timestamp', { ascending: true });
    if (conversationId) {
      query = query.eq('conversation_id', conversationId);
    }
    const { data, error } = await query;
    if (error || !data) return [];
    return data.map((d: any) => ({
      id: d.id,
      conversationId: d.conversation_id,
      sender: d.sender || 'customer',
      senderName: d.sender_name || undefined,
      text: d.text || '',
      channel: d.channel || 'web_chat',
      metadata: d.metadata || undefined,
      createdAt: d.timestamp || new Date().toISOString(),
    }));
  } catch {
    return [];
  }
}

export async function syncScheduledPostToSupabase(post: ScheduledPost): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const validOrgUuid = toValidUuid(post.organizationId);
  const res = await upsertWithSchemaFallback('scheduled_posts', {
    id: post.id,
    org_id: validOrgUuid,
    campaign_id: post.campaignId || null,
    channel: post.channel,
    content: post.content,
    image_url: post.imageUrl || null,
    scheduled_at: post.scheduledAt,
    status: post.status,
    external_post_id: post.externalPostId || null,
    published_at: post.publishedAt || null,
    error_message: post.errorMessage || null,
  });
  return res.ok;
}

export async function deleteScheduledPostFromSupabase(orgId: string, id: string): Promise<boolean> {
  return (await deleteRowScopedByOrg('scheduled_posts', orgId, id)).ok;
}

export async function fetchScheduledPostsFromSupabase(orgId: string): Promise<ScheduledPost[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const supabase = getSupabaseAdmin();
    const validUuid = toValidUuid(orgId);
    const { data, error } = await supabase
      .from('scheduled_posts')
      .select('*')
      .eq('org_id', validUuid)
      .order('scheduled_at', { ascending: true });

    if (error || !data) return [];
    return data.map((d: any) => ({
      id: d.id,
      organizationId: d.org_id,
      campaignId: d.campaign_id || undefined,
      channel: d.channel || 'facebook',
      content: d.content || '',
      imageUrl: d.image_url || undefined,
      scheduledAt: d.scheduled_at || new Date().toISOString(),
      status: d.status || 'scheduled',
      externalPostId: d.external_post_id || undefined,
      publishedAt: d.published_at || undefined,
      errorMessage: d.error_message || undefined,
    }));
  } catch {
    return [];
  }
}

export async function syncRecommendationToSupabase(rec: AIRecommendation): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const validOrgUuid = toValidUuid(rec.organizationId);
  const res = await upsertWithSchemaFallback('ai_recommendations', {
    id: rec.id,
    org_id: validOrgUuid,
    title: rec.title,
    summary: rec.summary,
    supporting_data: rec.supportingData,
    suggested_action: rec.suggestedAction,
    action_type: rec.actionType,
    payload: rec.payload || null,
    confidence_score: rec.confidenceScore,
    dismissed: rec.dismissed,
  });
  return res.ok;
}

export async function fetchRecommendationsFromSupabase(orgId: string): Promise<AIRecommendation[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const supabase = getSupabaseAdmin();
    const validUuid = toValidUuid(orgId);
    const { data, error } = await supabase
      .from('ai_recommendations')
      .select('*')
      .eq('org_id', validUuid);

    if (error || !data) return [];
    return data.map((d: any) => ({
      id: d.id,
      organizationId: d.org_id,
      title: d.title,
      summary: d.summary || '',
      supportingData: d.supporting_data || '',
      suggestedAction: d.suggested_action || '',
      actionType: d.action_type || 'restock',
      payload: d.payload || undefined,
      confidenceScore: Number(d.confidence_score) || 90,
      dismissed: Boolean(d.dismissed),
      createdAt: d.created_at || new Date().toISOString(),
    }));
  } catch {
    return [];
  }
}

export async function syncKnowledgeDocToSupabase(doc: KnowledgeDoc): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const validOrgUuid = toValidUuid(doc.organizationId);
  const res = await upsertWithSchemaFallback('knowledge_docs', {
    id: doc.id,
    org_id: validOrgUuid,
    category: doc.category,
    title: doc.title,
    content: doc.content,
    updated_at: doc.updatedAt || new Date().toISOString(),
  });
  return res.ok;
}

export async function deleteKnowledgeDocFromSupabase(orgId: string, id: string): Promise<boolean> {
  return (await deleteRowScopedByOrg('knowledge_docs', orgId, id)).ok;
}

export async function fetchKnowledgeDocsFromSupabase(orgId: string): Promise<KnowledgeDoc[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const supabase = getSupabaseAdmin();
    const validUuid = toValidUuid(orgId);
    const { data, error } = await supabase
      .from('knowledge_docs')
      .select('*')
      .eq('org_id', validUuid);

    if (error || !data) return [];
    return data.map((d: any) => ({
      id: d.id,
      organizationId: d.org_id,
      category: d.category || 'faq',
      title: d.title,
      content: d.content || '',
      updatedAt: d.updated_at || new Date().toISOString(),
    }));
  } catch {
    return [];
  }
}

export const SCHEMA_TABLES = [
  'profiles',
  'organizations',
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
  'knowledge_docs',
] as const;

const TENANT_TABLES_WITH_ORG_ID = new Set([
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
  'knowledge_docs',
]);

export async function checkSupabaseHealth(): Promise<{
  connected: boolean;
  mode: 'supabase' | 'local_fallback';
  config: ReturnType<typeof getSupabaseConfigStatus>;
  tables: Record<string, { exists: boolean; count?: number; hasOrgId?: boolean; schemaWarning?: string; error?: string }>;
  error?: string;
}> {
  const config = getSupabaseConfigStatus();
  if (!config.configured) {
    return {
      connected: false,
      mode: 'local_fallback',
      config,
      tables: {},
      error: 'Supabase environment variables are not configured at runtime. Using local storage fallback.',
    };
  }

  try {
    const supabase = getSupabaseAdmin();
    const entries = await Promise.all(
      SCHEMA_TABLES.map(async (table) => {
        try {
          const { count, error } = await supabase
            .from(table)
            .select('*', { count: 'exact', head: true });
          if (error) {
            return [table, { exists: false, error: error.message }] as const;
          }
          let hasOrgId: boolean | undefined;
          let schemaWarning: string | undefined;
          if (TENANT_TABLES_WITH_ORG_ID.has(table)) {
            const { error: orgErr } = await supabase
              .from(table)
              .select('org_id')
              .limit(1);
            if (orgErr) {
              const msg = orgErr.message || 'Missing org_id column';
              if (msg.toLowerCase().includes('could not find the table')) {
                return [table, { exists: false, error: msg }] as const;
              }
              hasOrgId = false;
              schemaWarning = msg;
            } else {
              hasOrgId = true;
            }
          } else if (table === 'organizations') {
            const { error: settingsErr } = await supabase
              .from(table)
              .select('settings')
              .limit(1);
            if (settingsErr) {
              const msg = settingsErr.message || 'Missing settings column';
              if (msg.toLowerCase().includes('could not find the table')) {
                return [table, { exists: false, error: msg }] as const;
              }
              schemaWarning = msg;
            }
          } else if (table === 'profiles') {
            const { error: profErr } = await supabase
              .from(table)
              .select('id')
              .limit(1);
            if (profErr) {
              return [table, { exists: false, error: profErr.message || 'Table inaccessible' }] as const;
            }
          }
          return [table, { exists: true, count: count ?? 0, hasOrgId, schemaWarning }] as const;
        } catch (err: any) {
          return [table, { exists: false, error: err?.message || 'Query failed' }] as const;
        }
      })
    );
    const tables: Record<string, { exists: boolean; count?: number; hasOrgId?: boolean; schemaWarning?: string; error?: string }> =
      Object.fromEntries(entries);
    const values = Object.values(tables);
    const anyTableOk = values.some((t) => t.exists);
    const allFetchFailed = values.every((t) => !t.exists && (t.error || '').toLowerCase().includes('fetch failed'));
    return {
      connected: anyTableOk,
      mode: anyTableOk ? 'supabase' : 'local_fallback',
      config,
      tables,
      error: anyTableOk
        ? undefined
        : allFetchFailed
        ? 'Supabase credentials are configured, but the Supabase server could not be reached (the project may be paused, deleted, or blocked by the network).'
        : 'Connected to Supabase URL, but schema tables are missing or inaccessible. Run supabase/schema.sql in your Supabase SQL Editor.',
    };
  } catch (err: any) {
    return {
      connected: false,
      mode: 'local_fallback',
      config,
      tables: {},
      error: err?.message || 'Could not reach Supabase.',
    };
  }
}
