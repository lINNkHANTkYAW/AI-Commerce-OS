import { useState, useEffect } from 'react';
import {
  Organization,
  UserProfile,
  Product,
  CustomerProfile,
  Conversation,
  Message,
  Order,
  Campaign,
  ScheduledPost,
  ApprovalRequest,
  AIRecommendation,
  KnowledgeDoc,
  AuditLog,
  OrderStatus,
  CampaignStatus,
} from '../types';
import {
  DEMO_ORGANIZATION,
  DEMO_USER,
  INITIAL_PRODUCTS,
  INITIAL_CUSTOMERS,
  INITIAL_CONVERSATIONS,
  INITIAL_MESSAGES,
  INITIAL_ORDERS,
  INITIAL_CAMPAIGNS,
  INITIAL_SCHEDULED_POSTS,
  INITIAL_APPROVALS,
  INITIAL_RECOMMENDATIONS,
  INITIAL_KNOWLEDGE,
  INITIAL_AUDIT_LOGS,
  SHOP_A_ORGANIZATION,
  SHOP_A_PRODUCTS,
  SHOP_B_ORGANIZATION,
  SHOP_B_PRODUCTS,
} from '../data/seedData';

import {
  syncProductToSupabase,
  syncCustomerToSupabase,
  syncOrderToSupabase,
  syncApprovalToSupabase,
  syncCampaignToSupabase,
  syncConversationToSupabase,
  syncMessageToSupabase,
  syncAuditLogToSupabase,
  fetchProductsFromSupabase,
  fetchCustomersFromSupabase,
  fetchOrdersFromSupabase,
  fetchConversationsFromSupabase,
  fetchCampaignsFromSupabase,
  fetchApprovalsFromSupabase,
  fetchAuditLogsFromSupabase,
  ensureOrganizationInSupabase,
  verifyUserOrgMembership,
  getCurrentUser,
  DEFAULT_DEMO_ORG_UUID,
} from './supabase';

const STORAGE_KEY = 'ai_commerce_os_state_v2';

export interface AppState {
  currentOrg: Organization;
  user: UserProfile;
  products: Product[];
  customers: CustomerProfile[];
  conversations: Conversation[];
  messages: Message[];
  orders: Order[];
  campaigns: Campaign[];
  scheduledPosts: ScheduledPost[];
  approvals: ApprovalRequest[];
  recommendations: AIRecommendation[];
  knowledgeDocs: KnowledgeDoc[];
  auditLogs: AuditLog[];
  language: 'en' | 'my';
  accessDenied: boolean;
  accessErrorMessage?: string;
  knownOrganizations: Organization[];
}

const getDefaultState = (): AppState => ({
  currentOrg: DEMO_ORGANIZATION,
  user: DEMO_USER,
  products: INITIAL_PRODUCTS,
  customers: INITIAL_CUSTOMERS,
  conversations: INITIAL_CONVERSATIONS,
  messages: INITIAL_MESSAGES,
  orders: INITIAL_ORDERS,
  campaigns: INITIAL_CAMPAIGNS,
  scheduledPosts: INITIAL_SCHEDULED_POSTS,
  approvals: INITIAL_APPROVALS,
  recommendations: INITIAL_RECOMMENDATIONS,
  knowledgeDocs: INITIAL_KNOWLEDGE,
  auditLogs: INITIAL_AUDIT_LOGS,
  language: 'en',
  accessDenied: false,
  knownOrganizations: [DEMO_ORGANIZATION, SHOP_A_ORGANIZATION, SHOP_B_ORGANIZATION],
});

class StoreService {
  private state: AppState;
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.state = this.loadState();
    this.initFromSupabase();
  }

  public async initFromSupabase() {
    try {
      const orgId = this.state.currentOrg?.id || DEMO_ORGANIZATION.id;
      await this.switchOrganization(this.state.currentOrg);
    } catch (err) {
      console.warn('[Store DB Init Notice]:', err);
    }
  }

  private loadState(): AppState {
    try {
      if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          return {
            ...getDefaultState(),
            ...parsed,
            knownOrganizations: [
              DEMO_ORGANIZATION,
              SHOP_A_ORGANIZATION,
              SHOP_B_ORGANIZATION,
              ...(parsed.knownOrganizations || []).filter(
                (o: Organization) =>
                  o.id !== DEMO_ORGANIZATION.id &&
                  o.id !== SHOP_A_ORGANIZATION.id &&
                  o.id !== SHOP_B_ORGANIZATION.id
              ),
            ],
          };
        }
      }
    } catch (e) {
      console.error('Failed to parse saved state from localStorage:', e);
    }
    return getDefaultState();
  }

  private saveState() {
    try {
      if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
        if (this.state.currentOrg?.id) {
          const orgData = {
            products: this.state.products,
            customers: this.state.customers,
            conversations: this.state.conversations,
            messages: this.state.messages,
            orders: this.state.orders,
            campaigns: this.state.campaigns,
            scheduledPosts: this.state.scheduledPosts,
            approvals: this.state.approvals,
            recommendations: this.state.recommendations,
            knowledgeDocs: this.state.knowledgeDocs,
            auditLogs: this.state.auditLogs,
          };
          localStorage.setItem(`ai_commerce_os_org_${this.state.currentOrg.id}`, JSON.stringify(orgData));
        }
      }
    } catch (e) {
      console.error('Failed to save state to localStorage:', e);
    }
    this.notify();
  }

  public subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((listener) => listener());
  }

  public getState(): AppState {
    return this.state;
  }

  public resetDemoData() {
    this.switchOrganization(DEMO_ORGANIZATION);
  }

  public setLanguage(lang: 'en' | 'my') {
    this.state.language = lang;
    this.saveState();
  }

  public setRole(role: UserProfile['role']) {
    this.state.user.role = role;
    this.saveState();
  }

  public addKnownOrganization(org: Organization) {
    const exists = this.state.knownOrganizations.some((o) => o.id === org.id);
    if (!exists) {
      this.state.knownOrganizations.push(org);
      this.saveState();
    }
  }

  /**
   * STRICT ORGANIZATION SWITCHER & TENANT ISOLATION
   * 1. Resets state immediately (prevents leaking previous tenant data)
   * 2. Checks authentication & authorization
   * 3. Loads strictly isolated data for target organization
   */
  public async switchOrganization(org: Organization, customUserId?: string) {
    const isDemo = org.id === DEMO_ORGANIZATION.id || org.name.toLowerCase().includes('novatech');
    const isShopA = org.id === SHOP_A_ORGANIZATION.id;
    const isShopB = org.id === SHOP_B_ORGANIZATION.id;

    // Reset access denied banner
    this.state.accessDenied = false;
    this.state.accessErrorMessage = undefined;

    // Strict Tenant Security Check:
    // If not a built-in demo/test store, verify current user has membership in this store
    if (!isDemo && !isShopA && !isShopB) {
      try {
        const currentUser = await getCurrentUser();
        const effectiveUserId = customUserId || currentUser?.id || this.state.user.id;
        const isMember = await verifyUserOrgMembership(effectiveUserId, org.id);

        if (!isMember) {
          // Strictly reject access
          this.state.currentOrg = org;
          this.state.accessDenied = true;
          this.state.accessErrorMessage = `Access Denied: You are not a member of "${org.name}". Tenant data isolation prevented loading this store's private catalog, customers, and orders.`;
          // Clear all tenant data
          this.state.products = [];
          this.state.customers = [];
          this.state.conversations = [];
          this.state.messages = [];
          this.state.orders = [];
          this.state.campaigns = [];
          this.state.scheduledPosts = [];
          this.state.approvals = [];
          this.state.recommendations = [];
          this.state.knowledgeDocs = [];
          this.state.auditLogs = [];
          this.saveState();
          return;
        }
      } catch (err) {
        console.warn('[Tenant Access Check Exception]:', err);
      }
    }

    // Assign new active organization
    this.state.currentOrg = org;
    this.addKnownOrganization(org);

    // Completely wipe previous organization state before loading new data
    this.state.products = [];
    this.state.customers = [];
    this.state.conversations = [];
    this.state.messages = [];
    this.state.orders = [];
    this.state.campaigns = [];
    this.state.scheduledPosts = [];
    this.state.approvals = [];
    this.state.recommendations = [];
    this.state.knowledgeDocs = [];
    this.state.auditLogs = [];

    // Ensure org exists in database foreign key pool
    await ensureOrganizationInSupabase(org.id, org.name);

    if (isDemo) {
      // 1. Demo Store (NovaTech Myanmar)
      this.state.products = INITIAL_PRODUCTS;
      this.state.customers = INITIAL_CUSTOMERS;
      this.state.conversations = INITIAL_CONVERSATIONS;
      this.state.messages = INITIAL_MESSAGES;
      this.state.orders = INITIAL_ORDERS;
      this.state.campaigns = INITIAL_CAMPAIGNS;
      this.state.scheduledPosts = INITIAL_SCHEDULED_POSTS;
      this.state.approvals = INITIAL_APPROVALS;
      this.state.recommendations = INITIAL_RECOMMENDATIONS;
      this.state.knowledgeDocs = INITIAL_KNOWLEDGE;
      this.state.auditLogs = INITIAL_AUDIT_LOGS;

      // Seed/sync to Supabase asynchronously
      try {
        const [dbProducts, dbOrders] = await Promise.all([
          fetchProductsFromSupabase(org.id),
          fetchOrdersFromSupabase(org.id),
        ]);
        if (dbProducts && dbProducts.length > 0) {
          this.state.products = dbProducts;
        } else {
          for (const p of INITIAL_PRODUCTS) await syncProductToSupabase(p);
        }
        if (dbOrders && dbOrders.length > 0) {
          this.state.orders = dbOrders;
        } else {
          for (const o of INITIAL_ORDERS) await syncOrderToSupabase(o);
        }
      } catch (e) {
        console.warn('Demo sync check:', e);
      }
    } else if (isShopA) {
      // 2. Shop A (Yangon Silk & Fashion) - Completely isolated products & orders
      this.state.products = SHOP_A_PRODUCTS;
      this.state.customers = [
        {
          id: 'cust_shop_a_01',
          organizationId: SHOP_A_ORGANIZATION.id,
          name: 'Daw Hla Hla Win',
          phone: '09795551122',
          country: 'Myanmar',
          language: 'my',
          messagingHandles: { telegram: '@dawhlawin' },
          lifecycleStage: 'customer',
          tags: ['silk-collector', 'vip', 'repeat'],
          notes: ['Prefers natural dyes and Inle lotus silk products.'],
          totalOrders: 3,
          totalSpentMMK: 360000,
          averageOrderValueMMK: 120000,
          productInterests: ['Silk & Scarves'],
          buyingIntentScore: 92,
          priceSensitivity: 'low',
          churnRisk: 'low',
          aiSummary: 'High-value repeat customer for artisan silk scarves.',
          marketingConsent: true,
          createdAt: new Date().toISOString(),
          lastInteractionAt: new Date().toISOString(),
        },
      ];
      this.state.conversations = [];
      this.state.messages = [];
      this.state.orders = [
        {
          id: 'ord_shop_a_101',
          organizationId: SHOP_A_ORGANIZATION.id,
          customerId: 'cust_shop_a_01',
          customerName: 'Daw Hla Hla Win',
          customerPhone: '09795551122',
          channel: 'telegram',
          items: [
            {
              productId: 'prod_shop_a_01',
              productName: 'Artisan Inle Lotus Silk Scarf',
              sku: 'SHA-SILK-001',
              quantity: 1,
              unitPriceMMK: 120000,
              unitPriceUSD: 60,
              totalMMK: 120000,
            },
          ],
          subtotalMMK: 120000,
          discountMMK: 0,
          deliveryFeeMMK: 3000,
          totalMMK: 123000,
          totalUSD: 62,
          status: 'confirmed',
          paymentMethod: 'kpay',
          paymentStatus: 'paid',
          deliveryAddress: 'Bahan Township, Yangon',
          createdViaAI: true,
          createdAt: new Date(Date.now() - 3600000).toISOString(),
        },
      ];
      this.state.campaigns = [];
      this.state.scheduledPosts = [];
      this.state.approvals = [];
      this.state.recommendations = [
        {
          id: `rec_${org.id}`,
          organizationId: org.id,
          title: 'Shop A Active: Silk & Fashion Catalog Loaded',
          summary: 'Isolated catalog loaded with Inle Lotus Silk Scarf & Linen Kurta. AI tools will only search Shop A products.',
          supportingData: 'Shop A Tenant Isolated',
          suggestedAction: 'Test Telegram simulator or create draft orders',
          actionType: 'restock',
          confidenceScore: 99,
          dismissed: false,
          createdAt: new Date().toISOString(),
        },
      ];
      this.state.knowledgeDocs = [
        {
          id: `know_${org.id}`,
          organizationId: org.id,
          category: 'faq',
          title: 'Shop A Silk Care & Warranty',
          content: 'Dry clean only for Lotus silk products. Exchange accepted within 3 days.',
          updatedAt: new Date().toISOString(),
        },
      ];
      this.state.auditLogs = [
        {
          id: `log_${Date.now()}`,
          organizationId: org.id,
          actor: 'System',
          action: 'switchOrganization',
          details: 'Switched to isolated workspace: Shop A (Yangon Silk & Fashion)',
          timestamp: new Date().toISOString(),
        },
      ];

      // Sync Shop A products to Supabase
      try {
        for (const p of SHOP_A_PRODUCTS) await syncProductToSupabase(p);
      } catch (e) {
        console.warn('Shop A sync error:', e);
      }
    } else if (isShopB) {
      // 3. Shop B (Mandalay Smart Gadgets) - Completely isolated audio & gadget catalog
      this.state.products = SHOP_B_PRODUCTS;
      this.state.customers = [
        {
          id: 'cust_shop_b_01',
          organizationId: SHOP_B_ORGANIZATION.id,
          name: 'Ko Min Thu',
          phone: '09450009988',
          country: 'Myanmar',
          language: 'en',
          messagingHandles: { telegram: '@kominthu' },
          lifecycleStage: 'qualified',
          tags: ['audiophile', 'tech-reviewer'],
          notes: ['Interested in Spatial ANC Wireless Headphones.'],
          totalOrders: 1,
          totalSpentMMK: 195000,
          averageOrderValueMMK: 195000,
          productInterests: ['Audio'],
          buyingIntentScore: 88,
          priceSensitivity: 'medium',
          churnRisk: 'low',
          aiSummary: 'Customer seeking active noise cancelling audio gear.',
          marketingConsent: true,
          createdAt: new Date().toISOString(),
          lastInteractionAt: new Date().toISOString(),
        },
      ];
      this.state.conversations = [];
      this.state.messages = [];
      this.state.orders = [
        {
          id: 'ord_shop_b_201',
          organizationId: SHOP_B_ORGANIZATION.id,
          customerId: 'cust_shop_b_01',
          customerName: 'Ko Min Thu',
          customerPhone: '09450009988',
          channel: 'web_chat',
          items: [
            {
              productId: 'prod_shop_b_01',
              productName: 'Spatial ANC Wireless Headphones',
              sku: 'SHB-AUDIO-001',
              quantity: 1,
              unitPriceMMK: 195000,
              unitPriceUSD: 98,
              totalMMK: 195000,
            },
          ],
          subtotalMMK: 195000,
          discountMMK: 0,
          deliveryFeeMMK: 3000,
          totalMMK: 198000,
          totalUSD: 99,
          status: 'draft',
          paymentMethod: 'kpay',
          paymentStatus: 'pending',
          deliveryAddress: 'Chanayethazan, Mandalay',
          createdViaAI: true,
          createdAt: new Date().toISOString(),
        },
      ];
      this.state.campaigns = [];
      this.state.scheduledPosts = [];
      this.state.approvals = [];
      this.state.recommendations = [
        {
          id: `rec_${org.id}`,
          organizationId: org.id,
          title: 'Shop B Active: Smart Gadgets & Audio Loaded',
          summary: 'Isolated catalog loaded with Spatial ANC Headphones & Fitness Smartwatch. AI tools will only search Shop B items.',
          supportingData: 'Shop B Tenant Isolated',
          suggestedAction: 'Test AI tools or check inventory',
          actionType: 'restock',
          confidenceScore: 99,
          dismissed: false,
          createdAt: new Date().toISOString(),
        },
      ];
      this.state.knowledgeDocs = [
        {
          id: `know_${org.id}`,
          organizationId: org.id,
          category: 'faq',
          title: 'Shop B Smart Gadgets Delivery & Warranty',
          content: 'Mandalay same-day delivery. 6-month official warranty on all smart wearables.',
          updatedAt: new Date().toISOString(),
        },
      ];
      this.state.auditLogs = [
        {
          id: `log_${Date.now()}`,
          organizationId: org.id,
          actor: 'System',
          action: 'switchOrganization',
          details: 'Switched to isolated workspace: Shop B (Mandalay Smart Gadgets)',
          timestamp: new Date().toISOString(),
        },
      ];

      // Sync Shop B products to Supabase
      try {
        for (const p of SHOP_B_PRODUCTS) await syncProductToSupabase(p);
      } catch (e) {
        console.warn('Shop B sync error:', e);
      }
    } else {
      // 4. Custom User Store: Query Supabase strictly for org.id
      try {
        const [dbProducts, dbOrders, dbCusts, dbConvs, dbCamps, dbApprovals, dbLogs] = await Promise.all([
          fetchProductsFromSupabase(org.id),
          fetchOrdersFromSupabase(org.id),
          fetchCustomersFromSupabase(org.id),
          fetchConversationsFromSupabase(org.id),
          fetchCampaignsFromSupabase(org.id),
          fetchApprovalsFromSupabase(org.id),
          fetchAuditLogsFromSupabase(org.id),
        ]);

        this.state.products = dbProducts || [];
        this.state.orders = dbOrders || [];
        this.state.customers = dbCusts || [];
        this.state.campaigns = dbCamps || [];
        this.state.approvals = dbApprovals || [];
        this.state.auditLogs = dbLogs || [];

        if (dbConvs && dbConvs.length > 0) {
          this.state.conversations = dbConvs.map((row: any) => ({
            id: row.id,
            organizationId: row.org_id || org.id,
            channel: row.channel || 'web_chat',
            customerId: row.customer_id,
            unread: false,
            priority: 'medium',
            leadTemperature: 'warm',
            aiConfidenceScore: 90,
            humanHandoffRequired: false,
            status: row.status || 'active',
            assignedToRole: 'sales',
            lastMessageText: row.last_message || '',
            updatedAt: row.updated_at || new Date().toISOString(),
          }));
        }

        this.state.recommendations = [
          {
            id: `rec_${org.id}`,
            organizationId: org.id,
            title: `Welcome to ${org.name}!`,
            summary: `Active isolated workspace for ${org.name} (${org.country || 'Myanmar'}). Products and orders here are strictly isolated from all other stores.`,
            supportingData: `Active Store: ${org.name}`,
            suggestedAction: 'Add product or configure AI channels',
            actionType: 'restock',
            confidenceScore: 99,
            dismissed: false,
            createdAt: new Date().toISOString(),
          },
        ];
      } catch (err) {
        console.warn('Failed to load custom store from Supabase:', err);
      }
    }

    this.saveState();
  }

  // --- Audit Log ---
  public logAction(actor: string, action: string, details: string) {
    const log: AuditLog = {
      id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      organizationId: this.state.currentOrg.id,
      actor,
      action,
      details,
      timestamp: new Date().toISOString(),
    };
    this.state.auditLogs = [log, ...this.state.auditLogs];
    this.saveState();
    syncAuditLogToSupabase(log);
  }

  // --- Products & Inventory ---
  public addProduct(product: Omit<Product, 'id' | 'organizationId' | 'createdAt'>) {
    const newProduct: Product = {
      ...product,
      id: `prod_${Date.now()}`,
      organizationId: this.state.currentOrg.id,
      createdAt: new Date().toISOString(),
    };
    this.state.products.push(newProduct);
    this.logAction('User', 'addProduct', `Added product: ${newProduct.name} (SKU: ${newProduct.sku}) to ${this.state.currentOrg.name}`);
    this.saveState();
    syncProductToSupabase(newProduct);
    return newProduct;
  }

  public updateProduct(id: string, updates: Partial<Product>) {
    this.state.products = this.state.products.map((p) => {
      if (p.id === id) {
        const updated = { ...p, ...updates, organizationId: this.state.currentOrg.id };
        syncProductToSupabase(updated);
        return updated;
      }
      return p;
    });
    this.logAction('User', 'updateProduct', `Updated product ${id}`);
    this.saveState();
  }

  public adjustInventory(id: string, delta: number, reason: string) {
    const product = this.state.products.find((p) => p.id === id);
    if (product) {
      product.stockQuantity = Math.max(0, product.stockQuantity + delta);
      this.logAction('User', 'adjustInventory', `Adjusted inventory for ${product.name} by ${delta} (${reason})`);
      this.saveState();
      syncProductToSupabase(product);
    }
  }

  // --- Customers (CRM) ---
  public addCustomer(cust: Omit<CustomerProfile, 'id' | 'organizationId' | 'createdAt'>) {
    const newCust: CustomerProfile = {
      ...cust,
      id: `cust_${Date.now()}`,
      organizationId: this.state.currentOrg.id,
      createdAt: new Date().toISOString(),
    };
    this.state.customers.unshift(newCust);
    this.logAction('User', 'addCustomer', `Added customer: ${newCust.name}`);
    this.saveState();
    syncCustomerToSupabase(newCust);
    return newCust;
  }

  public updateCustomer(id: string, updates: Partial<CustomerProfile>) {
    this.state.customers = this.state.customers.map((c) => {
      if (c.id === id) {
        const updated = { ...c, ...updates, organizationId: this.state.currentOrg.id };
        syncCustomerToSupabase(updated);
        return updated;
      }
      return c;
    });
    this.saveState();
  }

  public addCustomerNote(customerId: string, noteText: string) {
    const customer = this.state.customers.find((c) => c.id === customerId);
    if (customer) {
      customer.notes.push(noteText);
      this.logAction('AI Agent', 'addCustomerNote', `Added note to customer ${customer.name}: ${noteText}`);
      this.saveState();
      syncCustomerToSupabase(customer);
    }
  }

  // --- Conversations & Messages ---
  public sendMessage(conversationId: string, sender: 'customer' | 'ai' | 'agent', text: string, senderName?: string, metadata?: any) {
    const message: Message = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      conversationId,
      sender,
      senderName,
      text,
      channel: 'web_chat',
      metadata,
      createdAt: new Date().toISOString(),
    };

    this.state.messages.push(message);

    // Update conversation last message & timestamp
    const conv = this.state.conversations.find((c) => c.id === conversationId);
    if (conv) {
      conv.lastMessageText = text;
      conv.updatedAt = new Date().toISOString();
      if (sender === 'customer') {
        conv.unread = true;
      }
    }

    this.saveState();

    const cust = this.state.customers.find((c) => c.id === conv?.customerId);
    const custName = cust?.name || senderName || 'Customer';

    syncConversationToSupabase({
      id: conversationId,
      orgId: this.state.currentOrg.id,
      channel: conv?.channel || 'web',
      customerId: conv?.customerId || 'cust_anon',
      customerName: custName,
      lastMessage: text,
    });

    syncMessageToSupabase({
      conversationId,
      orgId: this.state.currentOrg.id,
      sender,
      senderName,
      text,
    });

    return message;
  }

  // --- Orders ---
  public createDraftOrder(orderData: Omit<Order, 'id' | 'organizationId' | 'createdAt'>): Order {
    const newOrder: Order = {
      ...orderData,
      id: `ord_${Math.floor(1000 + Math.random() * 9000)}`,
      organizationId: this.state.currentOrg.id,
      createdAt: new Date().toISOString(),
    };

    this.state.orders.unshift(newOrder);

    // Reserve stock
    newOrder.items.forEach((item) => {
      const prod = this.state.products.find((p) => p.id === item.productId);
      if (prod) {
        prod.reservedQuantity += item.quantity;
        syncProductToSupabase(prod);
      }
    });

    this.logAction('AI Sales Agent', 'createDraftOrder', `Created draft order ${newOrder.id} for ${newOrder.customerName} in ${this.state.currentOrg.name}`);
    this.saveState();
    syncOrderToSupabase(newOrder);
    return newOrder;
  }

  public updateOrderStatus(orderId: string, newStatus: OrderStatus) {
    const order = this.state.orders.find((o) => o.id === orderId);
    if (!order) return;

    const oldStatus = order.status;
    order.status = newStatus;

    // Deduct stock upon confirmation
    if ((oldStatus === 'draft' || oldStatus === 'awaiting_confirmation') && (newStatus === 'confirmed' || newStatus === 'processing')) {
      order.items.forEach((item) => {
        const prod = this.state.products.find((p) => p.id === item.productId);
        if (prod) {
          prod.reservedQuantity = Math.max(0, prod.reservedQuantity - item.quantity);
          prod.stockQuantity = Math.max(0, prod.stockQuantity - item.quantity);
          syncProductToSupabase(prod);
        }
      });

      // Update customer total spending & lifetime value
      const customer = this.state.customers.find((c) => c.id === order.customerId);
      if (customer) {
        customer.totalOrders += 1;
        customer.totalSpentMMK += order.totalMMK;
        customer.averageOrderValueMMK = Math.round(customer.totalSpentMMK / customer.totalOrders);
        customer.lifecycleStage = customer.totalOrders > 1 ? 'repeat' : 'customer';
        syncCustomerToSupabase(customer);
      }
    } else if (newStatus === 'cancelled' || newStatus === 'refunded') {
      // Release reservation if cancelled from draft
      if (oldStatus === 'draft' || oldStatus === 'awaiting_confirmation') {
        order.items.forEach((item) => {
          const prod = this.state.products.find((p) => p.id === item.productId);
          if (prod) {
            prod.reservedQuantity = Math.max(0, prod.reservedQuantity - item.quantity);
            syncProductToSupabase(prod);
          }
        });
      }
    }

    this.logAction('User', 'updateOrderStatus', `Changed Order ${order.id} status from ${oldStatus} to ${newStatus}`);
    this.saveState();
    syncOrderToSupabase(order);
  }

  // --- Campaigns & Posts ---
  public addCampaign(campaign: Omit<Campaign, 'id' | 'organizationId' | 'createdAt'>): Campaign {
    const newCamp: Campaign = {
      ...campaign,
      id: `camp_${Date.now()}`,
      organizationId: this.state.currentOrg.id,
      createdAt: new Date().toISOString(),
    };
    this.state.campaigns.unshift(newCamp);

    // Auto-create scheduled posts
    if (campaign.content.facebookCopy) {
      this.state.scheduledPosts.push({
        id: `post_${Date.now()}_fb`,
        organizationId: this.state.currentOrg.id,
        campaignId: newCamp.id,
        channel: 'facebook',
        content: campaign.content.facebookCopy,
        imageUrl: newCamp.creativeBrief.imagePrompt ? 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=600&auto=format&fit=crop&q=80' : undefined,
        scheduledAt: campaign.startDate,
        status: 'scheduled',
      });
    }

    if (campaign.content.instagramCaption) {
      this.state.scheduledPosts.push({
        id: `post_${Date.now()}_ig`,
        organizationId: this.state.currentOrg.id,
        campaignId: newCamp.id,
        channel: 'instagram',
        content: campaign.content.instagramCaption,
        imageUrl: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=600&auto=format&fit=crop&q=80',
        scheduledAt: campaign.startDate,
        status: 'scheduled',
      });
    }

    this.logAction('Campaign Autopilot', 'addCampaign', `Generated campaign "${newCamp.title}" with $${newCamp.budgetUSD} budget`);
    this.saveState();
    syncCampaignToSupabase(newCamp);
    return newCamp;
  }

  public updateCampaignStatus(id: string, status: CampaignStatus) {
    const camp = this.state.campaigns.find((c) => c.id === id);
    if (camp) {
      camp.status = status;
      this.logAction('User', 'updateCampaignStatus', `Updated campaign "${camp.title}" status to ${status}`);
      this.saveState();
      syncCampaignToSupabase(camp);
    }
  }

  // --- Approvals ---
  public handleApproval(approvalId: string, status: 'approved' | 'rejected', notes?: string) {
    const req = this.state.approvals.find((a) => a.id === approvalId);
    if (!req) return;

    req.status = status;
    req.reviewedBy = this.state.user.fullName;
    req.decisionNotes = notes || (status === 'approved' ? 'Approved by organization owner' : 'Rejected by owner');
    req.decidedAt = new Date().toISOString();

    if (status === 'approved' && req.type === 'publish_campaign') {
      const campId = req.payload?.campaignId;
      if (campId) {
        this.updateCampaignStatus(campId, 'approved');
      }
    } else if (status === 'approved' && req.type === 'apply_discount') {
      const custId = req.payload?.customerId;
      if (custId) {
        this.addCustomerNote(custId, `Approved ${req.payload?.discountMMK} MMK discount promo code.`);
      }
    }

    this.logAction('User', 'handleApproval', `${status.toUpperCase()} approval request: ${req.title}`);
    this.saveState();
    syncApprovalToSupabase(req);
  }

  public createApprovalRequest(request: Omit<ApprovalRequest, 'id' | 'organizationId' | 'createdAt' | 'status'>) {
    const newReq: ApprovalRequest = {
      ...request,
      id: `appr_${Date.now()}`,
      organizationId: this.state.currentOrg.id,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.state.approvals.unshift(newReq);
    this.saveState();
    syncApprovalToSupabase(newReq);
    return newReq;
  }

  // --- Recommendations ---
  public dismissRecommendation(id: string) {
    const rec = this.state.recommendations.find((r) => r.id === id);
    if (rec) {
      rec.dismissed = true;
      this.saveState();
    }
  }
}

export const store = new StoreService();

export function useAppStore() {
  const [state, setState] = useState<AppState>(store.getState());

  useEffect(() => {
    const unsubscribe = store.subscribe(() => {
      setState({ ...store.getState() });
    });
    return unsubscribe;
  }, []);

  return {
    state,
    resetDemoData: () => store.resetDemoData(),
    setLanguage: (lang: 'en' | 'my') => store.setLanguage(lang),
    setRole: (role: UserProfile['role']) => store.setRole(role),
    switchOrganization: (org: Organization, customUserId?: string) => store.switchOrganization(org, customUserId),
    addKnownOrganization: (org: Organization) => store.addKnownOrganization(org),
    addProduct: (p: Parameters<typeof store.addProduct>[0]) => store.addProduct(p),
    updateProduct: (id: string, updates: Parameters<typeof store.updateProduct>[1]) => store.updateProduct(id, updates),
    adjustInventory: (id: string, delta: number, reason: string) => store.adjustInventory(id, delta, reason),
    addCustomer: (c: Parameters<typeof store.addCustomer>[0]) => store.addCustomer(c),
    updateCustomer: (id: string, updates: Parameters<typeof store.updateCustomer>[1]) => store.updateCustomer(id, updates),
    addCustomerNote: (id: string, note: string) => store.addCustomerNote(id, note),
    sendMessage: (...args: Parameters<typeof store.sendMessage>) => store.sendMessage(...args),
    createDraftOrder: (data: Parameters<typeof store.createDraftOrder>[0]) => store.createDraftOrder(data),
    updateOrderStatus: (id: string, status: OrderStatus) => store.updateOrderStatus(id, status),
    addCampaign: (c: Parameters<typeof store.addCampaign>[0]) => store.addCampaign(c),
    updateCampaignStatus: (id: string, status: CampaignStatus) => store.updateCampaignStatus(id, status),
    handleApproval: (id: string, status: 'approved' | 'rejected', notes?: string) => store.handleApproval(id, status, notes),
    createApprovalRequest: (req: Parameters<typeof store.createApprovalRequest>[0]) => store.createApprovalRequest(req),
    dismissRecommendation: (id: string) => store.dismissRecommendation(id),
    logAction: (actor: string, action: string, details: string) => store.logAction(actor, action, details),
  };
}
