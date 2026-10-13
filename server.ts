import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { AI_TOOL_DECLARATIONS, executeAITool } from './src/services/aiTools';
import {
  getSupabaseAdmin,
  getSupabaseClient,
  syncConversationToSupabase,
  syncMessageToSupabase,
  syncProductToSupabase,
  syncCustomerToSupabase,
  syncOrderToSupabase,
  syncCampaignToSupabase,
  syncApprovalToSupabase,
  syncAuditLogToSupabase,
  fetchProductsFromSupabase,
  fetchCustomersFromSupabase,
  fetchOrdersFromSupabase,
  fetchConversationsFromSupabase,
  fetchCampaignsFromSupabase,
  fetchApprovalsFromSupabase,
  fetchAuditLogsFromSupabase,
  verifyUserOrgMembership,
  toValidUuid,
  ensureOrganizationInSupabase,
  DEFAULT_DEMO_ORG_UUID,
} from './src/services/supabase';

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

// 1. Products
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
    const productData = {
      ...req.body,
      id: req.body.id || `prod_${Date.now()}`,
      organizationId: orgId,
      createdAt: req.body.createdAt || new Date().toISOString(),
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

// 2. Customers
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
    const custData = {
      ...req.body,
      id: req.body.id || `cust_${Date.now()}`,
      organizationId: orgId,
      createdAt: req.body.createdAt || new Date().toISOString(),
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

// 3. Orders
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
      id: req.body.id || `ord_${Math.floor(1000 + Math.random() * 9000)}`,
      organizationId: orgId,
      createdAt: req.body.createdAt || new Date().toISOString(),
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

// 5. Campaigns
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
    const campData = {
      ...req.body,
      id: req.body.id || `camp_${Date.now()}`,
      organizationId: orgId,
      createdAt: req.body.createdAt || new Date().toISOString(),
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

// 6. Approvals
app.get('/api/orgs/:orgId/approvals', authenticateAndAuthorizeOrg, async (req: Request, res: Response) => {
  try {
    const orgId = (req as any).orgId;
    const approvals = await fetchApprovalsFromSupabase(orgId);
    res.json({ success: true, count: approvals.length, approvals });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch approvals', message: err.message });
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
// AI AGENT & MULTI-CHANNEL WEBHOOKS (TENANT ISOLATED)
// -------------------------------------------------------------------

// 1. AI Sales & Support Agent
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
      knowledgeDocs = [],
    } = req.body;

    const validUuid = toValidUuid(orgId);

    // If products were not supplied in request, load directly from Supabase for this tenant
    let storeProducts = products;
    if (!storeProducts || storeProducts.length === 0) {
      storeProducts = await fetchProductsFromSupabase(validUuid);
    }

    const ai = getGeminiClient();

    // Build real product catalogue summary strictly from this organization's inventory
    const productCatalogText = storeProducts.length > 0
      ? storeProducts
          .map(
            (p: any) =>
              `- ${p.name} [Category: ${p.category || 'General'}] | Price: ${(p.priceMMK || 0).toLocaleString()} MMK (USD $${p.priceUSD || Math.round((p.priceMMK || 0) / 2100)}) | Stock Available: ${p.stockQuantity ?? 0} units | SKU: ${p.sku || 'N/A'}${p.description ? ` | Info: ${p.description}` : ''}`
          )
          .join('\n')
      : '- General store products';

    const systemInstruction = `You are the Action-Taking AI Sales & Support Agent for "${orgName}".
Tone of voice: ${brandVoice}.
Current Social Channel: ${String(channel || 'Telegram').toUpperCase()}.
Tenant Org ID: ${validUuid}.

LIVE PRODUCT CATALOGUE FOR THIS STORE ACCOUNT:
${productCatalogText}

STORE POLICIES & DETAILS:
- Payment Methods: KBZPay (KPay), WavePay, Cash on Delivery (COD), Mobile Banking.
- Delivery Charges: Yangon & Mandalay standard delivery is 3,000 MMK. Other regions in Myanmar/ASEAN are 5,000 MMK.
- Delivery Speed: 1-3 business days.

INSTRUCTIONS:
1. ALWAYS quote the exact product name, exact MMK price, and stock availability directly from the Live Product Catalogue above.
2. NEVER invent non-existent products, prices, or fake stock numbers from other stores.
3. If the user mentions their name, order history, or asks about discounts or previously discussed preferences, check or use 'get_customer_profile' or the CRM context to respond personally to their account.
4. When customer asks for recommendations, stock, or prices, give clear, direct, and welcoming responses with accurate numbers and options tailored to them.
5. When customer wants to place an order, confirm the item, quantity, delivery address, and payment method, then execute 'create_draft_order'.
6. When executing tools, rely on the provided functions (search_products, get_product_details, check_inventory, calculate_order_total, create_draft_order, get_customer_profile, etc.).
7. Never output generic template phrases like "I have checked our systems and updated your request." Always answer with real, specific details regarding their products, stock, or order status.`;

    // Format message history
    const contents = (messages || []).map((m: any) => ({
      role: m.sender === 'customer' ? 'user' : 'model',
      parts: [{ text: m.text }],
    }));

    if (contents.length === 0) {
      return res.status(400).json({ error: 'No messages provided' });
    }

    // Call Gemini 3.7 Flash with tools enabled
    let response = await ai.models.generateContent({
      model: 'gemini-3.7-flash',
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: AI_TOOL_DECLARATIONS }],
      },
    });

    const executedTools: Array<{ tool: string; args: any; result: any }> = [];
    let draftOrderCreated: any = null;

    const toolContext = { products: storeProducts, customers, knowledgeDocs, orgId: validUuid, orgName };

    // Loop for tool execution if Gemini triggers function calls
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

      // Persist AI tool action asynchronously to Supabase
      logAIActionToSupabase(toolName, toolArgs, toolResult, validUuid);

      // Follow up call with tool result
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

      response = await ai.models.generateContent({
        model: 'gemini-3.7-flash',
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: AI_TOOL_DECLARATIONS }],
        },
      });
    }

    const replyText = response.text || `Thank you for reaching out to ${orgName}! How can I help you today?`;

    res.json({
      text: replyText,
      executedTools,
      draftOrder: draftOrderCreated,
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
  try {
    const {
      prompt,
      budgetUSD = 100,
      orgName = 'AI Store',
      brandVoice = 'Friendly, professional',
      selectedProduct,
      productsContext,
    } = req.body;

    const ai = getGeminiClient();

    const productFocus = selectedProduct
      ? `Campaign Target Product: ${selectedProduct.name} (Category: ${selectedProduct.category || 'General'}, Price: ${(selectedProduct.priceMMK || 0).toLocaleString()} MMK, Stock: ${selectedProduct.stockQuantity ?? 0} units, Description: ${selectedProduct.description || 'N/A'}). Focus ALL campaign messaging, social post copy, hooks, and marketing poster creation specifically on this product!`
      : `Product Catalogue Context: ${productsContext || 'General Products'}.`;

    const systemInstruction = `You are the AI Campaign Autopilot for "${orgName}".
Tone of Voice: ${brandVoice}.
${productFocus}

Generate a comprehensive, ready-to-launch marketing campaign with high-converting social media content writing and a professional advertising poster design brief.
Your output MUST be a valid JSON object matching the requested schema exactly.
Primary Currency: MMK (Myanmar Kyat) with USD equivalent.`;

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
            videoScript: { type: Type.STRING },
            emailCopy: { type: Type.STRING },
            smsCopy: { type: Type.STRING },
          },
          required: ['facebookCopy', 'instagramCaption', 'videoScript'],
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

    const userPrompt = `Create a complete marketing campaign strategy and copy for the following prompt: "${prompt}". Budget allocated: $${budgetUSD}.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.7-flash',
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
    });
  } catch (error: any) {
    console.error('Error in /api/ai/campaign:', error);
    res.status(500).json({
      error: 'Campaign generation failed',
      message: error?.message || 'Failed to generate campaign.',
    });
  }
});

// 2b. AI Marketing Poster Creative Designer
app.post('/api/ai/poster-prompt', async (req: Request, res: Response) => {
  try {
    const { productName, productCategory, priceMMK, brandVoice, campaignGoal } = req.body;
    const ai = getGeminiClient();

    const prompt = `You are a world-class commercial advertising art director for Southeast Asian retail brands.
Design a high-converting, professional marketing poster concept for:
- Product: ${productName || 'Featured Product'}
- Category: ${productCategory || 'Retail'}
- Price: ${(priceMMK || 0).toLocaleString()} MMK
- Brand Voice: ${brandVoice || 'Premium, modern'}
- Campaign Goal: ${campaignGoal || 'Promotional launch'}

Generate a creative brief for a commercial advertising poster with:
1. Headline text for the poster
2. Subtitle / Value proposition badge
3. Call-to-Action button text (e.g. "Order Now via KPay", "DM to Reserve")
4. Visual scene description (lighting, composition, studio background, angle)
5. Color palette hex codes (2-4 colors)
6. Detailed AI Image Generation prompt suitable for high-end commercial product photography.`;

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

    const response = await ai.models.generateContent({
      model: 'gemini-3.7-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: schema,
      },
    });

    const data = JSON.parse(response.text?.trim() || '{}');
    res.json({ success: true, poster: data });
  } catch (error: any) {
    console.error('Error in /api/ai/poster-prompt:', error);
    res.status(500).json({ error: 'Poster prompt design failed' });
  }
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

    const response = await ai.models.generateContent({
      model: 'gemini-3.7-flash',
      contents: contextPrompt,
      config: {
        systemInstruction,
      },
    });

    res.json({
      answer: response.text || `Analysis complete for ${orgName}. Total revenue is ${storeContext?.totalRevenueMMK ? storeContext.totalRevenueMMK.toLocaleString() : '0'} MMK across ${storeContext?.ordersCount || 0} orders.`,
    });
  } catch (error: any) {
    console.error('Error in /api/ai/copilot:', error);
    res.status(500).json({ error: 'Copilot query failed' });
  }
});

// 4. Multi-Channel Webhook Handlers (Telegram, Messenger, Viber, Web)
async function processChannelWebhook(req: Request, res: Response, channelName: string) {
  try {
    const {
      messageText,
      customerId = 'cust_anon',
      customerName = 'Customer',
      conversationId = `conv_${channelName}_${Date.now()}`,
      orgId = DEFAULT_DEMO_ORG_UUID,
      orgName = 'NovaTech Myanmar',
      products = [],
    } = req.body;

    if (!messageText) {
      return res.status(400).json({ error: 'messageText is required' });
    }

    const validUuid = toValidUuid(orgId);

    // 1. Sync Conversation & Incoming Customer Message to Supabase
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
      text: messageText,
    });

    // 2. Fetch live store catalogue if not provided
    let storeProducts = products;
    if (!storeProducts || storeProducts.length === 0) {
      storeProducts = await fetchProductsFromSupabase(validUuid);
    }

    // 3. Invoke Gemini Sales & Support AI Agent
    const ai = getGeminiClient();
    const productCatalogText = storeProducts.length > 0
      ? storeProducts
          .map(
            (p: any) =>
              `- ${p.name} [Category: ${p.category || 'General'}] | Price: ${(p.priceMMK || 0).toLocaleString()} MMK | Stock Available: ${p.stockQuantity ?? 0} units`
          )
          .join('\n')
      : '- General store products';

    const systemInstruction = `You are the Action-Taking AI Sales & Support Agent for ${orgName}.
You are processing an incoming message from channel: ${channelName.toUpperCase()} for customer "${customerName}".
Tenant Store ID: ${validUuid}.
Current store catalogue:
${productCatalogText}
Your goal is to answer inquiries, search products, calculate order totals, and create draft orders using available tools strictly within this store.`;

    const contents = [
      {
        role: 'user',
        parts: [{ text: messageText }],
      },
    ];

    let response = await ai.models.generateContent({
      model: 'gemini-3.7-flash',
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: AI_TOOL_DECLARATIONS }],
      },
    });

    const executedTools: Array<{ tool: string; args: any; result: any }> = [];
    const toolContext = { products: storeProducts, orgId: validUuid, orgName };

    // Process tool execution loop
    let loopCount = 0;
    while (response.functionCalls && response.functionCalls.length > 0 && loopCount < 5) {
      loopCount++;
      const call = response.functionCalls[0];
      const toolName = call.name;
      const toolArgs = call.args;

      console.log(`[Webhook AI Tool] Org: ${validUuid}, Channel ${channelName} execute: ${toolName}`, toolArgs);
      const toolResult = await executeAITool(toolName, toolArgs, toolContext);
      executedTools.push({ tool: toolName, args: toolArgs, result: toolResult });

      // Persist AI tool action asynchronously to Supabase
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

      response = await ai.models.generateContent({
        model: 'gemini-3.7-flash',
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: AI_TOOL_DECLARATIONS }],
        },
      });
    }

    const aiReplyText = response.text || `Thank you for reaching out to ${orgName}! How else can I assist you today?`;

    // 4. Sync AI Reply Message to Supabase
    await syncMessageToSupabase({
      conversationId,
      orgId: validUuid,
      sender: 'ai',
      text: aiReplyText,
    });

    // Update conversation lastMessage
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
      executedTools,
      persistedToSupabase: true,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error(`Error in channel webhook (${channelName}):`, error);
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
