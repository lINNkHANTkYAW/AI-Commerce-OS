import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { AI_TOOL_DECLARATIONS, executeAITool } from './src/services/aiTools';
import {
  retrieveRelevantKnowledge,
  retrieveRelevantProducts,
  buildConversationContents,
  verifyResponseGrounding,
  type VerifiedDataPayload,
} from './src/services/rag';
import {
  getSupabaseAdmin,
  getSupabaseClient,
  syncConversationToSupabase,
  syncConversationToSupabaseDetailed,
  syncMessageToSupabase,
  syncMessageToSupabaseDetailed,
  syncProductToSupabase,
  deleteProductFromSupabase,
  syncCustomerToSupabase,
  deleteCustomerFromSupabase,
  syncOrderToSupabase,
  deleteOrderFromSupabase,
  syncCampaignToSupabase,
  deleteCampaignFromSupabase,
  syncScheduledPostToSupabase,
  deleteScheduledPostFromSupabase,
  syncApprovalToSupabase,
  syncRecommendationToSupabase,
  syncKnowledgeDocToSupabase,
  deleteKnowledgeDocFromSupabase,
  syncAuditLogToSupabase,
  deleteConversationFromSupabase,
  fetchProductsFromSupabase,
  fetchCustomersFromSupabase,
  fetchOrdersFromSupabase,
  fetchConversationsFromSupabase,
  fetchMessagesFromSupabase,
  fetchCampaignsFromSupabase,
  fetchScheduledPostsFromSupabase,
  fetchApprovalsFromSupabase,
  fetchRecommendationsFromSupabase,
  fetchKnowledgeDocsFromSupabase,
  fetchAuditLogsFromSupabase,
  verifyUserOrgMembership,
  toValidUuid,
  ensureOrganizationInSupabase,
  DEFAULT_DEMO_ORG_UUID,
  checkSupabaseHealth,
} from './src/services/supabase';
import { INITIAL_PRODUCTS } from './src/data/seedData';
import {
  normalizeSocialUrl,
  SOCIAL_PLATFORM_META,
  SOCIAL_PLATFORMS,
  type SocialMediaSettings,
  type SocialMediaVerification,
  type SocialPlatform,
} from './src/utils/socialMedia';

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Initialize Gemini Client with required header
const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY || 'demo_key';
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};

const DEFAULT_AI_MODEL_CANDIDATES = ['gemini-3.5-flash-lite', 'gemini-flash-latest'];

function withTimeout<T>(promise: Promise<T>, ms: number, label = 'AI request'): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
    ),
  ]);
}

function isTransientAIError(err: any): boolean {
  const status = err?.status ?? err?.statusCode ?? err?.code;
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    status === 503 ||
    status === 429 ||
    status === 500 ||
    status === 'UNAVAILABLE' ||
    status === 'RESOURCE_EXHAUSTED' ||
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('fetch failed') ||
    msg.includes('timeout') ||
    msg.includes('timed out')
  );
}

function isModelUnavailableError(err: any): boolean {
  const status = err?.status ?? err?.statusCode;
  const msg = String(err?.message || err || '').toLowerCase();
  return status === 404 || msg.includes('not found') || msg.includes('is not supported');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateContentWithRetry(
  ai: ReturnType<typeof getGeminiClient>,
  params: { contents: any; config?: any },
  candidateModels: string[] = DEFAULT_AI_MODEL_CANDIDATES
): Promise<{ response: any; modelUsed: string }> {
  let lastErr: any = null;
  for (const model of candidateModels) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents: params.contents,
            config: params.config,
          }),
          15000,
          `Model ${model}`
        );
        return { response, modelUsed: model };
      } catch (err: any) {
        lastErr = err;
        const transient = isTransientAIError(err);
        const notFound = isModelUnavailableError(err);
        console.warn(
          `[AI Retry] Model ${model} attempt ${attempt + 1} failed (${transient ? 'transient' : notFound ? 'unavailable' : 'error'}):`,
          String(err?.message || err).slice(0, 140)
        );
        if (notFound) break;
        if (String(err?.message || '').toLowerCase().includes('timed out')) break;
        if (transient && attempt === 0) {
          await sleep(500);
          continue;
        }
        break;
      }
    }
  }
  throw lastErr || new Error('All AI model candidates failed');
}

function containsBurmeseText(text: string): boolean {
  return /[\u1000-\u109F]/.test(text || '');
}

function buildCatalogFallbackReply(opts: {
  messageText: string;
  customerName: string;
  orgName: string;
  products: any[];
  knowledgeDocs?: any[];
  socialMedia?: SocialMediaSettings;
}): string {
  const { messageText, customerName, orgName, products = [], knowledgeDocs = [], socialMedia } = opts;
  const q = String(messageText || '').toLowerCase();
  const isMM = containsBurmeseText(messageText);

  const socialLines = [
    socialMedia?.facebook ? `📘 Facebook: ${socialMedia.facebook}` : null,
    socialMedia?.instagram ? `📸 Instagram: ${socialMedia.instagram}` : null,
    socialMedia?.tiktok ? `🎵 TikTok: ${socialMedia.tiktok}` : null,
  ].filter(Boolean);

  const asksForSocial =
    q.includes('facebook') ||
    q.includes('fb') ||
    q.includes('instagram') ||
    q.includes('ig') ||
    q.includes('tiktok') ||
    q.includes('social') ||
    q.includes('page') ||
    q.includes('follow') ||
    q.includes('ပေ့ချ်') ||
    q.includes('ဖေ့စ်ဘွတ်') ||
    q.includes('လင့်ခ်');

  if (asksForSocial && socialLines.length > 0) {
    return isMM
      ? `မင်္ဂလာပါ ${customerName}! ${orgName} ၏ တရားဝင် ဆိုရှယ်မီဒီယာ Page များမှာ:\n\n${socialLines.join('\n')}\n\nLike & Follow ပြုလုပ်ထားပြီး ပစ္စည်းအသစ်များနှင့် အထူးပရိုမိုးရှင်းများကို စောင့်ကြည့်နိုင်ပါသည်ခင်ဗျာ! 🙏`
      : `Hello ${customerName}! Here are the official social media pages for ${orgName}:\n\n${socialLines.join('\n')}\n\nFollow us for new arrivals and store updates!`;
  }

  // Match knowledge base policies (delivery, payment, return, warranty, etc.)
  const matchedDoc = knowledgeDocs.find((d: any) => {
    const title = String(d?.title || '').toLowerCase();
    const category = String(d?.category || '').toLowerCase();
    const content = String(d?.content || '').toLowerCase();
    if (q.includes('deliver') || q.includes('ship') || q.includes('ပို့')) {
      return category === 'delivery' || title.includes('deliver') || content.includes('deliver');
    }
    if (q.includes('pay') || q.includes('kpay') || q.includes('wave') || q.includes('ငွေ')) {
      return category === 'payment' || title.includes('pay') || content.includes('kpay');
    }
    if (q.includes('return') || q.includes('refund') || q.includes('warranty') || q.includes('policy') || q.includes('အာမခံ')) {
      return category === 'policy' || title.includes('return') || title.includes('warranty');
    }
    return title && q.includes(title);
  });

  if (matchedDoc) {
    return isMM
      ? `မင်္ဂလာပါ ${customerName}! ${orgName} ၏ အချက်အလက်များမှာ:\n\n📋 **${matchedDoc.title}**\n${matchedDoc.content}\n\nအခြားသိလိုသည်များရှိပါက ထပ်မံမေးမြန်းနိုင်ပါသည်ခင်ဗျာ!`
      : `Hello ${customerName}! Here is the official information from ${orgName}:\n\n**${matchedDoc.title}**\n${matchedDoc.content}\n\nLet me know if you have any other questions or would like to place an order.`;
  }

  const matchedProduct = products.find((p: any) => {
    const name = String(p?.name || '').toLowerCase();
    const category = String(p?.category || '').toLowerCase();
    const tags = Array.isArray(p?.tags) ? p.tags : [];
    return (
      (name && q.includes(name)) ||
      (name && name.split(/\s+/).some((w) => w.length > 3 && q.includes(w))) ||
      (category && q.includes(category)) ||
      tags.some((t: string) => t && q.includes(String(t).toLowerCase()))
    );
  });

  if (matchedProduct) {
    const price = Number(matchedProduct.priceMMK || 0).toLocaleString();
    const stock = matchedProduct.stockQuantity ?? 0;
    return isMM
      ? `မင်္ဂလာပါ ${customerName}! ${orgName} မှ ကူညီဖြေကြားပေးပါမည်ခင်ဗျာ။ 🙏\n\n📌 **${matchedProduct.name}**\n• ဈေးနှုန်း: ${price} MMK\n• စတော့ခ်လက်ကျန်: ${stock} ခု အဆင်သင့်ရှိပါသည်\n• အသေးစိတ်: ${matchedProduct.description || 'အာမခံပါရှိပြီး မြန်မာနိုင်ငံအနှံ့ ပို့ဆောင်ပေးပါသည်'}\n\nမှာယူလိုပါက နာမည်၊ ဖုန်းနံပါတ် နှင့် ပို့ဆောင်ရမည့်လိပ်စာကို ပေးပို့ပေးပါခင်ဗျာ!`
      : `Hello ${customerName}! Here are the details for **${matchedProduct.name}** at ${orgName}:\n\n• Price: ${price} MMK\n• Stock: ${stock} units available\n• Details: ${matchedProduct.description || 'Available for delivery across Myanmar.'}\n\nTo place an order, please share the quantity, delivery address, and preferred payment method.`;
  }

  const topProducts = products
    .slice(0, 5)
    .map((p: any) => `• ${p.name} — ${Number(p.priceMMK || 0).toLocaleString()} MMK (${p.stockQuantity ?? 0} in stock)`)
    .join('\n');

  if (topProducts) {
    return isMM
      ? `မင်္ဂလာပါ ${customerName}! ${orgName} တွင် အဓိက ရောင်းချပေးနေသော ပစ္စည်းများမှာ:\n\n${topProducts}\n\nအသေးစိတ် သိရှိလိုသော ပစ္စည်းအမည်ကို ပြောပြပေးပါခင်ဗျာ!`
      : `Hello ${customerName}! Welcome to ${orgName}. Here are our currently available items:\n\n${topProducts}\n\nTell me which item you're interested in, or ask about delivery and payment options.`;
  }

  return isMM
    ? `မင်္ဂလာပါ ${customerName}! ${orgName} မှ ကြိုဆိုပါသည်ခင်ဗျာ။ လူကြီးမင်း မေးမြန်းထားသော "${messageText}" အတွက် မကြာမီ အသေးစိတ် ပြန်လည်ဖြေကြားပေးပါမည်။`
    : `Hello ${customerName}! Thanks for contacting ${orgName}. We received your message ("${messageText}") and our team can help you with product details, pricing, and orders shortly.`;
}


// -------------------------------------------------------------------
// TENANT AUTHORIZATION MIDDLEWARE
// -------------------------------------------------------------------
/**
 * Strict Server-Side Organization Isolation Middleware:
 * 1. Checks requested orgId.
 * 2. If it's DEFAULT_DEMO_ORG_UUID, allows access for open demo sandbox.
 * 3. If it's a private tenant store, validates user authentication and checks organization_members.
 * 4. Rejects unauthorized access with 403 Forbidden.
 */
async function authenticateAndAuthorizeOrg(req: Request, res: Response, next: NextFunction) {
  const targetOrgId = req.params.orgId || req.query.orgId || req.body?.orgId;
  const validUuid = toValidUuid(targetOrgId);

  // Demo Store is universally accessible for testing & sandbox demonstration
  if (validUuid === DEFAULT_DEMO_ORG_UUID) {
    (req as any).orgId = validUuid;
    return next();
  }

  // Extract authenticated user ID from Authorization header or custom header
  let userId = req.headers['x-user-id'] as string;
  const authHeader = req.headers.authorization;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7);
    try {
      const supabase = getSupabaseClient();
      const { data: authData } = await supabase.auth.getUser(token);
      if (authData?.user?.id) {
        userId = authData.user.id;
      }
    } catch (e) {
      console.warn('[Auth Middleware Token Error]:', e);
    }
  }

  // If no user identity is supplied for a private tenant store
  if (!userId) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Authentication required. Please sign in to access store data.',
      orgId: validUuid,
    });
  }

  // Verify membership in database
  const isMember = await verifyUserOrgMembership(userId, validUuid);
  if (!isMember) {
    console.warn(`[Security Alert] User ${userId} attempted unauthorized access to Org ${validUuid}`);
    return res.status(403).json({
      error: 'Forbidden',
      message: 'Access denied: You are not authorized to view or modify this store’s data.',
      orgId: validUuid,
    });
  }

  (req as any).orgId = validUuid;
  (req as any).userId = userId;
  next();
}

// Helper: Log AI Action to Supabase
async function logAIActionToSupabase(toolName: string, args: any, result: any, orgId?: string) {
  try {
    const supabase = getSupabaseAdmin();
    await supabase.from('ai_actions').insert({
      org_id: toValidUuid(orgId),
      tool_name: toolName,
      arguments: args,
      result: result,
      executed_at: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('[Supabase Log Warning] Could not persist AI action to Supabase:', err);
  }
}

// -------------------------------------------------------------------
// HEALTH & DATABASE STATUS ROUTES
// -------------------------------------------------------------------

app.get('/api/health', async (req: Request, res: Response) => {
  let supabaseConnected = false;
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.from('organizations').select('count').limit(1);
    if (!error) supabaseConnected = true;
  } catch (e) {
    supabaseConnected = false;
  }

  res.json({
    status: 'ok',
    appName: 'AI Commerce OS',
    database: {
      provider: 'Supabase',
      url: process.env.SUPABASE_URL || 'https://nkpscafspmndmqyfgwzw.supabase.co',
      connected: supabaseConnected,
      rlsEnabled: true,
      multiTenancy: true,
      organizationIsolation: 'enforced',
    },
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/supabase/status', async (req: Request, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data: orgs, error: orgErr } = await supabase.from('organizations').select('*');
    res.json({
      configured: true,
      url: process.env.SUPABASE_URL || 'https://nkpscafspmndmqyfgwzw.supabase.co',
      organizationsCount: orgs ? orgs.length : 0,
      schemaReady: !orgErr,
      error: orgErr ? orgErr.message : null,
    });
  } catch (err: any) {
    res.json({
      configured: true,
      error: err?.message || 'Failed to connect to Supabase',
    });
  }
});

// -------------------------------------------------------------------
// TENANT DATA ROUTES (STRICTLY AUTHORIZED PER STORE)
// -------------------------------------------------------------------

// 0. Full Tenant Workspace Snapshot (single round-trip hydration from Supabase)
app.get('/api/orgs/:orgId/state', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const [
      products,
      customers,
      orders,
      conversations,
      messages,
      campaigns,
      scheduledPosts,
      approvals,
      recommendations,
      knowledgeDocs,
      auditLogs,
    ] = await Promise.all([
      fetchProductsFromSupabase(orgId),
      fetchCustomersFromSupabase(orgId),
      fetchOrdersFromSupabase(orgId),
      fetchConversationsFromSupabase(orgId),
      fetchMessagesFromSupabase(orgId),
      fetchCampaignsFromSupabase(orgId),
      fetchScheduledPostsFromSupabase(orgId),
      fetchApprovalsFromSupabase(orgId),
      fetchRecommendationsFromSupabase(orgId),
      fetchKnowledgeDocsFromSupabase(orgId),
      fetchAuditLogsFromSupabase(orgId),
    ]);

    res.json({
      success: true,
      orgId,
      data: {
        products,
        customers,
        orders,
        conversations,
        messages,
        campaigns,
        scheduledPosts,
        approvals,
        recommendations,
        knowledgeDocs,
        auditLogs,
      },
      syncedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to load workspace state', message: err?.message });
  }
});

// 1. Products CRUD
app.get('/api/orgs/:orgId/products', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const products = await fetchProductsFromSupabase(orgId);
    res.json({ success: true, count: products.length, products });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch products', message: err.message });
  }
});

app.post('/api/orgs/:orgId/products', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      return res.status(400).json({ error: 'Product name is required.' });
    }
    const productData = {
      ...req.body,
      id: typeof req.body?.id === 'string' && req.body.id.trim() ? req.body.id.trim() : `prod_${Date.now()}`,
      name,
      organizationId: orgId,
      createdAt: req.body?.createdAt || new Date().toISOString(),
    };
    const success = await syncProductToSupabase(productData);
    if (!success) {
      return res.status(500).json({ error: 'Failed to save product to database' });
    }
    res.json({ success: true, product: productData });
  } catch (err: any) {
    res.status(500).json({ error: 'Error creating product', message: err.message });
  }
});

app.put('/api/orgs/:orgId/products/:id', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const id = req.params.id?.trim();
    if (!id) return res.status(400).json({ error: 'Product ID is required.' });
    const existingList = await fetchProductsFromSupabase(orgId);
    const existing = existingList.find((p) => p.id === id);
    const productData = {
      ...(existing || {}),
      ...req.body,
      id,
      organizationId: orgId,
      createdAt: existing?.createdAt || req.body?.createdAt || new Date().toISOString(),
    };
    if (!productData.name || typeof productData.name !== 'string') {
      return res.status(400).json({ error: 'Product name is required.' });
    }
    const success = await syncProductToSupabase(productData);
    if (!success) {
      return res.status(500).json({ error: 'Failed to update product in database' });
    }
    res.json({ success: true, product: productData });
  } catch (err: any) {
    res.status(500).json({ error: 'Error updating product', message: err.message });
  }
});

app.delete('/api/orgs/:orgId/products/:id', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const id = req.params.id?.trim();
    if (!id) return res.status(400).json({ error: 'Product ID is required.' });
    const success = await deleteProductFromSupabase(orgId, id);
    if (!success) {
      return res.status(500).json({ error: 'Failed to delete product from database' });
    }
    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ error: 'Error deleting product', message: err.message });
  }
});

// 2. Customers CRUD
app.get('/api/orgs/:orgId/customers', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const customers = await fetchCustomersFromSupabase(orgId);
    res.json({ success: true, count: customers.length, customers });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch customers', message: err.message });
  }
});

app.post('/api/orgs/:orgId/customers', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      return res.status(400).json({ error: 'Customer name is required.' });
    }
    const custData = {
      ...req.body,
      id: typeof req.body?.id === 'string' && req.body.id.trim() ? req.body.id.trim() : `cust_${Date.now()}`,
      name,
      organizationId: orgId,
      createdAt: req.body?.createdAt || new Date().toISOString(),
    };
    const success = await syncCustomerToSupabase(custData);
    if (!success) {
      return res.status(500).json({ error: 'Failed to save customer to database' });
    }
    res.json({ success: true, customer: custData });
  } catch (err: any) {
    res.status(500).json({ error: 'Error creating customer', message: err.message });
  }
});

app.put('/api/orgs/:orgId/customers/:id', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const id = req.params.id?.trim();
    if (!id) return res.status(400).json({ error: 'Customer ID is required.' });
    const existingList = await fetchCustomersFromSupabase(orgId);
    const existing = existingList.find((c) => c.id === id);
    const custData = {
      ...(existing || {}),
      ...req.body,
      id,
      organizationId: orgId,
      createdAt: existing?.createdAt || req.body?.createdAt || new Date().toISOString(),
    };
    if (!custData.name || typeof custData.name !== 'string') {
      return res.status(400).json({ error: 'Customer name is required.' });
    }
    const success = await syncCustomerToSupabase(custData);
    if (!success) {
      return res.status(500).json({ error: 'Failed to update customer in database' });
    }
    res.json({ success: true, customer: custData });
  } catch (err: any) {
    res.status(500).json({ error: 'Error updating customer', message: err.message });
  }
});

app.delete('/api/orgs/:orgId/customers/:id', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const id = req.params.id?.trim();
    if (!id) return res.status(400).json({ error: 'Customer ID is required.' });
    const success = await deleteCustomerFromSupabase(orgId, id);
    if (!success) {
      return res.status(500).json({ error: 'Failed to delete customer from database' });
    }
    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ error: 'Error deleting customer', message: err.message });
  }
});

// 3. Orders CRUD
app.get('/api/orgs/:orgId/orders', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const orders = await fetchOrdersFromSupabase(orgId);
    res.json({ success: true, count: orders.length, orders });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch orders', message: err.message });
  }
});

app.post('/api/orgs/:orgId/orders', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const orderData = {
      ...req.body,
      id: typeof req.body?.id === 'string' && req.body.id.trim() ? req.body.id.trim() : `ord_${Math.floor(1000 + Math.random() * 9000)}`,
      organizationId: orgId,
      createdAt: req.body?.createdAt || new Date().toISOString(),
    };
    const success = await syncOrderToSupabase(orderData);
    if (!success) {
      return res.status(500).json({ error: 'Failed to save order to database' });
    }
    res.json({ success: true, order: orderData });
  } catch (err: any) {
    res.status(500).json({ error: 'Error creating order', message: err.message });
  }
});

app.put('/api/orgs/:orgId/orders/:id', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const id = req.params.id?.trim();
    if (!id) return res.status(400).json({ error: 'Order ID is required.' });
    const existingList = await fetchOrdersFromSupabase(orgId);
    const existing = existingList.find((o) => o.id === id);
    const orderData = {
      ...(existing || {}),
      ...req.body,
      id,
      organizationId: orgId,
      createdAt: existing?.createdAt || req.body?.createdAt || new Date().toISOString(),
    };
    const success = await syncOrderToSupabase(orderData);
    if (!success) {
      return res.status(500).json({ error: 'Failed to update order in database' });
    }
    res.json({ success: true, order: orderData });
  } catch (err: any) {
    res.status(500).json({ error: 'Error updating order', message: err.message });
  }
});

app.delete('/api/orgs/:orgId/orders/:id', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const id = req.params.id?.trim();
    if (!id) return res.status(400).json({ error: 'Order ID is required.' });
    const success = await deleteOrderFromSupabase(orgId, id);
    if (!success) {
      return res.status(500).json({ error: 'Failed to delete order from database' });
    }
    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ error: 'Error deleting order', message: err.message });
  }
});

// 4. Conversations
app.get('/api/orgs/:orgId/conversations', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const convs = await fetchConversationsFromSupabase(orgId);
    res.json({ success: true, count: convs.length, conversations: convs });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch conversations', message: err.message });
  }
});

app.delete('/api/orgs/:orgId/conversations/:id', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const id = req.params.id?.trim();
    if (!id) return res.status(400).json({ error: 'Conversation ID is required.' });
    const success = await deleteConversationFromSupabase(orgId, id);
    if (!success) {
      return res.status(500).json({ error: 'Failed to delete conversation from database' });
    }
    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ error: 'Error deleting conversation', message: err.message });
  }
});

// 4e. Persist a single message (and upsert conversation safely)
app.post('/api/orgs/:orgId/messages', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const conversationId = typeof req.body?.conversationId === 'string' ? req.body.conversationId.trim() : '';
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const sender = req.body?.sender === 'ai' || req.body?.sender === 'agent' ? req.body.sender : 'customer';
    const channel = typeof req.body?.channel === 'string' && req.body.channel.trim() ? req.body.channel.trim() : 'web_chat';
    if (!conversationId || !text) {
      return res.status(400).json({ error: 'conversationId and text are required.' });
    }
    const convRes = await syncConversationToSupabaseDetailed({
      id: conversationId,
      orgId,
      channel,
      customerId: typeof req.body?.customerId === 'string' ? req.body.customerId : 'cust_anon',
      customerName: typeof req.body?.customerName === 'string' ? req.body.customerName : 'Customer',
      lastMessage: text,
      status: 'active',
    });
    if (!convRes.ok) {
      return res.status(500).json({ error: 'Failed to upsert conversation', details: convRes.error });
    }
    const msgRes = await syncMessageToSupabaseDetailed({
      conversationId,
      orgId,
      sender,
      senderName: typeof req.body?.senderName === 'string' ? req.body.senderName : '',
      text,
      channel,
      metadata: req.body?.metadata || {},
    });
    if (!msgRes.ok) {
      return res.status(500).json({ error: 'Failed to save message', details: msgRes.error });
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: 'Error saving message', message: err?.message });
  }
});

// 4b. Isolated Messages History
app.get('/api/orgs/:orgId/messages', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const conversationId = typeof req.query.conversationId === 'string' ? req.query.conversationId : undefined;
    const messages = await fetchMessagesFromSupabase(orgId, conversationId);
    res.json({ success: true, count: messages.length, messages });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch messages', message: err.message });
  }
});

// 4c. Live Unified Inbox Snapshot (conversations, messages, customers, orders)
app.get('/api/orgs/:orgId/inbox', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const [conversations, messages, customers, orders] = await Promise.all([
      fetchConversationsFromSupabase(orgId),
      fetchMessagesFromSupabase(orgId),
      fetchCustomersFromSupabase(orgId),
      fetchOrdersFromSupabase(orgId),
    ]);
    res.json({
      success: true,
      orgId,
      conversations,
      messages,
      customers,
      orders,
      syncedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to sync inbox', message: err.message });
  }
});

// 4d. Human Agent Reply (saves to Supabase & delivers live to Telegram if applicable)
app.post('/api/orgs/:orgId/inbox/reply', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const conversationId = typeof req.body?.conversationId === 'string' ? req.body.conversationId.trim() : '';
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const senderName = typeof req.body?.senderName === 'string' && req.body.senderName.trim()
      ? req.body.senderName.trim().slice(0, 80)
      : 'Store Agent';
    const channel = typeof req.body?.channel === 'string' && req.body.channel.trim()
      ? req.body.channel.trim()
      : conversationId.startsWith('conv_tg_')
      ? 'telegram'
      : 'web_chat';
    const customerId = typeof req.body?.customerId === 'string' ? req.body.customerId : 'cust_anon';
    const customerName = typeof req.body?.customerName === 'string' ? req.body.customerName : 'Customer';

    if (!conversationId || !text) {
      return res.status(400).json({ error: 'conversationId and text are required.' });
    }

    let deliveredToTelegram = false;
    let telegramError: string | undefined;

    if (conversationId.startsWith('conv_tg_')) {
      const chatId = conversationId.replace('conv_tg_', '');
      const cfg = telegramConfigStore.get(orgId);
      if (cfg?.botToken && chatId) {
        try {
          const tgRes = await fetch(`https://api.telegram.org/bot${cfg.botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text,
            }),
          });
          const tgJson: any = await tgRes.json();
          if (tgJson.ok) {
            deliveredToTelegram = true;
          } else {
            telegramError = tgJson.description || 'Telegram rejected message delivery.';
          }
        } catch (tgErr: any) {
          telegramError = tgErr?.message || 'Failed to deliver message to Telegram.';
        }
      } else {
        telegramError = 'No live Telegram bot connected for this store.';
      }
    }

    const convRes = await syncConversationToSupabaseDetailed({
      id: conversationId,
      orgId,
      channel,
      customerId,
      customerName,
      lastMessage: text,
      priority: 'medium',
      leadTemperature: 'warm',
      status: 'active',
    });

    const msgRes = convRes.ok
      ? await syncMessageToSupabaseDetailed({
          conversationId,
          orgId,
          sender: 'agent',
          senderName,
          text,
          channel,
          metadata: {},
        })
      : { ok: false, error: 'Skipped message insert because conversation upsert failed.' };

    const strippedColumns = Array.from(
      new Set([...(convRes.strippedColumns || []), ...(msgRes.strippedColumns || [])])
    );

    res.status(convRes.ok && msgRes.ok ? 200 : 500).json({
      success: convRes.ok && msgRes.ok,
      conversationSaved: convRes.ok,
      messageSaved: msgRes.ok,
      conversationError: convRes.error,
      messageError: msgRes.error,
      schemaWarning:
        strippedColumns.length > 0
          ? `Saved using compatibility fallback. Re-run supabase/schema.sql to add missing columns: ${strippedColumns.join(', ')}`
          : undefined,
      deliveredToTelegram,
      telegramError,
      conversationId,
      channel,
      sentAt: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to send agent reply', message: err?.message });
  }
});

// 5. Campaigns CRUD
app.get('/api/orgs/:orgId/campaigns', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const campaigns = await fetchCampaignsFromSupabase(orgId);
    res.json({ success: true, count: campaigns.length, campaigns });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch campaigns', message: err.message });
  }
});

app.post('/api/orgs/:orgId/campaigns', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    if (!title) return res.status(400).json({ error: 'Campaign title is required.' });
    const campData = {
      ...req.body,
      id: typeof req.body?.id === 'string' && req.body.id.trim() ? req.body.id.trim() : `camp_${Date.now()}`,
      title,
      organizationId: orgId,
      createdAt: req.body?.createdAt || new Date().toISOString(),
    };
    const success = await syncCampaignToSupabase(campData);
    if (!success) {
      return res.status(500).json({ error: 'Failed to save campaign to database' });
    }
    res.json({ success: true, campaign: campData });
  } catch (err: any) {
    res.status(500).json({ error: 'Error saving campaign', message: err.message });
  }
});

app.put('/api/orgs/:orgId/campaigns/:id', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const id = req.params.id?.trim();
    if (!id) return res.status(400).json({ error: 'Campaign ID is required.' });
    const existingList = await fetchCampaignsFromSupabase(orgId);
    const existing = existingList.find((c) => c.id === id);
    const campData = {
      ...(existing || {}),
      ...req.body,
      id,
      organizationId: orgId,
      createdAt: existing?.createdAt || req.body?.createdAt || new Date().toISOString(),
    };
    if (!campData.title || typeof campData.title !== 'string') {
      return res.status(400).json({ error: 'Campaign title is required.' });
    }
    const success = await syncCampaignToSupabase(campData);
    if (!success) {
      return res.status(500).json({ error: 'Failed to update campaign in database' });
    }
    res.json({ success: true, campaign: campData });
  } catch (err: any) {
    res.status(500).json({ error: 'Error updating campaign', message: err.message });
  }
});

app.delete('/api/orgs/:orgId/campaigns/:id', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const id = req.params.id?.trim();
    if (!id) return res.status(400).json({ error: 'Campaign ID is required.' });
    const success = await deleteCampaignFromSupabase(orgId, id);
    if (!success) {
      return res.status(500).json({ error: 'Failed to delete campaign from database' });
    }
    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ error: 'Error deleting campaign', message: err.message });
  }
});

// 5b. Scheduled Posts CRUD
app.get('/api/orgs/:orgId/scheduled-posts', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const scheduledPosts = await fetchScheduledPostsFromSupabase(orgId);
    res.json({ success: true, count: scheduledPosts.length, scheduledPosts });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch scheduled posts', message: err.message });
  }
});

app.post('/api/orgs/:orgId/scheduled-posts', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const postData = {
      ...req.body,
      id: typeof req.body?.id === 'string' && req.body.id.trim() ? req.body.id.trim() : `post_${Date.now()}`,
      organizationId: orgId,
      scheduledAt: req.body?.scheduledAt || new Date().toISOString(),
      status: req.body?.status || 'scheduled',
    };
    const success = await syncScheduledPostToSupabase(postData);
    if (!success) {
      return res.status(500).json({ error: 'Failed to save scheduled post to database' });
    }
    res.json({ success: true, scheduledPost: postData });
  } catch (err: any) {
    res.status(500).json({ error: 'Error saving scheduled post', message: err.message });
  }
});

app.put('/api/orgs/:orgId/scheduled-posts/:id', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const id = req.params.id?.trim();
    if (!id) return res.status(400).json({ error: 'Scheduled post ID is required.' });
    const existingList = await fetchScheduledPostsFromSupabase(orgId);
    const existing = existingList.find((p) => p.id === id);
    const postData = {
      ...(existing || {}),
      ...req.body,
      id,
      organizationId: orgId,
    };
    const success = await syncScheduledPostToSupabase(postData);
    if (!success) {
      return res.status(500).json({ error: 'Failed to update scheduled post' });
    }
    res.json({ success: true, scheduledPost: postData });
  } catch (err: any) {
    res.status(500).json({ error: 'Error updating scheduled post', message: err.message });
  }
});

app.delete('/api/orgs/:orgId/scheduled-posts/:id', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const id = req.params.id?.trim();
    if (!id) return res.status(400).json({ error: 'Scheduled post ID is required.' });
    const success = await deleteScheduledPostFromSupabase(orgId, id);
    if (!success) {
      return res.status(500).json({ error: 'Failed to delete scheduled post' });
    }
    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ error: 'Error deleting scheduled post', message: err.message });
  }
});

// 6. Approvals CRUD
app.get('/api/orgs/:orgId/approvals', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const approvals = await fetchApprovalsFromSupabase(orgId);
    res.json({ success: true, count: approvals.length, approvals });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch approvals', message: err.message });
  }
});

app.post('/api/orgs/:orgId/approvals', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    if (!title) return res.status(400).json({ error: 'Approval title is required.' });
    const apprData = {
      ...req.body,
      id: typeof req.body?.id === 'string' && req.body.id.trim() ? req.body.id.trim() : `appr_${Date.now()}`,
      title,
      organizationId: orgId,
      status: req.body?.status || 'pending',
      createdAt: req.body?.createdAt || new Date().toISOString(),
    };
    const success = await syncApprovalToSupabase(apprData);
    if (!success) {
      return res.status(500).json({ error: 'Failed to save approval request to database' });
    }
    res.json({ success: true, approval: apprData });
  } catch (err: any) {
    res.status(500).json({ error: 'Error creating approval request', message: err.message });
  }
});

app.put('/api/orgs/:orgId/approvals/:id', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const id = req.params.id?.trim();
    if (!id) return res.status(400).json({ error: 'Approval ID is required.' });
    const existingList = await fetchApprovalsFromSupabase(orgId);
    const existing = existingList.find((a) => a.id === id);
    const apprData = {
      ...(existing || {}),
      ...req.body,
      id,
      organizationId: orgId,
      createdAt: existing?.createdAt || req.body?.createdAt || new Date().toISOString(),
    };
    const success = await syncApprovalToSupabase(apprData);
    if (!success) {
      return res.status(500).json({ error: 'Failed to update approval request in database' });
    }
    res.json({ success: true, approval: apprData });
  } catch (err: any) {
    res.status(500).json({ error: 'Error updating approval request', message: err.message });
  }
});

// 6b. AI Recommendations CRUD
app.get('/api/orgs/:orgId/recommendations', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const recommendations = await fetchRecommendationsFromSupabase(orgId);
    res.json({ success: true, count: recommendations.length, recommendations });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch recommendations', message: err.message });
  }
});

app.put('/api/orgs/:orgId/recommendations/:id', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const id = req.params.id?.trim();
    if (!id) return res.status(400).json({ error: 'Recommendation ID is required.' });
    const existingList = await fetchRecommendationsFromSupabase(orgId);
    const existing = existingList.find((r) => r.id === id);
    const recData = {
      ...(existing || {}),
      ...req.body,
      id,
      organizationId: orgId,
      createdAt: existing?.createdAt || req.body?.createdAt || new Date().toISOString(),
    };
    const success = await syncRecommendationToSupabase(recData);
    if (!success) {
      return res.status(500).json({ error: 'Failed to update recommendation in database' });
    }
    res.json({ success: true, recommendation: recData });
  } catch (err: any) {
    res.status(500).json({ error: 'Error updating recommendation', message: err.message });
  }
});

// 6c. Knowledge Docs CRUD
app.get('/api/orgs/:orgId/knowledge-docs', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const knowledgeDocs = await fetchKnowledgeDocsFromSupabase(orgId);
    res.json({ success: true, count: knowledgeDocs.length, knowledgeDocs });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch knowledge docs', message: err.message });
  }
});

app.post('/api/orgs/:orgId/knowledge-docs', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    if (!title) return res.status(400).json({ error: 'Title is required.' });
    const docData = {
      ...req.body,
      id: typeof req.body?.id === 'string' && req.body.id.trim() ? req.body.id.trim() : `know_${Date.now()}`,
      title,
      organizationId: orgId,
      updatedAt: new Date().toISOString(),
    };
    const success = await syncKnowledgeDocToSupabase(docData);
    if (!success) {
      return res.status(500).json({ error: 'Failed to save knowledge doc' });
    }
    res.json({ success: true, knowledgeDoc: docData });
  } catch (err: any) {
    res.status(500).json({ error: 'Error saving knowledge doc', message: err.message });
  }
});

app.put('/api/orgs/:orgId/knowledge-docs/:id', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const id = req.params.id?.trim();
    if (!id) return res.status(400).json({ error: 'Document ID is required.' });
    const existingList = await fetchKnowledgeDocsFromSupabase(orgId);
    const existing = existingList.find((d) => d.id === id);
    const docData = {
      ...(existing || {}),
      ...req.body,
      id,
      organizationId: orgId,
      updatedAt: new Date().toISOString(),
    };
    const success = await syncKnowledgeDocToSupabase(docData);
    if (!success) {
      return res.status(500).json({ error: 'Failed to update knowledge doc' });
    }
    res.json({ success: true, knowledgeDoc: docData });
  } catch (err: any) {
    res.status(500).json({ error: 'Error updating knowledge doc', message: err.message });
  }
});

app.delete('/api/orgs/:orgId/knowledge-docs/:id', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const id = req.params.id?.trim();
    if (!id) return res.status(400).json({ error: 'Document ID is required.' });
    const success = await deleteKnowledgeDocFromSupabase(orgId, id);
    if (!success) {
      return res.status(500).json({ error: 'Failed to delete knowledge doc' });
    }
    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ error: 'Error deleting knowledge doc', message: err.message });
  }
});

// 7. Audit Logs
app.get('/api/orgs/:orgId/audit-logs', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const logs = await fetchAuditLogsFromSupabase(orgId);
    res.json({ success: true, count: logs.length, auditLogs: logs });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch audit logs', message: err.message });
  }
});

app.post('/api/orgs/:orgId/audit-logs', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const logData = {
      id: typeof req.body?.id === 'string' && req.body.id.trim() ? req.body.id.trim() : `log_${Date.now()}`,
      organizationId: orgId,
      actor: typeof req.body?.actor === 'string' ? req.body.actor : 'System',
      action: typeof req.body?.action === 'string' ? req.body.action : 'action',
      details: typeof req.body?.details === 'string' ? req.body.details : '',
      timestamp: req.body?.timestamp || new Date().toISOString(),
    };
    const success = await syncAuditLogToSupabase(logData);
    if (!success) {
      return res.status(500).json({ error: 'Failed to save audit log' });
    }
    res.json({ success: true, auditLog: logData });
  } catch (err: any) {
    res.status(500).json({ error: 'Error saving audit log', message: err.message });
  }
});

// 7b. Live Database Health & Schema Diagnostic (no secrets exposed)
app.get('/api/db/health', async (_req: Request, res: Response) => {
  try {
    const dbStatus = await checkSupabaseHealth();
    const localFiles = {
      orgSettings: fs.existsSync(path.join(DATA_DIR, 'org_settings.json')),
      telegramConfig: fs.existsSync(path.join(DATA_DIR, 'telegram_config.json')),
    };
    res.json({
      success: true,
      ...dbStatus,
      localFallbackFiles: localFiles,
      checkedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Database health check failed' });
  }
});

// 8. Isolated Metrics Summary
app.get('/api/orgs/:orgId/metrics', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const [products, orders, customers] = await Promise.all([
      fetchProductsFromSupabase(orgId),
      fetchOrdersFromSupabase(orgId),
      fetchCustomersFromSupabase(orgId),
    ]);

    const totalRevenueMMK = orders
      .filter((o) => o.status !== 'cancelled' && o.status !== 'refunded')
      .reduce((sum, o) => sum + (o.totalMMK || 0), 0);

    const pendingOrdersCount = orders.filter((o) => o.status === 'draft' || o.status === 'awaiting_confirmation').length;
    const lowStockCount = products.filter((p) => p.stockQuantity <= (p.lowStockThreshold || 3)).length;

    res.json({
      success: true,
      orgId,
      metrics: {
        productsCount: products.length,
        ordersCount: orders.length,
        customersCount: customers.length,
        totalRevenueMMK,
        pendingOrdersCount,
        lowStockCount,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to calculate metrics', message: err.message });
  }
});

// -------------------------------------------------------------------
// ORGANIZATION SETTINGS & SOCIAL MEDIA PAGES (PERSISTENT & VERIFIED)
// -------------------------------------------------------------------

const DATA_DIR = path.join(process.cwd(), '.data');
const ORG_SETTINGS_FILE = path.join(DATA_DIR, 'org_settings.json');

interface PersistedOrgSettings {
  socialMedia?: SocialMediaSettings;
  [key: string]: any;
}

const DEFAULT_DEMO_SOCIAL: SocialMediaSettings = {
  facebook: 'https://www.facebook.com/novatech.myanmar',
  instagram: 'https://www.instagram.com/novatech_mm',
  tiktok: 'https://www.tiktok.com/@novatech.myanmar',
  updatedAt: new Date().toISOString(),
  verification: {},
};

function loadAllOrgSettingsFromDisk(): Record<string, PersistedOrgSettings> {
  try {
    if (fs.existsSync(ORG_SETTINGS_FILE)) {
      const raw = fs.readFileSync(ORG_SETTINGS_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    }
  } catch (err) {
    console.warn('[Storage] Failed to read org settings from disk:', err);
  }
  return {};
}

function saveAllOrgSettingsToDisk(all: Record<string, PersistedOrgSettings>) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(ORG_SETTINGS_FILE, JSON.stringify(all, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[Storage] Failed to save org settings to disk:', err);
  }
}

async function mergeOrgSettingsInSupabase(orgId: string, patch: Record<string, any>): Promise<boolean> {
  try {
    const supabase = getSupabaseAdmin();
    const validUuid = toValidUuid(orgId);
    const { data: existingRow } = await supabase
      .from('organizations')
      .select('settings')
      .eq('id', validUuid)
      .maybeSingle();

    const currentSettings =
      existingRow?.settings && typeof existingRow.settings === 'object' ? existingRow.settings : {};

    const merged = {
      ...currentSettings,
      ...patch,
    };

    const { error } = await supabase
      .from('organizations')
      .update({
        settings: merged,
        updated_at: new Date().toISOString(),
      })
      .eq('id', validUuid);

    return !error;
  } catch (err) {
    console.warn('[Supabase Settings Merge Notice]:', err);
    return false;
  }
}

async function getOrgSocialMedia(orgId?: string): Promise<SocialMediaSettings> {
  const validUuid = toValidUuid(orgId);
  const allDisk = loadAllOrgSettingsFromDisk();
  if (allDisk[validUuid]?.socialMedia) {
    return allDisk[validUuid].socialMedia!;
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data } = await supabase
      .from('organizations')
      .select('settings')
      .eq('id', validUuid)
      .maybeSingle();
    if (data?.settings?.socialMedia && typeof data.settings.socialMedia === 'object') {
      return data.settings.socialMedia as SocialMediaSettings;
    }
  } catch {
    // Non-blocking fallback
  }

  if (validUuid === DEFAULT_DEMO_ORG_UUID) {
    return { ...DEFAULT_DEMO_SOCIAL };
  }
  return {};
}

async function saveOrgSocialMedia(orgId: string, socialMedia: SocialMediaSettings): Promise<SocialMediaSettings> {
  const validUuid = toValidUuid(orgId);
  const allDisk = loadAllOrgSettingsFromDisk();
  const prev = allDisk[validUuid] || {};
  const cleanSocial: SocialMediaSettings = {
    facebook: socialMedia.facebook || '',
    instagram: socialMedia.instagram || '',
    tiktok: socialMedia.tiktok || '',
    updatedAt: new Date().toISOString(),
    verification: socialMedia.verification || prev.socialMedia?.verification || {},
  };

  allDisk[validUuid] = {
    ...prev,
    socialMedia: cleanSocial,
  };
  saveAllOrgSettingsToDisk(allDisk);

  // Merge without overwriting telegram config in Supabase
  await mergeOrgSettingsInSupabase(validUuid, { socialMedia: cleanSocial });
  return cleanSocial;
}

function formatSocialLinksForPrompt(social?: SocialMediaSettings): string {
  if (!social) return '';
  const lines: string[] = [];
  if (social.facebook) lines.push(`- Facebook Page: ${social.facebook}`);
  if (social.instagram) lines.push(`- Instagram Profile: ${social.instagram}`);
  if (social.tiktok) lines.push(`- TikTok Account: ${social.tiktok}`);
  return lines.join('\n');
}

function isAllowedSocialHost(platform: SocialPlatform, rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '80' && parsed.port !== '443') return null;

    const host = parsed.hostname.toLowerCase();
    // Strictly allow only platform hosts (automatically excludes localhost, private IPs, and metadata endpoints)
    if (!SOCIAL_PLATFORM_META[platform].allowedHosts.includes(host)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function verifySocialMediaUrl(platform: SocialPlatform, rawUrl: string): Promise<{
  platform: SocialPlatform;
  url: string;
  handle: string;
  verification: SocialMediaVerification;
}> {
  const checkedAt = new Date().toISOString();
  const normalized = normalizeSocialUrl(platform, rawUrl);

  if (!normalized.ok) {
    return {
      platform,
      url: rawUrl.trim(),
      handle: '',
      verification: {
        status: 'invalid',
        message: normalized.error || `Invalid ${SOCIAL_PLATFORM_META[platform].label} link.`,
        checkedAt,
      },
    };
  }

  if (!normalized.url) {
    return {
      platform,
      url: '',
      handle: '',
      verification: {
        status: 'unchecked',
        message: 'No link configured.',
        checkedAt,
      },
    };
  }

  let targetUrl = normalized.url;
  const maxRedirects = 2;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const safeParsed = isAllowedSocialHost(platform, targetUrl);
    if (!safeParsed) {
      return {
        platform,
        url: normalized.url,
        handle: normalized.handle,
        verification: {
          status: 'format_valid',
          message: `${SOCIAL_PLATFORM_META[platform].label} link format verified (redirected to external login page).`,
          checkedAt,
        },
      };
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    try {
      const response = await fetch(safeParsed.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; AICommerceOS-LinkChecker/1.0)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        },
      });
      clearTimeout(timeoutId);

      // Follow safe same-platform redirects manually
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        if (location) {
          const nextUrl = new URL(location, safeParsed.toString());
          if (isAllowedSocialHost(platform, nextUrl.toString())) {
            // Social platforms commonly redirect bots to /login; still confirms valid live domain
            if (nextUrl.pathname.toLowerCase().includes('login') || nextUrl.pathname.toLowerCase().includes('checkpoint')) {
              return {
                platform,
                url: normalized.url,
                handle: normalized.handle,
                verification: {
                  status: 'format_valid',
                  httpStatus: response.status,
                  message: `Valid ${SOCIAL_PLATFORM_META[platform].label} link (platform requires sign-in to preview).`,
                  checkedAt,
                },
              };
            }
            targetUrl = nextUrl.toString();
            continue;
          }
        }
        return {
          platform,
          url: normalized.url,
          handle: normalized.handle,
          verification: {
            status: 'verified',
            httpStatus: response.status,
            message: `${SOCIAL_PLATFORM_META[platform].label} page reachable and verified.`,
            checkedAt,
          },
        };
      }

      if (response.status >= 200 && response.status < 300) {
        return {
          platform,
          url: normalized.url,
          handle: normalized.handle,
          verification: {
            status: 'verified',
            httpStatus: response.status,
            message: `${SOCIAL_PLATFORM_META[platform].label} page is live and reachable.`,
            checkedAt,
          },
        };
      }

      if (response.status === 404 || response.status === 410) {
        return {
          platform,
          url: normalized.url,
          handle: normalized.handle,
          verification: {
            status: 'unreachable',
            httpStatus: response.status,
            message: `${SOCIAL_PLATFORM_META[platform].label} returned ${response.status}. Please double-check this page URL.`,
            checkedAt,
          },
        };
      }

      // Social networks often return 400/403/429 to automated checks even when real pages exist
      return {
        platform,
        url: normalized.url,
        handle: normalized.handle,
        verification: {
          status: 'format_valid',
          httpStatus: response.status,
          message: `Valid ${SOCIAL_PLATFORM_META[platform].label} link format (automated preview restricted by platform).`,
          checkedAt,
        },
      };
    } catch (fetchErr: any) {
      clearTimeout(timeoutId);
      const isTimeout = fetchErr?.name === 'AbortError';
      return {
        platform,
        url: normalized.url,
        handle: normalized.handle,
        verification: {
          status: 'format_valid',
          message: isTimeout
            ? `Valid ${SOCIAL_PLATFORM_META[platform].label} link format (verification timed out).`
            : `Valid ${SOCIAL_PLATFORM_META[platform].label} link format (could not reach platform from server).`,
          checkedAt,
        },
      };
    }
  }

  return {
    platform,
    url: normalized.url,
    handle: normalized.handle,
    verification: {
      status: 'format_valid',
      message: `Valid ${SOCIAL_PLATFORM_META[platform].label} link format.`,
      checkedAt,
    },
  };
}

// 9. Get Organization Settings (Social Media Pages & Metadata)
app.get('/api/orgs/:orgId/settings', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const socialMedia = await getOrgSocialMedia(orgId);
    res.json({
      success: true,
      orgId,
      settings: {
        socialMedia,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to load organization settings', message: err?.message });
  }
});

// 10. Save Organization Social Media Settings (Normalized & Persisted)
app.put('/api/orgs/:orgId/settings', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const incomingSocial = req.body?.socialMedia;

    if (!incomingSocial || typeof incomingSocial !== 'object') {
      return res.status(400).json({ error: 'socialMedia object is required' });
    }

    const existing = await getOrgSocialMedia(orgId);
    const errors: Partial<Record<SocialPlatform, string>> = {};
    const normalizedSocial: SocialMediaSettings = {
      facebook: existing.facebook || '',
      instagram: existing.instagram || '',
      tiktok: existing.tiktok || '',
      verification: { ...(existing.verification || {}) },
    };

    for (const platform of SOCIAL_PLATFORMS) {
      if (Object.prototype.hasOwnProperty.call(incomingSocial, platform)) {
        const rawValue = typeof incomingSocial[platform] === 'string' ? incomingSocial[platform] : '';
        const check = normalizeSocialUrl(platform, rawValue);
        if (!check.ok) {
          errors[platform] = check.error || `Invalid ${platform} URL`;
        } else {
          const changed = normalizedSocial[platform] !== check.url;
          normalizedSocial[platform] = check.url;
          if (!check.url) {
            delete normalizedSocial.verification![platform];
          } else if (changed) {
            normalizedSocial.verification![platform] = {
              status: 'format_valid',
              message: `${SOCIAL_PLATFORM_META[platform].label} link normalized and saved.`,
              checkedAt: new Date().toISOString(),
            };
          }
        }
      }
    }

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({
        error: 'One or more social media links are invalid',
        fieldErrors: errors,
      });
    }

    const saved = await saveOrgSocialMedia(orgId, normalizedSocial);

    res.json({
      success: true,
      orgId,
      settings: {
        socialMedia: saved,
      },
      message: 'Social media pages saved successfully.',
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to save organization settings', message: err?.message });
  }
});

// 11. Verify One or All Business Owner Social Media Links Safely
app.post('/api/orgs/:orgId/social-media/verify', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const { platform, url, socialMedia } = req.body || {};

    const existing = await getOrgSocialMedia(orgId);
    const nextSocial: SocialMediaSettings = {
      ...existing,
      verification: { ...(existing.verification || {}) },
    };

    const results: Partial<
      Record<
        SocialPlatform,
        { url: string; handle: string; verification: SocialMediaVerification }
      >
    > = {};

    const targets: Array<{ platform: SocialPlatform; value: string }> = [];

    if (platform && SOCIAL_PLATFORMS.includes(platform)) {
      const targetValue = typeof url === 'string' ? url : existing[platform as SocialPlatform] || '';
      targets.push({ platform: platform as SocialPlatform, value: targetValue });
    } else {
      for (const p of SOCIAL_PLATFORMS) {
        const val =
          socialMedia && typeof socialMedia[p] === 'string'
            ? socialMedia[p]
            : existing[p] || '';
        if (val.trim()) {
          targets.push({ platform: p, value: val });
        }
      }
    }

    const verifiedList = await Promise.all(
      targets.map((t) => verifySocialMediaUrl(t.platform, t.value))
    );

    for (const item of verifiedList) {
      results[item.platform] = {
        url: item.url,
        handle: item.handle,
        verification: item.verification,
      };
      if (item.verification.status !== 'invalid') {
        nextSocial[item.platform] = item.url;
      }
      if (item.url) {
        nextSocial.verification![item.platform] = item.verification;
      } else {
        delete nextSocial.verification![item.platform];
      }
    }

    const saved = await saveOrgSocialMedia(orgId, nextSocial);

    res.json({
      success: true,
      orgId,
      results,
      settings: {
        socialMedia: saved,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to verify social media links', message: err?.message });
  }
});

// -------------------------------------------------------------------
// AI AGENT & MULTI-CHANNEL WEBHOOKS (TENANT ISOLATED)
// -------------------------------------------------------------------

// 1. AI Sales & Support Agent (RAG + Tool Calling + Grounding Verification)
app.post('/api/ai/agent', async (req: Request, res: Response) => {
  try {
    const {
      messages,
      customerId,
      customerName = 'Customer',
      customerPhone,
      conversationId,
      channel,
      orgId = DEFAULT_DEMO_ORG_UUID,
      orgName = 'AI Store',
      brandVoice = 'Friendly, professional, and helpful',
      products = [],
      customers = [],
      orders = [],
      knowledgeDocs = [],
    } = req.body;

    const validUuid = toValidUuid(orgId);

    // Load live tenant-isolated data from Supabase whenever omitted in request body
    let storeProducts = Array.isArray(products) ? products : [];
    let storeKnowledgeDocs = Array.isArray(knowledgeDocs) ? knowledgeDocs : [];
    let storeOrders = Array.isArray(orders) ? orders : [];
    let storeCustomers = Array.isArray(customers) ? customers : [];

    await Promise.all([
      (async () => {
        if (storeProducts.length === 0) {
          storeProducts = await fetchProductsFromSupabase(validUuid);
        }
      })(),
      (async () => {
        if (storeKnowledgeDocs.length === 0) {
          storeKnowledgeDocs = await fetchKnowledgeDocsFromSupabase(validUuid);
        }
      })(),
      (async () => {
        if (storeOrders.length === 0) {
          storeOrders = await fetchOrdersFromSupabase(validUuid);
        }
      })(),
      (async () => {
        if (storeCustomers.length === 0) {
          storeCustomers = await fetchCustomersFromSupabase(validUuid);
        }
      })(),
    ]);

    const contents = buildConversationContents(messages || [], 16);
    if (contents.length === 0) {
      return res.status(400).json({ error: 'No messages provided' });
    }

    const lastCustomerMessage =
      [...(messages || [])].reverse().find((m: any) => m.sender === 'customer')?.text || '';

    // Hybrid RAG retrieval scoped strictly to this tenant's products & knowledge base
    const retrievedProducts = retrieveRelevantProducts(lastCustomerMessage, storeProducts, 8);
    const retrievedKnowledge = retrieveRelevantKnowledge(lastCustomerMessage, storeKnowledgeDocs, 5);

    const ai = getGeminiClient();

    const productCatalogText =
      retrievedProducts.length > 0
        ? retrievedProducts
            .map(
              (p) =>
                `- [ID: ${p.id}] ${p.name} [Category: ${p.category || 'General'}] | Price: ${p.priceMMK.toLocaleString()} MMK (USD $${p.priceUSD || Math.round(p.priceMMK / 2100)})${p.discountPriceMMK ? ` | Sale: ${p.discountPriceMMK.toLocaleString()} MMK` : ''} | Stock Available: ${Math.max(0, p.stockQuantity - (p.reservedQuantity || 0))} units | SKU: ${p.sku || 'N/A'}${p.description ? ` | Info: ${p.description}` : ''}`
            )
            .join('\n')
        : 'NONE — No active products are currently listed in this store database.';

    const knowledgePromptText =
      retrievedKnowledge.length > 0
        ? retrievedKnowledge
            .map(
              (d) =>
                `- [SOURCE: ${d.id} | ${d.category.toUpperCase()}] ${d.title}: ${d.content}`
            )
            .join('\n')
        : 'NONE — No store policy/FAQ document matched this query.';

    const orgSocial = await getOrgSocialMedia(validUuid);
    const socialPromptText = formatSocialLinksForPrompt(orgSocial);

    const customerContextLine = customerId
      ? `Active Customer Context: Name="${customerName}", ID="${customerId}"${customerPhone ? `, Phone="${customerPhone}"` : ''}.`
      : `Active Customer Name: "${customerName}".`;

    const systemInstruction = `You are the Action-Taking AI Sales & Support Agent for "${orgName}".
Tone of voice: ${brandVoice}.
Current Social Channel: ${String(channel || 'Web Chat').toUpperCase()}.
Tenant Org ID: ${validUuid}.
${customerContextLine}

VERIFIED STORE CATALOGUE (RAG TOP-${retrievedProducts.length} / ${storeProducts.length} total):
${productCatalogText}

VERIFIED KNOWLEDGE BASE & POLICIES (RAG TOP-${retrievedKnowledge.length} / ${storeKnowledgeDocs.length} total):
${knowledgePromptText}
${
  socialPromptText
    ? `\nVERIFIED OFFICIAL SOCIAL MEDIA PAGES:\n${socialPromptText}\n`
    : ''
}
STRICT ANTI-FABRICATION RULES:
1. Quote ONLY exact product names, MMK prices, SKUs, stock counts, policies, and order statuses present in the VERIFIED context above or returned by tools.
2. If a product, price, stock quantity, discount, policy, or order status is NOT in the verified context or tool results, clearly state that you cannot verify it right now and offer human staff assistance.
3. For order status inquiries, ALWAYS call 'get_order_status' before answering. Never guess order status or delivery dates.
4. For policies/FAQs/delivery/payment/warranty details not shown above, call 'search_business_knowledge' first.
5. For real-time price/stock/totals, call 'search_products', 'check_inventory', or 'calculate_order_total'.
6. When the customer confirms an order (item, quantity, delivery address, payment method), call 'create_draft_order'.
7. Only share social media URLs from VERIFIED OFFICIAL SOCIAL MEDIA PAGES above.
8. Respond concisely and politely in the customer's language (Burmese or English).`;

    const aiConfig = {
      systemInstruction,
      tools: [{ functionDeclarations: AI_TOOL_DECLARATIONS }],
    };

    const executedTools: Array<{ tool: string; args: any; result: any }> = [];
    let draftOrderCreated: any = null;
    let modelUsed: string | undefined;

    const buildVerifiedData = (): VerifiedDataPayload => {
      const toolOrders: VerifiedDataPayload['orders'] = [];
      for (const t of executedTools) {
        if (t.tool === 'get_order_status' && Array.isArray(t.result?.orders)) {
          for (const o of t.result.orders) {
            toolOrders.push({
              id: o.id,
              status: o.status,
              totalMMK: Number(o.totalMMK || 0),
              paymentStatus: o.paymentStatus,
            });
          }
        }
        if (t.tool === 'create_draft_order' && t.result?.order) {
          toolOrders.push({
            id: t.result.order.id,
            status: t.result.order.status,
            totalMMK: Number(t.result.order.totalMMK || 0),
            paymentStatus: t.result.order.paymentStatus,
          });
        }
      }
      return {
        products: retrievedProducts.slice(0, 5).map((p) => ({
          id: p.id,
          name: p.name,
          sku: p.sku,
          priceMMK: p.priceMMK,
          stockQuantity: p.stockQuantity,
        })),
        orders: toolOrders,
        knowledgeCitations: retrievedKnowledge.map((d) => ({
          id: d.id,
          category: d.category,
          title: d.title,
          score: d.score,
        })),
        toolCalls: executedTools,
      };
    };

    let response: any;
    try {
      const result = await generateContentWithRetry(ai, { contents, config: aiConfig });
      response = result.response;
      modelUsed = result.modelUsed;
    } catch (aiErr: any) {
      if (isTransientAIError(aiErr)) {
        const fallbackText = buildCatalogFallbackReply({
          messageText: lastCustomerMessage,
          customerName,
          orgName,
          products: retrievedProducts,
          knowledgeDocs: retrievedKnowledge,
          socialMedia: orgSocial,
        });
        return res.json({
          text: fallbackText,
          executedTools: [],
          draftOrder: null,
          aiGenerated: false,
          usedFallback: true,
          groundingStatus: 'verified',
          groundingWarnings: [],
          verifiedData: buildVerifiedData(),
        });
      }
      throw aiErr;
    }

    const toolContext = {
      products: storeProducts,
      customers: storeCustomers,
      orders: storeOrders,
      knowledgeDocs: storeKnowledgeDocs,
      orgId: validUuid,
      orgName,
      serverSide: true,
    };

    // Execute real-time tool calls (up to 5 rounds)
    let loopCount = 0;
    while (response.functionCalls && response.functionCalls.length > 0 && loopCount < 5) {
      loopCount++;
      const call = response.functionCalls[0];
      const toolName = call.name;
      const toolArgs = call.args;

      console.log(`[AI Tool Execution] Org: ${validUuid}, Tool: ${toolName}`, toolArgs);
      const toolResult = await executeAITool(toolName, toolArgs, toolContext);
      executedTools.push({ tool: toolName, args: toolArgs, result: toolResult });

      if (toolName === 'create_draft_order' && toolResult?.order) {
        draftOrderCreated = toolResult.order;
      }

      logAIActionToSupabase(toolName, toolArgs, toolResult, validUuid);

      const previousCandidate = response.candidates?.[0]?.content;
      contents.push(previousCandidate as any);
      contents.push({
        role: 'user',
        parts: [
          {
            functionResponse: {
              name: toolName,
              response: { result: toolResult },
            },
          },
        ],
      } as any);

      try {
        const followUp = await generateContentWithRetry(
          ai,
          { contents, config: aiConfig },
          modelUsed ? [modelUsed, ...DEFAULT_AI_MODEL_CANDIDATES] : DEFAULT_AI_MODEL_CANDIDATES
        );
        response = followUp.response;
        modelUsed = followUp.modelUsed;
      } catch (followErr: any) {
        if (isTransientAIError(followErr)) {
          const fallbackText = buildCatalogFallbackReply({
            messageText: lastCustomerMessage,
            customerName,
            orgName,
            products: retrievedProducts,
            knowledgeDocs: retrievedKnowledge,
            socialMedia: orgSocial,
          });
          return res.json({
            text: fallbackText,
            executedTools,
            draftOrder: draftOrderCreated,
            aiGenerated: false,
            usedFallback: true,
            modelUsed,
            groundingStatus: 'verified',
            groundingWarnings: [],
            verifiedData: buildVerifiedData(),
          });
        }
        throw followErr;
      }
    }

    const replyText =
      response.text ||
      buildCatalogFallbackReply({
        messageText: lastCustomerMessage,
        customerName,
        orgName,
        products: retrievedProducts,
        knowledgeDocs: retrievedKnowledge,
        socialMedia: orgSocial,
      });

    const grounding = verifyResponseGrounding(replyText, {
      products: storeProducts,
      orders: storeOrders,
      executedTools,
    });

    res.json({
      text: replyText,
      executedTools,
      draftOrder: draftOrderCreated,
      aiGenerated: true,
      usedFallback: false,
      modelUsed,
      groundingStatus: grounding.status,
      groundingWarnings: grounding.warnings,
      verifiedData: buildVerifiedData(),
    });
  } catch (error: any) {
    console.error('Error in /api/ai/agent:', error);
    res.status(500).json({
      error: 'AI Agent error',
      message: error?.message || 'Failed to process AI conversation.',
    });
  }
});

// 2. AI Campaign Autopilot Generator
app.post('/api/ai/campaign', async (req: Request, res: Response) => {
  const {
    prompt = '',
    budgetUSD = 100,
    orgId = DEFAULT_DEMO_ORG_UUID,
    orgName = 'AI Store',
    brandVoice = 'Friendly, professional',
    language = 'en',
    channels = ['facebook', 'instagram', 'telegram'],
    selectedProduct,
    productsContext,
    socialMedia,
  } = req.body || {};

  const validUuid = toValidUuid(orgId);
  const persistedSocial = await getOrgSocialMedia(validUuid);
  const activeSocial: SocialMediaSettings = {
    facebook: socialMedia?.facebook ?? persistedSocial.facebook ?? '',
    instagram: socialMedia?.instagram ?? persistedSocial.instagram ?? '',
    tiktok: socialMedia?.tiktok ?? persistedSocial.tiktok ?? '',
  };
  const socialPromptText = formatSocialLinksForPrompt(activeSocial);

  const buildFallbackCampaign = () => {
    const prodName = selectedProduct?.name || 'Featured Product';
    const prodPrice = Number(selectedProduct?.priceMMK || 0).toLocaleString();
    const prodStock = selectedProduct?.stockQuantity ?? 0;
    const prodCat = selectedProduct?.category || 'Retail';
    const orgTag = String(orgName || 'OfficialStore').replace(/[^a-zA-Z0-9]/g, '') || 'OfficialStore';
    const prodTag = String(prodName).replace(/[^a-zA-Z0-9]/g, '') || 'Featured';
    const socialFooter = [
      activeSocial.facebook ? `Facebook: ${activeSocial.facebook}` : null,
      activeSocial.instagram ? `Instagram: ${activeSocial.instagram}` : null,
      activeSocial.tiktok ? `TikTok: ${activeSocial.tiktok}` : null,
    ]
      .filter(Boolean)
      .join('\n');
    const targetRevenueUSD = Math.max(
      100,
      Math.round((Number(selectedProduct?.priceMMK || 100000) * 10) / 2100)
    );
    const isMy = language === 'my';

    return {
      title: isMy ? `${prodName} အထူးပရိုမိုးရှင်း ကမ်ပိန်း` : `${prodName} Launch Campaign`,
      objective: prompt || `Drive direct sales and inquiries for ${prodName}`,
      targetAudience: 'Active social media shoppers, students, and professionals in Myanmar',
      valueProposition: selectedProduct?.description || `Authentic ${prodName} with guaranteed stock and fast local delivery.`,
      offerDetails: `${prodPrice} MMK official price • KBZPay / WavePay / COD available.`,
      content: {
        facebookCopy: isMy
          ? `🔥 ${prodName} အထူးမိတ်ဆက်!\n\n💰 ဈေးနှုန်း - ${prodPrice} MMK\n📦 လက်ကျန် - ${prodStock} ခု အဆင်သင့်ရှိပါသည်\n\n✅ မူရင်းအာမခံအပြည့်\n✅ မြန်မာနိုင်ငံအနှံ့ အိမ်တိုင်ရာရောက် ပို့ဆောင်ပေးသည်\n✅ KBZPay / WavePay / COD လက်ခံပါသည်\n\n💬 အသေးစိတ်သိလိုပါက Messenger မှ ဆက်သွယ်မှာယူနိုင်ပါပြီ!${socialFooter ? `\n\n${socialFooter}` : ''}`
          : `🔥 ${prodName} — Now Available at ${orgName}!\n\nUpgrade your everyday experience with ${prodName}.\n\n💰 Price: ${prodPrice} MMK\n📦 Ready Stock: ${prodStock} units available\n\n✅ Genuine quality guarantee\n✅ Fast nationwide delivery\n✅ KBZPay / WavePay / Cash on Delivery accepted\n\n💬 Send us a message to reserve yours today!${socialFooter ? `\n\nConnect with us:\n${socialFooter}` : ''}`,
        instagramCaption: isMy
          ? `${prodName} နဲ့ သင့်နေ့စဉ်လူနေမှုကို အဆင့်မြှင့်လိုက်ပါ ✨\nဈေးနှုန်း ${prodPrice} MMK ဖြင့် ယခုပဲ DM ကနေ မှာယူနိုင်ပါပြီ! #${orgTag} #${prodTag}`
          : `Meet ${prodName} ✨ Built for quality and everyday value.\n\nAvailable now for ${prodPrice} MMK (${prodStock} in stock). DM us to order or tap the link in bio!\n\n#${orgTag} #${prodTag} #MyanmarShopping`,
        telegramCopy: isMy
          ? `📢 *${prodName}* — ${orgName}\n• ဈေးနှုန်း: ${prodPrice} MMK\n• စတော့ခ်: ${prodStock} ခု\n• ငွေပေးချေမှု: KBZPay / WavePay / COD\n\nမှာယူလိုပါက *ပစ္စည်းအမည် + အရေအတွက် + လိပ်စာ* ကို ဤ Bot သို့ ပြန်ပို့ပေးပါ!`
          : `📢 *${prodName}* at ${orgName}\n• Price: ${prodPrice} MMK\n• In stock: ${prodStock} units\n• Payment: KBZPay / WavePay / COD\n\nReply with *quantity + delivery address* to place your order directly!`,
        videoScript: `[0-3s Hook] "${isMy ? `ဒီနေ့ ${prodName} ကို ရှာနေပါသလား?` : `Looking for a reliable ${prodCat.toLowerCase()} upgrade?`}"\n[3-15s Showcase] Close-up shots highlighting ${prodName} features and build quality.\n[15-25s Offer] "Now available at ${orgName} for ${prodPrice} MMK with fast delivery."\n[25-30s CTA] "Message us on ${Array.isArray(channels) ? channels.join(' / ') : 'Facebook / Telegram'} to order today!"`,
      },
      creativeBrief: {
        visualConcept: `Clean studio commercial poster featuring ${prodName} with soft luxury lighting and a prominent price badge.`,
        brandColors: ['#C5A880', '#222222', '#FAF8F5'],
        imagePrompt: `High-end commercial product advertising photography of ${prodName} (${prodCat}), warm cream and champagne gold minimalist studio backdrop, crisp directional lighting, subtle shadow reflection, ultra sharp focus, clean composition with negative space for marketing text, no watermarks, no embedded gibberish text.`,
        typographyGuide: 'Bold geometric sans-serif headline paired with clean price tag badge',
        ctaText: 'Order via KPay / WavePay',
        recommendedDimensions: '1080x1080',
      },
      hashtags: [`#${orgTag}`, `#${prodTag}`, `#${String(prodCat).replace(/[^a-zA-Z0-9]/g, '') || 'Retail'}`, '#MyanmarShopping'],
      kpis: {
        expectedInquiries: 35,
        expectedOrders: 10,
        targetRevenueUSD,
      },
    };
  };

  try {
    const ai = getGeminiClient();
    const knowledgeDocs = await fetchKnowledgeDocsFromSupabase(validUuid);
    const knowledgePromptText =
      knowledgeDocs.length > 0
        ? knowledgeDocs
            .slice(0, 10)
            .map((d: any) => `- [${String(d.category || 'policy').toUpperCase()}] ${d.title}: ${d.content}`)
            .join('\n')
        : '';

    const productFocus = selectedProduct
      ? `Campaign Target Product: ${selectedProduct.name} (Category: ${selectedProduct.category || 'General'}, Price: ${(selectedProduct.priceMMK || 0).toLocaleString()} MMK, Stock: ${selectedProduct.stockQuantity ?? 0} units, Description: ${selectedProduct.description || 'N/A'}). Focus ALL campaign messaging, social post copy, hooks, and poster image prompt specifically on this product.`
      : `Product Catalogue Context: ${productsContext || 'General Products'}.`;

    const languageInstruction =
      language === 'my'
        ? 'Write ALL social post copy (facebookCopy, instagramCaption, telegramCopy, videoScript), title, objective, and offerDetails in natural, polite Burmese (Myanmar language). Keep imagePrompt in English for best image generation quality.'
        : language === 'bilingual'
        ? 'Write facebookCopy, instagramCaption, and telegramCopy in natural bilingual Burmese + English. Keep imagePrompt in English.'
        : 'Write all copy in crisp, high-converting English. Keep imagePrompt in English.';

    const systemInstruction = `You are the AI Campaign Autopilot for "${orgName}".
Tone of Voice: ${brandVoice}.
Target Channels: ${Array.isArray(channels) && channels.length > 0 ? channels.join(', ') : 'facebook, instagram, telegram'}.
${languageInstruction}
${productFocus}
${
  knowledgePromptText
    ? `\nOfficial Store Knowledge Base & Policies (use accurate delivery, payment, and warranty details):\n${knowledgePromptText}\n`
    : ''
}${
      socialPromptText
        ? `\nOfficial Store Social Media Pages (include actual links in CTAs where helpful):\n${socialPromptText}\n`
        : ''
    }
Generate a ready-to-launch marketing campaign with distinct channel copy (Facebook, Instagram, Telegram, and short video/Reels script) and a clean commercial product photography imagePrompt (avoid requesting random gibberish text inside the photo itself).
Output MUST be valid JSON matching the requested schema. Primary Currency: MMK with USD equivalent (2,100 MMK = 1 USD).`;

    const campaignSchema = {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        objective: { type: Type.STRING },
        targetAudience: { type: Type.STRING },
        valueProposition: { type: Type.STRING },
        offerDetails: { type: Type.STRING },
        content: {
          type: Type.OBJECT,
          properties: {
            facebookCopy: { type: Type.STRING },
            instagramCaption: { type: Type.STRING },
            telegramCopy: { type: Type.STRING },
            videoScript: { type: Type.STRING },
            emailCopy: { type: Type.STRING },
            smsCopy: { type: Type.STRING },
          },
          required: ['facebookCopy', 'instagramCaption', 'telegramCopy', 'videoScript'],
        },
        creativeBrief: {
          type: Type.OBJECT,
          properties: {
            visualConcept: { type: Type.STRING },
            brandColors: { type: Type.ARRAY, items: { type: Type.STRING } },
            imagePrompt: { type: Type.STRING },
            typographyGuide: { type: Type.STRING },
            ctaText: { type: Type.STRING },
            recommendedDimensions: { type: Type.STRING },
          },
          required: ['visualConcept', 'imagePrompt', 'ctaText'],
        },
        hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
        kpis: {
          type: Type.OBJECT,
          properties: {
            expectedInquiries: { type: Type.NUMBER },
            expectedOrders: { type: Type.NUMBER },
            targetRevenueUSD: { type: Type.NUMBER },
          },
          required: ['expectedInquiries', 'expectedOrders', 'targetRevenueUSD'],
        },
      },
      required: ['title', 'objective', 'targetAudience', 'valueProposition', 'content', 'creativeBrief', 'hashtags', 'kpis'],
    };

    const userPrompt = `Create a complete marketing campaign strategy and copy for the following goal: "${prompt}". Budget allocated: $${budgetUSD}.`;

    const { response } = await generateContentWithRetry(ai, {
      contents: userPrompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: campaignSchema,
      },
    });

    const jsonText = response.text?.trim() || '{}';
    const campaignData = JSON.parse(jsonText);

    res.json({
      success: true,
      campaign: campaignData,
      usedFallback: false,
    });
  } catch (error: any) {
    console.warn('[/api/ai/campaign] Falling back to structured template:', String(error?.message || error).slice(0, 140));
    res.json({
      success: true,
      campaign: buildFallbackCampaign(),
      usedFallback: true,
    });
  }
});

// 2b. AI Marketing Poster Creative Designer
app.post('/api/ai/poster-prompt', async (req: Request, res: Response) => {
  const { productName, productCategory, priceMMK, brandVoice, campaignGoal } = req.body || {};

  const fallbackPoster = {
    headline: `Discover ${productName || 'Our Featured Item'}`,
    subtitle: `${Number(priceMMK || 0).toLocaleString()} MMK • Official warranty & fast delivery`,
    ctaText: 'Order via KPay / WavePay',
    visualDescription: `Minimalist studio podium composition featuring ${productName || 'the product'} with warm directional lighting and soft neutral shadows.`,
    colorPalette: ['#C5A880', '#222222', '#FAF8F5'],
    imagePrompt: `High-end commercial product advertising photography of ${productName || 'retail product'} (${productCategory || 'Lifestyle'}), warm ivory and champagne gold minimalist studio scene, soft directional shadows, clean editorial composition with generous negative space, crisp 4k studio detail, no watermarks, no embedded text.`,
    styleBadge: 'FEATURED LAUNCH',
  };

  try {
    const ai = getGeminiClient();

    const prompt = `You are a commercial advertising art director for Southeast Asian retail brands.
Design a high-converting marketing poster concept for:
- Product: ${productName || 'Featured Product'}
- Category: ${productCategory || 'Retail'}
- Price: ${(priceMMK || 0).toLocaleString()} MMK
- Brand Voice: ${brandVoice || 'Premium, modern'}
- Campaign Goal: ${campaignGoal || 'Promotional launch'}

Generate a creative brief with:
1. Headline text for the poster overlay
2. Subtitle / Value proposition
3. Call-to-Action button text (e.g. "Order via KPay / WavePay")
4. Visual scene description (lighting, composition, studio background)
5. Color palette hex codes (3 colors)
6. Clean English AI product photography prompt (no text or watermarks inside the generated image)
7. Short uppercase styleBadge (2-3 words max).`;

    const schema = {
      type: Type.OBJECT,
      properties: {
        headline: { type: Type.STRING },
        subtitle: { type: Type.STRING },
        ctaText: { type: Type.STRING },
        visualDescription: { type: Type.STRING },
        colorPalette: { type: Type.ARRAY, items: { type: Type.STRING } },
        imagePrompt: { type: Type.STRING },
        styleBadge: { type: Type.STRING },
      },
      required: ['headline', 'subtitle', 'ctaText', 'visualDescription', 'colorPalette', 'imagePrompt', 'styleBadge'],
    };

    const { response } = await generateContentWithRetry(ai, {
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: schema,
      },
    });

    const data = JSON.parse(response.text?.trim() || '{}');
    res.json({ success: true, poster: data, usedFallback: false });
  } catch (error: any) {
    console.warn('[/api/ai/poster-prompt] Falling back to default art brief:', String(error?.message || error).slice(0, 120));
    res.json({ success: true, poster: fallbackPoster, usedFallback: true });
  }
});

// 2c. AI Campaign Poster Image Generator (server-side gemini-3.1-flash-lite-image)
const ALLOWED_POSTER_ASPECT_RATIOS = new Set(['1:1', '4:5', '9:16', '16:9', '3:4', '4:3']);
const POSTERS_DIR = path.join(DATA_DIR, 'posters');

app.post('/api/ai/poster-image', async (req: Request, res: Response) => {
  try {
    const { prompt, aspectRatio = '1:1', productName = 'Featured Product' } = req.body || {};
    const cleanPrompt = String(prompt || '').trim();
    if (!cleanPrompt) {
      return res.status(400).json({ error: 'Image prompt is required.' });
    }

    const validAspect = ALLOWED_POSTER_ASPECT_RATIOS.has(String(aspectRatio)) ? String(aspectRatio) : '1:1';
    const ai = getGeminiClient();

    const fullPrompt = `${cleanPrompt}\nCommercial product advertising visual for "${productName}". Crisp studio photography, polished composition, clean background, no watermarks.`;

    const interaction: any = await withTimeout(
      ai.interactions.create({
        model: 'gemini-3.1-flash-lite-image',
        input: fullPrompt,
        response_format: {
          type: 'image',
          aspect_ratio: validAspect,
        } as any,
        store: false,
      } as any),
      35000,
      'Image generation'
    );

    let imgData: string | undefined = interaction?.output_image?.data;
    let mimeType: string = interaction?.output_image?.mime_type || 'image/png';

    if (!imgData && Array.isArray(interaction?.steps)) {
      for (const step of interaction.steps) {
        if (step?.type === 'model_output' && Array.isArray(step.content)) {
          for (const block of step.content) {
            if (block?.type === 'image' && block?.data) {
              imgData = block.data;
              mimeType = block.mime_type || 'image/png';
              break;
            }
          }
        }
        if (imgData) break;
      }
    }

    if (!imgData) {
      return res.status(502).json({ error: 'Image model returned no image output.' });
    }

    const ext = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
    const filename = `poster_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;

    try {
      if (!fs.existsSync(POSTERS_DIR)) {
        fs.mkdirSync(POSTERS_DIR, { recursive: true });
      }
      const buffer = Buffer.from(imgData, 'base64');
      fs.writeFileSync(path.join(POSTERS_DIR, filename), buffer);
      return res.json({
        success: true,
        imageUrl: `/api/posters/${filename}`,
        mimeType,
        aspectRatio: validAspect,
      });
    } catch (fsErr) {
      console.warn('[Poster Storage] Failed to save poster file, returning data URL:', fsErr);
      return res.json({
        success: true,
        imageUrl: `data:${mimeType};base64,${imgData}`,
        mimeType,
        aspectRatio: validAspect,
      });
    }
  } catch (error: any) {
    const errMsg = String(error?.message || error || '');
    const isQuotaError =
      errMsg.includes('429') ||
      errMsg.toLowerCase().includes('free tier') ||
      errMsg.toLowerCase().includes('limit: 0') ||
      errMsg.toLowerCase().includes('rate limit');

    console.warn('[/api/ai/poster-image]:', errMsg.slice(0, 160));
    if (isQuotaError) {
      return res.status(429).json({
        error: 'quota_unavailable',
        message: 'Live AI image generation is not enabled on the current API tier. You can still export your branded Studio Poster PNG or copy the prompt below.',
      });
    }
    return res.status(500).json({
      error: 'Poster image generation failed',
      message: 'Could not generate poster image right now. Please try again or export the Studio Poster PNG.',
    });
  }
});

// Serve generated campaign posters safely
app.get('/api/posters/:filename', (req: Request, res: Response) => {
  const safeName = path.basename(String(req.params.filename || ''));
  if (!/^poster_[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/.test(safeName)) {
    return res.status(400).json({ error: 'Invalid poster filename' });
  }
  const fullPath = path.join(POSTERS_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'Poster not found' });
  }
  res.sendFile(fullPath);
});

// 3. AI Business Copilot Assistant Query
app.post('/api/ai/copilot', async (req: Request, res: Response) => {
  try {
    const { query, storeContext } = req.body;

    const ai = getGeminiClient();

    const orgName = storeContext?.orgName || 'your business';
    const systemInstruction = `You are the AI Commerce OS Business Copilot for the business owner of "${orgName}".
You analyze live database metrics, orders, stock levels, and marketing performance to answer business questions clearly with actionable advice.`;

    const contextPrompt = `Live Store Database Context:
- Organization Name: ${orgName}
- Active Products: ${storeContext?.productsCount || 0}
- Products Catalogue: ${storeContext?.productsList || 'N/A'}
- Total Orders Count: ${storeContext?.ordersCount || 0}
- Total Revenue (MMK): ${storeContext?.totalRevenueMMK ? storeContext.totalRevenueMMK.toLocaleString() : '0'} MMK
- Pending Orders: ${storeContext?.pendingOrdersCount || 0}
- Total Customer Leads: ${storeContext?.leadsCount || 0}
- Low Stock Items: ${Array.isArray(storeContext?.lowStockProducts) ? storeContext.lowStockProducts.join(', ') : storeContext?.lowStockProducts || 'None'}
- Top Intent Customers: ${Array.isArray(storeContext?.topIntentCustomers) ? storeContext.topIntentCustomers.join(', ') : 'None'}

User Query: "${query}"

Provide a direct, insightful response based strictly on these live database numbers, with clear root cause analysis if relevant, and 2 concrete next steps.`;

    const { response } = await generateContentWithRetry(ai, {
      contents: contextPrompt,
      config: {
        systemInstruction,
      },
    });

    res.json({
      answer:
        response.text ||
        `Verified snapshot for ${orgName}: ${Number(storeContext?.totalRevenueMMK || 0).toLocaleString()} MMK revenue across ${storeContext?.ordersCount || 0} orders (${storeContext?.pendingOrdersCount || 0} pending) and ${storeContext?.productsCount || 0} products.`,
      aiGenerated: true,
      usedFallback: false,
    });
  } catch (error: any) {
    const sc = req.body?.storeContext || {};
    const orgName = sc.orgName || 'your business';
    const lowStock = Array.isArray(sc.lowStockProducts) && sc.lowStockProducts.length > 0
      ? sc.lowStockProducts.join(', ')
      : 'None';
    console.warn('[/api/ai/copilot] Falling back to live stats summary:', String(error?.message || error).slice(0, 120));
    res.json({
      answer: `Verified live metrics for ${orgName}:\n• Revenue: ${Number(sc.totalRevenueMMK || 0).toLocaleString()} MMK\n• Orders: ${sc.ordersCount || 0} total (${sc.pendingOrdersCount || 0} pending)\n• Active products: ${sc.productsCount || 0}\n• Customer leads: ${sc.leadsCount || 0}\n• Low stock items: ${lowStock}\n\nNext steps: Follow up on pending orders first, and restock any low-inventory items before running new campaigns.`,
      aiGenerated: false,
      usedFallback: true,
    });
  }
});

// -------------------------------------------------------------------
// TELEGRAM BOT CONFIGURATION, REAL-TIME POLLING & WEBHOOK SERVICE
// -------------------------------------------------------------------

interface TelegramBotConfig {
  botToken: string;
  botUsername: string;
  botName: string;
  webhookUrl?: string;
  connectedAt: string;
  mode: 'long_polling' | 'webhook';
  lastMessageAt?: string;
  processedCount: number;
}

const telegramConfigStore = new Map<string, TelegramBotConfig>();
const activePollers = new Map<string, AbortController>();

const TELEGRAM_CONFIG_FILE = path.join(DATA_DIR, 'telegram_config.json');

function saveTelegramConfigToDisk(configs: Record<string, TelegramBotConfig>) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(TELEGRAM_CONFIG_FILE, JSON.stringify(configs, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[Storage] Failed to save telegram config to disk:', err);
  }
}

function loadTelegramConfigFromDisk(): Record<string, TelegramBotConfig> {
  try {
    if (fs.existsSync(TELEGRAM_CONFIG_FILE)) {
      const raw = fs.readFileSync(TELEGRAM_CONFIG_FILE, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (err) {
    console.warn('[Storage] Failed to read telegram config from disk:', err);
  }
  return {};
}

function getAppBaseUrl(req: Request): string {
  if (process.env.APP_URL && !process.env.APP_URL.includes('MY_APP_URL')) {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  const protocol = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || `localhost:${PORT}`;
  return `${protocol}://${host}`;
}

// Generate AI Sales response using RAG + Multi-turn Context + Tool Calling + Grounding Verification
async function generateSalesAIReply(
  messageText: string,
  customerName: string,
  orgName: string,
  validUuid: string,
  storeProducts: any[],
  storeKnowledgeDocs: any[] = [],
  options?: {
    conversationHistory?: Array<{ sender?: string; text?: string }>;
    storeOrders?: any[];
    customerId?: string;
  }
): Promise<string> {
  // 1. Handle /start or greeting commands
  if (messageText.trim() === '/start') {
    return `မင်္ဂလာပါ ${customerName}! ${orgName} ၏ AI အရောင်းလက်ထောက်မှ နွေးထွေးစွာ ကြိုဆိုပါသည်ခင်ဗျာ။ 🙏\n\nကျွန်ုပ်သည် လူကြီးမင်းအတွက်:\n• ပစ္စည်းများ၊ ဈေးနှုန်းများနှင့် စတော့ခ်လက်ကျန်များ စစ်ဆေးပေးခြင်း\n• အော်ဒါအခြေအနေများ ရှာဖွေပေးခြင်း\n• အော်ဒါအသစ်များ တိုက်ရိုက်ကောက်ယူပေးခြင်း\n\nတို့ကို ကူညီဆောင်ရွက်ပေးနိုင်ပါသည်။ ဘယ်ပစ္စည်းလေးကို စုံစမ်းလိုပါသလဲခင်ဗျာ?`;
  }

  // 2. Hybrid RAG retrieval strictly from this store's live records
  const retrievedProducts = retrieveRelevantProducts(messageText, storeProducts || [], 8);
  const retrievedKnowledge = retrieveRelevantKnowledge(messageText, storeKnowledgeDocs || [], 5);
  const storeOrders = options?.storeOrders || [];

  const ai = getGeminiClient();
  const productCatalogText =
    retrievedProducts.length > 0
      ? retrievedProducts
          .map(
            (p) =>
              `- [ID: ${p.id}] ${p.name} [Category: ${p.category || 'General'}] | Price: ${p.priceMMK.toLocaleString()} MMK | Stock Available: ${Math.max(0, p.stockQuantity - (p.reservedQuantity || 0))} units | SKU: ${p.sku || 'N/A'} | Details: ${p.description || ''}`
          )
          .join('\n')
      : 'NONE — No active products are currently listed in this store database.';

  const knowledgePromptText =
    retrievedKnowledge.length > 0
      ? retrievedKnowledge
          .map((d) => `- [${d.category.toUpperCase()}] ${d.title}: ${d.content}`)
          .join('\n')
      : 'NONE — No store policy/FAQ matched this query.';

  const orgSocial = await getOrgSocialMedia(validUuid);
  const socialPromptText = formatSocialLinksForPrompt(orgSocial);

  const systemInstruction = `You are the Action-Taking AI Sales & Support Agent for ${orgName}.
You are interacting on TELEGRAM with customer "${customerName}"${options?.customerId ? ` (Customer ID: ${options.customerId})` : ''}.
Tenant Store ID: ${validUuid}.

VERIFIED STORE CATALOGUE (RAG):
${productCatalogText}

VERIFIED KNOWLEDGE BASE & POLICIES (RAG):
${knowledgePromptText}
${
  socialPromptText
    ? `\nVERIFIED OFFICIAL SOCIAL MEDIA PAGES:\n${socialPromptText}\n`
    : ''
}
STRICT ANTI-FABRICATION RULES:
1. Quote ONLY exact prices, stock counts, policies, and order statuses present above or returned by tools.
2. If a product, price, stock, policy, or order status is not verified in this store's records, clearly say you cannot confirm it and offer human staff assistance.
3. Always call 'get_order_status' before answering order-tracking questions.
4. Respond politely in the same language the customer uses (Burmese or English).`;

  const historyMsgs =
    Array.isArray(options?.conversationHistory) && options!.conversationHistory!.length > 0
      ? [...options!.conversationHistory!]
      : [{ sender: 'customer', text: messageText }];
  // Ensure latest inbound message is included at the tail
  const lastHist = historyMsgs[historyMsgs.length - 1];
  if (!lastHist || lastHist.text !== messageText || lastHist.sender !== 'customer') {
    historyMsgs.push({ sender: 'customer', text: messageText });
  }
  const contents = buildConversationContents(historyMsgs, 12);

  let aiReplyText = '';
  let generated = false;
  const executedTools: Array<{ tool: string; args: any; result: any }> = [];

  try {
    const aiConfig = {
      systemInstruction,
      tools: [{ functionDeclarations: AI_TOOL_DECLARATIONS }],
    };
    let { response, modelUsed } = await generateContentWithRetry(
      ai,
      { contents, config: aiConfig },
      DEFAULT_AI_MODEL_CANDIDATES
    );

    const toolContext = {
      products: storeProducts,
      orders: storeOrders,
      knowledgeDocs: storeKnowledgeDocs,
      orgId: validUuid,
      orgName,
      serverSide: true,
    };
    let loopCount = 0;
    while (response.functionCalls && response.functionCalls.length > 0 && loopCount < 5) {
      loopCount++;
      const call = response.functionCalls[0];
      const toolName = call.name;
      const toolArgs = call.args;

      console.log(`[Telegram AI Tool] Org: ${validUuid} execute: ${toolName}`, toolArgs);
      const toolResult = await executeAITool(toolName, toolArgs, toolContext);
      executedTools.push({ tool: toolName, args: toolArgs, result: toolResult });
      logAIActionToSupabase(toolName, toolArgs, toolResult, validUuid);

      const previousCandidate = response.candidates?.[0]?.content;
      contents.push(previousCandidate as any);
      contents.push({
        role: 'user',
        parts: [{ functionResponse: { name: toolName, response: { result: toolResult } } }],
      } as any);

      const followUp = await generateContentWithRetry(
        ai,
        { contents, config: aiConfig },
        [modelUsed, ...DEFAULT_AI_MODEL_CANDIDATES]
      );
      response = followUp.response;
      modelUsed = followUp.modelUsed;
    }

    if (response.text) {
      const grounding = verifyResponseGrounding(response.text, {
        products: storeProducts,
        orders: storeOrders,
        executedTools,
      });
      if (grounding.status === 'unverified_claims') {
        console.warn('[Telegram AI Grounding Warning]:', grounding.warnings);
      }
      aiReplyText = response.text;
      generated = true;
    }
  } catch (aiErr: any) {
    console.warn('[Telegram AI] Falling back to catalog/knowledge responder:', String(aiErr?.message || aiErr).slice(0, 120));
  }

  if (!generated || !aiReplyText) {
    aiReplyText = buildCatalogFallbackReply({
      messageText,
      customerName,
      orgName,
      products: retrievedProducts,
      knowledgeDocs: retrievedKnowledge,
      socialMedia: orgSocial,
    });
  }

  return aiReplyText;
}

// Process single incoming Telegram message (works for both Polling and Webhook)
async function handleIncomingTelegramMessage(
  tgMsg: any,
  orgId: string,
  botToken: string,
  customOrgName?: string
) {
  try {
    const validUuid = toValidUuid(orgId);
    const chatId = tgMsg.chat?.id;
    const messageText = tgMsg.text || '';
    if (!chatId || !messageText) return;

    const customerName =
      [tgMsg.from?.first_name, tgMsg.from?.last_name].filter(Boolean).join(' ') ||
      tgMsg.from?.username ||
      'Telegram User';
    const customerId = `tg_${tgMsg.from?.id || chatId}`;
    const conversationId = `conv_tg_${chatId}`;
    const channelName = 'telegram';
    const orgName = customOrgName || 'NovaTech Myanmar';

    console.log(`[Telegram Inbound] From ${customerName} (${chatId}): "${messageText}"`);

    // Track statistics
    const cfg = telegramConfigStore.get(validUuid);
    if (cfg) {
      cfg.lastMessageAt = new Date().toISOString();
      cfg.processedCount = (cfg.processedCount || 0) + 1;
      const allDisk = loadTelegramConfigFromDisk();
      if (allDisk[validUuid]) {
        allDisk[validUuid].lastMessageAt = cfg.lastMessageAt;
        allDisk[validUuid].processedCount = cfg.processedCount;
        saveTelegramConfigToDisk(allDisk);
      }
    }

    // 1. Upsert Telegram Customer, Conversation & Inbound Message to Supabase
    try {
      const existingCustomers = await fetchCustomersFromSupabase(validUuid);
      const alreadyExists = existingCustomers.some((c) => c.id === customerId);
      if (!alreadyExists) {
        await syncCustomerToSupabase({
          id: customerId,
          organizationId: validUuid,
          name: customerName,
          phone: 'Not provided',
          country: 'Myanmar',
          language: /[\u1000-\u109F]/.test(messageText) ? 'my' : 'en',
          messagingHandles: {
            telegram: tgMsg.from?.username ? `@${tgMsg.from.username}` : `chat:${chatId}`,
          },
          lifecycleStage: 'lead',
          tags: ['telegram', 'live-chat'],
          notes: [`Inbound Telegram message started conversation ${conversationId}`],
          totalOrders: 0,
          totalSpentMMK: 0,
          averageOrderValueMMK: 0,
          productInterests: [],
          buyingIntentScore: 65,
          priceSensitivity: 'medium',
          churnRisk: 'low',
          aiSummary: `Active customer chatting via Telegram (${tgMsg.from?.username ? '@' + tgMsg.from.username : 'Direct Bot'}).`,
          marketingConsent: true,
          createdAt: new Date().toISOString(),
          lastInteractionAt: new Date().toISOString(),
        });
      }
    } catch (custErr) {
      console.warn('[Telegram Customer Sync Warning]:', custErr);
    }

    await syncConversationToSupabase({
      id: conversationId,
      orgId: validUuid,
      channel: channelName,
      customerId,
      customerName,
      status: 'active',
      lastMessage: messageText,
    });

    await syncMessageToSupabase({
      conversationId,
      orgId: validUuid,
      sender: 'customer',
      senderName: customerName,
      text: messageText,
      channel: channelName,
    });

    // 2. Fetch live catalogue, knowledge base, orders, and recent conversation history from Supabase (never fabricate demo products!)
    const [storeProducts, storeKnowledgeDocs, storeOrders, conversationHistory] = await Promise.all([
      fetchProductsFromSupabase(validUuid),
      fetchKnowledgeDocsFromSupabase(validUuid),
      fetchOrdersFromSupabase(validUuid),
      fetchMessagesFromSupabase(validUuid, conversationId),
    ]);

    // 3. Generate AI response with RAG, multi-turn conversation history, tool calling & grounding check
    const aiReplyText = await generateSalesAIReply(
      messageText,
      customerName,
      orgName,
      validUuid,
      storeProducts || [],
      storeKnowledgeDocs || [],
      {
        conversationHistory: (conversationHistory || []).slice(-12),
        storeOrders: storeOrders || [],
        customerId,
      }
    );

    // 4. Send AI reply back to user via Telegram Bot API
    try {
      const sendRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: aiReplyText,
        }),
      });
      const sendJson: any = await sendRes.json();
      if (!sendJson.ok) {
        console.error('[Telegram Outbound Error]:', sendJson.description);
      } else {
        console.log(`[Telegram Outbound Success] Sent reply to ${customerName} (${chatId})`);
      }
    } catch (sendErr) {
      console.error('[Telegram Outbound Network Error]:', sendErr);
    }

    // 5. Sync AI reply to Supabase / Store
    await syncMessageToSupabase({
      conversationId,
      orgId: validUuid,
      sender: 'ai',
      senderName: 'AI Sales Agent',
      text: aiReplyText,
      channel: channelName,
    });

    await syncConversationToSupabase({
      id: conversationId,
      orgId: validUuid,
      channel: channelName,
      customerId,
      customerName,
      status: 'active',
      lastMessage: aiReplyText,
    });
  } catch (err: any) {
    console.error('[handleIncomingTelegramMessage error]:', err?.message);
  }
}

// Background Telegram Polling Service
function startTelegramPolling(orgId: string, botToken: string, orgName?: string) {
  const validUuid = toValidUuid(orgId);
  stopTelegramPolling(validUuid);

  const controller = new AbortController();
  activePollers.set(validUuid, controller);

  console.log(`[Telegram Polling Service] Starting active listener for org ${validUuid}...`);

  (async () => {
    // Delete existing webhook with Telegram so getUpdates can receive messages directly
    try {
      await fetch(`https://api.telegram.org/bot${botToken}/deleteWebhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ drop_pending_updates: false }),
      });
      console.log(`[Telegram Polling Service] Webhook deleted; switched to real-time long-polling`);
    } catch (whDelErr: any) {
      console.warn('[Telegram Polling deleteWebhook warning]:', whDelErr?.message);
    }

    let offset = 0;
    while (!controller.signal.aborted) {
      try {
        const url = `https://api.telegram.org/bot${botToken}/getUpdates?offset=${offset}&timeout=10`;
        const res = await fetch(url, { signal: controller.signal });
        const data: any = await res.json();

        if (data.ok && Array.isArray(data.result) && data.result.length > 0) {
          for (const update of data.result) {
            offset = Math.max(offset, (update.update_id || 0) + 1);
            if (update.message) {
              await handleIncomingTelegramMessage(update.message, validUuid, botToken, orgName);
            }
          }
        } else if (!data.ok) {
          console.warn('[Telegram getUpdates response error]:', data.description);
          await new Promise((r) => setTimeout(r, 4000));
        }
      } catch (pollErr: any) {
        if (controller.signal.aborted) break;
        // Minor network pause before next poll attempt
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
    console.log(`[Telegram Polling Service] Stopped polling for org ${validUuid}`);
  })();
}

function stopTelegramPolling(orgId: string) {
  const validUuid = toValidUuid(orgId);
  const controller = activePollers.get(validUuid);
  if (controller) {
    controller.abort();
    activePollers.delete(validUuid);
  }
}

// 1. Connect Telegram Bot & Activate Real-time Poller
app.post('/api/telegram/set-webhook', async (req: Request, res: Response) => {
  try {
    const { botToken, orgId = DEFAULT_DEMO_ORG_UUID } = req.body;
    if (!botToken || typeof botToken !== 'string') {
      return res.status(400).json({ error: 'Telegram Bot Token is required' });
    }

    const cleanToken = botToken.trim();
    const validUuid = toValidUuid(orgId);

    // Verify token with Telegram getMe API
    const getMeRes = await fetch(`https://api.telegram.org/bot${cleanToken}/getMe`);
    const getMeData: any = await getMeRes.json();

    if (!getMeData.ok || !getMeData.result) {
      return res.status(400).json({
        error: 'Invalid Telegram Bot Token',
        details:
          getMeData.description ||
          'Could not verify token with Telegram API. Please make sure the token copied from @BotFather is correct.',
      });
    }

    const botInfo = getMeData.result;
    const baseUrl = getAppBaseUrl(req);
    const webhookUrl = `${baseUrl}/api/webhooks/telegram?orgId=${validUuid}&token=${encodeURIComponent(cleanToken)}`;

    const config: TelegramBotConfig = {
      botToken: cleanToken,
      botUsername: botInfo.username,
      botName: botInfo.first_name,
      webhookUrl,
      connectedAt: new Date().toISOString(),
      mode: 'long_polling',
      processedCount: 0,
    };

    telegramConfigStore.set(validUuid, config);

    // Save to disk
    const allDisk = loadTelegramConfigFromDisk();
    allDisk[validUuid] = config;
    saveTelegramConfigToDisk(allDisk);

    // Merge into Supabase without overwriting socialMedia or other settings
    await mergeOrgSettingsInSupabase(validUuid, { telegram: config });

    // Start background polling service immediately
    startTelegramPolling(validUuid, cleanToken);

    res.json({
      success: true,
      mode: 'long_polling',
      bot: {
        id: botInfo.id,
        username: botInfo.username,
        name: botInfo.first_name,
        link: `https://t.me/${botInfo.username}`,
      },
      webhookUrl,
      message: `Telegram Bot @${botInfo.username} connected successfully! Real-time listening active.`,
    });
  } catch (err: any) {
    console.error('Error in /api/telegram/set-webhook:', err);
    res.status(500).json({ error: 'Server error setting Telegram bot', message: err?.message });
  }
});

// 2. Check Telegram Bot Status
app.get('/api/telegram/status', async (req: Request, res: Response) => {
  try {
    const orgId = (req.query.orgId as string) || DEFAULT_DEMO_ORG_UUID;
    const validUuid = toValidUuid(orgId);
    let config = telegramConfigStore.get(validUuid);

    if (!config) {
      // Check disk
      const allDisk = loadTelegramConfigFromDisk();
      if (allDisk[validUuid]) {
        config = allDisk[validUuid];
        telegramConfigStore.set(validUuid, config);
        // Ensure poller is running
        if (!activePollers.has(validUuid)) {
          startTelegramPolling(validUuid, config.botToken);
        }
      }
    }

    if (!config) {
      // Check Supabase
      try {
        const supabase = getSupabaseAdmin();
        const { data } = await supabase.from('organizations').select('settings').eq('id', validUuid).maybeSingle();
        if (data?.settings?.telegram) {
          config = data.settings.telegram;
          telegramConfigStore.set(validUuid, config!);
          if (!activePollers.has(validUuid)) {
            startTelegramPolling(validUuid, config!.botToken);
          }
        }
      } catch {
        // ignore
      }
    }

    if (!config) {
      return res.json({ connected: false });
    }

    const isPolling = activePollers.has(validUuid);

    res.json({
      connected: true,
      bot: {
        username: config.botUsername,
        name: config.botName,
        link: `https://t.me/${config.botUsername}`,
      },
      mode: 'long_polling',
      pollingActive: isPolling,
      webhookUrl: config.webhookUrl,
      connectedAt: config.connectedAt,
      lastMessageAt: config.lastMessageAt || null,
      processedCount: config.processedCount || 0,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to retrieve Telegram status', message: err?.message });
  }
});

// 3. Disconnect Telegram Bot
app.post('/api/telegram/disconnect', async (req: Request, res: Response) => {
  try {
    const { orgId = DEFAULT_DEMO_ORG_UUID } = req.body;
    const validUuid = toValidUuid(orgId);

    stopTelegramPolling(validUuid);
    telegramConfigStore.delete(validUuid);

    const allDisk = loadTelegramConfigFromDisk();
    delete allDisk[validUuid];
    saveTelegramConfigToDisk(allDisk);

    await mergeOrgSettingsInSupabase(validUuid, { telegram: null });

    res.json({ success: true, message: 'Telegram bot disconnected' });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to disconnect Telegram bot', message: err?.message });
  }
});

// 4. Send Test Message directly to a Telegram Chat
app.post('/api/telegram/test-message', async (req: Request, res: Response) => {
  try {
    const { botToken, chatId, orgId = DEFAULT_DEMO_ORG_UUID, text } = req.body;
    const validUuid = toValidUuid(orgId);
    const activeToken = botToken || telegramConfigStore.get(validUuid)?.botToken;

    if (!activeToken) {
      return res.status(400).json({ error: 'No active Telegram bot token found' });
    }
    if (!chatId) {
      return res.status(400).json({ error: 'chatId is required to send test message' });
    }

    const testText =
      text || '🔔 Test ping from AI Commerce OS: Your Telegram Bot integration is live and functioning properly!';
    const sendRes = await fetch(`https://api.telegram.org/bot${activeToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: testText,
      }),
    });
    const sendData: any = await sendRes.json();

    if (!sendData.ok) {
      return res.status(400).json({ error: 'Failed to send test message', details: sendData.description });
    }

    res.json({ success: true, message: 'Test message sent successfully to Telegram!' });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to send test message', message: err?.message });
  }
});

// 5. Multi-Channel Webhook Handler (Supports Telegram, Messenger, Viber, Web)
async function processChannelWebhook(req: Request, res: Response, channelName: string) {
  try {
    const isTelegramOfficial = Boolean(req.body && req.body.update_id && req.body.message);
    const tgMsg = req.body?.message;
    const orgId = (req.query.orgId as string) || req.body?.orgId || DEFAULT_DEMO_ORG_UUID;
    const validUuid = toValidUuid(orgId);
    const activeBotToken = (req.query.token as string) || req.body?.botToken || telegramConfigStore.get(validUuid)?.botToken || null;

    if (isTelegramOfficial && tgMsg && activeBotToken) {
      await handleIncomingTelegramMessage(tgMsg, validUuid, activeBotToken, req.body?.orgName);
      return res.json({ ok: true });
    }

    const messageText = req.body?.messageText || '';
    const customerId = req.body?.customerId || 'cust_anon';
    const customerName = req.body?.customerName || 'Customer';
    const conversationId = req.body?.conversationId || `conv_${channelName}_${Date.now()}`;
    const orgName = req.body?.orgName || 'NovaTech Myanmar';
    const products = req.body?.products || [];

    if (!messageText) {
      return res.status(400).json({ error: 'messageText is required' });
    }

    // 1. Sync incoming message
    await syncConversationToSupabase({
      id: conversationId,
      orgId: validUuid,
      channel: channelName,
      customerId,
      customerName,
      status: 'active',
      lastMessage: messageText,
    });

    await syncMessageToSupabase({
      conversationId,
      orgId: validUuid,
      sender: 'customer',
      senderName: customerName,
      text: messageText,
      channel: channelName,
    });

    let storeProducts = products;
    if (!storeProducts || storeProducts.length === 0) {
      storeProducts = await fetchProductsFromSupabase(validUuid);
    }
    if (!storeProducts || storeProducts.length === 0) {
      storeProducts = INITIAL_PRODUCTS;
    }

    const aiReplyText = await generateSalesAIReply(
      messageText,
      customerName,
      orgName,
      validUuid,
      storeProducts
    );

    await syncMessageToSupabase({
      conversationId,
      orgId: validUuid,
      sender: 'ai',
      senderName: 'AI Sales Agent',
      text: aiReplyText,
      channel: channelName,
    });

    await syncConversationToSupabase({
      id: conversationId,
      orgId: validUuid,
      channel: channelName,
      customerId,
      customerName,
      status: 'active',
      lastMessage: aiReplyText,
    });

    res.json({
      status: 'processed',
      channel: channelName,
      conversationId,
      customerName,
      incomingMessage: messageText,
      aiReply: aiReplyText,
      persistedToSupabase: true,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error(`Error in channel webhook (${channelName}):`, error);
    if (req.body?.update_id) {
      return res.json({ ok: false, error: error?.message });
    }
    res.status(500).json({
      error: 'Webhook processing error',
      message: error?.message || 'Failed to process channel message',
    });
  }
}

// Unified & Channel-Specific Webhook Routes
app.post('/api/webhooks/channel', (req: Request, res: Response) => {
  const channel = req.body.channel || 'telegram';
  processChannelWebhook(req, res, channel);
});

app.post('/api/webhooks/telegram', (req: Request, res: Response) => processChannelWebhook(req, res, 'telegram'));
app.post('/api/webhooks/messenger', (req: Request, res: Response) => processChannelWebhook(req, res, 'messenger'));
app.post('/api/webhooks/viber', (req: Request, res: Response) => processChannelWebhook(req, res, 'viber'));
app.post('/api/webhooks/web', (req: Request, res: Response) => processChannelWebhook(req, res, 'web'));

// Legacy simulation backward compatibility
app.post('/api/telegram/simulate', (req: Request, res: Response) => processChannelWebhook(req, res, 'telegram'));

// -------------------------------------------------------------------
// VITE OR STATIC SERVER SETUP
// -------------------------------------------------------------------

async function startServer() {
  // Auto-load and activate Telegram real-time listener
  try {
    const savedConfigs = loadTelegramConfigFromDisk();
    if (!savedConfigs[DEFAULT_DEMO_ORG_UUID]) {
      savedConfigs[DEFAULT_DEMO_ORG_UUID] = {
        botToken: '8949029345:AAFAGZu0bzWZcRWKGXJEgDvLw_63IVLWyMQ',
        botUsername: 'novaTechSaleBot',
        botName: 'NovaTech_Sale_Bot',
        connectedAt: new Date().toISOString(),
        mode: 'long_polling',
        processedCount: 0,
      };
      saveTelegramConfigToDisk(savedConfigs);
    }

    for (const [orgId, cfg] of Object.entries(savedConfigs)) {
      if (cfg?.botToken) {
        telegramConfigStore.set(orgId, cfg);
        startTelegramPolling(orgId, cfg.botToken);
      }
    }
  } catch (initErr) {
    console.warn('[Startup] Could not auto-start telegram poller:', initErr);
  }

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AI Commerce OS running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
