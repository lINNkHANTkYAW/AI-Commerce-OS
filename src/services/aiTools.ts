import { store } from './store';
import { FunctionDeclaration, Type } from '@google/genai';
import {
  toValidUuid,
  syncOrderToSupabase,
  syncApprovalToSupabase,
  syncCustomerToSupabase,
  DEFAULT_DEMO_ORG_UUID
} from './supabase';

export const AI_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'search_products',
    description: 'Search the organization product catalogue by keyword, category, price range, or tags.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Search keyword like "laptop", "mouse", "design", "gaming"' },
        category: { type: Type.STRING, description: 'Category filter e.g. "Laptops", "Accessories", "Audio"' },
        maxPriceMMK: { type: Type.NUMBER, description: 'Maximum budget in MMK' },
      },
    },
  },
  {
    name: 'get_product_details',
    description: 'Retrieve detailed specs, pricing, and stock for a specific product by ID or SKU.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productId: { type: Type.STRING, description: 'Product ID or SKU' },
      },
      required: ['productId'],
    },
  },
  {
    name: 'check_inventory',
    description: 'Check available and reserved stock for one or more products.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'List of Product IDs to check',
        },
      },
      required: ['productIds'],
    },
  },
  {
    name: 'get_customer_profile',
    description: 'Retrieve customer CRM profile, lifecycle stage, past orders, and notes.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        customerId: { type: Type.STRING, description: 'Customer ID' },
      },
      required: ['customerId'],
    },
  },
  {
    name: 'update_customer_profile',
    description: 'Update customer CRM tags, buying intent score, or preferences.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        customerId: { type: Type.STRING, description: 'Customer ID' },
        tagsToAdd: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Tags to add to customer' },
        buyingIntentScore: { type: Type.NUMBER, description: 'Updated buying intent score 0-100' },
      },
      required: ['customerId'],
    },
  },
  {
    name: 'add_customer_note',
    description: 'Add an internal note or memory record to a customer profile.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        customerId: { type: Type.STRING, description: 'Customer ID' },
        noteText: { type: Type.STRING, description: 'Note content describing preference or inquiry' },
      },
      required: ['customerId', 'noteText'],
    },
  },
  {
    name: 'create_draft_order',
    description: 'Create a draft order for a customer. Does NOT charge payment automatically.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        customerId: { type: Type.STRING, description: 'Customer ID' },
        customerName: { type: Type.STRING, description: 'Customer Name' },
        customerPhone: { type: Type.STRING, description: 'Customer Phone Number' },
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              productId: { type: Type.STRING },
              quantity: { type: Type.NUMBER },
            },
            required: ['productId', 'quantity'],
          },
        },
        deliveryAddress: { type: Type.STRING, description: 'Delivery address in Myanmar/ASEAN' },
        paymentMethod: { type: Type.STRING, description: 'cash_on_delivery | kpay | wave_pay | bank_transfer' },
      },
      required: ['customerId', 'customerName', 'customerPhone', 'items'],
    },
  },
  {
    name: 'calculate_order_total',
    description: 'Calculate order subtotal, delivery fee, and total in MMK and USD.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              productId: { type: Type.STRING },
              quantity: { type: Type.NUMBER },
            },
            required: ['productId', 'quantity'],
          },
        },
        discountMMK: { type: Type.NUMBER, description: 'Optional discount in MMK' },
        deliveryCity: { type: Type.STRING, description: 'Yangon, Mandalay, or Other' },
      },
      required: ['items'],
    },
  },
  {
    name: 'request_approval',
    description: 'Request human owner approval for sensitive actions like special discounts, order cancellations, or refunds.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        type: { type: Type.STRING, description: 'apply_discount | cancel_order | approve_refund | publish_campaign' },
        title: { type: Type.STRING, description: 'Brief approval request title' },
        description: { type: Type.STRING, description: 'Reason and supporting details for approval' },
        payload: { type: Type.OBJECT, description: 'JSON payload associated with the action' },
      },
      required: ['type', 'title', 'description'],
    },
  },
  {
    name: 'search_business_knowledge',
    description: 'Search business policies, FAQs, payment methods, delivery times, and warranty terms.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Topic or query e.g. "payment", "delivery", "warranty", "refund"' },
      },
      required: ['query'],
    },
  },
];

export async function executeAITool(
  toolName: string,
  args: any,
  context?: { products?: any[]; customers?: any[]; knowledgeDocs?: any[]; orgId?: string; orgName?: string }
): Promise<any> {
  const state = store.getState();
  const targetOrgId = context?.orgId || state.currentOrg?.id || DEFAULT_DEMO_ORG_UUID;
  const isMatchingStore = state.currentOrg?.id === targetOrgId;

  // Strict tenant isolation: Use ONLY products provided in context for this org,
  // or if matching current store, use store products. NEVER fallback to another store's products!
  const products = (context?.products && context.products.length > 0)
    ? context.products
    : (isMatchingStore ? state.products : []);

  const customers = (context?.customers && context.customers.length > 0)
    ? context.customers
    : (isMatchingStore ? state.customers : []);

  const knowledgeDocs = (context?.knowledgeDocs && context.knowledgeDocs.length > 0)
    ? context.knowledgeDocs
    : (isMatchingStore ? state.knowledgeDocs : []);

  switch (toolName) {
    case 'search_products': {
      const { query, category, maxPriceMMK } = args;
      const lower = (query || '').toLowerCase();
      const results = products.filter((p: any) => {
        if (p.isActive === false) return false;
        if (category && p.category && p.category.toLowerCase() !== category.toLowerCase()) return false;
        if (maxPriceMMK && p.priceMMK > maxPriceMMK) return false;
        if (!lower) return true;
        return (
          (p.name && p.name.toLowerCase().includes(lower)) ||
          (p.description && p.description.toLowerCase().includes(lower)) ||
          (p.category && p.category.toLowerCase().includes(lower)) ||
          (Array.isArray(p.tags) && p.tags.some((t: string) => t.toLowerCase().includes(lower)))
        );
      });
      if (isMatchingStore) {
        store.logAction('AI Agent', 'search_products', `Searched catalogue for: "${query || 'all'}" -> Found ${results.length} items in ${context?.orgName || 'Store'}`);
      }
      return { count: results.length, products: results };
    }

    case 'get_product_details': {
      const prod = products.find((p: any) =>
        p.id === args.productId ||
        p.sku === args.productId ||
        (p.name && p.name.toLowerCase() === (args.productId || '').toLowerCase())
      );
      if (!prod) return { error: `Product with ID/SKU ${args.productId} not found in this store.` };
      if (isMatchingStore) {
        store.logAction('AI Agent', 'get_product_details', `Retrieved details for ${prod.name}`);
      }
      return prod;
    }

    case 'check_inventory': {
      const ids: string[] = args.productIds || [];
      const stockInfo = products
        .filter((p: any) => ids.includes(p.id) || ids.includes(p.sku) || ids.includes(p.name))
        .map((p: any) => ({
          id: p.id,
          name: p.name,
          stockQuantity: p.stockQuantity ?? 0,
          reservedQuantity: p.reservedQuantity ?? 0,
          availableStock: Math.max(0, (p.stockQuantity ?? 0) - (p.reservedQuantity ?? 0)),
          isLowStock: (p.stockQuantity ?? 0) <= (p.lowStockThreshold ?? 5),
        }));
      if (isMatchingStore) {
        store.logAction('AI Agent', 'check_inventory', `Checked stock for ${ids.length} products`);
      }
      return { inventory: stockInfo };
    }

    case 'get_customer_profile': {
      const cust = customers.find((c: any) =>
        c.id === args.customerId ||
        c.phone === args.customerId ||
        c.name === args.customerId
      );
      if (!cust) return { error: `Customer with ID ${args.customerId} not found in this organization.` };
      if (isMatchingStore) {
        store.logAction('AI Agent', 'get_customer_profile', `Accessed CRM profile for ${cust.name}`);
      }
      return cust;
    }

    case 'update_customer_profile': {
      const { customerId, tagsToAdd, buyingIntentScore } = args;
      const cust = customers.find((c: any) => c.id === customerId);
      if (!cust) return { error: 'Customer not found in this store' };

      const currentTags = Array.isArray(cust.tags) ? cust.tags : [];
      const updatedTags = Array.from(new Set([...currentTags, ...(tagsToAdd || [])]));
      if (isMatchingStore) {
        store.updateCustomer(customerId, {
          tags: updatedTags,
          buyingIntentScore: buyingIntentScore !== undefined ? buyingIntentScore : cust.buyingIntentScore,
        });
        store.logAction('AI Agent', 'update_customer_profile', `Updated tags/intent for customer ${cust.name}`);
      } else {
        syncCustomerToSupabase({
          ...cust,
          organizationId: targetOrgId,
          tags: updatedTags,
          buyingIntentScore: buyingIntentScore !== undefined ? buyingIntentScore : cust.buyingIntentScore,
        });
      }
      return { success: true, customerId, updatedTags };
    }

    case 'add_customer_note': {
      if (isMatchingStore) {
        store.addCustomerNote(args.customerId, args.noteText);
      }
      return { success: true, message: 'Note added to customer profile.' };
    }

    case 'calculate_order_total': {
      const { items, discountMMK = 0, deliveryCity = 'Yangon' } = args;
      let subtotalMMK = 0;
      const orderItems = [];

      for (const item of items) {
        const prod = products.find((p: any) => p.id === item.productId || p.sku === item.productId || p.name === item.productId);
        if (prod) {
          const unitPrice = prod.discountPriceMMK || prod.priceMMK || 0;
          const total = unitPrice * (item.quantity || 1);
          subtotalMMK += total;
          orderItems.push({
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku || '',
            quantity: item.quantity || 1,
            unitPriceMMK: unitPrice,
            unitPriceUSD: prod.priceUSD || Math.round(unitPrice / 2100),
            totalMMK: total,
          });
        }
      }

      const deliveryFeeMMK = deliveryCity && (deliveryCity.toLowerCase() === 'yangon' || deliveryCity.toLowerCase() === 'mandalay') ? 3000 : 5000;
      const totalMMK = Math.max(0, subtotalMMK + deliveryFeeMMK - discountMMK);
      const totalUSD = Math.round(totalMMK / 2100);

      return {
        subtotalMMK,
        deliveryFeeMMK,
        discountMMK,
        totalMMK,
        totalUSD,
        items: orderItems,
      };
    }

    case 'create_draft_order': {
      const { customerId, customerName, customerPhone, items, deliveryAddress, paymentMethod } = args;

      let subtotalMMK = 0;
      const orderItems = [];

      for (const item of (items || [])) {
        const prod = products.find((p: any) => p.id === item.productId || p.sku === item.productId || p.name === item.productId);
        if (prod) {
          const unitPrice = prod.discountPriceMMK || prod.priceMMK || 0;
          const lineTotal = unitPrice * (item.quantity || 1);
          subtotalMMK += lineTotal;
          orderItems.push({
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku || '',
            quantity: item.quantity || 1,
            unitPriceMMK: unitPrice,
            unitPriceUSD: prod.priceUSD || Math.round(unitPrice / 2100),
            totalMMK: lineTotal,
          });
        }
      }

      const deliveryFeeMMK = 3000;
      const totalMMK = subtotalMMK + deliveryFeeMMK;
      const totalUSD = Math.round(totalMMK / 2100);

      const newOrder = {
        id: `ord_${Math.floor(1000 + Math.random() * 9000)}`,
        organizationId: targetOrgId,
        customerId: customerId || 'cust_sim',
        customerName: customerName || 'Valued Customer',
        customerPhone: customerPhone || '09790000000',
        channel: 'web_chat' as const,
        items: orderItems,
        subtotalMMK,
        discountMMK: 0,
        deliveryFeeMMK,
        totalMMK,
        totalUSD,
        status: 'draft' as const,
        paymentMethod: (paymentMethod as any) || 'kpay',
        paymentStatus: 'pending' as const,
        deliveryAddress: deliveryAddress || 'Yangon, Myanmar',
        createdViaAI: true,
        createdAt: new Date().toISOString(),
      };

      if (isMatchingStore) {
        store.createDraftOrder(newOrder);
      } else {
        syncOrderToSupabase(newOrder);
      }

      return {
        success: true,
        orderId: newOrder.id,
        order: newOrder,
        message: `Draft order #${newOrder.id} created for ${customerName} in ${context?.orgName || 'Store'}. Total: ${totalMMK.toLocaleString()} MMK`,
      };
    }

    case 'request_approval': {
      const approvalData = {
        id: `appr_${Date.now()}`,
        organizationId: targetOrgId,
        type: args.type || 'sensitive_ai_action',
        title: args.title,
        description: args.description,
        requestedBy: 'ai' as const,
        requesterName: 'AI Sales Agent',
        riskLevel: 'medium' as const,
        payload: args.payload || {},
        status: 'pending' as const,
        createdAt: new Date().toISOString(),
      };

      if (isMatchingStore) {
        store.createApprovalRequest(approvalData);
      } else {
        syncApprovalToSupabase(approvalData);
      }
      return { success: true, approvalId: approvalData.id, message: `Approval request created for owner review.` };
    }

    case 'search_business_knowledge': {
      const q = (args.query || '').toLowerCase();
      const matches = knowledgeDocs.filter(
        (k: any) =>
          (k.title && k.title.toLowerCase().includes(q)) ||
          (k.content && k.content.toLowerCase().includes(q)) ||
          (k.category && k.category.toLowerCase().includes(q))
      );
      if (isMatchingStore) {
        store.logAction('AI Agent', 'search_business_knowledge', `Searched knowledge base for "${q}" -> ${matches.length} docs`);
      }
      return { matches };
    }

    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}

export async function runAIAgentPipeline(
  conv: any,
  products: any[],
  currentOrg: any,
  customers?: any[],
  knowledgeDocs?: any[]
): Promise<{ replyText: string; executedTools?: any[]; draftOrder?: any }> {
  try {
    const res = await fetch('/api/ai/agent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: conv.messages || [],
        customerId: conv.customerId,
        customerName: conv.customerName,
        customerPhone: conv.customerPhone,
        conversationId: conv.id,
        channel: conv.channel || 'telegram',
        orgId: currentOrg?.id,
        orgName: currentOrg?.name,
        brandVoice: currentOrg?.toneOfVoice,
        products: (products || []).map((p: any) => ({
          id: p.id,
          name: p.name,
          category: p.category,
          priceMMK: p.priceMMK,
          priceUSD: p.priceUSD,
          stockQuantity: p.stockQuantity,
          sku: p.sku,
          description: p.description,
        })),
        customers: (customers || []).map((c: any) => ({
          id: c.id,
          name: c.name,
          phone: c.phone,
          tags: c.tags,
          buyingIntentScore: c.buyingIntentScore,
        })),
        knowledgeDocs: knowledgeDocs || [],
      }),
    });

    const data = await res.json();
    if (data.text) {
      return {
        replyText: data.text,
        executedTools: data.executedTools || [],
        draftOrder: data.draftOrder || null,
      };
    }
  } catch (err) {
    console.error('runAIAgentPipeline error:', err);
  }

  // Fallback when offline using real product data from this specific store
  const orgTitle = currentOrg?.name || 'our store';
  const availableProds = (products || [])
    .slice(0, 3)
    .map((p: any) => `${p.name} (${(p.priceMMK || 0).toLocaleString()} MMK, Stock: ${p.stockQuantity ?? 0})`)
    .join(', ');

  const replyText = availableProds
    ? `Welcome to ${orgTitle}! We have in-stock items available including: ${availableProds}. Please let us know your address and preferred payment (KPay, WavePay, or Cash on Delivery) to place an order!`
    : `Welcome to ${orgTitle}! How can we assist you with our products and services today?`;

  return {
    replyText,
    executedTools: [],
  };
}
